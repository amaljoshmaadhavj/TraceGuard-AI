"""
RAG pipeline orchestration.

Combines evidence retrieval with LLM generation to answer
investigative queries with relevant forensic context.
"""

from typing import List, Dict, Optional, Tuple
import logging

from .retriever import Retriever
from .llm_client import OllamaClient
from .guardrails import (
    ABSTENTION_MESSAGES,
    check_query_domain,
    filter_context_relevance,
    is_llm_abstention,
)

logger = logging.getLogger(__name__)


class RAGPipeline:
    """
    Retrieval-Augmented Generation pipeline.
    
    Retrieves relevant evidence and generates investigation insights
    using local LLM with context from forensic data.
    """
    
    def __init__(self, 
                 vectordb_dir: str = "./vectordb",
                 ollama_url: str = "http://localhost:11434",
                 model: str = "llama3.2:1b",
                 top_k: int = 5,
                 min_similarity: float = 0.42):
        """
        Initialize RAG pipeline.
        
        Args:
            vectordb_dir: FAISS vector database directory
            ollama_url: Ollama service endpoint
            model: LLM model name
            top_k: Number of evidence documents to retrieve
            min_similarity: Minimum similarity score to treat evidence as relevant
        """
        self.top_k = top_k
        self.min_similarity = min_similarity
        
        # Initialize components
        try:
            logger.info("Initializing retriever...")
            self.retriever = Retriever(vectordb_dir)
        except Exception as e:
            logger.error(f"Failed to initialize retriever: {e}")
            self.retriever = None
        
        logger.info("Initializing LLM client...")
        self.llm_client = OllamaClient(
            base_url=ollama_url,
            model=model,
            timeout=180,
            max_tokens=650,
            num_ctx=2048
        )
    
    def is_ready(self) -> bool:
        """
        Check if pipeline is ready.
        
        Returns:
            True if both retriever and LLM are available
        """
        retriever_ok = self.retriever and self.retriever.is_ready()
        llm_ok = self.llm_client.is_available()
        
        if not retriever_ok:
            logger.warning("Retriever not ready")
        if not llm_ok:
            logger.warning("LLM service not available")
        
        return retriever_ok and llm_ok
    
    def retrieve_with_guardrails(
        self,
        query: str,
        top_k: Optional[int] = None,
    ) -> Tuple[List[Dict], Optional[str], Optional[str]]:
        """
        Full guarded retrieval pipeline:
        1. Checks vector DB readiness.
        2. Out-of-domain query detection (fast rejection without calling FAISS/Ollama).
        3. Hybrid dense + exact-entity retrieval with min_similarity filtering.
        4. Context relevance verification for explicit Event IDs, dates, hosts, and entities.

        Returns:
            (evidence, abstention_reason, abstention_message)
        """
        if not self.retriever or not self.retriever.is_ready():
            return [], "no_evidence", ABSTENTION_MESSAGES["no_evidence"]

        if self.retriever.faiss_store and len(self.retriever.faiss_store.documents) == 0:
            return [], "no_evidence", ABSTENTION_MESSAGES["no_evidence"]

        known_users = getattr(self.retriever, "known_users", set())
        known_hosts = getattr(self.retriever, "known_hosts", set())

        # Layer 1: Out-of-domain detection
        domain_check = check_query_domain(query, known_users, known_hosts)
        if not domain_check.in_domain:
            logger.info(f"Abstained (out_of_domain) for query: {query[:80]}")
            return [], domain_check.reason, domain_check.message

        # Layer 2: Hybrid retrieval with similarity threshold
        k = top_k if top_k is not None else self.top_k
        evidence = self.retriever.retrieve_evidence(
            query,
            top_k=k,
            min_similarity=self.min_similarity,
        )
        if not evidence:
            _, entity_reason, entity_msg = filter_context_relevance(query, [], known_users, known_hosts)
            if entity_reason:
                logger.info(f"Abstained ({entity_reason}) for query: {query[:80]}")
                return [], entity_reason, entity_msg
            logger.info(f"Abstained (low_relevance) for query: {query[:80]}")
            return [], "low_relevance", ABSTENTION_MESSAGES["low_relevance"]

        # Layer 3: Context relevance verification
        filtered, reason, msg = filter_context_relevance(query, evidence, known_users, known_hosts)
        if reason:
            logger.info(f"Abstained ({reason}) for query: {query[:80]}")
            return [], reason, msg

        return filtered, None, None

    def answer_query(self, query: str, evidence: Optional[List[Dict]] = None) -> str:
        """
        Answer an investigator query using RAG with strict abstention guardrails.
        """
        if not self.retriever or not self.retriever.is_ready():
            return ABSTENTION_MESSAGES["no_evidence"]
        
        if evidence is None:
            logger.info(f"Running guarded retrieval for query: {query[:80]}...")
            evidence, reason, msg = self.retrieve_with_guardrails(query)
            if reason:
                return msg or ABSTENTION_MESSAGES["low_relevance"]
        
        if not evidence:
            return ABSTENTION_MESSAGES["low_relevance"]
        
        # Format evidence for LLM context
        context = self._format_evidence_context(evidence)
        
        # Build prompt for LLM
        prompt = self._build_investigation_prompt(query, context)
        
        # Generate response with low temperature for factual fidelity
        logger.info("Generating investigation response...")
        response = self.llm_client.generate(prompt, temperature=0.1)

        if is_llm_abstention(response):
            return ABSTENTION_MESSAGES["insufficient_evidence"]
        
        return response
    
    def _format_evidence_context(self, evidence: List[Dict]) -> str:
        """
        Format retrieved evidence for LLM context without similarity scores
        so the LLM cannot confuse relevance percentages with Event IDs.
        """
        context = ""
        
        for i, item in enumerate(evidence, 1):
            doc = item.get('document', 'N/A')
            
            # Truncate long documents
            if len(doc) > 500:
                doc = doc[:500] + "...[truncated]"
            
            context += f"\n[EVIDENCE {i}]\n"
            context += doc
            context += "\n"
        
        return context
    
    def _build_investigation_prompt(self, query: str, context: str) -> str:
        """
        Build an advanced prompt for LLM investigation.
        
        Encourages:
        - Structured analysis with specific findings
        - MITRE ATT&CK technique identification
        - Clear timeline and event sequencing
        - Severity assessment
        - Actionable recommendations
        
        Args:
            query: Investigator question
            context: Retrieved evidence context
            
        Returns:
            Formatted prompt for LLM
        """
        is_timeline_query = self._detect_timeline_query(query)
        
        if is_timeline_query:
            prompt = f"""You are an expert cybersecurity forensic investigator analyzing Windows security events.

**CRITICAL INSTRUCTIONS - DO NOT VIOLATE:**
- ONLY use information explicitly present in the provided forensic evidence below.
- Do NOT speculate, assume, invent, or extrapolate beyond what is shown.
- Do NOT claim events indicate "attacks" unless explicitly described as attacks.
- Do NOT estimate time durations (e.g., "3-4 minutes") unless timestamps prove it.
- Do NOT describe "exploits" or "vulnerabilities" unless explicitly mentioned.
- Do NOT fabricate usernames, processes, or technical details not in evidence.
- If evidence is incomplete or unclear, explicitly state this limitation.
- Focus ONLY on what the events ACTUALLY show, based on their descriptions.

INVESTIGATOR QUERY:
{query}

RELEVANT FORENSIC EVIDENCE (ordered by relevance):
{context}

Based ONLY on the forensic evidence provided, construct a detailed TIMELINE ANALYSIS that:

1. **Event Sequence** - List events in chronological order with:
   - Event ID and exact timestamp
   - Source system and user (as shown in evidence)
   - What action occurred (based on event type description)
   - Any relevant parameters or context visible in the evidence

2. **Attack Phases** - Identify phases ONLY if clear evidence supports them:
   - Do not assume phases not demonstrated in the evidence
   - Map observed events to MITRE phases with evidence references

3. **MITRE ATT&CK Techniques** - For each event with available mapping:
   - Technique ID (T####) and official name from evidence
   - Explicit evidence of how technique was observed
   - Avoid speculation about unmapped events

4. **Affected Assets** - Document ONLY what is visible:
   - Systems mentioned in timestamps/metadata
   - User accounts explicitly referenced
   - Resources accessed (only if shown in evidence)

5. **Severity Assessment** - Base on event severity indicators:
   - Use provided severity levels
   - Explain assessment based on event types

6. **Data Quality Note** - State if evidence is incomplete (e.g., missing executable info, unknown user)

Keep response detailed but strictly factual (300-500 words)."""
        
        else:
            prompt = f"""You are a cybersecurity forensic analyst reviewing Windows event logs.

STRICT RULES:
- Use ONLY exact facts from the evidence below. Do NOT invent usernames, hosts, Event IDs, severities, or attacker intent.
- If the evidence does NOT contain the answer to the query, reply with EXACTLY: INSUFFICIENT_EVIDENCE
- Keep events sorted in chronological order (earliest timestamp first).
- Only cite MITRE ATT&CK IDs (T####) if explicitly present in the evidence.
- Be concise and finish every section completely (max 220 words).

QUERY: {query}

EVIDENCE:
{context}

Respond with these exact sections:

**Findings Summary**
- List each relevant event with exact Event ID, Timestamp, Host, User, Severity, and short description.

**Affected Systems & Users**
- Bullet each host with its associated user(s) and event ID(s).

**Chronological Timeline**
- Ordered earliest to latest timestamp.

**MITRE ATT&CK Techniques**
- List only T#### IDs present in the evidence (or state "None explicitly mapped in these events.")."""
        
        return prompt
    
    def debug_evidence(self, query: str) -> List[Dict]:
        """
        Retrieve and return raw relevant evidence for debugging.
        """
        if not self.retriever or not self.retriever.is_ready():
            return []
        
        return self.retriever.retrieve_evidence(
            query,
            top_k=self.top_k,
            min_similarity=self.min_similarity,
        )
    
    def _detect_timeline_query(self, query: str) -> bool:
        """
        Detect if query is asking for timeline/sequence of events.
        
        Args:
            query: Query string
            
        Returns:
            True if query is timeline-related
        """
        timeline_keywords = [
            'timeline', 'sequence', 'order', 'chronological',
            'when did', 'what was the order', 'events on',
            'what happened', 'occurred on', 'activity on',
            'sequence of events', 'happened first', 'happened then'
        ]
        query_lower = query.lower()
        return any(keyword in query_lower for keyword in timeline_keywords)
    
    def _extract_timestamp(self, doc: str) -> str:
        """
        Extract timestamp from document text.
        
        Args:
            doc: Document text
            
        Returns:
            ISO format timestamp string
        """
        import re
        from datetime import datetime
        
        # Try to find ISO format timestamp (YYYY-MM-DDTHH:MM:SS or similar)
        iso_pattern = r'\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}'
        match = re.search(iso_pattern, doc)
        if match:
            return match.group(0)
        
        # Return current timestamp if not found
        return datetime.utcnow().isoformat()
    
    def _extract_event_id(self, doc: str) -> int:
        """Extract event ID from document."""
        import re
        pattern = r'(?:event[_\s]?id|EventID)[:\s]*(\d+)'
        match = re.search(pattern, doc, re.IGNORECASE)
        return int(match.group(1)) if match else 0
    
    def _extract_field(self, doc: str, field_name: str) -> str:
        """Extract a named field from document."""
        import re
        # Try multiple patterns
        patterns = [
            rf'{field_name}[:\s]*([^\n,]+)',
            rf'(?:^|\n)\s*{field_name}:\s*([^\n]+)',
            rf'<{field_name}>([^<]+)</{field_name}>'
        ]
        
        for pattern in patterns:
            match = re.search(pattern, doc, re.IGNORECASE)
            if match:
                value = match.group(1).strip()
                if value:
                    return value
        
        return 'N/A'
    
    def _parse_evidence_to_events(self, evidence: List[Dict]) -> List[Dict]:
        """
        Parse retrieved documents into structured timeline events.
        Uses both document text and metadata for rich event information.
        
        Args:
            evidence: List of retrieved evidence dicts
            
        Returns:
            List of structured event dicts for timeline
        """
        events = []
        
        for item in evidence:
            doc = item.get('document', '')
            metadata = item.get('metadata', {})
            similarity = item.get('similarity', 0.0)
            
            try:
                # Try to extract from metadata first (structured data)
                nested_meta = metadata.get('metadata', {}) if isinstance(metadata.get('metadata'), dict) else {}
                severity_val = nested_meta.get('severity') or metadata.get('severity') or 'MEDIUM'
                if isinstance(severity_val, dict):
                    severity_val = severity_val.get('value', 'MEDIUM')
                severity_str = str(severity_val).upper().replace('SEVERITYLEVEL.', '').replace('SEVERITY.', '')

                event = {
                    'id': metadata.get('id') or f"event_{len(events)}",
                    'event_id': metadata.get('event_id') or self._extract_event_id(doc),
                    'timestamp': metadata.get('timestamp') or self._extract_timestamp(doc),
                    'category': metadata.get('category') or 'Unknown',
                    'severity': severity_str,
                    'user': nested_meta.get('user') or metadata.get('user') or 'Unknown',
                    'source_system': nested_meta.get('computer') or metadata.get('computer') or 'Unknown',
                    'computer': nested_meta.get('computer') or metadata.get('computer') or 'Unknown',
                    'description': doc[:300] + '...' if len(doc) > 300 else doc,  # Truncate for display
                    'relevance': f"{similarity:.0%}",
                    'source': metadata.get('filename') or 'Unknown',
                    'mitre_techniques': self._extract_mitre_techniques(doc),
                }
                
                events.append(event)
            except Exception as e:
                logger.debug(f"Failed to parse event from evidence: {e}")
                continue
        
        # Sort by timestamp if available
        try:
            events.sort(key=lambda e: e.get('timestamp', ''))
        except Exception:
            pass  # If sorting fails, keep original order
        
        return events
    
    def _extract_mitre_techniques(self, doc: str) -> List[str]:
        """Extract MITRE ATT&CK technique IDs from document."""
        import re
        pattern = r'\b[Tt]\d{4}(?:\.\d{3})?\b'
        matches = re.findall(pattern, doc)
        return list(set(matches))  # Remove duplicates
    
    def _parse_timestamp(self, ts_str: str) -> str:
        """
        Parse and normalize timestamp string to ISO format.
        
        Args:
            ts_str: Timestamp string in various formats
            
        Returns:
            ISO format timestamp string (YYYY-MM-DDTHH:MM:SS)
        """
        from datetime import datetime
        
        if not ts_str or ts_str == 'N/A':
            return datetime.utcnow().isoformat()
        
        # Try common formats
        formats = [
            '%Y-%m-%d %H:%M:%S.%f',
            '%Y-%m-%d %H:%M:%S',
            '%Y-%m-%dT%H:%M:%S',
            '%Y-%m-%d %H:%M:%S+00:00',
        ]
        
        for fmt in formats:
            try:
                dt = datetime.strptime(ts_str.replace('+00:00', ''), fmt)
                return dt.isoformat()
            except ValueError:
                continue
        
        # If all parsing fails, return as-is
        return ts_str
    
    def _extract_from_xml(self, xml_str: str, tag_name: str) -> Optional[str]:
        """
        Extract value from XML data element.
        
        Args:
            xml_str: XML string
            tag_name: Data element Name attribute value
            
        Returns:
            Extracted value or None
        """
        import re
        if not xml_str:
            return None
        
        # Try Data Name pattern first (for EventData fields)
        pattern = rf'<Data Name="{tag_name}"[^>]*>([^<]+)</Data>'
        match = re.search(pattern, xml_str)
        if match:
            value = match.group(1).strip()
            return value if value and value != '-' else None
        
        # Try direct XML tag pattern (for System fields like EventID, Computer, etc.)
        # This needs to handle attributes like Qualifiers="" in <EventID Qualifiers="">4656</EventID>
        pattern = rf'<{tag_name}(?:\s[^>]*)?>([^<]*)</{tag_name}>'
        match = re.search(pattern, xml_str)
        if match:
            value = match.group(1).strip()
            return value if value and value != '-' else None
        
        return None
    
    def _extract_mitre_from_xml(self, xml_str: str) -> List[str]:
        """
        Extract MITRE ATT&CK techniques from XML RuleName field.
        
        Args:
            xml_str: XML string
            
        Returns:
            List of technique IDs
        """
        import re
        if not xml_str:
            return []
        
        # Look for RuleName with technique_id pattern
        rule_pattern = r'<Data Name="RuleName"[^>]*>([^<]+)</Data>'
        match = re.search(rule_pattern, xml_str)
        
        techniques = []
        if match:
            rule_name = match.group(1)
            # Extract technique_id=T#### patterns
            tech_pattern = r'technique_id=(T\d{4}(?:\.\d{3})?)'  
            tech_matches = re.findall(tech_pattern, rule_name)
            techniques.extend(tech_matches)
        
        # Also look for T#### patterns anywhere in XML
        tech_pattern = r'\b([Tt]\d{4}(?:\.\d{3})?)\b'
        all_matches = re.findall(tech_pattern, xml_str)
        techniques.extend(all_matches)
        
        return list(set(techniques))  # Remove duplicates
