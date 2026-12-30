/**
 * PULL — Unified Ear-Training Controller.
 * Pooled persistent DOM nodes for 7 diatonic/minor bars, 5 chromatic ebony keys,
 * 8 chord quality pads, 8 stage pills, and 6 voice cards (including Mix Voices).
 * Zero DOM rebuilds during playback, WAAPI shake, and on-demand DPR Canvas field.
 */

import {
    ALL12_SEMIS,
    CHORDS,
    CHORD_BY_ID,
    MAJOR_SEMIS,
    MAX_TRIES,
    MINOR_SEMIS,
    PENTA_SEMIS,
    SET_LENGTH,
    STAGES,
    STAGE_BY_ID,
    TIMBRES,
    TIMBRE_BY_ID,
    TONE_BY_SEMI,
} from './config.js';
import { createAudioEngine } from './audio.js';
import { createDefaultProgress, loadProgress, saveProgress } from './storage.js';
import {
    buildDailyChallenge,
    chooseKeyCenterId,
    chooseOctaveShift,
    comboMultiplier,
    evaluateChordGuess,
    evaluatePitchGuess,
    formatDailyShareText,
    formatToneAria,
    formatToneInsight,
    formatToneLabel,
    generateChordTarget,
    generatePitchTarget,
    getLocalDateKey,
    getPreviousDateKey,
    getTimbreAvailability,
    itemKeyOf,
    pointsForTry,
    summarizeSet,
} from './state.js';
import { createGravityCanvas } from './canvas.js';

const ACC_SEMIS = [
    { semi: 1, left: '14.285%' },
    { semi: 3, left: '28.571%' },
    { semi: 6, left: '57.143%' },
    { semi: 8, left: '71.429%' },
    { semi: 10, left: '85.714%' },
];
const ACC_KBD_MAP = { q: 1, w: 3, t: 6, y: 8, u: 10 };
const WHITE_NOTE_MAP = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

const $ = (id) => document.getElementById(id);
const el = {
    modeTabs: [...document.querySelectorAll('[data-mode]')],
    jamTabs: [...document.querySelectorAll('[data-jam]')],
    labelTabs: [...document.querySelectorAll('[data-label]')],
    muteBtn: $('mute-btn'),
    settingsBtn: $('settings-btn'),
    closeSettingsBtn: $('close-settings-btn'),
    backdrop: $('settings-backdrop'),
    timbreGrid: $('timbre-grid'),
    optAutoHome: $('opt-auto-home'),
    optAutoResolve: $('opt-auto-resolve'),
    optMoveKey: $('opt-move-key'),
    optMultiOctave: $('opt-multi-octave'),
    unlockAllBtn: $('unlock-all-btn'),
    resetBtn: $('reset-btn'),
    stageStrip: $('stage-strip'),
    dailyMeta: $('daily-meta'),
    dailyNum: $('daily-num'),
    dailyKey: $('daily-key'),
    jamMeta: $('jam-meta'),
    telemetry: $('telemetry'),
    streakLbl: $('streak-lbl'),
    streakVal: $('streak-val'),
    comboChip: $('combo-chip'),
    xpVal: $('xp-val'),
    deckHead: $('deck-head'),
    slots: [...document.querySelectorAll('#set-track .slot')],
    triesWrap: $('tries-wrap'),
    pips: [...document.querySelectorAll('#tries-wrap .pip')],
    stageView: $('stage-view'),
    canvas: $('gravity-canvas'),
    status: $('status-line'),
    insight: $('insight-line'),
    primaryBtn: $('primary-btn'),
    primaryIcon: $('primary-icon'),
    primaryLabel: $('primary-label'),
    helperBtn: $('helper-btn'),
    helperDot: $('helper-dot'),
    helperLabel: $('helper-label'),
    recapView: $('recap-view'),
    recapKicker: $('recap-kicker'),
    recapTitle: $('recap-title'),
    recapScore: $('recap-score'),
    recapAcc: $('recap-acc'),
    recapFirst: $('recap-first'),
    recapSquares: $('recap-squares'),
    recapUnlock: $('recap-unlock'),
    recapCoach: $('recap-coach'),
    recapNextBtn: $('recap-next-btn'),
    recapRetryBtn: $('recap-retry-btn'),
    recapShareBtn: $('recap-share-btn'),
    keysWell: $('keys-well'),
    keysRow: $('keys-row'),
    accRow: $('acc-row'),
    chordGrid: $('chord-grid'),
    soundChip: $('sound-chip'),
    soundChipLabel: $('sound-chip-label'),
    kbdHint: $('kbd-hint'),
    toast: $('toast'),
};

const volWaves = el.muteBtn.querySelectorAll('.vol-wave');
const volMute = el.muteBtn.querySelector('.vol-mute');
const rootStyle = document.documentElement.style;
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let progress = loadProgress();
const audio = createAudioEngine({ initialTimbre: progress.timbre, initialMuted: progress.muted });

const s = {
    phase: 'idle',
    kind: 'pitch', // 'pitch' | 'chromatic' | 'chord' | 'melody'
    roundIndex: 0,
    setResults: [],
    target: [], // semitones[] OR [chordId]
    guessProgress: [],
    triesLeft: MAX_TRIES,
    wrongMarks: [],
    revealed: false,
    activeSemis: STAGES[0].semis,
    activeChords: CHORDS.map((c) => c.id),
    keyCenterId: 'C',
    octaveShift: 0,
    lastTarget: null,
    consecutiveMisses: 0,
    daily: null,
    activeSlotIdx: -1,
    activeChordStep: -1,
    homePulse: false,
    lastJamSemi: null,
    lastJamChord: null,
    dragPointer: null,
    resetArmed: false,
    toastTimer: 0,
    haloColor: 'rgba(11, 107, 100, 0.16)',
};

const stageEls = [];
const whiteEls = []; // 7 slots representing scale degrees 0..6
const accEls = [];   // 5 chromatic ebony buttons
const chordEls = []; // 8 chord quality pads
const timbreEls = [];

