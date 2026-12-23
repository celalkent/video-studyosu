"""Videodan Üret ölçüm betiği. Node sunucusu çağırır:
    python -P reference_analyze.py <ffmpeg> <ffprobe> <video> <çalışma_klasörü>

İzleyiciyi tutan nedenlerin analizi için ölçülebilir veriyi çıkarır: çekim değişimleri (zaman damgalı), açılışın temposu,
ses enerjisi, sessizlikler, renk/doku ve üzerinde zaman yazan kare tabloları. Yorum yapmaz; yorumu Claude yapar.
Ortak ölçümler style_analyze.py'dedir. İlerleme stderr'e "STAGE <ad>", sonuç stdout'a tek JSON olarak yazılır.
"""
import json
import os
import sys
import wave

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -P betiğin klasörünü yola eklemez
import numpy as np
from PIL import Image, ImageDraw

import style_analyze as A

FPS = 4
OPENING = 30.0        # açılış bölümü (sn): kareler burada daha sık alınır
OPENING_FRAMES = 12
BODY_FRAMES = 36
CELL_W = 320
PER_SHEET = 12
COLS = 4


def small_frames(ffmpeg, video, work, duration):
    pattern = os.path.join(work, "m_%05d.png")
    code, _, err = A.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-i", video, "-an", "-sn", "-r", str(FPS),
                          "-vf", "scale=64:36,format=gray", "-f", "image2", "-y", pattern], timeout=900)
    files = sorted(f for f in os.listdir(work) if f.startswith("m_"))
    if not files:
        raise RuntimeError(f"kare çözme başarısız: {err.strip()[-300:]}")
    arr = np.stack([np.asarray(Image.open(os.path.join(work, f)).convert("L"), dtype=np.float32) for f in files])
    for f in files:
        os.remove(os.path.join(work, f))
    # ffmpeg kare hızını düşürürken ilk kareyi yineler (genelde 2 fazla kare); atılmazsa tüm zamanlar 0,5 sn kayar
    lead = len(arr) - round(duration * FPS)
    return arr[lead:] if 0 < lead <= 3 else arr


def find_cuts(frames):
    """Çekim değişimi: ardışık iki karenin yapısı benzemiyorsa (1 - korelasyon). Parlaklıktan bağımsız olduğu için
    karanlık videolarda da çalışır; tamamen siyah/düz karelerde gürültüyü saymamak için piksel farkı da aranır."""
    if len(frames) < 3:
        return []
    f = frames.reshape(len(frames), -1)
    z = f - f.mean(axis=1, keepdims=True)
    norm = np.sqrt((z ** 2).sum(axis=1)) + 1e-6
    corr = (z[:-1] * z[1:]).sum(axis=1) / (norm[:-1] * norm[1:])
    pd = np.abs(np.diff(f, axis=0)).mean(axis=1) / 255.0
    hits = ((1 - corr) > 0.4) & (pd > 0.012)
    cuts, last = [], -99
    for i in np.nonzero(hits)[0]:
        if i - last > 2:  # erime (dissolve) birkaç kareye yayılır: tek değişim sayılır
            cuts.append(round((i + 1) / FPS, 2))
        last = i
    return cuts


