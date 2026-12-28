# Development

Use Node 24.24.0 and npm.

```sh
npm ci
npm run build
npm run dev
```

Open <http://localhost:8080> and use the setup secret from the terminal. Express serves the built web app from `dist/web`, so run `npm run build` again after changing it. Data goes to `data/`.

## Checks

```sh
npm run check
npm run format:check
npx playwright install chromium
npm run e2e
```

Set `CHROME_PATH` to use an installed Chrome instead. For iPhone 13 emulation, run `npx playwright install webkit`, then `npm run e2e` with `WEBKIT_TEST=1`. Server errors logged during the integration tests come from deliberately failed SQLite writes.

## Container

```sh
docker build -t cardstack:local .
node scripts/smoke.mjs amd64
```

The smoke test uses disposable containers and volumes. To run your build with Compose, set `CARDSTACK_IMAGE=cardstack:local` in `.env`.

To test both platforms you need the containerd image store and emulation:

```sh
docker buildx build --platform linux/amd64,linux/arm64 --load -t cardstack:local .
node scripts/smoke.mjs amd64 arm64
```

## Notes

- Dependency installation scripts are disabled because native dependencies ship binaries.
- `package.json` overrides Workbox's glob dependency with a patched release.
- Regenerate icons with `npx tsx scripts/icons.ts`.
- Passwords use scrypt with N=131072, r=8, p=1 and a random 24-byte salt, which needs about 128 MiB of memory per sign-in.
- Sessions are opaque seven-day HttpOnly, SameSite=Strict cookies matched to hashed tokens in the database.
