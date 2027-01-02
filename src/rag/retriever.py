"""
Evidence retriever for FAISS-based hybrid (dense + exact-entity) search.

Loads FAISS index and embeddings, extracts known corpus entities (users, hosts),
and retrieves relevant evidence documents with similarity filtering.
"""

import re
from typing import List, Optional, Dict, Set
import logging

from ..embeddings.embedding_service import EmbeddingService
from ..storage.faiss_store import FAISSStore
from .guardrails import extract_query_entities, _doc_matches_event_id, _doc_matches_text

logger = logging.getLogger(__name__)


class Retriever:
    """
    Retrieves relevant evidence documents using hybrid FAISS + exact entity search.
    """

    def __init__(self, vectordb_dir: str = "./vectordb"):
        self.vectordb_dir = vectordb_dir
        self.embedding_service: Optional[EmbeddingService] = None
        self.faiss_store: Optional[FAISSStore] = None
        self.known_users: Set[str] = set()
        self.known_hosts: Set[str] = set()

        self._load_index()

    def _load_index(self):
        """Load FAISS index, embedding model, and extract corpus entities."""
        try:
            logger.info(f"Loading FAISS index from {self.vectordb_dir}...")
            self.faiss_store = FAISSStore.load(self.vectordb_dir)

            self._index_known_entities()

            logger.info("Loading embedding model...")
            self.embedding_service = EmbeddingService(device="cpu")

            stats = self.faiss_store.get_stats()
            logger.info(
                f"Index loaded: {stats['total_documents']} documents, "
                f"dimension={stats['embedding_dim']}, "
                f"users={len(self.known_users)}, hosts={len(self.known_hosts)}"
            )

        except Exception as e:
            logger.error(f"Failed to load FAISS index: {e}")
            raise

    def _index_known_entities(self):
        """Build sets of real usernames and hostnames present in the indexed logs."""
        users: Set[str] = set()
        hosts: Set[str] = set()
        if not self.faiss_store:
            return

        for meta in self.faiss_store.metadata:
            if not isinstance(meta, dict):
                continue
            nested = meta.get("metadata") if isinstance(meta.get("metadata"), dict) else {}
            user = nested.get("user") or meta.get("user")
            host = nested.get("computer") or meta.get("computer")
            if user and str(user).strip().lower() not in ("unknown", "n/a", "-"):
                users.add(str(user).strip())
            if host and str(host).strip().lower() not in ("unknown", "n/a", "-"):
                hosts.add(str(host).strip())

        self.known_users = users
        self.known_hosts = hosts

    def retrieve_evidence(
        self,
        query: str,
        top_k: int = 5,
        min_similarity: float = 0.0,
    ) -> List[Dict[str, any]]:
        """
        Hybrid retrieval:
        1. Runs dense FAISS IndexFlatL2 search over a widened candidate pool.
        2. Supplements with exact metadata/text matches for explicit Event IDs,
           MITRE IDs, dates, hosts, or known users to avoid dense retrieval misses.
        3. Applies min_similarity filtering to pure semantic hits.
        """
        if not self.embedding_service or not self.faiss_store:
            logger.error("Index not loaded")
            return []

        try:
            entities = extract_query_entities(query, self.known_users, self.known_hosts)
            has_explicit_entity = bool(
                entities.event_ids
                or entities.mitre_ids
                or entities.dates
                or entities.hostnames
                or entities.matched_corpus_users
                or entities.matched_corpus_hosts
            )

            # Widen dense pool for better recall
            pool_k = min(max(top_k * 4, 20), max(len(self.faiss_store.documents), 1))
            query_embedding = self.embedding_service.embed_query(query)
            dense_results = self.faiss_store.search(query_embedding, top_k=pool_k)

            # Track best similarity per unique document content (deduplicates identical events)
            dense_scores_by_key: Dict[str, float] = {}
            candidates: Dict[str, Dict] = {}

            def _item_key(doc: str, meta: Dict) -> str:
                if isinstance(meta, dict):
                    eid = meta.get("event_id")
                    ts = meta.get("timestamp")
                    host = meta.get("computer")
                    if eid is not None and ts:
                        return f"{eid}|{ts}|{host or ''}"
                    if meta.get("id") is not None:
                        return str(meta["id"])
                return doc[:180]

            for doc, similarity, metadata in dense_results:
                sim = float(similarity)
                key = _item_key(doc, metadata)
                if key not in dense_scores_by_key or sim > dense_scores_by_key[key]:
                    dense_scores_by_key[key] = sim
                if sim >= min_similarity and key not in candidates:
                    candidates[key] = {
                        "document": doc,
                        "similarity": sim,
                        "metadata": metadata,
                        "exact_match": False,
                    }

            # Exact-entity fallback/boost scan across full indexed store
            if has_explicit_entity:
                for idx, doc in enumerate(self.faiss_store.documents):
                    meta = self.faiss_store.metadata[idx] if idx < len(self.faiss_store.metadata) else {}
                    item = {"document": doc, "similarity": 0.0, "metadata": meta, "exact_match": True}

                    matches_all = True
                    if entities.event_ids and not any(_doc_matches_event_id(item, eid) for eid in entities.event_ids):
                        matches_all = False
                    if matches_all and entities.dates and not any(_doc_matches_text(item, d) for d in entities.dates):
                        matches_all = False
                    if matches_all and entities.mitre_ids and not any(_doc_matches_text(item, tid, whole_word=True) for tid in entities.mitre_ids):
                        matches_all = False
                    if matches_all and entities.hostnames and not any(_doc_matches_text(item, h, whole_word=True) for h in entities.hostnames):
                        matches_all = False
                    if matches_all and entities.matched_corpus_users and not any(_doc_matches_text(item, u, whole_word=True) for u in entities.matched_corpus_users):
                        matches_all = False
                    if matches_all and entities.matched_corpus_hosts and not any(_doc_matches_text(item, h, whole_word=True) for h in entities.matched_corpus_hosts):
                        matches_all = False

                    if matches_all:
                        key = _item_key(doc, meta)
                        if key in candidates:
                            candidates[key]["exact_match"] = True
                        else:
                            # Use actual dense similarity when available; modest baseline otherwise
                            item["similarity"] = dense_scores_by_key.get(key, 0.5)
                            candidates[key] = item

            ranked = sorted(
                candidates.values(),
                key=lambda x: (1 if x.get("exact_match") else 0, x.get("similarity", 0.0)),
                reverse=True,
            )

            # Remove internal flag before returning
            final_results = []
            for item in ranked[:top_k]:
                final_results.append({
                    "document": item["document"],
                    "similarity": float(item["similarity"]),
                    "metadata": item["metadata"],
                })

            logger.debug(f"Hybrid retrieval returned {len(final_results)} document(s)")
            return final_results

        except Exception as e:
            logger.error(f"Retrieval error: {e}")
            return []

    def is_ready(self) -> bool:
        return self.faiss_store is not None and self.embedding_service is not None

    def get_index_stats(self) -> Dict:
        if self.faiss_store:
            return self.faiss_store.get_stats()
        return {}
