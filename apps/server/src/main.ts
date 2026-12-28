import { randomBytes } from "node:crypto"
import { readFileSync } from "node:fs"
import { Store } from "./db.js"
import { application } from "./app.js"
import { settings } from "./http.js"
import { warm } from "./icons.js"
const env = process.env
const store = new Store(env.DATA_DIR || "data")
const port = Number(env.PORT || 8080)
const origin = env.CARDSTACK_ORIGIN || "http://localhost:8080"
// Days to keep a logo fetched from a retailer website before refreshing it. 0 turns fetching off.
const iconDays = Number(env.CARDSTACK_ICON_DAYS ?? 30)
if (!Number.isInteger(iconDays) || iconDays < 0 || iconDays > 3650)
  throw Error("CARDSTACK_ICON_DAYS must be a whole number of days from 0 to 3650.")
const allowInsecure = env.CARDSTACK_ALLOW_INSECURE_HTTP || "false"
if (!["true", "false"].includes(allowInsecure))
  throw Error("CARDSTACK_ALLOW_INSECURE_HTTP must be true or false.")
const insecure = allowInsecure === "true"
const fresh = !settings(store)
const chosen = !fresh
  ? ""
  : env.CARDSTACK_SETUP_SECRET_FILE
    ? readFileSync(env.CARDSTACK_SETUP_SECRET_FILE, "utf8").trim()
    : env.CARDSTACK_SETUP_SECRET || ""
if (chosen && chosen.length < 24)
  throw Error(
    "CARDSTACK_SETUP_SECRET must be at least 24 characters. Leave it unset to generate one.",
  )
// Without a chosen secret, only someone who can read this log can claim a new household.
const secret = chosen || (fresh ? randomBytes(16).toString("hex") : "")
const server = application(
  store,
  origin,
  secret,
  env.CARDSTACK_TRUST_PROXY,
  iconDays,
  insecure,
).listen(port, env.HOST || "127.0.0.1", () => {
  console.log(JSON.stringify({ event: "ready", port }))
  if (insecure && origin.startsWith("http://"))
    console.warn(
      "Insecure HTTP is allowed. Passwords and household data are sent unencrypted, so only use " +
        origin +
        " on a private network you trust.",
    )
  if (fresh)
    console.log(
      "First-time setup: open " +
        origin +
        " and enter " +
        (chosen ? "your setup secret." : "this setup secret: " + secret),
    )
  warm(store, iconDays).then(
    (icons) => console.log(JSON.stringify({ event: "icons_ready", icons })),
    () => {},
  )
})
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => server.close(() => store.raw.close()))
