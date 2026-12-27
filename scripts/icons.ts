import sharp from "sharp"
import { readFileSync } from "node:fs"
const path = "apps/web/public/"
const svg = readFileSync(path + "logo.svg")
for (const size of [180, 192, 512]) {
  await sharp(svg, { density: 600 })
    .resize(size, size)
    .png()
    .toFile(path + "icon-" + size + ".png")
  if (size !== 180) {
    const mark = await sharp(svg, { density: 600 })
      .resize(Math.round(size * 0.8))
      .png()
      .toBuffer()
    await sharp({ create: { width: size, height: size, channels: 3, background: "#4F46E5" } })
      .composite([{ input: mark }])
      .png()
      .toFile(path + "mask-" + size + ".png")
  }
}
