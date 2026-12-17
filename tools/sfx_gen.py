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


# --- Event sounds (short, tied to a word) ------------------------------------------------------


def _env(n, attack, decay):
    """Attack-then-exponential-decay envelope over n samples."""
    t = np.arange(n) / SR
    env = np.exp(-t / max(1e-4, decay))
    a = min(n, max(1, int(attack * SR)))
    env[:a] *= np.linspace(0.0, 1.0, a)
    return env


def _tone(n, freq, decay, attack=0.002, harmonics=((1, 1.0),)):
    t = np.arange(n) / SR
    out = np.zeros(n)
    for mult, amp in harmonics:
        out += amp * np.sin(2 * np.pi * freq * mult * t)
    return out * _env(n, attack, decay)


def _place(out, sound, at_sec):
    start = int(at_sec * SR)
    if start >= len(out):
        return out
    end = min(len(out), start + len(sound))
    out[start:end] += sound[: end - start]
    return out


def pop(n, rng):
    """Bubble/balloon pop: a fast downward pitch blip, ~60 ms."""
    out = np.zeros(n)
    m = min(n, int(0.06 * SR))
    t = np.arange(m) / SR
    freq = 900 * np.exp(-t / 0.02) + 250
    phase = 2 * np.pi * np.cumsum(freq) / SR
    out[:m] = np.sin(phase) * np.exp(-t / 0.015)
    return out


def ding(n, rng):
    """Bright notification ding: two quick sine partials with a soft decay."""
    m = min(n, int(1.2 * SR))
    out = np.zeros(n)
    out[:m] = _tone(m, 1318.5, 0.35, harmonics=((1, 1.0), (2, 0.25), (3, 0.08)))
    return out


def correct(n, rng):
    """Correct answer: rising two-note chime (E6 -> A6)."""
    out = np.zeros(n)
    note = int(0.45 * SR)
    _place(out, _tone(note, 1318.5, 0.18, harmonics=((1, 1.0), (2, 0.2))), 0.0)
    _place(out, _tone(note, 1760.0, 0.25, harmonics=((1, 1.0), (2, 0.2))), 0.11)
    return out


def wrong(n, rng):
    """Wrong answer: low two-step buzzer (square-ish tone falling a semitone)."""
    out = np.zeros(n)
    m = int(0.22 * SR)
    t = np.arange(m) / SR
    for k, f in enumerate((233.1, 220.0)):
        tone = np.tanh(3 * np.sin(2 * np.pi * f * t)) * _env(m, 0.005, 0.2)
        _place(out, _lowpass(tone, 2500), k * 0.24)
    return out


def sparkle(n, rng):
    """Magic sparkle: a quick shower of high random pings."""
    out = np.zeros(n)
    span = min(n / SR, 1.0)
    ping_len = int(0.25 * SR)
    for _ in range(14):
        at = rng.uniform(0, span * 0.7)
        f = rng.uniform(2500, 6500)
        _place(out, _tone(ping_len, f, 0.06) * rng.uniform(0.3, 1.0), at)
    return out


def riser(n, rng):
    """Tension riser: noise and tone sweeping up over the whole duration (max 3 s), ends sharply."""
    m = min(n, int(3.0 * SR))
    t = np.linspace(0.0, 1.0, m)
    freq = 200 + 1800 * t ** 2
    tone = np.sin(2 * np.pi * np.cumsum(freq) / SR) * 0.5
    noise = _highpass(rng.standard_normal(m), 800) * t * 0.6
    out = np.zeros(n)
    out[:m] = (tone + noise) * t ** 1.5
    return out


def impact(n, rng):
    """Cinematic hit: low sine drop plus a noise crack, ~1 s tail."""
    m = min(n, int(1.2 * SR))
    t = np.arange(m) / SR
    freq = 90 * np.exp(-t / 0.25) + 38
    body = np.sin(2 * np.pi * np.cumsum(freq) / SR) * np.exp(-t / 0.35)
    crack = _lowpass(rng.standard_normal(m), 3000) * np.exp(-t / 0.04) * 0.5
    out = np.zeros(n)
    out[:m] = body + crack
    return out


