/**
 * PULL — Pure deterministic game engine (zero DOM/audio).
 * Supports 12 chromatic tones, Major/Minor tonality, 8 simultaneous chords,
 * adaptive weak-spot weighting, multi-skill Daily 5, and honest mastery stats.
 */

import {
    ALL12_SEMIS,
    CHORD_BY_ID,
    DAILY_EPOCH_UTC,
    KEY_CENTERS,
    KEY_CENTER_BY_ID,
    MAJOR_SEMIS,
    MINOR_SEMIS,
    SET_LENGTH,
    STAGES,
    STAGE_BY_ID,
    TIMBRES,
    TONE_BY_SEMI,
    UNLOCK_THRESHOLD,
    createSeededRng,
    hashString,
} from './config.js';

export const itemKeyOf = (kind, val) => (kind === 'chord' ? `c_${val}` : `s${val}`);

export function formatToneLabel(semi, labelMode = 'steps', keyCenterId = 'C') {
    const info = TONE_BY_SEMI[semi];
    if (!info) return String(semi);
    if (labelMode === 'notes') return (KEY_CENTER_BY_ID[keyCenterId] || KEY_CENTERS[0]).notes[semi] || String(semi);
    return labelMode === 'solfege' ? info.solfege : info.step;
}

export function formatToneAria(semi, labelMode = 'steps', keyCenterId = 'C') {
    const info = TONE_BY_SEMI[semi];
    if (!info) return `Tone ${semi}`;
    const letter = (KEY_CENTER_BY_ID[keyCenterId] || KEY_CENTERS[0]).notes[semi];
    return `${info.step}, ${info.feel}, ${letter} (${formatToneLabel(semi, labelMode, keyCenterId)})`;
}

export function formatToneInsight(semi, labelMode = 'steps', keyCenterId = 'C') {
    const info = TONE_BY_SEMI[semi];
    if (!info) return '';
    return info.insight.replace(/\{(\d+)\}/g, (_, s) => formatToneLabel(Number(s), labelMode, keyCenterId));
}

/** Perceptual proximity feedback for pitch guesses (in exact semitones). */
export function evaluatePitchGuess(targetSemi, guessedSemi) {
    const diff = targetSemi - guessedSemi;
    const dist = Math.abs(diff);
    if (dist === 0) return { exact: true, distance: 0, direction: 'same', closeness: 'exact', hint: 'Locked in!' };

    const direction = diff > 0 ? 'up' : 'down';
    const word = diff > 0 ? 'higher' : 'lower';
    const arrow = diff > 0 ? '↑' : '↓';
    if (dist === 1) return { exact: false, distance: dist, direction, closeness: 'close', hint: `Hair away — 1 half-step ${word} ${arrow}` };
    if (dist === 2) return { exact: false, distance: dist, direction, closeness: 'close', hint: `Very close — 1 whole-step ${word} ${arrow}` };
    if (dist <= 4) return { exact: false, distance: dist, direction, closeness: 'warm', hint: `Warm — a bit ${word} ${arrow}` };
    return { exact: false, distance: dist, direction, closeness: 'far', hint: `Far — much ${word} ${arrow}` };
}

/** Harmonic overlap feedback comparing guessed chord notes vs target chord. */
export function evaluateChordGuess(targetId, guessedId) {
    if (targetId === guessedId) return { exact: true, shared: 4, closeness: 'exact', hint: 'Exact color!' };
    const t = CHORD_BY_ID[targetId];
    const g = CHORD_BY_ID[guessedId];
    if (!t || !g) return { exact: false, shared: 0, closeness: 'far', hint: 'Not that color — listen again.' };

    const shared = t.semis.filter((s) => g.semis.includes(s)).length;
    const t3 = t.semis.includes(3) ? '♭3' : t.semis.includes(4) ? '3' : '4';
    const g3 = g.semis.includes(3) ? '♭3' : g.semis.includes(4) ? '3' : '4';
    if (t3 !== g3) {
        const hint = t3 === '3' ? 'Listen for a brighter middle (3).' : t3 === '♭3' ? 'Listen for a darker minor ♭3.' : 'Listen for the suspended 4.';
        return { exact: false, shared, closeness: 'warm', hint };
    }
    if (t.semis.length !== g.semis.length) {
        return {
            exact: false,
            shared,
            closeness: 'close',
            hint: t.semis.length > g.semis.length ? 'Very close — it has an extra 7th spark!' : 'Very close — simpler 3-note triad.',
        };
    }
    return { exact: false, shared, closeness: 'warm', hint: 'Close mood — compare the top note.' };
}

