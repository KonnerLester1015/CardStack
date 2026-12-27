import { execFileSync } from "node:child_process"
import { setTimeout as delay } from "node:timers/promises"
import { randomUUID } from "node:crypto"
import assert from "node:assert/strict"
import console from "node:console"
import process from "node:process"
import { readFileSync } from "node:fs"

const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8", timeout: 60000 }).trim()
const image = process.env.SMOKE_IMAGE || "cardstack:local"
const origin = "http://localhost:8080"
for (const arch of process.argv.slice(2)) {
  assert.ok(["amd64", "arm64"].includes(arch))
  const name = "cardstack-test-" + randomUUID()
  const secret = randomUUID(),
    password = randomUUID()
  const vol = docker("volume", "create", name)
  assert.equal(vol, name)
  let running = false
  function start(initial) {
    const args = [
      "run",
      "-d",
      "--rm",
      "--pull=never",
      "--platform",
      "linux/" + arch,
      "--name",
      name,
      "-p",
      "127.0.0.1::8080",
      "-v",
      vol + ":/app/data",
      "-e",
      "CARDSTACK_DEV_HTTP=true",
      "-e",
      "CARDSTACK_ORIGIN=" + origin,
    ]
    if (initial) args.push("-e", "CARDSTACK_SETUP_SECRET=" + secret)
    docker(...args, image)
    running = true
  }
  function stop() {
    docker("stop", name)
    running = false
  }
  async function ready() {
    const port = docker("port", name, "8080/tcp").split(":").pop()
    const url = "http://127.0.0.1:" + port
    for (let i = 0; i < 100; i++) {
      if (
        await globalThis
          .fetch(url + "/healthz")
          .then((r) => r.ok)
          .catch(() => false)
      )
        return url
      await delay(500)
    }
    throw Error("Readiness failed")
  }
  try {
    start(true)
    let url = await ready(),
      cookie = ""
    const api = async (path, body) => {
      const res = await globalThis.fetch(url + "/api/v1" + path, {
        headers: { origin, cookie, "Content-Type": "application/json" },
        method: body ? "POST" : "GET",
        body: JSON.stringify(body),
      })
      assert.ok(res.ok, path + " returned " + res.status)
      cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie
      return res.json()
    }
    assert.notEqual(docker("exec", name, "id", "-u"), "0")
    assert.equal((await api("/setup/status")).initialized, false)
    await api("/setup", { secret, username: "smoke", password, currency: "USD" })
    await api("/retailers/assets", {
      image: readFileSync("apps/web/public/icon-180.png").toString("base64"),
    })
    await api("/cards", {
      retailerId: (await api("/retailers"))[0].id,
      requestId: randomUUID(),
      balance: 345,
      type: "digital",
      lastFour: "0020",
      notes: "",
      location: "",
      acquired: null,
      expires: null,
      original: null,
      ownerId: null,
    })
    stop()
    start(false)
    url = await ready()
    assert.equal((await api("/dashboard")).balance, 345)
    assert.equal((await api("/setup/status")).initialized, true)
    assert.equal((await api("/backups/export")).cards[0].lastFour, "0020")
    stop()
    const temporary = randomUUID()
    execFileSync(
      "docker",
      [
        "run",
        "--rm",
        "-i",
        "--pull=never",
        "--platform",
        "linux/" + arch,
        "-v",
        vol + ":/app/data",
        image,
        "node",
        "dist/apps/server/src/recover.js",
        "smoke",
      ],
      { input: temporary + "\n", timeout: 60000 },
    )
    start(false)
    url = await ready()
    assert.equal(
      (await globalThis.fetch(url + "/api/v1/auth/me", { headers: { cookie } })).status,
      401,
    )
    assert.equal(
      (await api("/auth/login", { username: "smoke", password: temporary })).user.mustChange,
      1,
    )
    await api("/auth/password", { current: temporary, password: randomUUID() })
    assert.equal((await api("/dashboard")).balance, 345)
    console.log(
      arch,
      "non-root, setup, image re-encoding, card, restart, session, volume, export and local recovery passed",
    )
  } catch (e) {
    if (running) console.error(docker("logs", name))
    throw e
  } finally {
    if (running) stop()
    docker("volume", "rm", vol)
  }
}
