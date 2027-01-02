# TraceGuard AI - Offline Cyber Investigation Assistant

> An offline-first cyber investigation assistant powered by a local LLM (Ollama) and Retrieval-Augmented Generation (RAG). Upload Windows Event Logs (`.evtx`), parse and enrich them into structured forensic narratives, index them in FAISS, and investigate attack patterns, credential access, lateral movement, defense evasion, and timelines — completely locally without cloud APIs.

---

## 🎯 Key Features

- **Offline-First & Private:** Parsing, embedding, vector search, and LLM inference run entirely locally with no cloud API dependencies.
- **Forensic Log Analysis:** Parses Windows Event Logs (`.evtx`) with real `TimeCreated` timestamps, `<EventData>` + `<UserData>` extraction, SID resolution, and event enrichment.
- **Hybrid Retrieval & Guardrails:** Dense embeddings (`all-MiniLM-L6-v2`) + exact FAISS search (`IndexFlatL2`) + exact-entity matching, protected by a 5-layer guardrail and grounding verification pipeline.
- **Local LLM Reasoning:** Uses Ollama (`llama3.2:1b` default, configurable via `OLLAMA_MODEL`) with dedicated `system` instructions, `temperature = 0.1`, `repeat_penalty = 1.1`, and explicit abstention (`INSUFFICIENT_EVIDENCE`).
- **Threat Intelligence:** Hybrid MITRE ATT&CK technique mapping preserving full sub-technique IDs (e.g., `T1562.002`).
- **Full-Stack Web App:** Next.js 16 + React 19 interface backed by FastAPI, with live pipeline progress polling and a full-viewport RAG chat workspace.

---

## 🏗️ Architecture & Pipeline

```text
Evidence Files (.evtx)
        ↓
[1. EVTX Parsing]        python-evtx + XML namespaces (<EventData> & <UserData>)
        ↓                + FILETIME timestamp normalization + SID resolution
[2. Enrichment]          DocumentBuilder + WindowsEventInterpreter narratives
        ↓                + MITRE ATT&CK tags + data_parsed/evidence_catalog.json
[3. Embeddings]          sentence-transformers (all-MiniLM-L6-v2, 384-dim, CPU)
        ↓                cached to embeddings/embeddings.npy
[4. Vector Storage]      FAISS IndexFlatL2 (exact L2 search) + metadata.json
        ↓
    User Query
        ↓
[5. Domain & Entities]   Out-of-domain gate + word-boundary acronym expansion
        ↓                + intent routing (timeline vs. analytical Q&A)
[6. Hybrid Retrieval]    FAISS dense search (min_similarity >= 0.42) + exact-entity
        ↓                lookup + deduplication + context relevance check
[7. LLM + Verification]  Ollama /api/generate (system prompt, temp=0.1, num_ctx=2048)
        ↓                + abstention handling + post-generation grounding check
Verified Answer / Structured Timeline (with status badges & warnings)
```

---

## 🧠 Core Techniques

### 1. Data Ingestion & Preprocessing
- **Binary Log Parsing (`src/parsers/evtx_parser.py`):** Uses `python-evtx` and `xml.etree.ElementTree` with Windows Event XML namespace handling, parsing both `<EventData>` and `<UserData>` (e.g., `EVT-1102` LogFileCleared).
- **Timestamp Normalization:** Parses `SystemTime` across `'T'` and space separators, `Z`/UTC offsets, and 7-digit Windows FILETIME fractional seconds (truncated to microseconds) so real event timestamps are preserved.
- **Username-First Extraction & SID Resolution (`src/utils/sid_resolver.py`):** Prefers explicit usernames (`SubjectUserName`, `TargetUserName`, `UserName`, `AccountName`) over raw SIDs and resolves well-known SIDs (`S-1-5-18` → `SYSTEM`, RID `-500` → `Administrator`, `-512` → `Domain Admins`) with caching.
- **Forensic Event Enrichment (`src/utils/event_enrichment.py`, `src/processors/document_builder.py`):** Converts numeric Event IDs (`1`, `3`, `4`, `11`, `104`, `1102`, `4624`, `4625`, `4648`, `4656`, `4662`, `4663`, `4664`, `4688`, `4719`, `4720`, `4722`, `4738`, `4794`, `5136`, `5145`) into natural-language narratives so dense embeddings capture forensic meaning.
- **Precomputed Catalog:** Materializes `data_parsed/evidence_catalog.json` during indexing so dashboard, timeline, and statistics endpoints never re-parse `.evtx` files on request.

