import express from "express"
import helmet from "helmet"
import { resolve } from "node:path"
import { backups } from "./backups.js"
import { ledger } from "./ledger.js"
import { cards } from "./cards.js"
import { directory } from "./directory.js"
import { auth } from "./auth.js"
import { check, errors, Problem } from "./http.js"
import { sql, type Store } from "./db.js"
export function application(
  s: Store,
  origin: string,
  secret: string,
  proxy?: string,
  iconDays = 0,
  insecure = false,
) {
  const app = express()
  const secure = origin.startsWith("https://")
  if (
    !URL.canParse(origin) ||
    new URL(origin).origin !== origin ||
    (!secure && !(insecure ? /^http:/ : /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/).test(origin))
  )
    throw Error(
      "CARDSTACK_ORIGIN must be an https:// address, or http://localhost for this computer only, with no path or trailing slash. To use http:// on a private network, set CARDSTACK_ALLOW_INSECURE_HTTP=true.",
    )
  if (proxy) app.set("trust proxy", proxy)
  app.disable("x-powered-by")
  app.use(
    helmet({
      strictTransportSecurity: secure,
      contentSecurityPolicy: {
        directives: {
          "default-src": ["'self'"],
          "img-src": ["'self'", "data:"],
          "style-src": ["'self'", "'unsafe-inline'"],
          "connect-src": ["'self'"],
          "frame-ancestors": ["'none'"],
          "upgrade-insecure-requests": secure ? [] : null,
        },
      },
    }),
  )
  app.get("/healthz", (_req, res) => {
    s.one(sql`select count(*) from settings`)
    res.json({ ready: true })
  })
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store")
    if (
      Object.keys(req.query).length &&
      !/^\/v1\/(cards|activity|cards\/[a-f0-9-]+\/transactions)$/.test(req.path)
    )
      throw new Problem(422, "Unexpected query parameter.")
    if (!["GET", "HEAD"].includes(req.method)) {
      check(
        req.get("origin") === origin,
        "Open CardStack at " + origin + ", or set CARDSTACK_ORIGIN to the address you are using.",
        403,
        "origin",
      )
      check(req.is("application/json"), "Expected JSON.", 415)
    }
    next()
  })
  app.use(
    "/api/v1",
    express.json({
      limit: "32kb",
      type: (req) => !/^\/(backups\/(restore|validate)|retailers\/assets)$/.test(req.url ?? ""),
    }),
    auth(s, secret, secure),
    directory(s, iconDays),
    cards(s),
    ledger(s),
    backups(s),
  )
  app.use("/api", () => {
    throw new Problem(404, "Endpoint not found.", "missing")
  })
  app.use(
    express.static(resolve("dist/web"), {
      setHeaders(res, file) {
        if (!file.includes("assets")) res.setHeader("Cache-Control", "no-cache")
      },
    }),
  )
  app.use(errors)
  return app
}
