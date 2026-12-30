import test from 'node:test';
import assert from 'node:assert/strict';

import {
    ALL12_SEMIS,
    CHORDS,
    CHORD_BY_ID,
    KEY_CENTERS,
    KEY_CENTER_BY_ID,
    MAJOR_SEMIS,
    MINOR_SEMIS,
    STAGES,
    STAGE_BY_ID,
    TIMBRES,
    TONES,
    TONE_BY_SEMI,
} from '../src/config.js';
import {
    buildDailyChallenge,
    chooseOctaveShift,
    comboMultiplier,
    evaluateChordGuess,
    evaluatePitchGuess,
    formatDailyShareText,
    formatToneInsight,
    formatToneLabel,
    generateChordTarget,
    generatePitchTarget,
    getDailyNumber,
    getPreviousDateKey,
    getTimbreAvailability,
    pickWeighted,
    pointsForTry,
    summarizeSet,
} from '../src/state.js';
import { STORAGE_KEY, createDefaultProgress, loadProgress, sanitizeProgress } from '../src/storage.js';

const memStorage = (init = {}) => {
    const map = new Map(Object.entries(init));
    return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) };
};

test('all 12 tones, 12 keys × 3 octaves, 8 chords, 8 stages, 6 voices integrity', () => {
    assert.equal(TONES.length, 12);
    assert.equal(ALL12_SEMIS.length, 12);
    assert.equal(MAJOR_SEMIS.length, 7);
    assert.equal(MINOR_SEMIS.length, 7);
    assert.equal(KEY_CENTERS.length, 12);
    assert.equal(CHORDS.length, 8);
    assert.equal(STAGES.length, 8);
    assert.equal(TIMBRES.length, 6);
    assert.equal(TONE_BY_SEMI[11].resolution.at(-1), 12); // Leading tone resolves UP to high Home
    assert.equal(TONE_BY_SEMI[1].resolution.at(-1), 0);   // ♭2 resolves DOWN to Home
    assert.equal(KEY_CENTER_BY_ID.C.hz.length, 37);
    assert.ok(Math.abs(KEY_CENTER_BY_ID.C.hz[12] - 261.63) < 0.05);
    assert.ok(Math.abs(KEY_CENTER_BY_ID.C.hz[0] - 130.815) < 0.05);
    assert.ok(Math.abs(KEY_CENTER_BY_ID.C.hz[24] - 523.26) < 0.05);
    assert.deepEqual(CHORD_BY_ID.maj7.semis, [0, 4, 7, 11]);
    assert.deepEqual(CHORD_BY_ID.min.semis, [0, 3, 7]);
});

test('pitch proximity, chord comparison, and label-aware insights', () => {
    assert.equal(evaluatePitchGuess(7, 7).exact, true);
    assert.match(evaluatePitchGuess(7, 6).hint, /half-step higher/);
    assert.match(evaluatePitchGuess(5, 7).hint, /whole-step lower/);
    assert.equal(evaluatePitchGuess(11, 0).closeness, 'far');

    assert.equal(evaluateChordGuess('maj', 'maj').exact, true);
    assert.match(evaluateChordGuess('maj', 'min').hint, /brighter/);
    assert.match(evaluateChordGuess('min', 'maj').hint, /minor ♭3/);
    assert.match(evaluateChordGuess('maj7', 'maj').hint, /7th/);
    assert.match(evaluateChordGuess('maj', 'maj7').hint, /triad/);

    assert.equal(formatToneLabel(3, 'steps', 'C'), '♭3');
    assert.equal(formatToneLabel(3, 'notes', 'C'), 'E♭');
    assert.equal(formatToneLabel(3, 'solfege', 'C'), 'Me');
    assert.equal(formatToneLabel(4, 'notes', 'D'), 'F♯');
    assert.match(formatToneInsight(5, 'notes', 'C'), /to E/);
    assert.match(formatToneInsight(6, 'steps', 'C'), /toward 5/);
});

