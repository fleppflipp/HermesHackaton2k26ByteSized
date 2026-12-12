const { withAppBuildGradle } = require("expo/config-plugins");

module.exports = function withShortCmakePath(config) {
  return withAppBuildGradle(config, ({ modResults, ...rest }) => {
    // Leave room for CMake's hashed object names under Ninja's Windows path limit.
    const staging = 'buildStagingDirectory rootProject.file("../.cxx")';
    if (!modResults.contents.includes(staging)) {
      modResults.contents += `
if (System.getProperty("os.name").startsWith("Windows")) {
    android.externalNativeBuild.cmake {
        ${staging}
    }
}
`;
    }
    return { ...rest, modResults };
  });
};
