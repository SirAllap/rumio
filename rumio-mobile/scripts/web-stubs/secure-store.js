// Test-only stub (see metro.config.js): localStorage-backed, same API surface we use.
const ls = () => (typeof localStorage !== "undefined" ? localStorage : { getItem: () => null, setItem() {}, removeItem() {} });
module.exports = {
  __esModule: true,
  getItem: (k) => ls().getItem("ss:" + k),
  setItem: (k, v) => ls().setItem("ss:" + k, v),
  getItemAsync: async (k) => ls().getItem("ss:" + k),
  setItemAsync: async (k, v) => ls().setItem("ss:" + k, v),
  deleteItemAsync: async (k) => ls().removeItem("ss:" + k),
};
