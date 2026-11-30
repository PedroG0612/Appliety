"""Text embeddings for semantic matching.

Primary: sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2 (Apache-2.0,
384 dimensions, ~470 MB, runs locally on CPU, trained for 50+ languages incl. pt-BR).

Fallback (only if the model cannot be loaded, e.g. offline first run): a TF-IDF
style hashed character n-gram vector of the same size. It is lexical, not semantic,
and every vector records which model produced it, so results are recomputed as soon
as the real model is available.
"""
from __future__ import annotations

import hashlib
import logging
import threading
from functools import lru_cache

import numpy as np
from django.conf import settings

logger = logging.getLogger("appliety")
FALLBACK_NAME = "fallback-hashed-tfidf-char-3-5"
_lock = threading.Lock()
_model = None
_model_failed = False


def _load_model():
    global _model, _model_failed
    if _model is not None or _model_failed:
        return _model
    with _lock:
        if _model is None and not _model_failed:
            try:
                from sentence_transformers import SentenceTransformer

                _model = SentenceTransformer(settings.MATCHING_EMBEDDING_MODEL, device="cpu")
                logger.info("Modelo de embeddings carregado: %s", settings.MATCHING_EMBEDDING_MODEL)
            except Exception as exc:  # network/disk errors: degrade to the lexical fallback
                _model_failed = True
                logger.warning("Modelo de embeddings indisponível (%s); usando fallback lexical.", type(exc).__name__)
    return _model


def model_name() -> str:
    return settings.MATCHING_EMBEDDING_MODEL if _load_model() is not None else FALLBACK_NAME


def _fallback_encode(texts: list[str]) -> np.ndarray:
    from sklearn.feature_extraction.text import HashingVectorizer, TfidfTransformer

    hv = HashingVectorizer(n_features=settings.MATCHING_EMBEDDING_DIM, analyzer="char_wb", ngram_range=(3, 5),
                           alternate_sign=False, norm=None)
    counts = hv.transform(texts)
    vectors = TfidfTransformer(sublinear_tf=True).fit_transform(counts).toarray()
    return _normalize(vectors)


def _normalize(vectors: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return vectors / norms


def encode(texts: list[str]) -> np.ndarray:
    """Return L2-normalised vectors (cosine similarity == dot product). Empty text -> zero vector."""
    clean = [(t or "").strip()[:4000] for t in texts]
    result = np.zeros((len(clean), settings.MATCHING_EMBEDDING_DIM), dtype=np.float32)
    idx = [i for i, t in enumerate(clean) if t]
    if not idx:
        return result
    model = _load_model()
    batch = [clean[i] for i in idx]
    if model is not None:
        vectors = model.encode(batch, batch_size=32, normalize_embeddings=True, show_progress_bar=False)
    else:
        vectors = _fallback_encode(batch)
    result[idx] = np.asarray(vectors, dtype=np.float32)
    return result


@lru_cache(maxsize=4096)
def encode_one_cached(text: str) -> tuple[float, ...]:
    """Small LRU cache for short strings (e.g. education fields) encoded during scoring."""
    return tuple(encode([text])[0].tolist())


def cosine(a, b) -> float | None:
    if a is None or b is None:
        return None
    a, b = np.asarray(a, dtype=np.float32), np.asarray(b, dtype=np.float32)
    na, nb = np.linalg.norm(a), np.linalg.norm(b)
    if na == 0 or nb == 0:
        return None
    return float(np.dot(a, b) / (na * nb))


def text_hash(*parts: str) -> str:
    h = hashlib.sha256()
    h.update(model_name().encode())
    for part in parts:
        h.update(b"\x1f" + (part or "").encode())
    return h.hexdigest()
