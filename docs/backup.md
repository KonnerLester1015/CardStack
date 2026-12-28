# Backup, restore and upgrades

## Full backup

This copies everything, including accounts. Use an empty folder and keep it private. CardStack stops while the copy runs.

```sh
docker compose stop cardstack
docker compose cp cardstack:/app/data/. ./cardstack-backup/
docker compose start cardstack
```

To restore it, use a new, empty volume and the same CardStack version. This example uses a separate Compose project, so the original data is untouched. Stop the original first because both use the same port.

```sh
docker compose stop cardstack
docker compose -p recovery create
docker compose -p recovery cp ./cardstack-backup/. cardstack:/app/data/
docker compose -p recovery run --rm --no-deps --user root cardstack chown -R node:node /app/data
docker compose -p recovery up -d
```

Check that you can sign in and that balances look right. A restored copy can bring back old sessions and passwords, so reset any that were compromised.

## JSON backup

**Settings → Data management → Download JSON backup** saves cards, notes, history, retailers and uploaded logos. It leaves out passwords and sessions, and is limited to 16 MiB.

To restore it, set up CardStack with the same currency and create the accounts you need. Choose **Replace collection from backup**, review the owner mapping, and type RESTORE. This replaces the entire collection and signs out other sessions. Owners without a matching account become shared.

Before replacing anything, CardStack saves a copy of the database as `/app/data/before-restore-TIMESTAMP.sqlite`. These files include account data and are not deleted automatically.

## Upgrades

1. Make a full backup.
2. Run `docker compose pull`, then `docker compose up -d`.
3. Check that the container is healthy and balances look right.

The database is upgraded at startup. An older version may refuse a database that a newer one has upgraded, so to roll back, restore the backup along with the older image.

To control when you upgrade, replace `latest` with a version from the [releases page](https://github.com/KonnerLester1015/CardStack/releases).
