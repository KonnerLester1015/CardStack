# Contributing

Use Node 24.24.0 and npm. See [Development](docs/development.md) for setup. Keep changes focused, use strict shared validation, preserve accessibility and avoid new network dependencies. Write migrations with the next sequential three-digit prefix. Never edit an applied migration. Add tests for changed behavior. Use only synthetic fixtures and rights-cleared assets.

Run `npm run format`, `npm run check`, `npm run e2e` and the Docker smoke test described there. Inspect actual browser screenshots before including changes to them. Do not include databases, credentials or backups. Use SECURITY.md for vulnerabilities.

## Releases

Maintainers publish images from `.github/workflows/release.yml`. It runs only in the main repository, when the `CARDSTACK_PUBLISH_APPROVED` repository variable is `true`, and through the `release` environment (configure required reviewers there). Pushing a stable tag such as `v0.1.0` builds and smoke-tests amd64 and arm64, then pushes the version and `latest` tags to `ghcr.io/konnerlester1015/cardstack`. Check that CI, including the image scan, passed on the tagged commit and write release notes for each version.

Not yet verified: installation on a physical iPhone over a private HTTPS proxy, and native ARM64 hardware (arm64 is tested under emulation).
