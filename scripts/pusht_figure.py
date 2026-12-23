"""
@author: Mohammad Al-Jarrah

Draw the Push-T figure on the home page (Figure 4) as SVG: one test episode of the optimal transport
policy (OTP) in five stills, and the mean score of the eight policies against the time per episode.

The stills are redrawn from the animation in the Prime Video slides: the pose of the T-shaped block and
the position of the robot are read from the pixels of five frames and drawn again as shapes, so the
picture stays sharp at any size. The numbers in the chart are Table 2 of the paper (arXiv:2611.19815).
Colors come from the site theme (the pt-* classes in assets/theme/manuscript.scss).

Needs numpy, scipy, and Pillow. Run from the repository root:
    python3 scripts/pusht_figure.py
"""

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.optimize import minimize

# --- Files ---
SOURCE = Path("talks/2026-12-prime-video/slides/figs/pusht_rollouts.gif")  # animation of all eight policies
OUT = Path("assets/figures/_pusht.qmd")  # raw HTML included in index.qmd

# --- Position of the episode in the animation, in pixels ---
TILE = 96  # side of one episode
LEFT, TOP = 10 + 2 * 99, 44 + 1 * 99  # OTP panel, second row, third column
FRAMES = (0, 29, 58, 87, 116)  # evenly spaced; the episode is complete in the last one
STEPS = 2  # simulation steps between two frames of the animation

# --- The simulation, in its own units ---
WORLD = 512  # side of the workspace
TEE = np.array([(-60, 0), (60, 0), (60, 30), (15, 30), (15, 120), (-15, 120), (-15, 30), (-60, 30)], float)  # block
TARGET = (256, 256, math.pi / 4)  # pose (x, y, angle) the block has to reach
ROBOT = 15  # radius of the robot's round tip
BLOCK_COLORS = np.array([(143, 163, 184), (119, 136, 153)], float)  # fill and edge of the block in the animation
OTHER_COLORS = np.array([(144, 238, 144), (255, 255, 255)], float)  # target and background

# --- Table 2 of the paper: name, mean score, standard error, seconds per episode, proposed in the paper ---
POLICIES = {
    "OTP": ("Optimal transport policy", 0.943, 0.005, 0.12, True),
    "FMP": ("Flow matching policy", 0.947, 0.004, 3.74, True),
    "SIP": ("Stochastic interpolant policy", 0.965, 0.004, 2.10, True),
    "KRP": ("Knothe–Rosenblatt policy", 0.914, 0.006, 1.25, False),
    "DP": ("Diffusion Policy", 0.915, 0.007, 5.40, False),
    "DPR": ("Diffusion Policy with a residual network", 0.963, 0.004, 2.84, False),
    "CP1": ("Consistency Policy, 1 step", 0.938, 0.006, 0.17, False),
    "CP3": ("Consistency Policy, 3 steps", 0.940, 0.006, 0.29, False),
}
# Short name in the chart (one or two lines), its offset from the point, and the end of the text that touches it.
# The offsets leave room for the larger type that the theme sets on phones.
LABELS = {
    "OTP": (["OT policy"], 9, -9, "start"), "FMP": (["Flow matching"], -10, 5, "end"),
    "SIP": (["Stochastic interpolant"], -10, 5, "end"), "KRP": (["Knothe–Rosenblatt"], -10, 5, "end"),
    "DP": (["Diffusion Policy"], 0, -22, "middle"), "DPR": (["Diffusion,", "residual net"], 11, -2, "start"),
    "CP1": (["Consistency Policy, 1 step"], 6, 24, "start"), "CP3": (["3 steps"], 10, 5, "start"),
}

# --- Layout, in SVG units (pixels at the full width of the column) ---
WIDTH = 520  # width of both parts
VIEW = (0, 40, 400)  # part of the workspace shown in a still: left, top, side
SIDE, GAP = 98, 7.5  # side of a still and the space between two
CHART = (46, 24, 502, 186)  # plotting area: left, top, right, bottom
TIMES = (0.08, 10)  # horizontal range in seconds, log scale
SCORES = (0.90, 0.975)  # vertical range


