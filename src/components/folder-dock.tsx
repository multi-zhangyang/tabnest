import { useId, useRef } from "react"
import type { PointerEvent } from "react"
import { BookOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
import { TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { FolderPicker } from "./folder-picker"
import type { BookmarkFolder } from "@/lib/types"

function FolderArt({ color }: { color: number }) {
  const id = useId()
  return (
    <svg
      className="dock-art folder-art"
      data-color={color}
      aria-hidden="true"
      viewBox="0 0 56 46"
    >
      <defs>
        <linearGradient id={id + "back"} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="hsl(var(--tint) 88% 63%)" />
          <stop offset="1" stopColor="hsl(var(--tint) 76% 39%)" />
        </linearGradient>
        <linearGradient id={id + "front"} x1="0" y1="0" x2=".21" y2="1">
          <stop stopColor="hsl(var(--tint) 94% 81%)" />
          <stop offset=".42" stopColor="hsl(var(--tint) 91% 73%)" />
          <stop offset="1" stopColor="hsl(var(--tint) 82% 59%)" />
        </linearGradient>
        <linearGradient id={id + "edge"} x2="0" y2="1">
          <stop stopColor="white" stopOpacity=".8" />
          <stop offset=".48" stopColor="white" stopOpacity=".16" />
          <stop offset="1" stopColor="#18233a" stopOpacity=".12" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${id}back)`}
        d="M2 9Q2 2 9 2H19C24 2 24 7 29 7H48Q54 7 54 13V36Q54 43 47 43H9Q2 43 2 36Z"
      />
      <path
        fill="#fff"
        fillOpacity=".56"
        d="M5 14Q5 10 9 10H44Q48 10 48 14V26H5Z"
      />
      <rect fill="#fafcff" x="7" y="12" width="44" height="19" rx="3" />
      <path
        fill={`url(#${id}front)`}
        stroke={`url(#${id}edge)`}
        strokeWidth=".9"
        d="M1 20Q.7 14.5 6.4 14.5H49.6Q55.3 14.5 55 20L53.8 37.6Q53.4 44 47 44H9Q2.6 44 2.2 37.6Z"
      />
    </svg>
  )
}

// Keep pointer targets fixed. Only the artwork follows the pointer, including its neighbours.
function useDockMotion() {
  const nav = useRef<HTMLElement>(null)
  const frame = useRef(0)
  function move(event: PointerEvent<HTMLElement>) {
    if (
      event.pointerType !== "mouse" ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return
    const x = event.clientX
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const buttons = [...(nav.current?.querySelectorAll("button") || [])]
      const proximity = buttons.map((button) => {
        const { left, width } = button.getBoundingClientRect()
        const distance = Math.min(1, Math.abs(x - left - width / 2) / 137)
        return (1 + Math.cos(Math.PI * distance)) / 2
      })
      buttons.forEach((button, i) =>
        button.style.setProperty("--near", proximity[i].toFixed(3))
      )
    })
  }
  function clear() {
    cancelAnimationFrame(frame.current)
    nav.current
      ?.querySelectorAll("button")
      .forEach((button) => button.style.removeProperty("--near"))
  }
  return {
    ref: nav,
    onPointerMove: move,
    onPointerLeave: clear,
    onPointerCancel: clear,
  }
}

export function FolderDock({
  folders,
  active,
  width,
  onFolderChange,
  onLibrary,
}: {
  folders: BookmarkFolder[]
  active?: BookmarkFolder
  width: number
  onFolderChange: (id: string) => void
  onLibrary: () => void
}) {
  const motion = useDockMotion()
  const limit = Math.min(8, Math.max(1, Math.floor((width - 202) / 82)))
  const visible = folders.slice(0, limit)
  if (active && !visible.includes(active)) visible[visible.length - 1] = active
  return (
    <nav className="folder-dock" aria-label="书签导航" {...motion}>
      <TabsList
        variant="line"
        className="launcher-tabs"
        aria-label="首页文件夹"
      >
        <TabsTrigger value="all">
          <span className="dock-symbol" aria-hidden="true">
            <span className="dock-art all-apps">
              <i />
              <i />
              <i />
              <i />
            </span>
          </span>
          <span>全部</span>
        </TabsTrigger>
        {visible.map((folder) => (
          <TabsTrigger key={folder.id} value={"folder-" + folder.id}>
            <Tooltip delayDuration={420} disableHoverableContent>
              <TooltipTrigger asChild>
                <span className="dock-item">
                  <span className="dock-symbol">
                    <FolderArt color={folders.indexOf(folder) % 6} />
                  </span>
                  <span className="truncate">{folder.title}</span>
                </span>
              </TooltipTrigger>
              <TooltipContent
                className="dock-tooltip"
                sideOffset={17}
                collisionPadding={12}
              >
                {folder.path}
              </TooltipContent>
            </Tooltip>
          </TabsTrigger>
        ))}
      </TabsList>
      {folders.length > visible.length && (
        <FolderPicker
          folders={folders}
          value={active?.id || ""}
          onChange={onFolderChange}
          browse
        />
      )}
      <Button
        variant="ghost"
        className="library-trigger"
        onClick={onLibrary}
        aria-label="书签库"
      >
        <span className="dock-symbol">
          <span className="dock-art library-art">
            <BookOpen />
          </span>
        </span>
        书签库
      </Button>
    </nav>
  )
}
