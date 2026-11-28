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
from parfocal_common.model_runs import INSTANSEG_VERSION
from parfocal_common.object_store import ObjectStore, StorageLocation
from parfocal_ml.instanseg import model_dir
from parfocal_ml.instanseg_detector import NETWORK_FILE, POST_PROCESS_FILE
from parfocal_ml.nuclei_run_worker import INSTANSEG_FAMILY

EXPECTED = {
    NETWORK_FILE: (
        "88cc2a9aabcda8bc700da9de677884c0b1f6c8db7e3613e581df0a92be8735a4",
        15_287_201,
        ArtifactKind.ONNX,
    ),
    POST_PROCESS_FILE: (
        "f846029a079c4e82dc2a28b73d7627638431f2b9831c40e4fc0c334e1c3db97c",
        2_440,
        ArtifactKind.CALIBRATION,
    ),
}


def checked(folder: Path, name: str) -> Upload:
    path = folder / name
    sha256, size, kind = EXPECTED[name]
    found = (sha256_of_file(path), path.stat().st_size)
    if found != (sha256, size):
        raise SystemExit(f"{path} is {found[1]} bytes with SHA-256 {found[0]}, not the export")
    return Upload(ArtifactFile(name, kind, sha256, size), path)


async def publish(location: StorageLocation, folder: Path) -> None:
    uploads = [checked(folder, name) for name in EXPECTED]
    async with httpx2.AsyncClient(timeout=300) as http:
        artifacts = ModelArtifacts(ObjectStore(location, http))
        try:
            await artifacts.publish(INSTANSEG_FAMILY, INSTANSEG_VERSION, uploads)
            print(f"published {INSTANSEG_FAMILY} {INSTANSEG_VERSION} to {location.bucket}")
        except ArtifactExistsError as error:
            print(f"already published: {error}")
        with tempfile.TemporaryDirectory() as scratch:
            for name, (sha256, _, _) in EXPECTED.items():
                target = Path(scratch) / name
                await artifacts.fetch(INSTANSEG_FAMILY, INSTANSEG_VERSION, name, target)
                if sha256_of_file(target) != sha256:
                    raise SystemExit(f"the published {name} does not match the local export")
    print("fetched both files back with matching SHA-256")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--folder", type=Path, default=model_dir())
    parser.add_argument("--target", choices=("minio", "r2"), required=True)
    parser.add_argument("--bucket", required=True)
    args = parser.parse_args()
    location = r2_location(args.bucket) if args.target == "r2" else minio_location(args.bucket)
    asyncio.run(publish(location, args.folder))


if __name__ == "__main__":
    main()
