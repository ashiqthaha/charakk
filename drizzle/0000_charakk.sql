CREATE TABLE practice_account (
  owner TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('replay','daily')),
  rev INTEGER NOT NULL DEFAULT 0,
  saved TEXT NOT NULL,
  PRIMARY KEY (owner, mode)
);
