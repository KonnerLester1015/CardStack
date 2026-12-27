import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto"
import { type User, normalize, username, password } from "../../../packages/shared/schema.js"
import { sql, type Store } from "./db.js"
import { check } from "./http.js"
export const digest = (value: string) => createHash("sha256").update(value).digest("hex")
export const equal = (a: string, b: string) =>
  timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)))
const derive = (value: string, salt: string) =>
  scryptSync(value, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 }).toString("hex")
function hash(value: string) {
  const salt = randomBytes(24).toString("hex")
  return salt + ":" + derive(password.parse(value), salt)
}
export const userColumns = sql`users.id,name,displayName,role,disabledAt,mustChange`
export function account(s: Store, uid: string) {
  return s.one<User>(sql`select ${userColumns} from users where id=${uid}`)
}
export function authenticate(s: Store, name: string, value: string) {
  const row = s.one<{ id: string; hash: string; disabledAt: string | null }>(
    sql`select id,hash,disabledAt from users where name=${normalize(name)} collate nocase`,
  )
  const [salt, stored] = row?.hash.split(":") ?? ["missing", ""]
  const valid = equal(derive(value, salt), stored)
  check(row && valid && !row.disabledAt, "Incorrect username or password.", 401, "credentials")
  return row.id
}
export function createAccount(
  s: Store,
  name: string,
  value: string,
  role: User["role"],
  temporary = true,
) {
  const id = randomUUID(),
    now = new Date().toISOString()
  s.insert("users", {
    id,
    name: username.parse(name),
    hash: hash(value),
    role,
    mustChange: Number(temporary),
    createdAt: now,
    updatedAt: now,
  })
  s.insert("preferences", { userId: id })
  return id
}
export function reset(s: Store, uid: string, value: string, temporary = true) {
  check(account(s, uid), "Account not found.", 404)
  s.update(
    "users",
    { hash: hash(value), mustChange: Number(temporary), updatedAt: new Date().toISOString() },
    sql`id=${uid}`,
  )
  s.run(sql`delete from sessions where userId=${uid}`)
}
export function manage(s: Store, uid: string, fields: { role?: User["role"]; disabled?: boolean }) {
  const user = account(s, uid)
  check(user, "Account not found.", 404)
  const now = new Date().toISOString()
  const disabledAt = fields.disabled === undefined ? user.disabledAt : fields.disabled ? now : null
  s.update("users", { disabledAt, role: fields.role ?? user.role, updatedAt: now }, sql`id=${uid}`)
  check(
    s.one(sql`select id from users where disabledAt is null and role='admin'`),
    "Keep at least one active administrator.",
    409,
  )
  if (disabledAt || (fields.role && fields.role !== user.role))
    s.run(sql`delete from sessions where userId=${uid}`)
  return account(s, uid)
}
