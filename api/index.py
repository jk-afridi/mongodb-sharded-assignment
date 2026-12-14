"""Vercel entry point: serves the FastAPI backend as a serverless function."""
import sys
from pathlib import Path

# The backend package lives in backend/app, so make backend/ importable.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from app.main import app  # noqa: E402,F401  (Vercel looks for a variable named "app")
