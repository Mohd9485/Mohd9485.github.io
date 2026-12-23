"""Draw the static fallback for Figure 1 (assets/img/otmap-static.svg).

The figure shows conditioning with an optimal transport map next to sequential importance
resampling (SIR), the running example from Mohammad's talks (illustrative only, not a paper result):
X ~ N(0, 1), Y = X^2/2 + sigma W with W ~ N(0, 1), and the observation y* = 1.
Top left: samples of the joint P_{X,Y}, sliced at y*. Top right: the map T(., y*) from the prior P_X
to that slice, the posterior P_{X|Y=y*}. Bottom: the same 20 prior samples, moved by T or
weighted by the likelihood and resampled.
In one dimension the optimal transport map is T(x, y) = F^{-1}(Phi(x)), with Phi the prior CDF
and F the posterior CDF on a grid. The math, the random numbers, and the geometry match
assets/js/otmap.js, which draws the interactive version; this file is the picture shown when
JavaScript is off.

Standard library only. Run from the repository root:
    python3 scripts/otmap_static.py [sigma]
"""

import math
import sys
from pathlib import Path

OUT = Path("assets/img/otmap-static.svg")
G = 1601
LO = -4.0
DX = 8.0 / (G - 1)
XS = [LO + i * DX for i in range(G)]

# Direction A palette (assets/theme/light.scss and dark.scss). The figure sits on the band color.
LIGHT = {"mut": "#5C574F", "acc": "#8E2A33", "band": "#F3EEE3", "ink": "#1E1C19", "sir": "#2B5F8C"}
DARK = {"mut": "#ABA396", "acc": "#EBA09B", "band": "#1E1B16", "ink": "#ECE6DC", "sir": "#8DB9E2"}


def r(v):
    """Round to one decimal, written without a trailing .0 (as in JavaScript)."""
    v = round(v * 10) / 10
    return str(int(v)) if v == int(v) else repr(v)


def jx(y):
    """Joint panel, y in [-1.5, 5]."""
    return 26 + 30 * (y + 1.5)


def sx(x):
    """Map panel, prior axis, x in [-3, 3]."""
    return 264 + 31 * (x + 3)


def sy(t):
    """Both top panels, vertical axis, x in [-3, 3]."""
    return 214 - 31 * (t + 3)


def hx(o, x):
    """Bottom panels, x in [-3, 3], left edge at o."""
    return o + 32 * (x + 3)


def ncdf(x):
    """Standard normal CDF, Abramowitz and Stegun 7.1.26 (the same formula as the JavaScript)."""
    t = 1 / (1 + 0.3275911 * abs(x) / math.sqrt(2))
    e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t
             + 0.254829592) * t * math.exp(-x * x / 2)
    return 0.5 * (1 + e) if x >= 0 else 0.5 * (1 - e)


def ninv(p):
    a, b = -8.0, 8.0
    for _ in range(64):
        m = 0.5 * (a + b)
        if ncdf(m) < p:
            a = m
        else:
            b = m
    return 0.5 * (a + b)


def dot(cx, cy, rad):
    d = 2 * rad
    return (f"M{r(cx - rad)} {r(cy)}a{rad:g} {rad:g} 0 1 0 {d:g} 0"
            f"a{rad:g} {rad:g} 0 1 0 {-d:g} 0Z")


def mulberry32(seed):
    """The random number generator of the JavaScript, on 32-bit integers."""
    mask = 0xFFFFFFFF

    def rand():
        nonlocal seed
        seed = (seed + 0x6D2B79F5) & mask
        t = ((seed ^ (seed >> 15)) * (1 | seed)) & mask
        t = ((t + (((t ^ (t >> 7)) * (61 | t)) & mask)) & mask) ^ t
        return ((t ^ (t >> 14)) & mask) / 4294967296

    return rand


# Fixed samples: the joint cloud, the 20 prior particles, and the offset of the systematic resampling.
RAND = mulberry32(1)
NJ, N = 260, 20
JOINT = [(ninv(RAND()), ninv(RAND())) for _ in range(NJ)]
RAND = mulberry32(2)
PX = [ninv(RAND()) for _ in range(N)]
U0 = RAND()
BINS, BW, HB, HH, FILL = 12, 0.5, 398, 84, 0.47   # histograms: bins on [-3, 3], base line, height, scale
OA, OB = 26, 258                                   # left edges of the OT and SIR panels


