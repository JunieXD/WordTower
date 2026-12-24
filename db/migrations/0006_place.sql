-- Its place among the questions of its kind about the word, as the bank has them: the first is about
-- the word's most common meaning. scripts/seed.ts sets it.
ALTER TABLE question_words ADD place smallint NOT NULL DEFAULT 1;
