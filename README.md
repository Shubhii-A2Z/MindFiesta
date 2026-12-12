# Youtube Transcript RAG

## Run the API and Temporal worker with Docker Compose

1. Copy `.env.example` to `.env` and set `GOOGLE_API_KEY`.
2. Start the application profile, which includes the API and the Temporal worker:

   ```powershell
   docker compose --profile app up --build
   ```

The API is available at `http://localhost:8000` and its interactive docs are at
`http://localhost:8000/docs`. Run the frontend from `frontend/` with `npm install`
and `npm run dev`. The Compose API is configured to use Temporal ingestion; the
worker polls the same task queue as the API.