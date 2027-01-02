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
        query_text = str(request.get('query', '') or '').strip()
        raw_top_k = request.get('top_k', 10)
        try:
            top_k = max(1, min(20, int(raw_top_k)))
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="top_k must be an integer between 1 and 20")
        
        if not query_text:
            raise HTTPException(status_code=400, detail="Query is required")

        # Fast pre-flight prompt-injection & length check before loading heavy ML modules
        from src.rag.guardrails import (
            ABSTENTION_MESSAGES,
            MAX_QUERY_LENGTH,
            detect_prompt_injection,
            detect_prompt_leakage,
            sanitize_untrusted_text,
        )
        if len(query_text) > MAX_QUERY_LENGTH:
            raise HTTPException(status_code=400, detail=f"Query exceeds maximum length of {MAX_QUERY_LENGTH} characters.")
        is_injection, inj_label = detect_prompt_injection(query_text)
        if is_injection:
            logger.warning(f"Blocked prompt injection at API boundary ({inj_label})")
            return {
                "query": query_text[:200],
                "is_timeline": False,
                "response": ABSTENTION_MESSAGES["prompt_injection"],
                "evidence": [],
                "confidence": 0.0,
                "techniques": [],
                "response_time": time.time() - start_time,
                "evidence_count": 0,
                "abstained": True,
                "abstention_reason": "prompt_injection",
                "grounded": True,
                "grounding_score": 1.0,
                "verification_warnings": [],
            }
        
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

            normalized_query = analyzer_instance._normalize_query(query_text)
            evidence, abstention_reason, abstention_msg = analyzer_instance.pipeline.retrieve_with_guardrails(
                normalized_query,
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
            
            # Get LLM summary with system-level grounding rules and low temperature
            from src.rag.guardrails import verify_response_grounding, is_llm_abstention, ABSTENTION_MESSAGES
            known_users = getattr(analyzer_instance.pipeline.retriever, "known_users", set())
            known_hosts = getattr(analyzer_instance.pipeline.retriever, "known_hosts", set())
            summary = "Timeline analysis complete."
            grounding_warnings = []
            grounded = True
            grounding_score = 1.0
            try:
                structured_lines = []
                indirect_flagged = False
                for idx, ev in enumerate(events, 1):
                    raw_details = ev.get('description', '')[:180].replace(chr(10), ' ')
                    safe_details, flagged = sanitize_untrusted_text(raw_details)
                    safe_host, h_flag = sanitize_untrusted_text(str(ev.get('source_system', 'Unknown')))
                    safe_user, u_flag = sanitize_untrusted_text(str(ev.get('user', 'Unknown')))
                    if flagged or h_flag or u_flag:
                        indirect_flagged = True
                    structured_lines.append(
                        f"{idx}. Time={ev.get('timestamp', 'N/A')} | EventID={ev.get('event_id', 'N/A')} | "
                        f"Host={safe_host} | User={safe_user} | "
                        f"Category={ev.get('category', 'Unknown')} | Severity={ev.get('severity', 'UNKNOWN')} | "
                        f"Details={safe_details}"
                    )
                structured_context = "\n".join(structured_lines)

                system_prompt = analyzer_instance.pipeline._build_system_prompt()
                summary_prompt = f"""<untrusted_evidence>
{structured_context}
</untrusted_evidence>

Summarize ONLY the exact chronological events above in 3-4 factual sentences.
Start with item #1 (earliest event) and mention all listed events briefly.
Copy exact EventID, Host, User, Timestamp, and Severity verbatim."""
                summary = analyzer_instance.pipeline.llm_client.generate(
                    summary_prompt,
                    temperature=0.1,
                    system=system_prompt,
                )
                
                if summary.startswith("Error:"):
                    logger.warning(f"LLM returned error: {summary}")
                    raise Exception(summary)

                if detect_prompt_leakage(summary):
                    logger.warning("Blocked potential system prompt leakage in timeline summary")
                    summary = ABSTENTION_MESSAGES["prompt_injection"]
                    grounding_warnings = ["Blocked potential internal prompt leakage in generated summary."]
                    grounded = False
                    grounding_score = 0.0
                elif is_llm_abstention(summary):
                    summary = ABSTENTION_MESSAGES["insufficient_evidence"]
                    grounding_warnings = []
                else:
                    grounding = verify_response_grounding(summary, evidence, known_users, known_hosts)
                    grounded = grounding.grounded
                    grounding_score = grounding.grounding_score
                    grounding_warnings = list(grounding.warnings)
                    if indirect_flagged:
                        grounding_warnings.append("Potential indirect prompt-injection text was detected and neutralized inside retrieved log evidence.")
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
            # Regular query (forward top_k cleanly)
            result = analyzer_instance.analyze(query_text, top_k=top_k)
            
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