function buildPooledControls() {
    const sf = document.createDocumentFragment();
    for (const st of STAGES) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'stage-pill';
        b.dataset.stage = String(st.id);
        sf.appendChild(b);
        stageEls.push(b);
    }
    el.stageStrip.appendChild(sf);

    const wf = document.createDocumentFragment();
    for (let i = 0; i < 7; i++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = i === 0 ? 'pitch-key is-home' : 'pitch-key';
        b.innerHTML = `<span class="key-main"><span class="key-lbl"></span><span class="key-feel"></span>${i === 0 ? '<span class="key-dot" aria-hidden="true"></span>' : ''}</span><span class="key-kbd" aria-hidden="true">${i + 1}</span>`;
        wf.appendChild(b);
        whiteEls.push({ btn: b, lbl: b.querySelector('.key-lbl'), feel: b.querySelector('.key-feel') });
    }
    el.keysRow.appendChild(wf);

    const af = document.createDocumentFragment();
    for (const { semi, left } of ACC_SEMIS) {
        const t = TONE_BY_SEMI[semi];
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'acc-key';
        b.dataset.semi = String(semi);
        b.style.left = left;
        b.style.setProperty('--ka', t.accent);
        b.innerHTML = `<span class="acc-lbl"></span><span class="acc-kbd" aria-hidden="true">${t.kbd}</span>`;
        af.appendChild(b);
        accEls.push({ btn: b, lbl: b.querySelector('.acc-lbl'), semi });
    }
    el.accRow.appendChild(af);

    const cf = document.createDocumentFragment();
    for (const c of CHORDS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chord-pad';
        b.dataset.chord = c.id;
        b.style.setProperty('--ka', c.accent);
        b.style.setProperty('--kt', c.tint);
        b.innerHTML = `<strong>${c.label}</strong><small>${c.feel}</small><span class="key-kbd" aria-hidden="true">${c.kbd}</span>`;
        b.setAttribute('aria-label', `${c.name} chord, ${c.feel}`);
        cf.appendChild(b);
        chordEls.push({ btn: b, chord: c });
    }
    el.chordGrid.appendChild(cf);

    const tf = document.createDocumentFragment();
    for (const t of TIMBRES) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'timbre-btn';
        b.dataset.timbre = t.id;
        b.innerHTML = '<strong></strong><small></small>';
        tf.appendChild(b);
        timbreEls.push({ btn: b, title: b.firstChild, sub: b.lastChild, t });
    }
    el.timbreGrid.appendChild(tf);
}

const getStage = () => STAGE_BY_ID[progress.currentStage] || STAGES[0];
const isMinorRound = () => s.activeSemis === MINOR_SEMIS || (s.activeSemis.includes(3) && !s.activeSemis.includes(4) && s.activeSemis.length === 7);

function currentTargetLen() {
    if (s.target.length) return s.target.length;
    if (progress.currentMode === 'daily' && s.daily) return s.daily.rounds[s.roundIndex].target.length;
    const st = getStage();
    return st.id === 8 ? (s.roundIndex >= 3 ? 3 : 2) : st.length;
}

const canvas = createGravityCanvas(el.canvas, audio, () => ({
    mode: progress.currentMode,
    kind: s.kind,
    phase: s.phase,
    target: s.target,
    targetLen: currentTargetLen(),
    targetChord: s.kind === 'chord' ? s.target[0] : null,
    guessProgress: s.guessProgress,
    wrongMarks: s.wrongMarks,
    revealed: s.revealed,
    activeSlotIdx: s.activeSlotIdx,
    activeChordStep: s.activeChordStep,
    homePulse: s.homePulse,
    lastJamSemi: s.lastJamSemi,
    lastJamChord: s.lastJamChord,
    labelMode: progress.labelMode,
    keyCenterId: s.keyCenterId,
    octaveShift: s.octaveShift,
    voiceBadge: progress.timbre === 'mix' && s.phase !== 'idle' ? audio.getRoundVoice() : '',
    haloColor: s.haloColor,
}));

const persist = () => saveProgress(progress);

function setHalo(hex, alpha = 0.16) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    s.haloColor = `rgba(${r}, ${g}, ${b}, ${alpha})`;
    rootStyle.setProperty('--halo', s.haloColor);
}

function showToast(msg) {
    clearTimeout(s.toastTimer);
    el.toast.textContent = msg;
    el.toast.classList.remove('hidden');
    s.toastTimer = setTimeout(() => el.toast.classList.add('hidden'), 2200);
}

function recordItemResult(kind, val, hitFirstTry) {
    const key = itemKeyOf(kind, val);
    const cur = progress.itemStats[key] || { hits: 0, misses: 0 };
    if (hitFirstTry) cur.hits += 1;
    else cur.misses += 1;
    progress.itemStats[key] = cur;
}

function cancelActive() {
    audio.cancelPlayback();
    s.activeSlotIdx = -1;
    s.activeChordStep = -1;
    s.homePulse = false;
    for (const k of whiteEls) k.btn.classList.remove('is-pressed', 'is-home-pulse', 'is-correct', 'is-wrong', 'is-revealed');
    for (const a of accEls) a.btn.classList.remove('is-pressed', 'is-correct', 'is-wrong', 'is-revealed');
    for (const c of chordEls) c.btn.classList.remove('is-pressed', 'is-correct', 'is-wrong', 'is-revealed');
}

function findPadByVal(kind, val) {
    if (kind === 'chord') return chordEls.find((c) => c.chord.id === val)?.btn || null;
    const acc = accEls.find((a) => a.semi === val);
    if (acc && s.kind === 'chromatic') return acc.btn;
    return whiteEls.find((w) => Number(w.btn.dataset.semi) === val && !w.btn.classList.contains('hidden'))?.btn || null;
}

function flashPad(kind, val, cls, ms = 260) {
    const b = findPadByVal(kind, val);
    if (!b) return;
    b.classList.add(cls);
    if (cls === 'is-wrong' && !REDUCED_MOTION && b.animate) {
        const base = b.classList.contains('acc-key') ? 'translateX(-50%) ' : '';
        b.animate(
            [
                { transform: `${base}translateX(0)` },
                { transform: `${base}translateX(-4px)` },
                { transform: `${base}translateX(4px)` },
                { transform: `${base}translateX(0)` },
            ],
            { duration: 240, easing: 'ease-out' }
        );
    }
    setTimeout(() => b.classList.remove(cls), ms);
}

function setFeedback(text, tone = '', insight = null) {
    el.status.textContent = text;
    el.status.className = tone ? `status is-${tone}` : 'status';
    if (insight !== null) el.insight.textContent = insight;
}

/* --- Zero-thrash UI sync --- */
function syncMute() {
    el.muteBtn.setAttribute('aria-pressed', String(progress.muted));
    el.muteBtn.setAttribute('aria-label', progress.muted ? 'Unmute sound' : 'Mute sound');
    volWaves.forEach((p) => p.classList.toggle('hidden', progress.muted));
    volMute.classList.toggle('hidden', !progress.muted);
}

function syncModeTabs() {
    const m = progress.currentMode;
    for (const b of el.modeTabs) {
        const on = b.dataset.mode === m;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', String(on));
    }
    el.stageStrip.classList.toggle('hidden', m !== 'play');
    el.dailyMeta.classList.toggle('hidden', m !== 'daily');
    el.jamMeta.classList.toggle('hidden', m !== 'jam');
    el.telemetry.classList.toggle('hidden', m === 'jam');
}

