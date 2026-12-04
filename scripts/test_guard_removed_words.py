import json
import tempfile
import unittest
from pathlib import Path

from guard_removed_words import (
    CATALOG_ALLOWED,
    CATALOG_PATH,
    MODEL_ALLOWED,
    OPENAPI_ALLOWED,
    OPENAPI_PATH,
    found,
)


def write_file(root: Path, relative: Path, content: str) -> None:
    target = root / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8")


class GuardRemovedWordsTest(unittest.TestCase):
    def test_fails_on_planted_openapi_catalog_and_model_names(self) -> None:
        openapi = {
            "paths": {
                "/api/projects/{project_id}/cases": {
                    "get": {
                        "operationId": "listPatientCases",
                        "parameters": [{"name": "privacy_mode"}],
                    }
                },
                "/api/projects/{project_id}/folders": {
                    "get": {
                        "operationId": "listFolders",
                        "parameters": [{"name": "case_sensitive"}],
                    }
                },
            },
            "components": {
                "schemas": {
                    "ClinicalNote": {"properties": {"case_id": {"type": "string"}}},
                    "CoSignChoice": {"enum": ["cosign", "approve"]},
                    "Showcase": {"properties": {"lowercase": {"type": "string"}}},
                    "ExportedEvent": {"properties": {"emergency": {"type": "boolean"}}},
                }
            },
        }
        catalog = "\n\n".join(
            [
                'msgid ""\nmsgstr ""',
                'msgid "Open this case in the viewer"\nmsgstr "Open this case in the viewer"',
                'msgid "Patient details stay hidden"\nmsgstr "Patient details stay hidden"',
                'msgid "Clinical project settings"\nmsgstr "Clinical project settings"',
                'msgid "Saved in case the link drops"\nmsgstr "Saved in case the link drops"',
                'msgid "Filter is case-sensitive"\nmsgstr "Filter is case-sensitive"',
                'msgid "Use case and test case in lower case"\nmsgstr "ok"',
                'msgid "Emergency"\nmsgstr "Emergency"',
            ]
        )
        model = (
            "from sqlalchemy import Column, String, Table\n"
            "from parfocal_common.db import metadata\n\n"
            'bad_cases = Table("cases", metadata, Column("patient_id", String))\n'
            'site_validations = Table("site_validations", metadata, '
            'Column("specimen_type", String))\n'
            'folders = Table("folders", metadata, Column("name", String))\n'
        )
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            write_file(root, OPENAPI_PATH, json.dumps(openapi))
            write_file(root, CATALOG_PATH, catalog)
            write_file(root, Path("apps/api/src/parfocal_api/tables/planted.py"), model)
            hits = sorted(found(root))
        self.assertEqual(
            hits,
            [
                "en.po:Clinical project settings",
                "en.po:Open this case in the viewer",
                "en.po:Patient details stay hidden",
                "model:column:cases.patient_id",
                "model:table:cases",
                "openapi:enum:CoSignChoice=cosign",
                "openapi:operation:listPatientCases",
                "openapi:param:GET /api/projects/{project_id}/cases:privacy_mode",
                "openapi:path:/api/projects/{project_id}/cases",
                "openapi:property:ClinicalNote.case_id",
                "openapi:schema:ClinicalNote",
                "openapi:schema:CoSignChoice",
            ],
        )

    def test_every_allowlist_entry_has_a_reason(self) -> None:
        for table in (OPENAPI_ALLOWED, CATALOG_ALLOWED, MODEL_ALLOWED):
            for key, reason in table.items():
                self.assertTrue(reason.strip(), key)

    def test_the_repository_is_clean(self) -> None:
        self.assertEqual(found(Path(__file__).resolve().parent.parent), [])


if __name__ == "__main__":
    unittest.main()
