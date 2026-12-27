import { readFileSync } from "node:fs"
import { Store } from "./db.js"
import { application } from "./app.js"
import { settings } from "./http.js"
import { warm } from "./icons.js"
const env = process.env
const store = new Store(env.DATA_DIR || "data")
const port = Number(env.PORT || 8080)
const origin = env.CARDSTACK_ORIGIN || "https://localhost"
if (origin.startsWith("http:") && env.CARDSTACK_DEV_HTTP !== "true")
  throw Error("HTTP requires explicit local development mode.")
// Days to keep a logo fetched from a retailer website before refreshing it. 0 turns fetching off.
const iconDays = Number(env.CARDSTACK_ICON_DAYS ?? 30)
if (!Number.isInteger(iconDays) || iconDays < 0 || iconDays > 3650)
  throw Error("CARDSTACK_ICON_DAYS must be a whole number of days from 0 to 3650.")
const secret = settings(store)
  ? ""
  : env.CARDSTACK_SETUP_SECRET_FILE
    ? readFileSync(env.CARDSTACK_SETUP_SECRET_FILE, "utf8").trim()
    : env.CARDSTACK_SETUP_SECRET || ""
const server = application(store, origin, secret, env.CARDSTACK_TRUST_PROXY, iconDays).listen(
  port,
  env.HOST || "127.0.0.1",
  () => {
    console.log(JSON.stringify({ event: "ready", port }))
    warm(store, iconDays).then(
      (icons) => console.log(JSON.stringify({ event: "icons_ready", icons })),
      () => {},
    )
  },
)
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => server.close(() => store.raw.close()))
