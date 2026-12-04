import ast
import itertools
import json
import re
import sys
from pathlib import Path
from typing import Any

OPENAPI_PATH = Path("packages/api-client/openapi.json")
CATALOG_PATH = Path("apps/web/src/locales/en.po")
MODEL_DIRS = (
    Path("apps/api/src/parfocal_api/tables"),
    Path("packages/py-common/src/parfocal_common"),
)

REMOVED_TOKENS = frozenset(
    {
        "case",
        "cases",
        "patient",
        "patients",
        "clinical",
        "specimen",
        "specimens",
        "cosign",
        "emergency",
    }
)
REMOVED_PAIRS = frozenset({("privacy", "mode"), ("co", "sign")})
ENGLISH_CASE_PAIRS = frozenset(
    {
        ("case", "sensitive"),
        ("case", "insensitive"),
        ("in", "case"),
        ("test", "case"),
        ("test", "cases"),
        ("use", "case"),
        ("use", "cases"),
        ("lower", "case"),
        ("upper", "case"),
        ("edge", "case"),
        ("edge", "cases"),
        ("worst", "case"),
        ("best", "case"),
        ("base", "case"),
        ("snake", "case"),
        ("camel", "case"),
        ("title", "case"),
        ("switch", "case"),
    }
)

ORDINARY_ENGLISH_CASE = re.compile(
    r"\b(?:"
    r"case[- ](?:in)?sensitive"
    r"|(?:just\s+)?in\s+case"
    r"|in\s+(?:any|either|that|this|which)\s+case"
    r"|in\s+(?:some|most|both|all|rare|such)\s+cases"
    r"|(?:test|use|edge|worst|best|base|lower|upper|title|sentence|snake|camel|switch)\s+cases?"
    r")\b",
    re.IGNORECASE,
)

CATALOG_REMOVED = re.compile(
    r"\b(?:cases?|patients?|clinical|specimens?|co-?signs?|emergency|privacy[\s_-]mode)\b",
    re.IGNORECASE,
)

OPENAPI_ALLOWED: dict[str, str] = {
    "property:ExportedEvent.emergency": (
        "Signed v1 audit export marks historical project.emergency-access rows"
    ),
    "property:SiteValidation.cases": (
        "Validation example count in site_validations and its audit details"
    ),
    "property:SiteValidation.specimen_type": (
        "Biological tissue type on site_validations, kept without a migration"
    ),
    "property:ValidationRun.specimen_type": (
        "Biological tissue type input for site_validations, kept without a migration"
    ),
}

CATALOG_ALLOWED: dict[str, str] = {
    "Emergency": "Audit log badge for historical project.emergency-access rows",
}

MODEL_ALLOWED: dict[str, str] = {
    "column:site_validations.specimen_type": (
        "Biological tissue type on model validation reports, kept without a migration"
    ),
}


def identifier_tokens(text: str) -> list[str]:
    split = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", text)
    split = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1_\2", split)
    return [token.lower() for token in re.findall(r"[A-Za-z0-9]+", split)]


def identifier_has_removed_word(text: str) -> bool:
    tokens = identifier_tokens(text)
    pairs = list(itertools.pairwise(tokens))
    if any(pair in REMOVED_PAIRS for pair in pairs):
        return True
    skipped_indices: set[int] = set()
    for index, pair in enumerate(pairs):
        if pair in ENGLISH_CASE_PAIRS:
            skipped_indices.add(index)
            skipped_indices.add(index + 1)
    return any(
        token in REMOVED_TOKENS and index not in skipped_indices
        for index, token in enumerate(tokens)
    )


