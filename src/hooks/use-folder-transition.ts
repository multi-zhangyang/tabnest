import { startTransition, useLayoutEffect, useRef, type RefObject } from "react"
import type { BookmarkFolder } from "@/lib/types"

// The outgoing layer contains only the already-displayed artwork and captions.
// No links, menu triggers, React trees, or focusable controls are retained.
function copyIcons(stage: HTMLElement, exit: HTMLElement) {
  const grid = stage.querySelector(".launcher-links")
  if (!grid) {
    exit.replaceChildren()
    return
  }
  exit.style.cssText = stage.style.cssText
  const copy = document.createElement("div")
  copy.className = "shortcut-grid"
  for (const link of grid.querySelectorAll<HTMLElement>(".shortcut")) {
    const tile = document.createElement("span")
    tile.className = "shortcut-face"
    tile.dataset.tone = link.dataset.tone
    for (const child of link.children) tile.append(child.cloneNode(true))
    copy.append(tile)
  }
  exit.replaceChildren(copy)
}

export function useFolderTransition(
  stage: RefObject<HTMLElement | null>,
  folders: BookmarkFolder[],
  selected: string,
  onChange: (id: string) => void
) {
  const exit = useRef<HTMLDivElement>(null)
  const pending = useRef<{ id: string; direction: number } | null>(null)
  const motion = useRef<{
    enter: Animation
    leave: Animation
    distance: number
  } | null>(null)

  function cancelPending() {
    pending.current = null
  }

  // Coalesce focus changes in the same task, including a return to the
  // originally selected tab (which Radix does not emit via onValueChange).
  function switchFolder(id: string) {
    if (id === selected) {
      cancelPending()
      onChange(id)
      return
    }
    if (pending.current?.id === id) return
    const request = {
      id,
      direction: Math.sign(
        folders.findIndex((f) => f.id === id) -
          folders.findIndex((f) => f.id === selected)
      ),
    }
    pending.current = request
    queueMicrotask(() => {
      if (pending.current !== request || !stage.current || !exit.current) return
      if (
        document.hidden ||
        matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        pending.current = null
      } else {
        const running =
          motion.current?.enter.effect?.getComputedTiming().progress
        if (running == null || running > 0.45)
          copyIcons(stage.current, exit.current)
      }
      startTransition(() => onChange(id))
    })
  }

  useLayoutEffect(() => {
    const request = pending.current
    const panel = stage.current?.querySelector<HTMLElement>(".launch-panel")
    const outgoing = exit.current
    if (!panel || !outgoing || !request || request.id !== selected) return
    pending.current = null
    const entering =
      motion.current?.enter.effect?.getComputedTiming().progress ?? 1
    const leaving =
      motion.current?.leave.effect?.getComputedTiming().progress ?? 1
    const interrupted = entering <= 0.45
    const opacity = interrupted ? 1 - leaving : entering
    const offset =
      (motion.current?.distance ?? 0) *
      (interrupted ? -0.75 * leaving : 1 - entering)
    motion.current?.enter.cancel()
    motion.current?.leave.cancel()
    const distance = request.direction * 26
    const leave = outgoing.animate(
      [
        { opacity, transform: `translateX(${offset}px)` },
        { opacity: 0, transform: `translateX(${-distance * 0.75}px)` },
      ],
      { duration: 116, easing: "cubic-bezier(.35,0,.55,1)", fill: "forwards" }
    )
    const enter = panel.animate(
      [
        { opacity: 0, transform: `translateX(${distance}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: 225, easing: "cubic-bezier(.22,.7,.23,1)" }
    )
    motion.current = { enter, leave, distance }
    leave.onfinish = () => {
      if (motion.current?.leave !== leave) return
      outgoing.replaceChildren()
      leave.cancel()
    }
  }, [selected, stage])
  return { switchFolder, cancelPending, exit }
}
