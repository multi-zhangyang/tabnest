import assert from "node:assert/strict"
import { mkdir, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { launchBrowser } from "./runtime.mjs"

const browser = await launchBrowser({ pipe: true, enableExtensions: true })
const checks = [],
  errors = []
let currentPage, currentSample
try {
  const id = await browser.installExtension(resolve("dist"))
  const url = `chrome-extension://${id}/index.html`
  const setup = await browser.newPage()
  await setup.goto(url)
  await setup.waitForSelector(".launcher")
  await setup.evaluate(async () => {
    await chrome.bookmarks.create({
      parentId: "1",
      title: "Startup fixture",
      url: "https://example.com/",
    })
  })
  for (const theme of ["light", "dark"]) {
    await setup.evaluate((theme) => localStorage.setItem("theme", theme), theme)
    const page = await browser.newPage()
    page.on("pageerror", (e) => errors.push(e.message))
    await page.evaluateOnNewDocument(() => {
      window.__surfaceFrames = []
      const sample = () => {
        const root = document.getElementById("root")
        const card = document.querySelector(".shortcut")
        window.__surfaceFrames.push({
          background: getComputedStyle(document.documentElement)
            .backgroundColor,
          phase: document.documentElement.dataset.startup,
          opacity: root ? Number(getComputedStyle(root).opacity) : 0,
          loading: !!document.querySelector(".loading-grid"),
          bounds: card?.getBoundingClientRect().toJSON(),
        })
        requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
    await page.goto("chrome://newtab")
    await page.waitForFunction(
      () =>
        document.documentElement.dataset.startup === "ready" &&
        Number(getComputedStyle(document.getElementById("root")).opacity) === 1
    )
    const frames = await page.evaluate(() => window.__surfaceFrames)
    assert.ok(
      frames.every(
        (f) =>
          f.background ===
          (theme === "dark" ? "rgb(22, 23, 28)" : "rgb(246, 247, 250)")
      ),
      "Startup painted the wrong background"
    )
    assert.ok(
      frames.filter((f) => f.phase === "pending").every((f) => f.opacity === 0),
      "Unfinished layout was revealed"
    )
    assert.ok(
      frames.every((f) => !f.loading || f.opacity === 0),
      "Loading placeholders flashed"
    )
    for (let i = 1; i < frames.length; i++)
      assert.ok(
        frames[i].opacity >= frames[i - 1].opacity - 0.001,
        "Startup visibility reversed"
      )
    const visible = frames.filter((f) => f.phase === "ready" && f.bounds)
    assert.ok(
      visible.length > 0 &&
        visible.every((f) =>
          ["x", "y", "width", "height"].every(
            (k) => Math.abs(f.bounds[k] - visible[0].bounds[k]) < 0.1
          )
        ),
      "Geometry shifted during startup reveal"
    )
    checks.push({
      name: "steady-background-single-reveal",
      theme,
      frames: frames.length,
    })
    await page.close()
  }
  // Persisted legacy layouts always open in the same launcher.
  for (const layout of ["zones", "heat"]) {
    currentSample = layout
    await setup.evaluate(async (layout) => {
      await chrome.storage.local.set({
        "tabnest:settings": {
          schemaVersion: 1,
          revision: 1,
          updatedAt: new Date().toISOString(),
          data: { layout },
        },
      })
    }, layout)
    currentPage = await browser.newPage()
    await currentPage.goto(url)
    await currentPage.waitForSelector(".shortcut")
    assert.equal(
      await currentPage.$('.section-board, [aria-label="书签库"]'),
      null
    )
    await currentPage
      .locator('.launcher-tabs [data-folder-id]:not([data-folder-id=""])')
      .click()
    await currentPage.waitForSelector(
      '.launcher-tabs [aria-selected="true"]:not([data-folder-id=""])'
    )
    await setup.bringToFront()
    assert.ok(await setup.$(".launcher"))
    await currentPage.close()
    checks.push({ name: "legacy-layout-single-launcher", layout })
  }
  assert.deepEqual(errors, [])
  await mkdir("artifacts", { recursive: true })
  await writeFile(
    "artifacts/startup-check.json",
    JSON.stringify({ checks, errors }, null, 2)
  )
  console.log(JSON.stringify({ passed: checks.length, errors }))
} catch (error) {
  await mkdir("artifacts", { recursive: true })
  const frames = await currentPage
    ?.evaluate(() => window.__navigationFrames)
    .catch(() => null)
  await writeFile(
    "artifacts/startup-failure.json",
    JSON.stringify(
      {
        sample: currentSample,
        error: error.stack,
        frames,
        checks,
        errors,
      },
      null,
      2
    )
  )
  await currentPage
    ?.screenshot({ path: "artifacts/startup-failure.png" })
    .catch(() => {})
  throw error
} finally {
  await browser.close()
}
