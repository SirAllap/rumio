// Applies the persisted (or system) theme before paint to avoid a flash.
// Served from 'self' so the CSP can drop 'unsafe-inline' from script-src.
(function () {
  try {
    var t = localStorage.getItem("rumio-theme");
    if (
      t === "dark" ||
      (!t && window.matchMedia("(prefers-color-scheme:dark)").matches)
    ) {
      document.documentElement.classList.add("dark");
    }
  } catch (e) {}
})();
