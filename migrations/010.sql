-- Card fields hidden for the whole household, as a JSON array of property names.
-- Starts from the first administrator's earlier personal choice.
ALTER TABLE settings ADD COLUMN hidden TEXT NOT NULL DEFAULT '[]';
UPDATE settings SET hidden = coalesce(
  (SELECT p.hidden FROM preferences p JOIN users u ON u.id = p.userId
   WHERE u.role = 'admin' ORDER BY u.createdAt LIMIT 1),
  '[]');
