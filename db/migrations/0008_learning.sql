-- How long an answer took, without the time someone looked something up, and whether it came with a
-- hint. Null where it wasn't kept.
ALTER TABLE answers
  ADD ms integer,
  ADD hinted boolean NOT NULL DEFAULT false;

-- Every time someone was asked about a word: what came of it, and what the memory model made of the
-- word just before. The model is checked against these, and can be fitted to them (scripts/memory.ts).
CREATE TABLE reviews (
  run_id integer NOT NULL,
  no integer NOT NULL,
  word_id integer NOT NULL REFERENCES words ON DELETE CASCADE,
  how text NOT NULL CHECK (how IN ('wrong', 'partly', 'right', 'known')),
  -- Days since the time before, the state it left, and how likely they were by that to know the word
  -- now; all null when it was the first time.
  days double precision,
  stability double precision,
  stability_fast double precision,
  difficulty double precision,
  expected double precision,
  PRIMARY KEY (run_id, no, word_id),
  FOREIGN KEY (run_id, no) REFERENCES answers ON DELETE CASCADE
);
CREATE INDEX reviews_word ON reviews (word_id);

-- The words someone looked up while reading, and where: they don't know them.
CREATE TABLE lookups (
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  word_id integer NOT NULL REFERENCES words ON DELETE CASCADE,
  question_id integer NOT NULL REFERENCES questions ON DELETE CASCADE,
  looked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, word_id, question_id)
);
CREATE INDEX lookups_word ON lookups (word_id);
CREATE INDEX lookups_question ON lookups (question_id);

-- When someone said they know a word well, and so aren't asked about it any more.
ALTER TABLE user_words ADD known_at timestamptz;

-- The version before this one doesn't use it any more.
DROP TABLE model_usage;
