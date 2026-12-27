CREATE TABLE settings(id INTEGER PRIMARY KEY CHECK(id=1), currency TEXT NOT NULL, generation TEXT NOT NULL);
CREATE TABLE users(id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','user')), disabledAt TEXT, mustChange INTEGER NOT NULL CHECK(mustChange IN (0,1)), createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
CREATE TABLE sessions(digest TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users, expires INTEGER NOT NULL, createdAt INTEGER NOT NULL, lastSeen INTEGER NOT NULL);
CREATE INDEX session_expiry ON sessions(expires);
CREATE TABLE preferences(userId TEXT PRIMARY KEY REFERENCES users,theme TEXT NOT NULL DEFAULT 'system',view TEXT NOT NULL DEFAULT 'grid',sort TEXT NOT NULL DEFAULT 'name');
CREATE TABLE categories(id TEXT PRIMARY KEY,name TEXT NOT NULL, normalized TEXT UNIQUE NOT NULL,icon TEXT NOT NULL,sortOrder INTEGER NOT NULL,seed TEXT UNIQUE);
CREATE TABLE assets(id TEXT PRIMARY KEY, png BLOB NOT NULL CHECK(length(png)<=300000));
CREATE TABLE retailers(id TEXT PRIMARY KEY,name TEXT NOT NULL,normalized TEXT NOT NULL UNIQUE,slug TEXT NOT NULL UNIQUE,categoryId TEXT NOT NULL REFERENCES categories,color TEXT NOT NULL,siteUrl TEXT,balanceUrl TEXT,assetId TEXT REFERENCES assets,disabledAt TEXT);
CREATE TABLE cards(
 id TEXT PRIMARY KEY,retailerId TEXT NOT NULL REFERENCES retailers,ownerId TEXT REFERENCES users,creatorId TEXT REFERENCES users,
 balance INTEGER NOT NULL CHECK(balance BETWEEN 0 AND 999999999999),original INTEGER CHECK(original BETWEEN 0 AND 999999999999),
 lastFour TEXT CHECK(lastFour GLOB '[0-9][0-9][0-9][0-9]'),type TEXT NOT NULL CHECK(type IN ('physical','digital','unspecified')),
 location TEXT NOT NULL, acquired TEXT,expires TEXT,notes TEXT NOT NULL,createdAt TEXT NOT NULL,updatedAt TEXT NOT NULL,
 archivedAt TEXT,reason TEXT,version INTEGER NOT NULL CHECK(version>0),
 CHECK((balance=0 AND archivedAt IS NOT NULL AND reason IS 'depleted') OR (balance>0 AND ((archivedAt IS NULL AND reason IS NULL) OR (archivedAt IS NOT NULL AND reason IS 'manual'))))
) STRICT;
CREATE INDEX card_owner ON cards(ownerId);
CREATE INDEX card_retailer ON cards(retailerId);
CREATE INDEX card_archive ON cards(archivedAt);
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
CREATE TABLE seeds(key TEXT PRIMARY KEY);
