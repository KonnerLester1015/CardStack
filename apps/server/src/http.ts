import type { Request, Response, NextFunction, ErrorRequestHandler } from "express"
import { z } from "zod"
import type { User } from "../../../packages/shared/schema.js"
import { sql, type Store } from "./db.js"
export class Problem extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code = "invalid",
  ) {
    super(message)
  }
}
export function check(
  condition: unknown,
  message: string,
  status = 422,
  code = "invalid",
): asserts condition {
  if (!condition) throw new Problem(status, message, code)
}
export function actor(res: Response): User {
  return res.locals.user
}
export function admin(_req: Request, res: Response, next: NextFunction) {
  check(
    actor(res).role === "admin",
    "Ask a household administrator to make this change.",
    403,
    "forbidden",
  )
  next()
}
export const settings = (s: Store) =>
  s.one<{ currency: string; generation: string }>(
    sql`select 'USD' as currency,generation from settings`,
  )
export const errors: ErrorRequestHandler = (err, _req, res, _next) => {
  let status = 500,
    code = "internal",
    message = "Unable to complete that operation."
  if (err instanceof Problem) {
    ;({ status, code, message } = err)
  } else if (err instanceof z.ZodError) {
    status = 422
    code = "validation"
    const issue = err.issues[0]
    const field = issue?.path[0]
    const guidance: Record<string, string> = {
      username: "Use 3 to 40 letters, numbers, dots, underscores, or hyphens for your username.",
      password: "Enter a new password between 12 and 256 characters.",
      current: "Enter your current password.",
      secret: "Enter the one-time setup secret.",
      lastFour: "Enter exactly four digits or leave the field blank.",
      color: "Choose a valid retailer color.",
      balanceUrl: "Enter a valid balance-check address.",
      siteUrl: "Enter a valid website address.",
      expires: "Choose a valid expiration date or leave it blank.",
      acquired: "Choose a valid acquisition date or leave it blank.",
    }
    message = "Check the information you entered and try again."
    if (_req.path.includes("/backup")) {
      message =
        "CardStack could not read this backup. Choose a JSON backup exported from CardStack."
    } else if (typeof field === "string" && Object.hasOwn(guidance, field)) {
      message = guidance[field]
    } else if (issue?.code === "too_big" && issue.origin === "string") {
      message = "Shorten your entry to " + issue.maximum + " characters or fewer."
    } else if (issue?.code === "custom") {
      message = "Check the information you entered. Leave out full card numbers and PINs."
    }
  } else if (
    ["SQLITE_CONSTRAINT_UNIQUE", "SQLITE_CONSTRAINT_PRIMARYKEY"].includes(
      err.cause?.code ?? err.code,
    )
  ) {
    status = 409
    code = "duplicate"
    message = "That name or identifier is already in use."
  } else if (err.status === 413 || err.status === 400) {
    status = err.status
    code = "bad_request"
    message =
      status === 413
        ? "Choose a smaller file or shorten your entry."
        : "CardStack could not read the request. Refresh and try again."
  } else console.error(JSON.stringify({ event: "server_error", status }))
  res.status(status).json({ error: { code, message } })
}
