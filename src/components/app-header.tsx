import {
  ArrowLeft,
  BarChart3,
  FolderPlus,
  Moon,
  Plus,
  Search,
  SlidersHorizontal,
  Sun,
} from "lucide-react"
import type { BookmarkSearch } from "@/hooks/use-bookmark-search"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useTheme } from "./theme-provider"
import { useBookmarkManagement } from "./bookmark-management"

export function SearchTrigger({ search }: { search: BookmarkSearch }) {
  return (
    <Button
      variant="ghost"
      className="search-field search-trigger"
      aria-label="打开搜索"
      onClick={search.openPalette}
    >
      <Search data-icon="inline-start" />
      <span className="flex-1 truncate text-left">
        {search.pageQuery || "搜索书签、文件夹或操作"}
      </span>
      <Kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}</Kbd>
    </Button>
  )
}

export function AppHeader({
  home,
  onNavigate,
  search,
  onAdd,
  onNewFolder,
  onStats,
  onSettings,
  writable,
}: {
  home: boolean
  onNavigate: (home: boolean) => void
  search: BookmarkSearch
  onAdd: () => void
  onNewFolder: () => void
  onStats: () => void
  onSettings: () => void
  writable: boolean
}) {
  const { setTheme } = useTheme()
  const management = useBookmarkManagement()
  function navigate() {
    management?.clear()
    onNavigate(!home)
  }
  return (
    <header className="app-header">
      {!home && (
        <Button
          variant="ghost"
          className="back-home"
          onClick={navigate}
          aria-label="返回首页"
        >
          <ArrowLeft data-icon="inline-start" />
          <span>首页</span>
        </Button>
      )}
      {!home && <SearchTrigger search={search} />}
      <div className="header-tools">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              aria-label="新建"
              title="新建"
              disabled={!writable}
            >
              <Plus />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuItem onSelect={onAdd}>
                <Plus />
                新建书签
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onNewFolder}>
                <FolderPlus />
                新建文件夹
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {!home && (
          <Button
            size="icon"
            variant="ghost"
            onClick={onStats}
            aria-label="统计"
            title="统计"
          >
            <BarChart3 />
          </Button>
        )}
        <Button
          size="icon"
          variant="ghost"
          title="切换主题 (D)"
          aria-label="切换主题"
          onClick={() =>
            setTheme(
              document.documentElement.classList.contains("dark")
                ? "light"
                : "dark"
            )
          }
        >
          <Moon className="day-switch" />
          <Sun className="night-switch" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          onClick={onSettings}
          aria-label="外观与偏好"
          title="外观与偏好"
        >
          <SlidersHorizontal />
        </Button>
      </div>
    </header>
  )
}
