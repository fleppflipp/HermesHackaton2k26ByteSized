const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(module.path);
config.transformerPath = require.resolve("./css-module-transformer.cjs");

module.exports = config;
