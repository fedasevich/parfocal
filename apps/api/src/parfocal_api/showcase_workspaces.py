from dataclasses import dataclass


@dataclass(frozen=True)
class Workspace:
    slug: str
    name: str
    study: str
    gallery: str


WORKSPACES = (
    Workspace(
        "cvut-biomedical",
        "ČVUT · Biomedical Engineering",
        "Sentinel node metastasis study",
        "Scanner format comparison",
    ),
    Workspace(
        "cvut-imaging",
        "ČVUT · Medical Imaging Group",
        "Lymph node segmentation benchmark",
        "Whole-slide format survey",
    ),
    Workspace(
        "cvut-ml",
        "ČVUT · Machine Learning Lab",
        "Metastasis detector validation",
        "Vendor format robustness",
    ),
)


@dataclass(frozen=True)
class GallerySlide:
    file: str
    format: str
    variant: str
    stain: str = "H&E"


FORMAT_GALLERY = (
    GallerySlide("CMU-1-Small-Region.svs", "aperio-svs", "jpeg"),
    GallerySlide("JP2K-33003-1.svs", "aperio-svs", "jpeg2000-ycbcr"),
    GallerySlide("CMU-1-JP2K-33005.svs", "aperio-svs", "jpeg2000-rgb"),
    GallerySlide("CMU-1.ndpi", "hamamatsu-ndpi", "tiff"),
    GallerySlide("Leica-1.scn", "leica-scn", "bigtiff"),
    GallerySlide("OS-1.bif", "ventana-bif", "bigtiff"),
    GallerySlide("Philips-4.tiff", "philips-tiff", "bigtiff"),
    GallerySlide("Philips-3.tiff", "philips-tiff", "bigtiff"),
    GallerySlide("Huron-1-40x.tif", "huron-tiff", "bigtiff"),
    GallerySlide("Argos-1.avs", "argos-avs", "bigtiff"),
    GallerySlide("CMU-1.tiff", "generic-tiff", "tiff"),
    GallerySlide("CMU-1-Saved-1_16.zip", "mirax", "zip"),
    GallerySlide("CMU-1-JP2K-33005-v2.zip", "dicom", "zip"),
    GallerySlide("synthetic-zlib.ome.tiff", "ome-tiff", "tiff"),
    GallerySlide("Orion-kidney-XT375.ome.tif", "ome-tiff", "bigtiff", "Fluorescence"),
)

STAINED_SLIDE = GallerySlide("Ki67-fields.tiff", "generic-tiff", "tiff", "Ki-67")
