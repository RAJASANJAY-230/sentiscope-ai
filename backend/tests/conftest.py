"""Test setup.

Every test writes to a temporary folder. The real artifacts/, metrics/ and data/ folders are
never touched. The tiny model trained here uses SYNTHETIC template sentences. It only checks
that the code path works. Its accuracy means nothing and is never reported anywhere.
"""
import os
import tempfile
from pathlib import Path

_TMP = Path(tempfile.mkdtemp(prefix="sentiscope_tests_"))
os.environ["SENTISCOPE_ARTIFACTS_DIR"] = str(_TMP / "artifacts")
os.environ["SENTISCOPE_METRICS_DIR"] = str(_TMP / "metrics")
os.environ["SENTISCOPE_DATA_DIR"] = str(_TMP / "data")
os.environ["SENTISCOPE_DATABASE_URL"] = f"sqlite:///{_TMP / 'test.db'}"

import pandas as pd  # noqa: E402
import pytest  # noqa: E402

from ml.constants import ARTIFACTS_DIR, CLASSES  # noqa: E402

PRODUCTS = ["phone", "camera", "package", "service", "battery", "laptop", "headphones", "app"]
TEMPLATES = {
    "positive": ["I love this {x}, it works great.", "Excellent {x}, really happy with it.",
                 "Amazing quality {x}, highly recommend!", "Thank you, the {x} was fantastic."],
    "negative": ["This {x} is terrible, I am disappointed.", "I hate the {x}, worst purchase.",
                 "Not happy with the {x}, it broke.", "Never buying this {x} again, awful."],
    "neutral": ["The {x} arrived on Tuesday.", "The {x} is a standard model.",
                "The price of the {x} is listed on the page.", "I received the {x} in a brown box."],
}


def synthetic_frame(split: str) -> pd.DataFrame:
    rows = []
    for label, templates in TEMPLATES.items():
        for t_idx, template in enumerate(templates):
            for p_idx, product in enumerate(PRODUCTS):
                in_val = (p_idx + t_idx) % 4 == 0
                if (split == "validation") == in_val:
                    rows.append({"text": template.format(x=product), "label": label})
    return pd.DataFrame(rows)


@pytest.fixture(scope="session")
def synthetic_csvs() -> dict:
    folder = _TMP / "csv"
    folder.mkdir(parents=True, exist_ok=True)
    paths = {}
    for split in ("train", "validation", "test"):
        path = folder / f"{split}.csv"
        synthetic_frame(split if split != "test" else "validation").to_csv(path, index=False)
        paths[split] = str(path)
    return paths


@pytest.fixture(scope="session")
def lr_artifact(synthetic_csvs):
    """Train the Logistic Regression pipeline on the synthetic fixture (plumbing test only)."""
    from ml.predict import save_lr_artifact
    from ml.preprocess import tokenize  # noqa: F401
    from ml.train import build_pipeline

    label_index = {c: i for i, c in enumerate(CLASSES)}
    train = pd.read_csv(synthetic_csvs["train"])
    pipe = build_pipeline(C=2.0)
    pipe.fit(train["text"], train["label"].map(label_index))
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    save_lr_artifact(pipe, path=ARTIFACTS_DIR / "lr_pipeline.joblib", C=2.0, seed=42,
                     dataset="synthetic test fixture", dataset_source="tests/conftest.py")
    return ARTIFACTS_DIR / "lr_pipeline.joblib"


@pytest.fixture()
def client(lr_artifact):
    from fastapi.testclient import TestClient

    from app.database.session import Base, engine
    from app.main import app

    Base.metadata.drop_all(bind=engine)
    with TestClient(app) as test_client:
        yield test_client
    Base.metadata.drop_all(bind=engine)
