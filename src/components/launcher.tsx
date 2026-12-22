import { useLayoutEffect, useMemo, useRef, useState } from "react"
import type { CSSProperties, KeyboardEvent } from "react"
import { ChevronLeft, ChevronRight, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { BookmarkCard } from "./bookmark-card"
import type { BookmarkActions } from "./bookmark-card"
import { FolderDock } from "./folder-dock"
import { Empty, EmptyTitle } from "@/components/ui/empty"
import { SearchTrigger } from "./app-header"
import { homeBookmarks } from "@/lib/shortcuts"
import type { BookmarkSearch } from "@/hooks/use-bookmark-search"
import type {
  AppSettings,
  BookmarkItem,
  BookmarkFolder,
  BookmarkGroup,
} from "@/lib/types"

type LauncherProps = {
  items: BookmarkItem[]
  groups: BookmarkGroup[]
  folders: BookmarkFolder[]
  settings: AppSettings
  actions: BookmarkActions
  clicks: Record<string, number>
  search: BookmarkSearch
  onFolderChange: (id: string) => void
  onAdd: () => void
  onLibrary: () => void
  writable: boolean
}

function useGridSize() {
  const stage = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({
    width: 0,
    height: 0,
    ratio: window.devicePixelRatio,
  })
  useLayoutEffect(() => {
    const element = stage.current!
    const measure = () =>
      setBox({
        width: element.clientWidth,
        height: element.clientHeight,
        ratio: window.devicePixelRatio,
      })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    window.addEventListener("resize", measure)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [])
  return { stage, ...box }
}

function Pages({
  page,
  pages,
  onPage,
}: {
  page: number
  pages: number
  onPage: (n: number) => void
}) {
  const first = Math.max(0, Math.min(page - 3, pages - 7))
  return (
    <div className="launch-pages" aria-label="书签翻页">
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="上一页书签"
        onClick={() => onPage(page - 1)}
      >
        <ChevronLeft />
      </Button>
      {Array.from({ length: Math.min(7, pages) }, (_, offset) => {
        const n = first + offset
        return (
          <button
            key={n}
            aria-current={n === page ? "page" : undefined}
            aria-label={`第 ${n + 1} 页，共 ${pages} 页`}
            onClick={() => onPage(n)}
          />
        )
      })}
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="下一页书签"
        onClick={() => onPage(page + 1)}
      >
        <ChevronRight />
      </Button>
    </div>
  )
}

export function Launcher({
  items,
  groups,
  folders,
  settings,
  actions,
  search,
  clicks,
  onFolderChange,
  onLibrary,
  onAdd,
  writable,
}: LauncherProps) {
  const { stage, width, height, ratio } = useGridSize()
  const { byId, available } = useMemo(() => {
    const byId = new Map(
      groups.filter((g) => g.items.length).map((g) => [g.id, g])
    )
    return { byId, available: folders.filter((folder) => byId.has(folder.id)) }
  }, [groups, folders])
  const all = useMemo(
    () => homeBookmarks(items, settings.pinnedUrls),
    [items, settings.pinnedUrls]
  )
  const active = available.find((folder) => folder.id === settings.homeFolderId)
  const tab = active ? "folder-" + active.id : "all"
  const current = active ? byId.get(active.id)!.items : all
  const density = { compact: 0.85, standard: 1, loose: 1.12 }[settings.density]
  const cell = 128 * settings.cardScale * density
  const columns = Math.max(3, Math.min(10, Math.floor(width / cell)))
  const rows = Math.min(5, Math.max(1, Math.floor((height - 36) / (cell + 2))))
  const capacity = columns * rows
  const pages = Math.max(1, Math.ceil(current.length / capacity))
  const first = settings.pinnedUrls[0]
  const [position, setPosition] = useState({
    tab,
    first,
    index: 0,
    direction: 0,
    animate: false,
  })
  if (position.tab !== tab || position.first !== first)
    setPosition({ tab, first, index: 0, direction: 0, animate: true })
  const page = Math.min(Math.floor(position.index / capacity), pages - 1)
  const shown = current.slice(page * capacity, (page + 1) * capacity)
  const touch = useRef(0)
  const wheelTime = useRef(-Infinity)
  const style = {
    "--pixel-ratio": ratio,
    "--app-size": `${Math.min(96, (width / columns) * 0.65, (height - 36) / rows - 39, 72 * settings.cardScale)}px`,
    "--cols": Math.min(shown.length, columns),
    "--span": `${100 * Math.min(1, shown.length / columns)}%`,
    "--pitch": `${Math.min(cell * 1.17, (height - 36) / rows)}px`,
    "--entry": `${position.direction * 28}px`,
  } as CSSProperties
  function showPage(target: number) {
    if (pages === 1 || target === page) return
    setPosition({
      tab,
      first,
      index: ((target + pages) % pages) * capacity,
      direction: Math.sign(target - page),
      animate: true,
    })
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === "PageDown" || event.key === "PageUp") {
      event.preventDefault()
      event.currentTarget.focus()
      showPage(page + (event.key === "PageDown" ? 1 : -1))
      return
    }
    const step: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowDown: columns,
      ArrowUp: -columns,
    }
    if (!step[event.key]) return
    const nodes = [
      ...event.currentTarget.querySelectorAll<HTMLElement>(".shortcut"),
    ]
    const index = nodes.indexOf(document.activeElement as HTMLElement)
    const target = index < 0 ? 0 : index + step[event.key]
    if (nodes[target]) {
      event.preventDefault()
      nodes[target].focus({ preventScroll: true })
    }
  }
  return (
    <section className="launcher" aria-label="首页书签">
      <SearchTrigger search={search} />
      <Tabs
        className="launch-body"
        value={tab}
        onValueChange={(v) => onFolderChange(v === "all" ? "" : v.slice(7))}
      >
        <div
          className="launch-stage"
          ref={stage}
          style={style}
          onWheel={(event) => {
            if (
              event.ctrlKey ||
              pages < 2 ||
              document.documentElement.scrollHeight > innerHeight + 1
            )
              return
            const delta =
              Math.abs(event.deltaX) > Math.abs(event.deltaY)
                ? event.deltaX
                : event.deltaY
            if (
              Math.abs(delta) < 8 ||
              performance.now() - wheelTime.current < 380
            )
              return
            wheelTime.current = performance.now()
            showPage(page + Math.sign(delta))
          }}
          onTouchStart={(event) => {
            touch.current = event.touches[0].clientX
          }}
          onTouchEnd={(event) => {
            const dx = event.changedTouches[0].clientX - touch.current
            if (Math.abs(dx) > 48) showPage(page + Math.sign(-dx))
          }}
        >
          {current.length ? (
            <TabsContent
              value={tab}
              className="launch-panel"
              onKeyDown={onKeyDown}
            >
              <span className="sr-only" aria-live="polite">
                {active?.title || "全部"}，第 {page + 1} 页，共 {pages} 页
              </span>
              <div
                className="launcher-links"
                data-animate={position.animate || undefined}
                key={tab + ":" + page}
              >
                {shown.map((item) => (
                  <BookmarkCard
                    shortcut
                    key={item.id}
                    item={item}
                    count={clicks[item.url] || 0}
                    settings={settings}
                    actions={actions}
                  />
                ))}
              </div>
            </TabsContent>
          ) : (
            <Empty className="launch-blank">
              <EmptyTitle>还没有书签</EmptyTitle>
              <Button
                className="launch-empty"
                variant="ghost"
                onClick={onAdd}
                disabled={!writable}
              >
                <Plus data-icon="inline-start" />
                新建书签
              </Button>
            </Empty>
          )}
          {pages > 1 && <Pages page={page} pages={pages} onPage={showPage} />}
        </div>
        <FolderDock
          folders={available}
          active={active}
          onFolderChange={onFolderChange}
          onLibrary={onLibrary}
          width={width}
        />
      </Tabs>
    </section>
  )
}
