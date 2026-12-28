-- Other names a retailer is known by, as a JSON array, used only for searching.
ALTER TABLE retailers ADD COLUMN aliases TEXT NOT NULL DEFAULT '[]';
