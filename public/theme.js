// Light or dark, before anything is drawn. The page's policy blocks scripts inside the HTML, so this one has a file of its own.
(() => {
  let picked;
  try { picked = localStorage.getItem("supercase-theme"); } catch { /* some browsers block it */ }
  const dark = picked === "dark" || (picked !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]').content = dark ? "#000000" : "#f6f6f6";
})();