export const pointsForTry = (t) => (t >= 1 && t <= 3 ? 4 - t : 0);
export const comboMultiplier = (streak) => (streak >= 10 ? 2 : streak >= 5 ? 1.5 : streak >= 3 ? 1.25 : 1);

export const chooseKeyCenterId = (moveKey, rng = Math.random) =>
    moveKey ? KEY_CENTERS[(rng() * KEY_CENTERS.length) | 0].id : 'C';

export const chooseOctaveShift = (multiOctave, rng = Math.random) =>
    multiOctave ? [-1, 0, 1][(rng() * 3) | 0] : 0;

/**
 * Adaptive weak-spot weighted picker:
 * Items with higher miss ratios get up to 3x higher probability so
 * practice naturally concentrates where the ear still struggles.
 */
export function pickWeighted(pool, kind, itemStats = {}, { exclude = null, rng = Math.random } = {}) {
    const candidates = exclude !== null && pool.length > 1 ? pool.filter((v) => v !== exclude) : pool;
    const weights = new Array(candidates.length);
    let total = 0;
    for (let i = 0; i < candidates.length; i++) {
        const st = itemStats[itemKeyOf(kind, candidates[i])];
        let w = 1;
        if (st && st.hits + st.misses > 0) {
            const missRate = (st.misses + 0.5) / (st.hits + st.misses + 1);
            w = 0.75 + missRate * 2.25;
        }
        weights[i] = w;
        total += w;
    }
    let roll = rng() * total;
    for (let i = 0; i < candidates.length; i++) {
        roll -= weights[i];
        if (roll <= 0) return candidates[i];
    }
    return candidates[candidates.length - 1];
}

export function generatePitchTarget(semis, length, { maxLeap = 12, previousTarget = null, itemStats = {}, rng = Math.random } = {}) {
    if (length === 1) {
        const prev = previousTarget?.length === 1 ? previousTarget[0] : null;
        return [pickWeighted(semis, 'pitch', itemStats, { exclude: prev, rng })];
    }
    const seq = new Array(length);
    for (let attempt = 0; attempt < 24; attempt++) {
        seq[0] = pickWeighted(semis, 'pitch', itemStats, { rng });
        for (let i = 1; i < length; i++) {
            const prev = seq[i - 1];
            const nearby = semis.filter((s) => Math.abs(s - prev) <= maxLeap && (s !== prev || i === length - 1));
            seq[i] = pickWeighted(nearby.length ? nearby : semis, 'pitch', itemStats, { rng });
        }
        if (!previousTarget || previousTarget.length !== length || seq.some((v, i) => v !== previousTarget[i])) return seq;
    }
    return Array.from({ length }, (_, i) => semis[i % semis.length]);
}

export function generateChordTarget(chords, { previousTarget = null, itemStats = {}, rng = Math.random } = {}) {
    const prev = previousTarget?.length === 1 ? previousTarget[0] : null;
    return [pickWeighted(chords, 'chord', itemStats, { exclude: prev, rng })];
}

export function getLocalDateKey(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function getPreviousDateKey(dateKey) {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d - 1));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function getDailyNumber(dateKey) {
    const [y, m, d] = dateKey.split('-').map(Number);
    return Math.max(1, Math.floor((Date.UTC(y, m - 1, d) - DAILY_EPOCH_UTC) / 86_400_000) + 1);
}

/**
 * Deterministic multi-skill Daily 5:
 * Round 1 Major · Round 2 Minor · Round 3 All 12 · Round 4 Chord · Round 5 2-Note Melody
 */
