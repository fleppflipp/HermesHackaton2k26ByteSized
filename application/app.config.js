const fs = require("node:fs");
const path = require("node:path");

module.exports = ({ config }) => {
  const pushFirebaseConfigured = fs.existsSync(path.join(__dirname, "google-services.json"));

  return {
    ...config,
    android: {
      ...config.android,
      ...(pushFirebaseConfigured ? { googleServicesFile: "./google-services.json" } : {}),
    },
    extra: { ...config.extra, pushFirebaseConfigured },
  };
};
