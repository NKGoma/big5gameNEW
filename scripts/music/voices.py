"""Renders the spoken lines of First Shift to apps/taxi/public/audio/voice (v2 PRD 8, 9).

    python3 scripts/music/voices.py [id ...]     # only these lines; no id: all of them

Reads apps/taxi/data/messages.json, channel.json and robin.json; needs pico2wave and ffmpeg (Debian packages).
Dispatch and the four drivers each have their own voice, all through the same small radio speaker and
at the same loudness. Robin is a clean, higher voice from the phone, not the radio. crowd.mp3 is a murmur of many voices for the diner's counter and shared rides.
The length of every file goes to apps/taxi/data/voices.json.
"""
import json
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from render import ROOT, loudness, run

DATA = ROOT / "apps/taxi/data"
OUT = ROOT / "apps/taxi/public/audio/voice"
#          language, pitch
VOICES = {
    "dispatch": ("en-GB", 1.0),
    "Marge": ("en-US", 0.94),
    "Teo": ("en-GB", 0.76),
    "Bibi": ("en-US", 1.14),
    "Olu": ("en-GB", 0.84),
    "Robin": ("en-US", 1.24),
}
RADIO = "highpass=f=320,lowpass=f=3400,acompressor=threshold=-24dB:ratio=4:attack=5:release=90:makeup=3"


PHONE = "highpass=f=180,lowpass=f=7200,acompressor=threshold=-22dB:ratio=3:attack=5:release=90:makeup=2"


def spoken(path, who, text):
    lang, pitch = VOICES[who]
    raw = Path(str(path) + ".raw.wav")
    run("pico2wave", "-l", lang, "-w", raw, text)
    # a deeper or higher voice at the same pace
    run("ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-af", f"asetrate=16000*{pitch},aresample=44100,atempo={1 / pitch:.4f}", path)


def finish(wav, name, chain, rate="48k"):
    gain = -18 - float(loudness(wav, chain)["input_i"])
    out = OUT / f"{name}.mp3"
    run("ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-af", f"{chain},volume={gain:.2f}dB,alimiter=limit=0.8:level=0",
        "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-b:a", rate, "-map_metadata", "-1", out)
    s = run("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out).stdout
    return name, round(float(s), 1)


def line(name, who, text):
    with tempfile.TemporaryDirectory() as d:
        wav = Path(d) / "a.wav"
        spoken(wav, who, text)
        return finish(wav, name, PHONE if who == "Robin" else RADIO)


def crowd(texts):
    """Every driver tells everything at once, each from another place, twenty-four seconds long; the end runs into the start."""
    with tempfile.TemporaryDirectory() as d:
        inputs, graph = [], []
        who = [w for w in VOICES if w not in ("dispatch", "Robin")]
        for i in range(10):
            wav = Path(d) / f"{i}.wav"
            k = (i * 7) % len(texts)
            spoken(wav, who[i % 4], " ".join(texts[k:] + texts[:k]))
            inputs += ["-ss", str(2 + 3 * i), "-t", "26", "-i", wav]
            graph.append(f"[{i}:a]volume={0.5 + 0.1 * (i % 5)},aecho=0.7:0.6:{40 + 9 * i}:0.35[v{i}]")
        mix = Path(d) / "mix.wav"
        graph.append("".join(f"[v{i}]" for i in range(10)) + "amix=inputs=10:normalize=0,volume=0.3,asplit[a][b]")
        graph.append("[a]atrim=0:2,asetpts=PTS-STARTPTS,afade=t=in:d=2[head]")
        graph.append("[b]atrim=2:26,asetpts=PTS-STARTPTS[body];[body]asplit[c][e]")
        graph.append("[c]atrim=0:22,asetpts=PTS-STARTPTS[main];[e]atrim=22:24,asetpts=PTS-STARTPTS,afade=t=out:d=2[tail]")
        graph.append("[tail][head]amix=inputs=2:normalize=0[join];[main][join]concat=n=2:v=0:a=1[out]")
        run("ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", ";".join(graph), "-map", "[out]", mix)
        return finish(mix, "crowd", "lowpass=f=1500,highpass=f=140", "64k")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    m = json.loads((DATA / "messages.json").read_text())
    c = json.loads((DATA / "channel.json").read_text())
    r = json.loads((DATA / "robin.json").read_text())
    jobs = [("robin_install", "dispatch", r["install"])]
    for t in r["events"] + r["lastFare"]:
        jobs += [(f"robin_{t['id']}_ask", "Robin", t["ask"]), (f"robin_{t['id']}_done", "Robin", t["done"])]
    for x in m["messages"]:
        jobs += [(x["id"], "dispatch", x["text"]), (x["id"] + "_resolved", "dispatch", x["resolved"])]
    jobs += [(x["id"], "dispatch", x["text"]) for x in m["calls"]]
    jobs += [(x["id"], "dispatch", x.get("spoken", x["text"])) for x in [*m["stranded"].values(), m["back"]]]
    jobs += [(x["id"], x["who"], x["text"]) for x in c["chatter"]]
    for q in c["questions"]:
        jobs += [(q["id"], q["who"], q["text"]), (q["id"] + "_answer", q["who"], q["answer"])]
    only = set(sys.argv[1:])
    if unknown := only - {j[0] for j in jobs}:
        sys.exit(f"no such line: {', '.join(sorted(unknown))}")
    done = json.loads((DATA / "voices.json").read_text())["files"] if only else {}
    with ThreadPoolExecutor(4) as pool:
        done.update(pool.map(lambda j: line(*j), [j for j in jobs if not only or j[0] in only]))
    if not only:
        done.update([crowd([x["text"] for x in c["chatter"]])])
    note = "Written by scripts/music/voices.py: seconds of every spoken line. The voices are synthesized; keep them or record people: TO VERIFY."
    (DATA / "voices.json").write_text(json.dumps({"note": note, "files": dict(sorted(done.items()))}, indent=2) + "\n")
    print(len(done), "files,", sum(f.stat().st_size for f in OUT.iterdir()) // 1024, "KB")


if __name__ == "__main__":
    main()
