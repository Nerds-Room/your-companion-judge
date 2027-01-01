# Cognee Memory Sidecar (Optional v2 Add-on)

This optional Python FastAPI service powers the **Cross-Repo Memory (Cognee)** tab in **Your Companion Judge** using open-source [Cognee](https://github.com/topoteretes/cognee) (Apache-2.0).

- **No Cognee account or paid plan required** - runs 100% locally with default graph/vector stores.
- **BYOK** - uses the LLM API key you pass from the Next.js UI (or `LLM_API_KEY` in `.env`).

## Run with Python (Local)

```bash
cd cognee-service
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

## Run with Docker Compose

```bash
cd cognee-service
docker compose up --build
```

Then open **Your Companion Judge** (`http://localhost:3000`), switch to **Cross-Repo Memory (Cognee)**, and verify the sidecar URL (`http://localhost:8000`).
