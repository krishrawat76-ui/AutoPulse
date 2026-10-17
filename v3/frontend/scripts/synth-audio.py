"""Synthesize the launch intro's engine sounds (TorqueTwin v4, spec 02 §6). Written for this project, so CC0.

    python3 scripts/synth-audio.py [out_dir]        (default: public/audio; needs numpy and ffmpeg with libmp3lame)

starter.mp3  0.9 s: the starter motor cranks a four-cylinder (compression chugs at ~6.7 Hz under a gear whine),
             then it catches: a few uneven firings that rise to a fast idle.
idle.mp3     4.05 s, a seamless loop: a four-cylinder petrol idling at 800 rpm. 27 whole engine cycles
             (720 degrees, 4 firings, 0.15 s each), and every noise is generated circularly, so the end
             meets the start. The page loops it with loopStart/loopEnd (sound.js) to skip the MP3 padding.
Both are loudness-normalised to -16 LUFS (ffmpeg loudnorm, two passes, linear) and peak-limited to -1.5 dBTP.
"""
import json
import os
import subprocess
import sys
import tempfile
import wave

import numpy as np

FS = 44100
rng = np.random.default_rng(20261017)            # fixed seed: the same files every time


def band_noise(n, lo, hi, circular=True):
    """White noise band-limited to lo..hi Hz in the frequency domain (circular: it loops without a seam)."""
    spec = np.fft.rfft(rng.standard_normal(n))
    f = np.fft.rfftfreq(n, 1 / FS)
    spec[(f < lo) | (f > hi)] = 0
    x = np.fft.irfft(spec, n)
    return x / (np.abs(x).max() + 1e-12)


def firing_train(n, times, f0=72.0, decay=38.0, jitter=0.12):
    """A damped low thump at every firing time (seconds), plus a short noisy crack; wraps around the end."""
    out = np.zeros(n)
    k = int(0.12 * FS)
    t = np.arange(k) / FS
    for i, t0 in enumerate(times):
        a = 1 + jitter * rng.standard_normal()
        thump = np.sin(2 * np.pi * f0 * (1 + 0.04 * rng.standard_normal()) * t) * np.exp(-decay * t)
        crack = band_noise(k, 600, 3500, circular=False) * np.exp(-140 * t) * 0.35
        s = int(t0 * FS)
        idx = (s + np.arange(k)) % n                  # wrap: the loop's last firing rings into its start
        out[idx] += a * (thump + crack)
    return out


def idle(rpm=800, cycles=27):
    """A seamless idle loop: `cycles` engine cycles of 720 degrees, firing at every 180 degrees."""
    cyc = 120.0 / rpm                                 # one 720-degree cycle, s
    n = int(round(cycles * cyc * FS))
    t = np.arange(n) / FS
    fire = 2 * rpm / 60                               # firings per second (four cylinders, four-stroke)
    times = [k / fire for k in range(int(round(cycles * 4)))]
    x = firing_train(n, times) * 0.9
    # the firing order makes harmonics of the firing rate, and a little of half-order (a not-quite-even engine)
    for h, a in ((1, 0.55), (2, 0.28), (3, 0.14), (4, 0.08), (0.5, 0.07)):
        x += a * np.sin(2 * np.pi * fire * h * t + rng.uniform(0, 2 * np.pi))
    mech = band_noise(n, 1800, 6000) * (0.6 + 0.4 * np.sin(2 * np.pi * fire * t) ** 2) * 0.06   # valvetrain hiss
    intake = band_noise(n, 120, 700) * 0.10
    return x + mech + intake


def starter(dur=0.9):
    n = int(dur * FS)
    t = np.arange(n) / FS
    catch = 0.55                                       # s: the first firing
    crank = t < catch + 0.08
    # starter motor: a gear whine with its own harmonics, wavering with the compression load
    comp = 2 * 200 / 60                               # 200 rpm cranking: two compressions per revolution
    load = 0.55 + 0.45 * np.sin(2 * np.pi * comp * t) ** 2
    whine = sum(a * np.sin(2 * np.pi * f * t * (1 - 0.06 * load)) for f, a in ((1350, 0.30), (2700, 0.12), (4050, 0.05)))
    chug = band_noise(n, 40, 260, circular=False) * load * 0.9
    motor = (whine * load + chug) * np.where(crank, 1, np.exp(-(t - catch - 0.08) * 30)) * np.clip(t / 0.03, 0, 1)
    # it catches: uneven firings that speed up from 300 to ~1300 rpm and settle
    times, tt, rpm = [], catch, 300.0
    while tt < dur:
        times.append(tt)
        rpm = min(1300.0, rpm * 1.55)
        tt += 30.0 / rpm * (1 + 0.15 * rng.standard_normal())
    fires = firing_train(n, times, f0=78, decay=30, jitter=0.25) * 1.1
    run = sum(a * np.sin(2 * np.pi * 43 * h * np.clip(t - catch, 0, None)) for h, a in ((1, 0.30), (2, 0.15))) * (t > catch) \
        * np.clip((t - catch) / 0.15, 0, 1)
    return motor + fires + run


def write_wav(path, x):
    x = x / (np.abs(x).max() + 1e-12) * 0.8
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(FS)
        w.writeframes((x * 32767).astype("<i2").tobytes())


def loudnorm_mp3(wav, mp3):
    """Two-pass linear loudnorm to -16 LUFS / -1.5 dBTP, then 160 kbit/s mono MP3."""
    first = subprocess.run(["ffmpeg", "-hide_banner", "-i", wav, "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json",
                            "-f", "null", "-"], capture_output=True, text=True, check=True).stderr
    m = json.loads(first[first.rindex("{"):first.rindex("}") + 1])
    af = (f"loudnorm=I=-16:TP=-1.5:LRA=11:linear=true:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
          f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}")
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", wav, "-af", af, "-ar", str(FS),
                    "-ac", "1", "-codec:a", "libmp3lame", "-b:a", "160k", mp3], check=True)


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "public", "audio")
    os.makedirs(out, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for name, x in (("starter", starter()), ("idle", idle())):
            wav = os.path.join(tmp, f"{name}.wav")
            write_wav(wav, x)
            loudnorm_mp3(wav, os.path.join(out, f"{name}.mp3"))
            print(f"{name}.mp3  {len(x) / FS:.3f} s  {os.path.getsize(os.path.join(out, f'{name}.mp3')) / 1e3:.0f} kB")


if __name__ == "__main__":
    main()
