CREATE TABLE rooms (
  code TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL,
  updated INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX rooms_updated ON rooms(updated);
--> statement-breakpoint
CREATE TABLE drawings (
  room TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  round TEXT NOT NULL,
  player TEXT NOT NULL,
  image TEXT NOT NULL,
  PRIMARY KEY (room, round, player)
);
