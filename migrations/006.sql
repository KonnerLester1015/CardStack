-- Card properties each person has chosen to hide, as a JSON array of property names.
ALTER TABLE preferences ADD COLUMN hidden TEXT NOT NULL DEFAULT '[]';
