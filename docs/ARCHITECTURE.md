# JCI Compliance Intelligence Platform — Architecture & Developer Guide

## 1. Overview

A RAG-based (Retrieval Augmented Generation) clinical knowledge assistant that helps hospital staff query JCI (Joint Commission International) accreditation standards and receive cited, accurate responses. The system ingests JCI PDF documents, chunks them hierarchically, embeds them into a vector store, and serves a chat interface with streaming responses and mandatory citations.

**Core guarantee**: Every response cites the exact JCI standard ID, section, and page number. If no relevant content is found, the system refuses to answer rather than hallucinate.

---

## 2. Tech Stack

| Layer         | Technology                                           |
|---------------|------------------------------------------------------|
| Runtime       | Node.js 20 + TypeScript (strict mode, no `any`)     |
| Frontend      | React 18 + Vite + Tailwind CSS + Lucide React        |
| API           | Azure Functions v4 (Node.js, HTTP streaming)         |
| Vector DB     | Azure AI Search (hybrid: BM25 + vector + semantic)   |
| LLM           | Azure OpenAI GPT-4o (`jci-chat` deployment)          |
| Embeddings    | Azure OpenAI text-embedding-3-large (`jci-embeddings`)|
| Doc Storage   | Azure Blob Storage (`jci-documents` container)       |
| Sessions DB   | Azure PostgreSQL Flexible Server (optional, graceful fallback) |

---

## 3. Repository Structure

```
jci-compliance-platform/
├── .env.example                    # Template for environment variables
├── CLAUDE.md                       # AI coding assistant instructions
├── package.json                    # Workspace root (npm workspaces)
├── infra/
│   └── search-index.json           # Azure AI Search index schema definition
├── docs/
│   └── ARCHITECTURE.md             # This file
├── packages/
│   ├── ingestion/                  # PDF processing & indexing pipeline
│   │   ├── src/
│   │   │   ├── ingest.ts           # Main pipeline orchestrator (6-step)
│   │   │   ├── parsers/
│   │   │   │   ├── pdfParser.ts    # PDF → page text extraction
│   │   │   │   └── structureExtractor.ts  # Page text → structured blocks
│   │   │   ├── chunking/
│   │   │   │   └── hierarchicalChunker.ts # Blocks → parent/child chunks
│   │   │   ├── embedding/
│   │   │   │   └── embedder.ts     # Chunks → vector embeddings (batched)
│   │   │   ├── indexing/
│   │   │   │   └── searchIndexer.ts # Embeddings → Azure AI Search index
│   │   │   └── test-retrieval.ts   # Test script for search quality
│   │   └── package.json
│   ├── api/                        # Azure Functions HTTP API
│   │   ├── src/
│   │   │   ├── index.ts            # Route registration (4 endpoints)
│   │   │   ├── functions/
│   │   │   │   ├── chat.ts         # POST /api/chat — main RAG endpoint
│   │   │   │   ├── sessions.ts     # GET/POST /api/sessions
│   │   │   │   └── health.ts       # GET /api/health — service audit
│   │   │   ├── services/
│   │   │   │   ├── retrieval.ts    # Hybrid search (vector+BM25+semantic)
│   │   │   │   ├── generation.ts   # LLM streaming response generation
│   │   │   │   └── sessionStore.ts # PostgreSQL session persistence
│   │   │   ├── prompts/
│   │   │   │   └── systemPrompt.ts # JCI compliance system prompt
│   │   │   ├── utils/
│   │   │   │   ├── citationFormatter.ts  # Chunk → CitationBlock mapping
│   │   │   │   └── confidenceScorer.ts   # Reranker score → confidence level
│   │   │   └── types/
│   │   │       └── index.ts        # Shared TypeScript interfaces
│   │   ├── host.json               # Azure Functions host config
│   │   ├── local.settings.json     # Local dev environment variables
│   │   └── package.json
│   ├── frontend/                   # React chat UI
│   │   ├── src/
│   │   │   ├── index.tsx           # React 18 entry point
│   │   │   ├── index.css           # Tailwind directives + keyframe animations
│   │   │   ├── App.tsx             # Main app with useReducer state management
│   │   │   ├── types/
│   │   │   │   └── index.ts        # Frontend TypeScript interfaces
│   │   │   ├── api/
│   │   │   │   └── chatApi.ts      # SSE stream parser for /api/chat
│   │   │   └── components/
│   │   │       ├── Header.tsx       # App header with sidebar toggle
│   │   │       ├── ChatInput.tsx    # Auto-growing textarea + send button
│   │   │       ├── MessageBubble.tsx # Message rendering + LoadingBubble + EmptyState
│   │   │       ├── CitationCard.tsx  # JCI citation card with confidence bar + excerpt drawer
│   │   │       ├── SearchAnimation.tsx # NotebookLM-style loading animation
│   │   │       └── SessionSidebar.tsx  # Chat history sidebar (localStorage)
│   │   ├── index.html
│   │   ├── tailwind.config.js      # Tailwind CSS configuration
│   │   ├── postcss.config.js       # PostCSS + Tailwind integration
│   │   ├── vite.config.ts          # Vite dev server + API proxy
│   │   └── package.json
│   └── web/                        # Original web package (placeholder)
│       └── package.json
```

