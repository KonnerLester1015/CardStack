import { useState } from "react"
import {
  Check,
  KeyRound,
  LogOut,
  Store,
  Users,
  Coins,
  Sun,
  Moon,
  Monitor,
  ChevronRight,
  LockKeyhole,
  Pencil,
} from "lucide-react"
import {
  accents,
  cardProperties,
  type CardProperty,
  type Session,
  type Prefs,
  type Household,
} from "../../../packages/shared/schema"
import { Modal, Form, Field, api, data } from "./ui"
import { Device } from "./OfflineView"
import type { Snapshot } from "./offline"
import { Backups } from "./Backups"
export const roleName = (s: Session) =>
  s.user.role === "admin" ? "Administrator" : "Standard user"
export function Avatar({ session: { user } }: { session: Session }) {
  const parts = (user.displayName || user.name).split(/[\s_.-]+/).filter(Boolean)
  return (
    <span className="avatar" aria-hidden>
      {(parts.length > 1
        ? parts[0][0] + parts.at(-1)![0]
        : (parts[0] ?? user.name).slice(0, 2)
      ).toUpperCase()}
    </span>
  )
}
function Restricted() {
  return (
    <small className="restricted row">
      <LockKeyhole /> Admin only
    </small>
  )
}
type Props = {
  session: Session
  h: Household
  save: (p: Partial<Prefs>) => void
  show: (m: string) => void
  refresh: () => Promise<void>
  logout: () => void
  snapshot?: Snapshot
  change: (s?: Snapshot) => void
}
export function SettingsPanel({
  session,
  h,
  save,
  show,
  refresh,
  logout,
  snapshot,
  change,
}: Props) {
  const { user, prefs, currency } = session,
    admin = user.role === "admin"
  const [profile, edit] = useState(false)
  return (
    <div className="settings">
      <section className="panel stack">
        <h2>Account</h2>
        <div className="row">
          <Avatar session={session} />
          <div className="grow min-w-0 wrap-anywhere">
            <strong>{user.displayName || user.name}</strong>
            <small className="block">
              @{user.name} · {roleName(session)}
            </small>
          </div>
          <button className="icon" aria-label="Edit display name" onClick={() => edit(true)}>
            <Pencil />
          </button>
        </div>
        <button className="setting" onClick={() => show("password")}>
          <KeyRound />
          Change password
          <ChevronRight />
        </button>
      </section>
      {profile && (
        <Modal title="Change display name" close={() => edit(false)}>
          <Form
            submit="Save changes"
            onSave={async (f) => {
              await api("/auth/me", "PATCH", { displayName: data(f, "displayName").trim() || null })
              await refresh()
              edit(false)
            }}
          >
            <Field
              label="Display name"
              name="displayName"
              defaultValue={user.displayName ?? ""}
              placeholder={user.name}
              maxLength={64}
            />
            <small>Leave blank to use your username.</small>
          </Form>
        </Modal>
      )}
      <section className="panel stack">
        <h2>Appearance</h2>
        <div className="switch appearance" role="group" aria-label="Appearance">
          {(["light", "dark", "system"] as const).map((theme) => {
            const Icon = { light: Sun, dark: Moon, system: Monitor }[theme]
            return (
              <button
                key={theme}
                aria-pressed={prefs.theme === theme}
                onClick={() => save({ theme })}
              >
                <Icon />
                {theme}
              </button>
            )
          })}
        </div>
        <div>
          <div className="row between">
            <strong>Accent color</strong>
            <span className="preview">{prefs.accent}</span>
          </div>
          <div className="swatches" role="group" aria-label="Accent color">
            {(Object.keys(accents) as Prefs["accent"][]).map((accent) => (
              <button
                key={accent}
                aria-label={accent}
                aria-pressed={prefs.accent === accent}
                title={accent}
                onClick={() => save({ accent })}
              >
                <span style={{ background: accents[accent] }}>
                  {prefs.accent === accent && <Check />}
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>
      <section className="panel stack">
        <div>
          <h2>Card details</h2>
          <small>Choose what shows on cards and in card details. This applies only to you.</small>
        </div>
        <div className="properties" role="group" aria-label="Card details">
          {(Object.keys(cardProperties) as CardProperty[]).map((key) => (
            <label key={key} className="row">
              <input
                type="checkbox"
                checked={!prefs.hidden.includes(key)}
                onChange={(e) =>
                  save({
                    hidden: e.target.checked
                      ? prefs.hidden.filter((k) => k !== key)
                      : [...prefs.hidden, key],
                  })
                }
              />
              {cardProperties[key]}
            </label>
          ))}
        </div>
      </section>
      <Device session={session} h={h} snapshot={snapshot} change={change} />
      {admin && (
        <section className="panel stack">
          <div className="row between">
            <h2>Household</h2>
            <Restricted />
          </div>
          <button className="setting" onClick={() => show("users")}>
            <Users />
            Household accounts
            <ChevronRight />
          </button>
        </section>
      )}
      <section className="panel stack">
        <h2>Collection management</h2>
        <button className="setting" onClick={() => show("directory")}>
          <Store />
          {admin ? "Retailers & categories" : "Retailers"}
          <ChevronRight />
        </button>
        {admin && (
          <button className="setting" onClick={() => show("currency")}>
            <Coins />
            Currency · {currency}
            <Restricted />
            <ChevronRight />
          </button>
        )}
      </section>
      {admin && <Backups />}
      <section className="panel">
        <h2>Session</h2>
        <button className="setting error" onClick={logout}>
          <LogOut />
          Sign out
        </button>
      </section>
    </div>
  )
}