def check_openapi(root: Path) -> list[str]:
    file = root / OPENAPI_PATH
    if not file.is_file():
        return []
    document: dict[str, Any] = json.loads(file.read_text(encoding="utf-8"))
    hits: list[str] = []

    def check(key: str, text: str) -> None:
        if key not in OPENAPI_ALLOWED and identifier_has_removed_word(text):
            hits.append(f"openapi:{key}")

    for path, item in sorted(document.get("paths", {}).items()):
        check(f"path:{path}", path)
        if not isinstance(item, dict):
            continue
        for param in item.get("parameters", []):
            if isinstance(param, dict) and isinstance(param.get("name"), str):
                check(f"param:{path}:{param['name']}", param["name"])
        for method, operation in sorted(item.items()):
            if not isinstance(operation, dict):
                continue
            op_id = operation.get("operationId")
            if isinstance(op_id, str):
                check(f"operation:{op_id}", op_id)
            for param in operation.get("parameters", []):
                if isinstance(param, dict) and isinstance(param.get("name"), str):
                    name = param["name"]
                    check(f"param:{method.upper()} {path}:{name}", name)

    schemas = document.get("components", {}).get("schemas", {})
    for schema_name, schema in sorted(schemas.items()):
        check(f"schema:{schema_name}", schema_name)
        if not isinstance(schema, dict):
            continue
        for prop_name in sorted(schema.get("properties", {})):
            check(f"property:{schema_name}.{prop_name}", prop_name)
        for value in schema.get("enum", []):
            if isinstance(value, str):
                check(f"enum:{schema_name}={value}", value)
    return hits


def po_msgids(text: str) -> list[str]:
    messages: list[str] = []
    current: list[str] | None = None
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if line.startswith("msgid "):
            if current is not None:
                messages.append("".join(current))
            current = [ast.literal_eval(line[6:])]
        elif current is not None and line.startswith('"'):
            current.append(ast.literal_eval(line))
        elif current is not None:
            messages.append("".join(current))
            current = None
    if current is not None:
        messages.append("".join(current))
    return [message for message in messages if message]


def catalog_message_has_removed_word(message: str) -> bool:
    cleaned = ORDINARY_ENGLISH_CASE.sub(" ", message)
    return CATALOG_REMOVED.search(cleaned) is not None


def check_catalog(root: Path) -> list[str]:
    file = root / CATALOG_PATH
    if not file.is_file():
        return []
    hits: list[str] = []
    for message in po_msgids(file.read_text(encoding="utf-8")):
        if message not in CATALOG_ALLOWED and catalog_message_has_removed_word(message):
            hits.append(f"en.po:{message}")
    return hits


def first_string_arg(call: ast.Call) -> str | None:
    if call.args and isinstance(call.args[0], ast.Constant) and isinstance(call.args[0].value, str):
        return call.args[0].value
    return None


def call_name(node: ast.expr) -> str | None:
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        return node.attr
    return None


def extract_model_names(tree: ast.AST) -> list[tuple[str, str]]:
    found: list[tuple[str, str]] = []
    table_nodes: set[int] = set()
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call) or call_name(node.func) != "Table":
            continue
        table_name = first_string_arg(node)
        if table_name is None:
            continue
        found.append((f"table:{table_name}", table_name))
        for child in ast.walk(node):
            if not isinstance(child, ast.Call):
                continue
            callee = call_name(child.func)
            if callee in {"Column", "person_column"}:
                table_nodes.add(id(child))
                col_name = first_string_arg(child)
                if col_name is not None:
                    found.append((f"column:{table_name}.{col_name}", col_name))
    for node in ast.walk(tree):
        if (
            isinstance(node, ast.Call)
            and id(node) not in table_nodes
            and call_name(node.func) == "Column"
        ):
            col_name = first_string_arg(node)
            if col_name is not None:
                found.append((f"column:{col_name}", col_name))
    return found


def check_models(root: Path) -> list[str]:
    hits: list[str] = []
    for relative in MODEL_DIRS:
        directory = root / relative
        if not directory.is_dir():
            continue
        for file in sorted(directory.glob("*.py")):
            tree = ast.parse(file.read_text(encoding="utf-8"), filename=str(file))
            for key, name in extract_model_names(tree):
                if key not in MODEL_ALLOWED and identifier_has_removed_word(name):
                    hits.append(f"model:{key}")
    return hits


def found(root: Path) -> list[str]:
    return [*check_openapi(root), *check_catalog(root), *check_models(root)]


def main() -> int:
    hits = found(Path.cwd())
    for hit in hits:
        print(hit)
    if hits:
        print(
            f"Removed clinical or case word found ({len(hits)} uses). "
            "Use folder names or add a justified allowlist entry.",
            file=sys.stderr,
        )
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
