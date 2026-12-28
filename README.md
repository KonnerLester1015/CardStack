<h1 align="center">
  <img width="120" alt="CardStack logo" src="apps/web/public/icon-192.png"><br>
  CardStack
</h1>

<h4 align="center">Every gift card. One place.</h4>

<p align="center">
  A private, self-hosted gift card inventory for your household.<br>
  One container serves the web app, API and SQLite database.
</p>

<p align="center">
  <strong>
    <a href="#get-started">Get started</a> •
    <a href="docs/configuration.md">Configuration</a> •
    <a href="docs/backup.md">Backup</a> •
    <a href="https://github.com/KonnerLester1015/CardStack/releases">Releases</a>
  </strong>
</p>

<p align="center">
  <img src="docs/images/dashboard-1280.png" width="620" alt="Desktop dashboard with total balance, retailers, categories and recent activity">
  <img src="docs/images/dashboard-390.png" width="210" alt="The same dashboard on a phone">
</p>

## Highlights

- Track balances, purchases and expiration dates by hand
- Separate accounts for everyone in the household, with a shared activity history
- 150 retailers included, and you can add your own
- Installs on your phone as an app, with optional read-only offline access
- Light and dark themes with eight accent colors
- JSON backup and restore
- No cloud account, telemetry, external fonts or CDN

CardStack never checks or redeems a balance for you, and never needs a full card number or PIN.

## Get started

### Docker Compose

Save this as `compose.yaml`:

```yaml
services:
  cardstack:
    image: ghcr.io/konnerlester1015/cardstack:latest
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"
    volumes:
      - cardstack_data:/app/data
    environment:
      CARDSTACK_ORIGIN: http://localhost:8080 # the exact address you open in the browser
volumes:
  cardstack_data:
```

Start it and read the log:

```sh
docker compose up -d
docker compose logs cardstack
```

### Or `docker run`

```sh
docker run -d \
  --name cardstack \
  -p 127.0.0.1:8080:8080 \
  -v cardstack_data:/app/data \
  --restart unless-stopped \
  ghcr.io/konnerlester1015/cardstack:latest
docker logs cardstack
```

### Finish setup

The log shows a one-time setup secret. Open <http://localhost:8080>, enter it, and create your administrator account. The secret stops working once setup is complete.

> [!IMPORTANT]
> `http://localhost` only works on the computer running Docker. To use CardStack from a phone or another computer, [put it behind HTTPS](docs/configuration.md#use-it-from-other-devices), or [allow plain HTTP](docs/configuration.md#plain-http-on-a-private-network) on a network you trust. Keep it on a private network.

## Environment variables

All are optional.

| Variable                        | Default                 | Purpose                                                                              |
| ------------------------------- | ----------------------- | ------------------------------------------------------------------------------------ |
| `CARDSTACK_ORIGIN`              | `http://localhost:8080` | The exact address you open in the browser. Anything except localhost must use HTTPS. |
| `CARDSTACK_ALLOW_INSECURE_HTTP` | `false`                 | Set to `true` to allow an `http://` address on a private network you trust.          |
| `CARDSTACK_SETUP_SECRET`        | generated               | Choose your own setup secret, 24 characters or more.                                 |
| `CARDSTACK_ICON_DAYS`           | `30`                    | Days to keep retailer logos before refreshing. `0` never contacts retailer websites. |

See [Configuration](docs/configuration.md) for the rest.

## Update

[Back up first](docs/backup.md), then:

```sh
docker compose pull
docker compose up -d
```

## Documentation

- [Using CardStack](docs/usage.md)
- [Configuration, HTTPS and lost passwords](docs/configuration.md)
- [Backup, restore and upgrades](docs/backup.md)
- [Development](docs/development.md)
- [HTTP API](docs/API.md)
- [Contributing](CONTRIBUTING.md) and [security](SECURITY.md)

## License

[MIT](LICENSE). See [third-party notices](THIRD_PARTY.md).