function syncStages() {
    for (let i = 0; i < STAGES.length; i++) {
        const st = STAGES[i];
        const b = stageEls[i];
        const unlocked = progress.allUnlockedOverride || st.id <= progress.unlockedStage;
        const active = st.id === progress.currentStage;
        const cleared = (progress.stageStats[st.id]?.bestSet || 0) >= 12;
        b.classList.toggle('is-active', active);
        b.classList.toggle('is-cleared', cleared && !active);
        b.classList.toggle('is-locked', !unlocked);
        b.setAttribute('aria-pressed', String(active));
        b.textContent = `${!unlocked ? '🔒 ' : cleared && !active ? '✓ ' : ''}${st.short}`;
    }
    if (progress.currentStage === 1) {
        el.stageStrip.scrollLeft = 0;
    } else {
        stageEls[progress.currentStage - 1]?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    }
}

function syncTelemetry() {
    const isDaily = progress.currentMode === 'daily';
    el.streakLbl.textContent = isDaily ? 'Daily' : 'Streak';
    el.streakVal.textContent = String(isDaily ? progress.dailyStreak : progress.streak);
    el.xpVal.textContent = String(progress.totalXp);
    const mult = comboMultiplier(progress.streak);
    const showCombo = !isDaily && mult > 1;
    el.comboChip.classList.toggle('hidden', !showCombo);
    if (showCombo) el.comboChip.textContent = `×${mult}`;
    if (s.daily) {
        el.dailyNum.textContent = `Daily #${s.daily.dailyNumber}`;
        el.dailyKey.textContent = `Key: ${s.daily.keyCenterId}`;
    }
}

function syncDeckHead() {
    const jam = progress.currentMode === 'jam';
    el.deckHead.classList.toggle('hidden', jam);
    if (jam) return;
    for (let i = 0; i < SET_LENGTH; i++) {
        const r = s.setResults[i];
        el.slots[i].className = r
            ? `slot ${!r.solved ? 'is-miss' : r.triesUsed === 1 ? 'is-perfect' : r.triesUsed === 2 ? 'is-good' : 'is-ok'}`
            : i === s.roundIndex && s.phase !== 'recap'
              ? 'slot is-current'
              : 'slot';
    }
    for (let i = 0; i < MAX_TRIES; i++) el.pips[i].classList.toggle('is-spent', i >= s.triesLeft);
    el.triesWrap.setAttribute('aria-label', `${s.triesLeft} of ${MAX_TRIES} tries left`);
}

function syncInputSurface() {
    const isChord = s.kind === 'chord';
    const isChrom = s.kind === 'chromatic';
    el.keysWell.classList.toggle('is-chromatic', isChrom);
    el.keysWell.classList.toggle('is-jam', progress.currentMode === 'jam');
    el.keysRow.classList.toggle('hidden', isChord);
    el.accRow.classList.toggle('hidden', !isChrom);
    el.chordGrid.classList.toggle('hidden', !isChord);

    if (isChord) {
        el.kbdHint.innerHTML = '<kbd>Space</kbd> listen &nbsp;·&nbsp; <kbd>H</kbd> broken chord &nbsp;·&nbsp; <kbd>1–8</kbd> chords';
        return;
    }

    const whiteSemis = isChrom ? MAJOR_SEMIS : s.activeSemis;
    el.keysRow.style.setProperty('--key-count', String(whiteSemis.length));
    el.keysRow.dataset.count = String(whiteSemis.length);
    const twoPad = whiteSemis.length <= 2;

    for (let i = 0; i < 7; i++) {
        const slot = whiteEls[i];
        const show = i < whiteSemis.length;
        slot.btn.classList.toggle('hidden', !show);
        if (!show) continue;
        const semi = whiteSemis[i];
        const info = TONE_BY_SEMI[semi];
        slot.btn.dataset.semi = String(semi);
        slot.btn.style.setProperty('--ka', info.accent);
        slot.btn.style.setProperty('--kt', info.tint);
        slot.btn.style.setProperty('--kh', `${twoPad ? (semi === 0 ? 68 : 94) : info.h}%`);
        slot.lbl.textContent = formatToneLabel(semi, progress.labelMode, s.keyCenterId);
        slot.feel.textContent = info.feel;
        slot.btn.setAttribute('aria-label', formatToneAria(semi, progress.labelMode, s.keyCenterId));
    }

    if (isChrom) {
        for (const a of accEls) {
            a.lbl.textContent = formatToneLabel(a.semi, progress.labelMode, s.keyCenterId);
            a.btn.setAttribute('aria-label', formatToneAria(a.semi, progress.labelMode, s.keyCenterId));
        }
        el.kbdHint.innerHTML = '<kbd>Space</kbd> listen &nbsp;·&nbsp; <kbd>H</kbd> home &nbsp;·&nbsp; <kbd>1–7</kbd> white &nbsp;·&nbsp; <kbd>Q W T Y U</kbd> ♭/♯';
    } else {
        el.kbdHint.innerHTML = '<kbd>Space</kbd> listen &nbsp;·&nbsp; <kbd>H</kbd> home &nbsp;·&nbsp; <kbd>1–7</kbd> / <kbd>C–B</kbd> play';
    }
}

function syncPrimary() {
    const jam = progress.currentMode === 'jam';
    const isChord = s.kind === 'chord';
    el.primaryBtn.classList.toggle('hidden', jam);
    el.primaryBtn.parentElement.classList.toggle('is-jam', jam);

    el.helperLabel.textContent = isChord ? 'Broken' : 'Home';
    el.helperDot.classList.toggle('hidden', isChord);
    el.helperBtn.title = isChord ? 'Hear chord notes one by one (H)' : 'Play Home reference tone (H)';
    el.helperBtn.classList.toggle('hidden', isChord && s.phase === 'idle');

    if (jam) return;
    const n = s.roundIndex + 1;
    if (s.phase === 'idle') {
        el.primaryBtn.disabled = false;
        el.primaryIcon.textContent = '▶';
        el.primaryLabel.textContent = `Start Round ${n}`;
    } else if (s.phase === 'playing') {
        el.primaryBtn.disabled = true;
        el.primaryIcon.textContent = '♪';
        el.primaryLabel.textContent = 'Listening…';
    } else if (s.phase === 'guessing') {
        el.primaryBtn.disabled = false;
        el.primaryIcon.textContent = '↻';
        el.primaryLabel.textContent = isChord ? 'Replay Chord' : s.target.length > 1 ? 'Replay Phrase' : 'Replay Sound';
    } else {
        el.primaryBtn.disabled = false;
        el.primaryIcon.textContent = '→';
        el.primaryLabel.textContent = n >= SET_LENGTH ? 'See Set Recap' : `Next Round (${n + 1}/${SET_LENGTH})`;
    }
}

function syncFooter() {
    for (const b of el.labelTabs) {
        const on = b.dataset.label === progress.labelMode;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', String(on));
    }
    el.soundChipLabel.textContent = (TIMBRE_BY_ID[progress.timbre] || TIMBRES[0]).label;
    for (const b of el.jamTabs) {
        const on = b.dataset.jam === progress.jamScale;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', String(on));
    }
}