export function buildDailyChallenge(dateKey) {
    const dailyNumber = getDailyNumber(dateKey);
    const rng = createSeededRng(hashString(`pull-daily-v2:${dateKey}`));
    const keyCenterId = KEY_CENTERS[(rng() * KEY_CENTERS.length) | 0].id;
    const oct = () => [-1, 0, 1][(rng() * 3) | 0];
    const rounds = [
        { kind: 'pitch', label: 'Major Gravity', semis: MAJOR_SEMIS, target: generatePitchTarget(MAJOR_SEMIS, 1, { rng }), keyCenterId, octave: 0 },
        { kind: 'pitch', label: 'Minor Gravity', semis: MINOR_SEMIS, target: generatePitchTarget(MINOR_SEMIS, 1, { rng }), keyCenterId, octave: oct() },
        { kind: 'chromatic', label: 'All 12 Chromatic', semis: ALL12_SEMIS, target: generatePitchTarget(ALL12_SEMIS, 1, { rng }), keyCenterId, octave: 0 },
        { kind: 'chord', label: 'Chord Color', chords: STAGE_BY_ID[7].chords, target: generateChordTarget(STAGE_BY_ID[7].chords, { rng }), keyCenterId, octave: 0 },
        { kind: 'melody', label: '2-Note Melody', semis: MAJOR_SEMIS, target: generatePitchTarget(MAJOR_SEMIS, 2, { maxLeap: 7, rng }), keyCenterId, octave: 0 },
    ];
    return { dailyNumber, dateKey, keyCenterId, rounds };
}

export function summarizeSet(results, stageId, progress) {
    const totalPoints = results.reduce((s, r) => s + r.points, 0);
    const maxPoints = SET_LENGTH * 3;
    const accuracy = totalPoints / maxPoints;
    const firstTryCount = results.filter((r) => r.solved && r.triesUsed === 1).length;
    const unlock = !progress.allUnlockedOverride && stageId === progress.unlockedStage && stageId < STAGES.length && accuracy >= UNLOCK_THRESHOLD;
    const newlyUnlockedStage = unlock ? stageId + 1 : null;
    const nextTimbreId = newlyUnlockedStage ? STAGE_BY_ID[newlyUnlockedStage]?.unlockTimbre : null;
    const newlyUnlockedTimbre = nextTimbreId ? TIMBRES.find((t) => t.id === nextTimbreId) || null : null;

    const misses = new Map();
    for (const r of results) {
        if (!r.solved || r.triesUsed >= 3) {
            for (const v of r.target) misses.set(`${r.kind}:${v}`, (misses.get(`${r.kind}:${v}`) || 0) + 1);
        }
    }
    const weakest = [...misses.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([k]) => {
            const [kind, val] = k.split(':');
            return { kind, val: kind === 'chord' ? val : Number(val) };
        });

    const headline = accuracy === 1 ? 'Flawless ear!' : accuracy >= 0.8 ? 'Right in the zone!' : accuracy >= 0.53 ? 'Getting sharper!' : 'Warming up the ear';
    const recommendation = newlyUnlockedStage
        ? `Cleared ${Math.round(accuracy * 100)}% — Stage ${newlyUnlockedStage} is open!`
        : stageId < STAGES.length && accuracy >= UNLOCK_THRESHOLD
          ? `Sharp! Try Stage ${stageId + 1} next for a bigger stretch.`
          : accuracy < 0.6
            ? 'Hit Home (H) first, or tap Broken on chords to hear every layer.'
            : stageId === STAGES.length && accuracy >= 0.8
              ? 'Master level! Turn on Mix Voices, Shift Key, and Multi-Octave to bullet-proof your ear.'
              : 'Missed items will resurface automatically until they lock in.';

    return { totalPoints, maxPoints, accuracy, firstTryCount, newlyUnlockedStage, newlyUnlockedTimbre, weakest, headline, recommendation };
}

export function formatDailyShareText(dailyNumber, results, totalPoints, maxPoints = 15) {
    const squares = results.map((r) => (!r.solved ? '⬛' : r.triesUsed === 1 ? '🟩' : r.triesUsed === 2 ? '🟨' : '🟧')).join('');
    return `PULL Daily #${dailyNumber}  ${totalPoints}/${maxPoints}\n${squares}\nHear Home. Feel Gravity.`;
}

export const getTimbreAvailability = (unlockedStage, allUnlocked = false) =>
    TIMBRES.map((t) => ({ ...t, unlocked: allUnlocked || t.unlockStage <= unlockedStage }));
