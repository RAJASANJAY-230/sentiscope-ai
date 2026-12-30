"""Real-code-path tests for the transformer classifier using a TINY randomly initialized RoBERTa.

No internet and no pretrained weights are used. The tiny model only checks the plumbing:
label mapping, probability shape and sums, batch inference, and long-text chunking.
Its predictions are meaningless and are never reported.
"""
import json

import numpy as np
import pytest

pytest.importorskip("torch")
pytest.importorskip("transformers")


@pytest.fixture(scope="module")
def tiny_roberta_dir(tmp_path_factory):
    import torch  # noqa: F401
    from tokenizers import Tokenizer, models, pre_tokenizers
    from transformers import PreTrainedTokenizerFast, RobertaConfig, RobertaForSequenceClassification

    folder = tmp_path_factory.mktemp("tiny_roberta")
    words = ["<s>", "</s>", "<pad>", "<unk>"] + [f"w{i}" for i in range(200)] + [
        "great", "terrible", "not", "good", "bad", "arrived", "tuesday", "@user", "http"]
    vocab = {w: i for i, w in enumerate(words)}
    tok = Tokenizer(models.WordLevel(vocab, unk_token="<unk>"))
    tok.pre_tokenizer = pre_tokenizers.Whitespace()
    fast = PreTrainedTokenizerFast(tokenizer_object=tok, bos_token="<s>", eos_token="</s>",
                                   pad_token="<pad>", unk_token="<unk>", cls_token="<s>", sep_token="</s>",
                                   model_max_length=512)
    fast.save_pretrained(folder)

    config = RobertaConfig(
        vocab_size=len(words), hidden_size=32, num_hidden_layers=1, num_attention_heads=2,
        intermediate_size=37, max_position_embeddings=514, num_labels=3,
        id2label={0: "negative", 1: "neutral", 2: "positive"},
        label2id={"negative": 0, "neutral": 1, "positive": 2},
        pad_token_id=2, bos_token_id=0, eos_token_id=1,
    )
    torch.manual_seed(0)
    RobertaForSequenceClassification(config).save_pretrained(folder)
    return str(folder)


@pytest.fixture(scope="module")
def tiny_classifier(tiny_roberta_dir):
    from ml.transformer import RobertaClassifier

    return RobertaClassifier(tiny_roberta_dir, batch_size=4)


def test_label_mapping_is_read_from_config(tiny_classifier):
    assert tiny_classifier.perm == [0, 1, 2]


def test_batch_inference_probabilities_are_valid(tiny_classifier):
    texts = ["great product", "terrible service not good", "arrived tuesday", "bad"]
    probs, chunks = tiny_classifier.predict_proba(texts)
    assert probs.shape == (4, 3)
    assert np.allclose(probs.sum(axis=1), 1.0, atol=1e-5)
    assert chunks == [1, 1, 1, 1]


def test_single_and_batch_predictions_agree(tiny_classifier):
    single, _ = tiny_classifier.predict_proba(["great product"])
    batch, _ = tiny_classifier.predict_proba(["great product", "bad", "not good"])
    assert np.allclose(single[0], batch[0], atol=1e-5)


def test_long_text_is_chunked_not_truncated(tiny_classifier):
    sentence = "great product arrived tuesday."
    long_text = " ".join([sentence] * 200)  # well over the token limit
    probs, chunks = tiny_classifier.predict_proba([long_text])
    assert chunks[0] > 1
    assert np.allclose(probs.sum(axis=1), 1.0, atol=1e-5)


def test_model_is_in_eval_mode_and_inference_leaves_no_grads(tiny_classifier):
    import torch

    _ = tiny_classifier.predict_proba(["great"])
    assert tiny_classifier.model.training is False
    assert all(not p.requires_grad or p.grad is None for p in tiny_classifier.model.parameters())


def test_bad_label_names_are_rejected(tiny_roberta_dir, tmp_path, monkeypatch):
    from transformers import RobertaConfig
    import shutil

    from ml import transformer as tr

    bad_dir = tmp_path / "bad"
    shutil.copytree(tiny_roberta_dir, bad_dir)
    cfg_path = bad_dir / "config.json"
    cfg = json.loads(cfg_path.read_text())
    cfg["id2label"] = {"0": "joy", "1": "neutral", "2": "positive"}
    cfg_path.write_text(json.dumps(cfg))
    with pytest.raises(ValueError):
        tr.RobertaClassifier(str(bad_dir))
    assert RobertaConfig  # imported for parity with other tests
