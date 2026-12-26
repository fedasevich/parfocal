import asyncio
import hashlib
import hmac
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import quote, urlsplit
from xml.etree import ElementTree

import httpx2

ALGORITHM = "AWS4-HMAC-SHA256"
SERVICE = "s3"
UNSIGNED_PAYLOAD = "UNSIGNED-PAYLOAD"
EMPTY_SHA256 = hashlib.sha256(b"").hexdigest()
MAX_PRESIGN_SECONDS = 7 * 24 * 3600
LIST_PAGE_LIMIT = 1000
DOWNLOAD_CHUNK_BYTES = 1024 * 1024
PREFIXED_ROOTS = ("t/", "ops/", "study-recordings/")
TRANSIENT_STATUSES = frozenset({429, 500, 502, 503, 504})
STORAGE_ATTEMPTS = 4
STORAGE_BACKOFF_SECONDS = 0.5


@dataclass(frozen=True)
class StorageLocation:
    endpoint: str
    region: str
    bucket: str
    access_key_id: str
    secret_access_key: str
    key_prefix: str = ""


@dataclass(frozen=True)
class StoredPart:
    part_number: int
    size: int
    etag: str


@dataclass(frozen=True)
class Downloaded:
    size: int
    sha256: str


@dataclass(frozen=True)
class CompletedObject:
    etag: str


@dataclass(frozen=True)
class StoredObject:
    size: int
    etag: str


@dataclass(frozen=True)
class ListedObject:
    key: str
    size: int
    modified: datetime | None
    etag: str = ""


def parse_modified(text: str | None) -> datetime | None:
    if not text:
        return None
    parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


class StorageError(Exception):
    def __init__(self, status: int, code: str) -> None:
        super().__init__(f"{status} {code}")
        self.status = status
        self.code = code


class NoSuchUploadError(StorageError):
    pass


BUCKET_LOCKED = "ObjectLockedByBucketPolicy"


def uri_encode(value: str, *, keep_slash: bool = False) -> str:
    return quote(value, safe="-_.~/" if keep_slash else "-_.~")


def canonical_query(query: Mapping[str, str]) -> str:
    pairs = sorted((uri_encode(key), uri_encode(value)) for key, value in query.items())
    return "&".join(f"{key}={value}" for key, value in pairs)


def signing_key(secret: str, date: str, region: str) -> bytes:
    key = f"AWS4{secret}".encode()
    for part in (date, region, SERVICE, "aws4_request"):
        key = hmac.new(key, part.encode(), hashlib.sha256).digest()
    return key


@dataclass(frozen=True)
class Signature:
    credential: str
    signed_headers: str
    value: str


def signature(
    location: StorageLocation,
    method: str,
    path: str,
    query: Mapping[str, str],
    headers: Mapping[str, str],
    payload_hash: str,
    now: datetime,
) -> Signature:
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date = amz_date[:8]
    scope = f"{date}/{location.region}/{SERVICE}/aws4_request"
    lowered = {name.lower(): " ".join(value.split()) for name, value in headers.items()}
    names = sorted(lowered)
    canonical_headers = "".join(f"{name}:{lowered[name]}\n" for name in names)
    signed_headers = ";".join(names)
    canonical_request = "\n".join(
        [
            method,
            uri_encode(path, keep_slash=True),
            canonical_query(query),
            canonical_headers,
            signed_headers,
            payload_hash,
        ]
    )
    string_to_sign = "\n".join(
        [ALGORITHM, amz_date, scope, hashlib.sha256(canonical_request.encode()).hexdigest()]
    )
    value = hmac.new(
        signing_key(location.secret_access_key, date, location.region),
        string_to_sign.encode(),
        hashlib.sha256,
    ).hexdigest()
    return Signature(f"{location.access_key_id}/{scope}", signed_headers, value)


def host_of(endpoint: str) -> str:
    return urlsplit(endpoint).netloc


def stored_key(location: StorageLocation, key: str) -> str:
    if location.key_prefix and key.startswith(PREFIXED_ROOTS):
        return f"{location.key_prefix}{key}"
    return key


def visible_key(location: StorageLocation, key: str) -> str:
    if location.key_prefix and key.startswith(location.key_prefix):
        return key.removeprefix(location.key_prefix)
    return key


