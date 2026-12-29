from datetime import datetime, timezone
import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

# Load local .env first, then fall back to repository root .env if present.
_service_dir = Path(__file__).resolve().parent.parent
load_dotenv(_service_dir / ".env")
load_dotenv(_service_dir.parent / ".env")

_raw_origins = os.getenv(
    "AI_ALLOWED_ORIGINS",
    "http://localhost:5173,http://localhost:5000",
)
allowed_origins = [origin.strip() for origin in _raw_origins.split(",") if origin.strip()]

app = FastAPI(
    title="ReClaim AI Service",
    description="Optional FastAPI microservice scaffold for future AI matching and classification.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/", tags=["meta"])
def read_root() -> dict[str, str]:
    """Return basic service metadata."""
    return {
        "service": "ReClaim AI Service",
        "status": "ready",
        "docs": "/docs",
    }


@app.get("/health", tags=["health"])
def health_check() -> dict[str, object]:
    """Report AI service liveness without loading heavy ML models."""
    return {
        "status": "ok",
        "service": "ai-service",
        "version": "0.1.0",
        "modelsLoaded": False,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
