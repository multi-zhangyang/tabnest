import type { BookmarkFolder, BookmarkItem } from "./types"
import { pinyin } from "pinyin-pro"
import { normalizeSearch as normalize, queryTokens } from "./search-tokens"
import type { RecentOpen } from "./recent"
import { safeUrl } from "./urls"
export { queryTokens } from "./search-tokens"

const transliteration = (text: string) => {
  if (!/[\u3400-\u9fff]/.test(text)) return ""
  const words = pinyin(text, { toneType: "none", type: "array" })
  return normalize(`${words.join("")} ${words.map((word) => word[0]).join("")}`)
}

export function createSearchIndex(
  items: BookmarkItem[],
  folders: BookmarkFolder[]
) {
  const paths = new Map(
    folders.map((folder) => [folder.id, normalize(folder.path)])
  )
  const pathLatin = new Map(
    folders.map((folder) => [folder.id, transliteration(folder.path)])
  )
  return items.map((item) => ({
    item,
    canonicalUrl: safeUrl(item.url) || "",
    title: normalize(item.title),
    latin: `${transliteration(item.title)} ${pathLatin.get(item.parentId || "") || ""}`,
    url: normalize(item.url),
    path: paths.get(item.parentId || "") || "",
  }))
}

export function createFolderSearchIndex(folders: BookmarkFolder[]) {
  return createSearchIndex(
    folders.map((folder) => ({
      id: folder.id,
      title: folder.title,
      parentId: folder.id,
      url: "",
    })),
    folders
  )
}

export function searchBookmarks(
  index: ReturnType<typeof createSearchIndex>,
  query: string,
  clicks: Record<string, number> | Float64Array = {},
  recent: RecentOpen[] = []
) {
  const tokens = queryTokens(query)
  if (!tokens.length) return index.map((entry) => entry.item)
  const phrase = tokens.join(" ")
  const lastOpened = new Map(recent.map((row) => [row.url, row.openedAt]))
  const ranked = []
  entries: for (const [position, entry] of index.entries()) {
    let score =
      entry.title === phrase ? 100 : entry.title.startsWith(phrase) ? 40 : 0
    for (const token of tokens) {
      if (entry.title.includes(token)) score += 12
      else if (entry.url.includes(token)) score += 6
      else if (entry.path.includes(token)) score += 2
      else if (entry.latin.includes(token)) score += 4
      else continue entries
    }
    ranked.push({
      item: entry.item,
      score,
      exact: entry.title === phrase,
      clicks:
        clicks instanceof Float64Array
          ? clicks[position]
          : clicks[entry.item.url] || 0,
      opened: lastOpened.get(entry.canonicalUrl) || 0,
    })
  }
  return ranked
    .sort(
      (a, b) =>
        Number(b.exact) - Number(a.exact) ||
        b.score - a.score ||
        b.clicks - a.clicks ||
        b.opened - a.opened
    )
    .map((entry) => entry.item)
}
