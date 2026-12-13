import argparse
import asyncio
import tempfile
from pathlib import Path

import httpx2
from publish_tumor_onnx import minio_location, r2_location

from parfocal_common.model_artifacts import (
    ArtifactExistsError,
    ArtifactFile,
    ArtifactKind,
    ModelArtifacts,
    Upload,
    sha256_of_file,
)
from parfocal_common.object_store import ObjectStore, StorageLocation
from parfocal_common.region_maps import (
    COLON_TYPER,
    COLON_TYPER_VERSION,
    COLON_TYPER_WEIGHTS,
    GRANDQC,
    GRANDQC_VERSION,
    KATHER,
    KATHER_VERSION,
    WEIGHTS_NAME,
)
from parfocal_ml.sam_contract import onnx_dir

EXPECTED = {
    (GRANDQC, GRANDQC_VERSION, WEIGHTS_NAME): (
        "grandqc-artefacts.onnx",
        "0d04ae965db68dbf2cb5bd0e766254785598da340519613fbb741b5b50c023ac",
        23_339_557,
    ),
    (KATHER, KATHER_VERSION, WEIGHTS_NAME): (
        "kather-resnet18.onnx",
        "9aae8fad2c38ec232ecad3e996907bb930c9b2a320dd4f757f7f1f559ed7cbad",
        44_719_326,
    ),
    (COLON_TYPER, COLON_TYPER_VERSION, COLON_TYPER_WEIGHTS): (
        "hovernext-lizard.typer.onnx",
        "6069031f4d63ac585db3f4f86bf359f7fc011f75751f1c1ee30aca32ef997589",
        128_040_416,
    ),
}


def checked(folder: Path, local: str, name: str, sha256: str, size: int) -> Upload:
    path = folder / local
    found = (sha256_of_file(path), path.stat().st_size)
    if found != (sha256, size):
        raise SystemExit(f"{path} is {found[1]} bytes with SHA-256 {found[0]}, not the export")
    return Upload(ArtifactFile(name, ArtifactKind.ONNX, sha256, size), path)


async def publish(location: StorageLocation, folder: Path) -> None:
    async with httpx2.AsyncClient(timeout=600) as http:
        artifacts = ModelArtifacts(ObjectStore(location, http))
        for (family, version, name), (local, sha256, size) in EXPECTED.items():
            upload = checked(folder, local, name, sha256, size)
            try:
                await artifacts.publish(family, version, [upload])
                print(f"published {family} {version} to {location.bucket}")
            except ArtifactExistsError as error:
                print(f"already published: {error}")
            with tempfile.TemporaryDirectory() as scratch:
                target = Path(scratch) / name
                await artifacts.fetch(family, version, name, target)
                if sha256_of_file(target) != sha256:
                    raise SystemExit(f"the published {family} {name} does not match the export")
    print("fetched every file back with matching SHA-256")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--folder", type=Path, default=onnx_dir())
    parser.add_argument("--target", choices=("minio", "r2"), required=True)
    parser.add_argument("--bucket", required=True)
    args = parser.parse_args()
    location = r2_location(args.bucket) if args.target == "r2" else minio_location(args.bucket)
    asyncio.run(publish(location, args.folder))


if __name__ == "__main__":
    main()
