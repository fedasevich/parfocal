import json
import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import pytest
import tifffile
from db_support import ApiAs, api_settings
from fastapi.testclient import TestClient
from fixture_support import fixture_path
from link_support import Site, serving
from upload_support import keys_under, run_worker, send_file, single, start_upload, status_of
from workspace_support import join_project, make_folder, make_project, make_workspace, owner

from parfocal_api.app import create_app
from parfocal_api.principals import MemberPrincipal, Principal, ServicePrincipal
from parfocal_api.tables import Role
from parfocal_common.ingest import restricted_prefix, restricted_ranges_key, slide_prefix

pytestmark = [pytest.mark.db, pytest.mark.usefixtures("storage", "slide_bytes")]

SLIDE = "labelled.ome.tiff"
SOURCE = "synthetic-zlib.ome.tiff"
TILE = 256
PIXELS_PER_CENTIMETRE = 2e4
CASE_LABEL = "S26-4711"


@dataclass(frozen=True)
class Study:
    tenant_id: uuid.UUID
    lead: MemberPrincipal
    colleague: MemberPrincipal
    first: uuid.UUID
    second: uuid.UUID


@pytest.fixture
def study(database: str) -> Study:
    workspace = make_workspace(
        database,
        {"lead": Role.RESEARCHER, "colleague": Role.RESEARCHER},
        admins=("lead",),
    )
    first = make_project(database, workspace.tenant_id)
    second = make_project(database, workspace.tenant_id)
    for project in (first, second):
        join_project(database, project, workspace.people["lead"], "owner")
        join_project(database, project, workspace.people["colleague"], "viewer")
    return Study(
        workspace.tenant_id,
        workspace.people["lead"],
        workspace.people["colleague"],
        first,
        second,
    )


def write_labelled_slide(path: Path) -> bytes:
    with tifffile.TiffFile(fixture_path(SOURCE)) as source:
        levels = [level.asarray() for level in source.series[0].levels]
    with tifffile.TiffWriter(path, ome=True) as tiff:
        tiff.write(
            levels[0],
            photometric="rgb",
            tile=(TILE, TILE),
            compression="zlib",
            subifds=len(levels) - 1,
            resolution=(PIXELS_PER_CENTIMETRE, PIXELS_PER_CENTIMETRE),
            resolutionunit="CENTIMETER",
            metadata={"axes": "YXS", "Name": "slide", "PhysicalSizeX": 0.5, "PhysicalSizeY": 0.5},
        )
        for index, level in enumerate(levels[1:], start=1):
            tiff.write(
                level,
                photometric="rgb",
                tile=(TILE, TILE),
                compression="zlib",
                subfiletype=1,
                resolution=(PIXELS_PER_CENTIMETRE / 2**index, PIXELS_PER_CENTIMETRE / 2**index),
                resolutionunit="CENTIMETER",
            )
        noise = np.random.default_rng(7)
        for name, shape in (("label", (120, 160, 3)), ("macro", (160, 400, 3))):
            tiff.write(
                noise.integers(0, 255, shape, dtype=np.uint8),
                photometric="rgb",
                metadata={"axes": "YXS", "Name": name},
            )
    return path.read_bytes()


@pytest.fixture
def slide_bytes(tmp_path: Path) -> bytes:
    return write_labelled_slide(tmp_path / SLIDE)


@pytest.fixture
def site() -> Iterator[Site]:
    with serving() as served:
        yield served


@pytest.fixture
def linked(database: str, site: Site) -> Iterator[ApiAs]:
    settings = api_settings(database).model_copy(update={"link_trusted_origins": [site.origin]})
    app = create_app(settings)
    with TestClient(app) as client:
        yield ApiAs(app, client)


def uploaded(
    api: ApiAs,
    database: str,
    study: Study,
    who: Principal,
    project: uuid.UUID,
    work: Path,
    **meta: Any,
) -> uuid.UUID:
    data = (work.parent / SLIDE).read_bytes()
    upload = start_upload(api, who, project, SLIDE, len(data), **meta)
    send_file(api, who, upload, data)
    run_worker(database, study.tenant_id, work)
    return published(database, upload["uploadId"])


def published(database: str, upload_id: str) -> uuid.UUID:
    [found] = owner(database, f"SELECT id FROM slides WHERE upload_id = '{upload_id}'")
    return uuid.UUID(str(found[0]))


def label_of(database: str, slide_id: uuid.UUID) -> str:
    return str(single(database, f"SELECT label FROM slides WHERE id = '{slide_id}'")[0])


def holds_no_label_or_macro(study: Study, slide_id: uuid.UUID) -> None:
    assert keys_under(restricted_prefix(study.tenant_id, slide_id)) == set()
    assert restricted_ranges_key(study.tenant_id, slide_id).removeprefix(
        slide_prefix(study.tenant_id, slide_id)
    ) in keys_under(slide_prefix(study.tenant_id, slide_id))


