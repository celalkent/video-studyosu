"""Stil Stüdyosu ölçüm betiği. Node sunucusu çağırır:
    python -P style_analyze.py <ffmpeg> <ffprobe> <video> <çalışma_klasörü>

Yalnızca ölçülebilir değerler üretir (kesim sıklığı, renk, doku, hareket, ses). Video içeriği,
metin ya da kişi bilgisi çıkarmaz. ffmpeg komutları sabit argüman listesiyle kurulur; kullanıcı
girdisi komuta girmez (dosya yolları sunucunun ürettiği rastgele adlardır). Görsel model için en
fazla 8 küçük kare çalışma klasörüne yazılır; sunucu analiz bitince klasörü siler.

İlerleme stderr'e "STAGE <ad>" satırlarıyla yazılır; sonuç stdout'a tek bir JSON olarak yazılır.
"""
import json
import math
import os
import re
import subprocess
import sys

import numpy as np
from PIL import Image, ImageFilter

SCENE_THRESHOLD = 0.3
COLOR_FRAMES = 12
VISION_FRAMES = 8
MOTION_FPS = 4


def stage(name):
    print(f"STAGE {name}", file=sys.stderr, flush=True)


def run(args, timeout=240, binary=False):
    p = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout)
    return p.returncode, p.stdout if binary else p.stdout.decode("utf-8", "replace"), p.stderr.decode("utf-8", "replace")


def probe(ffprobe, video):
    code, out, err = run([ffprobe, "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height",
                          "-of", "json", video], timeout=60)
    if code != 0:
        raise RuntimeError(f"ffprobe başarısız: {err.strip()[:300]}")
    j = json.loads(out)
    streams = j.get("streams", [])
    v = next((s for s in streams if s.get("codec_type") == "video"), None)
    if not v:
        raise RuntimeError("video akışı yok")
    return {
        "duration": float(j.get("format", {}).get("duration") or 0),
        "width": int(v.get("width") or 0),
        "height": int(v.get("height") or 0),
        "has_audio": any(s.get("codec_type") == "audio" for s in streams),
    }


def ffmpeg_caps(ffmpeg):
    """Tam ffmpeg'de select/ebur128 vardır; Remotion'ın paketlediği küçük ffmpeg'de yoktur."""
    code, out, _ = run([ffmpeg, "-hide_banner", "-filters"], timeout=30)
    names = set(re.findall(r"^\s*[.A-Z|]{2,3}\s+(\w+)\s", out, re.M)) if code == 0 else set()
    return {"select": "select" in names and "showinfo" in names, "ebur128": "ebur128" in names}


def motion_frames(ffmpeg, video, duration, work):
    """Saniyede 4 kare, 64x36 gri: kesim yedeği ve hareket ölçümü için. Kareler ölçümden sonra silinir."""
    span = min(duration, 180.0)
    pattern = os.path.join(work, "m_%04d.png")
    code, _, err = run([ffmpeg, "-hide_banner", "-loglevel", "error", "-t", f"{span:.2f}", "-i", video, "-an", "-sn",
                        "-r", str(MOTION_FPS), "-vf", "scale=64:36,format=gray", "-f", "image2", "-y", pattern])
    files = sorted(f for f in os.listdir(work) if f.startswith("m_"))
    if code != 0 and not files:
        raise RuntimeError(f"kare çözme başarısız: {err.strip()[-300:]}")
    arr = np.stack([np.asarray(Image.open(os.path.join(work, f)).convert("L"), dtype=np.float64) for f in files]) if files else None
    for f in files:
        os.remove(os.path.join(work, f))
    return arr


def measure_cuts(ffmpeg, video, duration, caps, frames):
    if caps["select"]:
        code, _, err = run([ffmpeg, "-hide_banner", "-nostats", "-i", video, "-an", "-sn",
                            "-vf", f"scale=320:-2,select='gt(scene,{SCENE_THRESHOLD})',showinfo", "-f", "null", "-"])
        if code != 0:
            raise RuntimeError(f"kesim ölçümü başarısız: {err.strip()[-300:]}")
        cuts = len(re.findall(r"pts_time:\s*[\d.]+", err))
        method = "ffmpeg select/scene"
    else:
        # Yedek: ardışık karelerin ortalama farkı + parlaklık histogramı farkı (ffmpeg scene skoruna benzer)
        cuts = 0
        if frames is not None and len(frames) > 2:
            hist = np.stack([np.histogram(f, bins=16, range=(0, 256))[0] / f.size for f in frames])
            hd = 0.5 * np.abs(np.diff(hist, axis=0)).sum(axis=1)
            pd = np.abs(np.diff(frames, axis=0)).mean(axis=(1, 2)) / 255.0
            score = 0.5 * hd + 0.5 * pd
            last = -99
            for i, sc in enumerate(score):
                if sc > SCENE_THRESHOLD * 0.8 and i - last > 1:
                    cuts += 1
                    last = i
        method = "kare farkı (yedek)"
    minutes = max(duration / 60.0, 1e-6)
    return {
        "cuts": cuts,
        "cuts_per_minute": round(cuts / minutes, 1),
        "avg_shot_seconds": round(duration / (cuts + 1), 2),
        "method": method,
    }


