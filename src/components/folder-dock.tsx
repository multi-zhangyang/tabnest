import { useLayoutEffect, useMemo, useRef } from "react"
import {
  Aperture,
  Bookmark,
  BookOpen,
  BriefcaseBusiness,
  Cloud,
  CodeXml,
  Coffee,
  Compass,
  Folder,
  GraduationCap,
  Heart,
  LayoutGrid,
  Mail,
  Music2,
  PenTool,
  Play,
  ShoppingBag,
  Sparkles,
  Star,
  Wrench,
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

// A name can suggest a symbol, but the real folder name always stays visible.
const symbols = [
  [/\bai\b|人工智能|大模型|智能体|chatgpt|生成式/i, Sparkles],
  [/常用|最爱|收藏|favorite|frequent|starred/i, Star],
  [/文档|手册|阅读|书籍|图书|读书|docs?|books?|reading/i, BookOpen],
  [
    /开发|代码|编程|前端|后端|程序|github|dev(elopment)?\b|coding|code/i,
    CodeXml,
  ],
  [/设计|创意|design|ui\/ux/i, PenTool],
  [/灵感|摄影|图片|素材|inspir|photo|image/i, Aperture],
  [/办公|工作|项目|workspace|work|office|project/i, BriefcaseBusiness],
  [/云|网盘|服务器|部署|cloud|hosting|server/i, Cloud],
  [/学习|教育|课程|学校|study|learn|course/i, GraduationCap],
  [/视频|电影|影视|番剧|video|movie/i, Play],
  [/音乐|播客|music|podcast/i, Music2],
  [/生活|日常|休闲|life|daily/i, Coffee],
  [/工具|实用|tool|util/i, Wrench],
  [/邮件|邮箱|mail/i, Mail],
  [/购物|电商|shop/i, ShoppingBag],
  [/旅行|旅游|探索|travel|explore/i, Compass],
  [/喜欢|爱好|likes?|hobby/i, Heart],
] as const

function DockSymbol({ folder }: { folder?: BookmarkFolder }) {
  const Symbol = !folder
    ? LayoutGrid
    : folder.root
      ? Bookmark
      : (symbols.find(([pattern]) => pattern.test(folder.title))?.[1] ?? Folder)
  return <Symbol className="dock-art" strokeWidth={1.8} aria-hidden="true" />
}

// Only measure on layout or membership changes. The compositor can
// retarget an in-flight transform without recalculating the grid each frame.
function useDockIndicator(selected: string, visibleIds: string) {
  const list = useRef<HTMLDivElement>(null)
  const positions = useRef(new Map<string, string>())
  function move(id: string) {
    const transform = positions.current.get(id)
    if (transform) list.current?.style.setProperty("--marker", transform)
  }
  useLayoutEffect(() => {
    const rail = list.current!
    function measure() {
      const left = rail.getBoundingClientRect().left
      const targets = rail.querySelectorAll<HTMLElement>("[data-folder-id]")
      positions.current.clear()
      for (const node of targets) {
        const { x, width } = node.getBoundingClientRect()
        positions.current.set(
          node.dataset.folderId!,
          `translate3d(${x - left}px,0,0) scaleX(${width / 100})`
        )
      }
      const active = rail.querySelector<HTMLElement>('[aria-selected="true"]')
      move(active?.dataset.folderId ?? "")
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(rail)
    for (const tab of rail.children) observer.observe(tab)
    return () => observer.disconnect()
  }, [visibleIds])
  useLayoutEffect(() => move(selected), [selected])
  return { list, move }
}

export function FolderDock({
  folders,
  groups,
  active,
  width,
  onFolderChange,
  onReselect,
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
  onReselect: () => void
  library: LibraryActions
  filtering: boolean
  sort: SortKey
  onSort: (value: SortKey) => void
}) {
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
  const limit = Math.min(9, Math.max(1, Math.floor((width - 136) / 102)))
  const visible = available.slice(0, limit)
  if (active && !visible.includes(active)) visible[visible.length - 1] = active
  const { list, move } = useDockIndicator(
    filtering ? "" : (active?.id ?? ""),
    JSON.stringify(visible.map((folder) => folder.id))
  )
  const dragTarget = management?.drop
  return (
    <nav className="folder-dock" aria-label="书签导航">
      <TabsList
        ref={list}
        variant="line"
        className="launcher-tabs"
        aria-label="首页文件夹"
        onFocusCapture={(event) => {
          if (event.target.dataset.folderId !== undefined)
            move(event.target.dataset.folderId)
          if (event.target.getAttribute("aria-selected") === "true")
            onReselect()
        }}
      >
        <ContextMenu>
          <ContextMenuTrigger className="dock-target">
            <TabsTrigger
              value="all"
              data-folder-id=""
              onClick={filtering ? () => onFolderChange("") : undefined}
            >
              <span className="dock-item">
                <DockSymbol />
                <span className="truncate">全部</span>
              </span>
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
                  <Tooltip delayDuration={560} disableHoverableContent>
                    <TooltipTrigger asChild>
                      <span className="dock-item">
                        <DockSymbol folder={folder} />
                        <span className="truncate">{folder.title}</span>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent
                      className="dock-tooltip"
                      side="bottom"
                      sideOffset={14}
                      collisionPadding={{ bottom: 2, left: 12, right: 12 }}
                    >
                      <span>{folder.path}</span>
                      <span className="dock-count">
                        {index.byGroup.get(folder.id)?.items.length ?? 0} 项
                      </span>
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
