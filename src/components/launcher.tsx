import { useLayoutEffect, useRef, useState } from "react"
import type { CSSProperties, KeyboardEvent } from "react"
import { ChevronLeft, ChevronRight, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { BookmarkCard } from "./bookmark-card"
import type { LibraryActions } from "@/hooks/use-library-actions"
import { SelectionBar, useBookmarkManagement } from "./bookmark-management"
import { FolderDock } from "./folder-dock"
import { useFolderTransition } from "@/hooks/use-folder-transition"
import { Empty, EmptyTitle } from "@/components/ui/empty"
import { SearchTrigger } from "./app-header"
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
  library: LibraryActions
  active?: BookmarkFolder
  onSort: (sort: AppSettings["sort"]) => void
  clicks: Record<string, number>
  search: BookmarkSearch
  onFolderChange: (id: string) => void
  onAdd: () => void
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
  library,
  active,
  onSort,
  search,
  clicks,
  onFolderChange,
  onAdd,
  writable,
}: LauncherProps) {
  const { stage, width, height, ratio } = useGridSize()
  const management = useBookmarkManagement()
  const selected = search.active ? "" : (active?.id ?? "")
  const tab = selected ? "folder-" + selected : "all"
  const { switchFolder, cancelPending, exit } = useFolderTransition(
    stage,
    folders,
    selected,
    onFolderChange
  )
  const scope = JSON.stringify([active?.id, settings.sort])
  const query = search.pageQuery
  const density = { compact: 0.85, standard: 1, loose: 1.12 }[settings.density]
  const cell = 128 * settings.cardScale * density
  const columns = Math.max(3, Math.min(10, Math.floor(width / cell)))
  const rows = Math.min(5, Math.max(1, Math.floor((height - 36) / (cell + 2))))
  const capacity = columns * rows
  const pages = Math.max(1, Math.ceil(items.length / capacity))
  const first = settings.pinnedUrls[0]
  const [position, setPosition] = useState({
    scope,
    first,
    query,
    folderIndex: 0,
    index: 0,
    direction: 0,
    animate: false,
  })
  if (position.scope !== scope || position.first !== first)
    setPosition({
      scope,
      first,
      query,
      folderIndex: 0,
      index: 0,
      direction: 0,
      animate: false,
    })
  else if (position.query !== query) {
    const folderIndex = position.query ? position.folderIndex : position.index
    setPosition({
      ...position,
      query,
      folderIndex,
      index: query ? 0 : folderIndex,
      direction: 0,
      animate: true,
    })
  }
  const page = Math.min(Math.floor(position.index / capacity), pages - 1)
  const shown = items.slice(page * capacity, (page + 1) * capacity)
  const usedColumns = Math.ceil(
    shown.length / Math.max(1, Math.ceil(shown.length / columns))
  )
  const touch = useRef(0)
  const wheelTime = useRef(-Infinity)
  const style = {
    "--pixel-ratio": ratio,
    "--app-size": `${Math.min(96, (width / columns) * 0.65, (height - 36) / rows - 39, 72 * settings.cardScale)}px`,
    "--cols": usedColumns,
    "--span": `${(100 * usedColumns) / columns}%`,
    "--pitch": `${Math.min(cell * 1.17, (height - 36) / rows)}px`,
    "--entry": `${position.direction * 28}px`,
  } as CSSProperties
  function showPage(target: number) {
    if (pages === 1 || target === page) return
    setPosition({
      ...position,
      index: ((target + pages) % pages) * capacity,
      direction: Math.sign(target - page),
      animate: true,
    })
  }
  const pendingFocus = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (pendingFocus.current === null) return
    stage.current
      ?.querySelectorAll<HTMLElement>(".shortcut")
      .item(pendingFocus.current)
      ?.focus({ preventScroll: true })
    pendingFocus.current = null
  }, [page, stage])
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || management?.active)
      return
    const link = (event.target as HTMLElement).closest<HTMLElement>(".shortcut")
    const index = shown.findIndex(
      (item) => item.id === link?.dataset.bookmarkId
    )
    const offset = page * capacity + Math.max(0, index)
    let next: number
    switch (event.key) {
      case "Home":
        next = 0
        break
      case "End":
        next = items.length - 1
        break
      case "ArrowRight":
        next = index < 0 ? offset : offset + 1
        break
      case "ArrowLeft":
        next = offset - 1
        break
      case "ArrowDown":
        next = index < 0 ? offset : offset + usedColumns
        break
      case "ArrowUp":
        next = offset - usedColumns
        break
      case "PageDown":
        next = ((page + 1) % pages) * capacity
        break
      case "PageUp":
        next = ((page + pages - 1) % pages) * capacity
        break
      case "Tab":
        if (
          !search.active ||
          index < 0 ||
          (event.shiftKey ? index !== 0 : index !== shown.length - 1)
        )
          return
        next = offset + (event.shiftKey ? -1 : 1)
        break
      default:
        return
    }
    if (!items[next]) return
    event.preventDefault()
    const target = Math.floor(next / capacity)
    if (target !== page) {
      pendingFocus.current = next % capacity
      showPage(target)
    } else
      event.currentTarget
        .querySelectorAll<HTMLElement>(".shortcut")
        .item(next % capacity)
        ?.focus({ preventScroll: true })
  }
  const panel = (
    <TabsContent value={tab} className="launch-panel" onKeyDown={onKeyDown}>
      {items.length ? (
        <>
          <span className="sr-only" aria-live="polite">
            {search.active
              ? `搜索 ${search.pageQuery}`
              : active?.title || "全部"}
            ，第 {page + 1} 页，共 {pages} 页
          </span>
          <div
            className="launcher-links shortcut-grid"
            data-animate={position.animate || undefined}
            key={JSON.stringify([query, page])}
          >
            {shown.map((item) => (
              <BookmarkCard
                reorder={!!active && !search.active}
                query={search.pageQuery}
                key={item.id}
                item={item}
                count={clicks[item.url] || 0}
                settings={settings}
                actions={library.actions}
              />
            ))}
          </div>
        </>
      ) : (
        <Empty className="launch-blank">
          <EmptyTitle>
            {search.active
              ? "没有匹配的书签"
              : active
                ? "文件夹里还没有书签"
                : "还没有书签"}
          </EmptyTitle>
          {search.active ? (
            <Button variant="ghost" onClick={search.clear}>
              清空搜索
            </Button>
          ) : (
            <Button
              className="launch-empty"
              variant="ghost"
              onClick={onAdd}
              disabled={!writable}
            >
              <Plus data-icon="inline-start" />
              新建书签
            </Button>
          )}
        </Empty>
      )}
    </TabsContent>
  )
  return (
    <section className="launcher" aria-label="首页书签">
      {management?.active ? (
        <SelectionBar />
      ) : (
        <SearchTrigger search={search} />
      )}
      <Tabs
        className="launch-body"
        value={tab}
        onValueChange={(v) => switchFolder(v === "all" ? "" : v.slice(7))}
      >
        <div
          className={
            search.active ? "launch-stage search-results" : "launch-stage"
          }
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
              event.timeStamp - wheelTime.current < 380
            )
              return
            wheelTime.current = event.timeStamp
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
          <div className="launch-exit" aria-hidden="true" inert ref={exit} />
          {panel}
          {pages > 1 && <Pages page={page} pages={pages} onPage={showPage} />}
        </div>
        <FolderDock
          folders={folders}
          groups={groups}
          library={library}
          sort={settings.sort}
          onSort={onSort}
          active={active}
          onFolderChange={switchFolder}
          onReselect={cancelPending}
          filtering={search.active}
          width={width}
        />
      </Tabs>
    </section>
  )
}
