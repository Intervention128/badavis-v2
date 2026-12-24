-- Custom migration: helpers needed by the RLS policies in the next migration.

-- The current user, set per transaction by withUser() (server/db/rls.ts).
-- Returns NULL when nothing is set, so every policy comparing against it matches no rows.
CREATE FUNCTION app_current_user_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