def shutter(n, rng):
    """Camera shutter: two short mechanical clicks."""
    out = np.zeros(n)
    m = int(0.02 * SR)
    t = np.arange(m) / SR
    clk = _bandpass(rng.standard_normal(m), 1500, 7000) * np.exp(-t / 0.004)
    _place(out, clk, 0.0)
    _place(out, clk * 0.7, 0.09)
    return out


def drumroll(n, rng):
    """Snare drum roll for the whole duration (max 3 s), swelling up, ends with a hit."""
    out = np.zeros(n)
    dur = min(n / SR, 3.0)
    hit_len = int(0.05 * SR)
    t = np.arange(hit_len) / SR
    k = 0
    at = 0.0
    while at < dur - 0.1:
        g = 0.3 + 0.7 * (at / dur)
        _place(out, _bandpass(rng.standard_normal(hit_len), 300, 6000) * np.exp(-t / 0.015) * g * rng.uniform(0.7, 1.0), at)
        at += 0.045
        k += 1
    big = int(0.4 * SR)
    tb = np.arange(big) / SR
    _place(out, (_bandpass(rng.standard_normal(big), 200, 6000) * np.exp(-tb / 0.08) + np.sin(2 * np.pi * 70 * tb) * np.exp(-tb / 0.1)) * 1.3, max(0.0, dur - 0.1))
    return out


def splash(n, rng):
    """Water splash: a broadband burst with a bubbly low-passed tail."""
    m = min(n, int(1.0 * SR))
    t = np.arange(m) / SR
    burst = _bandpass(rng.standard_normal(m), 300, 8000) * np.exp(-t / 0.12)
    out = np.zeros(n)
    out[:m] = burst
    for _ in range(10):
        _place(out, pop(int(0.06 * SR), rng) * rng.uniform(0.1, 0.35), rng.uniform(0.05, 0.6))
    return out


def typing(n, rng):
    """Keyboard typing: irregular short key clicks for the whole duration."""
    out = np.zeros(n)
    m = int(0.012 * SR)
    t = np.arange(m) / SR
    at = 0.02
    while at < n / SR - 0.02:
        key = _bandpass(rng.standard_normal(m), 1500, 6000) * np.exp(-t / 0.003) * rng.uniform(0.5, 1.0)
        _place(out, key, at)
        at += rng.uniform(0.07, 0.18)
    return out


# --- Texture sounds (fill the whole duration) ----------------------------------------------------


def tick(n, rng):
    """Clock ticking: alternating tick/tock once per second."""
    out = np.zeros(n)
    m = int(0.02 * SR)
    at = 0.0
    k = 0
    while at < n / SR:
        f = 3200 if k % 2 == 0 else 2600
        _place(out, _tone(m, f, 0.004) + _highpass(rng.standard_normal(m), 4000) * _env(m, 0.0005, 0.002) * 0.3, at)
        at += 0.5
        k += 1
    return out


def thunder(n, rng):
    """Thunder: a sharp crack then a long low rumble."""
    t = np.arange(n) / SR
    crack = _highpass(rng.standard_normal(n), 1000) * np.exp(-t / 0.05) * 0.6
    rumble = _lowpass(rng.standard_normal(n), 120) * 6.0
    swell = np.exp(-t / max(0.6, n / SR / 2.5)) * (1 - np.exp(-t / 0.15))
    return crack + rumble * swell


def wind(n, rng):
    """Wind: band-passed noise whose loudness and colour drift slowly."""
    noise = rng.standard_normal(n)
    low = _bandpass(noise, 150, 700)
    high = _bandpass(noise, 600, 2000)
    t = np.arange(n) / SR
    gust = 0.55 + 0.45 * np.sin(2 * np.pi * 0.23 * t + rng.uniform(0, 6)) * np.sin(2 * np.pi * 0.07 * t + 1)
    out = (low + high * 0.5 * gust) * gust
    edge = min(0.5, n / SR / 4)
    return _fade(out, edge, edge)


def waves(n, rng):
    """Sea waves: low-passed noise rising and falling every ~5 s."""
    t = np.arange(n) / SR
    wash = _lowpass(rng.standard_normal(n), 1500)
    swell = (0.5 - 0.5 * np.cos(2 * np.pi * t / 5.0)) ** 2 + 0.08
    out = wash * swell
    edge = min(0.5, n / SR / 4)
    return _fade(out, edge, edge)


