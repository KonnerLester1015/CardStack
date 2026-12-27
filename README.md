# CardStack

**Every gift card. One place.** A private, self-hosted household inventory with manual balances, one currency and local accounts. One container serves the web app, API and SQLite database. No mandatory cloud services, telemetry, external fonts or runtime CDN. CardStack never checks or redeems a balance for you.

<img src="docs/images/dashboard-390.png" width="270" alt="Mobile dashboard with active balance and category shortcuts">
<img src="docs/images/dashboard-1280.png" width="560" alt="Desktop dashboard with navigation and recent household activity">

Screenshots come from a browser test using an isolated household. A new installation contains 150 retailers across eleven categories, with no accounts or cards.

## Install

Install Docker with Compose v2. CardStack is published as a multi-architecture image (amd64 and arm64) at `ghcr.io/konnerlester1015/cardstack`, so you only need two files. Run these commands in PowerShell from an empty folder that will hold your configuration. Keep an existing .env if you already have one.

```powershell
$base = "https://raw.githubusercontent.com/KonnerLester1015/CardStack/main"
Invoke-WebRequest "$base/compose.yaml" -OutFile compose.yaml
Invoke-WebRequest "$base/.env.example" -OutFile .env.example
Copy-Item .env.example .env -ErrorAction Stop
$secret = [Guid]::NewGuid().ToString("N") + [Guid]::NewGuid().ToString("N")
(Get-Content .env).Replace("CARDSTACK_SETUP_SECRET=", "CARDSTACK_SETUP_SECRET=$secret") | Set-Content .env
$secret | Set-Clipboard
docker compose up -d
```