function syncAll() {
    syncMute();
    syncModeTabs();
    syncStages();
    syncTelemetry();
    syncDeckHead();
    syncFooter();
    const recap = s.phase === 'recap' && progress.currentMode !== 'jam';
    el.stageView.classList.toggle('hidden', recap);
    el.recapView.classList.toggle('hidden', !recap);
    syncInputSurface();
    syncPrimary();
    if (!recap) {
        canvas.resize();
        canvas.render();
    }
}

/* --- Modes --- */
function enterPlay() {
    cancelActive();
    progress.currentMode = 'play';
    const st = getStage();
    s.kind = st.kind;
    s.activeSemis = st.semis || MAJOR_SEMIS;
    s.activeChords = st.chords || CHORDS.map((c) => c.id);
    s.keyCenterId = 'C';
    s.octaveShift = 0;
    s.roundIndex = 0;
    s.setResults = [];
    s.consecutiveMisses = 0;
    s.phase = 'idle';
    s.target = [];
    s.guessProgress = [];
    s.wrongMarks = [];
    s.revealed = false;
    s.triesLeft = MAX_TRIES;
    setHalo('#0B6B64', 0.14);
    canvas.resetSprings();
    setFeedback(
        progress.seenWelcome ? `Stage ${st.id}: ${st.name}. Ready when you are.` : 'Hear Home, then spot which bar floated away.',
        '',
        st.desc
    );
    persist();
    syncAll();
}

function enterDaily() {
    cancelActive();
    progress.currentMode = 'daily';
    const todayKey = getLocalDateKey();
    s.daily = buildDailyChallenge(todayKey);
    s.keyCenterId = s.daily.keyCenterId;
    s.octaveShift = 0;
    const saved = progress.dailyHistory[todayKey];
    if (saved && saved.results.length === SET_LENGTH) {
        s.setResults = saved.results.map((r, i) => ({
            ...r,
            kind: s.daily.rounds[i].kind,
            target: s.daily.rounds[i].target,
        }));
        s.kind = 'chromatic';
        s.activeSemis = ALL12_SEMIS;
        s.phase = 'recap';
        fillDailyRecap(saved.results, true);
        persist();
        syncAll();
        return;
    }
    const r0 = s.daily.rounds[0];
    s.roundIndex = 0;
    s.setResults = [];
    s.consecutiveMisses = 0;
    s.kind = r0.kind;
    s.activeSemis = r0.semis || MAJOR_SEMIS;
    s.phase = 'idle';
    s.target = [];
    s.guessProgress = [];
    s.wrongMarks = [];
    s.revealed = false;
    s.triesLeft = MAX_TRIES;
    setHalo('#0B6B64', 0.14);
    canvas.resetSprings();
    setFeedback(`Daily #${s.daily.dailyNumber} — Major, Minor, All 12, Chord & Melody.`, '', `Same puzzle worldwide today · Key of ${s.keyCenterId}`);
    persist();
    syncAll();
}

function enterJam() {
    cancelActive();
    progress.currentMode = 'jam';
    s.phase = 'jam';
    s.keyCenterId = 'C';
    s.octaveShift = 0;
    s.lastJamSemi = null;
    s.lastJamChord = null;
    s.target = [];
    s.guessProgress = [];
    s.wrongMarks = [];
    s.revealed = false;

    if (progress.jamScale === 'chords') {
        s.kind = 'chord';
        setFeedback('Chord Lab — tap any color to compare.', '', 'Listen for bright 3 vs minor ♭3, floating sus4, and shimmering 7ths.');
    } else if (progress.jamScale === 'all12') {
        s.kind = 'chromatic';
        s.activeSemis = ALL12_SEMIS;
        setFeedback('All 12 Notes — hear every color against Home.', '', 'Use white & dark keys (or Q W T Y U) to feel tension and release.');
    } else if (progress.jamScale === 'penta') {
        s.kind = 'pitch';
        s.activeSemis = PENTA_SEMIS;
        setFeedback('Pentatonic Jam — literally no harsh notes.', '', 'Slide across the bars to improvise instantly.');
    } else {
        s.kind = 'pitch';
        s.activeSemis = MAJOR_SEMIS;
        setFeedback('Free Play — explore every sound at your pace.', '', 'Tap Home anytime, then feel each bar pull back.');
    }
    setHalo('#0B6B64', 0.14);
    persist();
    syncAll();
}

/* --- Gameplay --- */
async function startRound() {
    audio.ensureContext();
    progress.seenWelcome = true;
    cancelActive();
    audio.pickRoundVoice();
    const myToken = audio.getToken();

    let fullHome = s.roundIndex === 0;
    if (progress.currentMode === 'daily') {
        s.daily ||= buildDailyChallenge(getLocalDateKey());
        const cfg = s.daily.rounds[s.roundIndex];
        s.kind = cfg.kind;
        s.target = [...cfg.target];
        s.activeSemis = cfg.semis || MAJOR_SEMIS;
        s.keyCenterId = cfg.keyCenterId;
        s.octaveShift = cfg.octave || 0;
    } else {
        const st = getStage();
        s.kind = st.kind;
        if (s.roundIndex === 0 || progress.moveKey) s.keyCenterId = chooseKeyCenterId(progress.moveKey);
        s.octaveShift = chooseOctaveShift(progress.multiOctave);
        if (st.kind === 'chord') {
            s.target = generateChordTarget(st.chords, { previousTarget: s.lastTarget, itemStats: progress.itemStats });
        } else {
            const len = st.id === 8 ? (s.roundIndex >= 3 ? 3 : 2) : st.length;
            s.activeSemis = st.semis;
            s.target = generatePitchTarget(st.semis, len, {
                maxLeap: st.maxLeap,
                previousTarget: s.lastTarget,
                itemStats: progress.itemStats,
            });
        }
        s.lastTarget = [...s.target];
        if (s.consecutiveMisses >= 2) fullHome = true;
    }

    s.guessProgress = [];
    s.wrongMarks = [];
    s.revealed = false;
    s.triesLeft = MAX_TRIES;
    s.phase = 'playing';
    canvas.resetSprings();
    syncInputSurface();
    syncDeckHead();
    syncPrimary();
    syncTelemetry();
    setHalo('#A85D0A', 0.18);

    if (s.kind === 'chord') {
        setFeedback('Listen to this chord color…', 'listen', 'Bright, moody, floating, tense, or shimmering?');
        canvas.render();
        const ok = await audio.playChord(s.target[0], s.keyCenterId, { octave: s.octaveShift, myToken });
        if (!ok || myToken !== audio.getToken()) return;
        s.phase = 'guessing';
        setFeedback('Which chord color was that?', '', 'Tap any pad to compare — or Replay Chord.');
        syncPrimary();
        canvas.render();
        return;
    }

    const includeHome = progress.autoHome || fullHome;
    setFeedback(
        includeHome ? 'Listen to Home…' : 'Listen closely…',
        'listen',
        s.target.length > 1 ? `Catch all ${s.target.length} notes in order` : 'Feel how far it floats from Home'
    );
    canvas.render();

    const ok = await audio.playSequence(s.target, {
        keyId: s.keyCenterId,
        octave: s.octaveShift,
        minor: isMinorRound(),
        includeHome,
        fullHome,
        noteMs: s.target.length > 1 ? 470 : 560,
        gapMs: 175,
        myToken,
        onHomeStart: () => {
            s.homePulse = true;
            setHalo('#0B6B64', 0.2);
            flashPad('pitch', 0, 'is-home-pulse', 480);
            canvas.pulseHome();
        },
        onHomeEnd: () => {
            s.homePulse = false;
            if (myToken === audio.getToken()) setFeedback('Now the mystery sound…', 'listen', null);
        },
        onNoteStart: (i) => {
            s.activeSlotIdx = i;
            setHalo('#A85D0A', 0.22);
            canvas.pulseSlot(i, s.target.length, null, '#A85D0A');
        },
        onNoteEnd: () => {
            s.activeSlotIdx = -1;
            canvas.render();
        },
    });

    if (!ok || myToken !== audio.getToken()) return;
    s.phase = 'guessing';
    setFeedback(
        s.target.length > 1 ? `Your turn — tap ${s.target.length} bars in order.` : 'Which bar matched that sound?',
        '',
        progress.currentMode === 'daily' ? s.daily.rounds[s.roundIndex].label : 'Tip: press Home (H) anytime to re-center.'
    );
    syncPrimary();
    canvas.render();
}

