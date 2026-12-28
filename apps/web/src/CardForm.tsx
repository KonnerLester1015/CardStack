import { Choice } from "./Choice"
import { useState } from "react"
import { RetailerPicker } from "./RetailerPicker"
import { DateField } from "./DateField"
import type { Card, CardProperty, Household } from "../../../packages/shared/schema"
import { parseMoney } from "../../../packages/shared/money"
import { acceptedAt } from "../../../packages/shared/collection"
import { api, data, Field, Form, Modal, uuid } from "./ui"
import { RetailForm } from "./Directory"
export function CardForm({
  h,
  c,
  currency,
  refresh,
  close,
}: {
  h: Household
  c?: Card
  currency: string
  refresh: (text?: string) => Promise<void>
  close: () => void
}) {
  const [balance, setBalance] = useState(""),
    [unknown, setUnknown] = useState(false)
  const [requestId] = useState(() => uuid())
  const [retailerId, pick] = useState(c?.retailerId ?? ""),
    [type, setType] = useState(c?.type === "digital" ? "digital" : "physical"),
    [missing, warn] = useState(false),
    [invalid, explain] = useState(""),
    [create, show] = useState(false)
  const main = (id: string) => {
    pick(id)
    warn(false)
  }
  const selected = h.retailers.find((r) => r.id === retailerId)
  const shown = (key: CardProperty) => !h.hidden.includes(key)
  return (
    <Modal title={c ? "Edit gift card" : "Add gift card"} close={close}>
      <Form
        onInvalid={() => warn(!selected)}
        submit={c ? "Save changes" : "Save gift card"}
        onSave={async (f) => {
          warn(!selected)
          explain("")
          if (!selected) return
          if (!c && !unknown) {
            try {
              parseMoney(data(f, "balance"), currency)
            } catch (e) {
              explain((e as Error).message)
              return
            }
          }
          const field = (name: string) => data(f, name).trim() || null
          // A hidden field is left out of an edit, so what the card already holds is kept.
          const optional = (key: CardProperty, values: object) => (!c || shown(key) ? values : {})
          const fields = {
            retailerId,
            lastFour: field("lastFour"),
            ...optional("owner", { ownerId: field("owner") }),
            ...optional("type", { type }),
            ...optional("location", { location: data(f, "location") }),
            ...optional("acquired", { acquired: field("acquired") }),
            ...optional("expires", { expires: field("expires") }),
            ...optional("notes", { notes: data(f, "notes") }),
          }
          if (c) await api("/cards/" + c.id, "PATCH", { ...fields, version: c.version })
          else
            await api("/cards", "POST", {
              ...fields,
              balance: unknown ? 0 : parseMoney(data(f, "balance"), currency),
              balanceUnknown: unknown,
              requestId,
            })
          await refresh(c ? "Card updated." : "Gift card added.")
          close()
        }}
      >
        <div className="form-grid">
          <div className="wide">
            <RetailerPicker
              h={h}
              required
              value={retailerId}
              pick={main}
              create={() => show(true)}
            />
            {!!selected?.accepts?.length && (
              <small className="muted">{acceptedAt(h.retailers, selected)}</small>
            )}
            {missing && !selected && (
              <small className="field-error error" role="alert">
                Choose a retailer first.
              </small>
            )}
          </div>
          {!c && (
            <div className="wide stack tight">
              {!unknown && (
                <div className="presets">
                  <Field
                    required
                    value={balance}
                    onChange={(e) => {
                      setBalance(e.target.value)
                      explain("")
                    }}
                    label="Available balance"
                    inputMode="decimal"
                    name="balance"
                    prefix="$"
                    placeholder="0"
                  />
                  <div>
                    {[10, 15, 25, 50].map((value) => (
                      <button
                        key={value}
                        type="button"
                        className="secondary"
                        onClick={() => {
                          setBalance(String(value))
                          explain("")
                        }}
                      >
                        ${value}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {invalid && (
                <small className="field-error error" role="alert">
                  {invalid}
                </small>
              )}
              <label className="row">
                <input
                  type="checkbox"
                  checked={unknown}
                  onChange={(e) => {
                    setUnknown(e.target.checked)
                    explain("")
                  }}
                />
                I don&apos;t know the balance
              </label>
            </div>
          )}
          {shown("owner") && (
            <label>
              Owner
              <Choice label="Owner" name="owner" defaultValue={c?.ownerId ?? ""}>
                <option value="">Shared</option>
                {h.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Choice>
            </label>
          )}
          <Field
            label="Last four digits"
            name="lastFour"
            inputMode="numeric"
            maxLength={4}
            pattern="[0-9]{4}"
            defaultValue={c?.lastFour ?? ""}
            autoComplete="off"
          />
          {shown("type") && (
            <div className="labelled">
              <span aria-hidden>Card type</span>
              <div className="switch" role="group" aria-label="Card type">
                {["physical", "digital"].map((value) => (
                  <button
                    key={value}
                    type="button"
                    className="capitalize"
                    aria-pressed={type === value}
                    onClick={() => setType(value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>
          )}
          {shown("location") && (
            <Field label="Location" name="location" maxLength={80} defaultValue={c?.location} />
          )}
          {shown("acquired") && (
            <DateField label="Date acquired" name="acquired" defaultValue={c?.acquired ?? ""} />
          )}
          {shown("expires") && (
            <DateField label="Expiration date" name="expires" defaultValue={c?.expires ?? ""} />
          )}
          {shown("notes") && (
            <label className="wide">
              Notes
              <textarea maxLength={600} name="notes" defaultValue={c?.notes} />
            </label>
          )}
        </div>
      </Form>
      {create && <RetailForm h={h} refresh={refresh} onCreated={main} close={() => show(false)} />}
    </Modal>
  )
}
