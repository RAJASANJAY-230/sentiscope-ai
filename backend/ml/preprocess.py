"""Text preprocessing for the TF-IDF + Logistic Regression model.

Design goals (from the project spec):
- Keep negations. "not", "no", "never" and the "n't" contractions are preserved as
  real tokens, so bigram features like "not good" can be learned.
- Keep emphasis signals: repeated punctuation ("!!!") and emojis become tokens.
- Remove noise that does not carry sentiment: URLs and @mentions become placeholders.

The same tokenizer is pickled inside the trained joblib artifact by reference,
so this module must stay importable under the same name.
"""
import re

URL_RE = re.compile(r"(https?://\S+|www\.\S+)")
MENTION_RE = re.compile(r"@\w+")
IRREGULAR_CONTRACTIONS = {
    "can't": "can not",
    "cannot": "can not",
    "won't": "will not",
    "shan't": "shall not",
    "ain't": "is not",
}
IRREGULAR_RE = re.compile(r"\b(" + "|".join(re.escape(k) for k in IRREGULAR_CONTRACTIONS) + r")\b")
NT_RE = re.compile(r"\b(\w+)n't\b")  # didn't -> did not, isn't -> is not, wouldn't -> would not
REPEAT_LETTERS_RE = re.compile(r"([a-z])\1{2,}")  # "soooo" -> "soo"
TOKEN_RE = re.compile(r"\w+(?:'\w+)?|[!?]+|[^\w\s]")

NEGATION_WORDS = frozenset(
    {"not", "no", "never", "nor", "neither", "nothing", "nobody", "none", "cannot", "can not"}
)


def normalize_text(text: str) -> str:
    """Lowercase, replace URLs/mentions, and expand negative contractions."""
    text = text.lower().strip()
    text = URL_RE.sub(" urltoken ", text)
    text = MENTION_RE.sub(" usertoken ", text)
    text = IRREGULAR_RE.sub(lambda m: IRREGULAR_CONTRACTIONS[m.group(1)], text)
    text = NT_RE.sub(r"\1 not", text)
    text = REPEAT_LETTERS_RE.sub(r"\1\1", text)
    return text


def tokenize(text: str) -> list[str]:
    """Tokenizer used by the TF-IDF vectorizer.

    Words, contractions, punctuation runs ("!!", "?"), and single symbols/emojis
    are each kept as tokens. Negation words survive as normal tokens.
    """
    return TOKEN_RE.findall(normalize_text(str(text)))


def contains_negation(text: str) -> bool:
    """Utility used by diagnostics to group negation test cases."""
    tokens = tokenize(text)
    return any(tok in NEGATION_WORDS for tok in tokens)
