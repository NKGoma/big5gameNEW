"""Renders the radio and jukebox songs to apps/taxi/public/audio (first shift PRD 4.2).

    python3 scripts/music/render.py [name ...]

Needs fluidsynth, the MuseScore_General soundfont, ffmpeg and pico2wave (Debian packages). Everything
passes one mastering chain: light compression, then loudness normalized to -16 LUFS. The measured
loudness and length of every file go to apps/taxi/data/audio.json, which the tests check.
"""
import json
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import songs

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "apps/taxi/public/audio"
REPORT = ROOT / "apps/taxi/data/audio.json"
FONT = "/usr/share/sounds/sf3/MuseScore_General.sf3"
LUFS = -16
MUSIC = "highpass=f=32,acompressor=threshold=-20dB:ratio=2.2:attack=18:release=180:makeup=2"
SPEECH = "highpass=f=120,lowpass=f=7000,acompressor=threshold=-22dB:ratio=3:attack=8:release=120:makeup=2"


def run(*cmd):
    return subprocess.run([str(c) for c in cmd], check=True, capture_output=True, text=True)


def loudness(path, chain="anull"):
    norm = f"{chain},loudnorm=I={LUFS}:TP=-1.5:LRA=11:print_format=json"
    err = run("ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", norm, "-f", "null", "-").stderr
    return json.loads(re.findall(r"\{[^{}]+\}", err)[-1])


def master(wav, name, chain):
    probe = float(run("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav).stdout)
    chain += f",afade=t=out:st={max(0, probe - 1.4):.2f}:d=1.4"
    m = loudness(wav, chain)
    gain = LUFS - float(m["input_i"])
    out = OUT / f"{name}.mp3"
    # one plain gain keeps the music's own dynamics; the limiter only catches stray peaks
    run("ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", wav, "-af", f"{chain},volume={gain:.2f}dB,alimiter=limit=0.84:level=0",
        "-ar", "44100", "-ac", "2", "-c:a", "libmp3lame", "-b:a", "96k", "-map_metadata", "-1", out)
    seconds = float(run("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out).stdout)
    return name, {"seconds": round(seconds, 1), "lufs": round(float(loudness(out)["input_i"]), 1)}


def song(fn):
    with tempfile.TemporaryDirectory() as d:
        mid, wav = Path(d) / "a.mid", Path(d) / "a.wav"
        s = fn()
        mid.write_bytes(s.midi())
        run("fluidsynth", "-ni", "-q", "-g", "0.45", "-r", "44100", "-o", "synth.polyphony=512", "-F", wav, FONT, mid)
        cut = Path(d) / "b.wav"
        run("ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-t", f"{s.seconds() + 0.6:.2f}", cut)
        return master(cut, fn.__name__, MUSIC)


def talk(name, text):
    with tempfile.TemporaryDirectory() as d:
        wav = Path(d) / "a.wav"
        run("pico2wave", "-l", "en-GB", "-w", wav, text)
        return master(wav, name, SPEECH)


def main():
    wanted = set(sys.argv[1:])
    OUT.mkdir(parents=True, exist_ok=True)
    report = json.loads(REPORT.read_text())["files"] if REPORT.exists() else {}
    segments = json.loads((Path(__file__).parent / "talk.json").read_text())["segments"]
    with ThreadPoolExecutor(4) as pool:
        jobs = [pool.submit(song, f) for f in songs.SONGS if not wanted or f.__name__ in wanted]
        jobs += [pool.submit(talk, n, t) for n, t in segments.items() if not wanted or n in wanted]
        for j in jobs:
            name, info = j.result()
            report[name] = info
            print(name, info)
    note = "Written by scripts/music/render.py: length and integrated loudness (LUFS) of every audio file."
    REPORT.write_text(json.dumps({"note": note, "files": dict(sorted(report.items()))}, indent=2) + "\n")
    radio = ROOT / "apps/taxi/data/radio.json"
    data = json.loads(radio.read_text())
    for st in data["stations"]:
        for t in st["tracks"]:
            t["seconds"] = report[t["id"]]["seconds"]
    radio.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
