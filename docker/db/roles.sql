-- LOCAL DEVELOPMENT ONLY. Runs once, on first initialisation of an empty data volume.
-- Mirrors supabase/docker/volumes/db/roles.sql from the official self-hosting setup:
-- the supabase/postgres image creates these service roles without passwords, and
-- GoTrue (supabase_auth_admin) and PostgREST (authenticator) log in with them.
\set pgpass `echo "$POSTGRES_PASSWORD"`

ALTER USER authenticator WITH PASSWORD :'pgpass';
ALTER USER supabase_auth_admin WITH PASSWORD :'pgpass';
