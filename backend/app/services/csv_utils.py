"""CSV parsing and validation for uploads and pasted comments.

Rules:
- Size is checked before parsing (SENTISCOPE_MAX_UPLOAD_MB).
- Files must be UTF-8 (a BOM is accepted).
- Malformed rows (wrong number of columns) are kept and marked as failed, not dropped silently.
- The row count is capped (SENTISCOPE_MAX_BATCH_ROWS).
"""
from __future__ import annotations

import csv
import io
from dataclasses import dataclass, field

from app.core.config import settings

TEXT_COLUMN_HINTS = ("text", "comment", "comments", "review", "feedback", "message", "content")


class CsvValidationError(ValueError):
    """Raised with a message that is safe to show to the user."""


@dataclass
class ParsedRow:
    row_number: int           # 1-based data row number (header excluded)
    original: dict[str, str]
    error: str | None = None


@dataclass
class ParsedCsv:
    columns: list[str]
    rows: list[ParsedRow] = field(default_factory=list)


def _clean_headers(raw: list[str]) -> list[str]:
    seen: dict[str, int] = {}
    headers = []
    for i, h in enumerate(raw):
        name = h.strip() or f"column_{i + 1}"
        if name in seen:
            seen[name] += 1
            name = f"{name}_{seen[name]}"
        else:
            seen[name] = 1
        headers.append(name)
    return headers


def parse_csv_bytes(data: bytes) -> ParsedCsv:
    if len(data) > settings.max_upload_bytes:
        mb = settings.max_upload_bytes // (1024 * 1024)
        raise CsvValidationError(f"File is larger than {mb} MB. Split it into smaller files.")
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise CsvValidationError(
            "The file is not UTF-8 encoded. Save it as 'CSV UTF-8' and upload it again.") from exc
    return parse_csv_text(text)


def parse_csv_text(text: str) -> ParsedCsv:
    reader = csv.reader(io.StringIO(text))
    try:
        header = next(reader)
    except StopIteration as exc:
        raise CsvValidationError("The file is empty.") from exc
    columns = _clean_headers(header)
    if not any(c.strip() for c in header):
        raise CsvValidationError("The header row is empty.")

    parsed = ParsedCsv(columns=columns)
    for raw in reader:
        if not raw or all(not cell.strip() for cell in raw):
            continue  # ignore fully blank lines
        if len(parsed.rows) >= settings.max_batch_rows:
            raise CsvValidationError(
                f"This file has more than {settings.max_batch_rows} rows. "
                "Split it into smaller batches or raise SENTISCOPE_MAX_BATCH_ROWS.")
        row_number = len(parsed.rows) + 1
        if len(raw) != len(columns):
            parsed.rows.append(ParsedRow(
                row_number=row_number,
                original={},
                error=f"Malformed row: expected {len(columns)} columns, found {len(raw)}.",
            ))
            continue
        parsed.rows.append(ParsedRow(row_number=row_number, original=dict(zip(columns, raw))))
    if not parsed.rows:
        raise CsvValidationError("The file has a header but no data rows.")
    return parsed


def parse_pasted_comments(text: str) -> ParsedCsv:
    """Pasted comments, one per line, become a single-column table named 'comment'."""
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    if not lines:
        raise CsvValidationError("Paste at least one comment, one per line.")
    if len(lines) > settings.max_batch_rows:
        raise CsvValidationError(
            f"You pasted {len(lines)} lines. The limit is {settings.max_batch_rows} per batch.")
    rows = [ParsedRow(row_number=i + 1, original={"comment": ln}) for i, ln in enumerate(lines)]
    return ParsedCsv(columns=["comment"], rows=rows)


def suggest_text_column(columns: list[str]) -> str | None:
    lowered = {c.lower(): c for c in columns}
    for hint in TEXT_COLUMN_HINTS:
        if hint in lowered:
            return lowered[hint]
    return columns[0] if columns else None