# --- Reading the stills ---
def corners(pose):
    """Corners of the T-shaped block at a pose (x, y, angle)."""
    x, y, angle = pose
    c, s = math.cos(angle), math.sin(angle)
    return TEE @ np.array([[c, s], [-s, c]]) + [x, y]


def coverage(pose, fine=8):
    """Fraction of every pixel of a still that the block covers at a pose."""
    image = Image.new("L", (TILE * fine, TILE * fine))
    ImageDraw.Draw(image).polygon([tuple(p * TILE * fine / WORLD) for p in corners(pose)], fill=1)
    return np.asarray(image, float).reshape(TILE, fine, TILE, fine).mean((1, 3))


def block_pose(still):
    """Pose of the block whose coverage matches the block-colored pixels best."""
    def distance(colors):
        """Distance from every pixel to the nearest of the colors."""
        return np.min([np.linalg.norm(still - color, axis=2) for color in colors], axis=0)

    seen = (distance(BLOCK_COLORS) < distance(OTHER_COLORS)).astype(float)  # 1 where the block shows
    red, green, blue = still[..., 0], still[..., 1], still[..., 2]
    known = ~(((red > 200) & (green < 140)) | ((blue > 200) & (red < 130)))  # not under the robot or its marker
    known[:16, 56:] = False  # the score is written here
    known[[0, 1, -2, -1]] = known[:, [0, 1, -2, -1]] = False  # frame around the still

    def mismatch(p):
        """Squared error of the coverage; the angle is scaled to match the size of the positions."""
        return (((coverage((p[0], p[1], p[2] / 100)) - seen) ** 2) * known).sum()

    rows, columns = np.nonzero(seen * known)
    center = np.array([columns.mean(), rows.mean()]) * WORLD / TILE  # center of the visible block
    starts = []
    for angle in np.arange(0, 2 * math.pi, math.pi / 8):
        c, s = math.cos(angle), math.sin(angle)
        starts.append(np.array([center[0] + 45 * s, center[1] - 45 * c, 100 * angle]))
    fits = []
    for p in sorted(starts, key=mismatch)[:4]:  # refine the four best starting angles
        simplex = np.vstack([p, p + np.diag([12.0, 12.0, 12.0])])
        fits.append(minimize(mismatch, p, method="Nelder-Mead", options={"initial_simplex": simplex, "xatol": 0.05}))
    best = min(fits, key=lambda fit: fit.fun).x
    return best[0], best[1], best[2] / 100


def robot_position(still):
    """Center of the blue disk that marks the robot."""
    red, green, blue = still[..., 0], still[..., 1], still[..., 2]
    rows, columns = np.nonzero((blue > 200) & (red < 110) & (green < 150))
    return tuple((v.min() + v.max() + 1) / 2 * WORLD / TILE for v in (columns, rows))


# --- Drawing ---
def num(v):
    """Write a coordinate with one decimal at most."""
    return f"{v:.1f}".rstrip("0").rstrip(".")


def episode_svg():
    """The five stills, left to right."""
    animation = Image.open(SOURCE)
    left, top, side = VIEW
    scale = SIDE / side  # SVG units per simulation unit
    parts = []
    for n, frame in enumerate(FRAMES):
        animation.seek(frame)
        still = np.asarray(animation.convert("RGB").crop((LEFT, TOP, LEFT + TILE, TOP + TILE)), float)
        x0 = n * (SIDE + GAP)  # left edge of this still

        def path(pose):
            """Outline of the block at a pose."""
            points = (corners(pose) - [left, top]) * scale + [x0 + 0.5, 0.5]
            return "M" + "L".join(f"{num(x)} {num(y)}" for x, y in points) + "Z"

        rx, ry = robot_position(still)
        parts.append(
            f'<path class="pt-target" d="{path(TARGET)}"/><path class="pt-block" d="{path(block_pose(still))}"/>'
            f'<circle class="pt-robot" cx="{num((rx - left) * scale + x0 + 0.5)}" cy="{num((ry - top) * scale + 0.5)}" '
            f'r="{num(ROBOT * scale)}"/>'
            f'<rect class="pt-frame" x="{num(x0 + 0.5)}" y="0.5" width="{SIDE - 1}" height="{SIDE - 1}" rx="3"/>'
            f'<text class="pt-text pt-mut" x="{num(x0 + SIDE / 2)}" y="{SIDE + 19}" text-anchor="middle">step {STEPS * frame + 1}</text>')
    return parts


