import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "lead"))

from affected import database_tests_for, ranked, specs_for

FILES = {
    "apps/web/src/card.tsx": '<div data-testid="object-card" />',
    "apps/web/e2e/card.spec.ts": 'page.getByTestId("object-card")',
    "apps/web/e2e/other.spec.ts": 'page.getByTestId("other-card")',
    "apps/web/e2e/changed.spec.ts": "nothing",
    "apps/web/e2e/signed-out-boot.spec.ts": "nothing",
    "apps/api/src/parfocal_api/report_links.py": "",
    "apps/api/tests/test_report_links.py": "",
    "apps/api/tests/test_uses.py": "from parfocal_api.report_links import one",
    "apps/api/tests/test_support.py": "from links_support import made",
    "apps/api/tests/test_away.py": "from parfocal_api.folders import two",
}


class AffectedTest(unittest.TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        for name, text in FILES.items():
            self.write(name, text)

    def write(self, name: str, text: str) -> None:
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def test_a_changed_component_picks_the_specs_that_look_for_it(self) -> None:
        changed = ["apps/web/src/card.tsx", "apps/web/e2e/changed.spec.ts"]
        self.assertEqual(specs_for(self.root, changed), ["e2e/changed.spec.ts", "e2e/card.spec.ts"])

    def test_a_changed_frame_of_the_app_picks_the_specs_that_draw(self) -> None:
        self.write("packages/ui/src/components/app-shell.tsx", "")
        self.write("apps/web/e2e/disagreements.spec.ts", "nothing")
        found = specs_for(self.root, ["packages/ui/src/components/app-shell.tsx"])
        self.assertEqual(found, ["e2e/disagreements.spec.ts"])

    def test_a_changed_page_picks_the_specs_that_open_its_address(self) -> None:
        self.write("apps/web/src/routes/tasks.$taskId.comments.tsx", "")
        self.write("apps/web/e2e/bell.spec.ts", r"toHaveURL(/\/tasks\/[0-9a-f-]+\/comments\?/)")
        found = specs_for(self.root, ["apps/web/src/routes/tasks.$taskId.comments.tsx"])
        self.assertEqual(found, ["e2e/bell.spec.ts"])

    def test_an_address_that_most_specs_open_picks_none_of_them(self) -> None:
        self.write("apps/web/src/routes/projects.$projectId.slides.$slideId.tsx", "")
        for number in range(26):
            self.write(f"apps/web/e2e/slide-{number}.spec.ts", "/projects/p/slides/s")
        found = specs_for(
            self.root, ["apps/web/src/routes/projects.$projectId.slides.$slideId.tsx"]
        )
        self.assertEqual(found, [])

    def test_a_changed_shared_component_picks_the_specs_that_look_for_its_slot(self) -> None:
        self.write("packages/ui/src/components/zone.tsx", '<section data-slot="zone" />')
        self.write("apps/web/e2e/shapes.spec.ts", """page.locator('[data-slot="zone"]')""")
        found = specs_for(self.root, ["packages/ui/src/components/zone.tsx"])
        self.assertEqual(found, ["e2e/shapes.spec.ts"])

    def test_a_change_to_the_start_of_the_app_picks_the_specs_of_signing_in(self) -> None:
        for file in ("apps/web/src/query-client.ts", "apps/web/src/session/ask.ts"):
            (self.root / file).parent.mkdir(parents=True, exist_ok=True)
            (self.root / file).write_text("")
            self.assertEqual(specs_for(self.root, [file]), ["e2e/signed-out-boot.spec.ts"])

    def test_a_changed_module_picks_its_own_tests_and_the_ones_that_import_it(self) -> None:
        found = database_tests_for(self.root, ["apps/api/src/parfocal_api/report_links.py"])
        self.assertEqual(
            found, ["apps/api/tests/test_report_links.py", "apps/api/tests/test_uses.py"]
        )

    def test_a_changed_test_helper_picks_the_tests_that_use_it(self) -> None:
        found = database_tests_for(self.root, ["apps/api/tests/links_support.py"])
        self.assertEqual(found, ["apps/api/tests/test_support.py"])

    def test_a_changed_list_of_routes_picks_the_suites_that_guard_every_route(self) -> None:
        guard = "apps/api/tests/test_tenant_isolation.py"
        (self.root / guard).write_text("")
        found = database_tests_for(self.root, ["packages/api-client/openapi.json"])
        self.assertEqual(found, [guard])

    def test_changed_tests_always_run_and_take_no_place_from_the_best_others(self) -> None:
        self.assertEqual(ranked(["a", "b"], {"c": 1, "d": 2}, 1), ["a", "b", "d"])
        self.assertEqual(ranked(["a", "b"], {"b": 3, "c": 1}, 0), ["a", "b"])


if __name__ == "__main__":
    unittest.main()
