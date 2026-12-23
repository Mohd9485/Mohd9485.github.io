"""
@author: Mohammad Al-Jarrah

Make the small pictures of the Publications and Talks pages.

Usage, from the repository root:
    python scripts/thumbs.py PDF_DIR

Papers: crops of each paper's own figures. PDF_DIR holds the arXiv PDFs, named <arXiv id>.pdf, in the versions given
in PAPERS (they are not in this repository; another version may move the figures). To read at this size, some figures are
rearranged: their panels are cut out without axes and labels, then stacked.
Talks: one slide of each PDF deck, or the talk page's own picture (thumb.webp).

Needs Pillow and pdftoppm (Poppler). Writes assets/img/pubs/<id>.webp and talks/<slug>/thumb-small.webp.
"""

import io
import subprocess
import sys
from pathlib import Path

from PIL import Image

# --- Paths and sizes ---
ROOT = Path(__file__).resolve().parent.parent           # repository root
PUBS_OUT = ROOT / "assets" / "img" / "pubs"             # output folder for the paper pictures
SIZE = (368, 276)                                       # paper pictures, twice their width on the page
DPI = 600                                               # resolution of the PDF pages; the boxes below are in these pixels
QUALITY = 84                                            # WebP quality

# --- Papers cut from one arXiv page: id -> (arXiv id, version, page, columns, gap, boxes as x, y, width, height) ---
PAPERS = {
    # flow lines of the learned map on the manifold
    "grange2023computational": ("2309.08847", 2, 4, 1, 0, [(1515, 2030, 720, 540)]),
    # particles over time: EnKF, OT, SIR
    "alj2023otpf": ("2304.00392", 1, 7, 1, 53, [(2067, y, 969, 207) for y in (617, 874, 1131)]),
    # particles over time: EnKF, OTPF, OT-DDF
    "alj2024datadriven": ("2403.15630", 1, 6, 1, 22, [(1109, y, 1217, 290) for y in (2375, 2700, 3025)]),
    # particles over time: SIR, OTF, A-OTF
    "alj2025fast": ("2503.12633", 2, 4, 1, 30, [(2742, y, 572, 123) for y in (790, 945, 1102)]),
    # one posterior: the reference and the eight filters
    "alj2026generative": ("2609.16317", 2, 5, 3, 24,
                          [(x, 992, 374, 277) for x in (757, 1179, 1600, 2022, 2443, 2865, 3286, 3708, 4130)]),
    # histogram of a posterior with two peaks
    "alj2025error": ("2510.19283", 2, 28, 1, 0, [(1327, 2200, 615, 461)]),
}

# --- Papers cut from a picture already in the repository: id -> (file, box as x, y, width, height) ---
PICTURES = {
    # samples of a posterior on a circle: the spherical example, Y = 2
    "alj2026conditional": ("talks/2026-12-prime-video/slides/figs/CWAE_spherical_v2.png", (1403, 363, 880, 660)),
    # samples of the OT policy on Push-T (Figure 1 of the paper, in the version used for the talk)
    "alj2026imitation": ("talks/2026-12-prime-video/slides/figs/imitation_rollout.png", (58, 133, 584, 438)),
    # digits drawn by the OT filter (scripts/mnist_tiles.py)
    "alj2024brenier": ("assets/img/mnist-ot.webp", (0, 0, 450, 336)),
}

# --- Talks: slug -> page of slides.pdf, or None to shrink the talk page's picture (thumb.webp) ---
TALKS = {
    "2023-12-cdc": 8,
    "2024-07-icml": None,
    "2024-10-siam-mds": None,
    "2024-12-cdc": 63,
    "2025-06-morgan-stanley": 91,
    "2025-12-cdc": 58,
    "2026-12-cdc-faculty": None,
    "2026-12-prime-video": None,
}


def render(pdf, page, box=None):
    """Return one PDF page, or a box (x, y, width, height) of it, as an RGB image at DPI."""
    cut = [] if box is None else ["-x", str(box[0]), "-y", str(box[1]), "-W", str(box[2]), "-H", str(box[3])]
    out = subprocess.run(["pdftoppm", "-r", str(DPI), "-f", str(page), "-l", str(page), *cut, str(pdf)],
                         check=True, capture_output=True).stdout
    return Image.open(io.BytesIO(out)).convert("RGB")


def stack(panels, columns, gap):
    """Put equal-sized panels on white in rows of the given number of columns, separated by the gap."""
    w, h = panels[0].size                                # panel size
    rows = -(-len(panels) // columns)                    # number of rows, rounded up
    sheet = Image.new("RGB", (columns * w + (columns - 1) * gap, rows * h + (rows - 1) * gap), "white")
    for i, panel in enumerate(panels):
        sheet.paste(panel, ((i % columns) * (w + gap), (i // columns) * (h + gap)))
    return sheet


def save(image, path, size=SIZE):
    """Resize and write a WebP file, and print its size."""
    path.parent.mkdir(parents=True, exist_ok=True)
    image.resize(size, Image.Resampling.LANCZOS).save(path, quality=QUALITY, method=6)
    print(f"{path.relative_to(ROOT)}  {size[0]}x{size[1]}  {path.stat().st_size / 1024:.1f} kB")


def papers(pdf_dir):
    """Write one picture per paper."""
    for name, (arxiv, _, page, columns, gap, boxes) in PAPERS.items():
        panels = [render(pdf_dir / f"{arxiv}.pdf", page, box) for box in boxes]
        save(stack(panels, columns, gap), PUBS_OUT / f"{name}.webp")
    for name, (file, (x, y, w, h)) in PICTURES.items():
        save(Image.open(ROOT / file).convert("RGBA").crop((x, y, x + w, y + h)), PUBS_OUT / f"{name}.webp")


def talks():
    """Write one picture per talk, as wide as the paper pictures and in the shape of the slide or poster."""
    for slug, page in TALKS.items():
        folder = ROOT / "talks" / slug                   # the talk page's folder
        image = Image.open(folder / "thumb.webp").convert("RGB") if page is None else render(folder / "slides.pdf", page)
        save(image, folder / "thumb-small.webp", (SIZE[0], round(SIZE[0] * image.height / image.width)))


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    papers(Path(sys.argv[1]))
    talks()
