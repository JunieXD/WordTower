-- Strengths are kept as the steps taken, so that what a step adds can change (shared/battle.ts).
-- What was bought at the old prices comes back as coins.
ALTER TABLE users
  ADD hp_level smallint NOT NULL DEFAULT 0,
  ADD attack_level smallint NOT NULL DEFAULT 0,
  ADD crit_level smallint NOT NULL DEFAULT 0;
UPDATE users SET coins = coins + 100 * (max_hp - 100 + attack - 10 + crit);
UPDATE runs SET hp = least(hp, 100) WHERE day IS NULL AND ended_at IS NULL;

-- How rare the new words are that someone gets, by their place by frequency: about as rare as they
-- can manage (server/modules/memory). Everyone starts among common ones.
ALTER TABLE users ADD reach double precision NOT NULL DEFAULT 1000;

-- What each person had the model do on a day, for the limits on it.
CREATE TABLE model_usage (
  day date NOT NULL,
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  calls integer NOT NULL,
  credits double precision NOT NULL,
  PRIMARY KEY (day, user_id)
);
CREATE INDEX model_usage_user ON model_usage (user_id);

-- The daily challenge asks for no translations any more.
DELETE FROM daily_questions d USING questions q WHERE q.id = d.question_id AND q.type = 'translation';

-- Among those on the same floor, first who has hurt its enemy more, then who needed fewer
-- questions, then who was there earlier.
DROP INDEX runs_ranking;
CREATE INDEX runs_ranking ON runs (day, floor DESC, enemy_hp, question_no, reached_at, id)
  WHERE day IS NOT NULL;
