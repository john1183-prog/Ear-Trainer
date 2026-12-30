/**
 * PULL — On-demand DPR-scaled Canvas Gravity Field.
 * Renders single/multi-note tonal gravity, chromatic semitones (0..12),
 * stacked simultaneous chord pillars with arpeggio sparkle, live Web Audio
 * waveform horizon, unoccluded sonar miss dots, and active key/octave/voice badges.
 * Sleeps at 0% CPU when idle.
 */

import { CHORD_BY_ID, TONE_BY_SEMI } from './config.js';
import { formatToneLabel } from './state.js';

const MAX_RIPPLES = 10;
const REDUCED = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createGravityCanvas(canvas, audio, getViewState) {
    const ctx = canvas.getContext('2d');
    const ripples = Array.from({ length: MAX_RIPPLES }, () => ({ active: false, x: 0, y: 0, r: 0, life: 0, color: '#0B6B64' }));
    const springs = Array.from({ length: 3 }, () => ({ y: 0.5, vy: 0, scale: 1, vs: 0 }));
    let width = 560;
    let height = 160;
    let dpr = 1;
    let rafId = 0;
    let lastTs = 0;
    let rippleIdx = 0;
    let keepAliveUntil = 0;
    let comet = { active: false, x: 0, fromSemi: 0, toSemi: 0, t: 0 };
    let jamSpring = { x: 0.5, y: 0.5, vx: 0, vy: 0, s: 1, vs: 0 };

    function resize() {
        const rect = canvas.getBoundingClientRect();
        if (rect.width < 10 || rect.height < 10) return;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        width = rect.width;
        height = rect.height;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        draw(0);
    }

    const padLeft = () => (width < 400 ? 48 : 58);
    const padRight = () => 18;
    const topY = () => Math.max(24, height * 0.17);
    const homeY = () => height - Math.max(22, height * 0.18);
    const semiToY = (semi) => homeY() - (Math.max(0, Math.min(12, semi)) / 12) * (homeY() - topY());

    function slotX(idx, len) {
        const usable = width - padLeft() - padRight();
        const cx = padLeft() + usable * 0.52;
        if (len === 1) return cx;
        const gap = Math.min(len === 2 ? 128 : 108, usable * 0.34);
        return cx + (idx - (len - 1) / 2) * gap;
    }

    function spawnRipple(x, y, color = '#0B6B64') {
        if (REDUCED) return;
        const r = ripples[rippleIdx];
        rippleIdx = (rippleIdx + 1) % MAX_RIPPLES;
        r.active = true;
        r.x = x;
        r.y = y;
        r.r = 12;
        r.life = 1;
        r.color = color;
        wake(900);
    }

    function pulseSlot(idx, len, semi, color) {
        const y = semi === null ? (topY() + homeY()) * 0.5 : semiToY(semi);
        if (springs[idx]) springs[idx].vs = REDUCED ? 0 : 7;
        spawnRipple(slotX(idx, len), y, color);
    }

    function pulseChordStack(color = '#0B6B64') {
        const cx = slotX(0, 1);
        spawnRipple(cx, (topY() + homeY()) * 0.5, color);
        wake(900);
    }

    function pulseHome() {
        spawnRipple(padLeft() + 28, homeY(), '#0B6B64');
        wake(800);
    }

    function triggerJamNote(semi) {
        const t = TONE_BY_SEMI[semi];
        if (!t) return;
        const tx = (padLeft() + 24 + (semi / 11) * (width - padLeft() - padRight() - 48)) / width;
        const ty = semiToY(semi) / height;
        if (REDUCED) {
            jamSpring.x = tx;
            jamSpring.y = ty;
        } else {
            jamSpring.vs = 8;
        }
        spawnRipple(tx * width, ty * height, t.accent);
        wake(1100);
    }

    function startComet(idx, len, fromSemi) {
        const t = TONE_BY_SEMI[fromSemi];
        if (!t || fromSemi === 0) return;
        comet.active = true;
        comet.x = slotX(idx, len);
        comet.fromSemi = fromSemi;
        comet.toSemi = fromSemi >= 10 ? 12 : 0;
        comet.t = 0;
        wake(1200);
    }

    function wake(extraMs = 600) {
        keepAliveUntil = Math.max(keepAliveUntil, performance.now() + extraMs);
        if (!rafId) {
            lastTs = performance.now();
            rafId = requestAnimationFrame(tick);
        }
    }

    function stepSpring(obj, key, vkey, target, dt) {
        if (REDUCED) {
            obj[key] = target;
            obj[vkey] = 0;
            return false;
        }
        const force = (target - obj[key]) * 260 - obj[vkey] * 20;
        obj[vkey] += force * dt;
        obj[key] += obj[vkey] * dt;
        return Math.abs(target - obj[key]) > 0.0015 || Math.abs(obj[vkey]) > 0.01;
    }

    function drawChordPillar(st, pl, pr, ty, hy, midY, nodeR) {
        const cx = pl + (pr - pl) * 0.5;
        const shownId = st.revealed ? st.targetChord : st.mode === 'jam' ? st.lastJamChord : null;
        if (!shownId) {
            if (st.mode === 'jam') {
                ctx.font = `600 ${width < 400 ? 11.5 : 13}px 'Plus Jakarta Sans', -apple-system, sans-serif`;
                ctx.fillStyle = '#554D43';
                ctx.textAlign = 'center';
                ctx.fillText('Tap any chord pad to hear its color and see its stack', cx, midY - 2);
                return;
            }
            const active = st.phase === 'playing';
            ctx.fillStyle = active ? '#A85D0A' : 'rgba(255,254,250,0.72)';
            ctx.strokeStyle = active ? '#A85D0A' : 'rgba(23,20,18,0.22)';
            ctx.lineWidth = 2;
            ctx.setLineDash(active ? [] : [4, 4]);
            ctx.beginPath();
            ctx.arc(cx, midY, nodeR + 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.font = `700 13px ui-monospace, Menlo, monospace`;
            ctx.fillStyle = active ? '#FFFEFA' : '#696054';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(active ? '♫' : '?', cx, midY + 0.5);
            return;
        }

        const chord = CHORD_BY_ID[shownId];
        if (!chord) return;
        const yBot = semiToY(chord.semis[0]);
        const yTop = semiToY(chord.semis[chord.semis.length - 1]);

        // Vertical glowing harmonic spine
        ctx.strokeStyle = chord.accent;
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        ctx.moveTo(cx, yBot);
        ctx.lineTo(cx, yTop);
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Draw each chord tone node aligned on exact semitone height
        for (let i = 0; i < chord.semis.length; i++) {
            const s = chord.semis[i];
            const y = semiToY(s);
            const hl = st.activeChordStep === i;
            ctx.fillStyle = hl ? '#F5B041' : chord.accent;
            ctx.strokeStyle = '#FFFEFA';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx, y, hl ? 12 : 9.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            ctx.font = `700 10.5px ui-monospace, Menlo, monospace`;
            ctx.fillStyle = '#171412';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(formatToneLabel(s, st.labelMode, st.keyCenterId), cx + 18, y + 0.5);
        }

        // Chord name pill on left of stack
        ctx.font = `800 ${width < 400 ? 13 : 15}px 'Plus Jakarta Sans', sans-serif`;
        ctx.fillStyle = chord.accent;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(chord.name, cx - 22, (yBot + yTop) * 0.5);
    }

    function drawMetaTags(st, pr) {
        const parts = [];
        if (st.keyCenterId && st.keyCenterId !== 'C') parts.push(`KEY ${st.keyCenterId}`);
        if (st.octaveShift === -1) parts.push('LOW');
        else if (st.octaveShift === 1) parts.push('HIGH');
        if (st.voiceBadge) parts.push(st.voiceBadge.toUpperCase());
        if (!parts.length) return;
        ctx.font = `700 9.5px ui-monospace, Menlo, monospace`;
        ctx.fillStyle = '#696054';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(parts.join(' · '), pr, 12);
    }

    function draw(dt) {
        const st = getViewState();
        const pl = padLeft() + 6;
        const pr = width - padRight();
        const ty = topY();
        const hy = homeY();
        const midY = (ty + hy) * 0.5;
        const fontSize = width < 400 ? 10 : 10.5;
        const nodeR = width < 400 ? 16.5 : 19;

        ctx.clearRect(0, 0, width, height);

        // Ambient breathing halo
        const grad = ctx.createRadialGradient(width * 0.52, midY, 8, width * 0.52, midY, width * 0.42);
        grad.addColorStop(0, st.haloColor || 'rgba(11, 107, 100, 0.12)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);

        // Gutter labels strictly separated from rails
        ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#696054';
        ctx.fillText('1↑', 10, ty);
        ctx.fillStyle = '#094F4A';
        ctx.fillText('HOME', 10, hy);

        drawMetaTags(st, pr);

        // Subtle octave & fifth guide rails
        ctx.strokeStyle = 'rgba(23, 20, 18, 0.08)';
        ctx.lineWidth = 1;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(pl, ty);
        ctx.lineTo(pr, ty);
        const fifthY = semiToY(7);
        ctx.moveTo(pl, fifthY);
        ctx.lineTo(pr, fifthY);
        ctx.stroke();

        // Live Web Audio breathing waveform along HOME horizon
        const wave = audio.readWaveform();
        const liveWave = wave.data && wave.energy > 0.004;
        ctx.strokeStyle = st.homePulse || liveWave ? '#0B6B64' : 'rgba(11, 107, 100, 0.48)';
        ctx.lineWidth = st.homePulse ? 2.4 : liveWave ? 2 : 1.5;
        ctx.setLineDash(liveWave || st.homePulse ? [] : [5, 5]);
        ctx.beginPath();
        if (liveWave) {
            const amp = Math.min(20, wave.energy * 64);
            const span = pr - pl;
            for (let i = 0; i < wave.data.length; i++) {
                const x = pl + (i / (wave.data.length - 1)) * span;
                const v = (wave.data[i] - 128) / 128;
                const y = hy + v * amp * 1.45;
                i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
            }
        } else {
            ctx.moveTo(pl, hy);
            ctx.lineTo(pr, hy);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        let busy = liveWave;

        // Ripples
        for (let i = 0; i < MAX_RIPPLES; i++) {
            const rp = ripples[i];
            if (!rp.active) continue;
            if (dt > 0) {
                rp.life -= dt * 1.45;
                rp.r += dt * 44;
                if (rp.life <= 0) {
                    rp.active = false;
                    continue;
                }
            }
            busy = true;
            ctx.strokeStyle = rp.color;
            ctx.globalAlpha = Math.max(0, rp.life * 0.65);
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;

        // CHORD MODE (Play Stage 7, Daily Round 4, or Jam Chords)
        if (st.kind === 'chord') {
            drawChordPillar(st, pl, pr, ty, hy, midY, nodeR);
            return busy;
        }

        // JAM MODE (Pitch / Penta / All 12)
        if (st.mode === 'jam') {
            if (st.lastJamSemi === null) {
                ctx.font = `600 ${width < 400 ? 11.5 : 13}px 'Plus Jakarta Sans', -apple-system, sans-serif`;
                ctx.fillStyle = '#554D43';
                ctx.textAlign = 'center';
                ctx.fillText('Tap or slide any bar to feel it pull Home', pl + (pr - pl) * 0.5, midY - 2);
                return busy;
            }
            const t = TONE_BY_SEMI[st.lastJamSemi];
            const tx = (pl + 24 + (st.lastJamSemi / 11) * (pr - pl - 48)) / width;
            const tyNorm = semiToY(st.lastJamSemi) / height;
            busy = stepSpring(jamSpring, 'x', 'vx', tx, dt) || busy;
            busy = stepSpring(jamSpring, 'y', 'vy', tyNorm, dt) || busy;
            busy = stepSpring(jamSpring, 's', 'vs', 1, dt) || busy;

            const jx = jamSpring.x * width;
            const jy = jamSpring.y * height;
            const goalY = st.lastJamSemi >= 10 ? ty : hy;

            ctx.strokeStyle = t.accent;
            ctx.globalAlpha = 0.55;
            ctx.lineWidth = 2;
            ctx.setLineDash(st.lastJamSemi === 0 ? [] : [4, 4]);
            ctx.beginPath();
            ctx.moveTo(jx, jy);
            ctx.lineTo(jx, goalY);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.globalAlpha = 1;

            drawOrb(jx, jy, nodeR * jamSpring.s, t.accent, '#FFFEFA', formatToneLabel(st.lastJamSemi, st.labelMode, st.keyCenterId));
            return busy;
        }

        // PITCH / MINOR / CHROMATIC / MELODY MODE
        const len = st.targetLen || 1;

        const knownPts = [];
        for (let i = 0; i < len; i++) {
            const semi = st.revealed ? st.target[i] : st.guessProgress[i];
            if (semi === undefined || semi === null) break;
            knownPts.push({ x: slotX(i, len), y: springs[i].y * height });
        }
        if (knownPts.length > 1) {
            ctx.strokeStyle = 'rgba(11, 107, 100, 0.38)';
            ctx.lineWidth = 2.6;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.beginPath();
            knownPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
            ctx.stroke();
        }

        // Unoccluded wrong-guess ghost echo markers strictly left of target slot
        if (!st.revealed && st.wrongMarks.length > 0) {
            const offset = len === 1 ? -58 : width < 400 ? -32 : -40;
            for (const m of st.wrongMarks) {
                const gx = Math.max(pl + 16, slotX(m.slotIdx, len) + offset);
                const gy = semiToY(m.semi);
                ctx.strokeStyle = 'rgba(153, 27, 27, 0.32)';
                ctx.lineWidth = 1.2;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.moveTo(gx + 12, gy);
                ctx.lineTo(slotX(m.slotIdx, len) - nodeR - 4, gy);
                ctx.stroke();
                ctx.setLineDash([]);

                ctx.fillStyle = '#FEE2E2';
                ctx.strokeStyle = '#991B1B';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.arc(gx, gy, 11.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();

                ctx.font = `700 10px ui-monospace, Menlo, monospace`;
                ctx.fillStyle = '#991B1B';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(formatToneLabel(m.semi, st.labelMode, st.keyCenterId), gx, gy + 0.5);
                ctx.font = `800 11px ui-monospace, Menlo, monospace`;
                ctx.fillText(m.direction === 'up' ? '↑' : '↓', gx - 18, gy + 0.5);
            }
        }

        for (let i = 0; i < len; i++) {
            const x = slotX(i, len);
            const matched = st.guessProgress[i];
            const hasMatched = matched !== undefined && matched !== null;
            const revealed = st.revealed ? st.target[i] : null;
            const hasShown = revealed !== null && revealed !== undefined || hasMatched;
            const shownSemi = revealed !== null && revealed !== undefined ? revealed : matched;
            const targetYNorm = hasShown ? semiToY(shownSemi) / height : midY / height;

            busy = stepSpring(springs[i], 'y', 'vy', targetYNorm, dt) || busy;
            busy = stepSpring(springs[i], 'scale', 'vs', 1, dt) || busy;

            const y = springs[i].y * height;
            const r = nodeR * springs[i].scale;

            if (hasShown) {
                const t = TONE_BY_SEMI[shownSemi];
                if (i === len - 1 && (st.phase === 'won' || st.phase === 'lost') && shownSemi !== 0) {
                    const goalY = shownSemi >= 10 ? ty : hy;
                    ctx.strokeStyle = t.accent;
                    ctx.globalAlpha = 0.42;
                    ctx.lineWidth = 2;
                    ctx.setLineDash([4, 4]);
                    ctx.beginPath();
                    ctx.moveTo(x, y);
                    ctx.quadraticCurveTo(x + 36, (y + goalY) * 0.5, x, goalY);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.globalAlpha = 1;
                }
                const fill = st.phase === 'lost' && !hasMatched ? '#0B6B64' : t.accent;
                drawOrb(x, y, r, fill, '#FFFEFA', formatToneLabel(shownSemi, st.labelMode, st.keyCenterId));
            } else if (st.activeSlotIdx === i) {
                drawOrb(x, y, r + 1, '#A85D0A', '#FFFEFA', '♪');
            } else {
                const isNext = st.phase === 'guessing' && i === st.guessProgress.length;
                ctx.fillStyle = isNext ? '#FFFEFA' : 'rgba(255,254,250,0.70)';
                ctx.strokeStyle = isNext ? '#0B6B64' : 'rgba(23,20,18,0.22)';
                ctx.lineWidth = isNext ? 2.4 : 1.7;
                ctx.setLineDash(isNext ? [] : [4, 4]);
                ctx.beginPath();
                ctx.arc(x, y, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.setLineDash([]);

                ctx.font = `700 13px ui-monospace, Menlo, monospace`;
                ctx.fillStyle = isNext ? '#0B6B64' : '#696054';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(len > 1 ? String(i + 1) : '?', x, y + 0.5);
            }
        }

        if (comet.active) {
            if (dt > 0) {
                comet.t += dt * 1.65;
                if (comet.t >= 1) comet.active = false;
            }
            if (comet.active) {
                busy = true;
                const p = comet.t;
                const ease = p * (2 - p);
                const y0 = semiToY(comet.fromSemi);
                const y1 = semiToY(comet.toSemi);
                const cx = comet.x + 36;
                const cy = (y0 + y1) * 0.5;
                const inv = 1 - ease;
                const px = inv * inv * comet.x + 2 * inv * ease * cx + ease * ease * comet.x;
                const py = inv * inv * y0 + 2 * inv * ease * cy + ease * ease * y1;
                ctx.fillStyle = '#F5B041';
                ctx.strokeStyle = '#171412';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.arc(px, py, 7.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            }
        }

        return busy;
    }

    function drawOrb(x, y, r, fill, textColor, label) {
        ctx.save();
        ctx.shadowColor = 'rgba(23, 20, 18, 0.18)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.font = `700 ${label.length > 2 ? 11 : 12.5}px ui-monospace, Menlo, monospace`;
        ctx.fillStyle = textColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x, y + 0.5);
    }

    function tick(ts) {
        const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
        lastTs = ts;
        const busy = draw(dt);
        if (busy || ts < keepAliveUntil) rafId = requestAnimationFrame(tick);
        else rafId = 0;
    }

    function resetSprings() {
        for (const s of springs) {
            s.y = 0.5;
            s.vy = 0;
            s.scale = 1;
            s.vs = 0;
        }
        comet.active = false;
    }

    return {
        resize,
        render: () => {
            if (!rafId) draw(0);
            wake(260);
        },
        pulseSlot,
        pulseChordStack,
        pulseHome,
        triggerJamNote,
        startComet,
        wake,
        resetSprings,
    };
}
