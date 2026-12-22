;(() => {
  const root = document.documentElement
  let dark = false
  try {
    const preference = localStorage.getItem("theme") || "light"
    dark =
      preference === "dark" ||
      (preference === "system" &&
        matchMedia("(prefers-color-scheme: dark)").matches)
  } catch {}
  root.className = dark ? "dark" : "light"
  root.style.colorScheme = dark ? "dark" : "light"
  root.style.backgroundColor = dark ? "#16171c" : "#f6f7fa"
  root.dataset.startup = "pending"
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", dark ? "#16171c" : "#f6f7fa")
  setTimeout(() => {
    if (root.dataset.startup === "pending") root.dataset.startup = "ready"
  }, 3000)
})()
