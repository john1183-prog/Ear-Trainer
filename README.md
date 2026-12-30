# PULL — Hear Home. Feel Gravity.

A zero-dependency, offline-friendly ear-training game designed to help complete beginners—and even musicians—develop **genuine relative pitch** across any sound, key, octave, and instrument voice.

## Why It Actually Builds a Real Ear

- **Tonal Gravity (Alain Benbassat Method):** Every pitch is learned by how it *pulls* relative to **Home** (`1 / Do / C`), with automatic functional resolutions (`7 → 1↑`, `♭2 → 1`, `♭6 → 5 → 1`, etc.) and broken-chord arpeggio reveals.
- **Complete Pitch & Harmony Coverage (8 Stages):**
  1. **High/Low** (`1, 5`) — instant first wins
  2. **Triad** (`1, 3, 5`)
  3. **Five Notes** (pentatonic)
  4. **Major Scale** (all 7 diatonic degrees)
  5. **Natural Minor** (`1, 2, ♭3, 4, 5, ♭6, ♭7`)
  6. **All 12 Notes** (full chromatic octave on a 2-layer piano layout)
  7. **Chord Colors** (8 simultaneous qualities: `Maj`, `min`, `sus4`, `dim`, `aug`, `maj7`, `7`, `min7` + **Broken** arpeggio hint)
  8. **Melodic Phrases** (2- and 3-note phrases for melodic ear memory)
- **Anti-Overfitting Invariance (Settings):**
  - **Mix Voices** — randomizes across all 5 synthesized timbres (*Marimba, Kalimba, Keys, Glass, 8-Bit*) every round so you learn *pitch*, not timbre color.
  - **Shift Key (All 12 Keys)** — moves Home across every key in Western music (`C` through `B`).
  - **Multi-Octave Range** — mixes low, middle, and high registers (`−1 / 0 / +1` octave).
- **85% Flow Rule & Adaptive Weak-Spot Drilling:** Clears at `≥80%` unlock the next stage and voice, while per-item accuracy weights missed notes and chords up to **3× more often**.
- **Daily 5 & Jam Lab:** One deterministic multi-skill Daily 5 (*Major, Minor, All 12, Chord, Melody*) with shareable results, plus a free-play **Jam Lab** (*7, Penta, All 12, Chords*) with touch slide/glissando.

## Keyboard Shortcuts

- `Space` — Listen / Replay / Next round
- `H` or `R` — Play Home reference (or Broken chord in Chord mode)
- `1–7` / `C–B` — Play scale steps (or `1–8` for chords)
- `Q W T Y U` — Play chromatic `♭2 ♭3 ♯4 ♭6 ♭7` in **All 12** mode
- `Esc` — Close Settings

## Run Locally & Test

No build step required—serve statically and open in any modern browser:

```bash
python3 -m http.server 8765
node --test tests/state.test.js
```