def bin_of(x):
    return min(BINS - 1, max(0, math.floor((x + 3) / BW)))


def bars(o, mass, unit):
    d = ""
    for b, m in enumerate(mass):
        if m > 0:
            h = HH * min(1, FILL * m / unit)
            d += f"M{r(o + 16 * b + 0.5)} {HB}v{r(-h)}h15v{r(h)}Z"
    return d


def outline(o, mass, unit):
    d = f"M{o} {HB}"
    for b, m in enumerate(mass):
        d += f"V{r(HB - HH * FILL * m / unit)}H{o + 16 * (b + 1)}"
    return d + f"V{HB}"


def figure(sig):
    prior = ""
    for k in range(121):
        x = -3 + k * 0.05
        prior += ("L" if k else "M") + f"{r(sx(x))} {r(224 + 32 * math.exp(-x * x / 2))}"
    prior_fill = "M264 224L" + prior[1:] + "L450 224Z"
    q = [ninv((j + 0.5) / 10) for j in range(10)]
    prior_dots = "".join(dot(sx(v), 224, 2.6) for v in q)

    lp = [-0.5 * x * x - (1 - 0.5 * x * x) ** 2 / (2 * sig * sig) for x in XS]
    m = max(lp)
    p = [math.exp(v - m) for v in lp]
    z, pmax = sum(p), max(p)
    cdf, c = [], 0.0
    for v in p:
        c += v / z
        cdf.append(c)

    def T(x):
        u = min(max(ncdf(x), 1e-12), 1 - 1e-12)
        a, b = 0, G - 1
        while b - a > 1:
            mid = (a + b) >> 1
            if cdf[mid] < u:
                a = mid
            else:
                b = mid
        f = (u - cdf[a]) / max(cdf[b] - cdf[a], 1e-300)
        return XS[a] + min(max(f, 0), 1) * DX

    joint = ""
    for x, w in JOINT:
        y = 0.5 * x * x + sig * w
        if -1.5 < y < 5 and abs(x) < 3:
            joint += dot(jx(y), sy(x), 1.5)
    x0 = r(jx(1))
    post = ""
    for n in range(0, G, 2):
        t = XS[n]
        if t < -3.001 or t > 3.001:
            continue
        post += ("L" if post else "M") + f"{r(jx(1) + 46 * p[n] / pmax)} {r(sy(t))}"
    post_fill = f"M{x0} 214L" + post[1:] + f"L{x0} 28Z"
    mp = ""
    for n in range(240):
        x = -3 + n * 6 / 239
        mp += ("L" if n else "M") + f"{r(sx(x))} {r(sy(min(max(T(x), -3), 3)))}"
    guides = map_dots = post_dots = ""
    for v in q:
        xx, yy = sx(v), sy(T(v))
        guides += f"M{r(xx)} 224V{r(yy)}H{x0}"
        map_dots += dot(xx, yy, 3.2)
        post_dots += dot(jx(1), yy, 3)

    # Bottom panels: exact bin masses, the transported particles, and the resampled ones.
    exact, ot, sir = [0.0] * BINS, [0.0] * BINS, [0.0] * BINS
    for x, v in zip(XS, p):
        if abs(x) < 3:
            exact[bin_of(x)] += v / z
    unit = max(exact)
    ot_rug = sir_rug = ""
    for x in PX:
        ot[bin_of(T(x))] += 1 / N
        ot_rug += f"M{r(hx(OA, T(x)))} 403v9"
    logw = [-(1 - 0.5 * x * x) ** 2 / (2 * sig * sig) for x in PX]
    w = [math.exp(v - max(logw)) for v in logw]
    total, cum, nxt, distinct = sum(w), 0.0, 0, 0
    for x, v in zip(PX, w):
        cum += v / total
        copies = 0
        while nxt < N and (nxt + U0) / N <= cum:
            copies += 1
            nxt += 1
        if copies:
            distinct += 1
            sir[bin_of(x)] += copies / N
            sir_rug += f"M{r(hx(OB, x))} 403v9"

    def palette(c):
        return (f".mut{{fill:{c['mut']}}}.acc{{fill:{c['acc']}}}.sir{{fill:{c['sir']}}}"
                f".sm{{stroke:{c['mut']}}}.sa{{stroke:{c['acc']}}}.ss{{stroke:{c['sir']}}}"
                f".si{{stroke:{c['ink']}}}.halo{{stroke:{c['band']}}}")

    style = (palette(LIGHT) + "@media (prefers-color-scheme: dark){" + palette(DARK) + "}"
             "text{font-family:'Source Serif 4',Georgia,serif;font-size:15px}.n{font-size:14px}.m{font-size:18px}")
    label = ("Top left: samples of the joint distribution of X and Y, sliced at the observed value y*; the slice is the "
             "bimodal posterior, P sub X given Y equals y*. Top right: the optimal transport map T(·, y*) carries samples "
             "of the Gaussian prior, P sub X, onto that slice. Bottom: 20 particles from the transport map and 20 from "
             "sequential importance resampling (SIR), against the exact posterior. SIR collapses "
             "onto a few particles in one mode; the map covers both modes.")

    def i(s):
        """Math italic inside SVG text."""
        return f'<tspan font-style="italic">{s}</tspan>'

    def psub(s):
        """Bold P with a subscript, ending a label."""
        return ('<tspan font-weight="700">P</tspan>'
                f'<tspan dy="5" font-size="13" style="font-size:13px">{s}</tspan>')

    given = psub(i("X") + "|" + i("Y") + "=" + i("y") + "*")
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 436" width="460" height="436" role="img" aria-label="{label}">
<!-- Generated by scripts/otmap_static.py at sigma = {sig:g}. Do not edit by hand. -->
<style>{style}</style>
<path class="mut" d="{joint}" fill-opacity="0.5"/>
<path class="sm" d="{guides}" fill="none" stroke-opacity="0.32" stroke-width="0.9"/>
<path class="mut" d="{prior_fill}" fill-opacity="0.12"/>
<path class="sm" d="{prior}" fill="none" stroke-width="1.5" stroke-linejoin="round"/>
<path class="acc" d="{post_fill}" fill-opacity="0.16"/>
<path class="sa" d="{post}" fill="none" stroke-width="1.5" stroke-linejoin="round"/>
<path class="sa" d="M{x0} 28V214" fill="none" stroke-width="1.2"/>
<path class="sm" d="M26 28V214H221M264 28V214M264 224H450" fill="none" stroke-width="1"/>
<path class="sa" d="{mp}" fill="none" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
<path class="mut" d="{prior_dots}"/>
<path class="acc" d="{post_dots}"/>
<path class="acc halo" d="{map_dots}" stroke-width="1.6"/>
<text class="mut" x="26" y="16">joint {psub(i("X") + "," + i("Y"))}</text>
<text class="acc" x="264" y="16">map {i("T")}(·, {i("y")}*)</text>
<text class="mut" x="8" y="126">{i("X")}</text>
<text class="mut" x="221" y="231" text-anchor="end">{i("Y")}</text>
<text class="acc" x="{x0}" y="231" text-anchor="middle">{i("y")}*</text>
<text class="acc halo m" x="153" y="125" stroke-width="4" stroke-linejoin="round">{given}</text>
<text class="acc m" x="153" y="125">{given}</text>
<text class="mut" x="450" y="252" text-anchor="end">prior {psub(i("X"))}</text>
<text class="acc" x="26" y="298"><tspan font-weight="700">OT</tspan>: move samples</text>
<text class="sir" x="258" y="298"><tspan font-weight="700">SIR</tspan>: reweight samples</text>
<path class="acc" d="{bars(OA, ot, unit)}" fill-opacity="0.45"/>
<path class="sir" d="{bars(OB, sir, unit)}" fill-opacity="0.45"/>
<path class="si" d="{outline(OA, exact, unit)}{outline(OB, exact, unit)}" fill="none" stroke-width="1.2" stroke-linejoin="round"/>
<path class="sm" d="M26 {HB}H218M258 {HB}H450" fill="none" stroke-width="1"/>
<path class="sa" d="{ot_rug}" fill="none" stroke-width="1.6"/>
<path class="ss" d="{sir_rug}" fill="none" stroke-width="1.6"/>
<text class="mut n" x="26" y="430">20 distinct particles</text>
<text class="mut n" x="258" y="430">{distinct} distinct particle{'' if distinct == 1 else 's'}</text>
</svg>
"""


if __name__ == "__main__":
    sigma = float(sys.argv[1]) if len(sys.argv) > 1 else 0.04
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(figure(sigma), encoding="utf-8")
    print(f"wrote {OUT} (sigma = {sigma:g}, {OUT.stat().st_size} bytes)")
