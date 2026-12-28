# Configuration

Set these under `environment` in `compose.yaml`, or with `-e` for `docker run`. With the `compose.yaml` from this repository you can also put them in a `.env` file beside it. See [.env.example](../.env.example).

| Variable                        | Default                 | Purpose                                                                                                                                                      |
| ------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CARDSTACK_ORIGIN`              | `http://localhost:8080` | The exact address you open in the browser, with no path or trailing slash. HTTP is accepted for localhost and 127.0.0.1 only, unless the next setting is on. |
| `CARDSTACK_ALLOW_INSECURE_HTTP` | `false`                 | `true` allows any `http://` address. See [Plain HTTP](#plain-http-on-a-private-network).                                                                     |
| `CARDSTACK_SETUP_SECRET`        | generated               | A setup secret of 24 to 512 characters. Ignored once setup is complete.                                                                                      |
| `CARDSTACK_SETUP_SECRET_FILE`   | unset                   | Read the setup secret from a file inside the container instead. Takes precedence.                                                                            |
| `CARDSTACK_ICON_DAYS`           | `30`                    | Days to keep retailer logos before refreshing them, up to 3650. `0` turns fetching off.                                                                      |
| `CARDSTACK_TRUST_PROXY`         | unset                   | The address or CIDR of your reverse proxy, so sign-in limits apply per person rather than to the proxy.                                                      |
| `PORT`                          | `8080`                  | Port inside the container.                                                                                                                                   |

If you publish a different port, such as `127.0.0.1:9000:8080`, set `CARDSTACK_ORIGIN=http://localhost:9000`.

The repository's `compose.yaml` also reads `CARDSTACK_IMAGE`, to pin a release or run your own build.

## Data

Everything is stored in `/app/data`. The container runs as UID and GID 1000. A named volume works as is. For a bind mount, create the directory first and give UID 1000 ownership:

```sh
mkdir -p cardstack-data
sudo chown 1000:1000 cardstack-data
```

Use local storage and one container per database. Network filesystems and replicas are not supported.

## Use it from other devices

Browsers only allow installation, offline access and other features CardStack relies on over HTTPS, so a private HTTPS address is the recommended way to use other devices. Do not expose CardStack to the public internet.

**Tailscale** is the simplest option. On the Docker host run:

```sh
tailscale serve --bg 8080
```

**Another reverse proxy** should send the whole hostname to `http://127.0.0.1:8080`. CardStack needs its own hostname, not a subfolder. The proxy must keep the browser's `Origin` header, allow 17 MiB request bodies for restores, and not cache responses.

If the proxy runs in its own container, put both on the same Docker network, use `http://cardstack:8080` and remove `ports`.

Then set the address and recreate the container:

```yaml
environment:
  CARDSTACK_ORIGIN: https://cards.example.com
```

```sh
docker compose up -d
```

Everyone needs to sign in again after the address changes.

### Plain HTTP on a private network

If you cannot use HTTPS, you can allow plain HTTP. Publish the port to your network and set the address other devices will open, using your Docker host's own IP address or hostname:

```yaml
ports:
  - "8080:8080"
environment:
  CARDSTACK_ORIGIN: http://192.168.1.50:8080
  CARDSTACK_ALLOW_INSECURE_HTTP: "true"
```

Everyone must use that one address, including on the Docker host itself.

> [!WARNING]
> Passwords, sessions and household data travel unencrypted, so anyone able to watch the network can read them and sign in as you. Only do this on a network you trust, and never forward the port to the internet.

Offline access and in-app update prompts are unavailable over HTTP, and phones may not offer to install CardStack as an app.

## Lost password

An administrator can reset anyone else's password in **Settings → Household accounts**.

If the only administrator is locked out, run this from the folder with your `compose.yaml`. Replace `ADMIN_USERNAME`, and put a temporary password of 12 or more characters in `temporary-password.txt`.

```sh
docker compose stop cardstack
docker compose run --rm -T --no-deps cardstack node dist/apps/server/src/recover.js ADMIN_USERNAME < temporary-password.txt
docker compose up -d
```

In PowerShell, replace the second line with:

```powershell
Get-Content temporary-password.txt | docker compose run --rm -T --no-deps cardstack node dist/apps/server/src/recover.js ADMIN_USERNAME
```

Delete the file, sign in with the temporary password and choose a new one. This signs the administrator out everywhere.

## Troubleshooting

- **"Open CardStack at …"**: the address in your browser does not match `CARDSTACK_ORIGIN`. `localhost` and `127.0.0.1` count as different addresses.
- **The container keeps restarting**: run `docker compose logs cardstack`. Invalid settings are explained there. "unable to open database file" means UID 1000 cannot write to the data directory.
- **Lost the setup secret**: run `docker compose restart cardstack` and read the log again. A new one is generated until setup is complete.
- **Health**: `docker compose ps` shows the container's health. `GET /healthz` returns `{"ready":true}`.
