-- 1 when nobody knows the balance yet. balance stays 0 until an adjustment sets the real amount.
ALTER TABLE cards ADD COLUMN balanceUnknown INTEGER NOT NULL DEFAULT 0;
