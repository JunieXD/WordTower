-- To find words by what is inside them.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE users (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Both null for guests, who play without an account until they make one.
  username text,
  password_hash text,
  exp integer NOT NULL DEFAULT 0 CHECK (exp >= 0),
  coins integer NOT NULL DEFAULT 0 CHECK (coins >= 0),
  max_hp integer NOT NULL DEFAULT 100,
  attack integer NOT NULL DEFAULT 10,
  -- Chance of a critical hit, in percent.
  crit integer NOT NULL DEFAULT 0 CHECK (crit BETWEEN 0 AND 100),
  best_floor integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((username IS NULL) = (password_hash IS NULL))
);
CREATE UNIQUE INDEX users_username ON users (lower(username));

CREATE TABLE sessions (
  -- SHA-256 of the token in the cookie.
  token_hash bytea PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);
CREATE INDEX sessions_expiry ON sessions (expires_at);

CREATE TABLE words (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  text text NOT NULL UNIQUE,
  phonetic text NOT NULL,
  meaning text NOT NULL,
  -- Its place by frequency; null when too rare to have one.
  rank integer,
  -- One of the 中考 or 高考 words, whose questions use only the easiest others.
  easy boolean NOT NULL,
  -- When the server last tried to write questions for it, and how often it has.
  tried_at timestamptz,
  tries smallint NOT NULL DEFAULT 0
);
CREATE INDEX words_prefix ON words (lower(text) text_pattern_ops);
CREATE INDEX words_inside ON words USING gin (lower(text) gin_trgm_ops);

-- Inflections, to find the word by.
CREATE TABLE word_forms (
  form text NOT NULL,
  word_id integer NOT NULL REFERENCES words ON DELETE CASCADE,
  PRIMARY KEY (form, word_id)
);
CREATE INDEX word_forms_word ON word_forms (word_id);

CREATE TABLE libraries (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- The exam's tag, for the built-in ones, which have no owner.
  tag text UNIQUE,
  owner_id integer REFERENCES users ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((tag IS NULL) <> (owner_id IS NULL))
);
CREATE INDEX libraries_owner ON libraries (owner_id);

CREATE TABLE library_words (
  library_id integer NOT NULL REFERENCES libraries ON DELETE CASCADE,
  word_id integer NOT NULL REFERENCES words ON DELETE CASCADE,
  -- Its place in an order without meaning, for picking one at random without going through all.
  shuffle double precision NOT NULL DEFAULT random(),
  PRIMARY KEY (library_id, word_id)
);
CREATE INDEX library_words_shuffle ON library_words (library_id, shuffle);
CREATE INDEX library_words_word ON library_words (word_id);

-- The libraries someone learns from, in the order new words come from them.
CREATE TABLE user_libraries (
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  library_id integer NOT NULL REFERENCES libraries ON DELETE CASCADE,
  position smallint NOT NULL,
  PRIMARY KEY (user_id, library_id)
);
CREATE INDEX user_libraries_library ON user_libraries (library_id);

CREATE TABLE questions (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  type text NOT NULL CHECK (type IN ('context', 'cloze', 'translation')),
  -- As in shared/schemas.ts.
  content jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- What each question asks about: one word, or the four of a cloze.
CREATE TABLE question_words (
  word_id integer NOT NULL REFERENCES words ON DELETE CASCADE,
  type text NOT NULL,
  question_id integer NOT NULL REFERENCES questions ON DELETE CASCADE,
  -- Not asked any more, because people reported it.
  retired boolean NOT NULL DEFAULT false,
  PRIMARY KEY (word_id, type, question_id)
);
CREATE INDEX question_words_question ON question_words (question_id);
CREATE INDEX question_words_cloze ON question_words (question_id) WHERE type = 'cloze';

-- How well someone knows a word, as FSRS keeps it (server/modules/memory).
CREATE TABLE user_words (
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  word_id integer NOT NULL REFERENCES words ON DELETE CASCADE,
  due_at timestamptz NOT NULL,
  stability double precision NOT NULL,
  stability_fast double precision NOT NULL,
  difficulty double precision NOT NULL,
  state smallint NOT NULL,
  schedule_status text NOT NULL CHECK (schedule_status IN ('new', 'learning', 'review')),
  learning_step smallint NOT NULL,
  scheduled_days double precision NOT NULL,
  reps integer NOT NULL,
  lapses integer NOT NULL,
  last_review_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, word_id)
);
CREATE INDEX user_words_due ON user_words (user_id, due_at);
CREATE INDEX user_words_word ON user_words (word_id);

-- One climb: of the tower, or of a day's challenge, which everyone gets the same questions in.
CREATE TABLE runs (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  -- The day of the challenge; null in the tower.
  day date,
  floor integer NOT NULL DEFAULT 1,
  hp integer NOT NULL,
  enemy_hp integer NOT NULL,
  enemy_max_hp integer NOT NULL,
  enemy_attack integer NOT NULL,
  -- The question being asked, and its number in the run and on the floor.
  question_id integer NOT NULL REFERENCES questions,
  question_no integer NOT NULL DEFAULT 1,
  floor_question_no integer NOT NULL DEFAULT 1,
  exp integer NOT NULL DEFAULT 0,
  coins integer NOT NULL DEFAULT 0,
  started_at timestamptz NOT NULL DEFAULT now(),
  -- When it got to its floor: the earlier ranks first.
  reached_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE UNIQUE INDEX runs_one_a_day ON runs (user_id, day) WHERE day IS NOT NULL;
CREATE UNIQUE INDEX runs_one_open ON runs (user_id) WHERE day IS NULL AND ended_at IS NULL;
CREATE INDEX runs_ranking ON runs (day, floor DESC, reached_at, id) WHERE day IS NOT NULL;
CREATE INDEX runs_history ON runs (user_id, id DESC);

CREATE TABLE answers (
  run_id integer NOT NULL REFERENCES runs ON DELETE CASCADE,
  no integer NOT NULL,
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  question_id integer NOT NULL REFERENCES questions,
  floor integer NOT NULL,
  correct boolean NOT NULL,
  -- What was answered and how it was marked, and what it did in the fight, as in shared/schemas.ts:
  -- a repeated request gets the same again.
  given jsonb NOT NULL,
  events jsonb NOT NULL,
  answered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (run_id, no)
);
CREATE INDEX answers_seen ON answers (user_id, question_id);
CREATE INDEX answers_recent ON answers (user_id, answered_at);
CREATE INDEX answers_question ON answers (question_id);

-- The questions of each day's challenge, chosen when the first person gets to them.
CREATE TABLE daily_questions (
  day date NOT NULL,
  floor integer NOT NULL,
  no integer NOT NULL,
  question_id integer NOT NULL REFERENCES questions,
  PRIMARY KEY (day, floor, no),
  UNIQUE (day, question_id)
);

CREATE TABLE question_feedback (
  question_id integer NOT NULL REFERENCES questions ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  rating smallint CHECK (rating BETWEEN 1 AND 5),
  report text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (question_id, user_id)
);
CREATE INDEX question_feedback_user ON question_feedback (user_id);
