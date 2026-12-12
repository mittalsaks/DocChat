-- Idempotent: the API runs this file on every start (src/migrate.ts), so
-- upgrading an existing volume never requires `docker compose down -v`.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now());

-- Google sign-in: password is optional, identity is Google's stable `sub`.
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;

CREATE TABLE IF NOT EXISTS documents (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  version INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','superseded')),
  created_at TIMESTAMPTZ DEFAULT now());
-- lineage groups the versions of one logical document (v1, v2, ...), even when the file was renamed.
ALTER TABLE documents ADD COLUMN IF NOT EXISTS lineage TEXT;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS sha256 TEXT;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS pages INT NOT NULL DEFAULT 1;
UPDATE documents SET lineage = name WHERE lineage IS NULL;
CREATE INDEX IF NOT EXISTS documents_user_lineage_idx ON documents(user_id, lineage);

CREATE TABLE IF NOT EXISTS chunks (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id INT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  page INT NOT NULL, content TEXT NOT NULL, embedding vector(1024) NOT NULL,
  tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED);
ALTER TABLE chunks ADD COLUMN IF NOT EXISTS heading TEXT;
CREATE INDEX IF NOT EXISTS chunks_user_idx ON chunks(user_id);
CREATE INDEX IF NOT EXISTS chunks_doc_idx ON chunks(document_id);
CREATE INDEX IF NOT EXISTS chunks_tsv_idx ON chunks USING gin(tsv);
-- Deliberately NO ANN (HNSW/IVF) index: with a user_id/status filter an ANN index can silently
-- drop a small tenant's vectors (post-filtering). Exact search over one user's rows is correct and fast enough.
