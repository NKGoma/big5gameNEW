# Assets of First Shift (`apps/taxi`)

Every picture, sound and font in the game and where it comes from (first shift PRD §2).

| Asset                                                  | Source                                                                                    | License                         |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------- | ------------------------------- |
| City, vehicles, people, animals, boats, signs, minimap | Original, drawn in code for this game (`apps/taxi/src/city`, `apps/taxi/src/render`)      | Project                         |
| Font "Fredoka" (`@fontsource-variable/fredoka` on npm) | The Fredoka Project Authors, https://github.com/hafontia/Fredoka-One                      | OFL 1.1                         |
| Radio and jukebox songs (`public/audio/*.mp3`)         | Original, written in `scripts/music/songs.py`, rendered with FluidSynth                   | Project                         |
| Instrument samples used for rendering (not shipped)    | MuseScore_General soundfont (S. Christian Collins, Frank Wen, Michael Cowgill and others) | MIT, parts CC0 or public domain |
| Talk station (`talk_1..3.mp3`)                         | Original texts (`scripts/music/talk.json`), voice: SVOX Pico (`pico2wave`)                | Project; Pico: Apache 2.0       |
| Engine, tires, sea, gulls, door, coins, clicks         | Original, synthesized in the browser (`apps/taxi/src/audio/audio.ts`)                     | Project                         |
