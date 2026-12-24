(function () {
  var saved = localStorage.getItem("suaoficina_theme");
  var theme = saved === "dark" || saved === "light"
    ? saved
    : (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = theme;
  document.getElementById("app-theme").href = "themes/lara-" + theme + "-green/theme.css";
})();
