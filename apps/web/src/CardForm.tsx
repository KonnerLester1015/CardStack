import { Choice } from "./Choice"
import { useState } from "react"
import { RetailerPicker } from "./RetailerPicker"
import type { Card, Household } from "../../../packages/shared/schema"
import { parseMoney, decimal } from "../../../packages/shared/money"
import { api, data, Field, Form, Modal } from "./ui"
import { RetailForm } from "./Directory"
export function CardForm({
  h,
  c,
  currency,
  admin,
  refresh,
  close,
}: {
  h: Household
  c?: Card
  currency: string
  admin: boolean
  refresh: (text?: string) => Promise<void>
  close: () => void
}) {
  const [balance, setBalance] = useState("")
  const [requestId] = useState(() => crypto.randomUUID())
  const [retailerId, pick] = useState(c?.retailerId ?? ""),
    [missing, warn] = useState(false),
    [invalid, explain] = useState(""),
    [create, show] = useState(false)
  const selected = h.retailers.find((r) => r.id === retailerId)
  return (
    <Modal title={c ? "Edit gift card" : "Add gift card"} close={close}>
      <Form
        onInvalid={() => warn(!selected)}
        submit={c ? "Save changes" : "Save gift card"}
        onSave={async (f) => {
          warn(!selected)
          explain("")
          if (!selected) return
          if (!c) {
            try {
              parseMoney(data(f, "balance"), currency)
            } catch (e) {
              explain((e as Error).message)
              return
            }
          }
          const field = (name: string) => data(f, name).trim() || null
          const fields = {
            retailerId,
            ownerId: field("owner"),
            lastFour: field("lastFour"),
            type: field("type"),
            original: field("original") ? parseMoney(data(f, "original"), currency) : null,
            location: data(f, "location"),
            notes: data(f, "notes"),
            acquired: field("acquired"),
            expires: field("expires"),
          }
          if (c) await api("/cards/" + c.id, "PATCH", { ...fields, version: c.version })
          else
            await api("/cards", "POST", {
              ...fields,
              currency,
              balance: parseMoney(data(f, "balance"), currency),
              requestId,
            })
          await refresh(c ? "Card updated." : "Gift card added.")
          close()
        }}
      >
        <RetailerPicker
          h={h}
          value={retailerId}
          pick={(id) => {
            pick(id)
            warn(false)
          }}
          create={() => show(true)}
        />
        {missing && !selected && (
          <small className="field-error after error" role="alert">
            Choose a retailer first.
          </small>
        )}
        {!c && (
          <div className="presets">
            <Field
              required
              value={balance}
              onChange={(e) => {
                setBalance(e.target.value)
                explain("")
              }}
              label={"Available balance (" + currency + ")"}
              inputMode="decimal"
              name="balance"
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
                  {value}
                </button>
              ))}
            </div>
          </div>
        )}
        {invalid && (
          <small className="field-error after error" role="alert">
            {invalid}
          </small>
        )}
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
        <Field
          label="Last four digits · optional"
          name="lastFour"
          inputMode="numeric"
          maxLength={4}
          pattern="[0-9]{4}"
          defaultValue={c?.lastFour ?? ""}
          autoComplete="off"
        />
        <details open={!!c}>
          <summary>More details</summary>
          <div className="stack">
            <label>
              Card type
              <Choice
                label="Card type"
                name="type"
                defaultValue={c?.type === "digital" ? "digital" : "physical"}
              >
                <option value="physical">Physical</option>
                <option value="digital">Digital</option>
              </Choice>
            </label>
            <Field
              label="Original balance"
              name="original"
              inputMode="decimal"
              defaultValue={c?.original != null ? decimal(c.original, currency) : ""}
            />
            <Field
              type="date"
              name="acquired"
              label="Date acquired"
              defaultValue={c?.acquired ?? ""}
            />
            <Field
              type="date"
              name="expires"
              label="Expiration date"
              defaultValue={c?.expires ?? ""}
            />

            <Field label="Location" name="location" maxLength={80} defaultValue={c?.location} />
            <label>
              Notes
              <textarea maxLength={600} name="notes" defaultValue={c?.notes} />
            </label>
          </div>
        </details>
      </Form>
      {create && (
        <RetailForm
          h={h}
          admin={admin}
          refresh={refresh}
          onCreated={pick}
          close={() => show(false)}
        />
      )}
    </Modal>
  )
}
