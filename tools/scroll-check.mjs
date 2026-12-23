import assert from "node:assert/strict"
import { mkdir, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { launchBrowser, openPreview, servePreview } from "./runtime.mjs"
import { sectionFixture } from "./section-fixture.mjs"
import { openSearch, showSearchResults } from "./search-helpers.mjs"

const preview = await servePreview()
const browser = await launchBrowser({ pipe: true, enableExtensions: true })
const checks = [],
  errors = []
const delay = (ms = 180) => new Promise((resolve) => setTimeout(resolve, ms))
const page = await browser.newPage()
page.setDefaultTimeout(10000)
page.on("pageerror", (error) => errors.push(error.message))
const clickLabel = (label) => page.locator(`[aria-label="${label}"]`).click()
const clickText = async (selector, text) => {
  const element = await page.waitForFunction(
    (selector, text) =>
      [...document.querySelectorAll(selector)].find(
        (el) => el.textContent.trim() === text
      ),
    {},
    selector,
    text
  )
  await element.asElement().asLocator().click()
  await element.dispose()
  await delay()
}
const closeOverlay = async () => {
  await delay()
  assert.equal(
    await page.$('[data-slot="hover-card-content"][data-state="open"]'),
    null,
    "Bookmark preview must not cover a menu or dialog and consume Escape"
  )
  await page.keyboard.press("Escape", { delay: 30 })
  await page.waitForSelector("body[data-scroll-locked]", { hidden: true })
  await delay()
}

function fixture(count) {
  const data = sectionFixture()
  const groups = data.groups.filter((group) => group.id !== "native-other")
  for (const group of data.groups) group.items = []
  for (let i = 0; i < count; i++) {
    const group = groups[i % (count === 1 ? 1 : groups.length)]
    group.items.push({
      id: `scroll-${i}`,
      parentId: group.id,
      index: group.items.length,
      title: `滚动验收 ${i}`,
      url: `https://example.com/scroll/${i}`,
    })
  }
  return data
}

async function seedPreview(count) {
  await openPreview(page, preview.url)
  await page.evaluate((data) => {
    localStorage.setItem("tabnest:demo-bookmarks:v2", JSON.stringify(data))
    localStorage.setItem("tabnest:settings", JSON.stringify({ layout: "heat" }))
  }, fixture(count))
  await page.reload({ waitUntil: "networkidle0" })
  await page.waitForSelector(".shortcut")
}

async function startProbe() {
  await page.mouse.move(0, 0)
  await delay()
  await page.evaluate(() => {
    const elements = [
      ...document.querySelectorAll(
        ".app-header, .main-content, .launcher-links, .folder-dock, .bookmark-card"
      ),
    ]
    const bounds = (el) => {
      const rect = el.getBoundingClientRect()
      return [rect.x, rect.y, rect.width, rect.height]
    }
    const initial = elements.map(bounds)
    const top = scrollY,
      height = document.documentElement.scrollHeight
    const probe = (window.__scrollProbe = {
      frames: 0,
      maxShift: 0,
      maxScroll: 0,
      maxHeightChange: 0,
      frame: 0,
    })
    function sample() {
      probe.frames++
      elements.forEach((el, index) => {
        if (!el.isConnected)
          throw new Error("Background content remounted during overlay")
        bounds(el).forEach((value, axis) => {
          probe.maxShift = Math.max(
            probe.maxShift,
            Math.abs(value - initial[index][axis])
          )
        })
      })
      probe.maxScroll = Math.max(probe.maxScroll, Math.abs(scrollY - top))
      probe.maxHeightChange = Math.max(
        probe.maxHeightChange,
        Math.abs(document.documentElement.scrollHeight - height)
      )
      probe.frame = requestAnimationFrame(sample)
    }
    sample()
  })
}

async function finishProbe(name) {
  await delay()
  const result = await page.evaluate(() => {
    const { frame, ...result } = window.__scrollProbe
    cancelAnimationFrame(frame)
    delete window.__scrollProbe
    return result
  })
  checks.push({ name, ...result })
  assert.ok(result.frames > 2, name)
  assert.ok(
    result.maxShift <= 0.5,
    `${name}: layout shifted ${result.maxShift}px`
  )
  assert.equal(result.maxScroll, 0, `${name}: background scroll changed`)
  assert.equal(result.maxHeightChange, 0, `${name}: page height changed`)
}

async function checkOverlay(name, action) {
  await startProbe()
  await action()
  await closeOverlay()
  await finishProbe(name)
}

async function visibleCard() {
  const point = await page.evaluate(() => {
    const headerBottom = document
      .querySelector(".app-header")
      .getBoundingClientRect().bottom
    for (const el of document.querySelectorAll(".bookmark-card")) {
      const rect = el.getBoundingClientRect()
      const x = rect.x + rect.width / 2,
        y = rect.y + rect.height / 2
      if (y > headerBottom + 10 && y < innerHeight - 20) return { x, y }
    }
  })
  assert.ok(point, "A bookmark must be reachable at this scroll position")
  await page.mouse.move(point.x, point.y)
  await page.waitForSelector(
    '[data-slot="hover-card-content"][data-state="open"]'
  )
  await page.mouse.click(point.x, point.y, { button: "right" })
  await page.waitForSelector('[role="menu"]')
  await page.waitForSelector(
    '[data-slot="hover-card-content"][data-state="open"]',
    { hidden: true }
  )
}

async function modalBehavior() {
  await page.waitForSelector('[role="dialog"]')
  await delay()
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab")
    assert.equal(
      await page.evaluate(
        () => !!document.activeElement.closest('[role="dialog"]')
      ),
      true,
      "Dialog must trap focus"
    )
  }
  await page.mouse.move(8, 200)
  await page.mouse.wheel({ deltaY: 480 })
  await page.keyboard.press("PageDown")
  await delay()
}