def sheet_times(duration):
    head = min(OPENING, duration)
    first = [head * (i + 0.5) / OPENING_FRAMES for i in range(OPENING_FRAMES)]
    rest = duration - head
    n = min(BODY_FRAMES, int(rest // 2))
    return first + [head + rest * (i + 0.5) / n for i in range(n)]


def make_sheets(ffmpeg, video, times, work):
    cells = []
    for i, t in enumerate(times):
        out = os.path.join(work, f"s_{i:03d}.jpg")
        code, _, _ = A.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-ss", f"{t:.3f}", "-i", video, "-frames:v", "1",
                            "-vf", f"scale={CELL_W}:-2", "-q:v", "4", "-y", out], timeout=60)
        if code == 0 and os.path.exists(out):
            with Image.open(out) as im:
                cells.append((t, im.convert("RGB")))
            os.remove(out)
    sheets = []
    for k in range(0, len(cells), PER_SHEET):
        part = cells[k:k + PER_SHEET]
        h = max(im.height for _, im in part)
        rows = (len(part) + COLS - 1) // COLS
        board = Image.new("RGB", (COLS * CELL_W, rows * (h + 18)), (0, 0, 0))
        d = ImageDraw.Draw(board)
        for j, (t, im) in enumerate(part):
            x, y = (j % COLS) * CELL_W, (j // COLS) * (h + 18)
            d.text((x + 4, y + 3), f"{int(t // 60)}:{t % 60:04.1f}", fill=(255, 255, 0))
            board.paste(im, (x, y + 18))
        name = f"sheet_{len(sheets):02d}.jpg"
        board.save(os.path.join(work, name), quality=82)
        sheets.append(name)
    return sheets


def audio_shape(wav):
    """10 sn'lik pencerelerde ses düzeyi (dB) ve 0,7 sn'den uzun sessizlikler (dramatik duraklar)."""
    with wave.open(wav, "rb") as w:
        fs = w.getframerate()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    hop = fs // 10
    n = len(x) // hop
    if n < 10:
        return [], []
    db = 10 * np.log10((x[:n * hop].reshape(n, hop) ** 2).mean(axis=1) + 1e-10)
    levels = [round(float(10 * np.log10(np.mean(10 ** (db[i:i + 100] / 10)))), 1) for i in range(0, n, 100)]
    quiet = db < max(-60.0, float(np.percentile(db, 90)) - 25)
    pauses, start = [], None
    for i in range(n + 1):
        q = i < n and quiet[i]
        if q and start is None:
            start = i
        if not q and start is not None:
            if i - start >= 7:
                pauses.append([round(start / 10, 1), round((i - start) / 10, 1)])
            start = None
    return levels, pauses[:60]


def main():
    ffmpeg, ffprobe, video, work = sys.argv[1:5]
    warnings = []
    info = A.probe(ffprobe, video)
    dur = info["duration"]
    if dur <= 0:
        raise RuntimeError("süre okunamadı")
    A.stage("cuts")
    frames = small_frames(ffmpeg, video, work, dur)
    cuts = find_cuts(frames)
    motion_value, motion_level = A.measure_motion(frames.astype(np.float64))
    lum = round(float(frames.mean() / 255.0), 3)
    frames = None

    A.stage("colors")
    cf = A.extract_frames(ffmpeg, video, dur, A.COLOR_FRAMES, 160, work, "c")
    if len(cf) < 4:
        raise RuntimeError("yeterli örnek kare alınamadı")
    palette, brightness, saturation, texture = A.measure_colors_texture(cf)
    native = A.extract_frames(ffmpeg, video, dur, 3, "'min(1280,iw)'", work, "n")
    texture.update(A.measure_fine_texture(native) if native else {"grain": 0.0, "pixel_or_halftone": False, "scanlines": False})
    for p in cf + native:
        os.remove(p)
    sheets = make_sheets(ffmpeg, video, sheet_times(dur), work)

    levels, pauses, wav, lufs, speech = [], [], None, None, None
    if info["has_audio"]:
        lufs, speech = A.measure_audio(ffmpeg, video, work, A.ffmpeg_caps(ffmpeg))
        wav = os.path.join(work, "speech.wav")  # konuşma tanıma için 16 kHz tek kanal
        code, _, _ = A.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-i", video, "-vn", "-ac", "1", "-ar", "16000",
                            "-c:a", "pcm_s16le", "-f", "wav", "-y", wav], timeout=300)
        if code == 0 and os.path.exists(wav):
            levels, pauses = audio_shape(wav)
        else:
            wav = None
    if wav is None:
        warnings.append("Videoda çözümlenebilir ses yok; analiz yalnız görüntüye dayanıyor.")

    head = min(OPENING, dur)
    print(json.dumps({
        "duration": round(dur, 2), "width": info["width"], "height": info["height"],
        "cuts": cuts,
        "opening": {"seconds": head, "cuts": sum(1 for c in cuts if c <= head)},
        "metrics": {"avg_shot_seconds": round(dur / (len(cuts) + 1), 2), "cuts_per_minute": round(len(cuts) / (dur / 60), 1),
                    "brightness": brightness, "saturation": saturation, "motion_level": motion_level,
                    "loudness_lufs": lufs, "speech_ratio": speech},
        "motion_value": motion_value, "lum_mean": lum, "palette": palette, "texture": texture,
        "loudness_10s": levels, "pauses": pauses, "sheets": sheets, "speech_wav": os.path.basename(wav) if wav else None,
        "warnings": warnings,
    }))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:
        print(json.dumps({"error": str(e)[:500]}))
        sys.exit(1)
