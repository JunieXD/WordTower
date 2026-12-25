-- How it went with each word people met before reviews were kept (0008): their level is found from that
-- (server/modules/memory/level.ts). How fast they were, nobody knows.
INSERT INTO reviews (run_id, no, word_id, how)
SELECT run_id, no, word_id, CASE WHEN correct THEN 'right' ELSE 'wrong' END
FROM (
  SELECT DISTINCT ON (a.user_id, qw.word_id) a.run_id, a.no, a.correct, qw.word_id, qw.type
  FROM answers a JOIN question_words qw USING (question_id)
  ORDER BY a.user_id, qw.word_id, a.answered_at
) met
WHERE type = 'context'
ON CONFLICT DO NOTHING;

-- From now on `expected` is there the first time, too: how likely they were to have known the word before.

-- A question comes back some day, and with it the words looked up in it, which may be forgotten again.
ALTER TABLE lookups DROP CONSTRAINT lookups_pkey, ADD PRIMARY KEY (user_id, word_id, looked_at);

-- user_words.known_at isn't used any more, but by the version before: the next one can drop it.
