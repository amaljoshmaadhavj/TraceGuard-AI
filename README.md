# TraceGuard AI - Offline Cyber Investigation Assistant

> An offline-first cyber investigation assistant powered by a local LLM (Ollama) and Retrieval-Augmented Generation (RAG). Upload Windows Event Logs (`.evtx`), parse and enrich them into structured forensic narratives, index them in FAISS, and investigate attack patterns, credential access, lateral movement, defense evasion, and timelines — completely locally without cloud APIs.

---

## 🎯 Project Goals

- **Offline-First & Private:** All parsing, embedding, vector search, and LLM inference run locally on your machine with no cloud API dependencies.
- **Forensic Log Analysis:** Parse Windows Event Logs (`.evtx`) with real `TimeCreated` timestamps, `<EventData>` + `<UserData>` extraction, SID resolution, and event enrichment.
- **Accurate Retrieval (RAG):** Dense embeddings (`all-MiniLM-L6-v2`) + exact FAISS vector search (`IndexFlatL2`) with similarity thresholding to reject out-of-scope queries.
- **Local LLM Reasoning:** Uses Ollama (`llama3.2:1b` default, configurable via `OLLAMA_MODEL`) with strict anti-hallucination prompting and low temperature (`0.1`).
- **Threat Intelligence:** Hybrid MITRE ATT&CK technique mapping across event metadata, regex extraction, and keyword inference.
- **Web Application + REST API:** Modern Next.js 16 interface backed by a FastAPI server with background indexing and live progress polling.

---

## 🏗️ Architecture & End-to-End Pipeline

```text
Evidence Files (.evtx)
        ↓
[1. EVTX Parsing] → python-evtx + XML namespace parser (<EventData> & <UserData>)
        ↓              + FILETIME timestamp normalization + SID resolution
[2. Forensic Enrichment] → DocumentBuilder + WindowsEventInterpreter narratives
        ↓                   + MITRE ATT&CK tagging + evidence_catalog.json
[3. Dense Embeddings] → sentence-transformers (all-MiniLM-L6-v2, 384-dim, CPU)
        ↓                cached to embeddings/embeddings.npy
[4. Vector Storage] → FAISS IndexFlatL2 (exact L2 search) + metadata.json
        ↓
    User Query
        ↓
[5. Query Processing] → Abbreviation expansion + intent routing (timeline vs. Q&A)
        ↓
[6. Thresholded Retrieval] → FAISS top-K search + min_similarity >= 0.42 filter
        ↓                     (instant rejection for off-topic queries)
[7. Local LLM Reasoning] → Ollama /api/generate (llama3.2:1b, temp=0.1, num_ctx=2048)
        ↓                   + strict grounding rules + deterministic fallback
Investigation Summary / Structured Timeline
```

---

## 🧠 Core Techniques Used

### 1. Data Ingestion & Preprocessing
- **Binary Log Parsing (`src/parsers/evtx_parser.py`):** Uses `python-evtx` and `xml.etree.ElementTree` with Windows Event XML namespace handling, extracting fields from both `<EventData>` and `<UserData>` (e.g., `EVT-1102` LogFileCleared).
- **Timestamp Normalization:** Parses Windows `SystemTime` strings across both `'T'` and space separators, optional `Z`/UTC offsets, and 7-digit FILETIME fractional seconds (truncated to Python microseconds) so real historical event times are preserved instead of falling back to parse time.
- **Username-First Extraction & SID Resolution (`src/utils/sid_resolver.py`):** Prefers explicit usernames (`SubjectUserName`, `TargetUserName`, `UserName`, `AccountName`) over raw SIDs and resolves well-known SIDs (`S-1-5-18` → `SYSTEM`, RID `-500` → `Administrator`, `-512` → `Domain Admins`) with an in-memory cache.
- **Forensic Event Enrichment (`src/utils/event_enrichment.py`, `src/processors/document_builder.py`):** Converts raw numeric Event IDs (e.g., `1`, `3`, `4`, `11`, `104`, `1102`, `4624`, `4625`, `4648`, `4656`, `4662`, `4663`, `4664`, `4688`, `4719`, `4720`, `4722`, `4738`, `4794`, `5136`, `5145`) into structured English narratives — crucial because dense embedding models match natural-language descriptions far better than raw XML.
- **Precomputed Catalog Materialization:** Builds `data_parsed/evidence_catalog.json` during indexing so dashboard, timeline, and statistics endpoints never re-parse `.evtx` files on every request.

