import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react"
import {
  Bookmark,
  Plus,
  FolderPlus,
  Upload,
  Download,
  BarChart3,
  Settings2,
  RotateCcw,
  Copy,
} from "lucide-react"
import { BookmarkManagement } from "@/components/bookmark-management"
import { AppHeader } from "@/components/app-header"
import { Launcher } from "@/components/launcher"
import { LibraryDialogs } from "@/components/library-dialogs"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useBookmarks } from "@/hooks/use-bookmarks"
import { useBookmarkSearch } from "@/hooks/use-bookmark-search"
import { useLibraryActions } from "@/hooks/use-library-actions"
import { useStartupReveal } from "@/hooks/use-startup-reveal"
import { defaultFolderId, sortItems } from "@/lib/bookmarks"
import { homeBookmarks } from "@/lib/shortcuts"
import { loadPendingOperations } from "@/lib/operations"
import { toast } from "sonner"

const SettingsDialog = lazy(() =>
  import("@/components/settings-dialog").then((module) => ({
    default: module.SettingsDialog,
  }))
)
const StatsDialog = lazy(() => import("@/components/stats-dialog"))
const RecoveryDialog = lazy(() => import("@/components/recovery-dialog"))
const SearchDialog = lazy(() => import("@/components/search-dialog"))
const DuplicateDialog = lazy(() => import("@/components/duplicate-dialog"))

