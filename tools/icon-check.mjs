import assert from "node:assert/strict"
import { createServer } from "node:http"
import { readFile, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { launchBrowser } from "./runtime.mjs"

// Give an isolated Chromium profile real low-resolution favicons. The browser's
// _favicon endpoint often expands both files to a nominal 128 x 128 bitmap.
const files = new Map()
for (const size of [16, 32, 48, 128]) {
  const png = await readFile("dist/icons/icon" + size + ".png")
  assert.equal(png.readUInt32BE(16), size)
  assert.equal(png.readUInt32BE(20), size)
  files.set(size, png)
}
const requests = []
const server = createServer((req, res) => {
  requests.push(req.url)
  const size = req.url.includes("16") ? 16 : 32
  if (req.url.endsWith(".png")) {
    res.writeHead(200, { "Content-Type": "image/png" })
    return res.end(files.get(size))
  }
  res.writeHead(200, { "Content-Type": "text/html" })
  res.end(
    '<link rel="icon" type="image/png" sizes="' +
      size +
      "x" +
      size +
      '" href="/icon-' +
      size +
      '.png"><title>Sample</title>'
  )
})
const browser = await launchBrowser({ pipe: true, enableExtensions: true })
try {
  await new Promise((done) => server.listen(0, "127.0.0.1", done))
  const base = "http://127.0.0.1:" + server.address().port
  const id = await browser.installExtension(resolve("dist"))
  const page = await browser.newPage()
  await page.goto("chrome-extension://" + id + "/index.html")
  const site = await browser.newPage()
  for (const size of [16, 32]) {
    await site.goto(base + "/sample-" + size, { waitUntil: "networkidle0" })
  }
  await site.close()
  await page.bringToFront()
  const visited = requests.length
  await page.evaluate(async (base) => {
    for (const size of [16, 32])
      await chrome.bookmarks.create({
        parentId: "1",
        url: base + "/sample-" + size,
        title: "Sample " + size,
      })
    await chrome.bookmarks.create({
      parentId: "1",
      url: "https://missing.invalid/",
      title: "未知站点",
    })
  }, base)
  await page.waitForSelector('.adaptive-icon[data-source-pixels="16"] img', {
    timeout: 6000,
  })
  await page.waitForSelector('.adaptive-icon[data-source-pixels="32"] img', {
    timeout: 6000,
  })
  const checks = []
  for (const ratio of [1, 1.25, 2]) {
    await page.setViewport({
      width: 1536,
      height: 728,
      deviceScaleFactor: ratio,
    })
    await page.reload({ waitUntil: "networkidle0" })
    await page.waitForSelector('.adaptive-icon[data-source-pixels="16"] img', {
      timeout: 6000,
    })
    const samples = await page.$$eval(".adaptive-icon img", (images) =>
      images.map((img) => ({
        pixels: Number(img.parentElement.dataset.sourcePixels),
        displayed: Math.round(
          img.getBoundingClientRect().width * devicePixelRatio
        ),
      }))
    )
    assert.equal(samples.length, 2)
    for (const sample of samples)
      assert.ok(sample.displayed <= sample.pixels, JSON.stringify(sample))
    assert.equal(
      await page.$eval(
        '.adaptive-icon [data-slot="avatar-fallback"]',
        (el) => el.textContent
      ),
      "未"
    )
    assert.equal(await page.title(), "新标签页")
    assert.ok(await page.$('link[rel="icon"][sizes="any"]'))
    checks.push({ ratio, samples })
  }
  assert.equal(
    requests.length,
    visited,
    "Offline icon lookup contacted a bookmarked site"
  )
  await writeFile(
    "artifacts/icon-check.json",
    JSON.stringify({ checks, errors: [] }, null, 2)
  )
  console.log(JSON.stringify(checks))
} finally {
  await browser.close()
  server.close()
}
