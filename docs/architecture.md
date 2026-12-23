# 架构与维护约束

## 产品与领域边界

本扩展覆盖浏览器新标签页。UI 通过仓库操作 Chrome 书签，不维护第二套书签树。真实目录始终由 Chrome 的节点 ID、parentId、folderType 和 unmodifiable 决定。不可向不可见的根节点 0 写入，不能重命名、移动、删除系统目录，受管理节点只读。

主页面组合 shadcn 的 Tabs、ToggleGroup、Card、Avatar、ContextMenu、DropdownMenu、Popover、Command、Dialog、AlertDialog、Field、Switch、Slider、Tooltip、Badge、Table、Progress 和 Sonner。领域规则不写进 `components/ui`，品牌色用于缺少图标时的文字占位。

EditorDialog 统一书签、文件夹和导入的布局与提交交互：标题和操作区固定，表单内容在必要时独立滚动；提交禁用、关闭保护和忙碌状态由同一组件管理，验证与数据写入仍归各编辑器及仓库层。文件夹选择器与新建入口组合官方 ButtonGroup，明确使用可收缩列而不是将 `w-full` 与固定宽按钮相加；Popover 随触发器宽度布局，并限制在视口可用空间中。

App 汇总「全部」、当前文件夹或完整搜索结果，交给同一个 Launcher 渲染。AppHeader 只保留新建、主题和偏好入口。FolderDock 提供文件夹切换、拖放目标和右键菜单。BookmarkManagement 按当前分组和搜索词限定选择范围，多选时由 SelectionBar 占用搜索框的位置。use-library-actions 和 LibraryDialogs 处理编辑、删除、导入等操作。

use-bookmark-search 分开记录搜索框的输入和网格已显示的结果。只有相同查询返回的新数据才会更新网格，打开其他搜索操作不会清空背景。退出搜索时恢复原分组的分页位置。

`homeFolderId` 保存当前分组，恢复备份时映射到新 ID。旧版的布局、折叠状态和独立目录选择会被忽略。只有「全部」按完整网址去重并把固定项放在最前面。文件夹内只显示直属书签，保留每个浏览器节点。已删除的分组会回退到「全部」。

新标签页在 React 载入前通过本地同步脚本确定亮暗背景和 color-scheme，符合 MV3 的本地脚本策略。首屏数据就绪后，字体和可见图标共用最多 120 毫秒的准备时间。整个页面只做一次 180ms 透明度过渡；加载占位不在短暂读取阶段闪现。后续切换与首次打开分别控制，减少动态效果直接显示。启动异常的 3 秒兜底只解除展示屏障，不改变数据。

## 数据与失败恢复

存储文档包含 `schemaVersion`、`revision`、`updatedAt`、`data`。当前为 schema 1；升级时应新增明确迁移分支，并保留未知版本拒写行为。每个键最多保留最近三次迁移或恢复前的原始数据，恢复副本位于 `tabnest:recovery:<原键>`。

Web Locks 按存储键和书签写操作串行化同源页面的操作；设置只提交变更字段，计数采用读取后合并。降级队列只能保护当前页面，不能替代支持 Web Locks 的正式浏览器。UI 丢弃过时请求，失败设置恢复到已确认状态；异常书签数据不会被样例数据覆盖。

编辑时比较旧 title、url、parentId，避免覆盖已发现的并发修改。需要先移动再更新的操作在失败时尝试恢复原位置；无法恢复时报告部分成功。删除文件夹前校验确认时的内容快照。Chrome API 没有事务或条件更新，因此其他扩展及浏览器原生管理器在校验后的极短窗口内仍可能修改数据，不能声称强事务一致性。

导入在一个全新文件夹中完成。校验全部数据后才写入；发生失败时只清理本次导入创建的节点。如果导入目录被其他操作加入了新内容，保留目录并报告部分导入，避免误删已有内容。

## 布局与性能

