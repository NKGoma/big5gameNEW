"""A small arranger for the taxi's radio and jukebox (first shift PRD 4.2).

Every song goes through this one engine, one soundfont, one reverb and one mastering chain, so the
stations match in production quality and loudness. Standard library only; deterministic (seeded).
Notes are written in C major / A minor and transposed by `key` semitones.
"""
import random
import re
import struct

PC = {"c": 0, "d": 2, "e": 4, "f": 5, "g": 7, "a": 9, "b": 11}
QUALITY = {
    "": (0, 4, 7), "m": (0, 3, 7), "7": (0, 4, 7, 10), "maj7": (0, 4, 7, 11), "m7": (0, 3, 7, 10),
    "m7b5": (0, 3, 6, 10), "dim": (0, 3, 6, 9), "sus4": (0, 5, 7), "sus2": (0, 2, 7), "6": (0, 4, 7, 9),
    "m6": (0, 3, 7, 9), "9": (0, 4, 10, 14), "m9": (0, 3, 10, 14), "maj9": (0, 4, 11, 14),
    "13": (0, 4, 10, 21), "7b9": (0, 4, 10, 13), "5": (0, 7), "add9": (0, 4, 7, 14),
}


def note(name):
    m = re.fullmatch(r"([a-g])([#b]?)(\d)", name)
    return PC[m[1]] + {"": 0, "#": 1, "b": -1}[m[2]] + 12 * (int(m[3]) + 1)


class Chord:
    def __init__(self, text):
        self.text = text
        body, _, bass = text.partition("|")
        m = re.fullmatch(r"([A-G])([#b]?)(.*)", body)
        self.root = (PC[m[1].lower()] + {"": 0, "#": 1, "b": -1}[m[2]]) % 12
        self.kind = QUALITY[m[3]]
        self.minor = 3 in self.kind
        self.bass = note(bass + "4") % 12 if bass else self.root

    def voicing(self, low, count=4):
        """Chord tones from `low` upwards, close together."""
        pcs = sorted({(self.root + k) % 12 for k in self.kind})
        out, p = [], low
        while len(out) < count:
            if p % 12 in pcs:
                out.append(p)
            p += 1
        return out

    def near(self, pc, around):
        p = around - ((around - pc) % 12)
        return p if around - p <= 6 else p + 12

    def scale(self):
        """A scale to improvise over the chord with."""
        r = self.root
        if self.kind in (QUALITY["m7b5"], QUALITY["dim"]):
            steps = (0, 1, 3, 5, 6, 8, 10)
        elif self.minor:
            steps = (0, 2, 3, 5, 7, 9, 10)
        elif 10 in self.kind:
            steps = (0, 2, 4, 5, 7, 9, 10)
        else:
            steps = (0, 2, 4, 6, 7, 9, 11)
        return {(r + s) % 12 for s in steps}


def bars(text):
    """"C Am F/G" -> per bar a list of chords (F/G: half a bar each; a bass note: C|e)."""
    return [[Chord(c) for c in bar.split("/")] for bar in text.split()]