def extract_frames(ffmpeg, video, duration, count, width, out_dir, prefix):
    """Eşit aralıklı kareler: her zaman noktası ayrı alınır (hızlı arama)."""
    paths = []
    for i in range(count):
        t = duration * (i + 0.5) / count
        out = os.path.join(out_dir, f"{prefix}_{i:02d}.jpg")
        code, _, _ = run([ffmpeg, "-hide_banner", "-loglevel", "error", "-ss", f"{t:.3f}", "-i", video,
                          "-frames:v", "1", "-vf", f"scale={width}:-2", "-q:v", "4", "-y", out], timeout=60)
        if code == 0 and os.path.exists(out):
            paths.append(out)
    return paths


def kmeans(pixels, k=5, iters=20, seed=7):
    rng = np.random.default_rng(seed)
    centers = pixels[rng.choice(len(pixels), size=k, replace=False)].astype(np.float64)
    for _ in range(iters):
        d = ((pixels[:, None, :] - centers[None, :, :]) ** 2).sum(axis=2)
        labels = d.argmin(axis=1)
        new = np.array([pixels[labels == j].mean(axis=0) if np.any(labels == j) else centers[j] for j in range(k)])
        if np.allclose(new, centers, atol=0.5):
            break
        centers = new
    counts = np.bincount(labels, minlength=k)
    order = np.argsort(-counts)
    return centers[order], counts[order] / counts.sum()


def hexcolor(c):
    r, g, b = (int(max(0, min(255, round(x)))) for x in c)
    return f"#{r:02x}{g:02x}{b:02x}"


