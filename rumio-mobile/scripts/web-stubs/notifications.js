// Test-only stub (see metro.config.js). Scheduled notifications are kept in
// window.__notifications so browser tests can check what would be sent.
const log = () => (typeof window !== "undefined" ? (window.__notifications = window.__notifications || []) : []);
let n = 0;
module.exports = {
  __esModule: true,
  setNotificationHandler: () => {},
  setNotificationChannelAsync: async () => {},
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: "date", TIME_INTERVAL: "timeInterval" },
  getPermissionsAsync: async () => ({ status: "granted" }),
  requestPermissionsAsync: async () => ({ status: "granted" }),
  getExpoPushTokenAsync: async () => ({ data: "" }),
  useLastNotificationResponse: () => null,
  scheduleNotificationAsync: async (req) => {
    const id = "n" + ++n;
    log().push({ id, ...req });
    return id;
  },
  cancelScheduledNotificationAsync: async (id) => {
    const l = log();
    const i = l.findIndex((x) => x.id === id);
    if (i >= 0) l.splice(i, 1);
  },
};
