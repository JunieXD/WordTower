-- What the version before 0002 still read.
ALTER TABLE users DROP COLUMN max_hp, DROP COLUMN attack, DROP COLUMN crit;
ALTER TABLE words DROP COLUMN tried_at, DROP COLUMN tries;
