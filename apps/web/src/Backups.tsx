import { useState } from "react"
import { api, Form, Field, Restricted, data, plain } from "./ui"
import { money } from "../../../packages/shared/money"
import { clearCache } from "./offline"
type Preview = {
  mapping: { source: string; target: string }[]
  currency: string
  total: number
  categories: number
  retailers: number
  cards: number
  events: number
  token: string
}
export function Backups() {
  const [plan, set] = useState<{ file: unknown; p: Preview }>()
  return (
    <section className="panel stack">
      <div className="row between">
        <h2>Data management</h2>
        <Restricted />
      </div>
      <p>
        Keep downloads private. They contain card details, notes and history. Local sign-ins are
        excluded.
      </p>
      <a className="action secondary" href="/api/v1/backups/export" download>
        Download JSON backup
      </a>
      <details>
        <summary>Replace collection from backup</summary>
        <Form
          secondary
          submit="Validate and preview"
          onSave={async (f) => {
            const file = f.get("file") as File
            if (file.size > 16777216) throw Error("Choose a backup up to 16 MiB.")
            let json: unknown
            try {
              json = JSON.parse(await file.text())
            } catch {
              throw Error("Choose a valid CardStack JSON backup.")
            }
            set({ file: json, p: await api<Preview>("/backups/validate", "POST", json) })
          }}
        >
          <Field
            required
            label="CardStack JSON"
            type="file"
            accept=".json"
            name="file"
            onChange={() => set(undefined)}
          />
        </Form>
        {plan && (
          <div className="mt-5">
            <Form
              danger
              submit="Replace entire collection"
              onSave={async (f) => {
                await api("/backups/restore", "POST", {
                  file: plan.file,
                  token: plan.p.token,
                  confirm: data(f, "confirm"),
                })
                await clearCache()
                sessionStorage.setItem("restored", "yes")
                location.reload()
              }}
            >
              <p>
                {plan.p.cards} {plan.p.cards === 1 ? "card" : "cards"} ·{" "}
                {money(plan.p.total, plan.p.currency)} · {plan.p.events} events ·{" "}
                {plan.p.categories} categories · {plan.p.retailers} retailers
              </p>
              <strong role="status">Backup validated. Owner mapping</strong>
              {plan.p.mapping.map((m) => (
                <p key={m.source}>
                  {m.source} → {m.target}
                </p>
              ))}
              <p>
                All current cards, activity, retailers and categories will be replaced. Other
                sessions will be revoked. Unmatched owners become shared. A local recovery copy will
                be created first.
              </p>
              <Field
                name="confirm"
                {...plain}
                autoCapitalize="characters"
                required
                label="Type RESTORE to accept mapping and replace"
                pattern="RESTORE"
              />
            </Form>
          </div>
        )}
      </details>
    </section>
  )
}
