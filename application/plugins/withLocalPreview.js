const { mkdir, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require("expo/config-plugins");

const resource = "@xml/prezent_local_preview_network";

module.exports = function withLocalPreview(config) {
  const enabled = process.env.PREZENT_ANDROID_LOCAL_PREVIEW === "1";
  config = withAndroidManifest(config, (mod) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    if (enabled) {
      application.$["android:networkSecurityConfig"] = resource;
    } else if (application.$["android:networkSecurityConfig"] === resource) {
      delete application.$["android:networkSecurityConfig"];
    }
    return mod;
  });
  if (!enabled) return config;

  return withDangerousMod(config, [
    "android",
    async (mod) => {
      const directory = join(mod.modRequest.platformProjectRoot, "app", "src", "main", "res", "xml");
      await mkdir(directory, { recursive: true });
      await writeFile(
        join(directory, "prezent_local_preview_network.xml"),
        `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain>127.0.0.1</domain>
    <domain>localhost</domain>
  </domain-config>
</network-security-config>
`,
      );
      return mod;
    },
  ]);
};
