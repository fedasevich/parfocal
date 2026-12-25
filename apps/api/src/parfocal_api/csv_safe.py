from collections.abc import Mapping
from typing import Any

FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")


def cell_safe(text: str) -> str:
    return f"'{text}" if text.startswith(FORMULA_STARTS) else text


def safe_row[K: str](row: Mapping[K, Any]) -> dict[K, Any]:
    return {
        key: cell_safe(value) if isinstance(value, str) else value for key, value in row.items()
    }
