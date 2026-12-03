import hashlib
import io
import json
import uuid
import zipfile
from datetime import UTC, datetime
from pathlib import Path

import pytest

from parfocal_api.annotation_exports import ExportFormat, Feature, Plan, encoded, opening
from parfocal_api.check_options import CheckOptions
from parfocal_api.dataset_versions import frozen_zip
from parfocal_api.reviewed_export import as_geojson, item
from parfocal_api.tables import AnnotationKind
from parfocal_api.taxonomy import ProjectClass
from parfocal_api.training_exports import (
    FORMAT,
    FORMAT_VERSION,
    AiDifference,
    AppliedFilters,
    DatasetOrigin,
    Manifest,
    ManifestAnnotator,
    ManifestClass,
    ManifestFile,
    ManifestSignOff,
    ManifestSlide,
    ManifestTask,
    Shape,
    qupath_feature,
)
from parfocal_api.training_exports import encoded as dataset_encoded
from parfocal_common.object_ids import Letter, ObjectId

FIXTURES = Path(__file__).parent / "fixtures" / "export-bytes"
PLACES = {"folder": ("P01", "Batch 1", "A1"), "loose": ("P01", None, "A1")}
SQUARE = {"type": "Polygon", "coordinates": [[[0, 0], [9, 0], [9, 9], [0, 9], [0, 0]]]}
POINT = {"type": "Point", "coordinates": [4, 4]}
TUMOUR = ProjectClass(
    id=uuid.UUID("00000000-0000-4000-8000-000000000001"), key=1, name="Tumour", colour="#c80000"
)
SLIDE = uuid.UUID("00000000-0000-4000-8000-000000000002")
TASK = uuid.UUID("00000000-0000-4000-8000-000000000003")
AT = datetime(2026, 12, 3, 9, 0, tzinfo=UTC)


def features() -> list[Feature]:
    return [
        Feature("region", ObjectId(Letter.REGION, 3), SQUARE, "tumor", "ai", 200),
        Feature("cell", ObjectId(Letter.CELL, 7, region=3), SQUARE, None, "ai", 91),
        Feature("roi", ObjectId(Letter.ROI, 1, person=True), SQUARE, None, "human", None),
        Feature("text", ObjectId(Letter.TEXT, 2, person=True), POINT, None, "human", None, "Ü"),
    ]


def slide_export(where: tuple[str, str | None, str], format: ExportFormat) -> bytes:
    plan = Plan(where, "HoVer-Net", 4, features(), [], {})
    closing = b"" if format is ExportFormat.FLATGEOBUF else b"]}"
    return opening(plan, format) + encoded(plan.rows, plan, format, first=True) + closing


def reviewed_export(where: tuple[str, str | None, str]) -> bytes:
    items = [
        item("region", 3, SQUARE, "Tumour", where, {"origin": "ai"}),
        item("region", 4, SQUARE, None, where, {"origin": "human"}, person=True, split="a"),
    ]
    return json.dumps(as_geojson(items)).encode()


def shapes() -> list[Shape]:
    return [
        Shape(
            "5b0f7c51-0000-4000-8000-000000000010",
            AnnotationKind.REGION,
            ObjectId(Letter.REGION, 3),
            SQUARE,
            TUMOUR.id,
            "Tumour",
            DatasetOrigin.AI_EDITED,
            "A",
            "B",
            "T3",
            2,
            AiDifference.SHAPE,
        ),
        Shape(
            "5b0f7c51-0000-4000-8000-000000000011",
            AnnotationKind.CELL,
            ObjectId(Letter.CELL, 7, person=True, region=3),
            SQUARE,
            None,
            None,
            DatasetOrigin.HUMAN,
            "A",
            None,
            None,
            1,
            None,
            "A",
            "brush",
        ),
    ]


def dataset_version(where: tuple[str, str | None, str]) -> dict[str, bytes]:
    content = dataset_encoded(
        {
            "type": "FeatureCollection",
            "features": [qupath_feature(shape, where, {TUMOUR.id: TUMOUR}) for shape in shapes()],
        }
    )
    path = f"slides/{SLIDE}.geojson"
    options = CheckOptions.model_validate(
        {
            "preset": "mixed",
            "scope": [],
            "order": "position",
            "sign_off": "warn",
            "unchecked_export": "leave-out",
        }
    )
    manifest = Manifest(
        format=FORMAT,
        version=FORMAT_VERSION,
        created_at=AT,
        task=ManifestTask(id=TASK, code="T01"),
        coordinates="level-0-pixels",
        kinds=[AnnotationKind.REGION, AnnotationKind.CELL],
        origins=[DatasetOrigin.HUMAN, DatasetOrigin.AI_EDITED],
        classes=[ManifestClass.model_validate(TUMOUR.model_dump())],
        check_options=options,
        annotators=[ManifestAnnotator(letter="A", assigned=True)],
        slides=[
            ManifestSlide(
                slide_id=SLIDE,
                file=ManifestFile(
                    path=path, sha256=hashlib.sha256(content).hexdigest(), bytes=len(content)
                ),
                mpp_x=0.25,
                mpp_y=0.25,
                width=1000,
                height=800,
                result_set_id=None,
                result_set_name=None,
                model_name=None,
                model_version=None,
                source=None,
                sign_off=ManifestSignOff(signed_off_at=AT, signed_off_by="B"),
                annotators=["A", "B"],
                objects={DatasetOrigin.HUMAN: 1, DatasetOrigin.AI_EDITED: 1},
                unchecked_left_out=0,
                marks_left_out=0,
            )
        ],
        unchecked_left_out=0,
        filters=AppliedFilters(
            origins=[DatasetOrigin.HUMAN], class_ids=None, slide_ids=None, include_unchecked=False
        ),
    )
    with zipfile.ZipFile(io.BytesIO(frozen_zip(manifest, {path: content}, 3))) as archive:
        return {name: archive.read(name) for name in archive.namelist()}


def made() -> dict[str, bytes]:
    files: dict[str, bytes] = {}
    for name, where in PLACES.items():
        for format in ExportFormat:
            files[f"{name}-slide.{format.value}"] = slide_export(where, format)
        files[f"{name}-reviewed.geojson"] = reviewed_export(where)
        for member, content in dataset_version(where).items():
            files[f"{name}-dataset-{member.replace('/', '-')}"] = content
    return files


@pytest.mark.parametrize("name", sorted(made()))
def test_exports_are_byte_for_byte_what_they_were_before_the_folder_rename(name: str) -> None:
    assert made()[name] == (FIXTURES / f"{name}.bin").read_bytes()


def test_every_stored_export_is_still_made() -> None:
    assert sorted(path.stem for path in FIXTURES.iterdir()) == sorted(made())


def test_the_paths_name_the_folder_or_a_tilde() -> None:
    folder = json.loads(made()["folder-slide.geojson"])["features"][0]
    loose = json.loads(made()["loose-slide.geojson"])["features"][0]
    assert folder["properties"]["parfocal"]["path"] == "P01/Batch%201/A1/T3"
    assert loose["properties"]["parfocal"]["path"] == "P01/~/A1/T3"
