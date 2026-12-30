"""Fast unit tests for preprocessing, label mapping, metrics, artifacts, and explanations.

These tests do not download anything and do not need PyTorch.
"""
import numpy as np
import pytest

from ml.constants import CLASSES, validate_label_map
from ml.data import clean_split
from ml.explain import occlusion_explain
from ml.metrics import compute_metrics
from ml.predict import explain_lr, load_lr_artifact, predict_lr_proba
from ml.preprocess import contains_negation, normalize_text, tokenize
from ml.transformer import preprocess_for_model, reorder_to_canonical


# ---------- preprocessing ----------
@pytest.mark.parametrize("text, expected_token", [
    ("I didn't like it", "not"),
    ("This isn't good", "not"),
    ("It wouldn't work", "not"),
    ("I will never buy it", "never"),
    ("No refunds", "no"),
])
def test_negations_are_preserved_as_tokens(text, expected_token):
    assert expected_token in tokenize(text)


def test_contractions_expand_including_irregular_forms():
    assert "can not" in normalize_text("I can't do it")
    assert "will not" in normalize_text("It won't start")


def test_urls_and_mentions_become_placeholders():
    tokens = tokenize("Check https://example.com @shop now")
    assert "urltoken" in tokens and "usertoken" in tokens


def test_emphasis_and_emoji_are_kept():
    tokens = tokenize("Great!!! \U0001F60D")
    assert "!!!" in tokens  # a run of punctuation stays one token (emphasis signal)
    assert "\U0001F60D" in tokens


def test_repeated_letters_are_shortened():
    assert "soo" in tokenize("sooooo good")


def test_contains_negation_helper():
    assert contains_negation("I am not happy")
    assert not contains_negation("I am happy")


def test_model_card_preprocessing_anonymizes_mentions_and_links():
    assert preprocess_for_model("@shop see http://x.y now") == "@user see http now"


# ---------- label mapping ----------
def test_label_map_follows_names_not_positions():
    # A model that lists its labels in a different order must still map correctly.
    perm = validate_label_map({0: "positive", 1: "negative", 2: "neutral"})
    assert perm == [CLASSES.index("positive"), CLASSES.index("negative"), CLASSES.index("neutral")]


def test_label_map_rejects_unknown_labels():
    with pytest.raises(ValueError):
        validate_label_map({0: "joy", 1: "neutral", 2: "positive"})


def test_label_map_rejects_wrong_count():
    with pytest.raises(ValueError):
        validate_label_map({0: "negative", 1: "positive"})


def test_reorder_to_canonical_moves_columns():
    model_probs = np.array([[0.1, 0.2, 0.7]])  # model order: positive, negative, neutral
    canonical = reorder_to_canonical(model_probs, [2, 0, 1])  # canonical: negative, neutral, positive
    assert np.allclose(canonical, [[0.2, 0.7, 0.1]])
    assert np.isclose(canonical.sum(), 1.0)


# ---------- data cleaning ----------
def test_clean_split_removes_missing_conflicts_and_duplicates():
    import pandas as pd

    df = pd.DataFrame({
        "text": ["good", "good", "bad", "bad", "", "mixed", "mixed", "ok"],
        "label": [2, 2, 0, 1, 1, 0, 2, 1],
    })
    cleaned, report = clean_split(df, "train")
    assert report["dropped_missing_or_empty"] == 1
    assert report["dropped_conflicting_labels"] == 4  # "bad" (2 labels) and "mixed" (2 labels)
    assert report["dropped_exact_duplicates"] == 1      # second "good"
    assert list(cleaned["text"]) == ["good", "ok"]


# ---------- metrics ----------
def test_metrics_match_hand_computed_values():
    y_true = [0, 0, 1, 1, 2, 2]
    y_pred = [0, 1, 1, 1, 2, 0]
    m = compute_metrics(y_true, y_pred)
    assert m["n_samples"] == 6
    assert m["accuracy"] == pytest.approx(4 / 6)
    assert m["per_class"]["neutral"]["precision"] == pytest.approx(2 / 3)
    assert m["per_class"]["neutral"]["recall"] == pytest.approx(1.0)
    assert m["confusion_matrix"]["matrix"][0] == [1, 1, 0]
    assert m["macro_f1"] == pytest.approx(np.mean([0.5, 0.8, 2 / 3]), abs=1e-6)


# ---------- artifact and prediction ----------
def test_lr_artifact_loads_and_outputs_valid_probabilities(lr_artifact):
    pipeline, bundle = load_lr_artifact(lr_artifact)
    assert bundle["classes"] == list(CLASSES)
    probs = predict_lr_proba(pipeline, ["I love it", "This is terrible", "It arrived Tuesday"])
    assert probs.shape == (3, 3)
    assert np.allclose(probs.sum(axis=1), 1.0)
    assert np.all((probs >= 0) & (probs <= 1))


def test_lr_explanation_returns_real_features_only(lr_artifact):
    pipeline, _ = load_lr_artifact(lr_artifact)
    phrases = explain_lr(pipeline, "I love this phone, it works great")
    assert phrases, "expected at least one feature from the text"
    text_tokens = set(tokenize("I love this phone, it works great"))
    for item in phrases:
        assert item["polarity"] in {"positive", "negative", "neutral"}
        for part in item["phrase"].split():
            assert part in text_tokens  # never invented words


def test_occlusion_explanation_uses_model_probabilities_only():
    def fake_probs(texts):
        # Positive score rises when "great" is present. Everything else is neutral.
        out = []
        for t in texts:
            p = 0.8 if "great" in t.split() else 0.1
            out.append([1 - p - 0.05, 0.05, p])  # negative, neutral, positive
        return np.array(out)

    result = occlusion_explain("the phone is great and fast", fake_probs)
    words = [p["phrase"] for p in result["phrases"]]
    assert words[0] == "great"
    assert result["phrases"][0]["polarity"] == "positive"


def test_occlusion_explanation_short_text_is_honest():
    result = occlusion_explain("ok", lambda t: np.array([[0.2, 0.6, 0.2]] * len(t)))
    assert result["phrases"] == []
    assert result["note"]
