import assert from "node:assert/strict"
import { mkdir, writeFile, readFile } from "node:fs/promises"
import { launchBrowser, openPreview, servePreview } from "./runtime.mjs"
import { openSearch } from "./search-helpers.mjs"

// Public sample sites only. This fixture never reads a Chrome bookmark tree.
const sections = [
  [
    "开发文档",
    [
      ["MDN Web Docs", "https://developer.mozilla.org/zh-CN/", 32],
      ["Vite", "https://vite.dev/guide/", 15],
      ["Tailwind CSS", "https://tailwindcss.com/docs", 24],
      ["Stack Overflow", "https://stackoverflow.com/", 9],
    ],
  ],
  [
    "工作空间",
    [
      ["GitHub", "https://github.com/", 72],
      ["Figma", "https://www.figma.com/", 36],
      ["Notion", "https://www.notion.so/", 48],
      ["Gmail", "https://mail.google.com/", 12],
    ],
  ],
  [
    "AI 工作台",
    [
      ["ChatGPT", "https://chatgpt.com/", 56],
      ["Claude", "https://claude.ai/", 28],
      ["Gemini", "https://gemini.google.com/", 8],
      ["通义千问", "https://tongyi.aliyun.com/", 4],
    ],
  ],
  [
    "云端部署",
    [
      ["Vercel", "https://vercel.com/", 18],
      ["Cloudflare", "https://www.cloudflare.com/", 10],
      ["阿里云", "https://www.aliyun.com/", 3],
      ["腾讯云", "https://cloud.tencent.com/", 2],
    ],
  ],
  [
    "阅读与社区",
    [
      ["知乎", "https://www.zhihu.com/", 16],
      ["豆瓣", "https://www.douban.com/", 7],
      ["哔哩哔哩", "https://www.bilibili.com/", 20],
      ["YouTube", "https://www.youtube.com/", 44],
    ],
  ],
  [
    "灵感收藏",
    [
      ["Figma Community", "https://www.figma.com/community", 5],
      ["GitHub Explore", "https://github.com/explore", 2],
      ["Notion 模板", "https://www.notion.so/templates", 1],
      ["MDN CSS", "https://developer.mozilla.org/zh-CN/docs/Web/CSS", 0],
    ],
  ],
]
const folders = [
  {
    id: "sample-bar",
    title: "书签栏",
    path: "书签栏",
    parentId: "0",
    root: true,
    folderType: "bookmarks-bar",
  },
]
const clicks = {},
  groups = [{ id: "sample-bar", name: "书签栏", items: [] }]
for (const [index, [title, sites]] of sections.entries()) {
  const id = `sample-folder-${index}`,
    path = `书签栏 / ${title}`
  folders.push({ id, title, path, parentId: "sample-bar", index })
  groups.push({
    id,
    name: path,
    items: sites.map(([title, url, count], i) => {
      clicks[url] = count
      return {
        id: `sample-${index}-${i}`,
        title,
        url,
        parentId: id,
        index: i,
        dateAdded: 1750000000000 + i * 1000,
      }
    }),
  })
}
folders.push({
  id: "sample-other",
  title: "其他书签",
  path: "其他书签",
  parentId: "0",
  root: true,
  folderType: "other",
})
groups.push({ id: "sample-other", name: "其他书签", items: [] })
assert.ok(
  !process.env.TEST_URL,
  "Documentation captures must use the isolated local preview"
)
const output = "docs/screenshots"
const viewport = { width: 1280, height: 800, deviceScaleFactor: 1 }
const build = JSON.parse(await readFile("dist/build-info.json", "utf8"))
let extensionSha256
try {
  const candidate = JSON.parse(
    await readFile("artifacts/candidate.json", "utf8")
  )
  if (candidate.buildId === build.buildId) extensionSha256 = candidate.sha256
} catch (error) {
  if (error.code !== "ENOENT") throw error
}
const preview = await servePreview(),
  browser = await launchBrowser(),
  errors = []
try {
  const page = await browser.newPage()
  await page.setViewport(viewport)
  page.on("pageerror", (e) => errors.push(e.message))
  await page.setRequestInterception(true)
  page.on("request", (request) => {
    if (
      request.url().startsWith(preview.url) ||
      /^(data|blob):/.test(request.url())
    )
      void request.continue()
    else void request.abort()
  })
  await openPreview(page, preview.url)
  await page.evaluate(
    ({ groups, folders, clicks }) => {
      localStorage.clear()
      const save = (key, data) =>
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 1,
            revision: 1,
            updatedAt: "2026-09-28T00:00:00.000Z",
            data,
          })
        )
      save("tabnest:demo-bookmarks:v2", { groups, folders })
      save("tabnest:clicks", clicks)
      save("tabnest:settings", { onlineIcons: false })
      localStorage.setItem("theme", "light")
    },
    { groups, folders, clicks }
  )
  await mkdir(output, { recursive: true })
  const files = []
  async function capture(name) {
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        [...document.images].map((img) => img.decode().catch(() => {}))
      )
    })
    await new Promise((resolve) => setTimeout(resolve, 480))
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth
      ),
      false
    )
    const filename = `${name}.png`
    await page.screenshot({ path: `${output}/${filename}` })
    files.push(filename)
  }
  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => localStorage.setItem("theme", theme), theme)
    await page.reload()
    await page.waitForSelector(".bookmark-card")
    await page.waitForSelector(".shortcut")
    await capture(`home-${theme}`)
    await page.locator('[data-folder-id="sample-folder-2"]').click()
    await page.waitForSelector(
      '[data-folder-id="sample-folder-2"][aria-selected="true"]'
    )
    assert.equal(await page.$$eval(".shortcut", (els) => els.length), 4)
    await page.mouse.move(0, 0)
    await capture(`folders-${theme}`)
    await page.locator('[data-folder-id=""]').click()
    await page.waitForSelector('[data-folder-id=""][aria-selected="true"]')
  }
  // Keep the blinking insertion caret out of both dialog screenshots.
  await page.addStyleTag({
    content: "input, textarea { caret-color: transparent }",
  })
  await openSearch(page, "wendang")
  await page.waitForSelector('[data-value^="folder:"]')
  await capture("search-dark")
  await page.keyboard.press("Escape")
  await page.locator('[aria-label="新建"]').click()
  const item = await page.waitForFunction(() =>
    [...document.querySelectorAll('[role="menuitem"]')].find(
      (e) => e.textContent === "新建书签"
    )
  )
  await item.asElement().asLocator().click()
  await page.waitForSelector("#bookmark-url")
  await capture("editor-dark")
  assert.deepEqual(errors, [])
  const metadata = {
    version: build.version,
    buildId: build.buildId,
    extensionSha256,
    viewport: `${viewport.width}×${viewport.height}`,
    fixture: "public sample bookmarks",
    personalBookmarks: false,
    files,
  }
  await writeFile(
    `${output}/metadata.json`,
    JSON.stringify(metadata, null, 2) + "\n"
  )
  console.log(JSON.stringify({ screenshots: files, errors }))
} finally {
  await browser.close()
  await preview.close()
}
