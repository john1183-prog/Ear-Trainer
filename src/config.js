/**
 * PULL — Complete relative-pitch curriculum config.
 * Covers all 12 chromatic pitches, Major & Natural Minor tonality,
 * 8 simultaneous chord qualities, 12 key centers across 3 octaves,
 * 6 voices (including Mix Voices for timbre invariance), and seeded PRNG.
 */

export const SET_LENGTH = 5;
export const MAX_TRIES = 3;
export const UNLOCK_THRESHOLD = 0.8;
export const DAILY_EPOCH_UTC = Date.UTC(2026, 0, 1);

/** Precompute 3 full octaves (root-12 .. root+24) around rootHz. Index 12 == root. */
const buildHz = (root) => Float64Array.from({ length: 37 }, (_, i) => root * 2 ** ((i - 12) / 12));

/**
 * All 12 chromatic pitch classes relative to Home (semitone 0).
 * `resolution` stores authentic functional gravity paths back to Home (0 or 12).
 */
export const TONES = Object.freeze([
    { semi: 0, step: '1', solfege: 'Do', feel: 'Home', insight: 'Home — grounded, zero pull.', accent: '#0B6B64', tint: '#E0F1EF', h: 52, acc: false, kbd: '1', resolution: [0] },
    { semi: 1, step: '♭2', solfege: 'Ra', feel: 'Dark', insight: 'Half-step edge — pulls sharply down to Home.', accent: '#5A4172', tint: '#EEEAF3', h: 0, acc: true, kbd: 'Q', resolution: [1, 0] },
    { semi: 2, step: '2', solfege: 'Re', feel: 'Step', insight: 'One step up — leans softly back to Home.', accent: '#1A6391', tint: '#E3EFF7', h: 60, acc: false, kbd: '2', resolution: [2, 0] },
    { semi: 3, step: '♭3', solfege: 'Me', feel: 'Shade', insight: 'Minor warmth — darker, wistful heart above Home.', accent: '#35547E', tint: '#E6ECF4', h: 0, acc: true, kbd: 'W', resolution: [3, 2, 0] },
    { semi: 4, step: '3', solfege: 'Mi', feel: 'Bright', insight: 'Bright major color — calm, glowing middle.', accent: '#1F7A54', tint: '#E3F3EC', h: 68, acc: false, kbd: '3', resolution: [4, 2, 0] },
    { semi: 5, step: '4', solfege: 'Fa', feel: 'Lean', insight: 'Gentle suspension — leans down to {4}.', accent: '#5E6E1A', tint: '#EEF1DF', h: 76, acc: false, kbd: '4', resolution: [5, 4, 0] },
    { semi: 6, step: '♯4', solfege: 'Fi', feel: 'Float', insight: 'Wonder/tension tritone — pulls up toward {7}.', accent: '#6B5221', tint: '#F3EDE1', h: 0, acc: true, kbd: 'T', resolution: [6, 7, 0] },
    { semi: 7, step: '5', solfege: 'Sol', feel: 'Open', insight: 'Open fifth — wide, steady lift above Home.', accent: '#A85D0A', tint: '#F9EEDF', h: 84, acc: false, kbd: '5', resolution: [7, 0] },
    { semi: 8, step: '♭6', solfege: 'Le', feel: 'Sigh', insight: 'Cinematic ache — sinks back down to {7}.', accent: '#7D3B56', tint: '#F3E7EC', h: 0, acc: true, kbd: 'Y', resolution: [8, 7, 0] },
    { semi: 9, step: '6', solfege: 'La', feel: 'Lift', insight: 'Hopeful lift — floats lightly above {7}.', accent: '#B24322', tint: '#F9E7E1', h: 92, acc: false, kbd: '6', resolution: [9, 7, 0] },
    { semi: 10, step: '♭7', solfege: 'Te', feel: 'Blues', insight: 'Relaxed whole-step top — mellow pull to high Home.', accent: '#6A3E48', tint: '#F2E8EA', h: 0, acc: true, kbd: 'U', resolution: [10, 12] },
    { semi: 11, step: '7', solfege: 'Ti', feel: 'Pull', insight: 'Cliffhanger — pulls straight up to high Home!', accent: '#9B2846', tint: '#F8E4E9', h: 100, acc: false, kbd: '7', resolution: [11, 12] },
]);

