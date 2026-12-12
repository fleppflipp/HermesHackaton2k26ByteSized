const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const postcss = require("postcss");

const { transformerPath } = getDefaultConfig(module.path);
const upstream = require(transformerPath);
const sourcePath = path.join(module.path, "src");
const tokensPath = path.join(sourcePath, "theme", "tokens.css");

function readScalar(value) {
  const dimension = /^(-?(?:\d+\.?\d*|\.\d+))(?:px)?$/.exec(value);
  return dimension ? Number(dimension[1]) : value;
}

function compileTokens(ast) {
  const tokens = {};
  const dark = {};
  ast.walkRules((rule) => {
    if (rule.selector !== ":root" && rule.selector !== ':root[data-theme="dark"]') {
      throw rule.error("Expected a root theme selector.");
    }

    const target = rule.selector === ":root" ? tokens : dark;
    rule.walkDecls((declaration) => {
      if (!declaration.prop.startsWith("--")) {
        throw declaration.error("Expected a CSS custom property.");
      }
      target[declaration.prop] = readScalar(declaration.value);
    });
  });
  return `export default ${JSON.stringify({ light: tokens, dark: { ...tokens, ...dark } })};`;
}

function compileModule(ast, filename) {
  const relativePath = path.relative(path.dirname(filename), tokensPath).split(path.sep).join("/");
  const tokenImport = relativePath.startsWith(".") ? relativePath : `./${relativePath}`;
  const styles = new Map();
  ast.walkRules((rule) => {
    const className = /^\.([a-z][\w-]*)$/i.exec(rule.selector)?.[1];
    if (!className) {
      throw rule.error("Use a single local class selector for React Native styles.");
    }

    const properties = styles.get(className) ?? new Map();
    rule.walkDecls(({ prop, value }) => {
      const property = prop.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      const token = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
      let expression = token ? `resolve(${JSON.stringify(token)})` : JSON.stringify(readScalar(value));
      if (property === "fontWeight") {
        expression = `String(${expression})`;
      }
      properties.set(property, `${JSON.stringify(property)}: ${expression}`);
    });
    styles.set(className, properties);
  });
  const entries = Array.from(styles, ([name, properties]) => {
    return `${JSON.stringify(name)}: { ${[...properties.values()].join(", ")} }`;
  });

  return `
    import { StyleSheet } from "react-native";
    import tokens from ${JSON.stringify(tokenImport)};
    function createStyles(theme) {
      function resolve(name) {
        if (!Object.hasOwn(tokens[theme], name)) throw new Error("Missing theme token: " + name);
        return tokens[theme][name];
      }
      return StyleSheet.create({ ${entries.join(", ")} });
    }
    export default { light: createStyles("light"), dark: createStyles("dark") };
  `;
}

exports.transform = (config, projectRoot, filename, data, options) => {
  const absolutePath = path.resolve(projectRoot, filename);
  const isAppModule = absolutePath.startsWith(sourcePath + path.sep) && filename.endsWith(".module.css");
  if (absolutePath === tokensPath || isAppModule) {
    const ast = postcss.parse(data.toString("utf8"), { from: absolutePath });
    const src = absolutePath === tokensPath ? compileTokens(ast) : compileModule(ast, absolutePath);
    // The upstream worker routes input ending in .css to Expo's web stylesheet pipeline.
    return upstream.transform(config, projectRoot, `${filename}.js`, Buffer.from(src), options);
  }
  return upstream.transform(config, projectRoot, filename, data, options);
};
