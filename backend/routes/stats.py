"""
Statistics routes
"""

from fastapi import APIRouter, HTTPException
import sys
import os
import json
import logging
from pathlib import Path

router = APIRouter()
logger = logging.getLogger(__name__)

# Add src to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../..'))

# Get project root directory
PROJECT_ROOT = Path(__file__).parent.parent.parent
DATA_PARSED_DIR = PROJECT_ROOT / "data_parsed"

# In-memory cache keyed by evidence_catalog.json mtime so stats/timeline respond in <1ms
_catalog_cache = {
    "mtime": None,
    "stats": None,
    "timeline": None,
}

TECH_NAMES = {
    'T1003': 'OS Credential Dumping',
    'T1021': 'Remote Services',
    'T1059': 'Command and Scripting Interpreter',
    'T1078': 'Valid Accounts',
    'T1570': 'Lateral Tool Transfer',
    'T1562': 'Impair Defenses',
    'T1036': 'Masquerading',
    'T1566': 'Phishing',
    'T1189': 'Drive-by Compromise',
    'T1005': 'Data from Local System',
}


def clear_catalog_cache():
    """Clear the cached catalog summaries."""
    _catalog_cache["mtime"] = None
    _catalog_cache["stats"] = None
    _catalog_cache["timeline"] = None


def _load_catalog_summaries():
    """Load and cache summarized stats and timeline from evidence_catalog.json."""
    catalog_path = DATA_PARSED_DIR / "evidence_catalog.json"

    if not catalog_path.exists():
        clear_catalog_cache()
        logger.warning("Evidence catalog not found. Run initialize_vectordb.py first.")
        empty_stats = {
            "total_events": 0,
            "total_files": 0,
            "total_techniques": 0,
            "events_by_category": {},
            "severity_distribution": {"critical": 0, "high": 0, "medium": 0, "low": 0},
            "techniques_list": [],
        }
        return empty_stats, {"timeline": []}

    mtime = catalog_path.stat().st_mtime
    if _catalog_cache["mtime"] == mtime and _catalog_cache["stats"] is not None:
        return _catalog_cache["stats"], _catalog_cache["timeline"]

    with open(catalog_path, 'r', encoding='utf-8') as f:
        catalog = json.load(f)

    evidence = catalog.get('evidence', {})
    events_by_category = {
        category: (len(events) if isinstance(events, list) else 0)
        for category, events in evidence.items()
    }

    severity_distribution = catalog.get('severity_distribution', {
        'critical': 0,
        'high': 0,
        'medium': 0,
        'low': 0,
    })

    techniques_list = [
        f"{tech_id} - {TECH_NAMES.get(tech_id, f'Technique {tech_id}')}"
        for tech_id, _count in catalog.get('top_techniques', [])
    ]

    stats_payload = {
        "total_events": catalog.get('total_events', 0),
        "total_files": catalog.get('total_files', 0),
        "total_techniques": len(techniques_list),
        "events_by_category": events_by_category,
        "severity_distribution": severity_distribution,
        "techniques_list": techniques_list,
    }

    timeline = []
    for category, events in evidence.items():
        if isinstance(events, list):
            for event in events[:5]:
                timeline.append({
                    "timestamp": event.get('timestamp', ''),
                    "category": category,
                    "description": event.get('description', ''),
                    "severity": event.get('severity', 'unknown'),
                })
    timeline.sort(key=lambda x: x['timestamp'], reverse=True)
    timeline_payload = {"timeline": timeline[:20]}

    _catalog_cache["mtime"] = mtime
    _catalog_cache["stats"] = stats_payload
    _catalog_cache["timeline"] = timeline_payload

    return stats_payload, timeline_payload


@router.get("/")
async def get_statistics():
    """
    Get system statistics from cached evidence catalog
    """
    try:
        stats_payload, _ = _load_catalog_summaries()
        return stats_payload
    except Exception as e:
        logger.error(f"Statistics error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/timeline")
async def get_timeline():
    """
    Get event timeline from cached evidence catalog
    """
    try:
        _, timeline_payload = _load_catalog_summaries()
        return timeline_payload
    except Exception as e:
        logger.error(f"Timeline error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