---

## 4. Ingestion Pipeline (`packages/ingestion`)

The ingestion pipeline is a 6-step offline process that transforms JCI PDF documents into searchable vector embeddings.

### Pipeline Flow

```
Azure Blob Storage (PDF)
  → [1] Download PDF buffer
  → [2] Parse PDF (pdf-parse) → PageContent[]
  → [3] Extract structure → StructuredBlock[]
  → [4] Hierarchical chunking → ChunkWithoutEmbedding[]
  → [5] Generate embeddings (Azure OpenAI) → ChunkDocument[]
  → [6] Index into Azure AI Search
```

### Step Details

**Step 1 — Download**: Fetches PDF from Azure Blob Storage container `jci-documents`.

**Step 2 — Parse PDF** (`parsers/pdfParser.ts`):
- Uses `pdf-parse` to extract text per page
- Filters out index/glossary pages using heuristics (high comma-digit density, "Glossary" headings, range patterns like `123–456`)
- Output: `PageContent[]` with `{ pageNumber, text, isIndexPage }`

**Step 3 — Structure Extraction** (`parsers/structureExtractor.ts`):
- Identifies JCI standard IDs via regex: `(IPSG|ACC|COP|ASC|MMU|SQE|GLD|PCI|FMS|QPS).\d+`
- Tracks chapter headings, section headings, and accumulates text into blocks
- Maps standard prefixes to domains (e.g., `IPSG` → `patient_safety`, `FMS` → `facility_management`)
- Output: `StructuredBlock[]` with `{ text, standard_id, chapter, section, domain, page_number, title }`

**Step 4 — Hierarchical Chunking** (`chunking/hierarchicalChunker.ts`):
- Creates two levels of chunks from each block:
  - **Parent chunks**: ~1500 tokens (full section context)
  - **Child chunks**: ~512 tokens with 128-token overlap (search targets)
- Each child stores its `parent_chunk_id` for context expansion at query time
- Token-to-word ratio: 0.75 words per token

**Step 5 — Embedding** (`embedding/embedder.ts`):
- Model: `text-embedding-3-large` (3072 dimensions)
- Batched in groups of 16 (Azure API limit)
- Exponential backoff retry on 429 (rate limit): 2s → 4s → 8s, max 3 retries

**Step 6 — Indexing** (`indexing/searchIndexer.ts`):
- Creates index if not exists using `infra/search-index.json` schema
- Upserts in batches of 100
- Index features: HNSW vector search (cosine), English analyzer, semantic search config

### Running Ingestion

```bash
cd packages/ingestion
npm run ingest -- --blob "jci-guidelines.pdf"
```

### Testing Retrieval Quality

```bash
cd packages/ingestion
npm run test-retrieval
```

Runs 5 predefined clinical queries against the index and prints top-3 results with scores.

---

## 5. API Layer (`packages/api`)

Azure Functions v4 HTTP API with 4 endpoints.

### Endpoints

