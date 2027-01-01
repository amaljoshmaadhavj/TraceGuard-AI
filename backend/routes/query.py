"""
Investigation query routes
"""

from fastapi import APIRouter, HTTPException
import sys
import os
import logging
import time
import json

router = APIRouter()
logger = logging.getLogger(__name__)

# Add src to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../..'))

# Global analyzer instance (lazy-loaded on first query to keep startup fast)
analyzer = None

MAX_HISTORY_ITEMS = 50
query_history = []


def _record_history(query_text: str, is_timeline: bool, confidence: float, response_time: float, techniques: list = None):
    """Record a submitted query in session history."""
    query_history.insert(0, {
        "query": query_text,
        "is_timeline": is_timeline,
        "confidence": confidence,
        "response_time": response_time,
        "techniques": techniques or [],
        "timestamp": time.time(),
    })
    if len(query_history) > MAX_HISTORY_ITEMS:
        del query_history[MAX_HISTORY_ITEMS:]


def reset_analyzer(clear_history: bool = False):
    """Reset the cached InvestigationAnalyzer so the next query reloads vectordb."""
    global analyzer
    analyzer = None
    if clear_history:
        query_history.clear()
    logger.info("InvestigationAnalyzer cache cleared")


def get_analyzer():
    """Get or create analyzer instance"""
    global analyzer
    if analyzer is None:
        try:
            from src.investigation.analyzer import InvestigationAnalyzer

            # Use absolute path to vectordb
            import pathlib
            project_root = pathlib.Path(__file__).parent.parent.parent
            vectordb_path = str(project_root / "vectordb")
            ollama_url = os.getenv("OLLAMA_URL", "http://localhost:11434")
            logger.info(f"Loading vectordb from: {vectordb_path} (Ollama: {ollama_url})")
            
            analyzer = InvestigationAnalyzer(
                vectordb_dir=vectordb_path,
                ollama_url=ollama_url
            )
        except Exception as e:
            logger.error(f"Failed to initialize analyzer: {e}", exc_info=True)
            return None
    return analyzer


