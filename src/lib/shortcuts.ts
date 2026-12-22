import type { BookmarkItem } from "./types"

// Only the home page groups identical URLs. The library keeps every Chrome node.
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