| Method | Route               | Handler           | Description                          |
|--------|---------------------|--------------------|--------------------------------------|
| POST   | `/api/chat`         | `chatHandler`      | Main RAG chat endpoint (SSE stream)  |
| GET    | `/api/sessions/{id}`| `getSessionHandler`| Retrieve a chat session              |
| POST   | `/api/sessions`     | `createSessionHandler` | Create a new session            |
| GET    | `/api/health`       | `healthHandler`    | Service connectivity audit           |

### POST /api/chat — Main RAG Endpoint

**Request Body:**
```json
{
  "message": "What are the hand hygiene steps before an injection?",
  "sessionId": "optional-uuid",
  "department": "optional-string",
  "userRole": "optional-string",
  "history": [
    { "role": "user", "content": "previous question" },
    { "role": "assistant", "content": "previous answer" }
  ]
}
```

**Response (SSE stream):**
```
Content-Type: text/event-stream

data: {"token":"According to "}
data: {"token":"JCI standard IPSG.5..."}
data: {"done":true,"sessionId":"uuid","citations":[...],"confidence":"high"}
```

**Response (JSON, for low-confidence):**
```json
{
  "sessionId": "uuid",
  "answer": "I could not find a specific JCI standard for this query. Please consult your compliance officer.",
  "citations": [],
  "confidence": "low"
}
```

### Chat Flow (Detailed)

```
1. Parse request body
2. Create or reuse session (PG fallback: generate UUID locally)
3. Persist user message to PG (fallback: skip silently)
4. Hybrid search:
   a. Embed query via text-embedding-3-large
   b. Execute hybrid search (vector + BM25 + semantic reranking)
   c. Filter: parent_chunk_id ne null (search child chunks only)
   d. Top 5 results, semantic config: jci-semantic
5. Confidence check:
   - If max reranker score < 1.0 → return "not found" JSON (NO LLM call)
   - Score >= 2.5 → high, >= 1.5 → medium, else → low
6. Context expansion: fetch parent chunks for richer context
   - If parent is glossary/backmatter → use child chunk instead
7. Build LLM prompt:
   - System prompt with retrieved context injected
   - Last 6 messages of conversation history
   - Current user query
8. Stream GPT-4o response (temperature 0.2, max 2048 tokens)
9. After streaming: extract citations from search result chunks
10. Persist assistant message to PG (fallback: skip silently)
```

### PostgreSQL Resilience

All PostgreSQL calls (`createSession`, `appendMessage`, `getSession`) are wrapped in individual try/catch blocks. When PG is unreachable:
- Session ID: generated locally via `crypto.randomUUID()`
- Message persistence: skipped (warning logged)
- Conversation history: falls back to `body.history` sent by the frontend client
- Chat functionality continues uninterrupted

### GET /api/health — Service Audit

Returns connectivity status for all 5 dependencies:

```json
{
  "status": "healthy | degraded | unhealthy",
  "timestamp": "2026-04-20T...",
  "checks": [
    { "service": "Environment Variables", "status": "ok", "latencyMs": 0, "details": "..." },
    { "service": "Azure OpenAI (Embeddings)", "status": "ok", "latencyMs": 234, "details": "..." },
    { "service": "Azure OpenAI (Chat)", "status": "ok", "latencyMs": 456, "details": "..." },
    { "service": "Azure AI Search", "status": "ok", "latencyMs": 123, "details": "..." },
    { "service": "PostgreSQL", "status": "error", "latencyMs": 10000, "details": "ETIMEDOUT..." }
  ],
  "summary": { "total": 5, "ok": 4, "errors": 1, "note": "PostgreSQL is optional..." }
}
```

HTTP status codes:
- `200` — all services healthy
- `207` — degraded (PostgreSQL down, but core services ok)
- `503` — unhealthy (critical services down)

### Running the Audit

```bash
# Start the API
cd packages/api && npm run start

# In another terminal, run the health check
curl http://localhost:7071/api/health | jq .
```

---

## 6. Search & Retrieval (`services/retrieval.ts`)

### Hybrid Search Strategy

