const { withProjectBuildGradle } = require('expo/config-plugins');

const MARKER = 'CMAKE_CXX_STANDARD_LIBRARIES=-latomic -lm -lc++_shared';

const SNIPPET = `
// Workaround for Windows NDK r27 + CMake 3.22 8.3 short-path bug (CLANG_~1.EXE drops '++' suffix
// when ANDROID_HOME contains spaces, omitting -lc++_shared) and Windows 260-char MAX_PATH on deep C++ trees.
subprojects { subproject ->
  subproject.plugins.withId("com.android.library") {
    subproject.android.defaultConfig.externalNativeBuild.cmake.arguments "-D${MARKER}", "-DCMAKE_OBJECT_PATH_MAX=230"
  }
  subproject.plugins.withId("com.android.application") {
    subproject.android.externalNativeBuild.cmake.buildStagingDirectory = subproject.file("../../../../.cxx")
    subproject.android.defaultConfig.externalNativeBuild.cmake.arguments "-D${MARKER}", "-DCMAKE_OBJECT_PATH_MAX=245"
  }
}
`;

module.exports = function withWindowsNdkCxxShared(config) {
  return withProjectBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes(MARKER)) {
      mod.modResults.contents = mod.modResults.contents.replace(
        'apply plugin: "expo-root-project"',
        `${SNIPPET.trim()}\n\napply plugin: "expo-root-project"`,
      );
    }
    return mod;
  });
};
