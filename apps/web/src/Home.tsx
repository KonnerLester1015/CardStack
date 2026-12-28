import { SettingsPanel, Avatar, roleName } from "./Settings"
import { canDelete } from "../../../packages/shared/schema"
import { ChevronsUpDown } from "lucide-react"
import { useEffect, useState, useRef } from "react"
import "./events.css"

import { cache, type Snapshot } from "./offline"

import { Feed } from "./Activity"
import { Detail } from "./Detail"
import { Activity, LayoutDashboard, WalletCards, Settings, Plus, LogOut } from "lucide-react"
import type { Card, Household, Prefs, Session } from "../../../packages/shared/schema"
import { Failure, api, Brand, Currency, Form, Modal, message } from "./ui"
import { Accounts, Password } from "./Accounts"
import { Collection, Dashboard } from "./Collection"
import { Directory } from "./Directory"
import { CardForm } from "./CardForm"

const tabs = { Dashboard: LayoutDashboard, Collection: WalletCards, Activity, Settings }
type Page = keyof typeof tabs
type Props = { session: Session; done: (s: Session) => void; logout: () => Promise<void> }
export function Home({ session, done, logout }: Props) {
  const { user, prefs, currency } = session,
    admin = user.role === "admin"
  const [page, go] = useState<Page>("Dashboard"),
    [focus, filter] = useState("")
  const [h, set] = useState<Household>(),
    [error, fail] = useState(""),
    [modal, show] = useState(""),
    [card, choose] = useState<Card>()
  const [status, announce] = useState("")
  const [snapshot, change] = useState<Snapshot>()
  const [retailer, openRetailer] = useState("")
  const [account, toggleAccount] = useState(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      window.clearTimeout(timer.current)
    }
  }, [])
  const pending = useRef(Promise.resolve()),
    saving = useRef(0),
    timer = useRef<number>(undefined)
  const notify = (text: string) => {
    announce(text)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => announce(""), 2600)
  }
  const signOut = () => logout().catch((e) => fail(message(e)))
  const close = () => show("")
  const refresh = async () => {
    const [house, current] = await Promise.all([
      api<Household>("/household"),
      api<Session>("/auth/me"),
    ])
    if (!mounted.current) return
    if (current.user.id !== user.id) {
      location.reload()
      return
    }
    set(house)
    if (!saving.current) done(current)
    fail("")
    try {
      change(await cache(current, house))
    } catch {
      fail("Offline storage unavailable on this device.")
    }
  }
  const reload = () => refresh().catch((e) => fail(message(e)))
  useEffect(() => {
    if (sessionStorage.getItem("restored")) {
      sessionStorage.removeItem("restored")
      notify("Backup restored.")
    }
    void reload()
    window.addEventListener("focus", reload)
    return () => window.removeEventListener("focus", reload)
  }, [])
  useEffect(() => {
    const timer = setInterval(async () => {
      if (document.hidden || saving.current) return
      try {
        const current = await api<Session>("/auth/me")
        if (current.user.id !== user.id || current.generation !== session.generation) {
          location.reload()
          return
        }
        if (
          mounted.current &&
          !saving.current &&
          JSON.stringify(current.prefs) !== JSON.stringify(prefs)
        )
          done(current)
      } catch {
        /* Session expiry is handled by api. */
      }
    }, 20000)
    return () => clearInterval(timer)
  }, [session])
  const save = (fields: Partial<Prefs>) => {
    saving.current++
    done({ ...session, prefs: { ...prefs, ...fields } })
    pending.current = pending.current.then(async () => {
      if (!mounted.current) return
      try {
        const next = await api<Prefs>("/preferences", "PATCH", fields)
        if (mounted.current && saving.current === 1) {
          done({ ...session, prefs: next })
        }
      } catch (e) {
        if (!mounted.current) return
        fail(message(e))
        if (saving.current === 1 && !(e instanceof Failure && [401, 403].includes(e.status)))
          done(session)
      } finally {
        saving.current--
      }
    })
  }
  const saved = async (text = "Changes saved.") => {
    await refresh()
    notify(text)
  }
  const navigate = (p: Page, id = "", shop = "") => {
    openRetailer(shop)
    toggleAccount(false)
    go(p)
    filter(id)
    window.scrollTo(0, 0)
  }
  const add = () => {
    choose(undefined)
    show("form")
  }
  return (
    <div className="layout">
      <aside>
        <Brand />
        <nav>
          {(Object.keys(tabs) as Page[]).map((p) => {
            const Icon = tabs[p]
            return (
              <button
                key={p}
                aria-current={p === page ? "page" : undefined}
                onClick={() => navigate(p)}
              >
                <Icon />
                {p}
              </button>
            )
          })}
        </nav>
        <div
          className="account"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              toggleAccount(false)
              e.currentTarget.querySelector<HTMLButtonElement>(".profile")?.focus()
            }
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget) && e.relatedTarget) toggleAccount(false)
          }}
        >
          {account && (
            <div className="panel account-menu">
              <button onClick={() => navigate("Settings")}>
                <Settings />
                Account settings
              </button>
              <button className="error" onClick={signOut}>
                <LogOut />
                Sign out
              </button>
            </div>
          )}
          <button
            className="profile"
            aria-expanded={account}
            onClick={() => toggleAccount(!account)}
          >
            <Avatar session={session} />
            <span className="text-left grow min-w-0">
              <strong>{user.displayName || user.name}</strong>
              <small className="block">{roleName(user)}</small>
            </span>
            <ChevronsUpDown />
          </button>
        </div>
      </aside>
      <main className="stack shell">
        <div className="mobile row between">
          <Brand />
          <button aria-label="Account" className="icon" onClick={() => navigate("Settings")}>
            <Avatar session={session} />
          </button>
        </div>
        <header className="row between">
          <h1>{page}</h1>
          {page !== "Settings" && (
            <button className="primary add" onClick={add}>
              <Plus />
              Add gift card
            </button>
          )}
        </header>
        {status && (
          <div
            className="notice"
            role="status"
            // The top layer keeps confirmations visible above an open dialog.
            popover="manual"
            ref={(el) => {
              if (el && !el.matches(":popover-open")) el.showPopover()
            }}
          >
            {status}
          </div>
        )}
        {error && (
          <div role="alert" className="error">
            {error} <button onClick={reload}>Retry</button>
          </div>
        )}
        {!h && !error && <div className="skeleton" role="status" aria-label="Loading collection" />}
        {h && (
          <>
            {page === "Dashboard" && (
              <div className="overview">
                <Dashboard
                  h={h}
                  currency={currency}
                  add={add}
                  open={(id, shop) => navigate("Collection", id, shop)}
                />
                <section className="panel">
                  <div className="row between">
                    <h2>Recent activity</h2>
                    <button className="link" onClick={() => navigate("Activity")}>
                      View all
                    </button>
                  </div>
                  <Feed recent currency={currency} h={h} />
                </section>
              </div>
            )}
            {page === "Activity" && (
              <section className="panel">
                <Feed currency={currency} h={h} />
              </section>
            )}
            {(modal === "detail" || modal === "purchase") && card && (
              <Detail
                h={h}
                c={card}
                allowDelete={canDelete(user, card)}
                hidden={prefs.hidden}
                quick={modal === "purchase"}
                currency={currency}
                close={close}
                refresh={saved}
                edit={() => show("form")}
              />
            )}
            {page === "Collection" && (
              <Collection
                h={h}
                focus={focus}
                retailer={retailer}
                prefs={prefs}
                save={save}
                currency={currency}
                detail={(c, quick) => {
                  choose(c)
                  show(quick ? "purchase" : "detail")
                }}
              />
            )}
            {page === "Settings" && (
              <SettingsPanel
                session={session}
                h={h}
                show={show}
                refresh={saved}
                logout={signOut}
                save={save}
                snapshot={snapshot}
                change={change}
              />
            )}
            {modal === "form" && (
              <CardForm
                h={h}
                admin={admin}
                currency={currency}
                c={card}
                refresh={saved}
                close={close}
              />
            )}
            {modal === "directory" && (
              <Directory h={h} admin={admin} refresh={saved} close={close} />
            )}
            {modal === "users" && <Accounts self={user.id} refresh={saved} close={close} />}
            {modal === "password" && (
              <Modal title="Change password" close={close}>
                <Password
                  done={(s) => {
                    done(s)
                    notify("Password changed.")
                    close()
                  }}
                />
              </Modal>
            )}
            {modal === "currency" && (
              <Modal title="Household currency" close={close}>
                <Form
                  submit="Save currency"
                  onSave={async (f) => {
                    await api("/settings", "PATCH", Object.fromEntries(f))
                    await saved("Currency saved.")
                    close()
                  }}
                >
                  <Currency value={currency} />
                  <p>Currency locks after the first card is added, including deleted records.</p>
                </Form>
              </Modal>
            )}
          </>
        )}
      </main>
    </div>
  )
}
