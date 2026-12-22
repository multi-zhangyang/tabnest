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
  const folder = ".launcher-tabs [role=tab]:nth-child(3)"
  const dockSample = () =>
    page.$$eval(".launcher-tabs [role=tab]", (nodes) =>
      nodes.map((button) => ({
        x: button.getBoundingClientRect().x,
        y: button.lastElementChild
          .querySelector(".truncate")
          ?.getBoundingClientRect().y,
        size: button.querySelector(".dock-art").getBoundingClientRect().height,
      }))
    )
  const still = await dockSample()
  await page.hover(folder)
  await page.waitForSelector(".dock-tooltip")
  const raised = await dockSample()
  assert.ok(raised[2].size > raised[1].size && raised[1].size > still[1].size)
  assert.deepEqual(
    raised.map(({ x, y }) => [x, y]),
    still.map(({ x, y }) => [x, y])
  )
  await page.mouse.move(0, 0)
  await page.waitForSelector(".dock-tooltip", { hidden: true })
  checks.push("continuous-dock-magnification-with-fixed-labels")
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
  await page.click(".launcher-tabs [role=tab]:nth-child(2)")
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
  await page.waitForSelector('[data-bookmark-id="d1"]')
  assert.equal(await active(), "开发工具")
  checks.push("narrow-folder-picker")
  for (let i = 0; i < 4; i++) {
    await click("书签库")
    await page.waitForSelector(".section-board")
    assert.equal(await page.$(".launcher"), null)
    await click("返回首页")
    await page.waitForSelector(".launcher")
    assert.equal(await page.$(".section-board"), null)
    assert.equal(await active(), "开发工具")
  }
  await openSearch(page, "blbl")
  await page.waitForSelector('[data-value="bookmark:b3"]')
  await page.keyboard.press("Escape")
  checks.push("single-view-and-global-pinyin-search")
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
