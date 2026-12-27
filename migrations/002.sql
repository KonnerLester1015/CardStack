-- Keep activity filters fast as household history grows.
CREATE INDEX event_retailer ON events(retailerId,occurredAt);
CREATE INDEX event_kind ON events(kind,occurredAt);
CREATE INDEX session_user ON sessions(userId);
