CREATE TABLE live_sketches (
  room TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  round TEXT NOT NULL,
  player TEXT NOT NULL,
  image TEXT NOT NULL,
  updated INTEGER NOT NULL,
  PRIMARY KEY (room, round, player)
);
