"""The songs of the radio and the jukebox: original music, written for the game (no vocals on any station)."""
from engine import CLAP, CRASH, HAT, KICK, OPEN, RIDE, SNARE, STICK, Song, bars, drum, improvise

# ---- pop -------------------------------------------------------------------------------------------


def pop(title, bpm, key, verse, chorus, tune_a, tune_b, lead=80, comp="guitar", beat="four", seed=1, intro=4):
    s = Song(title, bpm, key, seed=seed)
    s.track("drums", 0, volume=100, reverb=18, drums=True)
    s.track("bass", 38 if beat == "four" else 33, volume=100, reverb=6)
    s.track("pad", 89, pan=50, volume=62, reverb=60)
    s.track("comp", {"guitar": 27, "piano": 0, "pluck": 45, "epiano": 4}[comp], pan=84, volume=80, reverb=30)
    s.track("lead", lead, volume=88, reverb=45, chorus=20)
    s.track("sparkle", 11, pan=36, volume=60, reverb=60)
    grids = {
        "four": {KICK: "x...x...x...x...", CLAP: "....x.......x...", HAT: "..x...x...x...x."},
        "back": {KICK: "x.....x.x.......", SNARE: "....x.......x...", HAT: "x.o.x.o.x.o.x.o."},
        "half": {KICK: "x.........x.....", SNARE: "........x.......", HAT: "x.o.x.o.x.o.x.oo"},
        "bounce": {KICK: "x..x..x.x..x....", CLAP: "....x.......x...", HAT: "x.x.x.x.x.x.x.x."},
    }
    grid = grids[beat]

    def back(ch, level, drums=True):
        full = level >= 2
        if drums:
            drum(s, grid if full else {k: v for k, v in grid.items() if k != KICK or level}, len(ch), fill=True, vel=0.95 if full else 0.8)
        for t, c, d in s.each(ch):
            root = c.near(c.bass, 38)
            if level:
                steps = [0, 0.75, 1.5, 2.5, 3] if beat == "bounce" else [k * 0.5 for k in range(8)] if full else [0, 1.5, 2, 3.5]
                for k in steps:
                    if k < d:
                        s.play("bass", t + k, 0.42, root + (12 if beat == "four" and k % 1 else 0), 94)
            s.strum("pad", t, d, c.voicing(55, 4), 62 if full else 50, 0)
            v = c.voicing(60, 3)
            if comp == "piano":
                for k in range(int(d)):
                    s.strum("comp", t + k, 0.9, v, 76 if full else 62, 0.005)
            elif comp == "epiano":
                for k in (0, 1.5, 3):
                    if k < d:
                        s.strum("comp", t + k, 1.2, v, 76, 0.01)
            else:
                order = (0, 1, 2, 1, 0, 2, 1, 2)
                for k in range(int(d * 2)):
                    s.play("comp", t + k * 0.5, 0.4, v[order[k % 8]] + (12 if k % 4 == 3 else 0), 78 if full else 66)
        if full:
            for t, c, d in s.each(ch):
                for k in range(int(d)):
                    s.play("sparkle", t + k + 0.5, 0.4, c.voicing(79, 3)[k % 3], 62)
            s.play("drums", s.pos, 1.5, CRASH, 88)

    v, c = bars(verse), bars(chorus)
    head = v[:intro]
    back(head, 0, drums=False)
    s.advance(head)
    plan = [("a", v, 1), ("b", c, 2), ("a", v, 1), ("b", c, 2)]
    for i, (which, ch, level) in enumerate(plan):
        back(ch, level)
        s.melody("lead", tune_a if which == "a" else tune_b, vel=88 if level == 1 else 98)
        if which == "b" and i > 1:
            s.melody("sparkle", tune_b, vel=60, octave=1)
        s.advance(ch)
    last = c[-1][-1]
    end = bars("C")[0][0] if "Am" not in verse.split()[0] else last
    s.strum("pad", s.pos, 4, end.voicing(55, 4), 66, 0)
    s.strum("comp", s.pos, 4, end.voicing(60, 4), 80)
    s.play("bass", s.pos, 3.5, end.near(end.root, 38), 92)
    s.play("drums", s.pos, 2, CRASH, 88)
    s.pos += 4
    return s


def pop_1():
    return pop(
        "Paper Boats", 116, 2, "C G Am F C G F F", "F G Am C F G C C",
        "e5:.5 g5:.5 g5:1 e5:.5 d5:.5 c5:1 | d5:.5 e5:.5 d5:1 b4:2 | c5:.5 e5:.5 e5:1 d5:.5 c5:.5 a4:1 | c5:3 r:1 |"
        "e5:.5 g5:.5 g5:1 a5:.5 g5:.5 e5:1 | d5:.5 e5:.5 d5:1 g5:2 | a5:1 g5:.5 e5:.5 d5:1 c5:1 | c5:2 r:2",
        ">a5:1 a5:.5 g5:.5 a5:1 c6:1 | >b5:1 b5:.5 a5:.5 g5:2 | >e5:.5 g5:.5 c6:1 b5:1 a5:1 | g5:3 r:1 |"
        ">a5:1 a5:.5 g5:.5 a5:1 c6:1 | >d6:1 c6:.5 b5:.5 g5:1 b5:1 | c6:3 r:1 | r:4", seed=11)


def pop_2():
    return pop(
        "Summer on Repeat", 122, -3, "Am F C G Am F C G", "F G Am C F G C G",
        "a4:.5 c5:.5 e5:.5 e5:1 d5:.5 c5:1 | a4:.5 c5:.5 f5:.5 e5:1 d5:.5 c5:1 | g4:.5 c5:.5 e5:.5 e5:1 d5:.5 e5:1 | d5:2 b4:1 g4:1 |"
        "a4:.5 c5:.5 e5:.5 e5:1 d5:.5 c5:1 | a4:.5 c5:.5 f5:.5 e5:1 d5:.5 c5:1 | g5:1 e5:.5 d5:.5 c5:1 e5:1 | d5:3 r:1",
        "c6:.75 c6:.75 a5:.5 c6:1 a5:1 | b5:.75 b5:.75 g5:.5 b5:1 g5:1 | a5:.75 a5:.75 e5:.5 a5:1 b5:1 | c6:1 g5:3 |"
        "c6:.75 c6:.75 a5:.5 c6:1 d6:1 | b5:.75 b5:.75 g5:.5 b5:1 d6:1 | e6:1 d6:.5 c6:.5 g5:2 | r:1 g5:1 a5:1 b5:1",
        lead=81, comp="pluck", beat="four", seed=12)


