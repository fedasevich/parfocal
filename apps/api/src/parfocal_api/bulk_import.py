import argparse
import os
import sys
import time
import uuid
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from enum import StrEnum
from pathlib import Path
from typing import Any

import httpx2

from parfocal_common.pairing import HEAD_BYTES, FileKind, kind_of

SCALE_NEEDED = "value-scale-needed"
PUT_ATTEMPTS = 4
FINISHED = {"ready", "failed", "skipped"}
UNFINISHED = ("uploading", "processing", "waiting")
STUCK = {"needs-slide", "slide-refused", "needs-choices"}
ON_ITS_WAY = {"processing", "waiting", "ready"}
SLIDE_TARGETS = ("slide_id", "slide_upload_id")
DROP_LIMIT = 5000
PROJECT_ROOT = "the project"


class Outcome(StrEnum):
    PLANNED = "planned"
    UPLOADED = "uploaded"
    RESUMED = "resumed"
    ALREADY_SENT = "already-sent"
    ALREADY_THERE = "already-there"
    ALREADY_IMPORTED = "already-imported"
    FAILED = "failed"


@dataclass(frozen=True)
class ImportProblem:
    row: int
    column: str | None
    message: str


@dataclass
class FileResult:
    row: int
    file: str
    folder: str
    outcome: Outcome
    upload_id: str | None = None
    status: str | None = None
    reason: str | None = None
    message: str | None = None
    chosen: bool = False


@dataclass
class ImportReport:
    folders_created: int = 0
    folders_existing: int = 0
    files: list[FileResult] = field(default_factory=list[FileResult])
    problems: list[ImportProblem] = field(default_factory=list[ImportProblem])

    @property
    def unfinished(self) -> int:
        return sum(item.status in UNFINISHED for item in self.files)

    @property
    def ok(self) -> bool:
        return not self.problems and all(
            item.outcome is not Outcome.FAILED and item.status not in ("failed", *UNFINISHED)
            for item in self.files
        )


class ImportStoppedError(Exception):
    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


def answer(response: httpx2.Response, *expected: int) -> Any:
    if response.status_code not in (expected or (200,)):
        try:
            body = response.json()
            detail = body.get("detail") or body.get("title") or response.text
        except ValueError:
            detail = response.text
        raise ImportStoppedError(f"{response.request.method} {response.status_code}: {detail}")
    return response.json()


def put_part(storage: httpx2.Client, url: str, data: bytes, sleep: Callable[[float], None]) -> str:
    for attempt in range(PUT_ATTEMPTS):
        try:
            response = storage.put(url, content=data)
            if response.status_code == 200:
                return response.headers["etag"].strip('"')
            if response.status_code < 500:
                raise ImportStoppedError(f"Storage refused a part with {response.status_code}")
        except httpx2.TransportError:
            if attempt == PUT_ATTEMPTS - 1:
                raise
        sleep(2**attempt)
    raise ImportStoppedError("Storage kept failing on a part")


def open_upload(
    api: httpx2.Client, project_id: uuid.UUID, path: Path, size: int, modified: int
) -> dict[str, Any] | None:
    response = api.get(
        "/api/uploads/open",
        params={
            "project_id": str(project_id),
            "name": path.name,
            "size": size,
            "last_modified": modified,
        },
    )
    if response.status_code == 404:
        return None
    return answer(response)


def already_sent(
    api: httpx2.Client,
    project_id: uuid.UUID,
    path: Path,
    size: int,
    modified: int,
    folder_id: str | None,
    target: dict[str, str],
) -> str | None:
    found = answer(
        api.get(
            "/api/uploads/sent",
            params={
                "project_id": str(project_id),
                "name": path.name,
                "size": size,
                "last_modified": modified,
            },
        )
    )
    kind = "result" if target else "slide"
    for state in found:
        if (
            state["status"] in ON_ITS_WAY
            and state["kind"] == kind
            and state["folder_id"] == folder_id
            and all(state.get(name) == value for name, value in target.items())
        ):
            return str(state["upload_id"])
    return None


