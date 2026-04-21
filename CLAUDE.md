# JCI Compliance Intelligence Platform

## Stack
- Node.js 20 + TypeScript strict mode
- React 18 + TypeScript + Tailwind CSS + Vite
- Azure Functions v4 (Node.js) for API
- Azure AI Search (hybrid + semantic) for vector store
- Azure OpenAI text-embedding-3-large for embeddings
- Azure OpenAI GPT-4o for chat responses
- Azure Blob Storage for PDF documents
- Azure PostgreSQL for sessions and metadata

## Key Rules
- HYBRID SEARCH ONLY: always vector + BM25 + semantic reranking
- CITATION REQUIRED: every response must include standard_id, section, page_number
- CHUNK STRATEGY: hierarchical — child 512 tokens / 128 overlap, parent 1500 tokens
- CONFIDENCE THRESHOLD: reject retrieval scores below 0.75
- NO HALLUCINATION: if no relevant chunk found, return "not found" message — never call GPT-4o
- No any types — strict TypeScript throughout
- All prompts in /prompts directory, never inline
- All secrets from process.env only

## Commands
- Install: npm install (workspace root)
- Ingest: cd packages/ingestion && npm run ingest
- API dev: cd packages/api && npm run start
- UI dev: cd packages/web && npm run dev

## Azure Resources
- OpenAI endpoint and deployments: jci-embeddings, jci-chat
- Search index: jci-knowledge-index
- Blob container: jci-documents
- PostgreSQL: jci-postgres
