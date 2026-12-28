-- Other retailers a card is accepted at, as a JSON array of retailer IDs. retailerId stays the main one.
ALTER TABLE cards ADD COLUMN alsoAt TEXT NOT NULL DEFAULT '[]';