def test_an_upload_into_any_project_gets_a_neutral_label_and_no_label_or_macro(
    api: ApiAs, database: str, study: Study, tmp_path: Path
) -> None:
    slide_id = uploaded(api, database, study, study.lead, study.first, tmp_path / "work")
    assert label_of(database, slide_id) == "Slide 1"
    holds_no_label_or_macro(study, slide_id)


def test_a_service_account_upload_gets_a_neutral_label_and_no_label_or_macro(
    api: ApiAs, database: str, study: Study, tmp_path: Path
) -> None:
    account = uuid.UUID(
        str(
            owner(
                database,
                "INSERT INTO service_accounts (tenant_id, name, scopes) "
                f"VALUES ('{study.tenant_id}', 'Scanner hook', '{{upload-slides}}') RETURNING id",
            )[0][0]
        )
    )
    service = ServicePrincipal(account, study.tenant_id, frozenset({"upload-slides"}))
    slide_id = uploaded(api, database, study, service, study.first, tmp_path / "work")
    assert label_of(database, slide_id) == "Slide 1"
    holds_no_label_or_macro(study, slide_id)


def test_a_link_import_gets_a_neutral_label_and_no_label_or_macro(
    linked: ApiAs, database: str, study: Study, site: Site, slide_bytes: bytes, tmp_path: Path
) -> None:
    site.index("/scans/", [SLIDE])
    site.file(f"/scans/{SLIDE}", slide_bytes)
    started = linked(study.lead).post(
        f"/api/projects/{study.first}/link-imports",
        json={"address": site.url("/scans/"), "names": [SLIDE]},
    )
    assert started.status_code == 202, started.text
    [item] = started.json()["started"]
    run_worker(database, study.tenant_id, tmp_path / "work", (site.origin,))
    assert status_of(linked, study.lead, {"uploadId": item["upload_id"]})["status"] == "ready"
    slide_id = published(database, item["upload_id"])
    assert label_of(database, slide_id) == "Slide 1"
    holds_no_label_or_macro(study, slide_id)


def copy(api: ApiAs, who: Principal, project: uuid.UUID, slide_ids: list[uuid.UUID]) -> Any:
    return api(who).post(
        f"/api/projects/{project}/slide-copies", json={"slide_ids": [str(s) for s in slide_ids]}
    )


def test_a_copy_between_any_two_projects_names_the_folder_like_the_source_folder(
    api: ApiAs, database: str, study: Study, tmp_path: Path
) -> None:
    folder = make_folder(database, study.tenant_id, study.first, CASE_LABEL)
    other = make_folder(database, study.tenant_id, study.first, "S26-4712")
    source = uploaded(
        api,
        database,
        study,
        study.lead,
        study.first,
        tmp_path / "work",
        folder_id=str(folder),
    )
    second = uploaded(
        api,
        database,
        study,
        study.lead,
        study.first,
        tmp_path / "work",
        folder_id=str(other),
    )
    owner(database, f"UPDATE slides SET barcode = 'BC-99812' WHERE id = '{source}'")

    copied_batch = copy(api, study.lead, study.second, [source, second])
    assert copied_batch.status_code == 200, copied_batch.text
    made, made_other = copied_batch.json()["copies"]
    assert made["source_slide_id"] == str(source)
    assert made["folder_name"] == CASE_LABEL
    assert made_other["folder_name"] == "S26-4712"
    copied = uuid.UUID(made["slide_id"])
    holds_no_label_or_macro(study, copied)
    label, barcode, project, sha = single(
        database, f"SELECT label, barcode, project_id, sha256 FROM slides WHERE id = '{copied}'"
    )
    assert (label, barcode, project) == ("Slide 1", None, study.second)
    assert sha == single(database, f"SELECT sha256 FROM slides WHERE id = '{source}'")[0]
    assert keys_under(slide_prefix(study.tenant_id, copied)) == keys_under(
        slide_prefix(study.tenant_id, source)
    )

    again = copy(api, study.lead, study.second, [source])
    assert again.status_code == 200, again.text
    [repeat] = again.json()["copies"]
    assert (repeat["folder_id"], repeat["folder_name"]) == (made["folder_id"], CASE_LABEL)
    assert repeat["slide_id"] != made["slide_id"]
    assert label_of(database, uuid.UUID(repeat["slide_id"])) == "Slide 2"

    [entry] = owner(
        database,
        "SELECT details FROM audit_events "
        f"WHERE action = 'slide.copied' AND target_id = '{copied}'",
    )
    assert json.loads(str(entry[0]))["from_slide_id"] == str(source)


def test_a_copy_needs_an_owner_of_both_projects_and_a_different_target(
    api: ApiAs, database: str, study: Study, tmp_path: Path
) -> None:
    source = uploaded(api, database, study, study.lead, study.first, tmp_path / "work")
    same = copy(api, study.lead, study.first, [source])
    assert (same.status_code, same.json()["code"]) == (400, "copy-within-project")

    other = make_project(database, study.tenant_id)
    join_project(database, other, study.colleague, "owner")
    by_viewer = copy(api, study.colleague, other, [source])
    assert by_viewer.status_code == 403, by_viewer.text

    unknown = copy(api, study.lead, study.second, [uuid.uuid4()])
    assert unknown.status_code == 404