### 2. Embedding Model & Similarity Search
| Component | Implementation |
|---|---|
| **Embedding Model** | `all-MiniLM-L6-v2` (`sentence-transformers`, Bi-Encoder) |
| **Vector Dimension** | `384` (`float32`) |
| **Device & Batch Size** | `cpu`, `batch_size=32` |
| **Embedding Cache** | `embeddings/embeddings.npy` |
| **Vector Database** | FAISS (`faiss-cpu`), persisted to `vectordb/faiss_index.bin` |
| **Index / Search** | **`IndexFlatL2`** — exact (brute-force) L2 / Euclidean distance search |
| **Score Formula** | `similarity = 1.0 / (1.0 + L2_distance)` (range `(0, 1]`; lower distance → higher score) |
| **Semantic Threshold** | `min_similarity = 0.42` (observed gap: off-topic `0.348–0.370` vs. forensic `0.457–0.597`) |
| **Hybrid Exact Boost** | Whole-word exact lookup across Event IDs, MITRE IDs, dates (`YYYY-MM-DD`), hostnames, and indexed usernames |
| **Deduplication** | Deduplicates retrieved hits by `(event_id, timestamp, host)` |
| **Code** | `src/embeddings/embedding_service.py`, `src/storage/faiss_store.py`, `src/rag/retriever.py` |

*(Because `all-MiniLM-L6-v2` produces normalized embeddings, exact L2 distance yields the same ranking as cosine similarity — only the numeric scale differs.)*

### 3. 5-Layer RAG Guardrails & Grounding (`src/rag/guardrails.py`)
1. **Out-of-Domain Query Detection (`check_query_domain`):** Rejects non-forensic prompts (general trivia, sports, coding, math, greetings) before calling FAISS or Ollama, while dynamically recognizing real users and hosts from the indexed logs.
2. **Hybrid Retrieval + Similarity Threshold (`Retriever.retrieve_evidence`):** Combines widened dense FAISS recall (`max(top_k * 4, 20)`) with exact metadata/text lookup and filters pure semantic matches below `0.42`.
3. **Context Relevance Verification (`filter_context_relevance`):** Blocks queries referencing entities absent from the logs — unknown proper nouns, missing Event IDs, missing dates (`YYYY-MM-DD`), missing hostnames (FQDN or dotless, e.g., `host FAKEPC`), and unmapped MITRE IDs.
4. **Explicit Abstention (`is_llm_abstention`):** Instructs the LLM to reply `INSUFFICIENT_EVIDENCE` when retrieved events cannot answer the query. Returns `abstained: true`, `abstention_reason`, and `confidence: 0.0`.
5. **Post-Generation Hallucination Check (`verify_response_grounding`):** Cross-checks every cited **Event ID**, **date**, **MITRE ID**, **severity**, **known corpus host**, **known corpus user**, and speculative phrase (e.g., `"stolen credentials"`, `"unknown credentials"`, `"sophisticated attack"`, `"nation-state"`) against the actual retrieved evidence. Lowers confidence and emits `verification_warnings` when anything is ungrounded.

### 4. Query Processing, Prompting & Reliability
- **Word-Boundary Acronym Expansion (`src/investigation/analyzer.py`):** Safely appends `[context: ...]` expansions for forensic acronyms (`LSASS`, `SMB`, `RDP`, `WMI`, `UAC`, `ACE`, `SID`, `GUID`) without corrupting substrings; ignored during entity extraction.
- **Intent Routing:** `_detect_timeline_query()` routes chronology questions to the structured timeline view and all other questions to analytical RAG Q&A (consistent normalization and `top_k` forwarding across both paths).
- **System / User Prompt Separation (`src/rag/llm_client.py`, `src/rag/pipeline.py`):** Sends strict grounding rules in Ollama's dedicated `system` field and clean `[EVIDENCE i]` headers (without exposing `Relevance: XX%` percentages so similarity scores are never copied as Event IDs).
- **Inference Controls:** `temperature = 0.1`, `repeat_penalty = 1.1`, `num_ctx = 2048`, `num_predict = 650`, `keep_alive = "10m"`, empty-response handling, and explicit error propagation (never treats `"Error: ..."` HTTP failures as valid answers).
- **Evidence Reuse & Fallback Summary:** Reuses retrieved evidence across analysis and builds a deterministic metadata summary if Ollama fails or times out during a timeline query.
- **Multi-Factor Confidence Scoring:** Weighted score from evidence count (`25%`), average similarity (`40%`), variance consistency (`20%`), and minimum quality (`15%`), penalized when `grounded` is `false`.
- **Hybrid MITRE ATT&CK Mapping:** Preserves full sub-technique IDs (`T1562.002`) extracted strictly from verified evidence metadata/text.

