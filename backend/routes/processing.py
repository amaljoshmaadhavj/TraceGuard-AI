"""
File processing routes
"""

from fastapi import APIRouter, HTTPException
import sys
import os
import logging
import threading
from datetime import datetime
from pathlib import Path

router = APIRouter()
logger = logging.getLogger(__name__)

# Get project root directory
PROJECT_ROOT = Path(__file__).parent.parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

# Live pipeline state
_pipeline_lock = threading.Lock()
_pipeline_state = {
    "is_running": False,
    "status": "idle",
    "stage": 0,
    "progress": 0,
    "message": "",
    "error": None,
}
_pipeline_logs = []

STAGE_NAMES = {
    0: "Upload Evidence",
    1: "Parse Evidence",
    2: "Build Embeddings",
    3: "Vector Database",
}


def _append_log(line: str):
    timestamp = datetime.now().strftime("%H:%M:%S")
    entry = f"[{timestamp}] {line}\n"
    _pipeline_logs.append(entry)
    if len(_pipeline_logs) > 200:
        del _pipeline_logs[:-200]
    try:
        log_dir = PROJECT_ROOT / "logs"
        log_dir.mkdir(parents=True, exist_ok=True)
        with open(log_dir / "traceguard.log", "a", encoding="utf-8") as f:
            f.write(entry)
    except Exception:
        pass


def _count_evidence_files():
    data_dir = PROJECT_ROOT / "data"
    file_count = 0
    category_info = {}
    if data_dir.exists():
        for category_dir in data_dir.iterdir():
            if category_dir.is_dir():
                files = list(category_dir.glob('*.evtx')) + list(category_dir.glob('*.pcap'))
                file_count += len(files)
                category_info[category_dir.name] = len(files)
    return file_count, category_info


def _run_pipeline_worker():
    def progress_cb(stage: int, status: str, progress: int, message: str):
        with _pipeline_lock:
            _pipeline_state["stage"] = stage
            _pipeline_state["status"] = status
            _pipeline_state["progress"] = progress
            _pipeline_state["message"] = message
        _append_log(message)

    try:
        from initialize_vectordb import initialize_vectordb
        success = initialize_vectordb(base_dir=str(PROJECT_ROOT), progress_callback=progress_cb)

        # Refresh cached stats and analyzer so UI reflects the newly indexed evidence immediately
        try:
            from backend.routes import stats as stats_route, query as query_route
        except ImportError:
            from routes import stats as stats_route, query as query_route

        stats_route.clear_catalog_cache()
        query_route.reset_analyzer(clear_history=True)

        with _pipeline_lock:
            _pipeline_state["is_running"] = False
            if success:
                _pipeline_state["status"] = "complete"
                _pipeline_state["stage"] = 3
                _pipeline_state["progress"] = 100
                _pipeline_state["error"] = None
            else:
                _pipeline_state["status"] = "error"
                _pipeline_state["error"] = _pipeline_state["message"] or "Indexing failed."
    except Exception as e:
        logger.error(f"Pipeline execution error: {e}", exc_info=True)
        _append_log(f"ERROR: {e}")
        with _pipeline_lock:
            _pipeline_state["is_running"] = False
            _pipeline_state["status"] = "error"
            _pipeline_state["error"] = str(e)
            _pipeline_state["message"] = f"Error: {e}"