def resumable(
    api: httpx2.Client, upload: dict[str, Any] | None, folder_id: str | None, target: dict[str, str]
) -> bool:
    if upload is None or upload["folder_id"] != folder_id:
        return False
    if not target:
        return True
    state = answer(api.get(f"/api/uploads/{upload['uploadId']}/status"))
    return state["kind"] == "result" and all(
        state.get(name) == value for name, value in target.items()
    )


def send(
    api: httpx2.Client,
    storage: httpx2.Client,
    project_id: uuid.UUID,
    path: Path,
    folder_id: str | None,
    sleep: Callable[[float], None],
    result: dict[str, str] | None = None,
) -> tuple[Outcome, str]:
    size = path.stat().st_size
    modified = int(path.stat().st_mtime * 1000)
    target = {name: value for name, value in (result or {}).items() if name in SLIDE_TARGETS}
    known = already_sent(api, project_id, path, size, modified, folder_id, target)
    if known is not None:
        return Outcome.ALREADY_SENT, known
    upload = open_upload(api, project_id, path, size, modified)
    stored: dict[int, str] = {}
    outcome = Outcome.UPLOADED
    if upload is not None and resumable(api, upload, folder_id, target):
        outcome = Outcome.RESUMED
        query = {"key": upload["key"]}
        parts = answer(api.get(f"/api/uploads/s3/multipart/{upload['uploadId']}", params=query))
        stored = {part["PartNumber"]: part["ETag"].strip('"') for part in parts}
    else:
        metadata: dict[str, Any] = {
            "project_id": str(project_id),
            "folder_id": folder_id,
            "size": size,
            "last_modified": modified,
            **({"kind": "result", **result} if result is not None else {}),
        }
        upload = answer(
            api.post(
                "/api/uploads/s3/multipart",
                json={
                    "filename": path.name,
                    "type": "application/octet-stream",
                    "metadata": metadata,
                },
            ),
            201,
        )
    base = f"/api/uploads/s3/multipart/{upload['uploadId']}"
    query = {"key": upload["key"]}
    part_size = int(upload["part_size"])
    etags: list[dict[str, Any]] = []
    with path.open("rb") as file:
        for number in range(1, int(upload["part_count"]) + 1):
            if number in stored:
                etags.append({"PartNumber": number, "ETag": stored[number]})
                continue
            file.seek((number - 1) * part_size)
            data = file.read(part_size)
            signed = answer(api.get(f"{base}/{number}", params=query))
            etags.append(
                {"PartNumber": number, "ETag": put_part(storage, signed["url"], data, sleep)}
            )
    answer(api.post(f"{base}/complete", params=query, json={"parts": etags}))
    return outcome, str(upload["uploadId"])


def settled(api: httpx2.Client, item: FileResult, import_as_is: bool) -> bool:
    state = answer(api.get(f"/api/uploads/{item.upload_id}/status"))
    item.status, item.reason = state["status"], state.get("reason")
    item.message = state.get("message")
    if item.status in FINISHED:
        return True
    if item.status != "waiting" or item.reason not in STUCK:
        return False
    if item.reason == "needs-choices" and import_as_is and not item.chosen:
        chosen = api.put(f"/api/uploads/{item.upload_id}/import-choices", json={})
        if chosen.status_code == 400 and chosen.json().get("code") == SCALE_NEEDED:
            item.message = chosen.json().get("title")
            return True
        answer(chosen)
        item.chosen = True
        return False
    return True


def wait_for(
    api: httpx2.Client,
    results: Iterable[FileResult],
    timeout: float,
    sleep: Callable[[float], None],
    clock: Callable[[], float],
    import_as_is: bool = False,
) -> None:
    pending = [item for item in results if item.upload_id is not None]
    deadline = clock() + timeout
    while pending:
        for item in list(pending):
            if settled(api, item, import_as_is):
                pending.remove(item)
        if not pending or clock() >= deadline:
            return
        sleep(1)


def dropped_files(folder: Path) -> list[Path]:
    return sorted(
        path
        for path in folder.rglob("*")
        if path.is_file()
        and not any(part.startswith(".") for part in path.relative_to(folder).parts)
    )


