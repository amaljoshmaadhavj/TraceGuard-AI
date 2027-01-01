"""
Settings/configuration routes
"""

from fastapi import APIRouter, HTTPException
import os
import logging

router = APIRouter()
logger = logging.getLogger(__name__)


# Runtime settings store initialized from environment defaults
_runtime_settings = {
    "ollama_endpoint": os.getenv("OLLAMA_URL", "http://localhost:11434"),
    "llm_model": os.getenv("OLLAMA_MODEL", "llama3.2:1b"),
    "embedding_model": "all-MiniLM-L6-v2",
    "top_k": 5,
    "temperature": 0.7,
    "data_dir": "./data",
    "vectordb_dir": "./vectordb"
}

ALLOWED_SETTING_KEYS = set(_runtime_settings.keys())


@router.get("/")
async def get_settings():
    """
    Get current settings
    """
    try:
        return dict(_runtime_settings)
    
    except Exception as e:
        logger.error(f"Settings fetch error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/")
async def update_settings(settings: dict):
    """
    Update runtime settings
    """
    try:
        unknown_keys = [k for k in settings.keys() if k not in ALLOWED_SETTING_KEYS]
        if unknown_keys:
            raise HTTPException(
                status_code=400,
                detail=f"Unknown settings keys: {', '.join(unknown_keys)}"
            )

        if "top_k" in settings:
            top_k = settings["top_k"]
            if not isinstance(top_k, int) or top_k < 1 or top_k > 100:
                raise HTTPException(status_code=400, detail="top_k must be an integer between 1 and 100")

        if "temperature" in settings:
            temp = settings["temperature"]
            if not isinstance(temp, (int, float)) or temp < 0 or temp > 2:
                raise HTTPException(status_code=400, detail="temperature must be a number between 0 and 2")

        _runtime_settings.update(settings)
        
        return {
            "success": True,
            "message": "Settings updated successfully",
            "settings": dict(_runtime_settings)
        }
    
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Settings update error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
