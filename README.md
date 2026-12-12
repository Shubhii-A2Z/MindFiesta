# MindFiesta

Ask questions about YouTube transcripts and get answers grounded in the source
content. This project combines semantic retrieval with an LLM and supports
asynchronous document ingestion with Temporal.

## Demo

<p align="center">
  <a href="https://www.youtube.com/watch?v=zAAi-Ez5HYM" target="_blank">
    <img
      src="https://img.youtube.com/vi/zAAi-Ez5HYM/maxresdefault.jpg"
      alt="MindFiesta - AI-Powered YouTube Transcript RAG Application Demo"
      width="800"
      style="max-width: 100%; height: auto; border-radius: 12px;"
    />
  </a>
</p>

<p align="center">
  <b>▶ Watch MindFiesta Demo on YouTube</b>
</p>

## Screenshots

### Application

<p align="center">   <img     src="https://github.com/user-attachments/assets/5cc5d59d-7047-43f8-bbe6-326220ee4720"     alt="MindFiesta Application"     width="800"   /> </p>

### Temporal workflow monitoring

<p align="center">
  <img
    src="https://github.com/user-attachments/assets/f4f9646a-3a2f-44f6-895c-f98c49bc9f74"
    alt="Temporal Workflow Monitoring Dashboard"
    width="800"
  />
</p>

## Highlights

- Ingest CSV transcripts, split their text into chunks, and create semantic
  embeddings for retrieval.
- Ask natural-language questions and receive answers grounded in retrieved
  transcript passages, with source metadata.
- Process upload batches asynchronously using Temporal workflows, with workflow
  status and per-file progress.
- Store and retrieve vectors with Qdrant; configure the embedding and chat
  models independently.
- Expose health, upload, ingestion-status, and query endpoints through FastAPI.

For the included 30-row sample transcript, a local validation indexed 30 chunks
and returned four source passages for a question about the transcript.

## Technology

| Area | Technologies |
| --- | --- |
| API | Python 3.13, FastAPI, Pydantic |
| RAG pipeline | LangChain, Google Gemini embeddings, Groq chat model |
| Vector search | Qdrant |
| Asynchronous processing | Temporal workflows and worker |
| Frontend | React, TypeScript, Vite |
| Local services | Docker Compose |

## Architecture

```mermaid
flowchart LR
    Browser[React + TypeScript UI] -->|Upload and query| API[FastAPI]
    API -->|Start batch| Temporal[Temporal server]
    Worker[Temporal worker] -->|Poll workflow queue| Temporal
    Worker -->|Parse, chunk, embed| Gemini[Google Gemini embeddings]
    Worker -->|Index chunks| Qdrant[(Qdrant)]
    API -->|Retrieve relevant chunks| Qdrant
    API -->|Generate grounded answer| Groq[Groq chat model]
    Groq --> API
    API -->|Answer and sources| Browser
```

## Run locally

### Prerequisites

- Python 3.13
- Docker Desktop with Docker Compose
- Node.js and npm (for the frontend)
- API keys for Groq and Google Gemini

### Configure environment

Copy `.env.example` to `.env` and set:

```env
GROQ_API_KEY=your-groq-api-key
GOOGLE_API_KEY=your-google-api-key
```

The Groq key is used for chat completions. The Google key is used by the
configured Gemini embedding model.

### Start the backend and supporting services

From the repository root:

```powershell
docker compose --profile app up --build
```

This starts the FastAPI service, Temporal worker, Qdrant, and Temporal services.

| Service | URL |
| --- | --- |
| API | <http://localhost:8000> |
| Swagger UI | <http://localhost:8000/docs> |
| Temporal UI | <http://localhost:8080> |
| Qdrant dashboard | <http://localhost:6333/dashboard> |

### Start the frontend

In another terminal:

```powershell
cd frontend
npm install
npm run dev
```

The frontend is served at <http://localhost:5173>. To use a different backend
URL, set `VITE_API_BASE_URL` in `frontend/.env.local`.

## API endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Check API health |
| `POST` | `/documents/upload` | Upload one or more CSV files for indexing |
| `GET` | `/documents/ingestion/{workflow_id}` | Check asynchronous ingestion progress |
| `POST` | `/query/` | Ask a question; optionally include retrieved sources |

## Configuration

See `.env.example` for model, Qdrant, Temporal, ingestion, and upload settings.
The default upload limit is 10 files per request. Docker Compose configures the
API to use Temporal ingestion; the worker must be running on the configured
Temporal task queue for asynchronous jobs to complete.
