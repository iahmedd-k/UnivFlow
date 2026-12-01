from unittest.mock import MagicMock

import pytest

from app.core.config import settings
from app.services.rag_new.embedding_service import (
    EmbeddingError,
    EmbeddingService,
    GeminiEmbeddingProvider,
    SimpleHashEmbeddingProvider,
)


def test_gemini_embedding_provider_batches_and_parses_768d():
    provider = GeminiEmbeddingProvider(
        api_key="test-key",
        model="gemini-embedding-001",
        dimension=768,
    )
    mock_client = MagicMock()

    def fake_post(url, json, headers):
        assert url == "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents"
        assert headers["x-goog-api-key"] == "test-key"
        reqs = json["requests"]
        assert all(r["outputDimensionality"] == 768 for r in reqs)
        assert all(r["model"] == "models/gemini-embedding-001" for r in reqs)
        resp = MagicMock()
        resp.status_code = 200
        resp.json.return_value = {
            "embeddings": [{"values": [0.1] * 768} for _ in reqs]
        }
        return resp

    mock_client.post.side_effect = fake_post
    provider._client = mock_client

    texts = [f"chunk {i}" for i in range(105)]
    vectors = provider.embed(texts)

    assert len(vectors) == 105
    assert len(vectors[0]) == 768
    assert mock_client.post.call_count == 2  # 100 + 5


def test_gemini_embedding_provider_normalizes_legacy_hf_model_name():
    provider = GeminiEmbeddingProvider(
        api_key="test-key",
        model="Snowflake/snowflake-arctic-embed-m",
        dimension=768,
    )
    assert provider.model == "gemini-embedding-001"


def test_gemini_embedding_provider_raises_on_http_error():
    provider = GeminiEmbeddingProvider(api_key="bad-key")
    mock_client = MagicMock()
    resp = MagicMock()
    resp.status_code = 403
    resp.text = "Forbidden"
    mock_client.post.return_value = resp
    provider._client = mock_client

    with pytest.raises(EmbeddingError, match="HTTP 403"):
        provider.embed(["hello"])


def test_embedding_service_uses_gemini_by_default(monkeypatch):
    monkeypatch.setattr(settings, "embedding_provider", "gemini")
    monkeypatch.setattr(settings, "gemini_api_key", "test-key")
    monkeypatch.setattr(settings, "embedding_model", "gemini-embedding-001")
    monkeypatch.setattr(settings, "embedding_dimension", 768)

    service = EmbeddingService()
    assert isinstance(service.provider, GeminiEmbeddingProvider)
    assert service.provider.dimension == 768


def test_embedding_service_falls_back_to_hash_if_gemini_fails(monkeypatch):
    monkeypatch.setattr(settings, "embedding_provider", "gemini")
    monkeypatch.setattr(settings, "gemini_api_key", "test-key")

    service = EmbeddingService()
    failing_provider = GeminiEmbeddingProvider(api_key="test-key")
    mock_client = MagicMock()
    mock_client.post.side_effect = RuntimeError("network down")
    failing_provider._client = mock_client
    service._provider = failing_provider

    vectors = service.generate_embeddings(["Operating systems scheduling"])
    assert len(vectors) == 1
    assert len(vectors[0]) == settings.embedding_dimension
    assert isinstance(service.provider, SimpleHashEmbeddingProvider)
