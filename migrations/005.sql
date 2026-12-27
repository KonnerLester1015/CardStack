-- Cache of icons fetched from retailer websites, keyed by host. A null png records a miss.
CREATE TABLE icons(host TEXT PRIMARY KEY, png BLOB CHECK(png IS NULL OR length(png)<=300000), checkedAt TEXT NOT NULL) STRICT;
