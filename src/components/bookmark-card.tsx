import { memo, useRef, useState } from "react"
import type { MouseEvent } from "react"
import {
  ArrowDown,
  ArrowUp,
  Copy,
  ExternalLink,
  FolderInput,
  ListChecks,
  Pencil,
  Pin,
  PinOff,
  Trash2,
} from "lucide-react"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import { Favicon } from "@/components/favicon"
import { domainOf, safeUrl } from "@/lib/urls"
import { brandOf } from "@/lib/brands"
import { openTarget } from "@/lib/navigation"
import type { OpenTarget } from "@/lib/navigation"
import { BookmarkCheckbox, useBookmarkManagement } from "./bookmark-management"
import type { AppSettings, BookmarkItem } from "@/lib/types"
import { queryTokens } from "@/lib/search-tokens"

export type BookmarkActions = {
  open: (item: BookmarkItem, target?: OpenTarget) => void
  edit: (item: BookmarkItem) => void
  togglePin: (item: BookmarkItem) => void
  remove: (item: BookmarkItem) => void
  copy: (url: string) => void
  move: (item: BookmarkItem, direction: -1 | 1) => void
}

export function Highlight({ text, query }: { text: string; query: string }) {
  const tokens = queryTokens(query)
  if (!tokens.length) return text
  const lower = text.toLocaleLowerCase(),
    matched = new Set<number>()
  for (const token of tokens) {
    let index = lower.indexOf(token)
    while (index >= 0) {
      for (let i = index; i < index + token.length; i++) matched.add(i)
      index = lower.indexOf(token, index + Math.max(1, token.length))
    }
  }
  const parts = []
  let start = 0
  for (let i = 1; i <= text.length; i++)
    if (i === text.length || matched.has(i) !== matched.has(start)) {
      parts.push(
        matched.has(start) ? (
          <mark key={start}>{text.slice(start, i)}</mark>
        ) : (
          text.slice(start, i)
        )
      )
      start = i
    }
  return <>{parts}</>
}

