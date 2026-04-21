CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE chat_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    department VARCHAR(100),
    user_role VARCHAR(100),
    messages JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_chat_sessions_department ON chat_sessions (department);
CREATE INDEX idx_chat_sessions_user_role ON chat_sessions (user_role);
CREATE INDEX idx_chat_sessions_created_at ON chat_sessions (created_at DESC);

CREATE TABLE processed_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    blob_name VARCHAR(500) NOT NULL UNIQUE,
    document_source VARCHAR(200),
    version VARCHAR(50),
    chunk_count INTEGER NOT NULL DEFAULT 0,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    error_message TEXT
);

CREATE INDEX idx_processed_documents_blob_name ON processed_documents (blob_name);
CREATE INDEX idx_processed_documents_status ON processed_documents (status);
CREATE INDEX idx_processed_documents_processed_at ON processed_documents (processed_at DESC);

CREATE TABLE compliance_scores (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID REFERENCES chat_sessions(id) ON DELETE SET NULL,
    document_name VARCHAR(500) NOT NULL,
    overall_score NUMERIC(5, 2) NOT NULL,
    domain_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
    gaps JSONB NOT NULL DEFAULT '[]'::jsonb,
    generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_compliance_scores_session_id ON compliance_scores (session_id);
CREATE INDEX idx_compliance_scores_document_name ON compliance_scores (document_name);
CREATE INDEX idx_compliance_scores_generated_at ON compliance_scores (generated_at DESC);
