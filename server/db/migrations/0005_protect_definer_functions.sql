-- The SECURITY DEFINER functions run as badavis_owner, which is not subject to RLS. PostgreSQL looks
-- up tables in the temporary schema first unless it is listed explicitly. Without this, someone able
-- to run SQL as badavis_app could put a temporary table with a trigger in place of the real one.
ALTER FUNCTION app_upsert_user(text, text, text, text) SET search_path = pg_catalog, public, pg_temp;
--> statement-breakpoint
ALTER FUNCTION app_create_bank_account(text, text, text) SET search_path = pg_catalog, public, pg_temp;
--> statement-breakpoint
-- The app needs no temporary tables, so it may not create any in the first place.
DO $$ BEGIN
  EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM PUBLIC', current_database());
END $$;