async function headerOverlays(prefix) {
  await checkOverlay(`${prefix}/new-menu`, async () => {
    await clickLabel("新建")
    await page.waitForSelector('[role="menu"]')
  })
  await checkOverlay(`${prefix}/settings`, async () => {
    await clickLabel("外观与偏好")
    await modalBehavior()
  })
  await checkOverlay(`${prefix}/stats`, async () => {
    await openSearch(page, "统计")
    await page.locator('[data-value="action:stats"]').click()
    await modalBehavior()
  })
}

async function journeys(prefix) {
  await checkOverlay(`${prefix}/context-editor-picker`, async () => {
    await visibleCard()
    await clickText('[role="menuitem"]', "编辑书签")
    await page.locator("#bookmark-folder").click()
    await page.waitForSelector('[data-slot="popover-content"]')
    await delay()
    await page.keyboard.press("Escape")
    await page.waitForSelector('[data-slot="popover-content"]', {
      hidden: true,
    })
    assert.ok(
      await page.$('[role="dialog"]'),
      "Escape only closes the nested picker"
    )
  })
  await checkOverlay(`${prefix}/context-delete-cancel`, async () => {
    await visibleCard()
    await clickText('[role="menuitem"]', "删除书签")
    await page.waitForSelector('[role="alertdialog"]')
  })
  await checkOverlay(`${prefix}/settings-import`, async () => {
    await clickLabel("外观与偏好")
    await clickText('.settings-dialog [role="tab"]', "数据")
    await clickText(".settings-dialog button", "导入书签")
    await page.waitForSelector("#backup-file")
  })
}

async function scrollReachability(prefix, count) {
  const ids = () =>
    page.$$eval(".shortcut", (els) => els.map((el) => el.dataset.bookmarkId))
  const first = await ids()
  assert.ok(first.length > 0 && first.length < count)
  await page.hover(".launch-stage")
  await page.mouse.wheel({ deltaY: 560 })
  await page.waitForSelector(
    '.launch-pages [aria-current][aria-label^="第 2 页"]'
  )
  const seen = [...first]
  while (seen.length < count) {
    const next = await ids()
    assert.ok(next.length > 0 && next.every((id) => !seen.includes(id)))
    seen.push(...next)
    if (seen.length < count) await clickLabel("下一页书签")
  }
  assert.equal(new Set(seen).size, count)
  await page.focus(".shortcut")
  for (const [key, id] of [
    ["End", seen.at(-1)],
    ["Home", first[0]],
    ["PageDown", seen[first.length]],
    ["PageUp", first[0]],
  ]) {
    await page.keyboard.press(key)
    await page.waitForFunction(
      (id) => document.activeElement.dataset.bookmarkId === id,
      {},
      id
    )
    assert.ok(
      await page.evaluate(() => {
        const r = document.activeElement.getBoundingClientRect()
        return (
          scrollY === 0 &&
          r.top >= 0 &&
          r.bottom <=
            document.querySelector(".folder-dock").getBoundingClientRect().top
        )
      })
    )
  }
  checks.push({ name: `${prefix}/wheel-keyboard-end-home`, count })
}

