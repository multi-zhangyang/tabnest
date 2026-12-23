import {
  X,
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

export function SearchTrigger({ search }: { search: BookmarkSearch }) {
  return (
    <div className="launch-search">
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
        {search.active ? (
          <span className="result-count" role="status">
            共 {search.pageResults.length} 项
          </span>
        ) : (
          <Kbd>
            {/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}
          </Kbd>
        )}
      </Button>
      {search.active && (
        <Button
          variant="ghost"
          size="icon"
          aria-label="清空搜索"
          onClick={search.clear}
        >
          <X />
        </Button>
      )}
    </div>
  )
}

export function AppHeader({
  onAdd,
  onNewFolder,
  onSettings,
  writable,
}: {
  onAdd: () => void
  onNewFolder: () => void
  onSettings: () => void
  writable: boolean
}) {
  const { setTheme } = useTheme()
  return (
    <header className="app-header">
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
