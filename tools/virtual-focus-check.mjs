import assert from "node:assert/strict"
import { writeFile } from "node:fs/promises"
import { launchBrowser, openPreview, servePreview } from "./runtime.mjs"
import { showSearchResults } from "./search-helpers.mjs"

const preview = await servePreview(),
  browser = await launchBrowser()
const checks = [],
  errors = []
let page
try {
  page = await browser.newPage()
  if (process.env.TEST_CPU_RATE)
    await page.emulateCPUThrottling(Number(process.env.TEST_CPU_RATE))
  page.on("pageerror", (e) => errors.push(e.message))
  await openPreview(page, preview.url)
  await page.evaluate(() => {
    localStorage.clear()
    localStorage.setItem(
      "tabnest:demo-bookmarks:v2",
      JSON.stringify({
        folders: [
          {
            id: "root",
            title: "书签栏",
            path: "书签栏",
            root: true,
            parentId: "0",
          },
        ],
        groups: [
          {
            id: "root",
            name: "书签栏",
            items: Array.from({ length: 500 }, (_, i) => ({
              id: `b${i}`,
              title: `站点 ${i}`,
              parentId: "root",
              url: `https://site${i}.test/`,
              index: i,
            })),
          },
        ],
      })
    )
  })
  await page.reload()
  await page.waitForSelector(".shortcut")
  await showSearchResults(page, "站点")
  await page.evaluate(() => {
    window.__focusEvents = []
    for (const type of [
      "keydown",
      "pointerdown",
      "wheel",
      "focusin",
      "focusout",
    ])
      window.addEventListener(
        type,
        (event) => {
          window.__focusEvents.push({
            type,
            key: event.key,
            target: event.target?.getAttribute?.("data-bookmark-id"),
            related: event.relatedTarget?.getAttribute?.("data-bookmark-id"),
          })
        },
        true
      )
  })
  const reveal = async (id) =>
    page.waitForFunction(
      (id) => {
        const el = document.activeElement,
          rect = el.getBoundingClientRect()
        return (
          el.dataset.bookmarkId === id &&
          rect.top >= 75 &&
          rect.bottom <= innerHeight + 1
        )
      },
      { timeout: 4000 },
      id
    )
  await page.$eval('.search-results [data-bookmark-id="b0"]', (e) => e.focus())
  await page.keyboard.press("End")
  await reveal("b499")
  // Simulate the row-height change caused by a late fallback font on CI.
  await page.evaluate(() => {
    window.__focusFrames = []
    const sample = () => {
      window.__focusFrames.push({
        scrollY,
        top: document.activeElement?.getBoundingClientRect().top,
        grid: document.querySelector(".search-results")?.getAttribute("style"),
      })
      if (window.__focusFrames.length < 60) requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  await page.addStyleTag({ content: ".bookmark-title { line-height: 24px; }" })
  await new Promise((r) => setTimeout(r, 200))
  await reveal("b499")
  checks.push("end-focus-survives-late-row-measurement")
  await page.keyboard.press("Home")
  await reveal("b0")
  checks.push("home-reveals-first-result")
  const capacity = await page.$$eval(
    ".search-results .shortcut",
    (els) => els.length
  )
  assert.ok(capacity > 0 && capacity < 500)
  await page.focus('[data-bookmark-id="b' + (capacity - 1) + '"]')
  await page.keyboard.press("Tab")
  await reveal("b" + capacity)
  await page.keyboard.down("Shift")
  await page.keyboard.press("Tab")
  await page.keyboard.up("Shift")
  await reveal("b" + (capacity - 1))
  checks.push("tab-and-reverse-tab-across-pages")
  await page.mouse.move(700, 500)
  await page.mouse.wheel({ deltaY: 3000 })
  await page.waitForSelector('[data-bookmark-id="b' + capacity + '"]')
  await new Promise((r) => setTimeout(r, 300))
  assert.equal(await page.$('[data-bookmark-id="b0"]'), null)
  assert.equal(
    await page.evaluate(() => document.activeElement.dataset.bookmarkId),
    undefined
  )
  assert.equal(await page.evaluate(() => scrollY), 0)
  checks.push("manual-paging-does-not-follow-focus")
  assert.deepEqual(errors, [])
  await writeFile(
    "artifacts/virtual-focus-check.json",
    JSON.stringify({ checks, errors }, null, 2)
  )
  console.log(JSON.stringify({ checks, errors }))
} catch (error) {
  await page
    ?.screenshot({ path: "artifacts/virtual-focus-failure.png" })
    .catch(() => {})
  const geometry = await page
    ?.evaluate(() => ({
      focus: document.activeElement?.outerHTML.slice(0, 400),
      rect: document.activeElement?.getBoundingClientRect().toJSON(),
      grid: document.querySelector(".search-results")?.getAttribute("style"),
      scrollY,
      height: innerHeight,
      scrollHeight: document.documentElement.scrollHeight,
      frames: window.__focusFrames,
      events: window.__focusEvents,
    }))
    .catch(() => null)
  await writeFile(
    "artifacts/virtual-focus-failure.json",
    JSON.stringify({ error: error.stack, checks, geometry, errors }, null, 2)
  )
  throw error
} finally {
  await browser.close()
  await preview.close()
}