try {
  await mkdir("artifacts", { recursive: true })
  // Verify the harness has not silently hidden native scrollbars.
  await page.setContent(
    '<div style="overflow:scroll;width:100px;height:100px" id="probe"></div>'
  )
  const nativeScrollbar = await page.$eval(
    "#probe",
    (el) => el.offsetWidth - el.clientWidth
  )
  assert.ok(
    nativeScrollbar > 0,
    "Run with classic scrollbars; Puppeteer's --hide-scrollbars masks this regression"
  )
  checks.push({ name: "native-scrollbar-environment", width: nativeScrollbar })

  await seedPreview(1)
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollHeight <= innerHeight + 1
    )
  )
  await headerOverlays("single-screen")
  await journeys("single-screen")

  await seedPreview(180)
  await headerOverlays("home")
  await journeys("home")
  await scrollReachability("home", 180)
  await page.click('[data-folder-id="folder-ai"]')
  await page.waitForSelector(
    '[data-folder-id="folder-ai"][aria-selected="true"]'
  )
  await delay(350)
  await headerOverlays("folder/first")
  await checkOverlay("folder/menu", async () => {
    await page.click('[data-folder-id="folder-ai"]', { button: "right" })
    await page.waitForSelector('[role="menu"]')
  })
  await scrollReachability("folder", 36)
  await clickLabel("下一页书签")
  await delay(350)
  await headerOverlays("folder/last")
  await journeys("folder/last")

  // Keyboard search must keep the highlighted command in view.
  await openSearch(page, "scroll")
  await page.keyboard.press("ArrowDown")
  await delay()
  const selected = await page.$eval('.search-dialog [aria-selected="true"]', el => {
    const bounds = el.getBoundingClientRect(), list = el.closest('[cmdk-list]').getBoundingClientRect()
    return { top: bounds.top, bottom: bounds.bottom, listTop: list.top, listBottom: list.bottom }
  })
  assert.ok(selected.top >= selected.listTop && selected.bottom <= selected.listBottom, "Command selection must stay in the viewport")
  await page.keyboard.press("Escape")
  await showSearchResults(page, "scroll")
  await headerOverlays("search")
  await page.locator('[aria-label="清空搜索"]').click()

  for (const width of [320, 390, 1024, 1920]) {
    await page.setViewport({ width, height: 844, deviceScaleFactor: 1 })
    await page.emulateMediaFeatures([
      { name: "prefers-reduced-motion", value: "reduce" },
    ])
    await delay(350)
    await headerOverlays(`width-${width}`)
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width
    )
  }

  // Run the same geometry check against the installed extension and native bookmarks.
  const extensionId = await browser.installExtension(resolve("dist"))
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
  await page.emulateMediaFeatures([])
  await page.goto(`chrome-extension://${extensionId}/index.html`, {
    waitUntil: "networkidle0",
  })
  await page.evaluate(async () => {
    const tree = await chrome.bookmarks.getTree()
    const bar = tree[0].children.find(
      (folder) => folder.folderType === "bookmarks-bar" || folder.id === "1"
    )
    const folder = await chrome.bookmarks.create({
      parentId: bar.id,
      title: "滚动验收",
    })
    await Promise.all(
      Array.from({ length: 180 }, (_, index) =>
        chrome.bookmarks.create({
          parentId: folder.id,
          title: `书签 ${index}`,
          url: `https://example.com/${index}`,
        })
      )
    )
  })
  await page.waitForSelector(".shortcut")
  await headerOverlays("extension/home")
  await journeys("extension/home")
  await page.click('.launcher-tabs [data-folder-id]:not([data-folder-id=""])')
  await page.waitForSelector(
    '.launcher-tabs [aria-selected="true"]:not([data-folder-id=""])'
  )
  await delay(350)
  await headerOverlays("extension/folder")
  await journeys("extension/folder")
  await scrollReachability("extension/folder", 180)
  assert.deepEqual(errors, [])
  console.log(
    JSON.stringify({
      passed: checks.length,
      maxShift: Math.max(...checks.map((check) => check.maxShift || 0)),
      errors,
    })
  )
} catch (error) {
  checks.push({
    name: "failure-state",
    message: error.message,
    ...(await page.evaluate(() => ({
      scrollY,
      scrollHeight: document.documentElement.scrollHeight,
      focus: document.activeElement?.outerHTML.slice(0, 180),
      lock: document.body.dataset.scrollLocked,
    }))),
  })
  await page.screenshot({ path: "artifacts/scroll-failure.png" })
  throw error
} finally {
  await writeFile(
    "artifacts/scroll-check.json",
    JSON.stringify({ checks, errors }, null, 2)
  )
  await browser.close()
  await preview.close()
}
