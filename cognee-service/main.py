import os
from typing import Any, List, Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

try:
    import cognee
    from cognee.api.v1.search import SearchType

    COGNEE_AVAILABLE = True
    COGNEE_IMPORT_ERROR = None
except Exception as exc:  # pragma: no cover - optional runtime dependency
    cognee = None
    SearchType = None
    COGNEE_AVAILABLE = False
    COGNEE_IMPORT_ERROR = str(exc)


app = FastAPI(
    title="Your Companion Judge - Cognee Memory Sidecar",
    description="Optional Apache-2.0 Cognee knowledge-graph sidecar for cross-repo hackathon judging.",
    version="0.2.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ProjectDocument(BaseModel):
    team: str
    track: str = "General"
    repo_url: str
    full_name: str = ""
    demo_url: str = ""
    weighted_score: float = 0.0
    commits_inside_window: int = 0
    commits_before_window: int = 0
    created_before_hackathon: bool = False
    languages: List[str] = Field(default_factory=list)
    forensic_flags: List[str] = Field(default_factory=list)
    summary: str = ""
    strengths: List[str] = Field(default_factory=list)
    red_flags: List[str] = Field(default_factory=list)
    readme_excerpt: str = ""
    file_tree_sample: List[str] = Field(default_factory=list)


class IngestRequest(BaseModel):
    projects: List[ProjectDocument]
    dataset_name: str = "hackathon_submissions"
    llm_provider: Optional[str] = None
    llm_api_key: Optional[str] = None
    llm_model: Optional[str] = None


class QueryRequest(BaseModel):
    question: str
    dataset_name: str = "hackathon_submissions"
    search_type: str = "GRAPH_COMPLETION"
    llm_provider: Optional[str] = None
    llm_api_key: Optional[str] = None
    llm_model: Optional[str] = None


class ResetRequest(BaseModel):
    dataset_name: str = "hackathon_submissions"


def _configure_byok(provider: Optional[str], api_key: Optional[str], model: Optional[str]) -> None:
    """Configure Cognee LLM environment variables from BYOK settings if provided."""
    if api_key and api_key.strip():
        os.environ["LLM_API_KEY"] = api_key.strip()
    if provider and provider.strip() and provider != "none":
        prov = provider.strip().lower()
        os.environ["LLM_PROVIDER"] = "openai" if prov in {"custom", "openrouter", "groq", "xai"} else prov
        if model and model.strip():
            m = model.strip()
            if prov in {"gemini", "groq", "anthropic", "openrouter", "xai"} and "/" not in m:
                os.environ["LLM_MODEL"] = f"{prov}/{m}"
            else:
                os.environ["LLM_MODEL"] = m


def _format_project_doc(p: ProjectDocument) -> str:
    lines = [
        f"# Team: {p.team}",
        f"Track: {p.track}",
        f"Repository: {p.full_name or p.repo_url} ({p.repo_url})",
        f"Demo URL: {p.demo_url or 'None'}",
        f"Score: {p.weighted_score:.1f}/100",
        f"Commits Inside Window: {p.commits_inside_window} | Before Window: {p.commits_before_window}",
        f"Pre-built Before Hackathon: {'YES' if p.created_before_hackathon else 'NO'}",
        f"Languages: {', '.join(p.languages) if p.languages else 'Unknown'}",
        f"Forensic Flags: {', '.join(p.forensic_flags) if p.forensic_flags else 'None'}",
        f"Summary: {p.summary or 'No summary'}",
        f"Strengths: {'; '.join(p.strengths) if p.strengths else 'None'}",
        f"Red Flags: {'; '.join(p.red_flags) if p.red_flags else 'None'}",
        f"Sample Files: {', '.join(p.file_tree_sample[:30]) if p.file_tree_sample else 'N/A'}",
    ]
    if p.readme_excerpt:
        lines.append(f"README Excerpt:\n{p.readme_excerpt[:3000]}")
    return "\n".join(lines)


def _normalize_search_results(raw: Any) -> tuple[str, List[str]]:
    if raw is None:
        return "No results returned from Cognee.", []
    if isinstance(raw, str):
        return raw, []
    if isinstance(raw, list):
        parts: List[str] = []
        sources: List[str] = []
        for item in raw:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict):
                text = item.get("search_result") or item.get("text") or item.get("answer") or str(item)
                if isinstance(text, list):
                    parts.extend(str(x) for x in text)
                else:
                    parts.append(str(text))
                if item.get("dataset_name"):
                    sources.append(str(item["dataset_name"]))
            else:
                parts.append(str(item))
        answer = "\n\n".join(p for p in parts if p).strip()
        return answer or "No matching insights found in the graph.", sources
    return str(raw), []


@app.get("/health")
async def health() -> dict[str, Any]:
    return {
        "ok": True,
        "service": "cognee-judge-sidecar",
        "cognee_available": COGNEE_AVAILABLE,
        "import_error": COGNEE_IMPORT_ERROR,
    }


@app.post("/ingest")
async def ingest(req: IngestRequest) -> dict[str, Any]:
    if not COGNEE_AVAILABLE or cognee is None:
        raise HTTPException(
            status_code=503,
            detail=f"Cognee is not installed in this Python environment: {COGNEE_IMPORT_ERROR}",
        )
    if not req.projects:
        raise HTTPException(status_code=400, detail="No projects provided to ingest.")

    _configure_byok(req.llm_provider, req.llm_api_key, req.llm_model)
    docs = [_format_project_doc(p) for p in req.projects]

    try:
        await cognee.add(docs, dataset_name=req.dataset_name)
        await cognee.cognify(datasets=[req.dataset_name])
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Cognee ingestion failed: {exc}") from exc

    return {
        "ok": True,
        "ingested_count": len(docs),
        "dataset_name": req.dataset_name,
    }


@app.post("/query")
async def query(req: QueryRequest) -> dict[str, Any]:
    if not COGNEE_AVAILABLE or cognee is None or SearchType is None:
        raise HTTPException(
            status_code=503,
            detail=f"Cognee is not installed in this Python environment: {COGNEE_IMPORT_ERROR}",
        )
    if not req.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    _configure_byok(req.llm_provider, req.llm_api_key, req.llm_model)
    search_key = req.search_type.strip().upper()
    query_type = getattr(SearchType, search_key, SearchType.GRAPH_COMPLETION)

    try:
        raw = await cognee.search(
            query_text=req.question.strip(),
            query_type=query_type,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Cognee query failed: {exc}") from exc

    answer, sources = _normalize_search_results(raw)
    return {
        "ok": True,
        "search_type": search_key,
        "answer": answer,
        "sources": sources,
    }


@app.post("/reset")
async def reset(_: ResetRequest) -> dict[str, Any]:
    if not COGNEE_AVAILABLE or cognee is None:
        raise HTTPException(
            status_code=503,
            detail=f"Cognee is not installed in this Python environment: {COGNEE_IMPORT_ERROR}",
        )
    try:
        await cognee.prune.prune_data()
        await cognee.prune.prune_system(metadata=True)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Cognee reset failed: {exc}") from exc

    return {"ok": True, "message": "Cognee graph memory cleared."}
