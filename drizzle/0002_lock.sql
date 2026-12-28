-- Supabase gives the roles behind its public web API every right on every new table. WeDesk never uses that API.
-- Row level security already hides all rows from it. This is a second lock, and it also covers tables added later.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
  END IF;
END $$;