async function replayTarget() {
    if (!s.target.length) return;
    audio.ensureContext();
    cancelActive();
    const myToken = audio.getToken();
    const prevPhase = s.phase;
    s.phase = 'playing';
    syncPrimary();
    setFeedback('Replaying…', 'listen', null);
    setHalo('#A85D0A', 0.18);

    const ok = s.kind === 'chord'
        ? await audio.playChord(s.target[0], s.keyCenterId, { octave: s.octaveShift, myToken })
        : await audio.playSequence(s.target, {
              keyId: s.keyCenterId,
              octave: s.octaveShift,
              noteMs: s.target.length > 1 ? 470 : 560,
              gapMs: 175,
              myToken,
              onNoteStart: (i) => {
                  s.activeSlotIdx = i;
                  canvas.pulseSlot(i, s.target.length, null, '#A85D0A');
              },
              onNoteEnd: () => {
                  s.activeSlotIdx = -1;
                  canvas.render();
              },
          });
    if (!ok || myToken !== audio.getToken()) return;
    s.phase = prevPhase === 'won' || prevPhase === 'lost' ? prevPhase : 'guessing';
    if (s.phase === 'guessing') {
        setFeedback(
            s.kind === 'chord' ? 'Which chord color was that?' : s.target.length > 1 ? `Your turn — ${s.target.length - s.guessProgress.length} left.` : 'Which bar matched that sound?',
            '',
            null
        );
    }
    syncPrimary();
    canvas.render();
}

async function handleHelper() {
    audio.ensureContext();
    if (s.kind === 'chord') {
        const id = progress.currentMode === 'jam' ? s.lastJamChord || 'maj' : s.target[0];
        if (!id) return;
        const myToken = audio.getToken();
        if (s.phase === 'guessing') {
            setFeedback('Listening note by note…', 'listen', 'Stacking from bottom to top.');
        }
        await audio.playChord(id, s.keyCenterId, {
            octave: s.octaveShift,
            broken: true,
            myToken,
            onStep: (i) => {
                if (s.revealed || progress.currentMode === 'jam') {
                    s.activeChordStep = i;
                    canvas.render();
                }
            },
        });
        if (myToken === audio.getToken()) {
            s.activeChordStep = -1;
            canvas.render();
        }
        return;
    }

    const myToken = audio.getToken();
    s.homePulse = true;
    setHalo('#0B6B64', 0.22);
    flashPad('pitch', 0, 'is-home-pulse', 430);
    canvas.pulseHome();
    audio.playSemi(0, s.keyCenterId, { octave: s.octaveShift, duration: 0.54, velocity: 0.85 });
    setTimeout(() => {
        if (myToken === audio.getToken()) {
            s.homePulse = false;
            canvas.render();
        }
    }, 430);
}

function handlePitchInput(semi) {
    audio.ensureContext();
    const info = TONE_BY_SEMI[semi];
    flashPad('pitch', semi, 'is-pressed', 170);

    if (progress.currentMode === 'jam' || s.phase !== 'guessing') {
        audio.playSemi(semi, s.keyCenterId, { octave: s.octaveShift, duration: 0.6, velocity: 0.92 });
        if (progress.currentMode === 'jam') {
            s.lastJamSemi = semi;
            setHalo(info.accent, 0.22);
            canvas.triggerJamNote(semi);
            setFeedback(
                `${formatToneLabel(semi, progress.labelMode, s.keyCenterId)} · ${info.feel}`,
                '',
                formatToneInsight(semi, progress.labelMode, s.keyCenterId)
            );
        }
        return;
    }

    const slotIdx = s.guessProgress.length;
    const res = evaluatePitchGuess(s.target[slotIdx], semi);
    audio.playSemi(semi, s.keyCenterId, { octave: s.octaveShift, duration: 0.46, velocity: 0.92 });

    if (res.exact) {
        flashPad('pitch', semi, 'is-correct', 360);
        setHalo('#166534', 0.2);
        s.guessProgress.push(semi);
        s.wrongMarks = s.wrongMarks.filter((m) => m.slotIdx !== slotIdx);
        canvas.pulseSlot(slotIdx, s.target.length, semi, info.accent);
        if (s.guessProgress.length === s.target.length) finishRound(true);
        else {
            setFeedback(`Nice! Match note ${s.guessProgress.length + 1} of ${s.target.length}.`, 'correct', `${s.target.length - s.guessProgress.length} left.`);
            canvas.render();
        }
        return;
    }

    flashPad('pitch', semi, 'is-wrong', 300);
    setHalo(res.closeness === 'far' ? '#991B1B' : '#A85D0A', 0.16);
    s.triesLeft -= 1;
    s.wrongMarks = s.wrongMarks.filter((m) => !(m.slotIdx === slotIdx && m.semi === semi));
    s.wrongMarks.push({ slotIdx, semi, direction: res.direction });
    syncDeckHead();
    if (s.triesLeft <= 0) finishRound(false);
    else {
        setFeedback(res.hint, res.closeness === 'far' ? 'wrong' : 'warm', `Played ${formatToneLabel(semi, progress.labelMode, s.keyCenterId)}. ${s.triesLeft} ${s.triesLeft === 1 ? 'try' : 'tries'} left.`);
        canvas.render();
    }
}