@router.get("/status")
async def get_processing_status():
    """
    Get current processing status with detailed information.
    """
    try:
        vectordb_dir = PROJECT_ROOT / "vectordb"
        embeddings_dir = PROJECT_ROOT / "embeddings"
        data_parsed_dir = PROJECT_ROOT / "data_parsed"
        vectordb_ready = vectordb_dir.exists() and (vectordb_dir / "faiss_index.bin").exists()

        file_count, category_info = _count_evidence_files()

        with _pipeline_lock:
            if _pipeline_state["is_running"]:
                return {
                    "is_running": True,
                    "status": "processing",
                    "stage": _pipeline_state["stage"],
                    "stage_name": STAGE_NAMES.get(_pipeline_state["stage"], "Processing"),
                    "progress": _pipeline_state["progress"],
                    "message": _pipeline_state["message"],
                    "error": None,
                    "file_count": file_count,
                    "categories": category_info,
                    "vectordb_ready": vectordb_ready,
                }
            if _pipeline_state["status"] == "error" and _pipeline_state["error"]:
                return {
                    "is_running": False,
                    "status": "error",
                    "stage": _pipeline_state["stage"],
                    "stage_name": STAGE_NAMES.get(_pipeline_state["stage"], "Error"),
                    "progress": _pipeline_state["progress"],
                    "message": _pipeline_state["message"],
                    "error": _pipeline_state["error"],
                    "file_count": file_count,
                    "categories": category_info,
                    "vectordb_ready": vectordb_ready,
                }

        # Determine pipeline status from disk
        if vectordb_ready:
            status = "complete"
            stage = 3
            progress = 100
            message = "Vector database ready. You can start investigating."
        elif embeddings_dir.exists() and (embeddings_dir / "embeddings.npy").exists():
            status = "processing"
            stage = 3
            progress = 75
            message = "Building FAISS index from embeddings..."
        elif data_parsed_dir.exists() and list(data_parsed_dir.glob('*.json')):
            status = "processing"
            stage = 2
            progress = 50
            message = "Generating embeddings from parsed documents..."
        elif file_count > 0:
            status = "ready"
            stage = 1
            progress = 25
            message = f"{file_count} evidence file(s) ready. Click Build Vector DB to parse, embed, and index."
        else:
            status = "pending"
            stage = 0
            progress = 0
            message = "No evidence files uploaded. Upload .evtx files to begin."

        return {
            "is_running": False,
            "status": status,
            "stage": stage,
            "stage_name": STAGE_NAMES.get(stage, "Unknown"),
            "progress": progress,
            "message": message,
            "error": None,
            "file_count": file_count,
            "categories": category_info,
            "vectordb_ready": vectordb_ready,
        }

    except Exception as e:
        logger.error(f"Status check error: {e}")
        return {
            "is_running": False,
            "status": "error",
            "stage": 0,
            "message": f"Error checking status: {str(e)}",
            "error": str(e),
            "progress": 0,
            "vectordb_ready": False,
        }


@router.post("/run")
async def run_processing_pipeline():
    """
    Start parsing, embedding, and FAISS vector DB indexing in the background.
    """
    file_count, _ = _count_evidence_files()
    if file_count == 0:
        raise HTTPException(status_code=400, detail="No evidence files found in data/. Upload .evtx files first.")

    with _pipeline_lock:
        if _pipeline_state["is_running"]:
            return {
                "started": False,
                "message": "Processing pipeline is already running.",
                "status": "processing",
            }
        _pipeline_state["is_running"] = True
        _pipeline_state["status"] = "processing"
        _pipeline_state["stage"] = 1
        _pipeline_state["progress"] = 5
        _pipeline_state["message"] = "Starting parse, embed, and index pipeline..."
        _pipeline_state["error"] = None

    _append_log(f"Starting pipeline for {file_count} file(s)...")
    thread = threading.Thread(target=_run_pipeline_worker, daemon=True)
    thread.start()

    return {
        "started": True,
        "message": f"Processing started for {file_count} file(s).",
        "status": "processing",
    }


@router.get("/logs")
async def get_processing_logs():
    """
    Get processing logs
    """
    try:
        if _pipeline_logs:
            return {"logs": _pipeline_logs[-50:]}

        log_path = PROJECT_ROOT / "logs" / "traceguard.log"
        if log_path.exists():
            with open(log_path, 'r', errors='ignore') as f:
                return {"logs": f.readlines()[-50:]}

        return {"logs": []}

    except Exception as e:
        logger.error(f"Logs error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
