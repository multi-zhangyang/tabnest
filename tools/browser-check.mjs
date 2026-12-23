import { launchBrowser, openPreview, servePreview } from "./runtime.mjs"
import axe from "axe-core"
import { AxePuppeteer } from "@axe-core/puppeteer"
import assert from "node:assert/strict"
import { mkdir, writeFile } from "node:fs/promises"
import { sectionFixture } from "./section-fixture.mjs"
import { openSearch, showSearchResults } from "./search-helpers.mjs"

const preview = await servePreview()
const browser = await launchBrowser()
const errors = [],
  checks = []
const base = preview.url
await mkdir("artifacts", { recursive: true })
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
try {
  const page = await browser.newPage()
  page.on("pageerror", (error) => errors.push(error.message))
  const click = async (selector, text) => {
    await page.waitForFunction(
      (selector, text) =>
        [...document.querySelectorAll(selector)].some(
          (el) => el.textContent.trim() === text
        ),
      {},
      selector,
      text
    )
    const element = await page.evaluateHandle(
      (selector, text) =>
        [...document.querySelectorAll(selector)].find(
          (el) => el.textContent.trim() === text
        ),
      selector,
      text
    )
    await element.asElement().asLocator().click()
    await element.dispose()
    await delay(180)
  }
  const aria = async (label) => {
    await page.locator(`[aria-label="${label}"]`).click()
    await delay(180)
  }
  const toggleTheme = async () => {
    const dark = await page.evaluate(() =>
      document.documentElement.classList.contains("dark")
    )
    await aria("外观与偏好")
    await page.waitForSelector(".settings-dialog")
    await aria(dark ? "浅色" : "深色")
    await page.keyboard.press("Escape")
  }
  const newBookmark = async () => {
    await aria("新建")
    await click('[role="menuitem"]', "新建书签")
  }
  const openData = async () => {
    await aria("外观与偏好")
    await click('.settings-dialog [role="tab"]', "数据")
  }
  const shot = async (name) => {
    await page.mouse.move(0, 0)
    await delay(550)
    await page.screenshot({ path: `artifacts/${name}.png`, fullPage: true })
  }
  async function geometry() {
    await page.mouse.move(0, 0)
    await delay(550)
    return page.evaluate(() => {
      const cards = [...document.querySelectorAll(".shortcut")].map((el) => {
        const b = el.getBoundingClientRect()
        const content = [...el.querySelectorAll(".site-icon, .bookmark-copy")]
          .filter((child) => child.getClientRects().length)
          .map((child) => child.getBoundingClientRect())
        return {
          id: el.dataset.bookmarkId,
          x: b.x,
          y: b.y,
          right: b.right,
          bottom: b.bottom,
          width: b.width,
          height: b.height,
          contentOverflows: content.some(
            (c) =>
              c.top < b.top - 1 ||
              c.bottom > b.bottom + 1 ||
              c.left < b.left - 1 ||
              c.right > b.right + 1
          ),
        }
      })
      let overlaps = 0
      for (let i = 0; i < cards.length; i++)
        for (let j = i + 1; j < cards.length; j++) {
          const a = cards[i],
            b = cards[j]
          if (
            Math.min(a.right, b.right) - Math.max(a.x, b.x) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 1
          )
            overlaps++
        }
      return {
        count: cards.length,
        overlaps,
        contentOverflows: cards
          .filter((c) => c.contentOverflows)
          .map((c) => c.id),
        horizontalOverflow: Math.max(
          0,
          document.documentElement.scrollWidth - innerWidth
        ),
        verticalOverflow: document.documentElement.scrollHeight - innerHeight,
        outOfCanvas: [...document.querySelectorAll(".shortcut")]
          .filter((el) => {
            const card = el.getBoundingClientRect(),
              canvas = el.closest(".launcher-links").getBoundingClientRect()
            return (
              card.top < canvas.top - 1 ||
              card.left < canvas.left - 1 ||
              card.right > canvas.right + 1 ||
              card.bottom > canvas.bottom + 1
            )
          })
          .map((el) => el.dataset.bookmarkId),
      }
    })
  }
  await openPreview(page, base, { waitUntil: "networkidle0" })
  await page.waitForSelector(".shortcut")
  assert.equal((await geometry()).count, 24)
  await toggleTheme()
  for (const [width, height, name] of [
    [1440, 900, "home-dark"],
    [1820, 864, "home-wide"],
    [1024, 768, "home-laptop"],
    [390, 844, "home-mobile"],
  ]) {
    await page.setViewport({ width, height, deviceScaleFactor: 1 })
    const result = await geometry()
    assert.equal(result.overlaps, 0, name)
    assert.equal(result.horizontalOverflow, 0, name)
    assert.deepEqual(result.outOfCanvas, [], name)
    assert.deepEqual(result.contentOverflows, [], name)
    checks.push({ name, ...result })
    await shot(name)
  }
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
  await delay(240)
  const initial = await page.$eval('[data-bookmark-id="b2"]', (el) => ({
    area: el.offsetWidth * el.offsetHeight,
    icon: el.querySelector(".site-icon").getBoundingClientRect().width,
    clicks: Number(el.dataset.clicks),
  }))
  await page.evaluate(() => {
    window.open = () => null
  })
  await page.keyboard.down("Control")
  for (let index = 0; index < 9; index++) {
    await page.click('[data-bookmark-id="b2"]')
    await delay(240)
  }
  await page.keyboard.up("Control")
  await page.waitForFunction(
    (count) =>
      Number(
        document.querySelector('[data-bookmark-id="b2"]').dataset.clicks
      ) ===
      count + 9,
    {},
    initial.clicks
  )
  const grown = await page.$eval('[data-bookmark-id="b2"]', (el) => ({
    area: el.offsetWidth * el.offsetHeight,
    icon: el.querySelector(".site-icon").getBoundingClientRect().width,
  }))
  assert.equal(grown.area, initial.area)
  assert.ok(
    grown.icon >= initial.icon && grown.icon <= 84.1,
    "bounded icon size"
  )
  checks.push({ name: "real-click-stable-layout", initial, grown })
  await page.mouse.move(0, 0)
  assert.equal(
    await page.$$eval("button", (els) =>
      els.some((el) => el.textContent.includes("重排云图"))
    ),
    false
  )
  await toggleTheme()
  await shot("home-light")
  assert.equal(
    await page.evaluate(() =>
      document.documentElement.classList.contains("light")
    ),
    true
  )
  await page.reload({ waitUntil: "networkidle0" })
  assert.equal(
    await page.evaluate(() =>
      document.documentElement.classList.contains("light")
    ),
    true
  )
  await toggleTheme()

  await page.keyboard.down("Control")
  await page.keyboard.press("k")
  await page.keyboard.up("Control")
  await page.waitForSelector('[aria-label="搜索书签"]')
  assert.equal(
    await page.$eval(
      '[aria-label="搜索书签"]',
      (el) => el === document.activeElement
    ),
    true
  )
  await page.keyboard.type("GitHub")
  await page.waitForFunction(
    () =>
      document.querySelectorAll('.search-dialog [data-value^="bookmark:"]')
        .length === 1
  )
  await page.keyboard.press("ArrowDown")
  assert.equal(
    await page.$$eval('[data-selected="true"]', (els) => els.length),
    1
  )
  assert.ok(await page.$(".search-dialog"))
  assert.ok(await page.$(".shortcut"))
  await shot("search")
  await page.keyboard.press("Escape")
  await newBookmark()
  await page.waitForSelector("#bookmark-url")
  await page.type("#bookmark-url", "javascript:alert(1)")
  await click('[role="dialog"] button', "保存")
  assert.ok(await page.$('[role="dialog"] [data-slot="field-error"]'))
  await page.$eval("#bookmark-url", (el) => {
    el.focus()
    el.select()
  })
  await page.keyboard.type("https://example.com/refactor")
  await page.type("#bookmark-title", "Refactor test")
  await shot("bookmark-editor")
  await click('[role="dialog"] button', "保存")
  await page.waitForFunction(() => !document.querySelector('[role="dialog"]'))
  await page.reload({ waitUntil: "networkidle0" })
  assert.equal(
    await page.evaluate(
      () =>
        JSON.parse(
          localStorage.getItem("tabnest:demo-bookmarks:v2")
        ).data.groups.flatMap((g) => g.items).length
    ),
    25
  )
  await showSearchResults(page, "Refactor test")
  await page.waitForFunction(
    () => document.querySelectorAll(".bookmark-card").length === 1
  )
  await page.click(".bookmark-card", { button: "right" })
  await click('[role="menuitem"]', "编辑书签")
  await page.waitForSelector("#bookmark-title")
  await page.$eval("#bookmark-title", (el) => {
    el.focus()
    el.select()
  })
  await page.keyboard.type("Updated bookmark")
  await click('[role="dialog"] button', "保存")
  await aria("清空搜索")
  await showSearchResults(page, "Updated bookmark")
  await page.waitForFunction(
    () => document.querySelectorAll(".bookmark-card").length === 1
  )
  await page.click(".bookmark-card", { button: "right" })
  await click('[role="menuitem"]', "删除书签")
  await shot("delete-dialog")
  await click('[role="alertdialog"] button', "删除")
  await page.waitForFunction(
    () => !document.querySelector('[role="alertdialog"]')
  )
  assert.equal(await page.$$eval(".bookmark-card", (els) => els.length), 0)
  await aria("清空搜索")

  assert.equal(
    await page.evaluate(() => document.body.textContent.includes("最近添加")),
    false
  )
  assert.equal(
    await page.$$eval('.launcher-tabs [role="tab"]', (els) => els.length),
    6
  )
  const stats = async () => {
    await openSearch(page, "统计")
    await page.locator('[data-value="action:stats"]').click()
  }
  await stats()
  await page.waitForSelector(".stats-view")
  const statsAccessibility = await new AxePuppeteer(page, axe.source)
    .withTags(["wcag2a", "wcag2aa"])
    .analyze()
  assert.equal(
    statsAccessibility.violations.length,
    0,
    JSON.stringify(statsAccessibility.violations)
  )
  assert.equal(
    await page.evaluate(() =>
      document.querySelector(".stats-dialog").textContent.includes("最近添加")
    ),
    false
  )
  await shot("statistics")
  await page.keyboard.press("Escape")
  await page.waitForSelector(".stats-dialog", { hidden: true })
  assert.equal(await page.$('.section-board, [aria-label="书签库"]'), null)
  assert.equal(await page.$$eval(".shortcut", (els) => els.length), 24)
  await page.click('[data-folder-id="demo-开发工具"]')
  await page.waitForSelector(
    '[data-folder-id="demo-开发工具"][aria-selected="true"]'
  )
  assert.ok(await page.$('[data-bookmark-id="d1"]'))
  await shot("groups")
  const folderAccessibility = await new AxePuppeteer(page, axe.source)
    .withTags(["wcag2a", "wcag2aa"])
    .analyze()
  assert.equal(
    folderAccessibility.violations.length,
    0,
    JSON.stringify(folderAccessibility.violations)
  )
  await aria("外观与偏好")
  await page.waitForSelector(".settings-dialog")
  await shot("settings")
  const settingsAccessibility = await new AxePuppeteer(page, axe.source)
    .withTags(["wcag2a", "wcag2aa"])
    .analyze()
  assert.equal(
    settingsAccessibility.violations.length,
    0,
    JSON.stringify(settingsAccessibility.violations)
  )
  await click('.settings-dialog [role="tab"]', "书签")
  await page.click("#show-domain")
  await page.keyboard.press("Escape")
  assert.equal(await page.$$eval(".bookmark-domain", (els) => els.length), 0)
  await page.reload({ waitUntil: "networkidle0" })
  assert.equal(await page.$$eval(".bookmark-domain", (els) => els.length), 0)
  await aria("外观与偏好")
  await click("button", "恢复默认设置")
  await page.keyboard.press("Escape")

  const accessibility = await new AxePuppeteer(page, axe.source)
    .withTags(["wcag2a", "wcag2aa"])
    .analyze()
  checks.push({
    name: "accessibility",
    violations: accessibility.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => n.target),
    })),
  })
  await aria("新建")
  await click('[role="menuitem"]', "新建文件夹")
  await page.waitForSelector("#folder-title")
  await page.type("#folder-title", "验收文件夹")
  await click('[role="dialog"] button', "保存")
  await page.waitForFunction(() => !document.querySelector('[role="dialog"]'))
  const selectedFolder = '.launcher-tabs [aria-selected="true"]'
  await page.waitForSelector(".launch-blank")
  assert.equal(
    await page.$eval(selectedFolder, (el) => el.textContent),
    "验收文件夹"
  )
  await page.click(selectedFolder, { button: "right" })
  await click('[role="menuitem"]', "重命名")
  await page.$eval("#folder-title", (el) => {
    el.focus()
    el.select()
  })
  await page.keyboard.type("验收重命名")
  await click('[role="dialog"] button', "保存")
  await page.waitForFunction(() => !document.querySelector('[role="dialog"]'))
  assert.equal(
    await page.$eval(selectedFolder, (el) => el.textContent),
    "验收重命名"
  )
  await page.click(selectedFolder, { button: "right" })
  await click('[role="menuitem"]', "移动文件夹")
  await page.click("#folder-parent")
  await click("[cmdk-item]", "书签栏 / 开发工具")
  await click('[role="dialog"] button', "保存")
  await page.waitForFunction(() => !document.querySelector('[role="dialog"]'))
  assert.equal(
    await page.evaluate(
      () =>
        JSON.parse(
          localStorage.getItem("tabnest:demo-bookmarks:v2")
        ).data.folders.find((f) => f.title === "验收重命名")?.path
    ),
    "书签栏 / 开发工具 / 验收重命名"
  )
  await page.click(selectedFolder, { button: "right" })
  await click('[role="menuitem"]', "删除文件夹")
  await click('[role="alertdialog"] button', "删除")
  await page.waitForFunction(
    () => !document.querySelector('[role="alertdialog"]')
  )
  checks.push({
    name: "folder-crud",
    passed: ["create", "rename", "move", "parent-path", "delete"],
  })
  await page.evaluate(() => {
    const original = URL.createObjectURL.bind(URL)
    URL.createObjectURL = (blob) => {
      blob.text().then((text) => {
        window.__exportedBookmarks = JSON.parse(text)
      })
      return original(blob)
    }
  })
  await openData()
  await click(".settings-dialog button", "导出书签")
  await page.keyboard.press("Escape")
  await page.waitForFunction(() => !!window.__exportedBookmarks)
  assert.equal(
    await page.evaluate(
      () => window.__exportedBookmarks.groups.flatMap((g) => g.items).length
    ),
    24
  )
  const backup = await page.evaluate(() => window.__exportedBookmarks)
  await writeFile("artifacts/browser-backup.json", JSON.stringify(backup))
  await openData()
  await click(".settings-dialog button", "导入书签")
  const upload = await page.waitForSelector("#backup-file")
  await upload.uploadFile("artifacts/browser-backup.json")
  await page.waitForFunction(() =>
    [...document.querySelectorAll('[role="dialog"] button')].some(
      (el) => el.textContent === "导入为新文件夹" && !el.disabled
    )
  )
  await click('[role="dialog"] button', "导入为新文件夹")
  await page.waitForFunction(() => !document.querySelector('[role="dialog"]'))
  assert.equal(
    await page.evaluate(
      () =>
        JSON.parse(
          localStorage.getItem("tabnest:demo-bookmarks:v2")
        ).data.groups.flatMap((group) => group.items).length
    ),
    48
  )
  checks.push({
    name: "backup-import",
    additive: true,
    originalItems: 24,
    totalItems: 48,
  })
  await stats()
  await page.waitForSelector(".metric-grid button")
  await page.click(".metric-grid button")
  await page.waitForSelector(".duplicates-dialog")
  assert.equal(await page.$$eval(".duplicate-row", (els) => els.length), 48)
  await shot("duplicate-bookmarks")
  await click(".duplicates-dialog button", "删除 24 项")
  await click('[role="alertdialog"] button', "删除")
  await page.waitForFunction(
    () => !document.querySelector('[role="alertdialog"]')
  )
  const remaining = await page.evaluate(() =>
    JSON.parse(
      localStorage.getItem("tabnest:demo-bookmarks:v2")
    ).data.groups.flatMap((group) => group.items)
  )
  assert.equal(remaining.length, 24)
  assert.equal(new Set(remaining.map((item) => item.url)).size, 24)
  checks.push({
    name: "duplicate-review",
    matchesBefore: 48,
    matchesAfter: 0,
    deletedBookmarks: 24,
    originalHierarchyPreserved: true,
  })
  await page.evaluate(() => {
    const items = Array.from({ length: 180 }, (_, index) => ({
      id: `bulk-${index}`,
      parentId: "bulk",
      title: `批量书签第${index}项`,
      url: `https://github.com/test/${index}`,
      dateAdded: Date.now() - index * 1000,
    }))
    localStorage.setItem(
      "tabnest:demo-bookmarks:v2",
      JSON.stringify({
        groups: [{ id: "bulk", name: "批量", items }],
        folders: [{ id: "bulk", title: "批量", path: "批量" }],
      })
    )
    localStorage.setItem("tabnest:settings", JSON.stringify({ layout: "heat" }))
  })
  await page.reload({ waitUntil: "networkidle0" })
  await page.waitForSelector(".shortcut")
  const bulk = await geometry()
  assert.equal(bulk.count, 32)
  assert.equal(bulk.overlaps, 0)
  assert.equal(bulk.verticalOverflow, 0)
  assert.deepEqual(bulk.outOfCanvas, [])
  assert.deepEqual(bulk.contentOverflows, [])
  await aria("下一页书签")
  assert.ok(await page.$('[data-bookmark-id="bulk-32"]'))
  await shot("home-dense")
  await showSearchResults(page, "第179项")
  await page.waitForFunction(
    () => document.querySelectorAll(".bookmark-card").length === 1
  )
  assert.ok(await page.$('[data-bookmark-id="bulk-179"]'))
  await page.keyboard.press("Escape")
  await page.waitForSelector('[data-bookmark-id="bulk-32"]')
  assert.equal(await page.$(".search-results"), null)
  const fixture = sectionFixture()
  await page.evaluate((fixture) => {
    localStorage.setItem("tabnest:demo-bookmarks:v2", JSON.stringify(fixture))
    // Ignore legacy library state while preserving the underlying folders.
    localStorage.setItem(
      "tabnest:settings",
      JSON.stringify({
        layout: "zones",
        activeFolderId: "folder-ai",
        folderLayout: "heat",
        collapsed: ["native-bar"],
      })
    )
  }, fixture)
  await page.reload({ waitUntil: "networkidle0" })
  const dock = (id) => '[data-folder-id="' + id + '"]'
  const shortcuts = () =>
    page.$$eval(".shortcut", (els) => els.map((el) => el.dataset.bookmarkId))
  await page.waitForSelector(dock("") + '[aria-selected="true"]')
  assert.equal(
    await page.$('.section-board, .folder-sidebar, [aria-label="书签库"]'),
    null
  )
  assert.equal(
    await page.$$eval(".launcher-tabs [role=tab]", (els) => els.length),
    6
  )
  const allIds = fixture.groups.flatMap((group) =>
    group.items.map((item) => item.id)
  )
  const firstPage = await shortcuts()
  await aria("下一页书签")
  assert.deepEqual([...firstPage, ...(await shortcuts())], allIds)
  for (const group of fixture.groups.filter((group) => group.items.length)) {
    await page.click(dock(group.id))
    await page.waitForSelector(dock(group.id) + '[aria-selected="true"]')
    assert.deepEqual(
      await shortcuts(),
      group.items.map((item) => item.id)
    )
  }
  await page.click(dock("folder-ai"))
  await page.waitForSelector(dock("folder-ai") + '[aria-selected="true"]')
  for (const [width, height, name] of [
    [1920, 1000, "folders-wide"],
    [1440, 900, "folders-dark"],
    [1024, 768, "folders-laptop"],
    [390, 844, "folders-mobile"],
    [320, 700, "folders-small"],
  ]) {
    await page.setViewport({ width, height, deviceScaleFactor: 1 })
    const result = await geometry()
    assert.equal(result.overlaps, 0, name)
    assert.equal(result.horizontalOverflow, 0, name)
    assert.deepEqual(result.outOfCanvas, [], name)
    assert.deepEqual(result.contentOverflows, [], name)
    const visible = await shortcuts()
    if (visible.length < 10) {
      await aria("下一页书签")
      visible.push(...(await shortcuts()))
      await aria("上一页书签")
    }
    assert.deepEqual(
      visible,
      fixture.groups
        .find((g) => g.id === "folder-ai")
        .items.map((item) => item.id),
      name
    )
    assert.ok(
      await page.$$eval(".bookmark-title", (els) =>
        els.every((el) => el.offsetWidth > 0 && el.offsetHeight > 0)
      )
    )
    assert.equal(
      await page.$eval(selectedFolder, (el) => el.dataset.folderId),
      "folder-ai"
    )
    checks.push({ name, ...result })
    await shot(name)
  }
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
  await toggleTheme()
  await shot("folders-light")
  const sectionAccessibility = await new AxePuppeteer(page, axe.source)
    .withTags(["wcag2a", "wcag2aa"])
    .analyze()
  assert.equal(
    sectionAccessibility.violations.length,
    0,
    JSON.stringify(sectionAccessibility.violations)
  )
  await toggleTheme()
  await page.reload({ waitUntil: "networkidle0" })
  assert.equal(
    await page.$eval(selectedFolder, (el) => el.dataset.folderId),
    "folder-ai"
  )
  assert.equal((await shortcuts()).length, 10)
  await page.click(dock(""), { button: "right" })
  await click('[role="menuitemradio"]', "按名称")
  const byName = fixture.groups
    .find((group) => group.id === "folder-ai")
    .items.toSorted((a, b) => a.title.localeCompare(b.title, "zh-CN"))
  assert.deepEqual(
    await shortcuts(),
    byName.map((item) => item.id)
  )
  await page.click(dock(""), { button: "right" })
  await click('[role="menuitemradio"]', "浏览器顺序")
  await openSearch(page, "其他书签")
  await page.locator('[data-value="folder:native-other"]').click()
  await page.waitForSelector(".launch-blank")
  await page.waitForSelector(dock("native-other") + ":focus")
  assert.equal(await page.$(".bookmark-card"), null)
  await page.click(dock(""))
  await page.waitForSelector('[data-bookmark-id="native-bar-0"]')
  assert.deepEqual(await shortcuts(), firstPage)
  checks.push({
    name: "dock-hierarchy-and-preferences",
    directBookmarks: 11,
    childFolders: 4,
    noDuplicates: true,
    selectedFolderPersists: true,
    oldLayoutIgnored: true,
    emptyRootAccessible: true,
  })
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
  await page.evaluate(() =>
    localStorage.setItem("tabnest:settings", JSON.stringify({ layout: "heat" }))
  )
  await page.evaluate(() =>
    localStorage.setItem(
      "tabnest:demo-bookmarks:v2",
      JSON.stringify({
        groups: [{ id: "empty-bar", name: "书签栏", items: [] }],
        folders: [
          {
            id: "empty-bar",
            title: "书签栏",
            path: "书签栏",
            root: true,
            folderType: "bookmarks-bar",
          },
        ],
      })
    )
  )
  await page.reload({ waitUntil: "networkidle0" })
  await page.waitForFunction(() =>
    document.body.textContent.includes("还没有书签")
  )
  await newBookmark()
  await page.waitForSelector("#bookmark-url")
  await page.type("#bookmark-url", "https://github.com")
  await page.type("#bookmark-title", "首个书签")
  await click('[role="dialog"] button', "保存")
  await page.waitForSelector(".shortcut")
  assert.equal(await page.$$eval(".shortcut", (els) => els.length), 1)
  checks.push({
    name: "data-edge-cases",
    passed: [
      "new-folder",
      "json-export",
      "180-bookmarks",
      "homepage-pagination",
      "full-library-search",
      "create-from-empty",
    ],
  })
  checks.push({
    name: "interactions",
    completed: [
      "no-manual-shuffle",
      "themes",
      "search",
      "keyboard",
      "create",
      "edit",
      "delete",
      "persistence",
      "single-launcher-folder-navigation",
      "compact-search-results",
      "stats",
      "groups",
      "settings",
    ],
    errors,
  })
  await writeFile(
    "artifacts/browser-check.json",
    JSON.stringify(checks, null, 2)
  )
  assert.deepEqual(errors, [])
  assert.equal(
    accessibility.violations.length,
    0,
    JSON.stringify(checks.at(-2))
  )
  console.log(JSON.stringify(checks, null, 2))
} finally {
  await browser.close()
  await preview.close()
}
