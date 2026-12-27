import { lookup, type LookupAddress } from "node:dns"
import { request } from "node:https"
import { BlockList, isIP } from "node:net"
import sharp from "sharp"
import { sql, type Store } from "./db.js"

// Retailer icons come from the retailer's own website, fetched by the server on first view and
// cached per host. Uploaded logos take priority; the client shows initials when this has none.
const size = 128,
  minimum = 48,
  day = 86400000
const blocked = new BlockList()
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const)
  blocked.addSubnet(net, prefix, "ipv4")
for (const [net, prefix] of [
  ["::", 96],
  ["64:ff9b::", 96],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const)
  blocked.addSubnet(net, prefix, "ipv6")
const isBlocked = (a: LookupAddress) => blocked.check(a.address, a.family === 6 ? "ipv6" : "ipv4")

// Resolves at connection time so a rebinding DNS answer cannot reach the private network.
function publicLookup(
  host: string,
  options: { all?: boolean },
  done: (err: Error | null, address: string | LookupAddress[], family?: number) => void,
) {
  lookup(host, { all: true }, (err, list) => {
    if (err) return done(err, "")
    if (!list.length || list.some(isBlocked)) return done(Error("Private address"), "")
    if (options.all) done(null, list)
    else done(null, list[0].address, list[0].family)
  })
}

type Reply = { url: URL; status: number; type: string; body: Buffer }
function get(url: URL, accept: string, limit: number, redirects = 4): Promise<Reply> {
  return new Promise((resolve, reject) => {
    if (url.protocol !== "https:" || isIP(url.hostname.replace(/^\[|\]$/g, "")) || url.username)
      return reject(Error("Unsupported address"))
    const req = request(
      url,
      {
        lookup: publicLookup as never,
        timeout: 6000,
        headers: {
          accept,
          "accept-encoding": "identity",
          "user-agent": "Mozilla/5.0 (compatible; CardStack retailer icons)",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0
        if (status >= 300 && status < 400 && res.headers.location && redirects) {
          res.resume()
          let next: URL
          try {
            next = new URL(res.headers.location, url)
          } catch {
            return reject(Error("Bad redirect"))
          }
          return get(next, accept, limit, redirects - 1).then(resolve, reject)
        }
        if (status !== 200) {
          res.resume()
          return resolve({ url, status, type: "", body: Buffer.alloc(0) })
        }
        const chunks: Buffer[] = []
        let total = 0
        res.on("data", (chunk: Buffer) => {
          total += chunk.length
          chunks.push(chunk)
          if (total >= limit) res.destroy()
        })
        const finish = () =>
          resolve({
            url,
            status,
            type: String(res.headers["content-type"] ?? ""),
            body: Buffer.concat(chunks).subarray(0, limit),
          })
        res.on("end", finish)
        res.on("close", finish)
        res.on("error", reject)
      },
    )
    req.on("timeout", () => req.destroy(Error("Timeout")))
    req.on("error", reject)
    req.end()
  })
}

type Candidate = { href: URL; size: number; kind: "raster" | "svg" | "manifest" }
const attribute = (tag: string, name: string) => {
  const m = tag.match(
    new RegExp("\\s" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"),
  )
  return (m?.[1] ?? m?.[2] ?? m?.[3] ?? "").trim()
}
const secure = (href: string, base: URL) => {
  try {
    const url = new URL(href, base)
    if (url.protocol === "http:") url.protocol = "https:"
    return url.protocol === "https:" ? url : null
  } catch {
    return null
  }
}
const largest = (sizes: string) =>
  Math.max(
    0,
    ...sizes
      .split(/\s+/)
      .map((s) => Math.max(...s.split(/x/i).map(Number)))
      .filter((n) => n > 0),
  )
export function candidates(html: string, page: URL): Candidate[] {
  const found: Candidate[] = []
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = attribute(tag, "rel").toLowerCase().split(/\s+/),
      url = secure(attribute(tag, "href").replaceAll("&amp;", "&"), page)
    const touch = rel.some((r) => r.startsWith("apple-touch-icon"))
    if (!url) continue
    if (rel.includes("manifest")) found.push({ href: url, size: 0, kind: "manifest" })
    else if (!touch && !rel.includes("icon")) continue
    else if (/svg/i.test(attribute(tag, "type")) || /\.svg$/i.test(url.pathname))
      found.push({ href: url, size: 0, kind: "svg" })
    else {
      const size = largest(attribute(tag, "sizes"))
      found.push({ href: url, size: size || (touch ? 180 : 0), kind: "raster" })
    }
  }
  return found
}
// Web app manifests often list 192 and 512 pixel icons that the page itself does not link.
export function manifestIcons(json: string, base: URL): Candidate[] {
  try {
    const icons = (JSON.parse(json) as { icons?: unknown }).icons
    if (!Array.isArray(icons)) return []
    return icons.flatMap((icon: { src?: unknown; sizes?: unknown; type?: unknown }) => {
      const url = typeof icon?.src === "string" ? secure(icon.src, base) : null
      const svg = /svg/i.test(String(icon?.type ?? "")) || (url && /\.svg$/i.test(url.pathname))
      return url && !svg
        ? [{ href: url, size: largest(String(icon.sizes ?? "")), kind: "raster" as const }]
        : []
    })
  } catch {
    return []
  }
}

// SVGs are drawn to PNG on the server, so a browser never runs them. References outside the
// file are refused, except embedded raster images, so drawing cannot reach other resources.
export const isSvg = (bytes: Buffer) =>
  /^(\uFEFF)?(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(
    bytes.subarray(0, 4096).toString("utf8").trimStart(),
  )
export const svgSafe = (text: string) =>
  !/<!(doctype|entity)|@import/i.test(text) &&
  [...text.matchAll(/(?:href\s*=\s*["']|url\(\s*["']?)\s*([^"')\s]*)/gi)].every(
    ([, ref]) => ref.startsWith("#") || /^data:image\/(png|jpeg|gif|webp);base64,/i.test(ref),
  )
export async function drawSvg(bytes: Buffer, target: number) {
  if (!svgSafe(bytes.toString("utf8"))) throw Error("Unsafe SVG")
  const options = { limitInputPixels: 2048 * 2048, failOn: "warning" } as const
  const meta = await sharp(bytes, options).metadata()
  if (meta.format !== "svg") throw Error("Not an SVG")
  // Draw at a density that gives the target size, so small view boxes stay sharp.
  const density = Math.min(2400, Math.max(1, (72 * target) / Math.max(meta.width, meta.height)))
  return sharp(bytes, { ...options, density })
    .resize(target, target, { fit: "inside" })
    .png()
    .toBuffer()
}

// ICO files hold PNG frames or bottom-up 32-bit BGRA bitmaps; take the largest frame.
function ico(bytes: Buffer) {
  const count = bytes.readUInt16LE(4)
  let best: { width: number; offset: number; length: number } | undefined
  for (let i = 0; i < count && 6 + 16 * i + 16 <= bytes.length; i++) {
    const at = 6 + 16 * i,
      width = bytes[at] || 256
    if (!best || width > best.width)
      best = { width, length: bytes.readUInt32LE(at + 8), offset: bytes.readUInt32LE(at + 12) }
  }
  if (!best || best.offset + best.length > bytes.length) throw Error("Bad icon")
  const data = bytes.subarray(best.offset, best.offset + best.length)
  if (data.readUInt32BE(0) === 0x89504e47) return sharp(data, { limitInputPixels: 1024 * 1024 })
  const header = data.readUInt32LE(0),
    width = data.readInt32LE(4),
    height = data.readInt32LE(8) / 2
  if (data.readUInt16LE(14) !== 32 || width < 1 || width > 256 || height !== width)
    throw Error("Unsupported icon")
  const rgba = Buffer.alloc(width * height * 4)
  let opaque = true
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const from = header + ((height - 1 - y) * width + x) * 4,
        to = (y * width + x) * 4
      rgba[to] = data[from + 2]
      rgba[to + 1] = data[from + 1]
      rgba[to + 2] = data[from]
      rgba[to + 3] = data[from + 3]
      if (data[from + 3]) opaque = false
    }
  if (opaque) for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255
  return sharp(rgba, { raw: { width, height, channels: 4 } })
}

const raster = (b: Buffer) =>
  b.length > 12 &&
  (b.readUInt32BE(0) === 0x89504e47 ||
    b.readUIntBE(0, 3) === 0xffd8ff ||
    b.toString("latin1", 0, 4) === "GIF8" ||
    (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP"))

export async function decode(bytes: Buffer) {
  let image
  if (isSvg(bytes)) return drawSvg(bytes, size)
  if (bytes.length > 6 && bytes.readUInt32BE(0) === 0x00000100) image = ico(bytes)
  else if (raster(bytes)) image = sharp(bytes, { limitInputPixels: 2048 * 2048, pages: 1 })
  else throw Error("Unsupported format")
  const meta = await image.metadata()
  if (Math.min(meta.width, meta.height) < minimum) throw Error("Too small")
  return image.resize(size, size, { fit: "inside", withoutEnlargement: true }).png().toBuffer()
}

async function discover(host: string): Promise<Buffer | null> {
  // An overall deadline keeps an image request from hanging when the server is offline.
  const until = Date.now() + 15000
  for (const name of host.startsWith("www.") ? [host] : [host, "www." + host]) {
    let page = new URL("https://" + name + "/"),
      found: Candidate[] = [],
      reached = false
    if (Date.now() > until) break
    try {
      const reply = await get(page, "text/html", 262144)
      reached = true
      page = reply.url
      if (reply.status === 200 && /html/i.test(reply.type))
        found = candidates(reply.body.toString("utf8"), page)
    } catch {
      // Unreachable under this name; try the www. form next.
    }
    if (!reached) continue
    const of = (kind: Candidate["kind"]) => found.filter((c) => c.kind === kind)
    const manifests = of("manifest").map((c) => c.href)
    if (!manifests.length)
      manifests.push(new URL("/manifest.json", page), new URL("/site.webmanifest", page))
    let listed: Candidate[] = []
    for (const href of manifests) {
      if (listed.length || Date.now() > until) break
      try {
        const reply = await get(href, "application/manifest+json,application/json", 65536)
        if (reply.status === 200) listed = manifestIcons(reply.body.toString("utf8"), reply.url)
      } catch {
        // Manifests are optional.
      }
    }
    const rasters = [...of("raster"), ...listed].sort((a, b) => b.size - a.size)
    const ordered = [
      ...rasters.filter((c) => c.size >= minimum).map((c) => c.href.href),
      new URL("/apple-touch-icon.png", page).href,
      ...of("svg").map((c) => c.href.href),
      ...rasters.filter((c) => c.size < minimum).map((c) => c.href.href),
      new URL("/favicon.ico", page).href,
    ]
    for (const href of [...new Set(ordered)].slice(0, 6)) {
      if (Date.now() > until) return null
      try {
        const reply = await get(new URL(href), "image/*,image/svg+xml", 1048576)
        if (reply.status === 200) return await decode(reply.body)
      } catch {
        // Try the next candidate.
      }
    }
    break
  }
  return null
}

// Bounded concurrency so opening a list of retailers does not start a burst of fetches.
const pending = new Map<string, Promise<Buffer | null>>()
let running = 0
const waiting: (() => void)[] = []
async function limited<T>(task: () => Promise<T>) {
  if (running >= 6) await new Promise<void>((go) => waiting.push(go))
  running++
  try {
    return await task()
  } finally {
    running--
    waiting.shift()?.()
  }
}

// days is how long a fetched icon is kept before it is refreshed; 0 serves only stored icons.
export async function icon(s: Store, host: string, days: number, fetcher = discover) {
  const cached = s.one<{ png: Buffer | null; checkedAt: string }>(
    sql`select png,checkedAt from icons where host=${host}`,
  )
  if (!days) return cached?.png ?? null
  const age = cached ? Date.now() - Date.parse(cached.checkedAt) : Infinity
  if (cached && age < (cached.png ? days : 1) * day) return cached.png
  let job = pending.get(host)
  if (!job) {
    job = limited(() => fetcher(host).catch(() => null)).finally(() => pending.delete(host))
    pending.set(host, job)
  }
  const png = (await job) ?? cached?.png ?? null
  s.run(
    sql`insert into icons values (${host},${png},${new Date().toISOString()}) on conflict(host) do update set png=excluded.png,checkedAt=excluded.checkedAt`,
  )
  return png
}

export const hostOf = (url: string | null) => {
  try {
    return url ? new URL(url).hostname : ""
  } catch {
    return ""
  }
}

// Fetches in the background so logos are ready before anyone opens the app.
export async function warm(s: Store, days: number, hosts?: string[]) {
  if (!days) return 0
  const all =
    hosts ??
    s
      .all<{ siteUrl: string }>(sql`select siteUrl from retailers where siteUrl is not null`)
      .map((r) => hostOf(r.siteUrl))
  const results = await Promise.allSettled(
    [...new Set(all.filter(Boolean))].map((host) => icon(s, host, days)),
  )
  return results.filter((r) => r.status === "fulfilled" && r.value).length
}
