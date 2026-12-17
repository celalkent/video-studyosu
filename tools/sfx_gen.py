"""Synthetic sound effects for the video pipeline (no network, no sample files).

Usage:
    py tools/sfx_gen.py --type whoosh --duration 1.2 --out whoosh.wav

Output: 44.1 kHz, mono, 16-bit PCM WAV whose length is exactly the requested duration
(clamped to 0.1-10 s) and whose peak is 0.7 of full scale (about -3 dBFS).
The random generator is seeded with 42, so the same input always gives the same file.

Each tag has its own function in GENERATORS. Event sounds (whoosh, click, bell) play at
the start of the file and the rest decays or is silence; texture sounds (heartbeat, rain)
fill the whole duration. The Node wrapper (server/audio/sfx.js) keeps its tag list in sync
with GENERATORS (checked by tests/sfx.test.js).
"""
import argparse
import math
import sys

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR = 44100
PEAK = 0.7
MIN_SEC = 0.1
MAX_SEC = 10.0
SEED = 42


def _bandpass(x, lo, hi):
    sos = butter(4, [lo, hi], btype="bandpass", fs=SR, output="sos")
    return sosfilt(sos, x)


def _lowpass(x, hz):
    return sosfilt(butter(4, hz, btype="lowpass", fs=SR, output="sos"), x)


def _highpass(x, hz):
    return sosfilt(butter(2, hz, btype="highpass", fs=SR, output="sos"), x)


def _fade(x, fade_in, fade_out):
    """Short linear fades so the file never starts or ends with a click."""
    n_in = min(len(x), max(1, int(fade_in * SR)))
    n_out = min(len(x), max(1, int(fade_out * SR)))
    x[:n_in] *= np.linspace(0.0, 1.0, n_in)
    x[-n_out:] *= np.linspace(1.0, 0.0, n_out)
    return x


def whoosh(n, rng):
    """Air rushing past: band-passed noise that sweeps from dark to bright and swells, max 1.5 s."""
    out = np.zeros(n)
    m = min(n, int(1.5 * SR))
    noise = rng.standard_normal(m)
    dark = _bandpass(noise, 200, 900)
    bright = _bandpass(noise, 1200, 5000)
    t = np.linspace(0.0, 1.0, m)
    sweep = t ** 1.5  # dark -> bright
    swell = np.sin(np.pi * t) ** 2  # rise and fall, peak in the middle
    out[:m] = ((1 - sweep) * dark + sweep * bright * 0.8) * swell
    return out


def click(n, rng):
    """A single short UI click at the start: a 2 kHz ping with a noise transient, ~15 ms."""
    out = np.zeros(n)
    m = min(n, int(0.015 * SR))
    t = np.arange(m) / SR
    ping = np.sin(2 * np.pi * 2000 * t) * np.exp(-t / 0.003)
    tick = _highpass(rng.standard_normal(m), 3000) * np.exp(-t / 0.0015) * 0.6
    out[:m] = ping + tick
    return out


def bell(n, rng):
    """A struck bell: inharmonic partials with exponential decay (higher partials die faster)."""
    t = np.arange(n) / SR
    f0 = 880.0
    partials = [(1.0, 1.0, 1.6), (2.0, 0.6, 1.1), (2.76, 0.45, 0.8), (5.4, 0.25, 0.45), (8.93, 0.12, 0.25)]
    out = np.zeros(n)
    for ratio, amp, decay in partials:
        phase = rng.uniform(0, 2 * np.pi)
        out += amp * np.sin(2 * np.pi * f0 * ratio * t + phase) * np.exp(-t / decay)
    attack = min(n, int(0.002 * SR))
    out[:attack] *= np.linspace(0.0, 1.0, attack)
    return out


def heartbeat(n, rng):
    """Low "lub-dub" thumps at 72 beats per minute for the whole duration."""
    out = np.zeros(n)
    period = 60.0 / 72.0
    thump_len = int(0.12 * SR)
    tt = np.arange(thump_len) / SR

    def thump(freq, gain):
        body = np.sin(2 * np.pi * freq * tt) * np.exp(-tt / 0.035)
        return gain * (body + 0.15 * _lowpass(rng.standard_normal(thump_len), 150) * np.exp(-tt / 0.02))

    lub, dub = thump(55.0, 1.0), thump(70.0, 0.7)
    beat = 0.0
    while beat < n / SR:
        for offset, sound in ((0.0, lub), (0.28, dub)):
            start = int((beat + offset) * SR)
            if start >= n:
                break
            end = min(n, start + thump_len)
            out[start:end] += sound[: end - start]
        beat += period
    return out


def rain(n, rng):
    """Steady rain: filtered noise bed plus random droplet ticks, gentle fade in and out."""
    bed = _highpass(_lowpass(rng.standard_normal(n), 6000), 400) * 0.5
    drops = np.zeros(n)
    count = rng.poisson(40 * n / SR)  # about 40 audible drops per second
    tick_len = int(0.004 * SR)
    tt = np.arange(tick_len) / SR
    for pos in rng.integers(0, max(1, n - tick_len), size=count):
        freq = rng.uniform(2500, 6000)
        drops[pos : pos + tick_len] += rng.uniform(0.2, 1.0) * np.sin(2 * np.pi * freq * tt) * np.exp(-tt / 0.0008)
    out = bed + drops
    edge = min(0.3, n / SR / 4)
    return _fade(out, edge, edge)


GENERATORS = {
    "whoosh": whoosh,
    "click": click,
    "bell": bell,
    "heartbeat": heartbeat,
    "rain": rain,
}


def clamp_duration(seconds):
    return float(min(MAX_SEC, max(MIN_SEC, seconds)))


def finalize(x):
    """Peak-normalise to PEAK and convert to 16-bit. Refuses NaN/inf and silent output."""
    x = np.asarray(x, dtype=np.float64)
    if not np.all(np.isfinite(x)):
        raise ValueError("generated audio contains NaN or inf")
    peak = float(np.max(np.abs(x))) if x.size else 0.0
    if peak <= 0.0:
        raise ValueError("generated audio is silent")
    x = x / peak * PEAK
    return np.round(x * 32767).astype(np.int16)


def generate(tag, seconds, seed=SEED):
    rng = np.random.default_rng(seed)
    n = int(round(clamp_duration(seconds) * SR))
    raw = GENERATORS[tag](n, rng)
    raw = _fade(np.array(raw, dtype=np.float64), 0.001, 0.005)
    return finalize(raw)


def _duration_arg(text):
    try:
        value = float(text)
    except ValueError:
        raise argparse.ArgumentTypeError(f"not a number: {text!r}")
    if not math.isfinite(value):
        raise argparse.ArgumentTypeError(f"not a finite number: {text!r}")
    return value


def main(argv=None):
    parser = argparse.ArgumentParser(description="Generate a synthetic sound effect as a WAV file.")
    parser.add_argument("--type", required=True, choices=sorted(GENERATORS), help="effect tag")
    parser.add_argument("--duration", required=True, type=_duration_arg, help=f"seconds, clamped to {MIN_SEC}-{MAX_SEC}")
    parser.add_argument("--out", required=True, help="output .wav path")
    args = parser.parse_args(argv)
    samples = generate(args.type, args.duration)
    wavfile.write(args.out, SR, samples)
    return 0


if __name__ == "__main__":
    sys.exit(main())
