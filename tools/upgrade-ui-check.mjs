import assert from "node:assert/strict"
import { writeFile } from "node:fs/promises"
import { launchBrowser, servePreview, openPreview } from "./runtime.mjs"
import { openSearch, showSearchResults } from "./search-helpers.mjs"
const preview = await servePreview(),
  browser = await launchBrowser(),
  checks = [],
  errors = []
const delay = (ms) => new Promise((r) => setTimeout(r, ms))
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  page.on("pageerror", (e) => errors.push(e.message))
  await openPreview(page, preview.url)
  await page.waitForSelector(".shortcut")
  const rectangles = () =>
    page.$$eval(".shortcut", (nodes) =>
      nodes.map((e) => ({
        id: e.dataset.bookmarkId,
        ...e.getBoundingClientRect().toJSON(),
      }))
    )
  const before = await rectangles()
  await page.evaluate(() => {
    window.open = () => null
  })
  await page.click(".shortcut", { button: "middle" })
  await page.waitForFunction(
    () => Number(document.querySelector(".shortcut").dataset.clicks) === 75
  )
  await page.reload({ waitUntil: "networkidle0" })
  assert.deepEqual(
    await rectangles(),
    before,
    "usage must never move shortcuts"
  )
  checks.push({ name: "stable-shortcuts-across-opens" })
  await openSearch(page, "blbl")
  assert.equal(
    await page.$$eval('[data-value^="bookmark:"]', (es) => es.length),
    1
  )
  const beforeDialog = await rectangles()
  await page.evaluate(() => {
    const key = "tabnest:clicks",
      doc = JSON.parse(localStorage.getItem(key))
    doc.data["https://www.youtube.com"] = 100000
    localStorage.setItem(key, JSON.stringify(doc))
    window.dispatchEvent(new CustomEvent("tabnest:storage", { detail: key }))
  })
  await delay(300)
  assert.deepEqual(await rectangles(), beforeDialog, "modal geometry changed")
  await page.keyboard.press("Escape")
  await delay(320)
  checks.push({ name: "stable-homepage-during-search" })
  for (const theme of ["light", "dark"])
    for (const [width, height] of [
      [320, 400],
      [390, 844],
      [1280, 720],
      [1920, 1080],
    ]) {
      await page.setViewport({ width, height })
      await page.evaluate((theme) => {
        localStorage.setItem("theme", theme)
        window.dispatchEvent(new Event("tabnest:theme"))
      }, theme)
      await delay(280)
      const rs = await rectangles()
      assert.ok(rs.every((r) => r.width >= 55.9 && r.height >= 55.9))
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      )
      await page.screenshot({
        path: `artifacts/upgrade-home-${theme}-${width}.png`,
      })
      await openSearch(page, "blbl")
      await delay(200)
      const dialog = await page.$eval(".search-dialog", (e) => ({
        rect: e.getBoundingClientRect().toJSON(),
        scrollbar: getComputedStyle(
          document.querySelector(".search-command-list")
        ).scrollbarWidth,
      }))
      assert.ok(
        Math.abs(dialog.rect.x + dialog.rect.width / 2 - width / 2) < 1,
        "search must be centered"
      )
      assert.ok(
        dialog.rect.y >= 0 && dialog.rect.bottom <= height,
        "search outside viewport"
      )
      assert.equal(dialog.scrollbar, "none")
      if (width === 1280)
        await page.screenshot({ path: `artifacts/upgrade-search-${theme}.png` })
      await page.keyboard.press("Escape")
      await page.locator('[data-folder-id="demo-常用"]').click()
      await page.waitForSelector(
        '[data-folder-id="demo-常用"][aria-selected="true"]'
      )
      await delay(300)
      assert.ok(await page.$(".launcher-links .shortcut"))
      assert.equal(await page.$(".section-board"), null)
      assert.ok(
        await page.$eval(
          ".folder-dock",
          (el) => el.getBoundingClientRect().right <= innerWidth
        )
      )
      await page.screenshot({
        path: `artifacts/upgrade-folder-${theme}-${width}.png`,
      })
      await page.locator('[data-folder-id=""]').click()
      checks.push({ name: "responsive-materials", theme, width, height })
    }
  await page.setViewport({ width: 1440, height: 900 })
  await page.waitForSelector(".shortcut")
  await page.emulateMediaFeatures([
    { name: "prefers-reduced-motion", value: "reduce" },
  ])
  assert.ok(
    await page.$eval(
      ".shortcut .site-icon",
      (e) => parseFloat(getComputedStyle(e).transitionDuration) < 0.001
    )
  )
  await page.emulateMediaFeatures([])
  await page.locator('[data-folder-id="demo-开发工具"]').click()
  await page.setViewport({ width: 390, height: 500 })
  await page.waitForSelector('[data-bookmark-id="d1"]')
  await showSearchResults(page, "github")
  await page.waitForSelector('.search-results [data-bookmark-id="b1"]')
  assert.ok(await page.$('[data-folder-id=""][aria-selected="true"]'))
  await page.hover('.search-results [data-bookmark-id="b1"]')
  await page.waitForSelector(".shortcut-tooltip")
  assert.ok(
    await page.$eval(".shortcut-tooltip", (el) =>
      el.textContent.includes("书签栏 / 常用")
    )
  )
  await page.keyboard.press("Escape")
  await page.waitForSelector(".search-results", { hidden: true })
  await page.mouse.move(0, 0)
  await page.waitForSelector('[data-bookmark-id="d1"]')
  assert.equal(await page.evaluate(() => scrollY), 0)
  assert.ok(
    await page.$('[data-folder-id="demo-开发工具"][aria-selected="true"]')
  )
  checks.push({ name: "reduced-motion-and-search-return" })
  await page.setViewport({ width: 1440, height: 900 })
  await page.locator('[aria-label="外观与偏好"]').click()
  await page.waitForSelector(".settings-dialog")
  await delay(280)
  const settingsFrames = []
  for (const name of ["书签", "数据", "外观"]) {
    const button = await page.evaluateHandle(
      (name) =>
        [
          ...document.querySelectorAll('.settings-navigation [role="tab"]'),
        ].find((el) => el.textContent.trim() === name),
      name
    )
    await button.asElement().click()
    for (let frame = 0; frame < 12; frame++) {
      settingsFrames.push(
        await page.$eval(".settings-dialog", (el) =>
          el.getBoundingClientRect().toJSON()
        )
      )
      await delay(20)
    }
  }
  assert.ok(
    settingsFrames.every(
      (r) =>
        Math.abs(r.height - settingsFrames[0].height) < 0.1 &&
        Math.abs(r.top - settingsFrames[0].top) < 0.1
    ),
    "settings categories changed dialog height"
  )
  await page.screenshot({ path: "artifacts/settings-final.png" })
  await page.keyboard.press("Escape")
  checks.push({
    name: "settings-fixed-height-category-transitions",
    frames: settingsFrames.length,
  })
  assert.deepEqual(errors, [])
  await writeFile(
    "artifacts/upgrade-ui-check.json",
    JSON.stringify({ checks, errors }, null, 2)
  )
  console.log(JSON.stringify({ checks, errors }))
} finally {
  await browser.close()
  await preview.close()
}
