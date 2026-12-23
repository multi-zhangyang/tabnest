import { useId, useMemo, useRef } from "react"
import type { PointerEvent } from "react"
import {
  Copy,
  ExternalLink,
  FolderInput,
  FolderPlus,
  Pencil,
  Plus,
  Trash2,
  ListChecks,
} from "lucide-react"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import { useBookmarkManagement } from "./bookmark-management"
import type { LibraryActions } from "@/hooks/use-library-actions"
import { createLibraryIndex } from "@/lib/library-index"
import { TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { FolderPicker } from "./folder-picker"
import type { BookmarkFolder, BookmarkGroup, SortKey } from "@/lib/types"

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
  groups,
  active,
  width,
  onFolderChange,
  library,
  filtering,
  sort,
  onSort,
}: {
  folders: BookmarkFolder[]
  groups: BookmarkGroup[]
  active?: BookmarkFolder
  width: number
  onFolderChange: (id: string) => void
  library: LibraryActions
  filtering: boolean
  sort: SortKey
  onSort: (value: SortKey) => void
}) {
  const motion = useDockMotion()
  const management = useBookmarkManagement()
  const index = useMemo(
    () => createLibraryIndex(folders, groups),
    [folders, groups]
  )
  // Empty user folders are valid destinations. Empty system roots remain searchable.
  const available = useMemo(
    () =>
      folders.filter(
        (folder) =>
          !folder.root ||
          index.byGroup.get(folder.id)?.items.length ||
          active?.id === folder.id
      ),
    [folders, index, active]
  )
  const limit = Math.min(9, Math.max(1, Math.floor((width - 127) / 82)))
  const visible = available.slice(0, limit)
  if (active && !visible.includes(active)) visible[visible.length - 1] = active
  const dragTarget = management?.drop
  return (
    <nav className="folder-dock" aria-label="书签导航" {...motion}>
      <TabsList
        variant="line"
        className="launcher-tabs"
        aria-label="首页文件夹"
      >
        <ContextMenu>
          <ContextMenuTrigger className="dock-target">
            <TabsTrigger
              value="all"
              data-folder-id=""
              onClick={filtering ? () => onFolderChange("") : undefined}
            >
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
          </ContextMenuTrigger>
          <ContextMenuContent collisionPadding={12}>
            <ContextMenuLabel>书签排序</ContextMenuLabel>
            <ContextMenuRadioGroup
              value={sort}
              onValueChange={(value) => onSort(value as SortKey)}
            >
              <ContextMenuRadioItem value="default">
                浏览器顺序
              </ContextMenuRadioItem>
              <ContextMenuRadioItem value="name">按名称</ContextMenuRadioItem>
            </ContextMenuRadioGroup>
            <ContextMenuSeparator />
            <ContextMenuGroup>
              <ContextMenuItem onSelect={management?.start}>
                <ListChecks />
                选择书签
              </ContextMenuItem>
            </ContextMenuGroup>
          </ContextMenuContent>
        </ContextMenu>
        {visible.map((folder) => {
          const editable = !folder.root && !folder.readOnly
          const hasItems = !!index.counts.get(folder.id)
          return (
            <ContextMenu key={folder.id}>
              <ContextMenuTrigger className="dock-target">
                <TabsTrigger
                  value={"folder-" + folder.id}
                  data-folder-id={folder.id}
                  data-drop={dragTarget === folder.id || undefined}
                  onDragOver={(event) =>
                    management?.dragOver(event, folder.id, folder.readOnly)
                  }
                  onDragLeave={(event) => {
                    if (
                      !event.currentTarget.contains(
                        event.relatedTarget as Node | null
                      )
                    )
                      management?.dragLeave()
                  }}
                  onDrop={(event) =>
                    management?.dropOn(
                      event,
                      { parentId: folder.id },
                      folder.readOnly
                    )
                  }
                >
                  <Tooltip delayDuration={420} disableHoverableContent>
                    <TooltipTrigger asChild>
                      <span className="dock-item">
                        <span className="dock-symbol">
                          <FolderArt color={available.indexOf(folder) % 6} />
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
              </ContextMenuTrigger>
              <ContextMenuContent
                collisionPadding={12}
                className="folder-actions"
                aria-label={folder.title + "文件夹操作"}
              >
                <ContextMenuLabel className="max-w-60 truncate">
                  {folder.path}
                </ContextMenuLabel>
                {!folder.readOnly && (
                  <>
                    <ContextMenuGroup>
                      <ContextMenuItem onSelect={() => library.add(folder.id)}>
                        <Plus />
                        新建书签
                      </ContextMenuItem>
                      <ContextMenuItem
                        onSelect={() =>
                          library.editFolder({ parentId: folder.id })
                        }
                      >
                        <FolderPlus />
                        新建子文件夹
                      </ContextMenuItem>
                    </ContextMenuGroup>
                    <ContextMenuSeparator />
                  </>
                )}
                <ContextMenuGroup>
                  <ContextMenuItem
                    disabled={!hasItems}
                    onSelect={() => library.openGroup(index.collect(folder.id))}
                  >
                    <ExternalLink />
                    全部打开
                  </ContextMenuItem>
                  <ContextMenuItem
                    disabled={!hasItems}
                    onSelect={() =>
                      library.actions.copy(
                        index
                          .collect(folder.id)
                          .map((item) => item.url)
                          .join("\n")
                      )
                    }
                  >
                    <Copy />
                    复制全部网址
                  </ContextMenuItem>
                </ContextMenuGroup>
                {editable && (
                  <>
                    <ContextMenuSeparator />
                    <ContextMenuGroup>
                      <ContextMenuItem
                        onSelect={() => library.editFolder({ folder })}
                      >
                        <Pencil />
                        重命名
                      </ContextMenuItem>
                      <ContextMenuItem
                        onSelect={() =>
                          library.editFolder({ folder, moving: true })
                        }
                      >
                        <FolderInput />
                        移动文件夹
                      </ContextMenuItem>
                      <ContextMenuItem
                        variant="destructive"
                        onSelect={() => library.deleteFolder(folder)}
                      >
                        <Trash2 />
                        删除文件夹
                      </ContextMenuItem>
                    </ContextMenuGroup>
                  </>
                )}
              </ContextMenuContent>
            </ContextMenu>
          )
        })}
      </TabsList>
      {available.length > visible.length && (
        <FolderPicker
          folders={folders}
          value={filtering ? "" : active?.id || ""}
          onChange={onFolderChange}
          browse
        />
      )}
    </nav>
  )
}
