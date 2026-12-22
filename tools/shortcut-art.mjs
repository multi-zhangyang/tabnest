/** Rebuild the local launcher artwork from the project's existing logo files. */
import { readFile, mkdir, writeFile } from "node:fs/promises"
import { launchBrowser } from "./runtime.mjs"

const pearl = ["ffffff", "e6e9ee"]
const ink = ["40434f", "0c0d14"]
// File, enamel highlights and shadows, mark tint, optical size.
const finishes = [
  ["github.svg", ink, "fff", 66],
  ["zhihu.svg", ["45b6ff", "0064f6"], "fff", 92],
  ["bilibili.svg", ["ff97b8", "ed3d7e"], "fff", 62],
  ["youtube.svg", ["ff5a51", "ed0022"], "fff", 70],
  ["gmail.ico", pearl, null, 70],
  ["chatgpt.png", pearl, null, 95],
  ["claude.svg", ["fa9c70", "c9563b"], "fff7e6", 70],
  ["gemini.png", pearl, null, 77],
  ["zai.svg", ink, null, 65],
  ["qwen.svg", ["9a84ff", "5143ed"], "fff", 71],
  ["mdn.svg", ["33445a", "0b111a"], "fff", 65],
  ["vite.svg", ["faffff", "d3d4ff"], null, 74],
  ["tailwind.svg", ["55daef", "008fc9"], "fff", 73],
  ["stackoverflow.svg", pearl, "f47a1d", 62],
  ["figma.png", ink, null, 74],
  ["notion.svg", pearl, "1e1e20", 66],
  ["vercel.svg", ink, "fff", 62],
  ["cloudflare.svg", ["ffbd54", "ff6a06"], "fff", 80],
  ["aliyun.svg", pearl, "ff6e00", 70],
  ["tencent.png", pearl, null, 70],
  ["taobao.png", ["ffae20", "ff5704"], null, 94],
  ["jd.png", ["ff4930", "d80e13"], null, 76],
  ["douban.svg", ["52d477", "008934"], "fff", 59],
  ["weibo.svg", ["fff7ad", "ffbe2d"], "e33627", 73],
]
const browser = await launchBrowser()
try {
  await mkdir("public/shortcuts", { recursive: true })
  const page = await browser.newPage()
  const icon = await readFile("public/icons/icon.svg")
  for (const size of [16, 32, 48, 128]) {
    const png = await page.evaluate(
      async ({ uri, size }) => {
        const img = new Image()
        img.src = uri
        await img.decode()
        const canvas = document.createElement("canvas")
        canvas.width = canvas.height = size
        canvas.getContext("2d").drawImage(img, 0, 0, size, size)
        return canvas.toDataURL().split(",")[1]
      },
      { uri: "data:image/svg+xml;base64," + icon.toString("base64"), size }
    )
    await writeFile(
      "public/icons/icon" + size + ".png",
      Buffer.from(png, "base64")
    )
  }
  for (const [file, tones, tint, size] of finishes) {
    const input = await readFile("public/brands/" + file)
    const name = file.split(".")[0]
    const svg = file.endsWith(".svg")
    const uri =
      "data:image/" +
      (svg ? "svg+xml" : file.endsWith(".ico") ? "x-icon" : "png") +
      ";base64," +
      input.toString("base64")
    const path = tint
      ? input.toString().match(/<path [^>]*d="([^"]+)"/)[1]
      : null
    const output = await page.evaluate(
      async ({ name, uri, tones, tint, size, path }) => {
        const canvas = document.createElement("canvas")
        canvas.width = canvas.height = 256
        const c = canvas.getContext("2d")
        c.scale(2.56, 2.56)
        const outline = new Path2D(
          "M50 0C71 0 81 0 89 6Q100 13 100 36V64Q100 87 89 94C81 100 71 100 50 100C29 100 19 100 11 94Q0 87 0 64V36Q0 13 11 6C19 0 29 0 50 0Z"
        )
        const paint = (gradient, stops) => {
          for (const [at, tone] of stops) gradient.addColorStop(at, "#" + tone)
          c.fillStyle = gradient
          c.fill(outline)
        }
        const white = tones[0] === "ffffff"
        paint(c.createLinearGradient(40, 0, 62, 100), [
          [0, tones[0]],
          [1, tones[1]],
        ])
        c.clip(outline)
        paint(c.createRadialGradient(28, 0, 1, 30, 2, 85), [
          [0, white ? "ffffffff" : "ffffff36"],
          [1, "ffffff00"],
        ])
        paint(c.createLinearGradient(0, 0, 0, 100), [
          [0, "ffffff43"],
          [0.14, "ffffff00"],
          [0.88, "00000000"],
          [0.98, "0000000e"],
          [1, "00000024"],
        ])
        const mark = document.createElement("canvas")
        mark.width = mark.height = 216
        const m = mark.getContext("2d", { willReadFrequently: true })
        if (name === "zai") {
          m.fillStyle = "white"
          m.fill(new Path2D("M21 27h173v29L72 162h123v28H21v-28L146 56H21Z"))
        } else if (name === "tencent") {
          const blue = m.createLinearGradient(32, 170, 141, 49)
          blue.addColorStop(0, "#00c8d2")
          blue.addColorStop(1, "#0068fe")
          m.strokeStyle = blue
          m.lineWidth = 20
          m.lineCap = "round"
          m.stroke(
            new Path2D(
              "M156 71 C136 25 73 29 56 77 M96 100 L77 85 C49 64 10 85 10 122 A46 46 0 0 0 56 168 H162 A44 44 0 1 0 131 93 L56 168"
            )
          )
        } else if (tint) {
          m.scale(9, 9)
          m.fillStyle = "#" + tint
          m.fill(new Path2D(path), "evenodd")
          if (name === "zhihu") {
            // The supplied glyph is cut out of a plate.
            m.globalCompositeOperation = "source-out"
            m.fillRect(2.5, 2.5, 19, 19)
          }
        } else {
          const img = new Image()
          img.src = uri
          await img.decode()
          m.drawImage(img, 0, 0, 216, 216)
          const mask = m.getImageData(0, 0, 216, 216)
          const p = mask.data
          for (let i = 0; i < p.length; i += 4) {
            const r = p[i],
              g = p[i + 1],
              b = p[i + 2]
            if (name === "chatgpt") {
              p[i + 3] *= 1 - (r + g + b) / 765
              p[i] = 24
              p[i + 1] = 27
              p[i + 2] = 29
            }
            if (name === "figma" && Math.max(r, g, b) < 56) p[i + 3] = 0
            if (name === "taobao" || name === "jd") {
              p[i + 3] *= Math.max(0, (b - 50) / 205)
              p[i] = p[i + 1] = p[i + 2] = 255
            }
          }
          m.putImageData(mask, 0, 0)
        }
        const left = 50 - size / 2,
          top = left + (name === "vercel" ? -2 : 0)
        c.shadowColor = white ? "rgba(25,39,76,.19)" : "rgba(18,12,41,.23)"
        c.shadowOffsetY = 6
        c.shadowBlur = 9
        c.drawImage(mark, left, top, size, size)
        c.shadowColor = "transparent"
        const edge = c.createLinearGradient(46, 0, 58, 100)
        edge.addColorStop(0, "#ffffffcf")
        edge.addColorStop(0.46, "#ffffff25")
        edge.addColorStop(1, "#30344638")
        c.strokeStyle = edge
        c.lineWidth = 2.3
        c.stroke(outline)
        return canvas.toDataURL("image/webp", 0.97).split(",")[1]
      },
      { name, uri, tones, tint, size, path }
    )
    await writeFile(
      "public/shortcuts/" + name + ".webp",
      Buffer.from(output, "base64")
    )
  }
} finally {
  await browser.close()
}