function handleChordInput(chordId) {
    audio.ensureContext();
    const chord = CHORD_BY_ID[chordId];
    if (!chord) return;
    flashPad('chord', chordId, 'is-pressed', 200);
    audio.playChord(chordId, s.keyCenterId, { octave: s.octaveShift, duration: 0.72, velocity: 0.85 });

    if (progress.currentMode === 'jam' || s.phase !== 'guessing') {
        if (progress.currentMode === 'jam') {
            s.lastJamChord = chordId;
            setHalo(chord.accent, 0.22);
            canvas.pulseChordStack(chord.accent);
            setFeedback(`${chord.name} (${chord.label}) · ${chord.feel}`, '', chord.insight);
        }
        return;
    }

    const res = evaluateChordGuess(s.target[0], chordId);
    if (res.exact) {
        flashPad('chord', chordId, 'is-correct', 500);
        setHalo('#166534', 0.22);
        finishRound(true);
        return;
    }
    flashPad('chord', chordId, 'is-wrong', 320);
    setHalo('#A85D0A', 0.18);
    s.triesLeft -= 1;
    syncDeckHead();
    if (s.triesLeft <= 0) finishRound(false);
    else {
        setFeedback(res.hint, 'warm', `You played ${chord.name}. ${s.triesLeft} ${s.triesLeft === 1 ? 'try' : 'tries'} left — tap Broken (H) for clues.`);
        canvas.render();
    }
}

function finishRound(solved) {
    const triesUsed = Math.max(1, Math.min(MAX_TRIES, MAX_TRIES - s.triesLeft + (solved ? 1 : 0)));
    const pts = solved ? pointsForTry(triesUsed) : 0;
    s.revealed = true;
    s.phase = solved ? 'won' : 'lost';
    s.setResults.push({ kind: s.kind, solved, triesUsed, points: pts, target: [...s.target] });

    for (const v of s.target) recordItemResult(s.kind, v, solved && triesUsed === 1);

    if (solved && triesUsed === 1) {
        progress.streak += 1;
        progress.bestStreak = Math.max(progress.bestStreak, progress.streak);
        s.consecutiveMisses = 0;
    } else {
        progress.streak = 0;
        s.consecutiveMisses = solved ? 0 : s.consecutiveMisses + 1;
    }

    const mult = solved ? comboMultiplier(progress.streak) : 1;
    const xp = Math.round(pts * 10 * mult);
    progress.totalXp += xp;

    if (progress.currentMode === 'play') {
        const st = progress.stageStats[progress.currentStage];
        st.rounds += 1;
        st.points += pts;
        if (solved) st.solved += 1;
        if (solved && triesUsed === 1) st.firstTry += 1;
    }

    if (s.kind === 'chord') {
        const chord = CHORD_BY_ID[s.target[0]];
        flashPad('chord', chord.id, solved ? 'is-correct' : 'is-revealed', 1400);
        setHalo(chord.accent, 0.24);
        canvas.pulseChordStack(chord.accent);
        setFeedback(
            solved ? `${triesUsed === 1 ? 'Exact color!' : 'Found it!'} ${chord.name}` : `It was ${chord.name} (${chord.label}).`,
            solved ? 'correct' : 'wrong',
            solved ? `${chord.insight} · +${xp} XP${xp > pts * 10 ? ' (combo!)' : ''}` : chord.insight
        );
    } else {
        for (const semi of s.target) flashPad('pitch', semi, solved ? 'is-correct' : 'is-revealed', 1300);
        const lastSemi = s.target[s.target.length - 1];
        const names = s.target.map((x) => formatToneLabel(x, progress.labelMode, s.keyCenterId)).join(' → ');
        const insight = formatToneInsight(lastSemi, progress.labelMode, s.keyCenterId);
        setHalo(TONE_BY_SEMI[lastSemi].accent, 0.22);
        setFeedback(
            solved ? `${triesUsed === 1 ? 'Locked in!' : 'Found it!'} ${names}` : `It was ${names} — feel it pull Home.`,
            solved ? 'correct' : 'wrong',
            solved ? `${insight} · +${xp} XP${xp > pts * 10 ? ' (combo!)' : ''}` : insight
        );
    }

    persist();
    syncDeckHead();
    syncTelemetry();
    syncPrimary();
    canvas.render();

    if (progress.autoResolve) {
        const myToken = audio.getToken();
        setTimeout(() => {
            if (myToken !== audio.getToken() || (s.phase !== 'won' && s.phase !== 'lost')) return;
            if (s.kind === 'chord') {
                audio.playChord(s.target[0], s.keyCenterId, {
                    octave: s.octaveShift,
                    broken: true,
                    myToken,
                    onStep: (i) => {
                        s.activeChordStep = i;
                        canvas.render();
                    },
                }).then(() => {
                    if (myToken === audio.getToken()) {
                        s.activeChordStep = -1;
                        canvas.render();
                    }
                });
            } else {
                const lastSemi = s.target[s.target.length - 1];
                if (lastSemi !== 0) {
                    canvas.startComet(s.target.length - 1, s.target.length, lastSemi);
                    audio.playResolution(lastSemi, s.keyCenterId, { octave: s.octaveShift, myToken });
                }
            }
        }, 380);
    }
}

function advance() {
    if (s.roundIndex + 1 >= SET_LENGTH) return showRecap();
    s.roundIndex += 1;
    startRound();
}

function renderSquares(results) {
    el.recapSquares.innerHTML = '';
    for (const r of results) {
        const sq = document.createElement('span');
        sq.className = `recap-sq ${!r.solved ? 'is-miss' : r.triesUsed === 1 ? 'is-perfect' : r.triesUsed === 2 ? 'is-good' : 'is-ok'}`;
        sq.textContent = r.solved ? String(r.points) : '✕';
        el.recapSquares.appendChild(sq);
    }
}

function fillDailyRecap(results, already) {
    const total = results.reduce((sum, r) => sum + r.points, 0);
    el.recapKicker.textContent = `Daily #${s.daily.dailyNumber}`;
    el.recapTitle.textContent = already ? 'Already solved today!' : total >= 13 ? 'Sharp daily run!' : 'Daily complete!';
    el.recapScore.textContent = `${total}/15`;
    el.recapAcc.textContent = `${Math.round((total / 15) * 100)}%`;
    el.recapFirst.textContent = `${results.filter((r) => r.solved && r.triesUsed === 1).length}/${SET_LENGTH}`;
    renderSquares(results);
    el.recapUnlock.classList.add('hidden');
    el.recapCoach.textContent = `Daily streak: ${progress.dailyStreak}. Come back tomorrow for 5 fresh challenges across Major, Minor, All 12, Chords & Melody!`;
    el.recapNextBtn.classList.add('hidden');
    el.recapRetryBtn.textContent = 'Go to Play';
    el.recapShareBtn.classList.remove('hidden');
}