export const TONE_BY_SEMI = Object.freeze(TONES);

/** 8 essential simultaneous chord qualities (triads + suspended + 7ths). */
export const CHORDS = Object.freeze([
    { id: 'maj', label: 'Maj', name: 'Major', feel: 'Bright', semis: [0, 4, 7], insight: 'Solid, sunny triad (1 · 3 · 5).', accent: '#0B6B64', tint: '#E0F1EF', kbd: '1' },
    { id: 'min', label: 'min', name: 'Minor', feel: 'Moody', semis: [0, 3, 7], insight: 'Warm, reflective triad (1 · ♭3 · 5).', accent: '#1A6391', tint: '#E3EFF7', kbd: '2' },
    { id: 'sus4', label: 'sus4', name: 'Sus4', feel: 'Hold', semis: [0, 5, 7], insight: 'Floating tension wanting to drop to 3 (1 · 4 · 5).', accent: '#5E6E1A', tint: '#EEF1DF', kbd: '3' },
    { id: 'dim', label: 'dim', name: 'Diminished', feel: 'Tense', semis: [0, 3, 6], insight: 'Tight crunch pulling inward (1 · ♭3 · ♭5).', accent: '#9B2846', tint: '#F8E4E9', kbd: '4' },
    { id: 'aug', label: 'aug', name: 'Augmented', feel: 'Dream', semis: [0, 4, 8], insight: 'Symmetrical, floating mystery (1 · 3 · ♯5).', accent: '#7D3B56', tint: '#F3E7EC', kbd: '5' },
    { id: 'maj7', label: 'maj7', name: 'Major 7', feel: 'Lush', semis: [0, 4, 7, 11], insight: 'Glossy, nostalgic shimmer (1 · 3 · 5 · 7).', accent: '#1F7A54', tint: '#E3F3EC', kbd: '6' },
    { id: '7', label: '7', name: 'Dominant 7', feel: 'Drive', semis: [0, 4, 7, 10], insight: 'Bluesy energy pushing forward (1 · 3 · 5 · ♭7).', accent: '#A85D0A', tint: '#F9EEDF', kbd: '7' },
    { id: 'min7', label: 'min7', name: 'Minor 7', feel: 'Chill', semis: [0, 3, 7, 10], insight: 'Smooth, mellow jazz color (1 · ♭3 · 5 · ♭7).', accent: '#35547E', tint: '#E6ECF4', kbd: '8' },
]);

export const CHORD_BY_ID = Object.freeze(Object.fromEntries(CHORDS.map((c) => [c.id, c])));

/** Chromatic note spellings per key center (all 12 keys, clean flats/sharps). */
const CHROM_SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const CHROM_FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const KEY_SPECS = [
    ['C', 261.63, 0, CHROM_FLAT],
    ['D♭', 277.18, 1, CHROM_FLAT],
    ['D', 293.66, 2, CHROM_SHARP],
    ['E♭', 311.13, 3, CHROM_FLAT],
    ['E', 329.63, 4, CHROM_SHARP],
    ['F', 349.23, 5, CHROM_FLAT],
    ['G♭', 369.99, 6, CHROM_FLAT],
    ['G', 196.0, 7, CHROM_SHARP],
    ['A♭', 207.65, 8, CHROM_FLAT],
    ['A', 220.0, 9, CHROM_SHARP],
    ['B♭', 233.08, 10, CHROM_FLAT],
    ['B', 246.94, 11, CHROM_SHARP],
];

export const KEY_CENTERS = Object.freeze(
    KEY_SPECS.map(([id, rootHz, offset, table]) => ({
        id,
        rootHz,
        notes: Array.from({ length: 12 }, (_, s) => table[(offset + s) % 12]),
        hz: buildHz(rootHz),
    }))
);

export const KEY_CENTER_BY_ID = Object.freeze(Object.fromEntries(KEY_CENTERS.map((k) => [k.id, k])));

