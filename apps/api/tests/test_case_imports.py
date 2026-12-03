import uuid
from dataclasses import dataclass
from typing import Any

import pytest
from db_support import ApiAs
from workspace_support import join_project, make_project, make_workspace, owner

from parfocal_api.principals import MemberPrincipal
from parfocal_api.tables import Role

pytestmark = pytest.mark.db

HEADER = "case,slide,barcode,stain"


@dataclass(frozen=True)
class Lab:
    people: dict[str, MemberPrincipal]
    clinical: uuid.UUID
    de_identified: uuid.UUID


def lab(database: str) -> Lab:
    workspace = make_workspace(
        database, {"owner": Role.RESEARCHER, "viewer": Role.RESEARCHER, "outsider": Role.RESEARCHER}
    )
    clinical = make_project(database, workspace.tenant_id, "clinical")
    de_identified = make_project(database, workspace.tenant_id, "de-identified")
    for project in (clinical, de_identified):
        join_project(database, project, workspace.people["owner"], "owner")
        join_project(database, project, workspace.people["viewer"], "viewer")
    return Lab(workspace.people, clinical, de_identified)


def five_hundred_rows(tag: str) -> str:
    lines = [HEADER]
    for case in range(100):
        for slide in range(5):
            lines.append(f"S26-{tag}-{case:03d},A{slide + 1},{tag}-{case:03d}-{slide},H&E")
    return "\n".join(lines) + "\n"


def send(
    api: ApiAs, lab: Lab, project: uuid.UUID, text: str, *, dry_run: bool, who: str = "owner"
) -> Any:
    return api(lab.people[who]).post(
        f"/api/projects/{project}/case-imports", json={"csv": text, "dry_run": dry_run}
    )


def counts(database: str, project: uuid.UUID) -> tuple[int, int]:
    rows = owner(
        database,
        f"SELECT (SELECT count(*) FROM cases WHERE project_id = '{project}'), "
        f"(SELECT count(*) FROM slides WHERE project_id = '{project}')",
    )
    first, second = (int(str(value)) for value in rows[0])
    return first, second


def summary(report: dict[str, Any]) -> tuple[int, ...]:
    return (
        report["cases_created"],
        report["cases_existing"],
        report["slides_created"],
        report["slides_existing"],
    )


def test_a_500_row_file_imports_twice_without_duplicates(api: ApiAs, database: str) -> None:
    lab_ = lab(database)
    text = five_hundred_rows(uuid.uuid4().hex[:4])
    dry = send(api, lab_, lab_.clinical, text, dry_run=True)
    assert dry.status_code == 200, dry.text
    assert (dry.json()["rows"], summary(dry.json())) == (500, (100, 0, 500, 0))
    assert counts(database, lab_.clinical) == (0, 0)
    first = send(api, lab_, lab_.clinical, text, dry_run=False).json()
    assert (first["imported"], first["problems"]) == (True, [])
    assert summary(first) == (100, 0, 500, 0)
    again = send(api, lab_, lab_.clinical, text, dry_run=False).json()
    assert summary(again) == (0, 100, 0, 500)
    assert counts(database, lab_.clinical) == (100, 500)
    sources = owner(
        database, f"SELECT DISTINCT source FROM cases WHERE project_id = '{lab_.clinical}'"
    )
    assert sources == [("import",)]


def test_a_re_run_adds_only_new_slides(api: ApiAs, database: str) -> None:
    lab_ = lab(database)
    tag = uuid.uuid4().hex[:4]
    first = f"{HEADER}\nC-{tag},A1,,H&E\n"
    second = f"{HEADER}\nC-{tag},A1,,H&E\nC-{tag},A2,,\nD-{tag},B1,,\n"
    send(api, lab_, lab_.clinical, first, dry_run=False)
    report = send(api, lab_, lab_.clinical, second, dry_run=False).json()
    assert summary(report) == (1, 1, 2, 1)
    assert counts(database, lab_.clinical) == (2, 3)


PROBLEMS = f"{HEADER},colour\n,A1,,,\n~,A1,,,\nC1,A1,BC-1,,\nC1,A1,,,\nC1,A2,BC-1,,\n"


def test_problems_are_named_by_row_and_nothing_is_written(api: ApiAs, database: str) -> None:
    lab_ = lab(database)
    report = send(api, lab_, lab_.clinical, PROBLEMS, dry_run=False).json()
    assert report["imported"] is False
    assert [(p["row"], p["column"]) for p in report["problems"]] == [
        (1, None),
        (2, "case"),
        (3, "case"),
        (5, "slide"),
        (6, "barcode"),
    ]
    assert counts(database, lab_.clinical) == (0, 0)


def test_existing_barcodes_are_checked(api: ApiAs, database: str) -> None:
    lab_ = lab(database)
    send(api, lab_, lab_.clinical, f"{HEADER}\nC1,A1,BC-9,\n", dry_run=False)
    clash = send(
        api,
        lab_,
        lab_.clinical,
        f"{HEADER}\nC1,A1,BC-9,\nC2,B1,BC-9,\n",
        dry_run=True,
    ).json()
    assert [(p["row"], p["column"], p["message"]) for p in clash["problems"]] == [
        (3, "barcode", "The barcode is used on row 2"),
        (3, "barcode", "Another slide has this barcode"),
    ]


def test_only_project_owners_import(api: ApiAs, database: str) -> None:
    lab_ = lab(database)
    text = "case\nC1\n"
    viewer = send(api, lab_, lab_.clinical, text, dry_run=True, who="viewer")
    assert (viewer.status_code, viewer.json()["code"]) == (403, "project-owners-only")
    assert send(api, lab_, lab_.clinical, text, dry_run=True, who="outsider").status_code == 404
    bad = send(api, lab_, lab_.clinical, "slide,barcode\nA1,x\n", dry_run=True)
    assert (bad.status_code, bad.json()["code"]) == (400, "not-a-csv")
