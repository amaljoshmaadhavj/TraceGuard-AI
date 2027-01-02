"""Retrieval-Augmented Generation pipeline (lazy imports to keep startup fast)."""

__all__ = ["OllamaClient", "Retriever", "RAGPipeline"]


def __getattr__(name: str):
    if name == "OllamaClient":
        from .llm_client import OllamaClient
        return OllamaClient
    if name == "Retriever":
        from .retriever import Retriever
        return Retriever
    if name == "RAGPipeline":
        from .pipeline import RAGPipeline
        return RAGPipeline
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
