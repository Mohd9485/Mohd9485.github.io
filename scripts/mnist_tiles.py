"""
@author: Mohammad Al-Jarrah

Cut the MNIST in-painting figure from the Prime Video slides into the tiles on the home page (Figure 3).

The digits are copied pixel for pixel; only the white margins and the labels are dropped, so that the page
can lay out the parts and write the labels as text. The four digits in a row touch each other in the
source, so each one is cut on its own and set in a 4 x 4 block with even, transparent gaps.

Needs numpy and Pillow. Run from the repository root:
    python3 scripts/mnist_tiles.py
"""

from pathlib import Path

import numpy as np
from PIL import Image

# --- Files ---
SOURCE = Path("talks/2026-12-prime-video/slides/figs/mnist_static_final_particles.png")  # figure in the slides
OUT = "assets/img/mnist-{part}.webp"  # one image per part

# --- Positions in the source, in pixels (left, top) ---
TILE = 108  # side of a digit, without the thin line between neighbors
STEP = 110.67  # distance between the left edges of neighboring digits
ROWS = (63, 220, 377, 534)  # top edges of the four rows of digits
BLOCKS = {"enkf": 514, "ot": 1068, "sir": 1622}  # left edge of each filter's digits
SINGLES = {"true": (71, 86), "observed": (71, 400)}  # the true image and the observed part
SINGLE = 218  # side of the two single images

# --- Layout of a block ---
GAP = 6  # transparent gap between digits


def block(image, left):
    """Set the 16 digits of one filter in a 4 x 4 block with even gaps."""
    side = 4 * TILE + 3 * GAP  # side of the block
    out = np.zeros((side, side, 4), dtype=np.uint8)  # starts fully transparent
    for i, top in enumerate(ROWS):
        for j in range(4):
            x = round(left + j * STEP)  # left edge of this digit
            y0, x0 = i * (TILE + GAP), j * (TILE + GAP)  # its place in the block
            out[y0:y0 + TILE, x0:x0 + TILE, :3] = image[top:top + TILE, x:x + TILE]
            out[y0:y0 + TILE, x0:x0 + TILE, 3] = 255
    return Image.fromarray(out, "RGBA")


def main():
    """Write the five images."""
    image = np.asarray(Image.open(SOURCE).convert("RGB"))
    parts = {name: block(image, left) for name, left in BLOCKS.items()}
    for name, (left, top) in SINGLES.items():
        parts[name] = Image.fromarray(image[top:top + SINGLE, left:left + SINGLE])
    for name, part in parts.items():
        path = Path(OUT.format(part=name))
        part.save(path, lossless=True, quality=100, method=6)
        print(f"{path}: {part.size[0]} x {part.size[1]}, {path.stat().st_size / 1e3:.0f} KB")


if __name__ == "__main__":
    main()
