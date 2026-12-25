-- Who someone plays as, and whom they can besides the knight, whom everyone has.
ALTER TABLE users ADD hero text NOT NULL DEFAULT 'knight';
CREATE TABLE user_heroes (
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  hero text NOT NULL,
  bought_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, hero)
);

-- The monsters someone has met, and how many of each they have beaten.
CREATE TABLE user_monsters (
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  monster text NOT NULL,
  beaten integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, monster)
);

-- What counts for the goals of a day (shared/goals.ts).
CREATE TABLE user_days (
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  day date NOT NULL,
  correct integer NOT NULL DEFAULT 0,
  reviewed integer NOT NULL DEFAULT 0,
  -- The most right answers in a row.
  combo integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);

-- The rest of how a fight stands, as in shared/schemas.ts; and whether the question, a translation,
-- is asked as a word to spell.
ALTER TABLE runs
  ADD fight jsonb NOT NULL DEFAULT '{}',
  ADD spelling boolean NOT NULL DEFAULT false;
