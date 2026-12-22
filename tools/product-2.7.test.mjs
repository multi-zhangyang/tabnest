import { test, after } from "node:test"
import assert from "node:assert/strict"
import { createServer } from "vite"
const values = new Map()
globalThis.localStorage = {
  getItem: (k) => values.get(k) ?? null,
  setItem: (k, v) => values.set(k, String(v)),
  removeItem: (k) => values.delete(k),
}
const server = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: "custom",
  logLevel: "error",
})
after(() => server.close())
const recent = await server.ssrLoadModule("/src/lib/recent.ts")
const prefs = await server.ssrLoadModule("/src/lib/preferences.ts")
const search = await server.ssrLoadModule("/src/lib/search.ts")
const backup = await server.ssrLoadModule("/src/lib/backup.ts")
const book = (id, url = "https://" + id + ".test/") => ({
  id,
  title: "站点",
  url,
})
test("fresh defaults open foreground tabs and legacy missing preferences retain current tabs", async () => {
  values.clear()
  assert.equal((await prefs.loadSettings()).newTab, true)
  assert.equal(prefs.clampSettings({ layout: "heat" }).newTab, false)
  for (const newTab of [true, false])
    assert.equal(prefs.clampSettings({ newTab }).newTab, newTab)
})
test("recent opens canonicalize, deduplicate, exclude invalid and cap at fifty", async () => {
  values.clear()
  const rows = Array.from({ length: 70 }, (_, i) => ({
    url: "https://site" + i + ".test",
    openedAt: i,
  }))
  rows.push(
    { url: "javascript:alert(1)", openedAt: 100 },
    { url: "https://site69.test/", openedAt: 99 }
  )
  const valid = recent.validateRecent(rows)
  assert.equal(valid.length, 50)
  assert.equal(valid[0].openedAt, 99)
  assert.equal(valid.filter((x) => x.url === "https://site69.test/").length, 1)
  await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      recent.recordRecent("https://same.test", i)
    )
  )
  assert.deepEqual(await recent.loadRecent(), [
    { url: "https://same.test/", openedAt: 9 },
  ])
})
test("recent results resolve surviving bookmarks, skip removed URLs and show at most eight", () => {
  const items = Array.from({ length: 12 }, (_, i) => book(String(i)))
  items.unshift(book("copy", items[0].url))
  const rows = recent.validateRecent(
    items
      .map((item, i) => ({ url: item.url, openedAt: 100 - i }))
      .concat({ url: "https://removed.test/", openedAt: 200 })
  )
  const result = recent.recentBookmarks(items, rows)
  assert.equal(result.length, 8)
  assert.equal(result[0].id, "copy")
  assert.equal(new Set(result.map((x) => x.url)).size, 8)
})
test("search uses relevance then heat, recent and stable order with exact titles first", () => {
  const items = [
    book("a"),
    book("b"),
    book("c"),
    book("d"),
    { ...book("e"), title: "站点 扩展" },
  ]
  const index = search.createSearchIndex(items, [])
  const hits = search.searchBookmarks(
    index,
    "站点",
    { [items[4].url]: 999, [items[1].url]: 5 },
    [{ url: items[2].url, openedAt: 100 }]
  )
  assert.deepEqual(
    hits.map((x) => x.id),
    ["b", "c", "a", "d", "e"]
  )
  assert.deepEqual(search.searchBookmarks(index,"站点",new Float64Array([0,5,0,0,999]),
    [{ url: items[2].url, openedAt: 100 }]),hits)
})
test("full JSON includes optional recents while old backups and plain exports remain compatible", async () => {
  values.clear()
  await recent.recordRecent("https://a.test", 123)
  const data = {
    folders: [{ id: "g", title: "目录", path: "目录" }],
    groups: [
      { id: "g", name: "目录", items: [{ ...book("a"), parentId: "g" }] },
    ],
  }
  const full = await backup.createFullBackup(data)
  assert.equal(full.version, 5)
  assert.equal(full.preferences.recent[0].openedAt, 123)
  assert.equal(
    backup.parseBackup(JSON.stringify(full)).preferences.recent.length,
    1
  )
  delete full.preferences.recent
  assert.ok(backup.parseBackup(JSON.stringify(full)).preferences)
  assert.equal(backup.createBackup(data).preferences, undefined)
})
test("recent storage failure cannot change the independently persisted click count", async () => {
  values.clear()
  const setter = globalThis.localStorage.setItem
  globalThis.localStorage.setItem = (key, value) => {
    if (key === "tabnest:recent:v1") throw Error("quota")
    setter(key, value)
  }
  try {
    await assert.rejects(recent.recordRecent("https://a.test"))
    await prefs.bumpClick("https://a.test")
    assert.equal((await prefs.loadClicks())["https://a.test"], 1)
  } finally {
    globalThis.localStorage.setItem = setter
  }
})
