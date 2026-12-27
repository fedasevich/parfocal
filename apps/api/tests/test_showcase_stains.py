import json
from pathlib import Path

from parfocal_api.showcase_results import folder_of, model_cells
from parfocal_api.showcase_stains import STAIN_EXAMPLE
from parfocal_api.showcase_workspaces import STAINED_SLIDE

RUN = json.loads((folder_of(STAINED_SLIDE.file, STAIN_EXAMPLE) / "run.json").read_text())


def test_the_nuclei_of_the_example_lie_on_its_slide() -> None:
    found = model_cells(STAINED_SLIDE.file, STAIN_EXAMPLE)
    assert found is not None
    assert found.classes == ["Nucleus"]
    assert len(found.cells) == RUN["cells"] > 1000
    for cell in found.cells:
        assert min(cell.ring) >= 0
        assert max(cell.ring) <= RUN["side"]


def test_the_example_names_its_source_and_licence() -> None:
    assert RUN["source"].startswith("https://doi.org/")
    assert RUN["license"] == "CC BY 4.0"
    readme = (Path(STAIN_EXAMPLE) / "README.md").read_text()
    assert RUN["source"] in readme
    assert RUN["license"] in readme