启动台由 `Launcher`、`FolderDock` 和共享书签组件组成。可用宽高、间距和缩放决定每页列数和行数。只挂载当前页。底栏使用 shadcn 的线形 Tabs 和文件夹原名，当前分组以文字下方的细线标记。CSS 网格为「全部」保留完整宽度，其他分组按剩余宽度截断。底栏用 ResizeObserver 测量文字宽度并记录位置。选中标记只改变 transform，悬停时点击范围和文字位置保持不变。

`useFolderTransition` 根据目标文件夹在目录中的位置决定切换方向。切换时只复制当前可见图标与文字，放在不可聚焦、不能点击的临时层里。Web Animations API 同步播放离场和入场动画，结束后立即清理临时内容。新网格在移动中可以直接点击和拖放。连续切换以最后一次选择为准，系统要求减少动态效果时直接切换。

`icon-quality.ts` 通过相邻像素发生变化的位置检测重复的像素块。浏览器用重复像素放大图标时，可据此还原较小的图像。源图已经模糊或经平滑插值时无法可靠还原细节。优先使用本地资源，在线模式仅尝试原站图标。每个标签页在内存中缓存至多 256 条本地图标检测结果。读取期间为图标保留位置，只有所有可用来源都失败后才显示首字母。内置图标由 `tools/shortcut-art.mjs` 从现有素材生成。

常规窗口下书签网格在可用高度内分页，支持滚轮、滑动和键盘翻页。跨页导航会在新一页挂载后把焦点交给目标图标。极矮窗口保留 document 原生滚动。Radix 管理弹窗背景滚动锁与焦点。

浏览器运行器移除了 Puppeteer 默认的 `--hide-scrollbars`，避免测试环境掩盖 Windows 经典滚动条问题。`test:scroll` 在真实滚动条环境逐帧检查菜单、Dialog、AlertDialog 和嵌套文件夹选择器切换期间的卡片位置、画布宽高和滚动位置，同时检查模态焦点、背景锁定、搜索键盘定位和首尾内容可达性；预览与实际安装的扩展使用独立测试书签。

书签 HoverCard 使用受控状态：右键菜单切换时关闭预览，已有菜单或模态弹窗时拒绝延迟的预览打开请求，避免其抢占浮层顺序并吞掉用于关闭当前操作的 Esc。

新标签页不预热搜索索引，打开搜索时才加载拼音模块；计算 Worker 使用 ES 模块和动态导入。Worker 和本地搜索索引闲置 30 秒后释放，下一次搜索重新准备索引。书签网格只挂载当前页。当前标签页导航将计数和最近打开提交给按事件启动的 MV3 service worker，页面立即跳转；记录使用现有独立文档和 Web Locks，无新增权限、网络或常驻业务服务。

## 恢复与构建

恢复格式 tabnest-recovery v1 与普通备份分开；导出直接读取原始存储。导入先校验各部分，损坏与未知版本不写回，计数采用最大值合并。最外层错误边界包围主题和应用。

构建身份摘要覆盖源码、依赖锁和构建输入，不包含生成文档和时间戳。第三方许可由 `node tools/third-party.mjs` 汇总到 `THIRD_PARTY_NOTICES.md`，随扩展打包。

## 本地构建与跨平台验收

1. 运行 `npm run build` 更新 `dist`，再运行 `node tools/candidate.mjs`。安装包、校验文件、发布报告 `release-report.json` 和批次信息 `candidate.json` 都保存在 `artifacts/`。
2. 在其他平台运行 `node tools/unpack-candidate.mjs` 解包同一份候选包。各平台运行 `npm run check:candidate` 检查功能和性能，验收期间保持构建不变。
3. 完整发布验收还需运行 `node tools/release-checks.mjs`，覆盖 CPU 降速、真实扩展性能、30 分钟持续交互、重启、标签页丢弃和内存对照。保留 `artifacts/baseline-2.7.0/` 下的基线 ZIP 与校验文件。Windows 通过 `MINIMUM_CHROME_PATH` 指定最低支持版本的 Chrome。
4. 将各平台报告合并到 `artifacts/runs/<batch>/`，依次运行 `node tools/verification-release.mjs`、`node tools/acceptance-report.mjs` 和 `node tools/source-release.mjs`。缺失、失败或来自其他批次和构建的报告会阻止聚合。
