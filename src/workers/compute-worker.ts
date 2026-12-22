import { COMPUTE_VERSION } from "../lib/compute-client"
const cancelled = new Set<number>()
import type * as SearchModule from "../lib/search"
let searchModule: typeof SearchModule | undefined
let searchIndex: ReturnType<typeof SearchModule.createSearchIndex> = []
let folderIndex: ReturnType<typeof SearchModule.createSearchIndex> = []
let searchRevision = -1
self.onmessage = async (event) => {
  const { version, id, task, payload, session, dataRevision, requestRevision } =
    event.data
  if (task === "cancel") {
    cancelled.add(id)
    if (cancelled.size > 128) cancelled.delete(cancelled.values().next().value!)
    return
  }
  const respond = (result: object) => {
    if (!cancelled.delete(id))
      self.postMessage({
        version: COMPUTE_VERSION,
        id,
        session,
        dataRevision,
        requestRevision,
        ...result,
      })
  }
  try {
    if (version !== COMPUTE_VERSION) throw new Error("计算版本不兼容")
    if (task === "search-index") {
      searchModule ??= await import("../lib/search")
      searchIndex = searchModule.createSearchIndex(
        payload.items,
        payload.folders
      )
      folderIndex = searchModule.createFolderSearchIndex(payload.folders)
      searchRevision = payload.revision
      respond({ value: searchRevision })
    } else if (task === "search") {
      respond({
        value: {
          revision: searchRevision,
          ids: searchModule!
            .searchBookmarks(
              searchIndex,
              payload.query,
              payload.clicks,
              payload.recent
            )
            .map((item) => item.id),
          folderIds: searchModule!
            .searchBookmarks(folderIndex, payload.query)
            .map((item) => item.id),
        },
      })
    }
  } catch (error) {
    respond({
      error: error instanceof Error ? error.message : "计算失败",
    })
  }
}