def pop_3():
    return pop(
        "Hold the Door", 98, 5, "C C|e F G Am G|b F G", "C G Am F C G F C",
        "g4:1 c5:1 c5:.5 d5:.5 e5:1 | e5:1.5 d5:.5 c5:2 | a4:1 c5:1 c5:.5 d5:.5 f5:1 | e5:1.5 d5:.5 d5:2 |"
        "c5:1 e5:1 e5:.5 d5:.5 c5:1 | d5:1.5 b4:.5 g4:2 | a4:.5 c5:.5 f5:1 e5:1 c5:1 | d5:3 r:1",
        ">g5:1.5 e5:.5 g5:1 c6:1 | b5:1.5 a5:.5 g5:2 | >e5:1.5 c5:.5 e5:1 a5:1 | g5:1 f5:1 f5:2 |"
        ">g5:1.5 e5:.5 g5:1 c6:1 | d6:1.5 c6:.5 b5:2 | a5:1 g5:.5 f5:.5 e5:1 d5:1 | c5:3 r:1",
        lead=80, comp="piano", beat="back", seed=13)


def jb_pop_1():
    return pop(
        "Sunny Side", 124, 0, "C Am F G C Am F G", "F G C Am F G C C",
        "e5:1 e5:.5 d5:.5 e5:1 g5:1 | e5:1 c5:.5 d5:.5 e5:2 | f5:1 f5:.5 e5:.5 d5:1 c5:1 | d5:3 r:1 |"
        "e5:1 e5:.5 d5:.5 e5:1 g5:1 | a5:1 g5:.5 e5:.5 e5:2 | f5:1 f5:.5 e5:.5 d5:1 e5:1 | d5:2 g5:2",
        ">a5:1 c6:1 a5:1 f5:1 | >g5:1 b5:1 g5:1 d5:1 | e5:.5 f5:.5 g5:1 c6:2 | b5:1 a5:1 e5:2 |"
        ">a5:1 c6:1 a5:1 f5:1 | >g5:1 b5:1 d6:1 b5:1 | c6:3 r:1 | r:4", comp="guitar", beat="bounce", seed=21, intro=2)


def jb_pop_2():
    return pop(
        "Call Me Friday", 118, -2, "F G Em Am F G C C", "F G Am G F G C C",
        "c5:.5 c5:.5 a4:.5 c5:1 d5:.5 c5:1 | d5:.5 d5:.5 b4:.5 d5:1 e5:.5 d5:1 | e5:1 g5:1 e5:1 d5:1 | c5:2 a4:2 |"
        "c5:.5 c5:.5 a4:.5 c5:1 d5:.5 c5:1 | d5:.5 d5:.5 b4:.5 d5:1 g5:.5 e5:1 | c5:3 r:1 | r:4",
        "a5:.5 a5:.5 r:.5 a5:.5 c6:1 a5:1 | b5:.5 b5:.5 r:.5 b5:.5 d6:1 b5:1 | c6:1 b5:.5 a5:.5 e5:2 | g5:1 a5:1 b5:2 |"
        "a5:.5 a5:.5 r:.5 a5:.5 c6:1 a5:1 | b5:.5 b5:.5 r:.5 b5:.5 d6:1 b5:1 | c6:3 r:1 | r:4",
        lead=81, comp="epiano", beat="four", seed=22, intro=2)


def jb_pop_3():
    return pop(
        "Two Tickets", 112, 4, "C F Am G C F Am G", "F C G Am F C G C",
        "g4:.5 c5:.5 d5:.5 e5:1.5 c5:1 | f5:1 e5:.5 d5:.5 c5:2 | e5:1 d5:.5 c5:.5 a4:1 c5:1 | b4:2 d5:2 |"
        "g4:.5 c5:.5 d5:.5 e5:1.5 g5:1 | a5:1 g5:.5 f5:.5 e5:2 | c5:1 d5:.5 e5:.5 e5:1 c5:1 | d5:3 r:1",
        ">c6:1 a5:.5 f5:.5 a5:2 | >g5:1 e5:.5 c5:.5 g5:2 | b5:1 a5:.5 g5:.5 d5:1 g5:1 | a5:2 e5:2 |"
        ">c6:1 a5:.5 f5:.5 a5:2 | >g5:1 e5:.5 g5:.5 c6:2 | b5:1 a5:1 g5:1 b5:1 | c6:3 r:1",
        lead=80, comp="piano", beat="back", seed=23, intro=2)


def jb_pop_4():
    return pop(
        "All the Lights", 126, 1, "Am F C G Am F C G", "F C G Am F C G G",
        "e5:.5 e5:.5 e5:.5 d5:.5 e5:1 a5:1 | g5:.5 f5:.5 e5:.5 d5:.5 c5:2 | e5:.5 e5:.5 e5:.5 d5:.5 e5:1 g5:1 | d5:3 r:1 |"
        "e5:.5 e5:.5 e5:.5 d5:.5 e5:1 a5:1 | g5:.5 f5:.5 e5:.5 d5:.5 c5:2 | g5:1 g5:.5 e5:.5 c5:1 e5:1 | d5:2 e5:1 g5:1",
        ">a5:1.5 c6:1.5 a5:1 | >g5:1.5 c6:1.5 e5:1 | >g5:1.5 b5:1.5 d6:1 | c6:1 b5:1 a5:2 |"
        ">a5:1.5 c6:1.5 a5:1 | >g5:1.5 c6:1.5 e6:1 | d6:2 c6:1 b5:1 | b5:3 r:1",
        lead=81, comp="pluck", beat="four", seed=24, intro=2)


# ---- rock ------------------------------------------------------------------------------------------


