-- A multi-store card is a retailer that lists the stores it works at. Empty for an ordinary retailer.
ALTER TABLE retailers ADD COLUMN accepts TEXT NOT NULL DEFAULT '[]';
-- Every combination of stores already listed on a card becomes one saved multi-store card.
CREATE TEMP TABLE multi AS
  SELECT retailerId, alsoAt,
    row_number() OVER (PARTITION BY retailerId ORDER BY alsoAt) AS n,
    lower(hex(randomblob(16))) AS raw
  FROM (SELECT DISTINCT retailerId, alsoAt FROM cards WHERE alsoAt != '[]');
ALTER TABLE multi ADD COLUMN id TEXT;
UPDATE multi SET id = substr(raw,1,8) || '-' || substr(raw,9,4) || '-4' || substr(raw,14,3)
  || '-8' || substr(raw,18,3) || '-' || substr(raw,21,12);
INSERT INTO retailers
  (id,name,normalized,slug,categoryId,color,siteUrl,balanceUrl,assetId,disabledAt,aliases,accepts)
  SELECT m.id,
    substr(r.name,1,48) || ' multi-store' || iif(m.n > 1, ' ' || m.n, ''),
    substr(r.normalized,1,48) || ' multi-store' || iif(m.n > 1, ' ' || m.n, ''),
    'custom-' || m.id, r.categoryId, r.color, NULL, r.balanceUrl, r.assetId, NULL, '[]',
    '["' || m.retailerId || '",' || substr(m.alsoAt,2)
  FROM multi m JOIN retailers r ON r.id = m.retailerId;
UPDATE cards SET retailerId =
  (SELECT m.id FROM multi m WHERE m.retailerId = cards.retailerId AND m.alsoAt = cards.alsoAt)
  WHERE alsoAt != '[]';
DROP TABLE multi;
ALTER TABLE cards DROP COLUMN alsoAt;
