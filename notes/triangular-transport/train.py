"""
@author: Mohammad Al-Jarrah

Learn the block-triangular map of the note from samples, and save it for the figure "learned".

Model: X ~ N(0, 1) and Y = X^2/2 + 0.4 W, with W ~ N(0, 1) independent of X. The training sees only samples (x, y) of this
model. It solves

    max over f, min over T of  E[ f(X, Y) - f(T(Xbar, Y), Y) + (T(Xbar, Y) - Xbar)^2 / 2 ],

where Xbar is a shuffled copy of X, with two small neural networks for f and T. This is a toy example: it illustrates the
method, and it does not reproduce a result of a paper.

Usage:  python train.py          (needs NumPy, SciPy, and PyTorch; about a minute on a laptop)

Writes data.js, next to this file: a running average of the weights of T, after each number of steps in SAVED. The figure
evaluates the network in the browser. The script also prints the distance between the learned and the exact posterior at
several values of y.
"""

import copy
import json
from pathlib import Path

import numpy as np
import torch
from scipy.stats import norm
from torch import nn

# --- Settings ---
SIGMA = 0.4                                   # noise level of the observation
STEPS = 5000                                  # training steps
INNER = 10                                    # updates of T in each step
BATCH = 1000                                  # samples in each step
WIDTH = 32                                    # width of the two hidden layers
RATE = 2e-3                                   # learning rate at the start, for both networks; it decays to zero
AVERAGE = 0.995                               # weight of the past in the running average of T
SAVED = (0, 100, 200, 300, 500, 1000, 5000)   # steps at which the averaged T is saved
VALUES = np.linspace(0, 3, 7)                 # values of y at which the map is compared with the exact posterior
torch.manual_seed(0)


# --- Samples ---
def joint_samples(n):
    """Return n samples (x, y) of the joint distribution, as two columns."""
    x = torch.randn(n, 1)
    return x, 0.5 * x**2 + SIGMA * torch.randn(n, 1)


def shuffle(x):
    """Return the same values in a random order, which removes their dependence on y."""
    return x[torch.randperm(len(x))]


# --- Networks ---
def network():
    """Return a network with two hidden layers that maps (x, y) to one number."""
    return nn.Sequential(nn.Linear(2, WIDTH), nn.SiLU(), nn.Linear(WIDTH, WIDTH), nn.SiLU(), nn.Linear(WIDTH, 1))


f_net, T_net = network(), network()           # potential, and displacement of the map
T_mean = copy.deepcopy(T_net)                 # running average of the weights of T


def f(x, y):
    """Potential f(x, y)."""
    return f_net(torch.cat([x, y], dim=1))


def T(x, y, net=T_net):
    """Map T(x, y): the point x plus a learned displacement."""
    return x + net(torch.cat([x, y], dim=1))


# --- Comparison with the exact posterior ---
LEVELS = (np.arange(400) + 0.5) / 400         # quantile levels
NORMAL = torch.tensor(norm.ppf(LEVELS), dtype=torch.float32)[:, None]   # quantiles of the prior


def exact_quantiles(y, grid=np.linspace(-5, 5, 4001)):
    """Return the quantiles of the posterior at y, from its density on a grid."""
    p = np.exp(-(grid**2) / 2 - (y - grid**2 / 2) ** 2 / (2 * SIGMA**2))
    F = np.cumsum(p)
    return np.interp(LEVELS, F / F[-1], grid)


def errors(net):
    """Return the W2 distance between the learned and the exact posterior, for every y in VALUES."""
    out = []
    for y in VALUES:
        with torch.no_grad():
            learned = T(NORMAL, torch.full_like(NORMAL, y), net)[:, 0].numpy()
        out.append(np.sqrt(np.mean((np.sort(learned) - exact_quantiles(y)) ** 2)))
    return np.array(out)


# --- Training ---
def update(loss, optimizer):
    """Take one gradient step that decreases the loss."""
    optimizer.zero_grad()
    loss.backward()
    optimizer.step()


def rounded(weights):
    """Return the weights as a list of numbers with four decimals (double precision keeps the text short)."""
    return np.round(weights.detach().double().numpy(), 4).tolist()


optimizer_f = torch.optim.Adam(f_net.parameters(), lr=RATE)
optimizer_T = torch.optim.Adam(T_net.parameters(), lr=RATE)
decay = [torch.optim.lr_scheduler.CosineAnnealingLR(o, STEPS) for o in (optimizer_f, optimizer_T)]
saved = []                                    # one record per entry of SAVED

for step in range(STEPS + 1):
    if step in SAVED:
        saved.append({"step": step, "layers": [{"w": rounded(T_mean[k].weight), "b": rounded(T_mean[k].bias)} for k in (0, 2, 4)]})
        print(f"step {step:5d}   W2 at y = 0, 0.5, ..., 3:", " ".join(f"{e:.3f}" for e in errors(T_mean)), flush=True)

    x, y = joint_samples(BATCH)

    # Inner problem: several updates of the map T.
    for _ in range(INNER):
        xbar = shuffle(x)
        moved = T(xbar, y)
        update((0.5 * (moved - xbar) ** 2 - f(moved, y)).mean(), optimizer_T)

    # Outer problem: one update of the potential f.
    moved = T(shuffle(x), y).detach()
    update((f(moved, y) - f(x, y)).mean(), optimizer_f)

    # Learning rates, and running average of T.
    for schedule in decay:
        schedule.step()
    with torch.no_grad():
        for mean, now in zip(T_mean.parameters(), T_net.parameters()):
            mean.mul_(AVERAGE).add_(now, alpha=1 - AVERAGE)

# --- Data for the figure ---
out = Path(__file__).with_name("data.js")
out.write_text("// Written by train.py: running average of the weights of the learned map T, after several numbers of training steps.\n"
               "globalThis.NoteData = " + json.dumps({"learned": saved}, separators=(",", ":")) + ";\n")
print(f"wrote {out.name}, {out.stat().st_size / 1024:.0f} kB")
