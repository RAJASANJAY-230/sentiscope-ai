"""Backend API tests using FastAPI's TestClient. The LR model is trained on the synthetic fixture."""
import io
import time

import pytest

from app.core.config import settings


def test_health_reports_database_and_models(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok" and body["database"] == "ok"
    keys = {m["key"] for m in body["models"]}
    assert keys == {"roberta", "logistic_regression"}
    lr = next(m for m in body["models"] if m["key"] == "logistic_regression")
    assert lr["status"] == "ready"


def test_analyze_returns_model_probabilities_that_sum_to_one(client):
    r = client.post("/api/analyze", json={"text": "I love this phone", "model": "logistic_regression",
                                          "save_history": False})
    assert r.status_code == 200
    body = r.json()
    assert body["sentiment"] in {"Positive", "Negative", "Neutral"}
    probs = body["probabilities"]
    assert sum(probs.values()) == pytest.approx(1.0, abs=1e-4)
    assert body["confidence"] == pytest.approx(max(probs.values()), abs=1e-4)
    assert body["word_count"] == 4
    assert body["character_count"] == len("I love this phone")
    assert body["saved"] is False and body["id"] is None


@pytest.mark.parametrize("bad", ["", "   ", "\n\t"])
def test_empty_or_blank_input_is_rejected(client, bad):
    r = client.post("/api/analyze", json={"text": bad, "model": "logistic_regression"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "validation_error"


def test_too_long_input_is_rejected(client):
    r = client.post("/api/analyze", json={"text": "a" * (settings.max_text_chars + 1),
                                          "model": "logistic_regression"})
    assert r.status_code == 422


def test_unknown_model_is_rejected(client):
    r = client.post("/api/analyze", json={"text": "hello", "model": "gpt"})
    assert r.status_code == 422


def test_unavailable_roberta_reports_honest_error(client, monkeypatch):
    monkeypatch.setattr(settings, "roberta_model_id", "/nonexistent/roberta-model-path")
    from app.services import sentiment_service as svc_module

    svc_module.sentiment_service._rob = None
    r = client.post("/api/analyze", json={"text": "great", "model": "roberta"})
    assert r.status_code == 503
    err = r.json()["error"]
    assert err["code"] == "model_unavailable"
    assert err["model"] == "roberta"
    # no silent substitution: the response must not contain a prediction
    assert "sentiment" not in r.json()


def test_save_history_stores_and_dedupes(client):
    payload = {"text": "Great service today", "model": "logistic_regression", "save_history": True}
    first = client.post("/api/analyze", json=payload).json()
    second = client.post("/api/analyze", json=payload).json()
    assert first["saved"] is True and first["id"] is not None
    assert second["id"] == first["id"], "repeated identical request must not create a second record"

    page = client.get("/api/history").json()
    assert page["total"] == 1
    item = page["items"][0]
    assert item["text"] == "Great service today"


def test_history_search_filter_sort_and_delete(client):
    for text in ["I love the camera", "The package arrived", "Terrible battery life"]:
        client.post("/api/analyze", json={"text": text, "model": "logistic_regression"})
    assert client.get("/api/history").json()["total"] == 3
    found = client.get("/api/history", params={"q": "battery"}).json()
    assert found["total"] == 1
    neg = client.get("/api/history", params={"sentiment": "Negative"}).json()
    assert all(i["sentiment"] == "Negative" for i in neg["items"])
    sorted_items = client.get("/api/history", params={"sort": "confidence_desc"}).json()["items"]
    confs = [i["confidence"] for i in sorted_items]
    assert confs == sorted(confs, reverse=True)

    one_id = found["items"][0]["id"]
    assert client.delete(f"/api/history/{one_id}").json() == {"deleted": 1}
    assert client.get(f"/api/history/{one_id}").status_code == 404
    other_ids = [i["id"] for i in client.get("/api/history").json()["items"]]
    assert client.post("/api/history/delete", json={"ids": other_ids}).json()["deleted"] == 2
    assert client.get("/api/history").json()["total"] == 0


def test_history_export_neutralizes_formula_injection(client):
    client.post("/api/analyze", json={"text": "=HYPERLINK(\"http://x\")", "model": "logistic_regression"})
    r = client.get("/api/history/export")
    assert r.status_code == 200
    assert "'=HYPERLINK" in r.text
    assert "\n=HYPERLINK" not in r.text


def test_analytics_summary_uses_stored_records(client):
    empty = client.get("/api/analytics/summary").json()
    assert empty["total"] == 0 and empty["average_confidence"] is None

    client.post("/api/analyze", json={"text": "I love it", "model": "logistic_regression"})
    client.post("/api/analyze", json={"text": "I hate it", "model": "logistic_regression"})
    summary = client.get("/api/analytics/summary").json()
    assert summary["total"] == 2
    assert summary["positive"] + summary["negative"] + summary["neutral"] == 2
    assert 0 < summary["average_confidence"] <= 1

    dist = client.get("/api/analytics/distribution").json()
    assert sum(b["count"] for b in dist["confidence_histogram"]) == 2
    trends = client.get("/api/analytics/trends", params={"tz_offset_minutes": 330}).json()
    assert sum(p["total"] for p in trends["points"]) == 2


def test_analytics_rejects_bad_custom_range(client):
    r = client.get("/api/analytics/summary", params={"period": "custom", "start": "2026-02-10",
                                                     "end": "2026-02-01"})
    assert r.status_code == 422


def test_explain_endpoint_returns_real_features(client):
    r = client.post("/api/explain", json={"text": "I love this phone, it works great",
                                          "model": "logistic_regression"})
    assert r.status_code == 200
    body = r.json()
    assert body["method"] == "feature_contribution"
    assert body["note"]
    assert all(p["polarity"] in {"positive", "negative", "neutral"} for p in body["phrases"])


def test_batch_csv_preview_analyze_poll_and_download(client):
    csv_text = (
        "id,review,rating\n"
        "1,I love this phone,5\n"
        "2,Terrible battery,1\n"
        "3,,4\n"
        "4,\"Arrived on Tuesday\",3\n"
    )
    files = {"file": ("reviews.csv", io.BytesIO(csv_text.encode("utf-8")), "text/csv")}
    preview = client.post("/api/batch/preview", files=files).json()
    assert preview["columns"] == ["id", "review", "rating"]
    assert preview["suggested_text_column"] == "review"
    assert preview["total_rows"] == 4

    files = {"file": ("reviews.csv", io.BytesIO(csv_text.encode("utf-8")), "text/csv")}
    start = client.post("/api/batch/analyze", files=files,
                        data={"text_column": "review", "model": "logistic_regression",
                              "save_history": "false"})
    assert start.status_code == 202
    job_id = start.json()["job_id"]

    status = None
    for _ in range(100):
        status = client.get(f"/api/batch/{job_id}").json()
        if status["status"] in ("completed", "failed", "cancelled"):
            break
        time.sleep(0.05)
    assert status["status"] == "completed"
    assert status["total"] == 4
    assert status["processed"] == 3
    assert status["failed"] == 1  # the row with empty text

    results = client.get(f"/api/batch/{job_id}/results", params={"page_size": 10}).json()
    assert results["total"] == 4
    failed = [r for r in results["items"] if r["status"] == "failed"]
    assert len(failed) == 1 and failed[0]["error"]

    dl = client.get(f"/api/batch/{job_id}/download")
    assert dl.status_code == 200
    header = dl.text.splitlines()[0]
    assert header.startswith("id,review,rating,Sentiment,Confidence")
    assert "Processing Error" in header


def test_batch_rejects_non_utf8_and_missing_column(client):
    bad = {"file": ("bad.csv", io.BytesIO("text\n caf\xe9".encode("latin-1")), "text/csv")}
    r = client.post("/api/batch/preview", files=bad)
    assert r.status_code == 422
    assert "UTF-8" in r.json()["error"]["message"]

    ok = {"file": ("ok.csv", io.BytesIO(b"review\nnice\n"), "text/csv")}
    r = client.post("/api/batch/analyze", files=ok,
                    data={"text_column": "missing", "model": "logistic_regression"})
    assert r.status_code == 422


def test_batch_pasted_comments(client):
    r = client.post("/api/batch/analyze", data={"comments": "great\n\nbad service\n",
                                                 "model": "logistic_regression"})
    assert r.status_code == 202
    assert r.json()["total"] == 2


def test_batch_rejects_empty_request(client):
    r = client.post("/api/batch/analyze", data={"model": "logistic_regression"})
    assert r.status_code == 422


def test_models_metrics_show_not_evaluated_when_files_missing(client):
    body = client.get("/api/models/metrics").json()
    assert body["logistic_regression"]["status"] in ("available", "not_evaluated")
    assert body["roberta"]["status"] in ("available", "not_evaluated")
    comparison = client.get("/api/models/comparison").json()
    assert comparison["status"] in ("available", "not_evaluated")


def test_history_delete_unknown_id_is_404(client):
    assert client.delete("/api/history/999999").status_code == 404