def dropped_path(folder: Path, path: Path) -> str:
    return f"{folder.name}/{path.relative_to(folder).as_posix()}"


def head_of(path: Path) -> str:
    with path.open("rb") as file:
        return file.read(HEAD_BYTES).decode("utf-8", errors="ignore")[:HEAD_BYTES]


def drop_of(project_id: uuid.UUID, folder: Path, files: list[Path]) -> dict[str, Any]:
    entries: list[dict[str, Any]] = []
    for path in files:
        name = dropped_path(folder, path)
        entry: dict[str, Any] = {"path": name, "size": path.stat().st_size}
        if kind_of(name) is FileKind.RESULT:
            entry["head"] = head_of(path)
        entries.append(entry)
    return {"project_id": str(project_id), "folders": "names", "files": entries}


def unplaced(sorting: dict[str, Any]) -> list[ImportProblem]:
    problems: list[ImportProblem] = []
    for item in sorting["results"]:
        if item["outcome"] == "tie":
            problems.append(ImportProblem(0, item["path"], "The result matches several slides"))
        elif item["outcome"] == "unmatched":
            problems.append(ImportProblem(0, item["path"], "The result matches no slide"))
    problems.extend(
        ImportProblem(0, path, "Neither a slide nor a result") for path in sorting["others"]
    )
    return problems


def imported_sources(api: httpx2.Client, project_id: uuid.UUID) -> set[tuple[str, str]]:
    found = answer(api.get(f"/api/projects/{project_id}/result-sets"))
    return {(item["slide_id"], item["source_file"]) for item in found if item["source_file"]}


def planned(sorting: dict[str, Any]) -> list[FileResult]:
    files: list[FileResult] = []
    for item in sorting["slides"]:
        outcome = Outcome.ALREADY_THERE if item["outcome"] == "left-out" else Outcome.PLANNED
        files.append(
            FileResult(
                0, item["path"], item["folder"]["name"] if item["folder"] else PROJECT_ROOT, outcome
            )
        )
    for item in sorting["results"]:
        slide = item["slide"]
        files.append(
            FileResult(0, item["path"], slide["path"] or slide["slide_id"], Outcome.PLANNED)
        )
    return files


def import_named(
    api: httpx2.Client,
    storage: httpx2.Client,
    project_id: uuid.UUID,
    folder: Path,
    *,
    dry_run: bool = False,
    wait_seconds: float = 0,
    import_as_is: bool = False,
    sleep: Callable[[float], None] = time.sleep,
    clock: Callable[[], float] = time.monotonic,
    progress: Callable[[FileResult], None] = lambda _: None,
) -> ImportReport:
    report = ImportReport()
    files = dropped_files(folder)
    if not files or len(files) > DROP_LIMIT:
        message = "The folder holds no files" if not files else f"More than {DROP_LIMIT} files"
        report.problems.append(ImportProblem(0, None, message))
        return report
    drop = drop_of(project_id, folder, files)
    checked = answer(api.post("/api/uploads/sorting", json=drop))
    names = {item["folder"]["name"] for item in checked["slides"] if item["folder"]}
    report.folders_created = len(checked["new_folders"])
    report.folders_existing = len(names) - report.folders_created
    report.problems = unplaced(checked)
    if report.problems:
        return report
    if dry_run:
        report.files = planned(checked)
        return report
    applied = answer(api.post("/api/uploads/sorting/apply", json=drop))
    paths = {dropped_path(folder, path): path for path in files}
    sent: dict[str, str] = {}
    for item in applied["slides"]:
        placed = item["folder"]
        result = FileResult(
            0, item["path"], placed["name"] if placed else PROJECT_ROOT, Outcome.ALREADY_THERE
        )
        if item["outcome"] != "left-out":
            try:
                result.outcome, result.upload_id = send(
                    api,
                    storage,
                    project_id,
                    paths[item["path"]],
                    placed["folder_id"] if placed else None,
                    sleep,
                )
                sent[item["path"]] = result.upload_id
            except (ImportStoppedError, httpx2.TransportError) as error:
                result.outcome = Outcome.FAILED
                result.message = getattr(error, "message", None) or type(error).__name__
        report.files.append(result)
        progress(result)
    imported = imported_sources(api, project_id)
    for item in applied["results"]:
        slide = item["slide"]
        path = paths[item["path"]]
        result = FileResult(0, item["path"], slide["path"] or slide["slide_id"], Outcome.FAILED)
        pairing = {"pairing_rule": item["rule"], "pairing_certainty": item["certainty"]}
        if slide["slide_id"] is not None:
            target = {"slide_id": slide["slide_id"]}
            if (slide["slide_id"], path.name) in imported:
                result.outcome = Outcome.ALREADY_IMPORTED
        elif slide["path"] in sent:
            target = {"slide_upload_id": sent[slide["path"]]}
        else:
            result.message = "Its slide was not sent"
            target = None
        if target is not None and result.outcome is Outcome.FAILED:
            try:
                result.outcome, result.upload_id = send(
                    api, storage, project_id, path, None, sleep, {**target, **pairing}
                )
            except (ImportStoppedError, httpx2.TransportError) as error:
                result.message = getattr(error, "message", None) or type(error).__name__
        report.files.append(result)
        progress(result)
    if wait_seconds > 0:
        wait_for(api, report.files, wait_seconds, sleep, clock, import_as_is)
    return report