@router.post("/")
async def submit_query(request: dict):
    """
    Submit an investigation query
    Returns structured timeline if query is timeline-related
    """
    try:
        start_time = time.time()
        query_text = request.get('query', '')
        top_k = request.get('top_k', 10)  # More results for timelines
        
        if not query_text:
            raise HTTPException(status_code=400, detail="Query is required")
        
        # Get analyzer
        analyzer_instance = get_analyzer()
        if not analyzer_instance:
            raise HTTPException(status_code=503, detail="System not ready - check Ollama service")
        
        # Check if this is a timeline query
        is_timeline = analyzer_instance.pipeline._detect_timeline_query(query_text)
        
        if is_timeline:
            # Guarded retrieval (out-of-domain, hybrid search, similarity threshold, entity check)
            if not analyzer_instance.pipeline.retriever or not analyzer_instance.pipeline.retriever.is_ready():
                raise HTTPException(status_code=503, detail="Vector database not ready")
            
            evidence, abstention_reason, abstention_msg = analyzer_instance.pipeline.retrieve_with_guardrails(
                query_text,
                top_k=top_k,
            )
            
            if abstention_reason or not evidence:
                return {
                    "query": query_text,
                    "is_timeline": False,
                    "response": abstention_msg or "No relevant events found for the specified timeline.",
                    "events": [],
                    "evidence": [],
                    "confidence": 0.0,
                    "techniques": [],
                    "evidence_count": 0,
                    "abstained": True,
                    "abstention_reason": abstention_reason or "low_relevance",
                    "grounded": True,
                    "grounding_score": 1.0,
                    "verification_warnings": [],
                    "response_time": time.time() - start_time
                }
            
            # Parse into structured events
            events = analyzer_instance.pipeline._parse_evidence_to_events(evidence)
            
            # Get LLM summary with strict fact-grounding and low temperature
            from src.rag.guardrails import verify_response_grounding
            summary = "Timeline analysis complete."
            grounding_warnings = []
            grounded = True
            grounding_score = 1.0
            try:
                structured_lines = []
                for idx, ev in enumerate(events, 1):
                    structured_lines.append(
                        f"{idx}. Time={ev.get('timestamp', 'N/A')} | EventID={ev.get('event_id', 'N/A')} | "
                        f"Host={ev.get('source_system', 'Unknown')} | User={ev.get('user', 'Unknown')} | "
                        f"Category={ev.get('category', 'Unknown')} | Severity={ev.get('severity', 'UNKNOWN')} | "
                        f"Details={ev.get('description', '')[:180].replace(chr(10), ' ')}"
                    )
                structured_context = "\n".join(structured_lines)

                summary_prompt = f"""You are a cybersecurity forensic analyst. Summarize ONLY the exact facts listed below in chronological order.

STRICT RULES:
- Copy exact EventID, Host, User, Timestamp, and Severity values verbatim. Do NOT change severity levels or swap hostnames between events.
- Start with item #1 (the earliest event listed). Mention all listed events briefly.
- Do NOT speculate about attacker intent, "sophisticated attacks", "stolen credentials", or unstated outcomes.
- Write 3-4 concise factual sentences.

CHRONOLOGICAL EVENTS:
{structured_context}

FACTUAL SUMMARY:"""
                summary = analyzer_instance.pipeline.llm_client.generate(summary_prompt, temperature=0.1)
                
                # Check if response is an error message (LLM client returns error strings instead of raising)
                if summary.startswith("Error:"):
                    logger.warning(f"LLM returned error: {summary}")
                    raise Exception(summary)

                grounding = verify_response_grounding(summary, evidence)
                grounded = grounding.grounded
                grounding_score = grounding.grounding_score
                grounding_warnings = grounding.warnings
            except Exception as e:
                logger.warning(f"LLM request failed ({type(e).__name__}), using fallback summary: {e}")
                if events:
                    # Generate intelligent fallback summary from event data
                    categories = set(e['category'] for e in events if e.get('category'))
                    techniques = set()
                    for e in events:
                        if e.get('mitre_techniques'):
                            techniques.update(e['mitre_techniques'])
                    
                    cat_str = ', '.join(sorted(categories))
                    tech_str = ', '.join(sorted(techniques)) if techniques else 'none explicitly mapped'
                    
                    # Get time range from events
                    timestamps = [e['timestamp'] for e in events if e.get('timestamp')]
                    if timestamps:
                        time_range = f"{min(timestamps)} to {max(timestamps)}"
                    else:
                        time_range = "unknown time range"
                    
                    summary = f"Timeline spans {len(events)} events ({time_range}). " \
                              f"Detected activities include: {cat_str}. MITRE techniques: {tech_str}."
                else:
                    summary = "No events to summarize."
            
            # Extract date range
            timestamps = [e['timestamp'] for e in events if e['timestamp'] != 'N/A']
            date_range = {
                "start": min(timestamps) if timestamps else "",
                "end": max(timestamps) if timestamps else ""
            }
            
            response_time = time.time() - start_time
            confidence = analyzer_instance._calculate_confidence(evidence)
            if not grounded:
                confidence = round(confidence * max(0.3, grounding_score), 3)
            _record_history(query_text, True, confidence, response_time)
            
            # Return structured timeline
            return {
                "query": query_text,
                "is_timeline": True,
                "events": events,
                "summary": summary,
                "total_events": len(events),
                "date_range": date_range,
                "confidence": confidence,
                "abstained": False,
                "abstention_reason": None,
                "grounded": grounded,
                "grounding_score": grounding_score,
                "verification_warnings": grounding_warnings,
                "response_time": response_time
            }
        else:
            # Regular query
            result = analyzer_instance.analyze(query_text)
            
            response_time = time.time() - start_time
            techniques = result.techniques if result.techniques else []
            _record_history(query_text, False, result.confidence, response_time, techniques)
            
            # Format response
            return {
                "query": query_text,
                "is_timeline": False,
                "response": result.response,
                "evidence": [],
                "confidence": result.confidence,
                "techniques": techniques,
                "response_time": response_time,
                "evidence_count": result.evidence_count,
                "abstained": result.abstained,
                "abstention_reason": result.abstention_reason,
                "grounded": result.grounded,
                "grounding_score": result.grounding_score,
                "verification_warnings": result.verification_warnings,
            }
    
    except HTTPException:
        raise
    except TimeoutError as e:
        logger.error(f"Query timeout: {e}")
        raise HTTPException(status_code=504, detail=f"{e}. Try a shorter question or check Ollama performance.")
    except ConnectionError as e:
        logger.error(f"Ollama connection error: {e}")
        raise HTTPException(status_code=503, detail=f"{e}. Make sure 'ollama serve' is running.")
    except Exception as e:
        logger.error(f"Query error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/suggestions")
async def get_query_suggestions():
    """
    Get example query suggestions
    """
    suggestions = [
        "What credential dumping activity was detected?",
        "Was lateral movement detected?",
        "What suspicious processes executed?",
        "Show the attack timeline",
        "Which MITRE ATT&CK techniques were used?",
        "What events occurred on the system?",
        "Show high severity events"
    ]
    
    return {"suggestions": suggestions}


@router.get("/history")
async def get_query_history():
    """
    Get query history
    """
    return {"history": query_history}