Open [localhost:8080](http://localhost:8080) on the same machine. Paste the secret, choose your administrator username, a unique password of at least 12 characters and the household currency. Remove the secret from the clipboard, shell and .env immediately after setup, then recreate the container to remove it from the container environment.

```powershell
Set-Clipboard -Value " "
Remove-Variable secret
(Get-Content .env) -replace '^CARDSTACK_SETUP_SECRET=.*$', 'CARDSTACK_SETUP_SECRET=' | Set-Content .env
docker compose up -d --force-recreate
```

On other platforms, download the same two files (or clone the repository), copy .env.example to .env and use a password manager to supply a random setup secret of 24–512 characters before starting Compose. Protect .env with owner-only permissions. Setup refuses an absent or short secret and is consumed atomically. Existing installations ignore it. Check readiness with `docker compose ps` and `GET /healthz`. Stop with `docker compose down`. Never add `-v` when preserving household data.

To run your own build instead of the published image, clone the repository, run `docker build -t cardstack:local .` and set `CARDSTACK_IMAGE=cardstack:local` in .env.

## Using the household

- In **Settings → Household accounts**, create a separate account for each person. Give them their temporary password privately. All members manage the same collection. All members can edit and reassign cards. Permanent deletion requires typing DELETE. Standard members can delete their own and shared cards. Administrators may delete any card and manage accounts, currency, categories, existing retailer details, logos and backups.
- Choose **Settings → Account** to edit your display name. Sign-in and uniqueness checks ignore capitalization. Existing lowercase usernames stay as stored. **Appearance** offers light, dark or system mode plus eight accents. Preferences follow your account on login, window focus and periodic refresh while visible.
- Add a gift card by choosing a retailer or creating one. Enter the current amount. The last four digits, original amount, owner, dates, type, location and notes are optional. Never enter full numbers, PINs, codes or credentials. Text screening can miss secrets.
- Search the collection, filter before grouping, expand a retailer and open a card. Record a purchase using either the amount spent or the remaining balance. Adjust balance sets the new total. Fix mistakes with another adjustment. Review activity by card, retailer, member, event and local date.
- All cards stay in the collection, including cards with zero balance. Upgrading or restoring an older backup includes previously archived balances in totals. Expiration dates only provide reminders. Deletion retains redacted event amounts, dates and actor labels. Currency locks after any financial entry.
- Administrators can retire a retailer, reorder categories by editing their numeric position and move all retailers before removing a category. Normalized names are unique. Merging retailers is deferred. The picker starts with recently used or popular retailers. Initials are local. The dashboard links to the four largest active retailer balances. Use the receipt button on an expanded card to record a purchase. Tap an activity timestamp for the exact date and time. Add only logos you have rights to use and links you have verified.

Retailer logos come from each retailer's website. When the server starts, and whenever a retailer's website is saved, it downloads the site's highest-resolution icon in the background and keeps it in the database, so logos are ready before anyone opens the app. Initials show until a logo arrives, and remain for sites without a usable icon. Private network addresses are refused and failed lookups are retried after a day. Logos are refreshed after `CARDSTACK_ICON_DAYS` days (default 30, up to 3650). Set it to 0 to stop contacting retailer sites; logos already downloaded are still shown. Any household member can upload a PNG, JPEG, WebP or SVG logo when creating a retailer, and administrators can replace or remove logos later. Uploaded logos take priority and are included in backups. SVGs are converted to PNG and must not link to outside files. A website can be entered as a host name such as acehardware.com.

## Private HTTPS and iPhone

The example .env explicitly enables HTTP for local review. For a real household, use the same Compose file behind a **private HTTPS reverse proxy**. Set `CARDSTACK_ORIGIN` to the exact external HTTPS origin with no trailing slash or path, set `CARDSTACK_DEV_HTTP=false`, and run `docker compose up -d`. Use a dedicated hostname. Proxy the entire root to `http://127.0.0.1:8080`, preserve the browser Origin header, allow up to 17 MiB for restore, disable response caching and keep request bodies and cookies out of logs. Terminate TLS with a certificate trusted on each device. HTTP cookies and HTTPS cookies are separate. Sign in again after switching.

One option is [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) on the Docker host. Run `tailscale serve --bg 8080`, use the HTTPS origin printed by Serve in .env, and limit tailnet access to intended devices. Do not enable Funnel or router port forwarding. Alternatively run a trusted TLS proxy on your LAN. Keep Compose on loopback when the proxy shares the host. For a separate proxy bind only the host’s private address and firewall TCP 8080 to that proxy alone. Never send household traffic across an untrusted network in cleartext.

On iPhone, open the private HTTPS URL in Safari, tap **Share → Add to Home Screen**, enable **Open as Web App** if offered, and tap **Add**. Launch the icon and sign in. A trusted, reachable HTTPS origin is required for normal service-worker behavior. A local computer's localhost address is not reachable as localhost from the phone.

**Offline access** is opt-in per trusted browser in Settings. Open the installed app online, confirm the trusted-device prompt and verify the last sync. Only a minimal searchable read-only snapshot is stored in IndexedDB. It includes retailer, category, owner display, balance, type and last four, plus account, generation, currency and sync metadata. No offline sign-in, changes or write queue. The snapshot expires after 24 hours and is checked on load. Sign out or disable and clear it before sharing the device. Offline storage is unencrypted and has no independent authentication. Revocation and a restored instance are detected only on reconnection. iOS may evict stored data. Only public app assets are precached. Accept the update prompt after saving any active form.

## Configuration and recovery

| Setting                     | Behavior                                                                                                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CARDSTACK_ORIGIN            | Exact browser origin. Defaults to https://localhost. Controls origin validation and Secure cookies.                                                                         |
| CARDSTACK_DEV_HTTP          | Defaults to false. Only localhost or 127.0.0.1 is accepted for development HTTP origins.                                                                                    |
| CARDSTACK_SETUP_SECRET      | Random one-use value. Remove after initialization.                                                                                                                          |
| CARDSTACK_SETUP_SECRET_FILE | Optional file path inside the container. Mount an owner-readable secret file and set this variable using a Compose override. It takes precedence.                           |
| CARDSTACK_TRUST_PROXY       | Unset by default. If needed, use the exact trusted proxy address or CIDR and configure it to overwrite forwarded headers. Without this, rate limits use the immediate peer. |
| HOST, PORT, DATA_DIR        | Native defaults are 127.0.0.1, 8080 and data. The image binds internally on 0.0.0.0 and stores data under /app/data.                                                        |
| TZ                          | Compose defaults to America/Indiana/Indianapolis. Records use UTC. The browser displays local time.                                                                         |

Passwords use [scrypt](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) with N=131072, r=8, p=1 and random 24-byte salts. Allow memory for a 128 MiB derivation in addition to Node and SQLite. Opaque seven-day HttpOnly SameSite=Strict cookies correspond to hashed database tokens. Password changes rotate the session. Resets and disabling an account revoke its sessions.

For a lost administrator password, stop the writer. Supply a new temporary password via standard input from a protected file on the host. This example uses a POSIX shell.

```sh
docker compose stop cardstack
docker compose run --rm -T --no-deps cardstack node dist/apps/server/src/recover.js ADMIN_USERNAME < /secure/temporary-password
docker compose up -d
```

Remove the temporary file securely and sign in to change the password. This command requires local access and an existing active administrator.

On Windows, run the following from the same Compose project directory that started the household. Replace ADMIN_USERNAME with the existing administrator username. Paste a temporary password of 12 to 256 characters into the masked prompt.

```powershell
$temporaryPassword = Read-Host "Temporary CardStack password" -MaskInput
docker compose stop cardstack
try {
  $temporaryPassword | docker compose run --rm -T --no-deps cardstack node dist/apps/server/src/recover.js ADMIN_USERNAME
  if ($LASTEXITCODE -ne 0) { Write-Warning "The password reset failed. Check the administrator username and try again." }
} finally {
  Remove-Variable temporaryPassword
  docker compose up -d
}
```

The reset signs the administrator out of existing sessions. Sign in with the temporary password and choose a new one when prompted.

## Backup and upgrade

The persistent volume is primary storage. Keep independent encrypted backups and test recovery.

**Portable collection** — In Settings download the administrator JSON export. It includes notes, ownership references, history and referenced logos. Account credentials, setup secrets and sessions are excluded. To restore, initialize a matching-currency instance, create the needed accounts, select the file and validate. Review counts and owner mappings. Matching IDs or usernames map to local accounts. Missing owners become shared. Actor labels remain in history. Type RESTORE only to replace the entire collection. The server validates again, takes a consistent [SQLite recovery snapshot](https://www.sqlite.org/lang_vacuum.html) in /app/data/before-restore-TIMESTAMP.sqlite and replaces data in a transaction. Other sessions are revoked and the offline generation changes. Recovery snapshots include account and session data. Protect them and manage their retention. Portable files are limited to 16 MiB. Use full backups beyond that limit.

**Full instance** — Stop the service before copying the whole volume, including any WAL sidecars and recovery files. Logos are SQLite blobs. Keep the deployment configuration separately. For example, use these commands with a protected, empty destination outside the checkout.

```sh
docker compose stop cardstack
docker compose cp cardstack:/app/data/. /secure/cardstack-backup/
docker compose start cardstack
```

To recover, use a separate Compose project and clean volume with the saved image version. Run `docker compose -p recovery create`, copy the complete stopped backup using `docker compose -p recovery cp /secure/cardstack-backup/. cardstack:/app/data/`, ensure ownership by UID/GID 1000 and mode 0700 for the directory, and start it with the original service stopped. Verify sign-in, totals and activity before allowing access. A full rollback can restore old session tokens. Reset affected passwords, clear trusted browsers and isolate the host during recovery.

**Upgrade** — Releases are listed on the repository's Releases page. Pin a version with `CARDSTACK_IMAGE` (for example `ghcr.io/konnerlester1015/cardstack:0.1.0`) rather than relying on `latest`, and note the version you are leaving. Take a full backup, change the version in .env, run `docker compose pull` and `docker compose up -d`, then check health and balances. Startup applies ordered migrations and seeds missing directory entries. Migration 003 adds a case-insensitive username index, an optional display name and the indigo accent default. Directory upgrades insert missing brands without changing existing metadata, including blank website fields. Migration failure prevents startup. Older binaries may reject newer schemas. Roll back the image and the matching backup together. Run one writer on local storage. Avoid replicas and network filesystems.

## Development

Use Node 24.24.0 and npm. The lockfile pins dependencies. Installation scripts are disabled because native dependencies ship binaries. Build tools override Workbox’s glob dependency to a patched release.

```sh
npm ci
npm run check
npm run format:check
npx playwright install chromium
npm run e2e
docker build -t cardstack:local .
node scripts/smoke.mjs amd64
```

For an installed Chrome executable, set CHROME_PATH instead of installing Chromium. For iPhone 13 emulation, install WebKit with `npx playwright install webkit`, then set WEBKIT_TEST=1 and run `npm run e2e` again. To test both platforms with an emulation-capable Buildx builder and the containerd image store, run `docker buildx build --platform linux/amd64,linux/arm64 --load -t cardstack:local .` and `node scripts/smoke.mjs amd64 arm64`. The smoke script uses disposable containers and volumes. The expected server error logs during the integration suite come from deliberately failed SQLite writes.

For native development export the same environment settings in your shell, then run `npm run build` and `npm run dev`. Express serves dist/web. Rebuild for web changes. Regenerate icons with `npx tsx scripts/icons.ts`. See [API](docs/API.md), [third-party notices](THIRD_PARTY.md), [contributing](CONTRIBUTING.md) and [private vulnerability reporting](SECURITY.md). Use the issue templates for sanitized non-security feedback.

Original code is [MIT licensed](LICENSE).
