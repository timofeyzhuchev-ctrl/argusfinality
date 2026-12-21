CREATE SCHEMA IF NOT EXISTS argus_lab;
CREATE TABLE IF NOT EXISTS argus_lab.users (
 id uuid PRIMARY KEY, label text NOT NULL, role text NOT NULL CHECK(role IN ('admin','operator')), active boolean NOT NULL DEFAULT true, token_hash text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS argus_lab.profiles (
 id uuid PRIMARY KEY, first_name text NOT NULL, last_name text NOT NULL, confirmed boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS argus_lab.consents (
 id uuid PRIMARY KEY, profile uuid NOT NULL REFERENCES argus_lab.profiles ON DELETE CASCADE,
 scope text NOT NULL, reference text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(profile,scope));
CREATE TABLE IF NOT EXISTS argus_lab.photos (
 id uuid PRIMARY KEY, profile uuid NOT NULL REFERENCES argus_lab.profiles ON DELETE CASCADE,
 content text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS argus_lab.analysis_history (
 id uuid PRIMARY KEY, profile uuid REFERENCES argus_lab.profiles ON DELETE CASCADE,
 result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS argus_lab.detections (
 analysis uuid NOT NULL REFERENCES argus_lab.analysis_history ON DELETE CASCADE, detection jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS argus_lab.data_sources (
 id text PRIMARY KEY, enabled boolean NOT NULL, priority integer NOT NULL,
 timeout_ms integer NOT NULL DEFAULT 15000, requests bigint DEFAULT 0, last_error text, checked_at timestamptz);
CREATE TABLE IF NOT EXISTS argus_lab.background_tasks (
 id uuid PRIMARY KEY, analysis uuid NOT NULL REFERENCES argus_lab.analysis_history ON DELETE CASCADE, source text NOT NULL,
 status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), elapsed integer);
CREATE TABLE IF NOT EXISTS argus_lab.verifications (
 task uuid PRIMARY KEY REFERENCES argus_lab.background_tasks ON DELETE CASCADE, details jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS argus_lab.system_logs (
 id uuid PRIMARY KEY, actor text NOT NULL, event text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS argus_lab.settings (id text PRIMARY KEY, value jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS argus_lab.backups (id uuid PRIMARY KEY, size bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS by_profile ON argus_lab.photos(profile);
CREATE INDEX IF NOT EXISTS by_name ON argus_lab.profiles(last_name,first_name);
CREATE INDEX IF NOT EXISTS by_time ON argus_lab.analysis_history(profile,created_at DESC);
CREATE INDEX IF NOT EXISTS task_idx ON argus_lab.background_tasks(analysis);
CREATE INDEX IF NOT EXISTS detection_idx ON argus_lab.detections(analysis);
INSERT INTO argus_lab.data_sources(id,enabled,priority) VALUES
 ('database',true,1),('archive',true,2),('library',true,3),('aws',false,4),('celebrity',false,5),('wikidata',false,6),('commons',false,7) ON CONFLICT DO NOTHING;
INSERT INTO argus_lab.data_sources(id,enabled,priority,timeout_ms) VALUES
 ('portrait',true,8,45000),('compreface',true,9,18000),('collection',true,10,18000)
 ON CONFLICT DO NOTHING;
