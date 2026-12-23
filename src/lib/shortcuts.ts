import type { BookmarkItem } from "./types"

// Only “全部” groups identical URLs. Folder views and search keep every Chrome node.
export function homeBookmarks(items: BookmarkItem[], pinnedUrls: string[]) {
  const byUrl = new Map<string, BookmarkItem>()
  for (const item of items) {
    if (!byUrl.has(item.url)) byUrl.set(item.url, item)
  }
  const first: BookmarkItem[] = []
  for (const url of pinnedUrls) {
    const item = byUrl.get(url)
    if (!item) continue
    first.push(item)
    byUrl.delete(url)
  }
  return first.concat([...byUrl.values()])
}
