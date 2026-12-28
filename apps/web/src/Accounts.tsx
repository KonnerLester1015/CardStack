import { Choice } from "./Choice"
import { roleName } from "./Settings"
import { useEffect, useState } from "react"
import { api, Brand, Field, Form, Modal, Currency, data, message } from "./ui"
import type { Session, User } from "../../../packages/shared/schema"
export function Password({ done }: { done: (s: Session) => void }) {
  return (
    <Form
      submit="Change password"
      onSave={async (f) =>
        done(await api<Session>("/auth/password", "POST", Object.fromEntries(f)))
      }
    >
      <Field
        required
        name="current"
        autoComplete="current-password"
        type="password"
        label="Current password"
      />
      <NewPassword />
    </Form>
  )
}
function NewPassword() {
  return (
    <Field
      required
      type="password"
      name="password"
      label="New password · 12+ characters"
      autoComplete="new-password"
      minLength={12}
      maxLength={256}
    />
  )
}
export function Access({ setup, done }: { setup: boolean; done: (s: Session) => void }) {
  return (
    <main className="center">
      <div className="panel stack auth">
        <Brand />
        <div>
          <h1>{setup ? "Set up your household" : "Welcome back"}</h1>
          <p>Every gift card. One place.</p>
        </div>
        <Form
          submit={setup ? "Create administrator" : "Sign in"}
          onSave={async (f) =>
            done(
              await api<Session>(setup ? "/setup" : "/auth/login", "POST", Object.fromEntries(f)),
            )
          }
        >
          {setup && (
            <Field
              label="One-time setup secret"
              name="secret"
              required
              type="password"
              autoComplete="off"
              aria-describedby="secret-hint"
            />
          )}
          {setup && (
            <small id="secret-hint" className="after">
              Printed in the container log when CardStack starts.
            </small>
          )}
          <Field
            label="Username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            required
            minLength={3}
            maxLength={40}
          />
          {setup ? (
            <>
              <NewPassword />
              <Currency />
              <small>Currency locks after the first card is added.</small>
            </>
          ) : (
            <Field
              required
              label="Password"
              name="password"
              type="password"
              autoComplete="current-password"
            />
          )}
        </Form>
        {!setup && (
          <details>
            <summary>Forgot your password?</summary>
            <p>
              Ask a household administrator for a temporary password. If the administrator is locked
              out, the person hosting CardStack can reset the password and keep your cards and
              history.
            </p>
          </details>
        )}
      </div>
    </main>
  )
}
export function Accounts({
  close,
  self,
  refresh,
}: {
  close: () => void
  self: string
  refresh: () => Promise<void>
}) {
  const [users, set] = useState<User[]>([]),
    [error, fail] = useState("")
  const load = () =>
    api<User[]>("/users")
      .then(set)
      .catch((e) => fail(message(e)))
  useEffect(() => {
    void load()
  }, [])
  const update = async (path: string, body: object, method = "POST") => {
    await api("/users" + path, method, body)
    await load()
    await refresh()
  }
  const [rev, bump] = useState(0)
  return (
    <Modal title="Household accounts" close={close}>
      <div className="stack">
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
        {users.map((u) =>
          u.id === self ? (
            <div key={u.id}>
              <Member u={u} note="You" />
            </div>
          ) : (
            <details key={u.id}>
              <summary>
                <Member u={u} note={u.disabledAt ? "Disabled" : ""} />
              </summary>
              <div className="stack">
                <Form
                  secondary
                  submit="Save access"
                  onSave={(f) =>
                    update(
                      "/" + u.id,
                      { role: data(f, "role"), disabled: f.has("disabled") },
                      "PATCH",
                    )
                  }
                >
                  <Roles role={u.role} />
                  <label className="row">
                    <input type="checkbox" name="disabled" defaultChecked={!!u.disabledAt} />
                    Disable account
                  </label>
                </Form>
                <Form
                  key={rev}
                  secondary
                  submit="Reset temporary password"
                  onSave={async (f) => {
                    await update("/" + u.id + "/reset-password", Object.fromEntries(f))
                    bump(rev + 1)
                  }}
                >
                  <NewPassword />
                  <small>Signs out all of their devices.</small>
                </Form>
              </div>
            </details>
          ),
        )}
        <h3>Add member</h3>
        <Form
          key={rev}
          submit="Create account"
          onSave={async (f) => {
            await update("", Object.fromEntries(f))
            bump(rev + 1)
          }}
        >
          <Field required label="Username" name="username" autoCapitalize="none" />
          <NewPassword />
          <Roles role="user" />
          <small>
            They’ll change this temporary password at first sign-in. Members may delete their own or
            shared cards.
          </small>
        </Form>
      </div>
    </Modal>
  )
}
function Member({ u, note }: { u: User; note: string }) {
  return (
    <span>
      {u.displayName || u.name}
      <small className="block">
        {["@" + u.name, roleName(u), note].filter(Boolean).join(" · ")}
      </small>
    </span>
  )
}
function Roles({ role }: { role: string }) {
  return (
    <label>
      Role
      <Choice label="Role" name="role" defaultValue={role}>
        <option value="user">Standard user</option>
        <option value="admin">Administrator</option>
      </Choice>
    </label>
  )
}