def measure_colors_texture(frames):
    imgs = [Image.open(p).convert("RGB") for p in frames]
    arrs = [np.asarray(im, dtype=np.float64) for im in imgs]
    pix = np.concatenate([a.reshape(-1, 3) for a in arrs])
    rng = np.random.default_rng(1)
    sample = pix[rng.choice(len(pix), size=min(len(pix), 20000), replace=False)]
    centers, _ = kmeans(sample, k=5)
    palette = [hexcolor(c) for c in centers]

    hsv = np.concatenate([np.asarray(im.convert("HSV"), dtype=np.float64).reshape(-1, 3) for im in imgs])
    brightness = float(hsv[:, 2].mean() / 255.0)
    saturation = float(hsv[:, 1].mean() / 255.0)

    vign = []
    for im in imgs:
        g = np.asarray(im.convert("L"), dtype=np.float64)
        h, w = g.shape
        bh, bw = max(1, h // 6), max(1, w // 6)
        center = g[h // 3: 2 * h // 3, w // 3: 2 * w // 3].mean()
        corners = np.concatenate([g[:bh, :bw].ravel(), g[:bh, -bw:].ravel(), g[-bh:, :bw].ravel(), g[-bh:, -bw:].ravel()]).mean()
        if center > 8:
            vign.append(max(0.0, min(1.0, 1.0 - corners / center)))
    texture = {"vignette": round(float(np.median(vign)) if vign else 0.0, 2)}
    return palette, round(brightness, 3), round(saturation, 3), texture


def measure_fine_texture(frames):
    """Gren, piksel/halftone ve tarama çizgisi: doğal çözünürlükteki karelerde ölçülür."""
    grain, pixel, halftone, scan = [], [], [], []
    for p in frames:
        g = np.asarray(Image.open(p).convert("L"), dtype=np.float64)
        blur = np.asarray(Image.open(p).convert("L").filter(ImageFilter.GaussianBlur(1.5)), dtype=np.float64)
        res = g - blur
        gy, gx = np.gradient(blur)
        flat = np.hypot(gx, gy) < 2.0  # kenarları dışarıda bırak: gren yalnızca düz bölgelerde ölçülür
        if flat.mean() > 0.05:
            grain.append(float(res[flat].std()))
        # Piksel sanatı: sert geçişler belirli bir blok aralığında (3-12 px) tekrarlanır
        d = np.abs(np.diff(g, axis=1)) > 12
        cols = np.nonzero(d)[1]
        best = 0.0
        if len(cols) > 500:
            for n in range(3, 13):
                c = np.bincount(cols % n, minlength=n)
                best = max(best, c.max() / c.sum() * n / 2.0)
        pixel.append(best)
        # Halftone: düzenli nokta deseni frekans uzayında belirgin tepe bırakır
        h, w = g.shape
        s = min(h, w, 512)
        crop = g[(h - s) // 2:(h - s) // 2 + s, (w - s) // 2:(w - s) // 2 + s]
        F = np.abs(np.fft.fftshift(np.fft.fft2(crop - crop.mean())))
        yy, xx = np.mgrid[:s, :s]
        r = np.hypot(yy - s / 2, xx - s / 2)
        band = F[(r > s * 0.08) & (r < s * 0.45)]
        halftone.append(float(band.max() / (np.median(band) + 1e-9)) if band.size else 0.0)
        rows = g.mean(axis=1)
        if len(rows) > 16:
            even, odd = rows[0::2], rows[1::2]
            m = min(len(even), len(odd))
            alt = np.abs(even[:m] - odd[:m]).mean()
            smooth = np.abs(np.diff(even[:m])).mean() + 1e-6
            scan.append(alt / smooth)
    med = lambda v: float(np.median(v)) if v else 0.0
    return {
        "grain": round(min(1.0, med(grain) / 6.0), 2),
        "pixel_or_halftone": bool(med(pixel) > 1.6 or med(halftone) > 400),
        "scanlines": bool(med(scan) > 2.0),
    }



def measure_motion(frames):
    """Ardışık kareler arası ortalama fark (kesim sıçramaları hariç): düşük / orta / yüksek."""
    if frames is None or len(frames) < 3:
        return None, None
    diffs = np.abs(np.diff(frames, axis=0)).mean(axis=(1, 2))
    cut = np.percentile(diffs, 90)
    steady = diffs[diffs <= cut] if np.any(diffs <= cut) else diffs
    value = float(steady.mean())
    level = "low" if value < 3 else "medium" if value < 9 else "high"
    return round(value, 2), level


def k_weighted_loudness(x, fs):
    """ITU-R BS.1770 entegre ses yüksekliği (tek kanal): K-ağırlık + 400 ms bloklar + -70/-10 LU kapıları."""
    try:
        from scipy.signal import lfilter
    except ImportError:
        lfilter = None
    if lfilter is not None:
        # Yüksek raf ve yüksek geçiren süzgeçler (pyloudnorm ile aynı formüller)
        def shelf(G=3.99984385397, Q=0.7071752369554193, fc=1681.9744509555319):
            A = 10 ** (G / 40.0); w0 = 2 * math.pi * fc / fs; al = math.sin(w0) / (2 * Q); c = math.cos(w0)
            b = [A * ((A + 1) + (A - 1) * c + 2 * math.sqrt(A) * al), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - 2 * math.sqrt(A) * al)]
            a = [(A + 1) - (A - 1) * c + 2 * math.sqrt(A) * al, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - 2 * math.sqrt(A) * al]
            return b, a
        def highpass(Q=0.5003270373253953, fc=38.13547087613982):
            w0 = 2 * math.pi * fc / fs; al = math.sin(w0) / (2 * Q); c = math.cos(w0)
            return [(1 + c) / 2, -(1 + c), (1 + c) / 2], [1 + al, -2 * c, 1 - al]
        b, a = shelf(); x = lfilter(b, a, x)
        b, a = highpass(); x = lfilter(b, a, x)
    block, step = int(0.4 * fs), int(0.1 * fs)
    if len(x) < block:
        return None
    z = np.array([np.mean(x[i:i + block] ** 2) for i in range(0, len(x) - block + 1, step)])
    L = -0.691 + 10 * np.log10(z + 1e-12)
    z1 = z[L > -70]
    if not len(z1):
        return None
    rel = -0.691 + 10 * np.log10(z1.mean()) - 10
    z2 = z[(L > -70) & (L > rel)]
    return round(float(-0.691 + 10 * np.log10(z2.mean())), 1) if len(z2) else None


def measure_audio(ffmpeg, video, work, caps):
    import wave
    wav = os.path.join(work, "a.wav")
    code, _, err = run([ffmpeg, "-hide_banner", "-loglevel", "error", "-i", video, "-vn", "-ac", "1", "-ar", "48000",
                        "-c:a", "pcm_s16le", "-f", "wav", "-y", wav])
    if code != 0 or not os.path.exists(wav):
        return None, None
    try:
        with wave.open(wav, "rb") as w:
            fs = w.getframerate()
            x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float64) / 32768.0
    finally:
        os.remove(wav)
    lufs = None
    if caps["ebur128"]:
        code, _, err = run([ffmpeg, "-hide_banner", "-nostats", "-i", video, "-vn", "-af", "ebur128", "-f", "null", "-"])
        m = re.findall(r"I:\s*(-?[\d.]+)\s*LUFS", err)
        lufs = float(m[-1]) if code == 0 and m else None
    if lufs is None:
        lufs = k_weighted_loudness(x, fs)
    if lufs is not None and lufs <= -69:
        lufs = None  # sessiz ses akışı
    # Kaba konuşma/müzik oranı: konuşmada enerji hecelerle hızla iniş çıkış yapar ve kısa sessizlikler olur;
    # müzikte enerji daha düzenlidir. 1 sn pencerelerde 25 ms enerji değişkenliğine bakılır.
    speech = None
    fl = int(fs * 0.025)
    nf = len(x) // fl
    if lufs is not None and nf >= 40:
        e = (x[: nf * fl].reshape(nf, fl) ** 2).mean(axis=1)
        loud = e > max(1e-7, np.percentile(e, 95) * 0.01)
        win = 40
        speechy = total = 0
        for i in range(0, nf - win + 1, win):
            seg = e[i:i + win]
            if loud[i:i + win].mean() < 0.3:
                continue
            total += 1
            cv = seg.std() / (seg.mean() + 1e-12)
            gaps = (seg < seg.max() * 0.05).mean()
            if cv > 0.9 or gaps > 0.15:
                speechy += 1
        speech = round(speechy / total, 2) if total else None
    return lufs, speech


def main():
    if len(sys.argv) != 5:
        print(json.dumps({"error": "kullanım: style_analyze.py ffmpeg ffprobe video klasör"}))
        return 2
    ffmpeg, ffprobe, video, work = sys.argv[1:5]
    warnings = []
    info = probe(ffprobe, video)
    if info["duration"] <= 0:
        raise RuntimeError("süre okunamadı")

    caps = ffmpeg_caps(ffmpeg)
    stage("cuts")
    frames = motion_frames(ffmpeg, video, info["duration"], work)
    cuts = measure_cuts(ffmpeg, video, info["duration"], caps, frames)
    motion_value, motion_level = measure_motion(frames)
    frames = None
    if motion_level is None:
        warnings.append("Hareket düzeyi ölçülemedi.")

    stage("colors")
    color_frames = extract_frames(ffmpeg, video, info["duration"], COLOR_FRAMES, 160, work, "c")
    if len(color_frames) < 4:
        raise RuntimeError("yeterli örnek kare alınamadı")
    palette, brightness, saturation, texture = measure_colors_texture(color_frames)
    for p in color_frames:
        os.remove(p)
    native = extract_frames(ffmpeg, video, info["duration"], 3, "'min(1280,iw)'", work, "n")
    texture.update(measure_fine_texture(native) if native else {"grain": 0.0, "pixel_or_halftone": False, "scanlines": False})
    for p in native:
        os.remove(p)
    texture = {k: texture[k] for k in ("grain", "vignette", "pixel_or_halftone", "scanlines")}

    lufs, speech = (None, None)
    if info["has_audio"]:
        lufs, speech = measure_audio(ffmpeg, video, work, caps)
        if lufs is None:
            warnings.append("Ses ölçülemedi (ses akışı sessiz ya da okunamadı).")
    else:
        warnings.append("Videoda ses yok; ses alanları boş bırakıldı.")

    # Görsel model için 8 kare tek bir 4x2 kontakt baskıda birleştirilir (bazı modeller tek görsel kabul eder)
    vision = extract_frames(ffmpeg, video, info["duration"], VISION_FRAMES, 384, work, "v")
    sheet = None
    if vision:
        ims = [Image.open(p).convert("RGB") for p in vision]
        cw = 320
        ch = max(1, round(cw * ims[0].height / ims[0].width))
        cols, rows = 4, math.ceil(len(ims) / 4)
        board = Image.new("RGB", (cols * cw, rows * ch), (0, 0, 0))
        for i, im in enumerate(ims):
            board.paste(im.resize((cw, ch)), ((i % cols) * cw, (i // cols) * ch))
        sheet = os.path.join(work, "sheet.jpg")
        board.save(sheet, quality=80)
        for im, p in zip(ims, vision):
            im.close()
            os.remove(p)

    print(json.dumps({
        "duration": round(info["duration"], 2),
        "has_audio": info["has_audio"],
        "metrics": {
            "avg_shot_seconds": cuts["avg_shot_seconds"],
            "cuts_per_minute": cuts["cuts_per_minute"],
            "brightness": brightness,
            "saturation": saturation,
            "motion_level": motion_level,
            "motion_value": motion_value,
            "loudness_lufs": lufs,
            "speech_ratio": speech,
        },
        "palette": palette,
        "texture": texture,
        "vision_frames": len(vision),
        "vision_sheet": os.path.basename(sheet) if sheet else None,
        "method": {"cuts": cuts["method"], "loudness": "ffmpeg ebur128" if caps["ebur128"] else "BS.1770 (Python)"},
        "warnings": warnings,
    }))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:  # sunucu bunu "Ayrıntı" alanında gösterir
        print(json.dumps({"error": str(e)[:500]}))
        sys.exit(1)
