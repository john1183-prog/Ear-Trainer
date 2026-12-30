/**
 * PULL — Web Audio API Synthesizer Engine.
 * 5 warm timbres + Mix Voices invariance, 3-octave precomputed LUT,
 * simultaneous chord synthesis, broken arpeggio reveals, shared AnalyserNode,
 * and cancelable generation-token scheduling.
 */

import { CHORD_BY_ID, KEY_CENTERS, KEY_CENTER_BY_ID, REAL_TIMBRES, TONE_BY_SEMI } from './config.js';

export function createAudioEngine({ initialTimbre = 'marimba', initialMuted = false } = {}) {
    let ctx = null;
    let compressor = null;
    let masterGain = null;
    let analyser = null;
    const waveBuf = new Uint8Array(128);
    let timbre = initialTimbre;
    let roundTimbre = initialTimbre === 'mix' ? 'marimba' : initialTimbre;
    let muted = Boolean(initialMuted);
    let token = 0;
    const timers = new Set();

    function ensureContext() {
        if (typeof window === 'undefined') return null;
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;
        if (!ctx) {
            ctx = new Ctor();
            compressor = ctx.createDynamicsCompressor();
            compressor.threshold.value = -14;
            compressor.knee.value = 12;
            compressor.ratio.value = 5;
            compressor.attack.value = 0.005;
            compressor.release.value = 0.14;
            masterGain = ctx.createGain();
            masterGain.gain.value = muted ? 0 : 0.72;
            analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.72;
            compressor.connect(masterGain).connect(analyser).connect(ctx.destination);
        }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        return ctx;
    }

    function osc(type, freq, start, stop, dest, gainVal, decayAt) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(freq, start);
        if (gainVal !== undefined) {
            const g = ctx.createGain();
            g.gain.setValueAtTime(gainVal, start);
            g.gain.exponentialRampToValueAtTime(0.0008, decayAt ?? stop);
            o.connect(g).connect(dest);
        } else {
            o.connect(dest);
        }
        o.start(start);
        o.stop(stop + 0.04);
    }

    function pickRoundVoice(override) {
        if (override && override !== 'mix') {
            roundTimbre = override;
            return override;
        }
        if (timbre === 'mix') {
            roundTimbre = REAL_TIMBRES[(Math.random() * REAL_TIMBRES.length) | 0];
            return roundTimbre;
        }
        roundTimbre = timbre;
        return timbre;
    }

    function triggerTone(freq, { duration = 0.62, velocity = 0.9, startDelay = 0, voice = null } = {}) {
        const a = ensureContext();
        if (!a || muted || !Number.isFinite(freq) || freq <= 0) return;

        const v = voice || roundTimbre;
        const t0 = a.currentTime + Math.max(0, startDelay);
        const env = a.createGain();
        env.connect(compressor);

        if (v === 'marimba') {
            env.gain.setValueAtTime(0.0001, t0);
            env.gain.linearRampToValueAtTime(0.42 * velocity, t0 + 0.008);
            env.gain.exponentialRampToValueAtTime(0.0008, t0 + duration);
            osc('sine', freq, t0, t0 + duration, env);
            osc('sine', freq * 2, t0, t0 + 0.22, env, 0.11 * velocity, t0 + 0.18);
            osc('triangle', freq * 4, t0, t0 + 0.05, env, 0.09 * velocity, t0 + 0.032);
        } else if (v === 'kalimba') {
            const f = a.createBiquadFilter();
            f.type = 'lowpass';
            f.frequency.setValueAtTime(Math.min(4800, freq * 7), t0);
            f.frequency.exponentialRampToValueAtTime(Math.max(700, freq * 2.2), t0 + duration * 0.65);
            f.connect(env);
            const end = t0 + duration * 1.15;
            env.gain.setValueAtTime(0.0001, t0);
            env.gain.linearRampToValueAtTime(0.38 * velocity, t0 + 0.006);
            env.gain.exponentialRampToValueAtTime(0.0008, end);
            osc('sine', freq, t0, end, f);
            osc('triangle', freq * 3, t0, t0 + 0.16, f, 0.11 * velocity, t0 + 0.14);
        } else if (v === 'keys') {
            const trem = a.createGain();
            trem.gain.value = 0.94;
            const lfo = a.createOscillator();
            const depth = a.createGain();
            lfo.frequency.value = 5.2;
            depth.gain.value = 0.055;
            lfo.connect(depth).connect(trem.gain);
            trem.connect(env);
            const end = t0 + duration * 1.25;
            env.gain.setValueAtTime(0.0001, t0);
            env.gain.linearRampToValueAtTime(0.34 * velocity, t0 + 0.014);
            env.gain.exponentialRampToValueAtTime(0.16 * velocity, t0 + 0.18);
            env.gain.exponentialRampToValueAtTime(0.0008, end);
            osc('sine', freq, t0, end, trem);
            osc('triangle', freq * 2, t0, end, trem, 0.13 * velocity, t0 + duration * 0.72);
            lfo.start(t0);
            lfo.stop(end + 0.04);
        } else if (v === 'glass') {
            const end = t0 + duration * 1.32;
            env.gain.setValueAtTime(0.0001, t0);
            env.gain.linearRampToValueAtTime(0.3 * velocity, t0 + 0.01);
            env.gain.exponentialRampToValueAtTime(0.0008, end);
            osc('sine', freq, t0, end, env);
            osc('sine', freq * 2.003, t0, end, env, 0.13 * velocity, t0 + duration * 0.95);
            osc('sine', freq * 4, t0, t0 + 0.24, env, 0.05 * velocity, t0 + 0.22);
        } else {
            const f = a.createBiquadFilter();
            f.type = 'lowpass';
            f.frequency.setValueAtTime(Math.min(2600, freq * 5), t0);
            f.frequency.exponentialRampToValueAtTime(Math.max(480, freq * 1.7), t0 + duration * 0.7);
            f.Q.value = 1.4;
            f.connect(env);
            const end = t0 + duration * 0.9;
            env.gain.setValueAtTime(0.0001, t0);
            env.gain.linearRampToValueAtTime(0.18 * velocity, t0 + 0.01);
            env.gain.exponentialRampToValueAtTime(0.09 * velocity, t0 + 0.14);
            env.gain.exponentialRampToValueAtTime(0.0008, end);
            osc('square', freq, t0, end, f);
            osc('triangle', freq * 0.5, t0, end, f, 0.28);
        }
    }

    /** Exact Hz lookup across 3 octaves (octaveShift: -1, 0, +1). */
    const hzOf = (keyId, semi, octaveShift = 0) => {
        const key = KEY_CENTER_BY_ID[keyId] || KEY_CENTERS[0];
        const idx = Math.max(0, Math.min(36, 12 + semi + octaveShift * 12));
        return key.hz[idx];
    };

    function playSemi(semi, keyId, { octave = 0, ...opts } = {}) {
        triggerTone(hzOf(keyId, semi, octave), opts);
    }

    function playChord(chordId, keyId, { octave = 0, broken = false, duration = 0.95, velocity = 0.85, myToken = token, onStep } = {}) {
        const chord = CHORD_BY_ID[chordId];
        if (!chord) return Promise.resolve(false);
        ensureContext();
        const perNoteVel = Math.max(0.28, velocity / Math.sqrt(chord.semis.length) * 0.95);
        if (!broken) {
            chord.semis.forEach((s, i) =>
                triggerTone(hzOf(keyId, s, octave), { duration, velocity: perNoteVel, startDelay: i * 0.008 })
            );
            return sleep(Math.round(duration * 760), myToken);
        }
        return (async () => {
            for (let i = 0; i < chord.semis.length; i++) {
                if (myToken !== token) return false;
                onStep?.(i, chord.semis[i]);
                triggerTone(hzOf(keyId, chord.semis[i], octave), { duration: 0.72, velocity: perNoteVel * 1.1 });
                if (!(await sleep(175, myToken))) return false;
            }
            return myToken === token;
        })();
    }

    function cancelPlayback() {
        token += 1;
        for (const id of timers) window.clearTimeout(id);
        timers.clear();
        return token;
    }

    function sleep(ms, myToken) {
        return new Promise((res) => {
            if (myToken !== token) return res(false);
            const id = window.setTimeout(() => {
                timers.delete(id);
                res(myToken === token);
            }, ms);
            timers.add(id);
        });
    }

    async function playHomeCadence(keyId, { full = false, octave = 0, minor = false, myToken = token, onStart, onEnd } = {}) {
        ensureContext();
        onStart?.();
        if (full) {
            const third = minor ? 3 : 4;
            triggerTone(hzOf(keyId, 0, octave), { duration: 0.72, velocity: 0.62 });
            triggerTone(hzOf(keyId, third, octave), { duration: 0.66, velocity: 0.44, startDelay: 0.055 });
            triggerTone(hzOf(keyId, 7, octave), { duration: 0.62, velocity: 0.42, startDelay: 0.11 });
            const ok = await sleep(540, myToken);
            if (ok) onEnd?.();
            return ok;
        }
        triggerTone(hzOf(keyId, 0, octave), { duration: 0.46, velocity: 0.72 });
        const ok = await sleep(390, myToken);
        if (ok) onEnd?.();
        return ok;
    }

    async function playSequence(semis, { keyId, octave = 0, minor = false, includeHome = false, fullHome = false, noteMs = 500, gapMs = 165, myToken = token, onHomeStart, onHomeEnd, onNoteStart, onNoteEnd } = {}) {
        ensureContext();
        if (myToken !== token) return false;
        if (includeHome) {
            if (!(await playHomeCadence(keyId, { full: fullHome, octave, minor, myToken, onStart: onHomeStart, onEnd: onHomeEnd }))) return false;
            if (!(await sleep(fullHome ? 200 : 165, myToken))) return false;
        }
        for (let i = 0; i < semis.length; i++) {
            if (myToken !== token) return false;
            onNoteStart?.(i, semis[i]);
            playSemi(semis[i], keyId, { octave, duration: noteMs / 1000, velocity: 0.96 });
            const ok = await sleep(noteMs, myToken);
            onNoteEnd?.(i, semis[i]);
            if (!ok) return false;
            if (i < semis.length - 1 && !(await sleep(gapMs, myToken))) return false;
        }
        return myToken === token;
    }

    async function playResolution(semi, keyId, { octave = 0, myToken = token, onStep } = {}) {
        const tone = TONE_BY_SEMI[semi];
        if (!tone || myToken !== token) return false;
        const path = tone.resolution;
        for (let i = 0; i < path.length; i++) {
            if (myToken !== token) return false;
            const final = i === path.length - 1;
            onStep?.(path[i], i, final);
            triggerTone(hzOf(keyId, path[i], octave), { duration: final ? 0.64 : 0.32, velocity: final ? 0.78 : 0.6 });
            if (!(await sleep(final ? 440 : 250, myToken))) return false;
        }
        return myToken === token;
    }

    function playSetComplete(keyId) {
        [0, 4, 7, 12].forEach((s, i) =>
            triggerTone(hzOf(keyId, s, 0), { duration: 0.62 + i * 0.06, velocity: 0.48, startDelay: i * 0.075 })
        );
    }

    function readWaveform() {
        if (!analyser || muted || !ctx || ctx.state !== 'running') return { data: null, energy: 0 };
        analyser.getByteTimeDomainData(waveBuf);
        let sum = 0;
        for (let i = 0; i < waveBuf.length; i++) {
            const v = (waveBuf[i] - 128) / 128;
            sum += v * v;
        }
        return { data: waveBuf, energy: Math.sqrt(sum / waveBuf.length) };
    }

    return {
        ensureContext,
        setTimbre: (t) => {
            timbre = t;
            if (t !== 'mix') roundTimbre = t;
        },
        getRoundVoice: () => roundTimbre,
        pickRoundVoice,
        setMuted: (m) => {
            muted = Boolean(m);
            if (masterGain && ctx) masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, ctx.currentTime, 0.015);
        },
        cancelPlayback,
        getToken: () => token,
        playSemi,
        playChord,
        playSequence,
        playResolution,
        playSetComplete,
        readWaveform,
    };
}