def object_path(location: StorageLocation, key: str) -> str:
    stored = stored_key(location, key)
    return f"/{location.bucket}/{stored}" if stored else f"/{location.bucket}"


def presign(
    location: StorageLocation,
    method: str,
    key: str,
    query: Mapping[str, str],
    expires_seconds: int,
    now: datetime,
) -> str:
    if not 1 <= expires_seconds <= MAX_PRESIGN_SECONDS:
        raise ValueError("A presigned URL lives from 1 second to 7 days")
    path = object_path(location, key)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    scope = f"{amz_date[:8]}/{location.region}/{SERVICE}/aws4_request"
    signed_query = {
        **query,
        "X-Amz-Algorithm": ALGORITHM,
        "X-Amz-Credential": f"{location.access_key_id}/{scope}",
        "X-Amz-Date": amz_date,
        "X-Amz-Expires": str(expires_seconds),
        "X-Amz-SignedHeaders": "host",
    }
    signed = signature(
        location,
        method,
        path,
        signed_query,
        {"host": host_of(location.endpoint)},
        UNSIGNED_PAYLOAD,
        now,
    )
    final_query = canonical_query({**signed_query, "X-Amz-Signature": signed.value})
    return f"{location.endpoint.rstrip('/')}{uri_encode(path, keep_slash=True)}?{final_query}"


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def child_text(element: ElementTree.Element, name: str) -> str | None:
    for child in element:
        if local_name(child.tag) == name:
            return child.text or ""
    return None


def children(element: ElementTree.Element, name: str) -> list[ElementTree.Element]:
    return [child for child in element if local_name(child.tag) == name]


def parse(body: bytes) -> ElementTree.Element:
    return ElementTree.fromstring(body)


def unquote_etag(etag: str) -> str:
    return etag.strip().strip('"')


def error_of(status: int, body: bytes) -> StorageError:
    code = "unknown"
    if body:
        try:
            root = parse(body)
        except ElementTree.ParseError:
            root = None
        if root is not None and local_name(root.tag) == "Error":
            code = child_text(root, "Code") or code
    if code == "NoSuchUpload":
        return NoSuchUploadError(status, code)
    return StorageError(status, code)


def completion_xml(parts: Sequence[StoredPart]) -> bytes:
    root = ElementTree.Element("CompleteMultipartUpload")
    for part in parts:
        element = ElementTree.SubElement(root, "Part")
        ElementTree.SubElement(element, "PartNumber").text = str(part.part_number)
        ElementTree.SubElement(element, "ETag").text = f'"{part.etag}"'
    return ElementTree.tostring(root, encoding="utf-8")


def repeatable(method: str, extra: Mapping[str, str] | None) -> bool:
    return method != "POST" and "if-none-match" not in (extra or {})