test('adaptive weak-spot weighting biases missed items higher', () => {
    const stats = {
        s0: { hits: 20, misses: 0 },
        s6: { hits: 0, misses: 12 },
    };
    let tritoneCount = 0;
    const rng = (() => {
        let s = 42;
        return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    })();
    for (let i = 0; i < 600; i++) {
        if (pickWeighted([0, 6], 'pitch', stats, { rng }) === 6) tritoneCount++;
    }
    assert.ok(tritoneCount > 400, `Expected weak item (s6) to dominate, got ${tritoneCount}/600`);

    for (let i = 0; i < 20; i++) assert.deepEqual(generatePitchTarget([0, 7], 1, { previousTarget: [0] }), [7]);
    const chord = generateChordTarget(STAGE_BY_ID[7].chords, { previousTarget: ['maj'] });
    assert.notEqual(chord[0], 'maj');
    assert.equal(pointsForTry(1), 3);
    assert.equal(comboMultiplier(10), 2);
    assert.ok([-1, 0, 1].includes(chooseOctaveShift(true)));
    assert.equal(chooseOctaveShift(false), 0);
});

test('deterministic multi-skill Daily 5 challenge & share text', () => {
    const a1 = buildDailyChallenge('2026-12-30');
    const a2 = buildDailyChallenge('2026-12-30');
    const b = buildDailyChallenge('2026-12-31');
    assert.deepEqual(a1, a2);
    assert.notEqual(a1.dailyNumber, b.dailyNumber);
    assert.equal(a1.rounds.length, 5);
    assert.equal(a1.rounds[0].kind, 'pitch');
    assert.equal(a1.rounds[2].kind, 'chromatic');
    assert.equal(a1.rounds[3].kind, 'chord');
    assert.equal(a1.rounds[4].kind, 'melody');
    assert.equal(getDailyNumber('2026-01-01'), 1);
    assert.equal(getPreviousDateKey('2026-01-01'), '2025-12-31');
    assert.match(formatDailyShareText(a1.dailyNumber, [
        { solved: true, triesUsed: 1 },
        { solved: true, triesUsed: 2 },
        { solved: true, triesUsed: 3 },
        { solved: false, triesUsed: 3 },
        { solved: true, triesUsed: 1 },
    ], 9), /🟩🟨🟧⬛🟩/);
});

test('unlocks (incl. Mix Voices), sanitization, and legacy migration', () => {
    const prog = createDefaultProgress();
    const strong = Array.from({ length: 5 }, (_, i) => ({
        kind: 'chromatic', solved: true, triesUsed: i < 2 ? 1 : 2, points: i < 2 ? 3 : 2, target: [i],
    }));
    const sum = summarizeSet(strong, 1, prog);
    assert.equal(sum.newlyUnlockedStage, 2);
    assert.equal(sum.newlyUnlockedTimbre?.id, 'kalimba');

    const p5 = { ...prog, unlockedStage: 5, currentStage: 5 };
    const sum6 = summarizeSet(strong, 5, p5);
    assert.equal(sum6.newlyUnlockedStage, 6);
    assert.equal(sum6.newlyUnlockedTimbre?.id, 'mix');

    const corrupt = sanitizeProgress({
        currentMode: 'bad',
        currentStage: 99,
        unlockedStage: -2,
        timbre: 'mix', // locked at stage 1
        jamScale: 'nope',
        itemStats: { s3: { hits: 4, misses: 2 }, bogus: { hits: 99, misses: 99 } },
        totalXp: 'NaN',
    });
    assert.equal(corrupt.currentMode, 'play');
    assert.equal(corrupt.currentStage, 1);
    assert.equal(corrupt.timbre, 'marimba');
    assert.equal(corrupt.jamScale, 'diatonic');
    assert.deepEqual(corrupt.itemStats, { s3: { hits: 4, misses: 2 } });

    const leg = memStorage({ earTrainerScore: '5', earTrainerLevel: '2' });
    const mig = loadProgress(leg);
    assert.equal(mig.totalXp, 50);
    assert.equal(mig.unlockedStage, 4);
    assert.ok(leg.getItem(STORAGE_KEY));
    assert.equal(getTimbreAvailability(4).filter((t) => t.unlocked).length, 5); // marimba, kalimba, keys, glass, mix
});
