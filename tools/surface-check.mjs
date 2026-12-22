import assert from "node:assert/strict"
import { mkdir, writeFile } from "node:fs/promises"
import { AxePuppeteer } from "@axe-core/puppeteer"
import axe from "axe-core"
import { launchBrowser, openPreview, servePreview } from "./runtime.mjs"

const server = await servePreview()
const browser = await launchBrowser()
const errors = [],
  checks = []
try {
  await mkdir("artifacts", { recursive: true })
  const page = await browser.newPage()
  page.on("pageerror", (e) => errors.push(e.message))
  await openPreview(page, server.url, { waitUntil: "networkidle0" })
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => {
      localStorage.setItem("theme", value)
    }, theme)
    await page.reload({ waitUntil: "networkidle0" })
    await page.waitForSelector(".shortcut")
    assert.equal(await page.$(".heat-canvas"), null)
    assert.equal(await page.title(), "新标签页")
    assert.equal(
      await page.evaluate(() => document.body.textContent.includes("TabNest")),
      false
    )
    const artwork = await page.evaluate(async () => {
      const images = [...document.querySelectorAll(".shortcut .site-icon img")]
      await Promise.all(images.map((image) => image.decode()))
      return images.filter(
        (image) =>
          image.src.startsWith(location.origin + "/shortcuts/") &&
          image.naturalWidth === 256
      ).length
    })
    assert.equal(
      artwork,
      await page.$$eval(".shortcut", (nodes) => nodes.length)
    )
    const audit = await new AxePuppeteer(page, axe.source)
      .withTags(["wcag2a", "wcag2aa"])
      .analyze()
    assert.deepEqual(
      audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      []
    )
    for (const [width, height] of [
      [1440, 900],
      [1920, 800],
      [1280, 720],
      [1024, 768],
      [768, 1024],
      [390, 844],
      [320, 568],
      [320, 400],
    ]) {
      await page.setViewport({ width, height })
      await page.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r))
          )
      )
      const geometry = await page.evaluate(() => {
        const rect = (s) => document.querySelector(s).getBoundingClientRect()
        const links = [...document.querySelectorAll(".shortcut")]
        const box = rect(".launcher")
        return {
          width: document.documentElement.scrollWidth,
          height: document.documentElement.scrollHeight,
          count: links.length,
          titles: links.every((link) => {
            const icon = link
              .querySelector(".site-icon")
              .getBoundingClientRect()
            const text = link
              .querySelector(".bookmark-title")
              .getBoundingClientRect()
            return (
              Math.abs(text.x + text.width / 2 - icon.x - icon.width / 2) < 1 &&
              text.bottom <= box.bottom &&
              text.left >= 0 &&
              text.right <= innerWidth
            )
          }),
          separated:
            rect(".search-trigger").bottom < rect(".launcher-links").top &&
            rect(".launcher-links").bottom <= rect(".folder-dock").top &&
            rect(".folder-dock").right <= innerWidth,
        }
      })
      assert.equal(geometry.width, width)
      if (height >= 560) assert.equal(geometry.height, height)
      assert.ok(geometry.count >= 3 && geometry.count <= 24)
      assert.ok(
        geometry.titles && geometry.separated,
        JSON.stringify({ theme, width, height, geometry })
      )
      checks.push({ theme, width, height, shortcuts: geometry.count })
    }
    await page.keyboard.press("Tab")
    await page.focus(".shortcut")
    assert.ok(
      await page.$eval(
        ".shortcut",
        (link) =>
          link.matches(":focus-visible") &&
          getComputedStyle(link.querySelector(".site-icon")).outlineStyle !==
            "none"
      )
    )
  }
  assert.deepEqual(errors, [])
  await writeFile(
    "artifacts/surface-check.json",
    JSON.stringify({ checks, errors }, null, 2)
  )
  console.log(JSON.stringify({ passed: checks.length, errors }))
} finally {
  await browser.close()
  await server.close()
}