def chart_svg():
    """Mean score against the time per episode, one point per policy."""
    left, top, right, bottom = CHART

    def x_at(seconds):
        """Horizontal position of a time."""
        return left + (right - left) * math.log(seconds / TIMES[0]) / math.log(TIMES[1] / TIMES[0])

    def y_at(score):
        """Vertical position of a score."""
        return bottom - (bottom - top) * (score - SCORES[0]) / (SCORES[1] - SCORES[0])

    parts = [f'<path class="pt-axes" d="M{left} {top}V{bottom}H{right}"/>',
             '<text class="pt-text pt-mut" x="0" y="13">Mean score</text>',
             f'<text class="pt-text pt-mut" x="{num((x_at(0.1) + x_at(1)) / 2)}" y="{bottom + 20}" text-anchor="middle">Time per episode</text>']
    for score in (0.90, 0.92, 0.94, 0.96):
        parts.append(f'<text class="pt-text pt-mut" x="{left - 8}" y="{num(y_at(score) + 4.5)}" text-anchor="end">{score:.2f}</text>')
        if score > SCORES[0]:
            parts.append(f'<path class="pt-grid" d="M{left} {num(y_at(score))}H{right}"/>')
    for seconds in (0.1, 1, 10):
        parts.append(f'<path class="pt-axes" d="M{num(x_at(seconds))} {bottom}v5"/>')
        parts.append(f'<text class="pt-text pt-mut" x="{num(x_at(seconds))}" y="{bottom + 20}" text-anchor="middle">{seconds:g} s</text>')
    for key, (_, score, error, seconds, proposed) in POLICIES.items():
        kind = "pt-otp" if key == "OTP" else "pt-ours" if proposed else "pt-base"
        x, y = x_at(seconds), y_at(score)
        lines, dx, dy, anchor = LABELS[key]
        name = lines[0] + "".join(f'<tspan x="{num(x + dx)}" dy="1.15em">{line}</tspan>' for line in lines[1:])
        parts.append(f'<path class="pt-bar {kind}" d="M{num(x)} {num(y_at(score - error))}V{num(y_at(score + error))}"/>')
        parts.append(f'<circle class="pt-dot {kind}" cx="{num(x)}" cy="{num(y)}" r="{5.5 if key == "OTP" else 4.5}"/>')
        parts.append(f'<text class="pt-text pt-name {kind}" x="{num(x + dx)}" y="{num(y + dy)}" text-anchor="{anchor}">{name}</text>')
    return parts


def main():
    """Write the two SVGs as raw HTML."""
    episode_alt = ("Five stills of one Push-T test episode of the optimal transport policy. The robot, a round tip, turns the "
                   "T-shaped block and pushes it onto the T-shaped target, where it ends exactly in place.")
    chart_alt = ("Mean score against time per episode, log scale. " +
                 "; ".join(f"{name}: {score:.3f} at {seconds:g} s" for name, score, _, seconds, _ in POLICIES.values()) + ".")
    lines = ["```{=html}", "<!-- Written by scripts/pusht_figure.py; edit that file instead. -->",
             f'<svg class="pt-svg pt-episode" viewBox="0 0 {WIDTH} {SIDE + 26}" role="img" aria-label="{episode_alt}">',
             *episode_svg(), "</svg>",
             f'<svg class="pt-svg pt-chart" viewBox="0 0 {WIDTH} {CHART[3] + 28}" role="img" aria-label="{chart_alt}">',
             *chart_svg(), "</svg>", "```", ""]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("\n".join(lines), encoding="utf-8")
    print(f"{OUT}: {OUT.stat().st_size / 1e3:.1f} KB")


if __name__ == "__main__":
    main()