The system uses a triple-layer search strategy (never pure vector or pure keyword):

1. **Vector search**: Query embedded via `text-embedding-3-large`, HNSW cosine similarity, k=5
2. **BM25 keyword search**: Full-text search with `en.microsoft` analyzer
3. **Semantic reranking**: Azure AI Search semantic reranker (`jci-semantic` config)

### Search Index Schema (`infra/search-index.json`)

| Field              | Type                     | Features                          |
|--------------------|--------------------------|-----------------------------------|
| `id`               | `Edm.String` (key)       | Filterable                        |
| `content`          | `Edm.String`             | Searchable, `en.microsoft` analyzer |
| `embedding`        | `Collection(Edm.Single)` | Vector, 3072 dimensions, cosine   |
| `standard_id`      | `Edm.String`             | Filterable, facetable             |
| `chapter`          | `Edm.String`             | Filterable, facetable             |
| `section`          | `Edm.String`             | Filterable                        |
| `domain`           | `Edm.String`             | Filterable, facetable             |
| `page_number`      | `Edm.Int32`              | Filterable, sortable              |
| `document_source`  | `Edm.String`             | Filterable                        |
| `document_version` | `Edm.String`             | Filterable                        |
| `chunk_index`      | `Edm.Int32`              |                                   |
| `parent_chunk_id`  | `Edm.String`             | Filterable                        |
| `title`            | `Edm.String`             | Searchable                        |

### Confidence Scoring (`utils/confidenceScorer.ts`)

Based on the max semantic reranker score across all results:
- `>= 2.5` → **high** confidence
- `>= 1.5` → **medium** confidence
- `< 1.5` → **low** confidence
- `< 1.0` → **reject entirely** (no LLM call, return "not found" message)

### Citation Formatting (`utils/citationFormatter.ts`)

- Deduplicates by `standard_id:section:page_number`
- Sentence-budget excerpt extraction: accumulates sentences up to 700 chars (~100 words)
- Truncates `chapter` (100 chars) and `section` (80 chars) for display
- Filters out glossary/backmatter chunks (regex: `/glossary/i`, GLD deep patterns on pages > 400)
- Uses **parent chunk content** for excerpts (child chunks often contain only PDF citation metadata)

---

## 7. LLM Generation (`services/generation.ts`)

### System Prompt (`prompts/systemPrompt.ts`)

The prompt enforces strict compliance behavior:
- Answer ONLY from retrieved context
- ALWAYS cite standard IDs inline
- Never speculate or add external knowledge
- If context insufficient → return exact "not found" message
- Format: answer first with inline citations, then References section

### Context Building

For each search result:
- If child chunk has a parent → use parent's full content (richer context)
- If parent is glossary → fall back to child chunk
- Context formatted as: `[Standard: IPSG.5 | Section: ... | Page: 42]\n{content}`
- Sections joined by `---` separators

### Generation Parameters

- Model: GPT-4o (`jci-chat` deployment)
- Temperature: 0.2 (low creativity, high accuracy)
- Max tokens: 2048
- History: last 6 messages for conversational context
- Streaming: Server-Sent Events via async generator

---

## 8. Frontend (`packages/frontend`)

### Architecture

Single-page React 18 app with `useReducer` for state management. Uses **Tailwind CSS** for styling and **Lucide React** for icons.

### Infrastructure Files

| File | Purpose |
|---|---|
| `tailwind.config.js` | Tailwind scoped to `src/**` |
| `postcss.config.js` | Wires Tailwind into Vite |
| `src/index.css` | `@tailwind` directives + custom keyframe animations |
| `vite.config.ts` | Dev server on port 3000, `/api/*` proxy to `http://localhost:7071` |

### State Management

```typescript
interface ChatState {
  sessionId: string | null;  // Persisted in localStorage
  messages: ChatMessage[];   // Persisted in localStorage per session
  isLoading: boolean;        // True from send to done event
  error: string | null;
}

// Actions: SET_SESSION, ADD_MESSAGE, APPEND_TOKEN, FINISH,
//          SET_LOADING, SET_ERROR, LOAD_SESSION, NEW_CHAT
```