/** Diatonic/modal tone pools stored as exact semitone offsets [0..11]. */
export const MAJOR_SEMIS = Object.freeze([0, 2, 4, 5, 7, 9, 11]);
export const MINOR_SEMIS = Object.freeze([0, 2, 3, 5, 7, 8, 10]);
export const PENTA_SEMIS = Object.freeze([0, 2, 4, 7, 9]);
export const ALL12_SEMIS = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);

/**
 * 8-stage complete ear-training path:
 * Relative pitch -> Minor -> Full 12 chromatic -> Simultaneous Chords -> Melodies.
 */
export const STAGES = Object.freeze([
    { id: 1, kind: 'pitch', name: 'High or Low', short: '1 High/Low', desc: 'Two unmistakable sounds: Home and Open.', semis: [0, 7], length: 1, maxLeap: 12, unlockTimbre: 'marimba' },
    { id: 2, kind: 'pitch', name: 'The Triad', short: '2 Triad', desc: 'Adds the warm major middle between Home and Open.', semis: [0, 4, 7], length: 1, maxLeap: 12, unlockTimbre: 'kalimba' },
    { id: 3, kind: 'pitch', name: 'Pentatonic', short: '3 Five', desc: 'Five feel-good notes behind countless melodies.', semis: PENTA_SEMIS, length: 1, maxLeap: 12, unlockTimbre: 'keys' },
    { id: 4, kind: 'pitch', name: 'Major Scale', short: '4 Major', desc: 'All 7 major notes, including the Pull back Home.', semis: MAJOR_SEMIS, length: 1, maxLeap: 12, unlockTimbre: 'glass' },
    { id: 5, kind: 'pitch', name: 'Natural Minor', short: '5 Minor', desc: 'Darker, emotional gravity with ♭3, ♭6, and ♭7.', semis: MINOR_SEMIS, length: 1, maxLeap: 12, unlockTimbre: 'chiptune' },
    { id: 6, kind: 'chromatic', name: 'All 12 Notes', short: '6 All 12', desc: 'Full chromatic octave — every note in Western music.', semis: ALL12_SEMIS, length: 1, maxLeap: 12, unlockTimbre: 'mix' },
    { id: 7, kind: 'chord', name: 'Chord Colors', short: '7 Chords', desc: 'Hear 8 simultaneous chords: triads, sus, dim, aug, 7ths.', chords: CHORDS.map((c) => c.id), length: 1, maxLeap: 0, unlockTimbre: null },
    { id: 8, kind: 'melody', name: 'Melodic Phrases', short: '8 Melody', desc: '2- and 3-note phrases for true real-world ear memory.', semis: MAJOR_SEMIS, length: 2, maxLeap: 7, unlockTimbre: null },
]);

export const STAGE_BY_ID = Object.freeze([null, ...STAGES]);

/** 6 balanced voice cards (2×3 grid): 5 synth timbres + Mix Voices invariance trainer. */
export const REAL_TIMBRES = Object.freeze(['marimba', 'kalimba', 'keys', 'glass', 'chiptune']);
export const TIMBRES = Object.freeze([
    { id: 'marimba', label: 'Marimba', unlockStage: 1, hint: 'Warm wooden mallet' },
    { id: 'kalimba', label: 'Kalimba', unlockStage: 2, hint: 'Cozy thumb-piano pluck' },
    { id: 'keys', label: 'Keys', unlockStage: 3, hint: 'Soft vintage electric keys' },
    { id: 'glass', label: 'Glass', unlockStage: 4, hint: 'Airy harmonic chime' },
    { id: 'chiptune', label: '8-Bit', unlockStage: 5, hint: 'Soft retro console tone' },
    { id: 'mix', label: 'Mix Voices', unlockStage: 4, hint: 'Random voice per round' },
]);

export const TIMBRE_BY_ID = Object.freeze(Object.fromEntries(TIMBRES.map((t) => [t.id, t])));
export const LABEL_MODES = Object.freeze(['steps', 'notes', 'solfege']);

export function hashString(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    return h >>> 0;
}

export function createSeededRng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
