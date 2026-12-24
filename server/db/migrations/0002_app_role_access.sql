-- Custom migration: what the app role (badavis_app) may do.
-- The role itself is created by server/db/migrate.ts before migrations run.

-- Plain table access. Which ROWS are visible is decided by the RLS policies.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO badavis_app;
-- Tables created by later migrations get the same grants automatically.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO badavis_app;
--> statement-breakpoint

-- The two deliberate exceptions to RLS. SECURITY DEFINER means they run with the owner's
-- rights, which is why they are small, fixed and do exactly one thing each.
-- `SET search_path` stops anyone from slipping in their own tables or functions.

-- Login: create the user on first sign-in, otherwise refresh name and email.
-- Needed because before login there is no current user, so RLS would hide the row.
CREATE FUNCTION app_upsert_user(p_issuer text, p_subject text, p_display_name text, p_email text)
  RETURNS uuid
  LANGUAGE sql SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    INSERT INTO users (issuer, subject, display_name, email)
    VALUES (p_issuer, p_subject, p_display_name, p_email)
    ON CONFLICT (issuer, subject)
      DO UPDATE SET display_name = excluded.display_name, email = excluded.email
    RETURNING id
  $$;
--> statement-breakpoint

-- Create a bank account and make the current user its first member, in one step.
-- There is no INSERT policy on account_members: joining an existing account this way is impossible.
CREATE FUNCTION app_create_bank_account(p_name text, p_iban text, p_currency text)
  RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    DECLARE
      v_user uuid := app_current_user_id();
      v_account uuid;
    BEGIN
      IF v_user IS NULL THEN
        RAISE EXCEPTION 'app_create_bank_account: no current user';
      END IF;
      INSERT INTO bank_accounts (name, iban, currency) VALUES (p_name, p_iban, p_currency)
        RETURNING id INTO v_account;
      INSERT INTO account_members (account_id, user_id) VALUES (v_account, v_user);
      RETURN v_account;
    END
  $$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION app_upsert_user(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_create_bank_account(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_upsert_user(text, text, text, text) TO badavis_app;
GRANT EXECUTE ON FUNCTION app_create_bank_account(text, text, text) TO badavis_app;
