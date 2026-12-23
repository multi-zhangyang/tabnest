import { useLayoutEffect } from "react"

export function useStartupReveal(ready: boolean) {
  useLayoutEffect(() => {
    const root = document.documentElement
    if (!ready || root.dataset.startup !== "pending") return
    // Let the first grid and its local icons paint together. Fonts and icons
    // share one deadline so a slow site never holds up the whole new tab.
    const deadline = performance.now() + 120
    let fontReady = false
    void document.fonts
      .load('14px "Geist Variable"')
      .catch(() => {})
      .then(() => {
        fontReady = true
      })
    let frame = requestAnimationFrame(reveal)
    function reveal(now: number) {
      if (root.dataset.startup !== "pending") return
      if (
        now < deadline &&
        (!fontReady ||
          document.querySelector(".launcher-links [data-icon-pending]") ||
          [
            ...document.querySelectorAll<HTMLImageElement>(
              ".launcher-links .site-icon img"
            ),
          ].some((img) => !img.complete))
      ) {
        frame = requestAnimationFrame(reveal)
        return
      }
      root.dataset.startup = "ready"
    }
    return () => cancelAnimationFrame(frame)
  }, [ready])
}
