# MindFiesta frontend

React and TypeScript interface for the FastAPI RAG service in this repository.

## Run locally

```powershell
cd frontend
npm install
npm run dev
```

By default, the app calls the backend at `http://localhost:8000`. Copy `.env.example` to `.env.local` to override `VITE_API_BASE_URL`. Set `VITE_MAX_FILES_PER_UPLOAD` to the same limit as the backend's `MAX_FILES_PER_UPLOAD` setting.

The frontend uses `GET /health`, `POST /documents/upload`, `GET /documents/ingestion/{workflow_id}`, and `POST /query/`. It supports CSV uploads, matching the document loader currently enabled by the backend. The library lists uploads made during the current page session; the backend does not currently expose a document-list endpoint.
