import { accents } from "../../../packages/shared/schema"
import { useEffect, useState, useLayoutEffect } from "react"
import type { Session } from "../../../packages/shared/schema"
import { OfflineView } from "./OfflineView"
import { cache, clearCache, type Snapshot } from "./offline"
import { Home } from "./Home"
import { Access, Password } from "./Accounts"
import { api, message, Brand, Failure } from "./ui"
export function App() {
  const [session, set] = useState<Session>(),
    [mode, show] = useState("loading"),
    [error, fail] = useState("")
  const [offline, view] = useState<Snapshot>()
  async function lock(target = "login") {
    show("loading")
    set(undefined)
    view(undefined)
    try {
      await clearCache()
      show(target)
    } catch {
      fail("Unable to clear private storage. Clear site data before signing in.")
      show("error")
    }
  }
  async function boot() {
    show("loading")
    set(undefined)
    view(undefined)
    try {
      if (!navigator.onLine) throw new TypeError()
      const { initialized } = await api<{ initialized: boolean }>("/setup/status")
      if (!initialized) {
        await lock("setup")
        return
      }
      const current = await api<Session>("/auth/me")
      await cache(current)
      set(current)
      show("ready")
    } catch (e) {
      if (e instanceof Failure && [401, 403].includes(e.status)) await lock()
      else {
        if (e instanceof TypeError || !navigator.onLine) {
          const stored = await cache().catch(() => undefined)
          if (stored) {
            view(stored)
            show("offline")
            return
          }
        }
        fail(message(e))
        show("error")
      }
    }
  }
  useEffect(() => {
    const invalid = () => void lock()
    window.addEventListener("invalid", invalid)
    window.addEventListener("offline", boot)
    window.addEventListener("online", boot)
    const channel = new BroadcastChannel("cardstack-auth")
    channel.onmessage = () => void boot()
    void boot()
    return () => {
      channel.close()
      window.removeEventListener("invalid", invalid)
      window.removeEventListener("offline", boot)
      window.removeEventListener("online", boot)
    }
  }, [])
  useLayoutEffect(() => {
    const accent = session?.prefs.accent ?? "indigo"
    document.documentElement.style.setProperty("--primary", accents[accent])
    document.documentElement.dataset.accent = accent
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", accents[accent])
    const media = matchMedia("(prefers-color-scheme: dark)")
    const apply = () => {
      const theme = session?.prefs.theme ?? "system"
      document.documentElement.dataset.theme =
        theme === "system" ? (media.matches ? "dark" : "light") : theme
    }
    apply()
    media.addEventListener("change", apply)
    return () => media.removeEventListener("change", apply)
  }, [session])
  const done = (s: Session) => {
    set(s)
    show("ready")
  }
  if (mode === "loading")
    return (
      <div className="center" role="status">
        Opening CardStack…
      </div>
    )
  if (mode === "error")
    return (
      <div className="center">
        <div className="panel stack auth">
          <Brand />
          <div role="alert" className="error">
            {error}
          </div>
          <button className="primary" onClick={boot}>
            Retry
          </button>
        </div>
      </div>
    )
  if (mode === "offline" && offline) return <OfflineView snapshot={offline} boot={boot} />
  if (!session) return <Access setup={mode === "setup"} done={done} />
  const logout = async () => {
    await api("/auth/logout", "POST", {})
    await lock()
    const channel = new BroadcastChannel("cardstack-auth")
    channel.postMessage("logout")
    channel.close()
  }
  if (session.user.mustChange)
    return (
      <div className="center">
        <div className="panel stack auth">
          <h1>Change temporary password</h1>
          <Password done={done} />
          <button className="secondary" onClick={logout}>
            Sign out
          </button>
        </div>
      </div>
    )
  return <Home key={session.user.id} session={session} done={done} logout={logout} />
}
