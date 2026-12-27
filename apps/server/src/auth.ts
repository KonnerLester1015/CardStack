import { Router, type Request, type Response } from "express"
import { randomBytes, randomUUID } from "node:crypto"
import { z } from "zod"
import {
  credentials,
  preferences,
  normalize,
  label,
  setup,
  password,
  id,
  role,
  currency,
  type User,
} from "../../../packages/shared/schema.js"
import { sql, type Store } from "./db.js"
import {
  account,
  authenticate,
  createAccount,
  digest,
  equal,
  manage,
  reset,
  userColumns,
} from "./accounts.js"
import { actor, admin, check, settings } from "./http.js"

const lifetime = 7 * 86400000
export function auth(s: Store, secret: string, secure: boolean) {
  const r = Router(),
    cookie = secure ? "__Host-cardstack" : "cardstack"
  const options = { secure, httpOnly: true, sameSite: "strict" as const, path: "/" }
  const token = (req: Request) =>
    digest(
      req.headers.cookie
        ?.split(/;\s*/)
        .find((c) => c.startsWith(cookie + "="))
        ?.slice(cookie.length + 1) ?? "",
    )
  const prefs = (uid: string) => {
    const row = s.one<{ hidden: string }>(
      sql`select theme,accent,view,sort,hidden from preferences where userId=${uid}`,
    )
    return row && { ...row, hidden: JSON.parse(row.hidden) as string[] }
  }
  const info = (user: User) => ({ user, prefs: prefs(user.id), ...settings(s) })
  function login(req: Request, res: Response, uid: string) {
    const key = randomBytes(32).toString("hex"),
      now = Date.now()
    s.run(sql`delete from sessions where digest=${token(req)} or expires<=${now}`)
    s.insert("sessions", {
      digest: digest(key),
      userId: uid,
      expires: now + lifetime,
      createdAt: now,
      lastSeen: now,
    })
    res.cookie(cookie, key, { ...options, maxAge: lifetime })
    res.json(info(account(s, uid)!))
  }
  const attempts = new Map<string, { count: number; until: number }>()
  function limit(req: Request, name: string) {
    const now = Date.now()
    for (const [key, item] of attempts) if (item.until < now) attempts.delete(key)
    for (const key of ["client:" + req.ip, "user:" + name]) {
      const item = attempts.get(key) ?? { count: 0, until: now + 600000 }
      check(item.count < 10, "Too many attempts. Try again in ten minutes.", 429, "limited")
      item.count++
      attempts.set(key, item)
    }
  }
  r.get("/setup/status", (_req, res) => res.json({ initialized: !!settings(s) }))
  r.post("/setup", (req, res) => {
    check(!settings(s), "Setup is already complete.", 409)
    const data = setup.parse(req.body)
    limit(req, "setup")
    check(
      secret.length >= 24 && equal(data.secret, secret),
      "Check the one-time setup secret with the person who runs CardStack.",
      403,
      "setup",
    )
    const uid = s.atomic(() => {
      check(!settings(s), "Setup is already complete.", 409)
      s.insert("settings", { id: 1, currency: data.currency, generation: randomUUID() })
      return createAccount(s, data.username, data.password, "admin", false)
    })
    secret = ""
    login(req, res, uid)
  })
  r.post("/auth/login", (req, res) => {
    const result = credentials.safeParse(req.body)
    check(result.success, "Incorrect username or password.", 401, "credentials")
    const data = result.data
    limit(req, normalize(data.username))
    const uid = authenticate(s, data.username, data.password)
    attempts.delete("user:" + normalize(data.username))
    login(req, res, uid)
  })
  r.use((req, res, next) => {
    const key = token(req)
    const user = s.one<User>(
      sql`select ${userColumns} from sessions join users on users.id=userId where digest=${key} and expires>${Date.now()} and disabledAt is null`,
    )
    check(user, "Please sign in again.", 401, "session")
    if (user.mustChange)
      check(
        ["/auth/me", "/auth/password", "/auth/logout"].includes(req.path),
        "Change your temporary password.",
        403,
        "temporary",
      )
    res.locals.user = user
    res.locals.session = key
    s.run(
      sql`update sessions set lastSeen=${Date.now()} where digest=${key} and lastSeen<${Date.now() - 60000}`,
    )
    next()
  })
  r.get("/auth/me", (_req, res) => res.json(info(actor(res))))
  r.post("/auth/logout", (req, res) => {
    z.strictObject({}).parse(req.body)
    s.run(sql`delete from sessions where digest=${token(req)}`)
    res.clearCookie(cookie, options).json({ ok: true })
  })
  r.post("/auth/password", (req, res) => {
    const { current, password: value } = z
      .strictObject({ current: password, password })
      .parse(req.body)
    check(current !== value, "Choose a different password.")
    const uid = authenticate(s, actor(res).name, current)
    s.atomic(() => reset(s, uid, value, false))
    login(req, res, uid)
  })
  r.patch("/auth/me", (req, res) => {
    const { displayName } = z.strictObject({ displayName: label.nullable() }).parse(req.body)
    const uid = actor(res).id
    s.update("users", { displayName, updatedAt: new Date().toISOString() }, sql`id=${uid}`)
    res.json(info(account(s, uid)!))
  })
  r.get("/preferences", (_req, res) => res.json(prefs(actor(res).id)))
  r.patch("/preferences", (req, res) => {
    const { hidden, ...fields } = preferences.partial().parse(req.body)
    s.update(
      "preferences",
      { ...fields, ...(hidden ? { hidden: JSON.stringify(hidden) } : {}) },
      sql`userId=${actor(res).id}`,
    )
    res.json(prefs(actor(res).id))
  })
  r.get("/users", admin, (_req, res) =>
    res.json(s.all(sql`select ${userColumns} from users order by name`)),
  )
  r.post("/users", admin, (req, res) => {
    const data = credentials.extend({ role }).parse(req.body)
    const uid = s.atomic(() => createAccount(s, data.username, data.password, data.role))
    res.status(201).json(account(s, uid))
  })
  r.patch("/users/:id", admin, (req, res) => {
    const fields = z
      .strictObject({ role: role.optional(), disabled: z.boolean().optional() })
      .parse(req.body)
    res.json(s.atomic(() => manage(s, id.parse(req.params.id), fields)))
  })
  r.post("/users/:id/reset-password", admin, (req, res) => {
    const uid = id.parse(req.params.id)
    check(uid !== actor(res).id, "Use change password for your own account.")
    const data = z.strictObject({ password }).parse(req.body)
    s.atomic(() => reset(s, uid, data.password))
    res.json({ ok: true })
  })
  r.get("/settings", admin, (_req, res) => res.json(settings(s)))
  r.patch("/settings", admin, (req, res) => {
    const data = z.strictObject({ currency }).parse(req.body)
    check(
      !s.one(sql`select id from events where before is not null limit 1`),
      "Currency is locked once a monetary record exists.",
      409,
    )
    s.update("settings", data, sql`id=1`)
    res.json(settings(s))
  })
  return r
}
