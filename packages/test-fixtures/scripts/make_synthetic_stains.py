import numpy as np
import tifffile
from make_synthetic import HEIGHT, MICRONS_PER_PIXEL, PIXELS_PER_CENTIMETRE, SYNTHETIC, WIDTH
from make_synthetic_codecs import channel_pyramid, merge_manifest

STAINS = (
    "DNA",
    "CD45",
    "Ki67",
    "CD3e",
    "CD20",
    "CD163",
    "CD8a",
    "CD4",
    "FOXP3",
    "CD68",
    "HLA-DR",
    "SMA",
)
BACKGROUND = 200
SIGNAL = 9000
TILE = 256


def stain_planes() -> np.ndarray:
    planes = np.zeros((len(STAINS), HEIGHT, WIDTH), dtype=np.uint16)
    planes[:, 64 : HEIGHT - 64, 64 : WIDTH - 64] = BACKGROUND
    for index in range(len(STAINS)):
        left = 80 + index % 4 * 220
        top = 80 + index // 4 * 220
        planes[index, top : top + 160, left : left + 160] = SIGNAL
    return planes


def main() -> None:
    path = SYNTHETIC / "synthetic-stains-12.ome.tiff"
    levels = channel_pyramid(stain_planes())
    options = {
        "photometric": "minisblack",
        "tile": (TILE, TILE),
        "compression": "lzw",
        "predictor": True,
        "resolutionunit": "CENTIMETER",
    }
    with tifffile.TiffWriter(path, ome=True) as tiff:
        for index, level in enumerate(levels):
            scale = PIXELS_PER_CENTIMETRE / 2**index
            metadata = {
                "axes": "CYX",
                "PhysicalSizeX": MICRONS_PER_PIXEL,
                "PhysicalSizeXUnit": "µm",
                "PhysicalSizeY": MICRONS_PER_PIXEL,
                "PhysicalSizeYUnit": "µm",
                "Channel": {"Name": list(STAINS)},
            }
            first = {"subifds": len(levels) - 1, "metadata": metadata}
            tiff.write(
                level,
                resolution=(scale, scale),
                **(first if index == 0 else {"subfiletype": 1}),
                **options,
            )
    merge_manifest([path])
    print(path.name, path.stat().st_size)


if __name__ == "__main__":
    main()
