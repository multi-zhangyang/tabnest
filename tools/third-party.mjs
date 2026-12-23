import { readFile, writeFile, readdir } from "node:fs/promises"
import { resolve } from "node:path"

const lock = JSON.parse(await readFile("package-lock.json", "utf8"))
const header = [
  "# Third-party notices",
  "Runtime dependencies distributed with TabNest. Trademarks remain the property of their owners. Local brand assets retain [their notices](public/brands/LICENSE.txt).",
].join("\n\n")
const notices = []

for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path || entry.dev) continue
  let pkg
  try {
    pkg = JSON.parse(await readFile(resolve(path, "package.json"), "utf8"))
  } catch (error) {
    if (entry.optional && error.code === "ENOENT") continue
    throw error
  }
  const licenses = []
  for (const file of await readdir(path, { withFileTypes: true })) {
    if (
      !file.isFile() ||
      !/^(licen[cs]e|copying|notice)(?:\.|$)/i.test(file.name)
    )
      continue
    const text = await readFile(resolve(path, file.name), "utf8")
    licenses.push(
      [`### ${file.name}`, "", "```text", text.trim(), "```", ""].join("\n")
    )
  }
  const license = pkg.license || entry.license || "SEE LICENSE"
  notices.push(
    `## ${pkg.name} ${pkg.version}\n\nLicense: ${license}\n\n${licenses.join("\n")}`
  )
}

await writeFile(
  "THIRD_PARTY_NOTICES.md",
  `${header}\n\n${notices.join("\n")}\n`
)