class ObjectStore:
    def __init__(self, location: StorageLocation, http: httpx2.AsyncClient) -> None:
        self.location = location
        self.http = http

    def signed_request(
        self,
        method: str,
        key: str,
        query: Mapping[str, str] | None,
        body: bytes,
        extra: Mapping[str, str] | None = None,
    ) -> tuple[str, dict[str, str]]:
        now = datetime.now(UTC)
        payload_hash = hashlib.sha256(body).hexdigest()
        headers = {
            "host": host_of(self.location.endpoint),
            "x-amz-content-sha256": payload_hash,
            "x-amz-date": now.strftime("%Y%m%dT%H%M%SZ"),
            **{name.lower(): value for name, value in (extra or {}).items()},
        }
        path = object_path(self.location, key)
        signed = signature(self.location, method, path, query or {}, headers, payload_hash, now)
        authorization = (
            f"{ALGORITHM} Credential={signed.credential}, "
            f"SignedHeaders={signed.signed_headers}, Signature={signed.value}"
        )
        url = f"{self.location.endpoint.rstrip('/')}{uri_encode(path, keep_slash=True)}"
        query_string = canonical_query(query or {})
        sent = {name: value for name, value in headers.items() if name != "host"}
        return f"{url}?{query_string}" if query_string else url, {
            **sent,
            "authorization": authorization,
        }

    async def send(
        self,
        method: str,
        key: str,
        query: Mapping[str, str] | None = None,
        body: bytes = b"",
        extra: Mapping[str, str] | None = None,
    ) -> httpx2.Response:
        attempt = 0
        while True:
            url, headers = self.signed_request(method, key, query, body, extra)
            try:
                response = await self.http.request(
                    method, url, headers=headers, content=body or None
                )
            except httpx2.TransportError:
                attempt += 1
                if not repeatable(method, extra) or attempt == STORAGE_ATTEMPTS:
                    raise
                await asyncio.sleep(STORAGE_BACKOFF_SECONDS * 2 ** (attempt - 1))
                continue
            if response.status_code < 300:
                return response
            attempt += 1
            if response.status_code not in TRANSIENT_STATUSES or attempt == STORAGE_ATTEMPTS:
                raise error_of(response.status_code, response.content)
            await asyncio.sleep(STORAGE_BACKOFF_SECONDS * 2 ** (attempt - 1))

    async def create_bucket(self) -> None:
        try:
            await self.send("PUT", "")
        except StorageError as error:
            if error.code not in {"BucketAlreadyOwnedByYou", "BucketAlreadyExists"}:
                raise

    async def create_multipart_upload(self, key: str) -> str:
        response = await self.send("POST", key, {"uploads": ""})
        upload_id = child_text(parse(response.content), "UploadId")
        if not upload_id:
            raise StorageError(response.status_code, "missing-upload-id")
        return upload_id

    async def list_parts(
        self, key: str, upload_id: str, page_size: int = LIST_PAGE_LIMIT
    ) -> list[StoredPart]:
        parts: list[StoredPart] = []
        marker = "0"
        while True:
            response = await self.send(
                "GET",
                key,
                {
                    "uploadId": upload_id,
                    "max-parts": str(min(page_size, LIST_PAGE_LIMIT)),
                    "part-number-marker": marker,
                },
            )
            root = parse(response.content)
            for element in children(root, "Part"):
                parts.append(
                    StoredPart(
                        part_number=int(child_text(element, "PartNumber") or 0),
                        size=int(child_text(element, "Size") or 0),
                        etag=unquote_etag(child_text(element, "ETag") or ""),
                    )
                )
            if (child_text(root, "IsTruncated") or "false").lower() != "true":
                return parts
            following = child_text(root, "NextPartNumberMarker")
            if not following or following == marker:
                return parts
            marker = following

    async def complete_multipart_upload(
        self, key: str, upload_id: str, parts: Sequence[StoredPart]
    ) -> CompletedObject:
        response = await self.send("POST", key, {"uploadId": upload_id}, completion_xml(parts))
        root = parse(response.content)
        if local_name(root.tag) == "Error":
            raise error_of(response.status_code, response.content)
        return CompletedObject(etag=unquote_etag(child_text(root, "ETag") or ""))

    async def abort_multipart_upload(self, key: str, upload_id: str) -> bool:
        try:
            await self.send("DELETE", key, {"uploadId": upload_id})
        except NoSuchUploadError:
            return False
        return True

    def presign_part(self, key: str, upload_id: str, part_number: int, expires_seconds: int) -> str:
        return presign(
            self.location,
            "PUT",
            key,
            {"partNumber": str(part_number), "uploadId": upload_id},
            expires_seconds,
            datetime.now(UTC),
        )

    async def upload_part(
        self, key: str, upload_id: str, part_number: int, body: bytes
    ) -> StoredPart:
        response = await self.send(
            "PUT", key, {"partNumber": str(part_number), "uploadId": upload_id}, body
        )
        return StoredPart(part_number, len(body), unquote_etag(response.headers.get("etag", "")))

    async def put_object(
        self, key: str, body: bytes, content_type: str, *, content_encoding: str | None = None
    ) -> None:
        extra = {"content-type": content_type}
        if content_encoding is not None:
            extra["content-encoding"] = content_encoding
        await self.send("PUT", key, body=body, extra=extra)

    async def put_new_object(
        self, key: str, body: bytes, content_type: str, *, content_encoding: str | None = None
    ) -> None:
        extra = {"content-type": content_type, "if-none-match": "*"}
        if content_encoding is not None:
            extra["content-encoding"] = content_encoding
        await self.send("PUT", key, body=body, extra=extra)

    async def head_object(self, key: str) -> int | None:
        stored = await self.stat_object(key)
        return None if stored is None else stored.size

    async def stat_object(self, key: str) -> StoredObject | None:
        try:
            response = await self.send("HEAD", key)
        except StorageError as error:
            if error.status == 404:
                return None
            raise StorageError(error.status, "head-failed") from error
        return StoredObject(
            size=int(response.headers.get("content-length", "0")),
            etag=unquote_etag(response.headers.get("etag", "")),
        )

    async def delete_object(self, key: str) -> None:
        await self.send("DELETE", key)

    async def discard_object(self, key: str) -> bool:
        try:
            await self.delete_object(key)
        except StorageError as error:
            if error.code != BUCKET_LOCKED:
                raise
            return False
        return True

    async def get_object(self, key: str) -> bytes:
        return (await self.send("GET", key)).content

    async def get_range(self, key: str, start: int, length: int) -> bytes:
        extra = {"range": f"bytes={start}-{start + length - 1}"}
        return (await self.send("GET", key, extra=extra)).content

    async def get_stored_bytes(self, key: str) -> bytes:
        url, headers = self.signed_request("GET", key, None, b"")
        async with self.http.stream("GET", url, headers=headers) as response:
            if response.status_code >= 300:
                raise error_of(response.status_code, await response.aread())
            return b"".join([chunk async for chunk in response.aiter_raw()])

    async def download(self, key: str, target: Path) -> Downloaded:
        url, headers = self.signed_request("GET", key, None, b"")
        digest = hashlib.sha256()
        size = 0
        async with self.http.stream("GET", url, headers=headers) as response:
            if response.status_code >= 300:
                raise error_of(response.status_code, await response.aread())
            with target.open("wb") as handle:
                async for chunk in response.aiter_bytes(DOWNLOAD_CHUNK_BYTES):
                    handle.write(chunk)
                    digest.update(chunk)
                    size += len(chunk)
        return Downloaded(size, digest.hexdigest())

    async def copy_object(self, source: str, target: str, size: int, part_bytes: int) -> None:
        if size <= 0:
            raise ValueError("Only a file with bytes can be copied")
        upload_id = await self.create_multipart_upload(target)
        copy_source = uri_encode(object_path(self.location, source), keep_slash=True)
        parts: list[StoredPart] = []
        try:
            for index, start in enumerate(range(0, size, part_bytes), start=1):
                end = min(start + part_bytes, size) - 1
                response = await self.send(
                    "PUT",
                    target,
                    {"partNumber": str(index), "uploadId": upload_id},
                    extra={
                        "x-amz-copy-source": copy_source,
                        "x-amz-copy-source-range": f"bytes={start}-{end}",
                    },
                )
                etag = child_text(parse(response.content), "ETag") or ""
                parts.append(StoredPart(index, end - start + 1, unquote_etag(etag)))
            await self.complete_multipart_upload(target, upload_id, parts)
        except BaseException:
            await self.abort_multipart_upload(target, upload_id)
            raise

    async def list_keys(self, prefix: str) -> list[str]:
        return [listed.key for listed in await self.list_objects(prefix)]

    async def list_objects(self, prefix: str) -> list[ListedObject]:
        listed: list[ListedObject] = []
        token: str | None = None
        while True:
            query = {
                "list-type": "2",
                "prefix": stored_key(self.location, prefix),
                "max-keys": str(LIST_PAGE_LIMIT),
            }
            if token:
                query["continuation-token"] = token
            root = parse((await self.send("GET", "", query)).content)
            listed.extend(
                ListedObject(
                    key=visible_key(self.location, child_text(item, "Key") or ""),
                    size=int(child_text(item, "Size") or 0),
                    modified=parse_modified(child_text(item, "LastModified")),
                    etag=unquote_etag(child_text(item, "ETag") or ""),
                )
                for item in children(root, "Contents")
            )
            token = child_text(root, "NextContinuationToken")
            if (child_text(root, "IsTruncated") or "false").lower() != "true" or not token:
                return listed