def printed(report: ImportReport) -> str:
    lines = [
        (f"row {item.row}: " if item.row else "")
        + item.message
        + (f" ({item.column})" if item.column else "")
        for item in report.problems
    ]
    for item in report.files:
        status = f" {item.status}" if item.status else ""
        status += f" {item.reason}" if item.status == "waiting" and item.reason else ""
        message = f" {item.message}" if item.message else ""
        lines.append(f"{item.file} -> {item.folder}: {item.outcome}{status}{message}")
    lines.append(
        f"{report.folders_created} new folders, {report.folders_existing} existing, "
        f"{sum(item.outcome in (Outcome.UPLOADED, Outcome.RESUMED) for item in report.files)} "
        f"files sent, {sum(item.outcome is Outcome.FAILED for item in report.files)} failed"
    )
    if report.unfinished:
        lines.append(
            f"{report.unfinished} files are not ready yet. Run again with --wait to follow "
            "them, which sends nothing twice, or make any choices in the app"
        )
    return "\n".join(lines)


def shown(item: FileResult) -> None:
    print(f"{item.file}: {item.outcome}", file=sys.stderr)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m parfocal_api.bulk_import",
        description="Upload a folder of slides and AI results into folders",
    )
    parser.add_argument("folder", type=Path)
    parser.add_argument(
        "--folders-from-names",
        action="store_true",
        help="take folders from folder names, and pair AI results with their slides",
    )
    parser.add_argument("--project", type=uuid.UUID, required=True)
    parser.add_argument(
        "--api", default=os.environ.get("PARFOCAL_API_URL", "http://localhost:8000")
    )
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--wait", type=float, default=0, metavar="SECONDS")
    parser.add_argument(
        "--import-as-is",
        action="store_true",
        help="import a result that stops for choices with the default choices",
    )
    args = parser.parse_args(argv)
    token = os.environ.get("PARFOCAL_API_TOKEN")
    if not token:
        print("Set PARFOCAL_API_TOKEN to a service account token", file=sys.stderr)
        return 2
    folder = args.folder.resolve()
    headers = {"Authorization": f"Bearer {token}"}
    with (
        httpx2.Client(base_url=args.api, headers=headers, timeout=60) as api,
        httpx2.Client(timeout=300) as storage,
    ):
        try:
            report = import_named(
                api,
                storage,
                args.project,
                folder,
                dry_run=args.dry_run,
                wait_seconds=args.wait,
                import_as_is=args.import_as_is,
                progress=shown,
            )
        except ImportStoppedError as error:
            print(error.message, file=sys.stderr)
            return 1
    print(printed(report))
    return 0 if report.ok else 1


if __name__ == "__main__":
    sys.exit(main())