def rock(title, bpm, key, riff, verse, chorus, tune, seed, shuffle=0.0):
    s = Song(title, bpm, key, seed=seed, swing=shuffle)
    s.track("drums", 0, volume=108, reverb=22, drums=True)
    s.track("bass", 34, volume=100, reverb=6)
    s.track("left", 30, pan=24, volume=72, reverb=24)
    s.track("right", 29, pan=104, volume=74, reverb=24)
    s.track("lead", 29, volume=88, reverb=50, chorus=16)
    s.track("organ", 18, pan=54, volume=52, reverb=40)
    grid = {KICK: "x.....xox.x.....", SNARE: "....x.......x...", HAT: "x.x.x.x.x.x.x.x."}
    big = {KICK: "x.x...x.x.x...x.", SNARE: "....x.......x...", OPEN: "x...x...x...x..."}

    def power(ch, level):
        drum(s, big if level > 1 else grid, len(ch), fill=True)
        for t, c, d in s.each(ch):
            r = c.near(c.root, 40)
            hits = [k * 0.5 for k in range(int(d * 2))]
            for k in hits:
                s.play("bass", t + k, 0.44, r - 12 if r - 12 >= 28 else r, 98)
                mute = level == 1 and k % 2 != 0
                for side in ("left", "right"):
                    for p in (r, r + 7, r + 12):
                        s.play(side, t + k, 0.2 if mute else 0.46, p, 72 if mute else 92)
            if level > 1:
                s.strum("organ", t, d, c.voicing(60, 3), 72, 0)
        if level > 1:
            s.play("drums", s.pos, 2, CRASH, 100)

    def riffs(n, drums=True):
        if drums:
            drum(s, grid, 2 * n, fill=True)
        for i in range(n):
            for side, o in (("left", 0), ("right", 0), ("bass", -12)):
                s.melody(side, riff, start=s.pos + i * 8, vel=96, octave=o // 12, legato=0.85)
        s.pos += 8 * n

    riffs(1, drums=False)
    riffs(2)
    v, c = bars(verse), bars(chorus)
    for turn in range(2):
        power(v, 1)
        s.advance(v)
        power(c, 2)
        s.melody("lead", tune, vel=100)
        s.advance(c)
        riffs(1)
        if turn == 0 and s.seconds() > 62:
            break
    if s.seconds() < 84:
        power(v, 2)
        improvise(s, "lead", v, "a4", "e6", vel=100, density=0.85)
        s.advance(v)
    e = c[-1][-1] if c[-1][-1].minor else c[0][0]
    r = e.near(e.root, 40)
    for side in ("left", "right"):
        for p in (r, r + 7, r + 12):
            s.play(side, s.pos, 4, p, 98)
    s.play("bass", s.pos, 4, r - 12, 100)
    s.play("drums", s.pos, 3, CRASH, 104)
    s.play("drums", s.pos, 1, KICK, 110)
    s.pos += 4.5
    return s


def rock_1():
    return rock(
        "Engine Room", 138, -5,
        "a3:.5 a3:.5 c4:.5 a3:.5 d4:.5 a3:.5 c4:1 | a3:.5 a3:.5 g3:.5 a3:.5 e3:1 g3:1",
        "Am Am G G F F G G", "Am F C G Am F G G",
        "a5:1.5 g5:.5 e5:1 c5:1 | a5:1 g5:.5 f5:.5 f5:2 | e5:1.5 d5:.5 c5:1 e5:1 | d5:4 |"
        "a5:1.5 g5:.5 e5:1 a5:1 | c6:1 b5:.5 a5:.5 a5:2 | b5:1 a5:.5 g5:.5 d5:1 g5:1 | b5:3 r:1", 31)


def rock_2():
    return rock(
        "Loud Weather", 152, 2,
        "d4:.5 d4:.5 r:.5 d4:.5 f4:.5 d4:.5 c4:1 | d4:.5 d4:.5 r:.5 d4:.5 a3:1 c4:1",
        "Dm Dm C C Bb Bb C C", "Bb C Dm Dm Bb C F C",
        "d5:1 f5:.5 g5:.5 a5:2 | g5:1 e5:1 c5:2 | f5:1 e5:.5 d5:.5 a5:2 | a5:1 g5:.5 f5:.5 d5:2 |"
        "d5:1 f5:.5 g5:.5 a5:2 | c6:1 a5:1 g5:2 | a5:1 c6:1 a5:1 f5:1 | g5:3 r:1", 32)


def rock_3():
    return rock(
        "Gravel", 112, -3,
        "a3:.5 c4:.5 d4:.5 d#4:.5 e4:1 d4:.5 c4:.5 | a3:.5 c4:.5 a3:.5 g3:.5 a3:2",
        "A7 A7 D7 D7 A7 A7 E7 D7", "D7 D7 A7 A7 E7 D7 A7 E7",
        "a5:1 c6:.5 a5:.5 g5:1 f#5:1 | a5:.5 g5:.5 f#5:.5 d5:.5 d5:2 | e5:1 g5:.5 e5:.5 d5:.5 c5:.5 a4:1 | c5:.5 a4:.5 a4:3 |"
        "e5:1 g#5:.5 b5:.5 b5:2 | a5:1 f#5:.5 d5:.5 d5:2 | c5:.5 d5:.5 e5:.5 g5:.5 a5:2 | b5:1 g#5:1 e5:2", 33, shuffle=1.0)


# ---- jazz ------------------------------------------------------------------------------------------


def jazz(title, bpm, key, changes, head, lead, seed, brushes=False, solos=1, second=None, intro=4, feel="swing"):
    s = Song(title, bpm, key, seed=seed, swing=1.0 if feel == "swing" else 0.0, loose=0.009)
    s.track("drums", 40 if brushes else 32, volume=78, reverb=36, drums=True)
    s.track("bass", 32, volume=104, reverb=16)
    s.track("piano", 0, pan=78, volume=84, reverb=36)
    s.track("lead", lead, pan=54, volume=96, reverb=52)
    if second is not None:
        s.track("second", second, pan=40, volume=84, reverb=52)
    ch = bars(changes)

    def rhythm(chords, soft=False):
        n = len(chords)
        for b in range(n):
            t = s.pos + b * 4
            if feel == "bossa":
                for k in (0, 1.5, 3, 4.5, 6):
                    if b % 2 == 0:
                        s.play("drums", t + k, 0.2, STICK, 66)
                for k in range(8):
                    s.play("drums", t + k * 0.5, 0.2, HAT, 48 if k % 2 else 60)
                for k in (0, 1.5, 2, 3.5):
                    s.play("drums", t + k, 0.2, KICK, 50)
            else:
                for k in (0, 1, 1.5, 2, 3, 3.5):
                    s.play("drums", t + k, 0.4, SNARE if brushes and k % 1 == 0 else RIDE, (44 if brushes else 62) + (8 if k in (1, 3) else 0))
                for k in (1, 3):
                    s.play("drums", t + k, 0.2, 44, 66)
                if s.rnd.random() < 0.3 and not soft:
                    s.play("drums", t + 3.5, 0.2, SNARE, 46)
        walk = list(s.each(chords))
        p = walk[0][1].near(walk[0][1].root, 36)
        for i, (t, c, d) in enumerate(walk):
            nxt = walk[(i + 1) % len(walk)][1]
            target = nxt.near(nxt.root, min(max(p, 33), 43))
            if feel == "bossa":
                r = c.near(c.root, 36)
                for k, q in ((0, r), (1.5, r + 7), (2, r + 7), (3.5, r)):
                    if k < d:
                        s.play("bass", t + k, 0.45 if k % 1 else 1.3, q, 92)
                continue
            line = [c.near(c.root, p)]
            tones = [(c.root + k) % 12 for k in c.kind]
            for k in range(1, int(d)):
                if k == int(d) - 1:
                    line.append(target + (1 if line[-1] > target else -1))
                else:
                    line.append(c.near(tones[(k + s.rnd.randint(0, 1)) % len(tones)], line[-1] + s.rnd.choice((-3, 3))))
            for k, q in enumerate(line):
                q = q + 12 if q < 28 else q - 12 if q > 50 else q
                s.play("bass", t + k, 0.94, q, 96)
                p = q
        for t, c, d in walk:
            v = c.voicing(54, 4)
            spots = [(0, 1.4), (2.5, 0.4)] if s.rnd.random() < 0.5 else [(1.5, 0.4), (3, 0.9)]
            if feel == "bossa":
                spots = [(0, 1.2), (1.5, 1), (3, 0.8)]
            for k, l in spots:
                if k < d:
                    s.strum("piano", t + k, l, v, 58 if soft else 66, 0.004)

    if intro:
        rhythm(ch[-intro:], soft=True)
        s.pos += intro * 4
    rhythm(ch)
    s.melody("lead", head, vel=92)
    s.advance(ch)
    for i in range(solos):
        rhythm(ch)
        who = "second" if second is not None and i % 2 == 0 else "lead" if i % 2 else "piano" if second is None else "lead"
        improvise(s, who, ch, "c5" if who == "piano" else "g4", "c6" if who != "piano" else "g6", vel=86)
        s.advance(ch)
    if solos and s.seconds() < 70:
        rhythm(ch)
        s.melody("lead", head, vel=94)
        s.advance(ch)
    e = ch[-1][-1] if ch[-1][-1].text.startswith(("C", "A")) else ch[0][0]
    s.strum("piano", s.pos, 4, e.voicing(52, 5), 70, 0.06)
    s.play("bass", s.pos, 4, e.near(e.root, 36), 92)
    s.play("drums", s.pos, 3, RIDE, 60)
    s.play("lead", s.pos, 3.6, e.near((e.root + 7) % 12, 72), 80)
    s.pos += 5
    return s


SWING_A = "Dm7 G7 Cmaj7 A7 Dm7 G7 Em7/A7 Dm7/G7"
HEAD_1 = (
    "r:.5 d5:.5 f5:.5 a5:.5 c6:1 a5:1 | b5:.5 a5:.5 f5:.5 d5:.5 g5:1.5 e5:.5 | e5:3 r:1 | r:.5 g5:.5 e5:.5 c#5:.5 a4:2 |"
    "r:.5 d5:.5 f5:.5 a5:.5 c6:1 a5:1 | b5:.5 g#5:.5 a5:.5 f5:.5 d5:1 b4:1 | g5:1 e5:.5 d5:.5 c#5:1 e5:1 | f5:.5 e5:.5 d5:.5 b4:.5 c5:2")


def jazz_1():
    return jazz("Corner Table", 144, -2, SWING_A + " " + SWING_A, HEAD_1 + " | " + HEAD_1, 66, 41, solos=1)


def jazz_2():
    return jazz(
        "Slow Tram", 74, 3, "Cmaj7 Am7 Dm7 G7 Em7 A7b9 Dm7 G7 Fmaj7 Fm6 Em7 A7 Dm7 G7 C6 C6",
        "r:1 g5:1 e5:1.5 d5:.5 | c5:3 b4:1 | r:1 f5:1 d5:1.5 c5:.5 | b4:4 | r:1 g5:1 b5:1.5 a5:.5 | g5:2 e5:1 c#5:1 | d5:1.5 e5:.5 f5:1 a5:1 | g5:4 |"
        "a5:2 e5:1 c5:1 | g#4:1 c5:1 d5:2 | g5:1.5 f#5:.5 g5:1 b5:1 | a5:2 g5:1 e5:1 | f5:1 e5:.5 d5:.5 a4:1 c5:1 | b4:1.5 d5:.5 a5:1 g5:1 | c5:4 | r:4",
        59, 42, brushes=True, solos=0, intro=4)


def jazz_3():
    return jazz(
        "Brush Work", 132, 5, "Am7 D7 Gmaj7 Cmaj7 F#m7b5 B7b9 Em7 E7b9 Am7 D7 Bm7 Em7 Am7 D7 G6 E7",
        "r:.5 c5:1 e5:.5 g5:1.5 f#5:.5 | e5:1 d5:.5 f#5:2.5 | r:.5 b4:1 d5:.5 f#5:1.5 e5:.5 | d5:1 b4:.5 e5:2.5 |"
        "r:.5 a4:1 c5:.5 e5:1.5 d5:.5 | c5:1 b4:.5 d#5:2.5 | e5:1 f#5:.5 g5:1 b5:1.5 | g#5:2 e5:1 d5:1 |"
        "r:.5 c5:1 e5:.5 g5:1.5 f#5:.5 | a5:1 f#5:.5 d5:2.5 | b5:1.5 a5:.5 f#5:1 d5:1 | g5:1 e5:.5 b4:2.5 |"
        "c5:1 e5:.5 a5:1 g5:.5 e5:1 | f#5:1 d5:.5 a4:.5 c5:2 | b4:4 | r:4",
        11, 43, solos=1, feel="bossa")


def jb_jazz_1():
    return jazz(
        "Blue Kettle", 126, 0, "C7 F7 C7 C7 F7 F7 C7 A7 Dm7 G7 C7/A7 Dm7/G7",
        "r:.5 g4:.5 a#4:.5 c5:.5 d#5:.5 e5:1 c5:.5 | r:.5 a4:.5 c5:.5 d#5:.5 f5:1 d#5:.5 c5:.5 | g4:.5 a#4:.5 c5:1 e5:.5 c5:1.5 | r:4 |"
        "r:.5 a4:.5 c5:.5 d#5:.5 f5:.5 f#5:.5 g5:1 | f5:.5 d#5:.5 c5:.5 a4:.5 c5:2 | g4:.5 a#4:.5 c5:1 g5:.5 e5:1.5 | c#5:1 e5:.5 g5:.5 a5:2 |"
        "f5:.5 a5:.5 c6:.5 a5:.5 f5:1 d5:1 | b4:.5 d5:.5 f5:.5 g#5:.5 g5:1 f5:1 | e5:.5 c5:.5 a#4:.5 g4:.5 c5:2 | r:4",
        56, 44, second=66, solos=1, intro=0)


def jb_jazz_2():
    return jazz(
        "Night Ferry", 104, -4, "Am9 Am9 Dm9 Dm9 Bm7b5 E7b9 Am9 E7b9 Fmaj7 Bm7b5 E7b9 Am9",
        "e5:1.5 b4:.5 c5:1 e5:1 | r:1 g5:1 f#5:.5 e5:.5 b4:1 | f5:1.5 c5:.5 d5:1 e5:1 | a4:3 r:1 |"
        "d5:1 f5:.5 a5:.5 g#5:1 f5:1 | e5:1.5 d5:.5 b4:1 g#4:1 | c5:1 e5:.5 b5:.5 a5:2 | g#5:2 e5:1 d5:1 |"
        "c5:1 e5:1 a5:1 c6:1 | b5:1.5 a5:.5 f5:1 d5:1 | g#4:1 b4:.5 d5:.5 f5:1 e5:1 | a4:4",
        66, 45, brushes=True, solos=1, intro=2)


# ---- classical -------------------------------------------------------------------------------------


def classical_1():
    """A keyboard prelude: one broken-chord figure, let through many harmonies."""
    s = Song("Prelude", 76, 2, seed=51, loose=0.005)
    s.track("piano", 0, volume=110, reverb=56)
    prog = (
        "C Dm7|c G7|b C Am D7|c G|b Cmaj7|b Am7 D7 G Gdim F|a Fm|g# C|g Fmaj7 Dm7 G7 C C7 Fmaj7 F#dim G7 C|g G7sus4 G7 C"
    ).replace("G7sus4", "Gsus4")
    ch = bars(prog)
    for i, (t, c, d) in enumerate(s.each(ch)):
        low = c.near(c.bass, 48 if i < 12 else 45)
        up = [p for p in c.voicing(max(low + 5, 55), 4)]
        swell = 58 + 22 * (1 - abs(i / len(ch) - 0.62) / 0.62)
        for half in (0, 2):
            s.play("piano", t + half, 2, low, swell)
            s.play("piano", t + half + 0.25, 1.75, up[0], swell - 6)
            for k, q in enumerate((1, 2, 3, 1, 2, 3)):
                s.play("piano", t + half + 0.5 + k * 0.25, 0.3, up[q], swell - 4 + (4 if k in (2, 5) else 0))
    s.advance(ch)
    for k, p in enumerate((36, 48, 55, 60, 64, 72)):
        s.play("piano", s.pos + k * 0.12, 5, p, 62)
    s.tempo.append((s.pos - 4, 64))
    s.pos += 6
    return s


def quartet(s):
    s.track("v1", 48, pan=40, volume=96, reverb=52)
    s.track("v2", 48, pan=56, volume=78, reverb=52)
    s.track("va", 48, pan=76, volume=78, reverb=52)
    s.track("vc", 42, pan=92, volume=92, reverb=52)


def classical_2():
    """A minuet for strings and harpsichord: two repeated halves and a trio in the minor."""
    s = Song("Minuet", 118, 7, beats=3, seed=52, loose=0.006)
    quartet(s)
    s.track("cemb", 6, pan=60, volume=66, reverb=40)

    def part(chords, tune, second, vel=88):
        ch = bars(chords)
        s.melody("v1", tune, vel=vel)
        s.melody("v2", second, vel=vel - 14)
        for t, c, d in s.each(ch):
            r = c.near(c.bass, 45)
            s.play("vc", t, 0.95, r, vel - 6)
            v = c.voicing(57, 3)
            for k in (1, 2):
                if k < d:
                    s.play("vc", t + k, 0.7, r + (7 if k == 2 else 12), vel - 20)
                    s.strum("cemb", t + k, 0.6, v, vel - 24, 0.01)
            s.play("va", t, d * 0.95, v[1], vel - 18)
            s.strum("cemb", t, 0.9, [r - 0] + v, vel - 14, 0.015)
        s.advance(ch)

    a = ("C G|b C F C|g G7 C C",
         "g5:1 e5:.5 f5:.5 g5:.5 e5:.5 | d5:1 b4:1 g4:1 | c5:.5 d5:.5 e5:.5 f5:.5 g5:1 | a5:1.5 g5:.5 f5:1 | e5:1 g5:.5 f5:.5 e5:.5 d5:.5 | d5:1 f5:.5 e5:.5 d5:1 | c5:3 | r:3",
         "e4:2 g4:1 | g4:3 | e4:2 g4:1 | c5:2 a4:1 | g4:3 | f4:2 b4:1 | e4:1 g4:1 e4:1 | c4:3")
    b = ("G D7|f# G Em Am D7 G G7",
         "b4:.5 c5:.5 d5:1 g5:1 | f#5:1 a5:.5 g5:.5 f#5:1 | g5:.5 f#5:.5 g5:.5 a5:.5 b5:1 | g5:1.5 f#5:.5 e5:1 | c6:1 b5:.5 a5:.5 g5:.5 f#5:.5 | a5:1 c5:1 b4:.5 a4:.5 | g4:3 | r:1 f5:1 d5:1",
         "g4:3 | a4:2 d4:1 | d4:2 g4:1 | b4:3 | e4:2 a4:1 | f#4:3 | b3:1 d4:1 g4:1 | f4:3")
    trio = ("Am E|g# Am Dm Am|e E7 Am Am F C|e Dm Am|c Bdim E Am Am",
            "e5:1.5 f5:.5 e5:1 | d5:1 b4:2 | c5:1.5 d5:.5 e5:1 | f5:2 a5:1 | e5:1 c5:1 a4:1 | b4:1 d5:.5 c5:.5 b4:1 | a4:3 | r:3 |"
            "a5:1.5 g5:.5 f5:1 | g5:1 e5:2 | f5:1.5 e5:.5 d5:1 | e5:1 c5:2 | d5:1 f5:.5 e5:.5 d5:1 | c5:1 b4:2 | a4:3 | r:3",
            "c5:2 a4:1 | g#4:3 | a4:3 | a4:2 d5:1 | c5:1 a4:1 e4:1 | g#4:3 | e4:1 c4:1 e4:1 | a3:3 |"
            "c5:2 a4:1 | c5:3 | a4:3 | a4:3 | b4:2 f4:1 | a4:1 g#4:2 | e4:1 c4:1 e4:1 | a3:3")
    part(*a, vel=92)
    part(*a, vel=76)
    part(*b, vel=90)
    part(*trio, vel=74)
    part(*a, vel=92)
    s.tempo.append((s.pos - 6, 100))
    e = bars("C")[0][0]
    for k, p in (("vc", 36), ("va", 52), ("v2", 55), ("v1", 72)):
        s.play(k, s.pos, 3, p, 84)
    s.strum("cemb", s.pos, 3, e.voicing(48, 6), 70, 0.05)
    s.pos += 4
    return s


def classical_3():
    """An aria: a long oboe line over plucked and bowed strings."""
    s = Song("Aria", 66, -4, seed=53, loose=0.008)
    s.track("oboe", 68, pan=58, volume=100, reverb=64)
    quartet(s)
    s.track("pizz", 45, pan=88, volume=80, reverb=52)
    prog = "C G|b Am Em|g F C|e Dm7 G7 C G|b Am F#dim G Cm|g D7 G7"
    ch = bars(prog)
    tune = (
        "g5:3 a5:.5 g5:.5 | g5:1 f5:.5 e5:.5 d5:2 | c5:1.5 d5:.5 e5:1 a5:1 | g5:2.5 f#5:.5 g5:1 | a5:1.5 b5:.5 c6:1 a5:1 | g5:1.5 f5:.5 e5:2 | f5:1 e5:.5 d5:.5 a5:1 f5:1 | e5:.5 d5:1.5 b4:1 d5:1 |"
        "c5:1 e5:1 g5:2 | d6:1.5 c6:.5 b5:1 g5:1 | c6:1.5 b5:.5 a5:2 | a5:1 c6:1 d#5:1 f#5:1 | g5:3 b5:1 | c6:1.5 g5:.5 d#5:1 c5:1 | a5:1 f#5:1 d5:1 c6:1 | b5:1 a5:.5 g5:.5 f5:1 d5:1")
    for rep in range(1):
        for i, (t, c, d) in enumerate(s.each(ch)):
            v = c.voicing(55, 3)
            loud = 62 + (10 if i >= 8 else 0)
            for name, p in (("v2", v[2]), ("va", v[1]), ("v1", v[0])):
                s.play(name, t, d * 0.99, p, loud)
            r = c.near(c.bass, 43)
            for k in range(4):
                s.play("pizz", t + k, 0.5, r + (12 if k % 2 else 0), loud + 12)
        s.melody("oboe", tune, vel=92, legato=0.99)
        s.advance(ch)
    coda = bars("C G|b Am7 F/G C")
    for t, c, d in s.each(coda):
        v = c.voicing(55, 3)
        for name, p in (("v2", v[2]), ("va", v[1]), ("v1", v[0])):
            s.play(name, t, d * 0.99, p, 58)
        for k in range(int(d)):
            s.play("pizz", t + k, 0.5, c.near(c.bass, 43) + (12 if k % 2 else 0), 70)
    s.melody("oboe", "e5:2 g5:2 | d5:1.5 e5:.5 d5:2 | c5:1.5 b4:.5 c5:1 e5:1 | f5:1 a5:1 g5:1 b4:1 | c5:4", vel=84, legato=0.99)
    s.advance(coda)
    s.tempo.append((s.pos - 6, 56))
    s.pos += 2
    return s


def jb_classical_1():
    """A quick rondo: piano with string accompaniment, themes passed between them."""
    s = Song("Rondo in the Rain", 132, -3, seed=54, loose=0.004)
    s.track("piano", 0, volume=108, reverb=44)
    quartet(s)
    theme = (
        "e5:.25 d5:.25 c5:.25 b4:.25 a4:.5 c5:.5 e5:.5 a5:.5 g#5:1 | a5:.25 g5:.25 f5:.25 e5:.25 d5:.5 f5:.5 b4:.5 d5:.5 e5:1 |"
        "c5:.25 d5:.25 e5:.25 f5:.25 g5:.5 e5:.5 f5:.25 e5:.25 d5:.25 c5:.25 b4:1 | c5:.5 a4:.5 b4:.5 g#4:.5 a4:2")
    ch_t = bars("Am/E|g# Dm/E C/G7 F/E/Am/Am")
    major = (
        "c5:.5 e5:.5 g5:.5 c6:.5 b5:.25 a5:.25 g5:.25 f5:.25 e5:1 | d5:.5 f5:.5 a5:.5 d6:.5 c6:.25 b5:.25 a5:.25 g5:.25 f5:1 |"
        "e5:.25 f5:.25 g5:.25 a5:.25 g5:.5 e5:.5 a5:.25 g5:.25 f#5:.25 e5:.25 d5:1 | g5:.5 b5:.5 a5:.5 f5:.5 e5:.5 d5:.5 b4:1")
    ch_m = bars("C/Em Dm/F C/D7 G/E7")

    def strings(ch, vel, pizz):
        for t, c, d in s.each(ch):
            r = c.near(c.bass, 45)
            v = c.voicing(57, 3)
            for k in range(int(d * 2)):
                at = t + k * 0.5
                if pizz and k % 2:
                    for n, p in (("v1", v[2]), ("v2", v[1]), ("va", v[0])):
                        s.play(n, at, 0.22, p, vel)
                elif k % 2 == 0:
                    s.play("vc", at, 0.35, r, vel + 10)
            if not pizz:
                for n, p in (("v1", v[2]), ("v2", v[1]), ("va", v[0])):
                    s.play(n, t, d * 0.98, p, vel)

    def left(ch, vel):
        for t, c, d in s.each(ch):
            v = c.voicing(50, 3)
            for k in range(int(d * 4)):
                s.play("piano", t + k * 0.25, 0.24, v[(0, 2, 1, 2)[k % 4]], vel)

    def go(tune, ch, vel, who="piano", pizz=True):
        s.melody(who, tune, vel=vel)
        if who == "piano":
            strings(ch, vel - 34, pizz)
            left(ch, vel - 26)
        else:
            left(ch, vel - 18)
            strings(ch, vel - 40, True)
        s.advance(ch)

    go(theme, ch_t, 92)
    go(theme, ch_t, 78)
    go(major, ch_m, 94, pizz=False)
    go(theme, ch_t, 92)
    go(major, ch_m, 84, who="v1")
    go(theme, ch_t, 98, pizz=False)
    go(theme, ch_t, 76)
    go(major, ch_m, 94, pizz=False)
    go(major, ch_m, 80, who="v1")
    go(theme, ch_t, 96)
    s.strum("piano", s.pos, 3, (33, 45, 57, 60, 64, 69), 96, 0.03)
    for n, p in (("v1", 69), ("v2", 64), ("va", 60), ("vc", 45)):
        s.play(n, s.pos, 2.6, p, 80)
    s.pos += 4
    return s


# ---- folk ------------------------------------------------------------------------------------------


def picking(s, ch, vel, pattern, track="guitar"):
    for t, c, d in s.each(ch):
        r = c.near(c.bass, 43)
        v = [r] + c.voicing(52, 5)
        n = int(d * 2)
        for k in range(n):
            s.play(track, t + k * 0.5, 1.4, v[pattern[k % len(pattern)]], vel + (8 if k == 0 else 0))


def folk_1():
    """A slow song of the sea in three: picked guitar, fiddle, accordion, bass."""
    s = Song("The Tide Song", 104, 2, beats=3, seed=61, loose=0.009)
    s.track("guitar", 25, pan=78, volume=100, reverb=34)
    s.track("fiddle", 40, pan=50, volume=84, reverb=56)
    s.track("squeeze", 21, pan=36, volume=58, reverb=48)
    s.track("bass", 32, volume=88, reverb=16)
    a = bars("Am Am G G F G Am Am C G Am Em F G Am Am")
    b = bars("C G Am F C G Am Am F C Dm Em F G Am Am")
    ta = ("a4:2 c5:1 | e5:2 d5:1 | b4:2 g4:1 | d5:3 | c5:1.5 d5:.5 c5:1 | b4:2 g4:1 | a4:3 | r:2 g4:1 |"
          "c5:2 e5:1 | d5:1.5 c5:.5 b4:1 | c5:1 a4:2 | b4:3 | a4:1.5 c5:.5 f5:1 | e5:1 d5:1 b4:1 | a4:3 | r:3")
    tb = ("g5:2 e5:1 | d5:1.5 e5:.5 d5:1 | c5:1 e5:1 a5:1 | a5:3 | g5:2 e5:1 | d5:1.5 c5:.5 b4:1 | c5:1 a4:2 | r:2 e5:1 |"
          "f5:1.5 g5:.5 a5:1 | g5:1 e5:2 | f5:1.5 e5:.5 d5:1 | e5:1 b4:2 | c5:1.5 d5:.5 c5:1 | b4:1 g4:1 b4:1 | a4:3 | r:3")
    p = (0, 2, 3, 4, 3, 2)

    def low(ch):
        for t, c, d in s.each(ch):
            s.play("bass", t, d * 0.9, c.near(c.bass, 36), 84)

    intro = a[-4:]
    picking(s, intro, 70, p)
    s.advance(intro)
    for tune, ch, who, vel in ((ta, a, "fiddle", 86), (tb, b, "fiddle", 94), (ta, a, "squeeze", 92)):
        picking(s, ch, 76, p)
        low(ch)
        s.melody(who, tune, vel=vel, legato=0.98)
        if who == "fiddle" and ch is b:
            for t, c, d in s.each(ch):
                s.strum("squeeze", t, d, c.voicing(60, 3), 58, 0)
        s.advance(ch)
    s.strum("guitar", s.pos, 5, (45, 52, 57, 60, 64), 76, 0.08)
    s.pos += 5
    return s


def folk_2():
    """A jig: whistle and fiddle over strummed guitar and a hand drum."""
    s = Song("Hill Road", 118, -5, beats=2, seed=62, loose=0.006)  # two dotted beats, written as triplets of 1/3
    s.track("drums", 0, volume=70, reverb=30, drums=True)
    s.track("guitar", 25, pan=82, volume=88, reverb=30)
    s.track("whistle", 72, pan=52, volume=84, reverb=54)
    s.track("fiddle", 40, pan=38, volume=76, reverb=50)
    s.track("bass", 32, volume=86, reverb=14)

    def tune(track, text, vel):
        t = s.pos
        for tok in text.replace("|", " | ").split():
            if tok == "|":
                if abs((t - s.pos) / 2 - round((t - s.pos) / 2)) > 0.01:
                    raise ValueError(f"a bar of the jig ends at {t - s.pos}: {text[:40]}")
                continue
            name, _, n = tok.partition(":")
            d = int(n or 1) / 3
            if name != "r":
                s.melody(track, f"{name}:{d}", start=t, vel=vel + (8 if abs(t - round(t)) < 0.01 else 0), legato=0.9)
            t += d

    def band(ch, level):
        for t, c, d in s.each(ch):
            r = c.near(c.bass, 40)
            v = c.voicing(55, 4)
            for k in range(round(d)):
                s.play("bass", t + k, 0.8, r + (7 if k % 2 else 0), 88)
                s.strum("guitar", t + k, 0.5, [r + 12] + v, 78, 0.012)
                s.strum("guitar", t + k + 2 / 3, 0.3, v[1:], 62, 0.01)
                if level:
                    s.play("drums", t + k, 0.2, 64, 76)
                    s.play("drums", t + k + 1 / 3, 0.2, 63, 40)
                    s.play("drums", t + k + 2 / 3, 0.2, 63, 58)

    a = bars("C C F G C C F/G C C C F G C Am F/G C")
    b = bars("Am Am G G F F G G Am Am G G F C/G C C")
    ta = ("g4 c5 e5 g5 e5 c5 | e5 d5 c5 d5 b4 g4 | a4 c5 f5 a5 f5 c5 | b4 d5 g5 f5 d5 b4 | g4 c5 e5 g5 e5 c5 | e5 g5 c6 b5 g5 e5 | f5 e5 d5 g5 f5 b4 | c5:3 c5 b4 a4 |"
          "g4 c5 e5 g5 e5 c5 | e5 d5 c5 d5 b4 g4 | a4 c5 f5 a5 f5 c5 | b4 d5 g5 f5 d5 b4 | c6 b5 a5 g5 e5 c5 | a5 g5 e5 c5 d5 e5 | f5 e5 d5 g5 f5 b4 | c5:6")
    tb = ("a5:2 e5 c5:2 e5 | a5 b5 a5 e5 c5 a4 | b5:2 g5 d5:2 g5 | b5 a5 g5 d5 b4 g4 | a5:2 f5 c5:2 f5 | a5 g5 f5 c5 a4 c5 | g5 f#5 g5 b5 a5 g5 | d5:3 g5 a5 b5 |"
          "c6 b5 a5 e5 a5 c6 | b5 a5 e5 c5 d5 e5 | b5 a5 g5 d5 g5 b5 | a5 g5 d5 b4 c5 d5 | f5 a5 c6 a5 f5 a5 | g5 e5 c5 d5 b4 g4 | c5:3 e5 g5 c6 | c6:6")
    band(a[:4], 0)
    s.advance(a[:4])
    for t, ch, who in ((ta, a, ("whistle",)), (tb, b, ("fiddle",)), (ta, a, ("whistle", "fiddle")), (tb, b, ("whistle", "fiddle"))):
        band(ch, 1)
        for w in who:
            tune(w, t, 90 if len(who) == 1 else 84)
        s.advance(ch)
    if s.seconds() < 78:
        band(a, 1)
        tune("whistle", ta, 94)
        tune("fiddle", ta, 80)
        s.advance(a)
    s.strum("guitar", s.pos, 3, (48, 55, 60, 64, 67, 72), 90, 0.02)
    s.play("bass", s.pos, 2, 36, 92)
    s.pos += 4
    return s


def folk_3():
    """A slow air: harp, cello and flute."""
    s = Song("Four Swans", 72, 0, seed=63, loose=0.01)
    s.track("harp", 46, pan=78, volume=106, reverb=56)
    s.track("cello", 42, pan=44, volume=86, reverb=60)
    s.track("flute", 73, pan=58, volume=88, reverb=64)
    a = bars("Dm C Dm Am Bb F Gm/A Dm")
    b = bars("F C Dm Bb F C Gm/A Dm")
    ta = ("d5:1.5 e5:.5 f5:1 a5:1 | g5:1.5 f5:.5 e5:1 c5:1 | d5:1 a4:1 d5:1 f5:1 | e5:3 c5:1 | d5:1.5 f5:.5 a#5:1 a5:1 | a5:1 f5:1 c5:2 | a#4:1 d5:1 c#5:1 e5:1 | d5:4")
    tb = ("a5:1.5 g5:.5 f5:1 a5:1 | c6:2 g5:1 e5:1 | f5:1.5 e5:.5 d5:1 a4:1 | d5:1 f5:1 a#5:2 | c6:1.5 a5:.5 f5:1 a5:1 | g5:1.5 f5:.5 e5:1 c5:1 | d5:1 g5:1 e5:1 c#5:1 | d5:4")
    p = (0, 1, 2, 3, 4, 3, 2, 1)
    picking(s, a[-2:], 70, p, "harp")
    s.advance(a[-2:])
    for tune, ch, who in ((ta, a, "flute"), (tb, b, "flute"), (ta, a, "cello")):
        picking(s, ch, 72, p, "harp")
        s.melody(who, tune, vel=88, octave=-1 if who == "cello" else 0, legato=0.99)
        if who == "flute":
            for t, c, d in s.each(ch):
                s.play("cello", t, d * 0.98, c.near(c.root, 48), 62)
        s.advance(ch)
    s.strum("harp", s.pos, 6, (38, 45, 50, 57, 62, 65, 74), 74, 0.12)
    s.pos += 5
    return s


def jb_folk_1():
    """Five beats to the bar: mandolin and fiddle over an open-tuned guitar."""
    s = Song("The Salt Road", 152, -2, beats=5, seed=64, loose=0.006)
    s.track("guitar", 25, pan=84, volume=96, reverb=30)
    s.track("mando", 24, pan=40, volume=92, reverb=36)
    s.track("fiddle", 40, pan=56, volume=82, reverb=54)
    s.track("bass", 32, volume=90, reverb=14)
    s.track("drums", 0, volume=66, reverb=30, drums=True)
    a = bars("Dm Dm C C Bb Bb C Am")
    b = bars("F C Dm Am Bb F C Dm")
    ta = ("d5:.5 e5:.5 f5:.5 a5:.5 g5:.5 f5:.5 e5:1 d5:1 | a4:.5 d5:.5 e5:.5 f5:.5 e5:.5 d5:.5 a4:2 | c5:.5 d5:.5 e5:.5 g5:.5 f5:.5 e5:.5 d5:1 c5:1 | g4:.5 c5:.5 d5:.5 e5:.5 d5:.5 c5:.5 g4:2 |"
          "a#4:.5 d5:.5 f5:.5 a#5:.5 a5:.5 f5:.5 d5:1 f5:1 | g5:.5 f5:.5 d5:.5 f5:.5 d5:.5 c5:.5 a#4:2 | c5:.5 e5:.5 g5:.5 c6:.5 a#5:.5 g5:.5 e5:1 c5:1 | e5:.5 c5:.5 a4:1 c5:1 e5:2")
    tb = ("a5:1.5 g5:.5 f5:1 a5:1 c6:1 | g5:1.5 f5:.5 e5:1 c5:2 | f5:1.5 e5:.5 d5:1 f5:1 a5:1 | e5:3 c5:2 | d5:1.5 f5:.5 a#5:1 a5:1 f5:1 | a5:1.5 g5:.5 f5:1 c5:2 | e5:1 g5:1 e5:1 d5:1 c5:1 | d5:5")

    def band(ch, level):
        for t, c, d in s.each(ch):
            r = c.near(c.bass, 40)
            v = c.voicing(55, 4)
            for k, l in ((0, 1.4), (1.5, 1.4), (3, 0.9), (4, 0.9)):
                s.strum("guitar", t + k, l, ([r + 12] if k == 0 else []) + v, 80 if k in (0, 3) else 64, 0.015)
            s.play("bass", t, 2.6, r, 92)
            s.play("bass", t + 3, 1.8, r + 7, 84)
            if level:
                for k, p, w in ((0, 64, 84), (1.5, 63, 60), (3, 64, 76), (4, 63, 60), (4.5, 63, 46)):
                    s.play("drums", t + k, 0.2, p, w)

    band(a[:2], 0)
    s.advance(a[:2])
    for tune, ch, who in ((ta, a, "mando"), (tb, b, "fiddle"), (ta, a, "mando"), (tb, b, "fiddle")):
        band(ch, 1)
        s.melody(who, tune, vel=94, legato=0.97)
        s.advance(ch)
    s.strum("guitar", s.pos, 4, (38, 50, 57, 62, 65, 69), 88, 0.03)
    s.play("bass", s.pos, 4, 38, 90)
    s.pos += 5
    return s


SONGS = [
    pop_1, pop_2, pop_3, rock_1, rock_2, rock_3, jazz_1, jazz_2, jazz_3, classical_1, classical_2, classical_3,
    folk_1, folk_2, folk_3, jb_pop_1, jb_pop_2, jb_pop_3, jb_pop_4, jb_jazz_1, jb_jazz_2, jb_classical_1, jb_folk_1,
]
