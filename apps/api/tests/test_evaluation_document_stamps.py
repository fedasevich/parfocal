import io
import zipfile
from datetime import UTC, datetime

from parfocal_api.evaluation_documents import stamped_zip

SIGNED = datetime(2026, 12, 9, 14, 30, 6, tzinfo=UTC)


def packed(when: tuple[int, int, int, int, int, int]) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(zipfile.ZipInfo("word/document.xml", date_time=when), b"<w:document/>")
        archive.writestr(zipfile.ZipInfo("docProps/core.xml", date_time=when), b"<cp:core/>")
    return out.getvalue()


def test_a_document_packed_at_another_moment_stamps_to_the_same_bytes() -> None:
    early = stamped_zip(packed((2026, 12, 13, 9, 0, 0)), SIGNED)
    late = stamped_zip(packed((2026, 12, 13, 9, 0, 4)), SIGNED)
    assert early == late
    with zipfile.ZipFile(io.BytesIO(early)) as archive:
        assert {entry.date_time for entry in archive.infolist()} == {(2026, 12, 9, 14, 30, 6)}
        assert archive.read("word/document.xml") == b"<w:document/>"