### 5. Backend & Frontend Architecture
- **FastAPI + Pydantic (`backend/`):** Typed REST API with OpenAPI docs at `/docs`; supports launching from either `backend/` or repo root.
- **Lazy Initialization:** Loads PyTorch, `sentence-transformers`, and FAISS only on the first query.
- **Background Indexing + Polling:** `POST /api/processing/run` runs `initialize_vectordb()` in a daemon thread while the UI polls `GET /api/processing/status` every `1.5s`.
- **`mtime` Caching & Cache Coherency:** `backend/routes/stats.py` caches catalog summaries in memory (invalidated on file change/deletion). Rebuilding the vector DB automatically clears the stats cache, `InvestigationAnalyzer`, and session query history.
- **Security & Error Hygiene:** Path-traversal protection (`os.path.basename` + `os.path.commonpath`) on deletes, CORS allowlist (`http://localhost:3000`), unique composite disk IDs (`category/filename`), and accurate HTTP status codes (`400`, `404`, `503`, `504`).
- **Next.js 16 Frontend (`frontend/`):** App Router + Turbopack (`turbopack.root` configured in `frontend/next.config.mjs`), React 19, TypeScript, Tailwind CSS v4, live API stats only (no hardcoded placeholder metrics), full-viewport split chat UI (`/investigation`), `Abstained` / `Grounded in Evidence` / `Needs Verification` badges, safe custom React markdown renderer (no `dangerouslySetInnerHTML`), and Recharts visualizations with animations disabled.

---

## 📁 Project Structure

```text
TraceGuard AI/
├── backend/                  # FastAPI REST API
│   ├── app.py                # Entry point (root or backend/ launch)
│   ├── models.py             # Pydantic schemas
│   ├── requirements.txt      # Python dependencies
│   └── routes/
│       ├── files.py          # Upload, list (?include_existing=true), delete
│       ├── query.py          # Guarded RAG queries, timeline routing, history
│       ├── stats.py          # mtime-cached stats & timeline preview
│       └── processing.py     # Background parse/embed/index runner & status
├── frontend/                 # Next.js 16 web interface
│   ├── app/
│   │   ├── page.tsx          # Overview (live HomeStats)
│   │   ├── dashboard/        # Monitor (events, charts, severity, recent files)
│   │   ├── upload/           # Evidence Ingestion + Build Vector DB panel
│   │   ├── investigation/    # Analysis Lab (full-viewport RAG chat UI)
│   │   ├── timeline/         # Chronological evidence timeline
│   │   └── statistics/       # Forensic Metrics & MITRE ATT&CK breakdown
│   ├── components/           # Layout, timeline-view, home-stats, UI kit
│   ├── hooks/                # useFiles, useQuery, useStats
│   ├── lib/                  # api.ts (API_BASE_URL), utils.ts
│   ├── next.config.mjs       # turbopack.root set to frontend/
│   └── .env.local            # NEXT_PUBLIC_API_URL=http://localhost:8001
├── src/                      # Core forensic & RAG engine
│   ├── config.py             # Config loader (env/default fallback)
│   ├── parsers/              # EVTX parser & data models
│   ├── processors/           # DocumentBuilder, chunking, evidence aggregation
│   ├── embeddings/           # SentenceTransformer embedding service
│   ├── storage/              # FAISS IndexFlatL2 store
│   ├── rag/
│   │   ├── guardrails.py     # Domain gate, relevance filter, grounding verifier
│   │   ├── retriever.py      # Hybrid dense + exact-entity retriever
│   │   ├── pipeline.py       # RAG orchestration & prompts
│   │   └── llm_client.py     # Ollama REST client
│   ├── investigation/        # InvestigationAnalyzer, MITREMapper
│   └── utils/                # SIDResolver, WindowsEventInterpreter, logger, helpers
├── data/                     # Evidence files by category (gitignored)
├── data_parsed/              # evidence_catalog.json (gitignored)
├── embeddings/               # embeddings.npy cache (gitignored)
├── vectordb/                 # faiss_index.bin, documents.txt, metadata.json (gitignored)
├── logs/                     # traceguard.log (gitignored)
├── initialize_vectordb.py    # CLI pipeline runner (parse → embed → FAISS → catalog)
├── docker-compose.yml
├── Dockerfile.backend
├── Dockerfile.frontend
└── README.md
```

---

## 🚀 How to Run Locally (Windows PowerShell)

### Prerequisites
- **Python 3.10+** (tested on `3.13.1`)
- **Node.js 18+** (tested on `v22.18.0`)
- **Ollama** installed from https://ollama.com with `llama3.2:1b` pulled:
  ```powershell
  ollama pull llama3.2:1b
  ollama list
  ```

### One-Time Setup
```powershell
# From the repository root
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt

cd ..\frontend
npm install
```

### Start Services (3 Terminals)