def bubbles(n, rng):
    """Underwater bubbles: many small upward pitch blips."""
    out = np.zeros(n)
    m = int(0.05 * SR)
    t = np.arange(m) / SR
    count = int(14 * n / SR) + 1
    for _ in range(count):
        f0 = rng.uniform(300, 900)
        freq = f0 * (1 + 2.5 * t / 0.05)
        blip = np.sin(2 * np.pi * np.cumsum(freq) / SR) * _env(m, 0.003, 0.015) * rng.uniform(0.3, 1.0)
        _place(out, blip, rng.uniform(0, max(0.01, n / SR - 0.05)))
    return _fade(_lowpass(out, 3000), 0.1, 0.1)


def fire(n, rng):
    """Campfire: a soft roar with random crackles."""
    roar = _lowpass(rng.standard_normal(n), 500) * 0.8
    out = roar.copy()
    m = int(0.006 * SR)
    t = np.arange(m) / SR
    for pos in rng.integers(0, max(1, n - m), size=rng.poisson(9 * n / SR)):
        out[pos : pos + m] += _highpass(rng.standard_normal(m), 2000) * np.exp(-t / 0.0015) * rng.uniform(0.5, 2.0)
    edge = min(0.4, n / SR / 4)
    return _fade(out, edge, edge)


def applause(n, rng):
    """Applause: dense random hand claps that swell and fade."""
    out = np.zeros(n)
    m = int(0.015 * SR)
    t = np.arange(m) / SR
    count = int(60 * n / SR)
    for pos in rng.integers(0, max(1, n - m), size=count):
        out[pos : pos + m] += _bandpass(rng.standard_normal(m), 800, 5000) * np.exp(-t / 0.004) * rng.uniform(0.3, 1.0)
    edge = min(0.6, n / SR / 3)
    return _fade(out, edge * 0.5, edge)


def space(n, rng):
    """Space ambience: slow detuned low drone with a faint shimmering top."""
    t = np.arange(n) / SR
    drone = np.sin(2 * np.pi * 55 * t) + 0.7 * np.sin(2 * np.pi * 55.4 * t) + 0.4 * np.sin(2 * np.pi * 82.6 * t)
    shimmer = _bandpass(rng.standard_normal(n), 3000, 6000) * (0.04 + 0.04 * np.sin(2 * np.pi * 0.2 * t))
    out = drone * (0.8 + 0.2 * np.sin(2 * np.pi * 0.1 * t)) + shimmer * 6
    edge = min(1.0, n / SR / 3)
    return _fade(out, edge, edge)


def birds(n, rng):
    """Birdsong: short frequency-swept chirps in small random groups."""
    out = np.zeros(n)
    at = min(rng.uniform(0.05, 0.3), n / SR * 0.2)
    first = True
    while first or at < n / SR - 0.2:  # at least one group, even in a very short file
        first = False
        for k in range(int(rng.integers(2, 5))):
            m = int(rng.uniform(0.05, 0.11) * SR)
            t = np.arange(m) / SR
            f0 = rng.uniform(2500, 4200)
            freq = f0 + rng.uniform(-1500, 1500) * (t / t[-1])
            chirp = np.sin(2 * np.pi * np.cumsum(freq) / SR) * np.sin(np.pi * t / t[-1]) ** 2
            _place(out, chirp * rng.uniform(0.4, 1.0), at + k * 0.13)
        at += rng.uniform(0.6, 1.6)
    return out


GENERATORS = {
    "whoosh": whoosh,
    "click": click,
    "bell": bell,
    "heartbeat": heartbeat,
    "rain": rain,
    # events
    "pop": pop,
    "ding": ding,
    "correct": correct,
    "wrong": wrong,
    "sparkle": sparkle,
    "riser": riser,
    "impact": impact,
    "shutter": shutter,
    "drumroll": drumroll,
    "splash": splash,
    "typing": typing,
    # textures
    "tick": tick,
    "thunder": thunder,
    "wind": wind,
    "waves": waves,
    "bubbles": bubbles,
    "fire": fire,
    "applause": applause,
    "space": space,
    "birds": birds,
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
