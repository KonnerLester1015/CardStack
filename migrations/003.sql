-- Original account names used a normalized ASCII spelling. Preserve it as stored.
CREATE UNIQUE INDEX users_name_folded ON users(name COLLATE NOCASE);
ALTER TABLE users ADD COLUMN displayName TEXT;
ALTER TABLE preferences ADD COLUMN accent TEXT NOT NULL DEFAULT 'indigo'
 CHECK(accent IN ('indigo','purple','pink','blue','green','orange','red','slate'));