function showRecap() {
    cancelActive();
    s.phase = 'recap';
    audio.playSetComplete(s.keyCenterId);
    setHalo('#0B6B64', 0.22);

    if (progress.currentMode === 'daily') {
        const today = s.daily.dateKey;
        if (progress.lastDailyDate !== today) {
            progress.dailyStreak = progress.lastDailyDate === getPreviousDateKey(today) ? progress.dailyStreak + 1 : 1;
            progress.lastDailyDate = today;
        }
        progress.dailyHistory[today] = {
            dailyNumber: s.daily.dailyNumber,
            score: s.setResults.reduce((sum, r) => sum + r.points, 0),
            results: s.setResults.map(({ points, triesUsed, solved }) => ({ points, triesUsed, solved })),
        };
        persist();
        fillDailyRecap(s.setResults, false);
        return syncAll();
    }

    const st = getStage();
    const sum = summarizeSet(s.setResults, st.id, progress);
    progress.stageStats[st.id].bestSet = Math.max(progress.stageStats[st.id].bestSet, sum.totalPoints);
    if (sum.newlyUnlockedStage) {
        progress.unlockedStage = Math.max(progress.unlockedStage, sum.newlyUnlockedStage);
        if (sum.newlyUnlockedTimbre) {
            progress.timbre = sum.newlyUnlockedTimbre.id;
            audio.setTimbre(progress.timbre);
        }
    }
    persist();

    el.recapKicker.textContent = `Stage ${st.id} · ${st.name}`;
    el.recapTitle.textContent = sum.headline;
    el.recapScore.textContent = `${sum.totalPoints}/${sum.maxPoints}`;
    el.recapAcc.textContent = `${Math.round(sum.accuracy * 100)}%`;
    el.recapFirst.textContent = `${sum.firstTryCount}/${SET_LENGTH}`;
    renderSquares(s.setResults);

    el.recapUnlock.classList.toggle('hidden', !sum.newlyUnlockedStage);
    if (sum.newlyUnlockedStage) {
        const next = STAGE_BY_ID[sum.newlyUnlockedStage];
        el.recapUnlock.textContent = `Unlocked Stage ${next.id}: ${next.name}${sum.newlyUnlockedTimbre ? ` + ${sum.newlyUnlockedTimbre.label}` : ''}!`;
    }
    const weakText = sum.weakest.length
        ? ` Drilling next: ${sum.weakest
              .map((w) =>
                  w.kind === 'chord'
                      ? CHORD_BY_ID[w.val]?.name || w.val
                      : `${formatToneLabel(w.val, progress.labelMode, s.keyCenterId)} (${TONE_BY_SEMI[w.val].feel})`
              )
              .join(', ')}.`
        : '';
    el.recapCoach.textContent = `${sum.recommendation}${weakText}`;
    const canNext = st.id < STAGES.length && (progress.allUnlockedOverride || st.id + 1 <= progress.unlockedStage);
    el.recapNextBtn.classList.toggle('hidden', !canNext);
    el.recapNextBtn.textContent = `Try Stage ${st.id + 1}`;
    el.recapRetryBtn.textContent = 'Play Again';
    el.recapShareBtn.classList.add('hidden');
    syncAll();
}

/* --- Settings Sheet --- */
function syncTimbres() {
    const avail = getTimbreAvailability(progress.unlockedStage, progress.allUnlockedOverride);
    for (let i = 0; i < timbreEls.length; i++) {
        const t = avail[i];
        const row = timbreEls[i];
        const on = t.id === progress.timbre;
        row.btn.classList.toggle('is-active', on);
        row.btn.classList.toggle('is-locked', !t.unlocked);
        row.btn.setAttribute('aria-pressed', String(on));
        row.title.textContent = t.unlocked ? t.label : `🔒 ${t.label}`;
        row.sub.textContent = t.unlocked ? t.hint : `Unlocks Stage ${t.unlockStage}`;
    }
}

function openSettings() {
    syncTimbres();
    el.optAutoHome.checked = progress.autoHome;
    el.optAutoResolve.checked = progress.autoResolve;
    el.optMoveKey.checked = progress.moveKey;
    el.optMultiOctave.checked = progress.multiOctave;
    el.unlockAllBtn.textContent = progress.allUnlockedOverride ? 'All stages unlocked ✓' : 'Already know music? Unlock all';
    s.resetArmed = false;
    el.resetBtn.textContent = 'Reset progress';
    el.backdrop.classList.remove('hidden');
    el.settingsBtn.setAttribute('aria-expanded', 'true');
    el.closeSettingsBtn.focus();
}

function closeSettings() {
    el.backdrop.classList.add('hidden');
    el.settingsBtn.setAttribute('aria-expanded', 'false');
    el.settingsBtn.focus();
}

async function copyShare() {
    if (!s.daily) return;
    const txt = formatDailyShareText(s.daily.dailyNumber, s.setResults, s.setResults.reduce((sum, r) => sum + r.points, 0));
    try {
        await navigator.clipboard.writeText(txt);
    } catch {
        const ta = Object.assign(document.createElement('textarea'), { value: txt, readOnly: true });
        ta.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
    }
    showToast('Daily result copied!');
}

