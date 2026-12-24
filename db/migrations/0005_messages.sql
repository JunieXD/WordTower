-- What people want to tell whoever runs the site; scripts/stats.ts shows the last ones.
CREATE TABLE messages (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Null when they weren't signed in, as someone who forgot their password.
  user_id integer REFERENCES users ON DELETE CASCADE,
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_user ON messages (user_id);
