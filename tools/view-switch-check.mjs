import assert from "node:assert/strict"
import { writeFile } from "node:fs/promises"
import { launchBrowser, openPreview, servePreview } from "./runtime.mjs"
import { openSearch } from "./search-helpers.mjs"
const server = await servePreview(),
  browser = await launchBrowser()
const errors = [],
  checks = []
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(7000)
  page.on("pageerror", (e) => errors.push(e.message))
  const active = () =>
    page.$eval('.launcher-tabs [aria-selected="true"]', (t) => t.textContent)
  const click = (label) => page.locator('[aria-label="' + label + '"]').click()
  const ids = () =>
    page.$$eval(".shortcut", (links) =>
      links.map((link) => link.dataset.bookmarkId)
    )
  await openPreview(page, server.url, { waitUntil: "networkidle0" })
  await page.setViewport({ width: 1024, height: 680 })
  await page.waitForSelector('[aria-label="下一页书签"]')
  const initial = await ids()
  assert.equal(await active(), "全部")
  const folder = ".launcher-tabs .dock-target:nth-child(3) [role=tab]"
  const dockSample = () =>
    page.$$eval(".launcher-tabs [role=tab]", (nodes) =>
      nodes.map((button) => ({
        x: button.getBoundingClientRect().x,
        y: button.lastElementChild
          .querySelector(".truncate")
          ?.getBoundingClientRect().y,
        color: getComputedStyle(button).color,
        background: getComputedStyle(button).backgroundColor,
      }))
    )
  const still = await dockSample()
  await page.hover(folder)
  await page.waitForSelector(".dock-tooltip")
  assert.ok(
    await page.$eval(".dock-tooltip", (tip) => {
      const bounds = tip.getBoundingClientRect()
      return (
        tip.textContent.includes("书签栏 / AI-Space") &&
        tip.textContent.includes("5 项") &&
        bounds.top >
          document.querySelector(".folder-dock").getBoundingClientRect()
            .bottom &&
        bounds.bottom <= innerHeight
      )
    })
  )
  const hovered = await dockSample()
  assert.notEqual(hovered[2].color, still[2].color)
  assert.equal(hovered[2].color, still[0].color)
  assert.ok(hovered.every((tab) => tab.background === "rgba(0, 0, 0, 0)"))
  assert.ok(
    await page.$eval(".folder-dock", (dock) => {
      const styles = getComputedStyle(dock)
      const underline = getComputedStyle(
        dock.querySelector(".launcher-tabs"),
        "::before"
      )
      return (
        styles.backgroundImage === "none" &&
        styles.backgroundColor === "rgba(0, 0, 0, 0)" &&
        styles.boxShadow === "none" &&
        styles.backdropFilter === "none" &&
        underline.height === "2px" &&
        underline.boxShadow === "none" &&
        !dock.querySelector('[role="tab"] svg') &&
        getComputedStyle(document.querySelector(".app-shell"))
          .backgroundImage === "none"
      )
    })
  )
  assert.deepEqual(
    hovered.map(({ x, y }) => [x, y]),
    still.map(({ x, y }) => [x, y])
  )
  await page.mouse.move(0, 0)
  await page.waitForSelector(".dock-tooltip", { hidden: true })
  checks.push("flat-text-tabs-with-stationary-hover")
  await click("下一页书签")
  assert.ok((await ids()).every((id) => !initial.includes(id)))
  await page.focus(".shortcut")
  await page.keyboard.press("PageUp")
  assert.deepEqual(await ids(), initial)
  checks.push("paging-and-keyboard")

  await page.keyboard.press("ArrowRight")
  await page.focus(".shortcut")
  await page.keyboard.press("ArrowRight")
  assert.equal(
    await page.evaluate(() => document.activeElement.dataset.bookmarkId),
    initial[1]
  )
  await page.click(".launcher-tabs .dock-target:nth-child(2) [role=tab]")
  await page.waitForSelector(
    '[data-folder-id="demo-常用"][aria-selected="true"]'
  )
  await page.waitForSelector('[data-bookmark-id="b1"]')
  assert.equal((await ids()).length, 5)
  await page.focus('.launcher-tabs [aria-selected="true"]')
  await page.keyboard.press("ArrowRight")
  await page.waitForSelector('[data-bookmark-id="a1"]')
  assert.equal(await active(), "AI-Space")
  assert.equal(
    await page.evaluate(() => document.activeElement.textContent),
    "AI-Space"
  )
  await page.reload({ waitUntil: "networkidle0" })
  assert.equal(await active(), "AI-Space")
  checks.push("icon-and-folder-keyboard-navigation")

  const measureSwitch = async (id) => {
    const frames = await page.evaluate(async (id) => {
      const root = document.querySelector(".launch-stage")
      const list = document.querySelector(".launcher-tabs")
      const button = [...list.querySelectorAll('[role="tab"]')].find(
        (el) => el.dataset.folderId === id
      )
      const before = list
        .querySelector('[aria-selected="true"] .truncate')
        .getBoundingClientRect().x
      const label = button.querySelector(".truncate")
      const target = label.getBoundingClientRect().x
      const samples = []
      const layer = root.querySelector(".launch-exit")
      const start = performance.now()
      button.focus()
      do {
        await new Promise(requestAnimationFrame)
        const mark = getComputedStyle(list, "::before")
        const entering = getComputedStyle(root.querySelector(".launch-panel"))
        const leaving = getComputedStyle(layer)
        const matrix = new DOMMatrix(mark.transform)
        const first = root.querySelector(".shortcut")
        const box = first.getBoundingClientRect()
        const hit = document.elementFromPoint(
          box.x + box.width / 2,
          box.y + box.height / 2
        )
        samples.push({
          time: performance.now() - start,
          x: matrix.m41 + list.getBoundingClientRect().left,
          width: matrix.m11 * parseFloat(mark.width),
          oldX: new DOMMatrix(leaving.transform).m41,
          newX: new DOMMatrix(entering.transform).m41,
          oldAlpha: Number(leaving.opacity),
          newAlpha: Number(entering.opacity),
          fixed: Math.abs(label.getBoundingClientRect().x - target) < 0.2,
          views: root.querySelectorAll(".launch-panel").length,
          clickable: first.contains(hit),
        })
      } while (performance.now() - start < 520)
      return { before, target, width: label.offsetWidth, samples }
    }, id)
    assert.ok(frames.samples.every((f) => f.fixed && f.views === 1))
    {
      const { before, target } = frames
      assert.ok(
        frames.samples.some(
          (f) =>
            f.x > Math.min(before, target) + 1 &&
            f.x < Math.max(before, target) - 1
        )
      )
      const last = frames.samples.at(-1)
      assert.ok(
        Math.abs(last.x - target) < 1 && Math.abs(last.width - frames.width) < 1
      )
    }
    {
      const sign = Math.sign(frames.target - frames.before)
      assert.ok(await page.$(".launch-exit:empty"))
      assert.ok(
        frames.samples.some(
          (f) =>
            f.clickable &&
            f.newX * sign > 1 &&
            f.oldX * sign < -1 &&
            f.newAlpha > 0 &&
            f.oldAlpha > 0
        )
      )
      assert.ok(
        frames.samples.every((f) => f.newAlpha + f.oldAlpha > 0.55),
        "grid flashed blank"
      )
    }
  }
  await measureSwitch("demo-生活")
  await measureSwitch("demo-AI-Space")
  checks.push("bidirectional-folder-transition-with-moving-selection")
  await page.evaluate(() => {
    const buttons = [...document.querySelectorAll(".launcher-tabs [role=tab]")]
    for (const i of [1, 3, 0, 5, 4, 2]) buttons[i].focus()
  })
  await new Promise((r) => setTimeout(r, 450))
  assert.equal(await active(), "AI-Space")
  assert.ok(await page.$('[data-bookmark-id="a1"]'))
  assert.ok(await page.$('[data-folder-id="demo-AI-Space"]:focus'))
  const liveSwitches = await page.evaluate(async () => {
    const buttons = [...document.querySelectorAll(".launcher-tabs [role=tab]")]
    const selected = []
    for (const i of [1, 3, 4, 2]) {
      buttons[i].focus()
      await new Promise((r) => setTimeout(r, 75))
      selected.push(
        document.querySelector('.launcher-tabs [aria-selected="true"]').dataset
          .folderId
      )
    }
    return selected
  })
  assert.deepEqual(liveSwitches, [
    "demo-常用",
    "demo-开发工具",
    "demo-云厂商",
    "demo-AI-Space",
  ])
  await new Promise((r) => setTimeout(r, 420))
  checks.push("rapid-navigation-keeps-last-selection")
  await page.emulateMediaFeatures([
    { name: "prefers-reduced-motion", value: "reduce" },
  ])
  await page.focus('[data-folder-id="demo-常用"]')
  await page.waitForSelector(
    '[data-folder-id="demo-常用"][aria-selected="true"]'
  )
  assert.equal(
    await page.evaluate(() =>
      document
        .getAnimations()
        .some(
          (animation) =>
            animation.effect?.target.matches(".launch-panel, .launch-exit") ||
            (animation.effect?.pseudoElement === "::before" &&
              animation.transitionProperty === "transform")
        )
    ),
    false
  )
  await page.focus('[data-folder-id="demo-AI-Space"]')
  await page.waitForSelector('[data-bookmark-id="a1"]')
  await page.emulateMediaFeatures([])
  checks.push("static-selection-with-reduced-motion")

  const menu = async (id, title) => {
    await page.click('[data-bookmark-id="' + id + '"]', { button: "right" })
    const item = await page.waitForFunction(
      (title) =>
        [...document.querySelectorAll('[role="menuitem"]')].find(
          (el) => el.textContent === title
        ),
      {},
      title
    )
    await item.asElement().click()
    await page.waitForSelector('[role="menu"]', { hidden: true })
  }
  await menu("a3", "固定到首页")
  await page.waitForSelector(".shortcut[data-pinned]")
  assert.equal(await active(), "全部")
  assert.equal((await ids())[0], "a3")
  await page.reload({ waitUntil: "networkidle0" })
  assert.equal((await ids())[0], "a3")
  await menu("a3", "取消首页固定")
  assert.deepEqual(await ids(), initial)
  checks.push("pin-and-unpin-without-reordering-source")

  await page.setViewport({ width: 390, height: 844 })
  await click("更多文件夹")
  await page.locator('[aria-label="查找文件夹"]').fill("开发")
  await page.locator('[cmdk-item][data-value="demo-开发工具"]').click()
  await page.waitForSelector(
    '[data-folder-id="demo-开发工具"][aria-selected="true"]'
  )
  await page.waitForSelector('[data-bookmark-id="d1"]')
  assert.equal(await active(), "开发工具")
  checks.push("narrow-folder-picker")
  await page.focus('[data-folder-id="demo-开发工具"]')
  await page.keyboard.down("Shift")
  await page.keyboard.press("F10")
  await page.keyboard.up("Shift")
  await page.waitForSelector(".folder-actions")
  await page.waitForFunction(() => {
    const r = document.querySelector(".folder-actions")?.getBoundingClientRect()
    return (
      r &&
      r.top >= 11 &&
      r.bottom <= innerHeight - 11 &&
      r.left >= 11 &&
      r.right <= innerWidth - 11
    )
  })
  await page.keyboard.press("Escape")
  await page.waitForSelector(".folder-actions", { hidden: true })
  checks.push("keyboard-folder-menu-and-viewport-insets")
  await page.evaluate(() => {
    window.launcher = document.querySelector(".launcher")
  })
  for (let i = 0; i < 4; i++) {
    await page.click('[data-folder-id=""]')
    await page.waitForSelector('[data-folder-id=""][aria-selected="true"]')
    assert.equal(await active(), "全部")
    await openSearch(page, "开发")
    await page.locator('[data-value="folder:demo-开发工具"]').click()
    await page.waitForSelector('[data-folder-id="demo-开发工具"]:focus')
    assert.equal(await active(), "开发工具")
    assert.equal(await page.$('.section-board, [aria-label="书签库"]'), null)
    assert.ok(
      await page.evaluate(
        () => document.querySelector(".launcher") === window.launcher
      )
    )
  }
  await menu("d1", "移动到文件夹")
  await page.waitForSelector("#batch-parent")
  await page.keyboard.press("Escape")
  await page.waitForSelector(".editor-dialog", { hidden: true })
  assert.equal(await page.$(".management-bar"), null)
  await menu("d1", "多选")
  await page.waitForSelector(".bookmark-cell[data-checked]")
  await page.click('[data-folder-id=""]')
  await page.waitForSelector(".management-bar", { hidden: true })
  checks.push("direct-move-cancel-and-selection-scope")
  await openSearch(page, "blbl")
  await page.waitForSelector('[data-value="bookmark:b3"]')
  await page.keyboard.press("Escape")
  checks.push("single-view-and-global-pinyin-search")
  await page.click('[data-folder-id="demo-常用"]')
  await page.waitForSelector(
    '[data-folder-id="demo-常用"][aria-selected="true"]'
  )
  assert.equal((await ids()).length, 5)
  checks.push("folder-selection-after-search")
  await page.evaluate(() => {
    const folders = Array.from({ length: 16 }, (_, n) => ({
      id: "long" + n,
      title: n % 3 ? "项目开发资料".repeat(16) + n : "常用",
      path: "工作 / " + n,
    }))
    localStorage.setItem(
      "tabnest:demo-bookmarks:v2",
      JSON.stringify({
        folders,
        groups: folders.map((folder) => ({
          id: folder.id,
          name: folder.path,
          items: [],
        })),
      })
    )
  })
  await page.reload({ waitUntil: "networkidle0" })
  for (const width of [320, 390, 720, 910, 1440]) {
    await page.setViewport({ width, height: 740 })
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r))
        )
    )
    assert.ok(
      await page.$eval(".folder-dock", (dock) => {
        const labels = [...dock.querySelectorAll(".truncate")]
        return (
          dock.scrollWidth <= dock.clientWidth + 1 &&
          labels.every((el) => el.clientWidth >= 24) &&
          labels[0].scrollWidth === labels[0].clientWidth
        )
      }),
      "Visible dock names at " + width
    )
  }
  checks.push("long-folder-labels-preserve-short-labels")
  assert.deepEqual(errors, [])
  await writeFile(
    "artifacts/view-switch-check.json",
    JSON.stringify({ checks, errors }, null, 2)
  )
  console.log(JSON.stringify({ checks, errors }))
} finally {
  await browser.close()
  await server.close()
}
