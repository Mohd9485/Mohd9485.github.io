"""
@author: Mohammad Al-Jarrah

Make the web versions of the Lorenz 63 video on the home page (Figure 2).

The source is the video in the Prime Video slides. Only its colors change: every pixel is written as a
mix of the page color, the ink color, and one method color, and the three are swapped for the site's
values (data/figures/palette.json), once for the light theme and once for the dark theme. Particles,
axes, and the error curve are untouched.

Needs numpy, Pillow, and ffmpeg. Run from the repository root:
    python3 scripts/lorenz63_video.py
"""

import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

# --- Files and settings ---
SOURCE = Path("talks/2026-12-prime-video/slides/videos/L63_comparison.mp4")  # video made for the talk
PALETTE = Path("data/figures/palette.json")  # one color per method, light and dark
VIDEO_OUT = "assets/media/lorenz63-{theme}.mp4"  # web video, one per theme
POSTER_OUT = "assets/img/lorenz63-{theme}.webp"  # still shown before the video plays
SIZE_IN = (1920, 1080)  # width and height of the source
SIZE_OUT = (1440, 810)  # width and height of the web video
FPS = 30  # frames per second of the source
POSTER_TIME = 17.0  # seconds into the video of the still (model time t = 10.2)
CRF = 25  # x264 quality (lower is better and larger)
KEYFRAMES = 30  # frames between two key frames; few, so the slider on the page scrubs smoothly

# --- Colors ---
PAPER = {"light": "#FBF9F4", "dark": "#171511"}  # $ms-bg in assets/theme/light.scss and dark.scss
INK = {"light": "#1E1C19", "dark": "#ECE6DC"}  # $ms-ink
SOURCE_PAPER = np.array([253.0, 253.0, 253.0])  # background of the source video
SOURCE_METHODS = {  # method colors in the source video
    "EnKF": np.array([31.0, 119.0, 180.0]),
    "SIR": np.array([255.0, 127.0, 14.0]),
    "OT": np.array([46.0, 125.0, 50.0]),
}
# Columns where only one method appears (the three panels), above the error curve
PANELS = {"EnKF": (0, 700), "SIR": (700, 1300), "OT": (1300, 1920)}
PANEL_BOTTOM = 770  # row where the panels end and the error curve starts


def rgb(code):
    """Turn a hex color such as #8E2A33 into an array of three numbers in 0-255."""
    return np.array([int(code[i:i + 2], 16) for i in (1, 3, 5)], dtype=float)


def unmix(pixels, method):
    """Write pixels as w * paper + c * method color + (1 - w - c) * black.

    Returns the weights w and c, and the distance from each pixel to its mix.
    """
    basis = np.stack([SOURCE_PAPER, SOURCE_METHODS[method]], axis=1)  # 3 x 2, black is the origin
    weights = pixels @ np.linalg.pinv(basis).T  # least-squares w and c
    c = np.clip(weights[:, 1], 0, 1)
    w = np.clip((pixels - c[:, None] * basis[:, 1]) @ SOURCE_PAPER / (SOURCE_PAPER @ SOURCE_PAPER), 0, 1 - c)
    residual = np.linalg.norm(pixels - w[:, None] * SOURCE_PAPER - c[:, None] * basis[:, 1], axis=1)
    return w, c, residual


def lookup_table(methods, theme, palette, step=4):
    """Map every source color to its color in the given theme, on a grid of the RGB cube.

    With several methods, each color is given to the method that explains it best.
    """
    axis = np.arange(0, 256, step) + (step - 1) / 2  # centers of the grid cells
    grid = np.stack(np.meshgrid(axis, axis, axis, indexing="ij"), axis=-1).reshape(-1, 3)
    best = np.full(len(grid), np.inf)  # smallest residual so far
    table = np.zeros_like(grid)
    for method in methods:
        w, c, residual = unmix(grid, method)
        mixed = (w[:, None] * rgb(PAPER[theme]) + c[:, None] * rgb(palette[method][theme])
                 + (1 - w - c)[:, None] * rgb(INK[theme]))
        closer = residual < best
        table[closer] = mixed[closer]
        best[closer] = residual[closer]
    n = 256 // step  # grid cells per channel
    return np.clip(np.rint(table), 0, 255).astype(np.uint8).reshape(n, n, n, 3)


def recolor(frame, tables, step=4):
    """Apply the lookup tables to one frame: one table per panel, one for the error curve."""
    index = frame // step
    out = np.empty_like(frame)
    regions = [(tables[m], slice(0, PANEL_BOTTOM), slice(*PANELS[m])) for m in PANELS]
    regions.append((tables["all"], slice(PANEL_BOTTOM, None), slice(None)))
    for table, rows, columns in regions:
        part = index[rows, columns]
        out[rows, columns] = table[part[..., 0], part[..., 1], part[..., 2]]
    return out


def frames():
    """Yield the frames of the source video as RGB arrays."""
    width, height = SIZE_IN
    command = ["ffmpeg", "-v", "error", "-i", str(SOURCE), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    with subprocess.Popen(command, stdout=subprocess.PIPE) as reader:
        while True:
            data = reader.stdout.read(width * height * 3)
            if len(data) < width * height * 3:
                break
            yield np.frombuffer(data, np.uint8).reshape(height, width, 3)


def writer(theme):
    """Open an ffmpeg process that shrinks and encodes the recolored frames."""
    path = Path(VIDEO_OUT.format(theme=theme))
    path.parent.mkdir(parents=True, exist_ok=True)
    command = ["ffmpeg", "-v", "error", "-y",
               "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "{}x{}".format(*SIZE_IN), "-r", str(FPS), "-i", "-",
               "-vf", "scale={}:{}:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p".format(*SIZE_OUT),
               "-c:v", "libx264", "-preset", "veryslow", "-tune", "animation", "-crf", str(CRF), "-g", str(KEYFRAMES),
               "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
               "-movflags", "+faststart", "-an", str(path)]
    return subprocess.Popen(command, stdin=subprocess.PIPE)


def main():
    """Write the light and dark videos and their stills."""
    palette = json.loads(PALETTE.read_text())
    tables = {}  # lookup tables per theme
    outputs = {}  # ffmpeg encoders per theme
    for theme in PAPER:
        tables[theme] = {m: lookup_table([m], theme, palette) for m in PANELS}
        tables[theme]["all"] = lookup_table(list(PANELS), theme, palette)
        outputs[theme] = writer(theme)
    for number, frame in enumerate(frames()):
        for theme in PAPER:
            image = recolor(frame, tables[theme])
            outputs[theme].stdin.write(image.tobytes())
            if number == round(POSTER_TIME * FPS):
                still = Image.fromarray(image).resize(SIZE_OUT, Image.Resampling.LANCZOS)
                still.save(POSTER_OUT.format(theme=theme), quality=82, method=6)
    for theme in PAPER:
        outputs[theme].stdin.close()
        outputs[theme].wait()
        for name in (VIDEO_OUT, POSTER_OUT):
            path = Path(name.format(theme=theme))
            print(f"{path}: {path.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