**Terminal 1 — Ollama (`http://localhost:11434`)**
```powershell
# Stop Windows tray background instance if running so Ollama runs visibly in this terminal
Stop-Process -Name "ollama app","ollama" -Force -ErrorAction SilentlyContinue

# Use CPU mode on low-VRAM GPUs (e.g., 2 GB MX550) to avoid GPU/CPU split stalls
$env:CUDA_VISIBLE_DEVICES="-1"
ollama serve
```
*(Press `Ctrl+C` when finished so Ollama stops completely. Optionally disable Ollama in Task Manager → Startup apps to prevent background auto-start.)*

**Terminal 2 — FastAPI Backend (`http://localhost:8001`)**
```powershell
cd backend
.\venv\Scripts\Activate.ps1
python app.py
```
*(Optional: set `$env:OLLAMA_MODEL="qwen2.5:1.5b-instruct"` before `python app.py` to use a different pulled model.)*

**Terminal 3 — Next.js Frontend (`http://localhost:3000`)**
```powershell
cd frontend
npm run build
npm start
```
*(Use `npm run dev` while actively editing UI code; `npm run build && npm start` gives faster route-to-route navigation.)*

### Workflow
1. Open **`http://localhost:3000`**.
2. Go to **Evidence Ingestion (`/upload`)**, select `.evtx` file(s) and a category, and click **Upload Evidence** *(one category per batch)*.
3. Click **Build Vector DB** and wait for `100%` *(CLI alternative from repo root: `.\backend\venv\Scripts\python.exe initialize_vectordb.py`)*.
4. View **Monitor (`/dashboard`)**, **Evidence Timeline (`/timeline`)**, and **Forensic Metrics (`/statistics`)**.
5. Open **Analysis Lab (`/investigation`)** to ask forensic questions, e.g.:
   - `"Summarize the attack timeline"`
   - `"What credential dumping activity occurred?"`
   - `"Show Event 4794"`
   - `"What did bob do on DC1.insecurebank.local?"`
   - `"Which MITRE ATT&CK techniques were used?"`

---

## 🐳 Docker Compose

```powershell
docker compose up --build
```
Pull the model on first run:
```powershell
docker compose exec ollama ollama pull llama3.2:1b
```
Stop containers:
```powershell
docker compose down
```

---

## 🔌 REST API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | API status |
| `GET` | `/api/health` | Health check |
| `POST` | `/api/files/upload` | Upload evidence file with category & notes *(only `.evtx` parsing/indexing is implemented)* |
| `GET` | `/api/files/` | List session uploads (`?include_existing=true` includes files on disk in `data/`) |
| `DELETE` | `/api/files/{file_id}` | Delete file (path-traversal protected) |
| `POST` | `/api/processing/run` | Start parse → embed → FAISS → catalog pipeline in background |
| `GET` | `/api/processing/status` | Live stage, progress, and `vectordb_ready` status |
| `GET` | `/api/processing/logs` | Recent pipeline log lines |
| `GET` | `/api/stats/` | `mtime`-cached event counts, categories, severity, and techniques |
| `GET` | `/api/stats/timeline` | `mtime`-cached timeline preview |
| `POST` | `/api/query/` | Guarded RAG/timeline query; returns `abstained`, `abstention_reason`, `grounded`, `grounding_score`, `verification_warnings` |
| `GET` | `/api/query/suggestions` | Example investigation queries |
| `GET` | `/api/query/history` | Session query history |

Interactive API docs: **`http://localhost:8001/docs`**

---

## ⚙️ Environment Variables

**Backend (optional):**
```env
BACKEND_HOST=localhost
BACKEND_PORT=8001
OLLAMA_URL=http://localhost:11434
OLLAMA_MODEL=llama3.2:1b
```

**Frontend (`frontend/.env.local`):**
```env
NEXT_PUBLIC_API_URL=http://localhost:8001
```

---

## 🐛 Troubleshooting

- **`bind: Only one usage of each socket address` on port `11434`:** Run `Stop-Process -Name "ollama app","ollama" -Force -ErrorAction SilentlyContinue`, then run `ollama serve`.
- **Ollama timeout (`504`) / slow generation on 2 GB GPUs:** Start Ollama with `$env:CUDA_VISIBLE_DEVICES="-1"` before `ollama serve`, or try a smaller model via `$env:OLLAMA_MODEL`.
- **`Can't resolve 'tailwindcss'` in Next.js dev mode:** Keep `turbopack.root` set in `frontend/next.config.mjs`, clear `frontend/.next`, and restart `npm run dev`.
- **Query returns `Abstained`:** Intentional when a question is out-of-domain, below `min_similarity = 0.42`, or references an Event ID, date, host, or entity absent from the indexed logs.
- **Changes to `.evtx` files not reflected:** Click **Rebuild Vector DB** on `/upload` (or run `initialize_vectordb.py`).
- **Duplicate evidence entries:** Avoid uploading the same `.evtx` filename into multiple `data/` category subfolders.

---

## 📄 License

MIT License