### Components

**`App.tsx`** — Root component
- `useReducer` state management with 8 action types
- Streams tokens into the last assistant message in real time
- Persists full message history to `localStorage` after each completed exchange
- Loads previous session on app start
- Sends last 10 messages as `history` in API requests (PG fallback)
- Shows `LoadingBubble` while waiting for first token, then swaps to streaming bubble
- Shows `EmptyState` with suggestion buttons when no messages
- On error: removes empty assistant message, shows error text

**`Header.tsx`** — Top bar
- Title: "JCI Compliance Assistant"
- Subtitle: "Powered by JCI Hospital Standards 8th Edition"
- Hamburger button → opens `SessionSidebar`
- "+ New Chat" button → clears current conversation

**`ChatInput.tsx`** — Message input
- Auto-growing `<textarea>` (max 4 rows)
- Enter to send, Shift+Enter for newline
- Send button disabled while loading

**`MessageBubble.tsx`** — Message rendering (redesigned)
- User: right-aligned, blue background (#024CDB), rounded bubble
- Assistant: left-aligned, white with border, rounded card
- **Inline citation chips**: Regex-parses `(IPSG.1, ME 2)` patterns in response text and renders clickable blue chips. Clicking a chip highlights the matching citation card in the sources drawer.
- **Confidence badge**: Top-right corner — green "High Confidence" or gray "Medium Confidence" pill with colored dot
- **Low confidence**: Entire response replaced with italic "No specific JCI standard found" message
- Renders markdown via `marked` library (with `breaks: true`)
- **Sources drawer**: Collapsible panel below assistant message with count badge. Expands to show stacked `CitationCard` components.

**`CitationCard.tsx`** — Citation display (redesigned)
- Blue monospace badge with `standard_id` (e.g., "IPSG.5")
- Page number in top-right corner
- Chapter and section text (truncated with defensive caps: chapter 100 chars, section 80 chars)
- **Confidence bar**: Colored progress bar based on `relevance_score` (green > 0.85, gray 0.75-0.85, light gray < 0.75)
- **Expandable excerpt drawer**: "View excerpt" toggle reveals two panels:
  - "Extracted Text": blockquote with blue left border showing the excerpt
  - "Source Material": monospace source reference line (`standard_id · p.XX · document_source`)
- OCR artifact normalization: `normaliseSource()` collapses PDF character-spacing artifacts (e.g., "J oint C ommission" → "Joint Commission")

**`LoadingBubble`** (exported from `MessageBubble.tsx`)
- Three bouncing dots animation
- "Searching JCI standards..." text

**`EmptyState`** (exported from `MessageBubble.tsx`)
- BookOpen icon with "Ask about JCI standards" prompt
- Three clickable suggestion buttons: "Hand hygiene protocol", "Patient consent requirements", "Medication administration steps"

**`SessionSidebar.tsx`** — Chat history panel
- Slide-out overlay from the left
- Lists all saved sessions from `localStorage`
- Each entry shows: title (first user message, truncated to 60 chars), relative timestamp
- Click to load, × button to delete
- "+ New Chat" button

### SSE Stream Parser (`api/chatApi.ts`)

```typescript
streamChat(message, sessionId, history, onToken, onDone)
```

- Sends `POST /api/chat` with `{ message, sessionId, history }`
- Handles two response types:
  - `text/event-stream`: Parses `data: {...}` lines, calls `onToken` for `{token}` events, `onDone` for `{done}` events
  - `application/json`: For low-confidence responses (direct JSON, no streaming)

### localStorage Schema

| Key                     | Value                                    |
|-------------------------|------------------------------------------|
| `jci_session_id`        | Current session UUID                     |
| `jci_sessions_index`    | JSON array of `{ id, title, updatedAt }` |
| `jci_messages_{uuid}`   | JSON array of `ChatMessage[]`            |

### Dev Server

```bash
cd packages/frontend
npm run dev          # Starts Vite on port 3000
```

Vite proxy config: `/api/*` → `http://localhost:7071` (Azure Functions)

---

## 9. TypeScript Interfaces

### API Types (`packages/api/src/types/index.ts`)

```typescript
interface ChunkDocument {
  id: string;
  content: string;
  embedding: number[];
  standard_id: string;
  chapter: string;
  section: string;
  domain: string;
  page_number: number;
  document_source: string;
  document_version: string;
  chunk_index: number;
  parent_chunk_id: string | null;
  title: string;
}

interface CitationBlock {
  standard_id: string;
  section: string;
  page_number: number;
  chapter: string;
  domain: string;
  document_source: string;
  excerpt: string;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  citations: CitationBlock[];
  timestamp: string;
}

interface ChatSession {
  id: string;
  department: string;
  user_role: string;
  messages: ChatMessage[];
  created_at: string;
  updated_at: string;
}
```

### Frontend Types (`packages/frontend/src/types/index.ts`)

```typescript
interface ChatMessage {
  id: string;                              // client-generated UUID
  role: "user" | "assistant";
  content: string;
  citations?: CitationBlock[];
  confidence?: "high" | "medium" | "low";
  timestamp: string;
}

interface CitationBlock {
  standard_id: string;
  chapter?: string;
  section: string;
  page_number: number;
  document_source: string;
  snippet?: string;        // Primary field used by redesigned UI
  excerpt: string;         // Legacy field — maps to snippet if snippet is absent
  relevance_score?: number;
}

interface ChatState {
  sessionId: string | null;
  messages: ChatMessage[];
  isLoading: boolean;
  error: string | null;
}

interface SavedSession {
  id: string;
  title: string;
  updatedAt: string;
}
```

---

## 10. Environment Variables

### Required (core functionality)

| Variable                          | Description                              | Example                                    |
|-----------------------------------|------------------------------------------|--------------------------------------------|
| `AZURE_OPENAI_ENDPOINT`          | Azure OpenAI service endpoint            | `https://jci-openai.openai.azure.com/`    |
| `AZURE_OPENAI_KEY`               | Azure OpenAI API key                     | (from Azure portal)                        |
| `AZURE_OPENAI_EMBEDDING_DEPLOYMENT` | Embedding model deployment name       | `jci-embeddings`                           |
| `AZURE_OPENAI_CHAT_DEPLOYMENT`   | Chat model deployment name               | `jci-chat`                                 |
| `AZURE_OPENAI_API_VERSION`       | Azure OpenAI API version                 | `2024-08-01-preview`                       |
| `AZURE_SEARCH_ENDPOINT`          | Azure AI Search endpoint                 | `https://jci-search.search.windows.net`   |
| `AZURE_SEARCH_KEY`               | Azure AI Search admin key                | (from Azure portal)                        |
| `AZURE_SEARCH_INDEX_NAME`        | Search index name                        | `jci-knowledge-index`                      |

### Required (ingestion only)

| Variable                          | Description                              |
|-----------------------------------|------------------------------------------|
| `AZURE_STORAGE_CONNECTION_STRING`| Azure Blob Storage connection string     |
| `AZURE_STORAGE_CONTAINER`        | Blob container name (`jci-documents`)    |

### Optional (session persistence)

| Variable            | Description                        | Fallback behavior                     |
|---------------------|------------------------------------|---------------------------------------|
| `POSTGRES_HOST`     | PostgreSQL server hostname         | Sessions stored client-side only      |
| `POSTGRES_DB`       | Database name                      | Default: `postgres`                   |
| `POSTGRES_USER`     | Database username                  | —                                     |
| `POSTGRES_PASSWORD` | Database password                  | —                                     |
| `POSTGRES_SSL`      | Enable SSL (`true`/`false`)        | Default: no SSL                       |

---

## 11. Running the Platform

### First-Time Setup

```bash
# 1. Clone and install
cd jci-compliance-platform
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env with your Azure credentials

# 3. Ingest JCI documents (one-time)
cd packages/ingestion
npm run ingest -- --blob "jci-guidelines.pdf"

# 4. Verify retrieval quality
npm run test-retrieval
```

### Development

```bash
# Terminal 1: Start API
cd packages/api
npm run build && npm run start
# → http://localhost:7071

# Terminal 2: Start frontend
cd packages/frontend
npm run dev
# → http://localhost:3000

# Terminal 3: Run health audit
curl http://localhost:7071/api/health | jq .
```

### Testing a Query

```bash
# Direct API test (SSE stream)
curl -N -X POST http://localhost:7071/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message":"What are the hand hygiene steps before an injection?"}'

# Or open http://localhost:3000 in browser
```

---

## 12. Key Design Decisions

1. **Hybrid search only**: Never pure vector or pure keyword. Always vector + BM25 + semantic reranking for best precision-recall balance.

2. **Hierarchical chunking**: Parent chunks (1500 tokens) provide full section context. Child chunks (512 tokens, 128 overlap) are search targets. At query time, children are matched but parents are sent to the LLM for richer context.

3. **Mandatory citations**: The system prompt requires inline standard ID citations. The API always returns `CitationBlock[]` extracted from the retrieved chunks.

4. **No-hallucination policy**: If the max semantic reranker score < 1.0, the system returns a "not found" message without ever calling the LLM. This is a hard gate.

5. **PostgreSQL is optional**: All PG calls are wrapped in try/catch. The system degrades gracefully — sessions are managed client-side via localStorage, and conversation history is sent in the API request body.

6. **SSE streaming**: Responses stream token-by-token via Server-Sent Events, with a final `done` event that includes citations and confidence. For low-confidence rejections, a JSON response is returned instead (no streaming needed).

7. **Client-side history for follow-ups**: The frontend sends the last 10 messages as `history` in every request. The API uses this as fallback when PG is unavailable, enabling follow-up questions without server-side session state.

---

## 13. JCI Domain Map

| Prefix | Domain                  | Full Name                                    |
|--------|-------------------------|----------------------------------------------|
| IPSG   | `patient_safety`        | International Patient Safety Goals           |
| ACC    | `access_continuity`     | Access to Care and Continuity of Care        |
| COP    | `care_of_patients`      | Care of Patients                             |
| ASC    | `anesthesia_surgery`    | Anesthesia and Surgical Care                 |
| MMU    | `medication_management` | Medication Management and Use                |
| SQE    | `staff_qualifications`  | Staff Qualifications and Education           |
| GLD    | `governance`            | Governance, Leadership, and Direction        |
| PCI    | `infection_control`     | Prevention and Control of Infections         |
| FMS    | `facility_management`   | Facility Management and Safety               |
| QPS    | `quality_improvement`   | Quality Improvement and Patient Safety       |

---

## 14. Known Issues & Limitations

1. **PostgreSQL connectivity**: Azure PostgreSQL may be unreachable from local development environments. The system handles this gracefully but logs warnings. Run `GET /api/health` to verify.

2. **Node.js version**: Azure Functions v4 officially supports Node.js 18 and 20. Node.js 25 shows a compatibility warning but functions correctly.

3. **No authentication**: All endpoints are `authLevel: "anonymous"`. Add Azure AD/Entra ID authentication before production deployment.

4. **No rate limiting**: The API has no request throttling. Azure OpenAI has built-in rate limits (429 handling in embedder), but the API itself is unprotected.

5. **localStorage limits**: Chat history is stored in browser localStorage (~5-10MB). Very long sessions may hit storage limits. Consider implementing cleanup for sessions older than 30 days.

---

## 15. Extending the Platform

### Adding a New API Endpoint

1. Create handler in `packages/api/src/functions/`
2. Register route in `packages/api/src/index.ts` via `app.http()`
3. Add proxy rule in `packages/frontend/vite.config.ts` if needed

### Adding a New Frontend Component

1. Create component in `packages/frontend/src/components/`
2. Use inline `React.CSSProperties` styles (no CSS files)
3. Import and use in `App.tsx`

### Ingesting New Documents

```bash
# Upload PDF to Azure Blob Storage first, then:
cd packages/ingestion
npm run ingest -- --blob "new-document.pdf"
```

### Modifying the System Prompt

Edit `packages/api/src/prompts/systemPrompt.ts`. The `{{retrieved_context}}` placeholder is replaced at runtime with search results.
