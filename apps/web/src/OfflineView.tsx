import { WifiOff, ShieldCheck } from "lucide-react"
import { useEffect, useState } from "react"
import { registerSW } from "virtual:pwa-register"
import { cache, clearCache, expand, ttl, type Snapshot } from "./offline"
import { Collection } from "./Collection"
import type { Household, Session, Prefs } from "../../../packages/shared/schema"
import { Brand, Form, Modal, message } from "./ui"
export function Updates() {
  const [available, show] = useState(false)
  const [install, set] = useState<() => Promise<void>>()
  useEffect(() => {
    const update = registerSW({
      onNeedRefresh: () => show(true),
      onRegisteredSW(_url, r) {
        if (r)
          setInterval(() => {
            if (navigator.onLine) void r.update().catch(() => {})
          }, 3600000)
      },
    })
    set(() => () => update(true))
  }, [])
  return available ? (
    <div role="status" className="update">
      An update is ready. Save any changes first.{" "}
      <button className="link" onClick={install}>
        Update now
      </button>
      <button onClick={() => show(false)}>Later</button>
    </div>
  ) : null
}
export function Device({
  session,
  h,
  snapshot,
  change,
}: {
  session: Session
  h: Household
  snapshot?: Snapshot
  change: (s?: Snapshot) => void
}) {
  const [confirm, ask] = useState(false),
    [error, fail] = useState(""),
    [busy, set] = useState(false)
  const disable = async () => {
    set(true)
    try {
      await clearCache()
      change(undefined)
      fail("")
    } catch (e) {
      fail(message(e))
    } finally {
      set(false)
    }
  }
  return (
    <section className="panel stack">
      <h2>Device preferences</h2>
      <div className="row">
        <WifiOff />
        <div className="grow">
          <strong>Offline access</strong>
          <small className="block" role="status">
            {isSecureContext
              ? (snapshot ? "Enabled" : "Off") + " · Read-only collection"
              : "Unavailable · Requires HTTPS"}
          </small>
        </div>
        <button
          role="switch"
          aria-checked={!!snapshot}
          aria-label="Offline access"
          className="toggle"
          disabled={busy || !isSecureContext}
          onClick={() => (snapshot ? disable() : ask(true))}
        >
          <span />
        </button>
      </div>
      {error && (
        <small role="alert" className="error">
          {error}
        </small>
      )}
      {snapshot && (
        <div className="row between flex-wrap">
          <small>Last synced {new Date(snapshot.at).toLocaleString()}</small>
          <button className="link" disabled={busy} onClick={disable}>
            Clear offline data
          </button>
        </div>
      )}
      {confirm && (
        <Modal title="Enable offline access?" close={() => ask(false)}>
          <Form
            submit="Enable offline access"
            cancel={() => ask(false)}
            onSave={async () => {
              change(await cache(session, h, "enable"))
              ask(false)
            }}
          >
            <p>
              This browser will save balances, retailers, categories, owners, card types and last
              four digits for up to 24 hours after each sync.
            </p>
            <div className="privacy">
              <strong className="row">
                <ShieldCheck />
                Trusted devices only
              </strong>
              Anyone using this browser offline can read the copy. It has no separate password or
              encryption. Revocation requires a connection. Your device may remove it earlier.
            </div>
          </Form>
        </Modal>
      )}
    </section>
  )
}
export function OfflineView({ snapshot, boot }: { snapshot: Snapshot; boot: () => void }) {
  const [prefs, set] = useState<Prefs>({
    theme: "system",
    accent: "indigo",
    sort: "name",
    view: "grid",
    hidden: [],
  })
  useEffect(() => {
    const timer = setTimeout(boot, Math.max(0, snapshot.at + ttl - Date.now()))
    return () => clearTimeout(timer)
  }, [snapshot, boot])
  return (
    <main className="layout stack shell offline">
      <Brand />
      <div className="panel stack" role="status">
        <h2>Offline · Read only</h2>
        <p>
          Balances may be stale. Last synced {new Date(snapshot.at).toLocaleString()}. Connect to
          make changes.
        </p>
        <div className="row flex-wrap">
          <button className="primary" onClick={boot}>
            Reconnect
          </button>
          <button
            className="secondary"
            onClick={async () => {
              await clearCache()
              boot()
            }}
          >
            Clear offline data
          </button>
        </div>
      </div>
      <Collection
        h={expand(snapshot)}
        prefs={prefs}
        currency={snapshot.currency}
        offline
        focus=""
        detail={() => {}}
        save={(p) => set({ ...prefs, ...p })}
      />
    </main>
  )
}
