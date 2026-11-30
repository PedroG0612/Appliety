"""Text embeddings for semantic matching.

Primary: sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2 (Apache-2.0,
384 dimensions, ~470 MB, runs locally on CPU, trained for 50+ languages incl. pt-BR).
It runs through ONNX Runtime using the official ``onnx/model.onnx`` export from the
model repository, with the same tokenizer, 128-token limit, mean pooling and L2
normalisation as sentence-transformers, so the vectors match it (max difference ~1e-7)
without installing PyTorch.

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
MAX_TOKENS = 128  # sentence-transformers max_seq_length for this model
BATCH_SIZE = 32


class OnnxSentenceEncoder:
    """sentence-transformers compatible encoder (mean pooling + L2 norm) on ONNX Runtime."""

    def __init__(self, repo_id: str):
        import onnxruntime as ort
        from huggingface_hub import hf_hub_download
        from tokenizers import Tokenizer

        self.tokenizer = Tokenizer.from_file(hf_hub_download(repo_id, "tokenizer.json"))
        self.tokenizer.enable_truncation(MAX_TOKENS)
        self.tokenizer.enable_padding(pad_id=self.tokenizer.token_to_id("<pad>"), pad_token="<pad>")
        options = ort.SessionOptions()
        options.log_severity_level = 3
        self.session = ort.InferenceSession(
            hf_hub_download(repo_id, "onnx/model.onnx"), options, providers=["CPUExecutionProvider"]
        )
        self.input_names = {i.name for i in self.session.get_inputs()}

    def encode(self, texts: list[str]) -> np.ndarray:
        out = []
        for start in range(0, len(texts), BATCH_SIZE):
            encoded = self.tokenizer.encode_batch(texts[start:start + BATCH_SIZE])
            ids = np.array([e.ids for e in encoded], dtype=np.int64)
            mask = np.array([e.attention_mask for e in encoded], dtype=np.int64)
            feed = {"input_ids": ids, "attention_mask": mask}
            if "token_type_ids" in self.input_names:
                feed["token_type_ids"] = np.zeros_like(ids)
            hidden = self.session.run(None, feed)[0]
            summed = (hidden * mask[..., None]).sum(axis=1)
            out.append(summed / np.clip(mask.sum(axis=1, keepdims=True), 1e-9, None))
        return _normalize(np.concatenate(out))


def _load_model():
    global _model, _model_failed
    if _model is not None or _model_failed:
        return _model
    with _lock:
        if _model is None and not _model_failed:
            try:
                _model = OnnxSentenceEncoder(settings.MATCHING_EMBEDDING_MODEL)
                logger.info("Modelo de embeddings carregado (ONNX): %s", settings.MATCHING_EMBEDDING_MODEL)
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
        vectors = model.encode(batch)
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
