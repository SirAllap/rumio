// Metro config. Only adds something when RUMIO_WEB_PREVIEW=1: a developer-only
// browser preview that swaps native-only modules for empty stubs, so the UI can
// be screenshotted without a phone. Normal builds are unaffected.
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

if (process.env.RUMIO_WEB_PREVIEW === "1") {
  const stubs = {
    "react-native-google-mobile-ads": "ads.js",
    "react-native-maps": "maps.js",
    "expo-background-task": "background-task.js",
    "expo-notifications": "notifications.js",
    "expo-secure-store": "secure-store.js",
    "expo-file-system": "file-system.js",
  };
  const original = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, name, platform) => {
    if (platform === "web" && stubs[name]) {
      return { type: "sourceFile", filePath: path.join(__dirname, "scripts", "web-stubs", stubs[name]) };
    }
    return (original ?? context.resolveRequest)(context, name, platform);
  };
}

module.exports = config;