class Song:
    def __init__(self, title, bpm, key=0, beats=4, seed=1, swing=0.0, loose=0.006):
        self.title, self.bpm, self.key, self.beats = title, bpm, key, beats
        self.swing, self.loose = swing, loose
        self.rnd = random.Random(seed)
        self.tracks = {}
        self.events = []
        self.pos = 0.0  # in beats
        self.tempo = [(0.0, bpm)]

    def track(self, name, program, pan=64, volume=96, reverb=40, chorus=0, drums=False):
        used = {t["channel"] for t in self.tracks.values()}
        channel = 9 if drums else next(c for c in range(16) if c != 9 and c not in used)
        self.tracks[name] = dict(channel=channel, program=program, pan=pan, volume=volume, reverb=reverb, chorus=chorus)
        return name

    def play(self, track, beat, dur, pitch, vel, tight=False):
        """One note; off-beat eighths swing, and nobody plays like a machine."""
        t = beat
        if self.swing:
            frac = t % 1
            if 0.4 < frac < 0.6:
                t = t - frac + 0.5 + self.swing * (1 / 6)
        jitter = 0 if tight else self.rnd.gauss(0, self.loose) * self.bpm / 60
        vel = int(max(8, min(125, vel + self.rnd.gauss(0, 4))))
        pitch = pitch if self.tracks[track]["channel"] == 9 else pitch + self.key
        self.events.append((max(0, t + jitter), dur, self.tracks[track]["channel"], pitch, vel))

    def strum(self, track, beat, dur, pitches, vel, spread=0.02):
        for i, p in enumerate(pitches):
            self.play(track, beat + i * spread, dur - i * spread, p, vel - i * 2)

    def melody(self, track, text, start=None, vel=92, octave=0, legato=0.95):
        """"e5:1 g5:.5 r:1": notes with their length in beats; ">" before a note leans on it."""
        t = self.pos if start is None else start
        for tok in text.replace("|", " | ").split():
            if tok == "|":
                off = (t - (self.pos if start is None else start)) % self.beats
                if 0.01 < off < self.beats - 0.01:
                    raise ValueError(f"{self.title}: a bar of {track} ends at {off} of {self.beats} beats: {text[:60]}")
                continue
            name, _, d = tok.partition(":")
            d = float(d or 1)
            accent = name.startswith(">")
            name = name.lstrip(">")
            if name != "r":
                on = t % self.beats
                v = vel + (6 if on < 0.01 else 0) + (10 if accent else 0) - (4 if on % 1 else 0)
                for p in name.split("+"):
                    self.play(track, t, d * legato, note(p) + 12 * octave, v)
            t += d
        return t

    def each(self, chords):
        """(beat, chord, length) for every chord of these bars, from the current position."""
        t = self.pos
        for bar in chords:
            d = self.beats / len(bar)
            for c in bar:
                yield t, c, d
                t += d

    def advance(self, chords):
        self.pos += len(chords) * self.beats

    def seconds(self):
        return self.pos * 60 / self.bpm

    def midi(self):
        tpq = 480
        ev = []
        for beat, bpm in self.tempo:
            ev.append((int(beat * tpq), 0, b"\xff\x51\x03" + struct.pack(">I", int(60e6 / bpm))[1:]))
        for t in self.tracks.values():
            c = t["channel"]
            ev.append((0, 1, bytes([0xC0 | c, t["program"]])))
            for cc, v in ((7, t["volume"]), (10, t["pan"]), (91, t["reverb"]), (93, t["chorus"])):
                ev.append((0, 1, bytes([0xB0 | c, cc, v])))
        for beat, dur, c, p, v in self.events:
            a = int(beat * tpq)
            ev.append((a, 3, bytes([0x90 | c, p, v])))
            ev.append((max(a + 20, int((beat + dur) * tpq)), 2, bytes([0x80 | c, p, 0])))
        ev.sort(key=lambda e: (e[0], e[1]))
        out, last = bytearray(), 0
        for t, _, data in ev:
            d, last = t - last, t
            var = [d & 0x7F]
            while d := d >> 7:
                var.append(0x80 | (d & 0x7F))
            out += bytes(reversed(var)) + data
        out += b"\x00\xff\x2f\x00"
        return b"MThd" + struct.pack(">IHHH", 6, 0, 1, tpq) + b"MTrk" + struct.pack(">I", len(out)) + bytes(out)


KICK, SNARE, CLAP, HAT, OPEN, RIDE, CRASH, STICK = 36, 38, 39, 42, 46, 51, 49, 37


def drum(s, grid, bars_n, fill=False, vel=1.0):
    """`grid`: {drum: "x..o"} sixteen steps to a bar (x loud, o soft); a small fill in the last bar."""
    for b in range(bars_n):
        t0 = s.pos + b * s.beats
        last = fill and b == bars_n - 1
        for d, pattern in grid.items():
            steps = pattern.replace(" ", "")
            for i, ch in enumerate(steps):
                at = i * s.beats / len(steps)
                if ch == "." or (last and at >= s.beats - 1 and d in (SNARE, HAT, CLAP)):
                    continue
                base = {"x": 104, "o": 70, "-": 48}[ch]
                s.play("drums", t0 + at, 0.2, d, base * vel, tight=d == KICK)
        if last:
            for i, d in enumerate((SNARE, SNARE, 47, 43)):
                s.play("drums", t0 + s.beats - 1 + i / 4, 0.2, d, (78 + i * 8) * vel)


def improvise(s, track, chords, low, high, vel=88, density=0.8, unit=0.5):
    """A line of eighths over the changes: scale steps and small leaps, chord tones on the beat, with breaths."""
    low, high = note(low), note(high)
    p = (low + high) // 2
    direction = 1
    t = s.pos
    end = s.pos + len(chords) * s.beats
    changes = [(a, c) for a, c, _ in s.each(chords)]
    rest = 0
    while t < end - 1e-6:
        chord = [c for a, c in changes if a <= t + 1e-6][-1]
        on_beat = abs(t - round(t)) < 0.01
        phrase = (t - s.pos) % (s.beats * 4)
        if rest > 0 or phrase >= s.beats * 4 - 1.5 or s.rnd.random() > density + (0.15 if on_beat else 0):
            rest = max(0, rest - 1)
            t += unit
            continue
        pcs = {(chord.root + k) % 12 for k in chord.kind} if on_beat else chord.scale()
        if p > high - 3:
            direction = -1
        elif p < low + 3:
            direction = 1
        elif s.rnd.random() < 0.22:
            direction = -direction
        q = p + direction * (1 if s.rnd.random() < 0.75 else 4)
        while q % 12 not in pcs:
            q += direction
        p = q
        long = on_beat and s.rnd.random() < 0.16
        d = unit * (3 if long else 1)
        s.play(track, t, d * 0.92, p, vel + (6 if on_beat else 0))
        t += d