### 2. Embedding Model & Similarity Search
| Component | Implementation |
|---|---|
| **Embedding Model** | `all-MiniLM-L6-v2` (`sentence-transformers`, Bi-Encoder) |
| **Vector Dimension** | `384` floating-point dimensions (`float32`) |
| **Encoding Device & Batching** | `cpu`, `batch_size=32` |
| **Embedding Cache** | `embeddings/embeddings.npy` |
| **Vector Database** | FAISS (`faiss-cpu`), persisted to `vectordb/faiss_index.bin` |
| **Index / Search Algorithm** | **`IndexFlatL2`** — exact (brute-force) L2 / Euclidean distance nearest-neighbor search (no approximation) |
| **Score Conversion** | `similarity = 1.0 / (1.0 + L2_distance)` (bounded in `(0, 1]`; smaller distance → higher similarity) |
| **Relevance Threshold** | `min_similarity = 0.42` (measured gap on dataset: off-topic `0.348–0.370` vs. forensic `0.457–0.597`) |
| **Code** | `src/embeddings/embedding_service.py`, `src/storage/faiss_store.py`, `src/rag/retriever.py` |

*(Because `all-MiniLM-L6-v2` outputs normalized unit vectors, exact L2 distance produces the same ranking as cosine similarity — only the numeric scale differs.)*

### 3. RAG & Investigation Techniques
- **Retrieval-Augmented Generation (RAG) (`src/rag/pipeline.py`):** Grounds every LLM response strictly in retrieved forensic records instead of model memory.
- **Out-of-Scope Rejection:** Queries whose top FAISS matches fall below `min_similarity = 0.42` return immediately without calling Ollama (prevents hallucinated answers on unrelated questions like `"Who is Virat Kohli?"` and avoids wasted inference time).
- **Query Normalization / Abbreviation Expansion (`src/investigation/analyzer.py`):** Expands forensic acronyms (`LSASS`, `SMB`, `RDP`, `WMI`, `UAC`, `ACE`, `SID`, `GUID`) before retrieval to improve semantic recall.
- **Intent Routing (Query Classification):** `_detect_timeline_query()` detects chronology keywords (`timeline`, `sequence`, `order`, `when did`, etc.) and routes to a structured timeline view; all other queries route to analytical RAG Q&A.
- **Hybrid MITRE ATT&CK Mapping:** Combines metadata lookup, regex pattern extraction (`T\d{4}`), and keyword-based inference.
- **Evidence Reuse:** Passes already-retrieved evidence from `debug_evidence()` into `answer_query()` so embedding + FAISS search runs only once per query.

