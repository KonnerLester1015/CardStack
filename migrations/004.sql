-- Keep event ordering and references while replacing the old balance constraint.
CREATE TEMP TABLE saved_events AS SELECT * FROM events ORDER BY rowid;
DROP TABLE events;
ALTER TABLE cards RENAME TO old_cards;
CREATE TABLE cards(
 id TEXT PRIMARY KEY,retailerId TEXT NOT NULL REFERENCES retailers,ownerId TEXT REFERENCES users,creatorId TEXT REFERENCES users,
 balance INTEGER NOT NULL CHECK(balance BETWEEN 0 AND 999999999999),original INTEGER CHECK(original BETWEEN 0 AND 999999999999),
 lastFour TEXT CHECK(lastFour GLOB '[0-9][0-9][0-9][0-9]'),type TEXT NOT NULL CHECK(type IN ('physical','digital','unspecified')),
 location TEXT NOT NULL, acquired TEXT,expires TEXT,notes TEXT NOT NULL,createdAt TEXT NOT NULL,updatedAt TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version>0)
) STRICT;
INSERT INTO cards SELECT id,retailerId,ownerId,creatorId,balance,original,lastFour,
 CASE WHEN type='unspecified' THEN 'physical' ELSE type END,
 location,acquired,expires,notes,createdAt,updatedAt,version FROM old_cards;
DROP TABLE old_cards;
CREATE INDEX card_owner ON cards(ownerId);
CREATE INDEX card_retailer ON cards(retailerId);
CREATE TABLE events(
 id TEXT PRIMARY KEY,cardId TEXT REFERENCES cards, retailerId TEXT REFERENCES retailers,retailerName TEXT NOT NULL,
 actorId TEXT REFERENCES users,actorName TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('opening','purchase','reload','adjust','archive','restore','edit','delete')),occurredAt TEXT NOT NULL,
 requestId TEXT UNIQUE,fingerprint TEXT,
 before INTEGER,delta INTEGER,after INTEGER,note TEXT NOT NULL,
 CHECK(CASE WHEN kind IN ('opening','purchase','reload','adjust') THEN
 requestId IS NOT NULL AND before IS NOT NULL AND after IS NOT NULL AND delta IS NOT NULL AND before+delta=after AND before>=0 AND after>=0 AND (kind!='opening' OR before=0) ELSE before IS NULL AND delta IS NULL AND after IS NULL END)
) STRICT;
CREATE INDEX history ON events(cardId,occurredAt);
CREATE INDEX feed ON events(occurredAt);
CREATE INDEX actor ON events(actorId);
INSERT INTO events SELECT * FROM saved_events ORDER BY rowid;
DROP TABLE saved_events;
