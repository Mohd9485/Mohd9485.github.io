"""
@author: Mohammad Al-Jarrah

Picture for the link previews of a note, 1200 x 630 pixels: section, topic, title, and author on the left, one figure of the note
on the right. It is saved as card.jpg in the folder of the note.

Usage:   python scripts/note_card.py notes/<name> <figure> "First line|Second line|Third line"
Example: python scripts/note_card.py notes/triangular-transport conditioning \
             "From the Monge problem|to conditional distributions|via block-triangular transport"
The figure is one of the stills written by notes_stills.ts, and | separates the lines of the title. Needs Google Chrome, Pillow,
and an internet connection for the font.
"""
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

# --- Settings ---
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"   # browser that takes the picture
FONT = "https://fonts.googleapis.com/css2?family=Source+Serif+4:ital,opsz,wght@0,8..60,200..900;1,8..60,200..900&display=block"   # font of the site
WIDTH, HEIGHT = 1200, 630                                                 # size of the card
FIGURE_WIDTH = 520                                                        # width of the figure on the card
BAND, INK, MUTED, ACCENT = "#F3EEE3", "#1E1C19", "#5C574F", "#8E2A33"     # colors of the light theme

# --- Text of the card ---
note = Path(sys.argv[1])                                                  # folder of the note
title = sys.argv[3].replace("|", "<br>")                                  # title, one line after another
topic = re.search(r'^topic:\s*"([^"]*)"', (note / "index.qmd").read_text(encoding="utf-8"), re.M).group(1)   # topic of the note

# --- Figure: the still in light colors, on the background of the card ---
svg = (note / f"{sys.argv[2]}.svg").read_text(encoding="utf-8")           # still picture of the figure
w, h = map(float, re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', svg).groups())   # its size
figure_height = round(FIGURE_WIDTH * h / w)                               # height of the figure on the card
svg = re.sub(r'width="[\d.]+" height="[\d.]+"', f'width="{FIGURE_WIDTH}" height="{figure_height}"', svg, count=1)
svg = re.sub(r"@media \(prefers-color-scheme:dark\)\{:root\{[^}]*\}\}", "", svg)   # without the dark theme
svg = re.sub(r"--ms-bg:#\w+", f"--ms-bg:{BAND}", svg)

# --- Page that holds the card ---
page = f"""<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="{FONT}"><style>
html, body {{ margin: 0; background: {BAND}; color: {INK}; font-family: "Source Serif 4", Georgia, serif; }}
.text {{ position: absolute; left: 52px; top: 0; height: {HEIGHT}px; display: flex; flex-direction: column; justify-content: center; }}
.text p {{ margin: 0; font-size: 25px; line-height: 1.4; }}
.text p.section {{ margin-bottom: 18px; font-size: 23px; color: {MUTED}; }}
.text b {{ font-weight: 600; color: {ACCENT}; }}
.text span {{ display: block; font-size: 21px; color: {MUTED}; }}
h1 {{ margin: 0 0 30px; font-size: 43.5px; line-height: 1.16; font-weight: 600; letter-spacing: -0.01em; white-space: nowrap; }}
.figure {{ position: absolute; right: 44px; top: {(HEIGHT - figure_height) // 2}px; }}
</style>
<div class="text"><p class="section"><b>Notes</b> · {topic}</p><h1>{title}</h1>
<p>Mohammad Al-Jarrah<span>University of Washington</span></p></div>
<div class="figure">{svg}</div>"""

# --- Picture, taken at twice the size and reduced ---
with tempfile.TemporaryDirectory() as folder:
    source, shot = Path(folder) / "card.html", Path(folder) / "card.png"  # page and raw picture
    source.write_text(page, encoding="utf-8")
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2",
                    f"--window-size={WIDTH},{HEIGHT + 200}", "--virtual-time-budget=5000", f"--user-data-dir={folder}/profile",
                    f"--screenshot={shot}", source.as_uri()], check=True, capture_output=True)
    image = Image.open(shot).convert("RGB").crop((0, 0, 2 * WIDTH, 2 * HEIGHT))   # the window is taller than the card
    image.resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS).save(note / "card.jpg", quality=88, optimize=True, progressive=True)
print(f"{note / 'card.jpg'}: {(note / 'card.jpg').stat().st_size / 1000:.0f} kB")