### 4. LLM Prompting & Reliability
- **Offline Local Inference (`src/rag/llm_client.py`):** Calls Ollama's local REST API (`http://localhost:11434/api/generate`) with `llama3.2:1b` by default (override via `OLLAMA_MODEL` env var).
- **Anti-Hallucination Prompt Engineering:**
  - Explicit grounding rules: use only verbatim Event IDs, timestamps, hosts, users, and severities; never speculate on attacker intent.
  - **Clean Context Headers:** Uses `[EVIDENCE 1]`, `[EVIDENCE 2]`, etc. without exposing `Relevance: XX%` inside the prompt so the LLM cannot mistake similarity scores for Event IDs or MITRE IDs.
  - **Low Temperature:** `temperature = 0.1` for deterministic, factual responses.
  - **Controlled Context & Output Length:** `num_ctx = 2048`, `num_predict = 650` (passed inside Ollama's `options` object) to manage RAM/VRAM and prevent mid-sentence truncation.
  - **Warm Keep-Alive:** `keep_alive = "10m"` keeps the model loaded between queries.
- **Multi-Factor Confidence Scoring:** Weighted score combining evidence count (`25%`), average similarity (`40%`), score consistency/variance (`20%`), and minimum quality threshold (`15%`).
- **Deterministic Fallback Summarization:** If Ollama fails or times out during a timeline query, `backend/routes/query.py` generates a factual summary directly from structured event metadata.

### 5. Backend & System Design
- **FastAPI + Pydantic (`backend/`):** Typed REST API with automatic OpenAPI/Swagger docs at `/docs`.
- **Lazy Initialization:** Loads PyTorch, `sentence-transformers`, and FAISS only on the first investigation query (fast server startup).
- **Background Worker Thread + Live Polling:** `POST /api/processing/run` executes `initialize_vectordb()` in a daemon thread while the UI polls `GET /api/processing/status` every `1.5s` for real stage/progress updates.
- **`mtime`-Based In-Memory Caching (`backend/routes/stats.py`):** Caches parsed `evidence_catalog.json` summaries and invalidates automatically when the file's modification time changes or disappears.
- **Cache Coherency on Rebuild:** Rebuilding the vector DB clears both the stats cache and the cached `InvestigationAnalyzer` (plus old session query history) so updated evidence is served immediately without restarting.
- **Security & Error Hygiene:**
  - Path-traversal protection on `DELETE /api/files/{file_id}` (`os.path.basename` + `os.path.commonpath`).
  - File-extension validation (`.evtx`, `.pcap`) and CORS allowlist (`http://localhost:3000`).
  - Unique composite disk IDs (`category/filename`) to prevent React key collisions across categories.
  - Accurate HTTP status codes (`400` validation, `404` missing, `503` Ollama unreachable, `504` LLM timeout).

### 6. Frontend & DevOps
- **Next.js 16 (App Router + Turbopack) + React 19 + TypeScript + Tailwind CSS v4** with explicit `turbopack.root` configuration in `frontend/next.config.mjs`.
- **Full-Viewport Split Chat UI (`/investigation`):** Flush beside the sidebar with a pinned bottom composer, scrollable compact artifacts list, quick-prompt chips, and thin custom scrollbars.
- **Safe Custom Markdown Rendering:** `FormattedMessage` parses `**bold**` headings/text, inline `` `code` ``, bullet lists, and numbered lists directly into React elements (no `dangerouslySetInnerHTML` / XSS risk).
- **Live Data Only (No Mock Metrics):** Landing page (`HomeStats`), Monitor (`/dashboard`), Timeline (`/timeline`), and Forensic Metrics (`/statistics`) display live values from the backend API (no hardcoded placeholder statistics).
- **Recharts Visualizations:** Category distribution and severity charts with entrance animations disabled (`isAnimationActive={false}`) for instant rendering.
- **Containerization:** Multi-service `docker-compose.yml` (`frontend`, `backend`, `ollama`) on a shared bridge network with mounted volumes.

---

## 📁 Project Structure

```text
TraceGuard AI/
├── backend/                  # FastAPI REST API
│   ├── app.py                # Main FastAPI app (supports root or backend/ launch)
│   ├── models.py             # Pydantic schemas
│   ├── requirements.txt      # Python dependencies
│   └── routes/
│       ├── files.py          # Upload, list (?include_existing=true), delete
│       ├── query.py          # RAG queries, timeline routing, history, suggestions
│       ├── stats.py          # mtime-cached statistics & timeline endpoints
│       └── processing.py     # Background parse/embed/index runner, status, logs
├── frontend/                 # Next.js 16 React web interface
│   ├── app/
│   │   ├── page.tsx          # Overview / landing page (live HomeStats)
│   │   ├── dashboard/        # Monitor (events, charts, severity, recent files)
│   │   ├── upload/           # Evidence Ingestion + Build Vector DB controls
│   │   ├── investigation/    # Analysis Lab (full-viewport RAG chat UI)
│   │   ├── timeline/         # Chronological evidence timeline
│   │   └── statistics/       # Forensic Metrics & MITRE ATT&CK breakdown
│   ├── components/           # Layout (sidebar, mobile-nav), timeline-view, UI kit
│   ├── hooks/                # useFiles, useQuery, useStats
│   ├── lib/                  # api.ts (API_BASE_URL), utils.ts
│   ├── next.config.mjs       # turbopack.root configured for frontend/
│   └── .env.local            # NEXT_PUBLIC_API_URL=http://localhost:8001
├── src/                      # Core forensic & RAG engine
│   ├── config.py             # Config loader (with env/default fallback)
│   ├── parsers/              # EVTX parser & data models
│   ├── processors/           # DocumentBuilder, chunking, evidence aggregation
│   ├── embeddings/           # SentenceTransformer embedding service
│   ├── storage/              # FAISS IndexFlatL2 store
│   ├── rag/                  # Retriever, RAGPipeline, OllamaClient
│   ├── investigation/        # InvestigationAnalyzer, MITREMapper
│   └── utils/                # SIDResolver, WindowsEventInterpreter, logger, helpers
├── data/                     # Evidence files by category (gitignored)
│   ├── credential_access/
│   ├── execution/
│   ├── lateral_movement/
│   └── network_logs/
├── data_parsed/              # evidence_catalog.json (gitignored)
├── embeddings/               # embeddings.npy cache (gitignored)
├── vectordb/                 # faiss_index.bin, documents.txt, metadata.json (gitignored)
├── logs/                     # traceguard.log (gitignored)
├── initialize_vectordb.py    # CLI pipeline runner (parse → embed → FAISS → catalog)
├── docker-compose.yml        # Multi-service Docker orchestration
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

### One-Time Dependency Setup
```powershell
# Backend virtual environment
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Frontend dependencies
cd ..\frontend
npm install
```

### Start Services (3 Terminals)

**Terminal 1 — Ollama (Local LLM Server)**
```powershell
# If Ollama's Windows tray app is running in the background, quit it first
# (or stop it with: Stop-Process -Name "ollama app","ollama" -Force -ErrorAction SilentlyContinue)

# Start Ollama in your terminal (use CPU mode on low-VRAM GPUs like 2GB MX550):
$env:CUDA_VISIBLE_DEVICES="-1"
ollama serve
```
*(Optional: preload/test the model in another shell with `ollama run llama3.2:1b`. Press `Ctrl+C` in Terminal 1 when finished so nothing remains running in the background.)*

**Terminal 2 — FastAPI Backend (`http://localhost:8001`)**
```powershell
cd "c:\Users\admin\Projects\TraceGuard AI\backend"
.\venv\Scripts\Activate.ps1
python app.py
```
*(Optional: switch model with `$env:OLLAMA_MODEL="qwen2.5:1.5b-instruct"` before running `python app.py`.)*

**Terminal 3 — Next.js Frontend (`http://localhost:3000`)**
```powershell
cd "c:\Users\admin\Projects\TraceGuard AI\frontend"
npm run build
npm start
```
*(For live UI development with hot reload, use `npm run dev` instead. Production mode `npm run build && npm start` gives instant page-to-page navigation.)*

### End-to-End Investigation Workflow
1. Open **`http://localhost:3000`**.
2. Go to **Evidence Ingestion (`/upload`)**, select `.evtx` file(s) and a category, and click **Upload Evidence**.
   *(Each batch uploads to the selected category — upload separate batches for different categories.)*
3. Click **Build Vector DB** in the **Parse, Embed & Index** panel and wait until progress reaches `100%`.
   *(CLI alternative: `.\backend\venv\Scripts\python.exe initialize_vectordb.py` — always rebuild after adding or deleting evidence.)*
4. Inspect **Monitor (`/dashboard`)**, **Evidence Timeline (`/timeline`)**, and **Forensic Metrics (`/statistics`)**.
5. Open **Analysis Lab (`/investigation`)** and ask questions such as:
   - `"Summarize the attack timeline"`
   - `"What credential dumping activity occurred?"`
   - `"Was lateral movement detected?"`
   - `"What suspicious processes executed?"`
   - `"Which MITRE ATT&CK techniques were used?"`

---

## 🐳 Alternative: Docker Compose

```powershell
docker compose up --build
```
Pull the LLM inside the Ollama container (first time):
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
| `GET` | `/` | Basic API status |
| `GET` | `/api/health` | Health check |
| `POST` | `/api/files/upload` | Upload `.evtx` or `.pcap` file with category & notes |
| `GET` | `/api/files/` | List session-uploaded files (`?include_existing=true` includes files on disk in `data/`) |
| `DELETE` | `/api/files/{file_id}` | Delete uploaded file (with path-traversal protection) |
| `POST` | `/api/processing/run` | Run parse → embed → FAISS → catalog pipeline in background |
| `GET` | `/api/processing/status` | Live pipeline stage, progress, and `vectordb_ready` status |
| `GET` | `/api/processing/logs` | Recent pipeline log lines |
| `GET` | `/api/stats/` | `mtime`-cached event counts, categories, severity, and techniques |
| `GET` | `/api/stats/timeline` | `mtime`-cached chronological timeline preview |
| `POST` | `/api/query/` | Submit RAG investigation or timeline query |
| `GET` | `/api/query/suggestions` | Example investigation queries |
| `GET` | `/api/query/history` | Session query history |

Interactive API docs: **`http://localhost:8001/docs`**

---

## ⚙️ Environment Variables

**Backend (optional overrides):**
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

- **`listen tcp 127.0.0.1:11434: bind: Only one usage...`:** Ollama's background tray app is already running. Stop it with `Stop-Process -Name "ollama app","ollama" -Force -ErrorAction SilentlyContinue`, then run `ollama serve`.
- **Ollama request timeout (`504`) / slow generation on 2 GB GPUs (e.g., MX550):** Run Ollama in CPU mode (`$env:CUDA_VISIBLE_DEVICES="-1"` before `ollama serve`) or try a smaller model (`$env:OLLAMA_MODEL="qwen2.5:1.5b-instruct"`).
- **`Can't resolve 'tailwindcss'` in Next.js dev mode:** Ensure `turbopack.root` is set in `frontend/next.config.mjs` (already configured), clear `frontend/.next`, and restart `npm run dev`.
- **Out-of-scope query returns no evidence:** Intentional — `min_similarity = 0.42` filters unrelated queries before calling Ollama.
- **New/deleted `.evtx` files not appearing in answers:** Rebuild the vector DB via **Build Vector DB** on `/upload` or `python initialize_vectordb.py`.
- **Duplicate artifact warnings:** Ensure the same `.evtx` file isn't uploaded into two different `data/` category folders.

---

## 📄 License

MIT License — see LICENSE file for details.