/* --- Delegated Events --- */
function bindEvents() {
    for (const tab of el.modeTabs) {
        tab.addEventListener('click', () => {
            const m = tab.dataset.mode;
            if (m === 'play') enterPlay();
            else if (m === 'daily') enterDaily();
            else enterJam();
        });
    }
    for (const tab of el.jamTabs) {
        tab.addEventListener('click', () => {
            progress.jamScale = tab.dataset.jam;
            enterJam();
        });
    }

    el.stageStrip.addEventListener('click', (e) => {
        const btn = e.target.closest('.stage-pill');
        if (!btn) return;
        const id = Number(btn.dataset.stage);
        if (!progress.allUnlockedOverride && id > progress.unlockedStage) {
            return showToast(`Clear ${STAGE_BY_ID[id - 1].name} at 80% first (or unlock all in Settings).`);
        }
        progress.currentStage = id;
        enterPlay();
    });

    el.keysWell.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        const cPad = e.target.closest('.chord-pad');
        if (cPad) {
            e.preventDefault();
            return handleChordInput(cPad.dataset.chord);
        }
        const kBtn = e.target.closest('.pitch-key, .acc-key');
        if (!kBtn) return;
        e.preventDefault();
        const semi = Number(kBtn.dataset.semi);
        if (progress.currentMode === 'jam') {
            s.dragPointer = e.pointerId;
            s.lastJamSemi = semi;
        }
        handlePitchInput(semi);
    });
    el.keysWell.addEventListener('click', (e) => {
        if (e.detail !== 0) return;
        const cPad = e.target.closest('.chord-pad');
        if (cPad) return handleChordInput(cPad.dataset.chord);
        const kBtn = e.target.closest('.pitch-key, .acc-key');
        if (kBtn) handlePitchInput(Number(kBtn.dataset.semi));
    });
    el.keysWell.addEventListener('pointermove', (e) => {
        if (progress.currentMode !== 'jam' || s.kind === 'chord' || s.dragPointer !== e.pointerId) return;
        const kBtn = document.elementFromPoint(e.clientX, e.clientY)?.closest('.pitch-key, .acc-key');
        if (!kBtn) return;
        const semi = Number(kBtn.dataset.semi);
        if (Number.isFinite(semi) && semi !== s.lastJamSemi) {
            s.lastJamSemi = semi;
            handlePitchInput(semi);
        }
    });
    window.addEventListener('pointerup', () => { s.dragPointer = null; });

    el.primaryBtn.addEventListener('click', () => {
        if (s.phase === 'idle') startRound();
        else if (s.phase === 'guessing') replayTarget();
        else if (s.phase === 'won' || s.phase === 'lost') advance();
    });
    el.helperBtn.addEventListener('click', handleHelper);

    el.recapNextBtn.addEventListener('click', () => {
        if (progress.currentStage < STAGES.length) progress.currentStage += 1;
        enterPlay();
    });
    el.recapRetryBtn.addEventListener('click', enterPlay);
    el.recapShareBtn.addEventListener('click', copyShare);

    for (const tab of el.labelTabs) {
        tab.addEventListener('click', () => {
            progress.labelMode = tab.dataset.label;
            persist();
            syncFooter();
            syncInputSurface();
            if (s.phase === 'jam' && s.kind !== 'chord' && s.lastJamSemi !== null) {
                setFeedback(
                    `${formatToneLabel(s.lastJamSemi, progress.labelMode, s.keyCenterId)} · ${TONE_BY_SEMI[s.lastJamSemi].feel}`,
                    '',
                    formatToneInsight(s.lastJamSemi, progress.labelMode, s.keyCenterId)
                );
            } else if ((s.phase === 'won' || s.phase === 'lost') && s.kind !== 'chord') {
                el.insight.textContent = formatToneInsight(s.target[s.target.length - 1], progress.labelMode, s.keyCenterId);
            }
            canvas.render();
        });
    }

    el.muteBtn.addEventListener('click', () => {
        progress.muted = !progress.muted;
        audio.setMuted(progress.muted);
        persist();
        syncMute();
        showToast(progress.muted ? 'Sound muted' : 'Sound on');
    });

    el.settingsBtn.addEventListener('click', openSettings);
    el.soundChip.addEventListener('click', openSettings);
    el.closeSettingsBtn.addEventListener('click', closeSettings);
    el.backdrop.addEventListener('click', (e) => { if (e.target === el.backdrop) closeSettings(); });

    el.timbreGrid.addEventListener('click', (e) => {
        const btn = e.target.closest('.timbre-btn');
        if (!btn) return;
        const id = btn.dataset.timbre;
        const t = TIMBRE_BY_ID[id];
        if (!progress.allUnlockedOverride && t.unlockStage > progress.unlockedStage) {
            return showToast(`Unlock ${t.label} by clearing Stage ${t.unlockStage - 1}.`);
        }
        progress.timbre = id;
        audio.setTimbre(id);
        audio.pickRoundVoice();
        audio.ensureContext();
        audio.playSemi(7, s.keyCenterId, { duration: 0.4, velocity: 0.85 });
        persist();
        syncTimbres();
        syncFooter();
    });

    el.optAutoHome.addEventListener('change', () => { progress.autoHome = el.optAutoHome.checked; persist(); });
    el.optAutoResolve.addEventListener('change', () => { progress.autoResolve = el.optAutoResolve.checked; persist(); });
    el.optMoveKey.addEventListener('change', () => {
        progress.moveKey = el.optMoveKey.checked;
        if (!progress.moveKey) s.keyCenterId = 'C';
        persist();
        syncInputSurface();
        canvas.render();
        showToast(progress.moveKey ? 'All 12 keys will shift' : 'Fixed in C');
    });
    el.optMultiOctave.addEventListener('change', () => {
        progress.multiOctave = el.optMultiOctave.checked;
        if (!progress.multiOctave) s.octaveShift = 0;
        persist();
        canvas.render();
        showToast(progress.multiOctave ? '3-octave range on' : 'Middle octave only');
    });

    el.unlockAllBtn.addEventListener('click', () => {
        progress.allUnlockedOverride = true;
        persist();
        syncTimbres();
        syncStages();
        el.unlockAllBtn.textContent = 'All stages unlocked ✓';
        showToast('All 8 stages & 6 voices unlocked!');
    });

    el.resetBtn.addEventListener('click', () => {
        if (!s.resetArmed) {
            s.resetArmed = true;
            el.resetBtn.textContent = 'Tap again to confirm';
            return;
        }
        progress = createDefaultProgress();
        s.daily = null;
        s.lastTarget = null;
        audio.setTimbre(progress.timbre);
        audio.setMuted(progress.muted);
        persist();
        closeSettings();
        enterPlay();
        showToast('Progress reset');
    });

    window.addEventListener('keydown', (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
        if (e.key === 'Escape' && !el.backdrop.classList.contains('hidden')) return closeSettings();
        if (!el.backdrop.classList.contains('hidden')) return;
        if (/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '')) return;

        const k = e.key.toLowerCase();
        if (e.code === 'Space' && e.target?.tagName !== 'BUTTON') {
            e.preventDefault();
            if (s.phase === 'idle') startRound();
            else if (s.phase === 'guessing') replayTarget();
            else if (s.phase === 'won' || s.phase === 'lost') advance();
            else if (s.phase === 'recap') (el.recapNextBtn.classList.contains('hidden') ? el.recapRetryBtn : el.recapNextBtn).click();
        } else if (k === 'h' || k === 'r') {
            handleHelper();
        } else if (s.kind === 'chord' && /^[1-8]$/.test(k)) {
            handleChordInput(CHORDS[Number(k) - 1].id);
        } else if (s.kind === 'chromatic' && k in ACC_KBD_MAP) {
            handlePitchInput(ACC_KBD_MAP[k]);
        } else if (/^[1-7]$/.test(k)) {
            const list = s.kind === 'chromatic' ? MAJOR_SEMIS : s.activeSemis;
            const idx = Number(k) - 1;
            if (idx < list.length) handlePitchInput(list[idx]);
        } else if (k in WHITE_NOTE_MAP) {
            const semi = WHITE_NOTE_MAP[k];
            const list = s.kind === 'chromatic' ? MAJOR_SEMIS : s.activeSemis;
            if (list.includes(semi)) handlePitchInput(semi);
        }
    });

    window.addEventListener('resize', () => canvas.resize(), { passive: true });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && s.phase === 'playing') {
            cancelActive();
            s.phase = s.target.length ? 'guessing' : 'idle';
            syncPrimary();
            canvas.render();
        }
    });
}

buildPooledControls();
bindEvents();
if (progress.currentMode === 'daily') enterDaily();
else if (progress.currentMode === 'jam') enterJam();
else enterPlay();