export default function App() {
  const {
    groups,
    folders,
    settings,
    settingsReady,
    patchSettings,
    clicks,
    recent,
    recordClick,
    loading,
    error,
    reload,
    retry,
  } = useBookmarks()
  useStartupReveal(!loading && settingsReady)
  const [utility, setUtility] = useState<
    "settings" | "stats" | "recovery" | "duplicates" | null
  >(null)
  useEffect(() => {
    let alive = true
    void loadPendingOperations()
      .then((records) => {
        if (alive && records.length)
          toast("有待检查的导入或恢复", {
            duration: Infinity,
            action: { label: "查看", onClick: () => setUtility("recovery") },
          })
      })
      .catch(() => {
        if (alive) toast.error("操作记录读取失败")
      })
    return () => {
      alive = false
    }
  }, [])
  const library = useLibraryActions({
    data: { groups, folders },
    settings,
    patchSettings,
    recordClick,
    reload,
  })
  const items = useMemo(() => groups.flatMap((group) => group.items), [groups])
  const search = useBookmarkSearch(
    items,
    folders,
    settings.sort,
    clicks,
    recent
  )
  const active = folders.find((folder) => folder.id === settings.homeFolderId)
  const destinationId = active?.id ?? defaultFolderId(folders)
  const destination =
    active ?? folders.find((folder) => folder.id === destinationId)
  const writable = !!destination && !destination.readOnly && !loading && !error
  const current = useMemo(() => {
    if (search.active) return search.pageResults
    const source = active
      ? (groups.find((group) => group.id === active.id)?.items ?? [])
      : items
    const ordered =
      settings.sort === "name" ? sortItems(source, "name") : source
    return active ? ordered : homeBookmarks(ordered, settings.pinnedUrls)
  }, [
    search.active,
    search.pageResults,
    active,
    groups,
    items,
    settings.sort,
    settings.pinnedUrls,
  ])

  function switchFolder(homeFolderId: string) {
    search.clear()
    if (homeFolderId !== settings.homeFolderId)
      void patchSettings({ homeFolderId })
  }
  const [focusRequest, setFocusRequest] = useState<{ id: string }>()
  useLayoutEffect(() => {
    if (!focusRequest) return
    const tab = document.querySelector<HTMLElement>(
      '.launcher-tabs [aria-selected="true"]'
    )
    if (tab?.dataset.folderId === focusRequest.id)
      tab.focus({ preventScroll: true })
  }, [focusRequest])
  function locateFolder(id: string) {
    setUtility(null)
    switchFolder(id)
    setFocusRequest({ id })
  }
  async function onMoved() {
    if (settings.sort !== "default") await patchSettings({ sort: "default" })
    await reload()
  }

  return (
    <TooltipProvider delayDuration={350}>
      <BookmarkManagement
        scope={JSON.stringify([active?.id, search.pageQuery])}
        items={current}
        folders={folders}
        onDelete={library.deleteMany}
        onMoved={onMoved}
      >
        <div className="app-shell" data-font-scale={settings.fontScale}>
          <AppHeader
            onAdd={() => library.add(destination?.id)}
            onNewFolder={() =>
              library.editFolder({ parentId: destination?.id })
            }
            onSettings={() => setUtility("settings")}
            writable={writable}
          />
          <main className="view-panel">
            <div className="main-content">
              <h1 className="sr-only">新标签页</h1>
              {loading ? (
                <LoadingGrid />
              ) : error ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Bookmark />
                    </EmptyMedia>
                    <EmptyTitle>书签读取失败</EmptyTitle>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button variant="outline" onClick={() => void retry()}>
                      重新加载
                    </Button>
                  </EmptyContent>
                </Empty>
              ) : (
                <Launcher
                  items={current}
                  active={active}
                  groups={groups}
                  folders={folders}
                  settings={settings}
                  search={search}
                  clicks={clicks}
                  library={library}
                  onFolderChange={switchFolder}
                  onSort={(sort) => patchSettings({ sort })}
                  onAdd={() => library.add(destination?.id)}
                  writable={writable}
                />
              )}
            </div>
          </main>
          <Suspense fallback={null}>
            {search.paletteOpen && (
              <SearchDialog
                search={search}
                folders={folders}
                onOpen={library.actions.open}
                onLocate={locateFolder}
                actions={[
                  {
                    id: "new",
                    label: "新建书签",
                    icon: Plus,
                    run: () => library.add(destination?.id),
                    disabled: !writable,
                  },
                  {
                    id: "folder",
                    label: "新建文件夹",
                    icon: FolderPlus,
                    run: () =>
                      library.editFolder({ parentId: destination?.id }),
                    disabled: !writable,
                  },
                  {
                    id: "import",
                    label: "导入书签",
                    icon: Upload,
                    run: library.importBookmarks,
                  },
                  {
                    id: "export",
                    label: "导出书签",
                    icon: Download,
                    run: library.exportBookmarks,
                  },
                  {
                    id: "duplicates",
                    label: "重复书签",
                    icon: Copy,
                    run: () => setUtility("duplicates"),
                  },
                  {
                    id: "stats",
                    label: "统计",
                    icon: BarChart3,
                    run: () => setUtility("stats"),
                  },
                  {
                    id: "settings",
                    label: "设置",
                    icon: Settings2,
                    run: () => setUtility("settings"),
                  },
                  {
                    id: "recovery",
                    label: "最近删除",
                    icon: RotateCcw,
                    run: () => setUtility("recovery"),
                  },
                ]}
              />
            )}
            {utility === "duplicates" && (
              <DuplicateDialog
                items={items}
                folders={folders}
                onClose={() => setUtility(null)}
                onDelete={library.deleteMany}
              />
            )}
            {utility === "settings" && (
              <SettingsDialog
                open
                onOpenChange={(open) => {
                  if (!open) setUtility(null)
                }}
                settings={settings}
                onChange={patchSettings}
                onImport={() => {
                  setUtility(null)
                  library.importBookmarks()
                }}
                onExport={library.exportBookmarks}
                onFullExport={library.exportFullBackup}
                onHtmlExport={library.exportHtml}
                onRecovery={() => setUtility("recovery")}
              />
            )}
            {utility === "stats" && (
              <StatsDialog
                groups={groups}
                clicks={clicks}
                onOpen={library.actions.open}
                onClose={() => setUtility(null)}
                onDuplicates={() => {
                  setUtility("duplicates")
                }}
              />
            )}
            {utility === "recovery" && (
              <RecoveryDialog
                onClose={() => setUtility(null)}
                onRestored={reload}
                onLocate={locateFolder}
              />
            )}
          </Suspense>
          <LibraryDialogs
            onFolderCreated={locateFolder}
            library={library}
            folders={folders}
            reload={reload}
          />
        </div>
      </BookmarkManagement>
    </TooltipProvider>
  )
}

function LoadingGrid() {
  return (
    <div className="loading-grid">
      {Array.from({ length: 12 }, (_, index) => (
        <Skeleton key={index} className="h-28 rounded-2xl" />
      ))}
    </div>
  )
}
