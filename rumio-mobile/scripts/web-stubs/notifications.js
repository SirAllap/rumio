// Test-only stub (see metro.config.js).
module.exports = {
  __esModule: true,
  setNotificationHandler: () => {},
  setNotificationChannelAsync: async () => {},
  AndroidImportance: { DEFAULT: 3 },
  getPermissionsAsync: async () => ({ status: "denied" }),
  requestPermissionsAsync: async () => ({ status: "denied" }),
  getExpoPushTokenAsync: async () => ({ data: "" }),
  useLastNotificationResponse: () => null,
  scheduleNotificationAsync: async () => "",
};
