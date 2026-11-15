// Test-only stub (see metro.config.js): the new expo-file-system File API backed
// by localStorage, so screens that cache JSON can render in the browser preview.
const ls = () => (typeof localStorage !== "undefined" ? localStorage : { getItem: () => null, setItem() {}, removeItem() {} });
const join = (parts) =>
  parts.map((p) => (typeof p === "string" ? p : p.uri)).join("/").replace(/(?<!:)\/+/g, "/");
class File {
  constructor(...parts) { this.uri = join(parts); }
  get exists() { return ls().getItem("fs:" + this.uri) != null; }
  get size() { return (ls().getItem("fs:" + this.uri) || "").length; }
  create() { if (!this.exists) ls().setItem("fs:" + this.uri, ""); }
  write(s) { ls().setItem("fs:" + this.uri, String(s)); }
  async text() { return ls().getItem("fs:" + this.uri) || ""; }
  textSync() { return ls().getItem("fs:" + this.uri) || ""; }
  delete() { ls().removeItem("fs:" + this.uri); }
  copy(dest) { dest.write(this.textSync()); }
}
class Directory {
  constructor(...parts) { this.uri = join(parts); }
  get exists() { return true; }
  create() {}
  delete() {}
  list() { return []; }
}
module.exports = { __esModule: true, File, Directory, Paths: { document: { uri: "file:///doc" }, cache: { uri: "file:///cache" } } };
