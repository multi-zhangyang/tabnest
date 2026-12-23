import { useEffect, useMemo, useState } from "react"
import { sortItems } from "@/lib/bookmarks"
import { searchLibrary, warmSearch } from "@/lib/search-service"
import type { BookmarkFolder, BookmarkItem, SortKey } from "@/lib/types"
import { recentBookmarks } from "@/lib/recent"
import type { RecentOpen } from "@/lib/recent"
import { retainCompute } from "@/lib/compute-client"

export function useBookmarkSearch(
  items: BookmarkItem[],
  folders: BookmarkFolder[],
  sort: SortKey,
  clicks: Record<string, number> = {},
  recent: RecentOpen[] = []
) {
  const [query, setQuery] = useState("")
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [matches, setMatches] = useState<{
    query: string
    items: BookmarkItem[]
    folders: BookmarkFolder[]
  }>({ query: "", items: [], folders: [] })
  // The open palette can have a different query from the results underneath it.
  const [page, setPage] = useState<{
    query: string
    items: BookmarkItem[]
  } | null>(null)
  const pageQuery = page?.query ?? ""
  const queryActive = !!query.trim()
  const pending = queryActive && matches.query !== query
  const rankedClicks = queryActive ? clicks : undefined
  const rankedRecent = queryActive ? recent : undefined
  useEffect(() => {
    if (paletteOpen) return retainCompute()
  }, [paletteOpen])
  useEffect(() => {
    if (!paletteOpen || (!items.length && !folders.length)) return
    void warmSearch(items, folders).catch(() => {})
  }, [items, folders, paletteOpen])
  useEffect(() => {
    let current = true
    function finish(result: {
      items: BookmarkItem[]
      folders: BookmarkFolder[]
    }) {
      if (!current) return
      setMatches({ query, ...result })
      setPage((previous) =>
        previous?.query === query ? { query, items: result.items } : previous
      )
    }
    void searchLibrary(items, folders, query, rankedClicks, rankedRecent)
      .then(finish)
      .catch(() => finish({ items: [], folders: [] }))
    return () => {
      current = false
    }
  }, [items, folders, query, rankedClicks, rankedRecent])
  const results = useMemo(
    () =>
      sort === "name" && queryActive
        ? sortItems(matches.items, sort)
        : matches.items,
    [matches, sort, queryActive]
  )
  const recentResults = useMemo(
    () => recentBookmarks(items, recent),
    [items, recent]
  )
  const active = !!page
  const pageResults = useMemo(
    () =>
      !page ? [] : sort === "name" ? sortItems(page.items, sort) : page.items,
    [page, sort]
  )
  function clear() {
    setQuery("")
    setPage(null)
  }
  useEffect(() => {
    const shortcut = (event: globalThis.KeyboardEvent) => {
      if (
        event.isComposing ||
        event.defaultPrevented ||
        document.querySelector(
          '[role="dialog"], [role="alertdialog"], [role="menu"], .management-bar'
        )
      )
        return
      if (event.key === "Escape" && active) clear()
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setPaletteOpen(true)
      }
    }
    // A passive site preview must not consume Escape before the results can close.
    window.addEventListener("keydown", shortcut, true)
    return () => window.removeEventListener("keydown", shortcut, true)
  }, [active])
  return {
    query,
    pageQuery,
    paletteOpen,
    pending,
    openPalette: () => {
      setQuery(pageQuery)
      setPaletteOpen(true)
    },
    closePalette: () => {
      setQuery(pageQuery)
      setPaletteOpen(false)
    },
    showAll: () => {
      setPage({ query, items: matches.items })
      setPaletteOpen(false)
    },
    pageResults,
    active,
    results,
    recentResults,
    folderResults: queryActive && !pending ? matches.folders : [],
    clear,
    change: setQuery,
  }
}

export type BookmarkSearch = ReturnType<typeof useBookmarkSearch>
