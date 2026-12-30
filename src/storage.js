/**
 * PULL — Compact validated localStorage persistence with legacy migration
 * and bounded per-item mastery stats for adaptive weak-spot drilling.
 */

import { LABEL_MODES, STAGES, TIMBRE_BY_ID } from './config.js';

export const STORAGE_KEY = 'pull.v1';

const VALID_MODES = new Set(['play', 'daily', 'jam']);
const VALID_LABELS = new Set(LABEL_MODES);
const VALID_JAM = new Set(['diatonic', 'penta', 'all12', 'chords']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ITEM_KEY_RE = /^(s(?:[0-9]|1[01])|c_(?:maj|min|sus4|dim|aug|maj7|7|min7))$/;

const emptyStageStat = () => ({ rounds: 0, solved: 0, firstTry: 0, points: 0, bestSet: 0 });
const clampInt = (v, min, max, fb) => {
    const n = typeof v === 'number' ? v : parseInt(String(v), 10);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : fb;
};

export function createDefaultProgress() {
    const stageStats = {};
    for (const s of STAGES) stageStats[s.id] = emptyStageStat();
    return {
        version: 2,
        currentMode: 'play',
        currentStage: 1,
        unlockedStage: 1,
        allUnlockedOverride: false,
        labelMode: 'steps',
        timbre: 'marimba',
        autoHome: true,
        autoResolve: true,
        moveKey: false,
        multiOctave: false,
        muted: false,
        jamScale: 'diatonic',
        totalXp: 0,
        streak: 0,
        bestStreak: 0,
        dailyStreak: 0,
        lastDailyDate: null,
        dailyHistory: {},
        stageStats,
        itemStats: {},
        seenWelcome: false,
    };
}

export function sanitizeProgress(raw) {
    const base = createDefaultProgress();
    if (!raw || typeof raw !== 'object') return base;

    base.currentMode = VALID_MODES.has(raw.currentMode) ? raw.currentMode : 'play';
    base.unlockedStage = clampInt(raw.unlockedStage, 1, STAGES.length, 1);
    base.allUnlockedOverride = Boolean(raw.allUnlockedOverride);
    base.currentStage = clampInt(raw.currentStage, 1, base.allUnlockedOverride ? STAGES.length : base.unlockedStage, 1);
    base.labelMode = VALID_LABELS.has(raw.labelMode) ? raw.labelMode : 'steps';

    const tDef = raw.timbre && TIMBRE_BY_ID[raw.timbre];
    base.timbre = tDef && (base.allUnlockedOverride || tDef.unlockStage <= base.unlockedStage) ? raw.timbre : 'marimba';

    base.autoHome = raw.autoHome !== false;
    base.autoResolve = raw.autoResolve !== false;
    base.moveKey = Boolean(raw.moveKey);
    base.multiOctave = Boolean(raw.multiOctave);
    base.muted = Boolean(raw.muted);
    base.jamScale = VALID_JAM.has(raw.jamScale) ? raw.jamScale : raw.jamPentatonic ? 'penta' : 'diatonic';
    base.totalXp = clampInt(raw.totalXp, 0, 1e8, 0);
    base.streak = clampInt(raw.streak, 0, 1e6, 0);
    base.bestStreak = clampInt(raw.bestStreak, 0, 1e6, 0);
    base.dailyStreak = clampInt(raw.dailyStreak, 0, 1e5, 0);
    base.lastDailyDate = typeof raw.lastDailyDate === 'string' && DATE_RE.test(raw.lastDailyDate) ? raw.lastDailyDate : null;
    base.seenWelcome = Boolean(raw.seenWelcome);

    if (raw.stageStats && typeof raw.stageStats === 'object') {
        for (const s of STAGES) {
            const st = raw.stageStats[s.id];
            if (!st || typeof st !== 'object') continue;
            base.stageStats[s.id] = {
                rounds: clampInt(st.rounds, 0, 1e7, 0),
                solved: clampInt(st.solved, 0, 1e7, 0),
                firstTry: clampInt(st.firstTry, 0, 1e7, 0),
                points: clampInt(st.points, 0, 1e8, 0),
                bestSet: clampInt(st.bestSet, 0, 15, 0),
            };
        }
    }

    if (raw.itemStats && typeof raw.itemStats === 'object') {
        for (const [k, v] of Object.entries(raw.itemStats)) {
            if (!ITEM_KEY_RE.test(k) || !v || typeof v !== 'object') continue;
            base.itemStats[k] = {
                hits: clampInt(v.hits, 0, 1e6, 0),
                misses: clampInt(v.misses, 0, 1e6, 0),
            };
        }
    }

    if (raw.dailyHistory && typeof raw.dailyHistory === 'object') {
        for (const k of Object.keys(raw.dailyHistory).filter((d) => DATE_RE.test(d)).sort().slice(-90)) {
            const e = raw.dailyHistory[k];
            if (!e || typeof e !== 'object') continue;
            base.dailyHistory[k] = {
                dailyNumber: clampInt(e.dailyNumber, 1, 1e5, 1),
                score: clampInt(e.score, 0, 15, 0),
                results: Array.isArray(e.results)
                    ? e.results.slice(0, 5).map((r) => ({
                          points: clampInt(r?.points, 0, 3, 0),
                          triesUsed: clampInt(r?.triesUsed, 1, 3, 3),
                          solved: Boolean(r?.solved),
                      }))
                    : [],
            };
        }
    }
    return base;
}

export function loadProgress(storage = typeof window !== 'undefined' ? window.localStorage : null) {
    if (!storage) return createDefaultProgress();
    try {
        const saved = storage.getItem(STORAGE_KEY);
        if (saved) return sanitizeProgress(JSON.parse(saved));

        const legacyScore = storage.getItem('earTrainerScore');
        const legacyLevel = storage.getItem('earTrainerLevel');
        if (legacyScore !== null || legacyLevel !== null) {
            const m = createDefaultProgress();
            const pts = clampInt(legacyScore, 0, 1e4, 0);
            const lvl = clampInt(legacyLevel, 1, 3, 1);
            if (pts > 0) {
                m.totalXp = pts * 10;
                Object.assign(m.stageStats[1], { solved: pts, rounds: pts, points: pts * 3 });
            }
            if (lvl > 1) m.unlockedStage = Math.min(STAGES.length, lvl + 2);
            m.seenWelcome = true;
            saveProgress(m, storage);
            return m;
        }
    } catch {}
    return createDefaultProgress();
}

export function saveProgress(progress, storage = typeof window !== 'undefined' ? window.localStorage : null) {
    if (!storage) return false;
    try {
        storage.setItem(STORAGE_KEY, JSON.stringify(sanitizeProgress(progress)));
        return true;
    } catch {
        return false;
    }
}
