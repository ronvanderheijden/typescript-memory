CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

CREATE TABLE IF NOT EXISTS memories (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    content    TEXT NOT NULL,
    keywords   TEXT NOT NULL DEFAULT '',
    embedding  VECTOR(4096) NOT NULL
        CONSTRAINT memories_embedding_norm_check
        CHECK (vector_norm(embedding) > 1e-12),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_memories_content_trgm  ON memories USING gin (content gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_memories_keywords_trgm ON memories USING gin (keywords gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_memories_embedding_hnsw ON memories USING hnsw
    ((subvector(embedding, 1, 2000)::vector(2000)) vector_cosine_ops);