export const BookmarkCard = memo(function BookmarkCard({
  item,
  settings,
  actions,
  reorder = false,
  query = "",
  count = 0,
}: {
  item: BookmarkItem
  settings: AppSettings
  actions: BookmarkActions
  reorder?: boolean
  query?: string
  count?: number
}) {
  const navigableUrl = safeUrl(item.url)
  const brand = brandOf(item.url)
  const management = useBookmarkManagement()
  const trigger = useRef<HTMLAnchorElement>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [menuMounted, setMenuMounted] = useState(false)
  const pinned = settings.pinnedUrls.includes(item.url)
  function activate(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0) return
    event.preventDefault()
    if (management?.active) {
      management.toggle(item)
      return
    }
    actions.open(item, openTarget(event, settings.newTab))
  }
  return (
    <div
      className="bookmark-cell"
      data-item-id={item.id}
      data-checked={
        (management?.active && management.selectedIds.has(item.id)) || undefined
      }
      data-drop={management?.drop === item.id || undefined}
    >
      <ContextMenu
        onOpenChange={(open) => {
          if (open) setMenuMounted(true)
          setPreviewOpen(false)
        }}
      >
        <HoverCard
          open={previewOpen}
          onOpenChange={(open) => {
            // Delayed hover/focus must not put a preview above an active action.
            if (
              !open ||
              (trigger.current?.matches(":hover, :focus-visible") &&
                !management?.active &&
                !management?.drop &&
                !document.querySelector(
                  '[role="menu"], [role="dialog"], [role="alertdialog"]'
                ))
            )
              setPreviewOpen(open)
          }}
          openDelay={650}
          closeDelay={100}
        >
          <ContextMenuTrigger asChild>
            <HoverCardTrigger asChild>
              <a
                ref={trigger}
                href={navigableUrl}
                role={navigableUrl ? undefined : "button"}
                onKeyDown={(event) => {
                  if (!navigableUrl && ["Enter", " "].includes(event.key)) {
                    event.preventDefault()
                    actions.copy(item.url)
                  }
                }}
                onClick={activate}
                onAuxClick={(event) => {
                  if (event.button === 1) {
                    event.preventDefault()
                    if (!management?.active)
                      actions.open(item, openTarget(event, settings.newTab))
                  }
                }}
                target={settings.newTab ? "_blank" : undefined}
                tabIndex={management?.active ? -1 : 0}
                rel="noopener noreferrer"
                data-bookmark-id={item.id}
                data-clicks={count}
                data-tone={brand.tone}
                data-pinned={pinned || undefined}
                onBlur={() => setPreviewOpen(false)}
                className="bookmark-card shortcut shortcut-face"
                draggable={!item.readOnly}
                onDragStart={(event) => {
                  setPreviewOpen(false)
                  management?.dragStart(event, item)
                }}
                onDragEnd={() => management?.dragEnd()}
                onDragOver={(event) => {
                  if (reorder)
                    management?.dragOver(event, item.id, item.readOnly)
                }}
                onDragLeave={(event) => {
                  if (
                    !event.currentTarget.contains(
                      event.relatedTarget as Node | null
                    )
                  )
                    management?.dragLeave()
                }}
                onDrop={(event) => {
                  const bounds = event.currentTarget.getBoundingClientRect()
                  if (reorder && item.parentId)
                    management?.dropOn(
                      event,
                      {
                        parentId: item.parentId,
                        anchorId: item.id,
                        after: event.clientX > bounds.left + bounds.width / 2,
                      },
                      item.readOnly
                    )
                }}
                aria-label={`${item.title} · ${domainOf(item.url)}`}
              >
                {settings.iconMode === "favicon" && (
                  <Favicon
                    artwork
                    url={item.url}
                    label={item.title}
                    online={settings.onlineIcons}
                  />
                )}
                <span className="bookmark-copy">
                  <span className="bookmark-title">
                    <Highlight text={item.title} query={query} />
                  </span>
                </span>
                {pinned && !management?.active && (
                  <Pin className="pin-mark" aria-label="已固定" />
                )}
              </a>
            </HoverCardTrigger>
          </ContextMenuTrigger>
          <HoverCardContent
            onFocusOutside={() => setPreviewOpen(false)}
            side="top"
            className="shortcut-tooltip w-fit max-w-64"
          >
            <div className="flex min-w-0 flex-col items-center gap-1">
              <span className="line-clamp-2 break-all">{item.title}</span>
              {query && previewOpen && (
                <span className="line-clamp-2 text-xs break-all text-muted-foreground">
                  {
                    management?.folders.find(
                      (folder) => folder.id === item.parentId
                    )?.path
                  }
                </span>
              )}
              {settings.showDomain && (
                <span className="max-w-full truncate text-xs text-muted-foreground">
                  {domainOf(item.url)}
                </span>
              )}
            </div>
          </HoverCardContent>
        </HoverCard>
        {menuMounted && (
          <ContextMenuContent collisionPadding={12} className="w-48">
            <ContextMenuGroup>
              <ContextMenuItem
                disabled={!navigableUrl}
                onSelect={() => actions.open(item, "foreground")}
              >
                <ExternalLink />
                在新标签页打开
              </ContextMenuItem>
              <ContextMenuItem
                disabled={!navigableUrl}
                onSelect={() => actions.togglePin(item)}
              >
                {pinned ? <PinOff /> : <Pin />}
                {pinned ? "取消首页固定" : "固定到首页"}
              </ContextMenuItem>
              <ContextMenuItem
                disabled={item.readOnly}
                onSelect={() => actions.edit(item)}
              >
                <Pencil />
                编辑书签
              </ContextMenuItem>
              <ContextMenuItem
                disabled={item.readOnly || management?.active}
                onSelect={() => management?.moveOne(item)}
              >
                <FolderInput />
                移动到文件夹
              </ContextMenuItem>
              <ContextMenuItem
                disabled={item.readOnly}
                onSelect={() => management?.toggle(item)}
              >
                <ListChecks />
                {management?.active
                  ? management.selectedIds.has(item.id)
                    ? "取消选择"
                    : "选择书签"
                  : "多选"}
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => actions.copy(item.url)}>
                <Copy />
                复制网址
              </ContextMenuItem>
            </ContextMenuGroup>
            <ContextMenuSeparator />
            <ContextMenuGroup>
              <ContextMenuItem
                disabled={item.readOnly}
                onSelect={() => actions.move(item, -1)}
              >
                <ArrowUp />
                上移
              </ContextMenuItem>
              <ContextMenuItem
                disabled={item.readOnly}
                onSelect={() => actions.move(item, 1)}
              >
                <ArrowDown />
                下移
              </ContextMenuItem>
            </ContextMenuGroup>
            <ContextMenuSeparator />
            <ContextMenuGroup>
              <ContextMenuItem
                disabled={item.readOnly}
                variant="destructive"
                onSelect={() => actions.remove(item)}
              >
                <Trash2 />
                删除书签
              </ContextMenuItem>
            </ContextMenuGroup>
          </ContextMenuContent>
        )}
      </ContextMenu>
      <BookmarkCheckbox item={item} />
    </div>
  )
})
