// Ridgeline Courier — the heads-up display.
// One job: everything the pilot reads while flying — speed, altitude,
// heading, fuel, score, the artificial horizon, the compass tape, the
// ring pointer and the cockpit gauges — drawn from the flight state.

import { KNOTS_PER_MS, FEET_PER_M, altitudeAGL } from './physics.js';
import { bearingTo } from './rings.js';
import { clamp, angleDiff } from './random.js';

function fmt(n, digits = 0) {
  return n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

function mmss(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function createHud() {
  const el = (id) => document.getElementById(id);
  const hud = {
    root: el('hud'),
    speed: el('hud-speed'),
    alt: el('hud-alt'),
    vs: el('hud-vs'),
    agl: el('hud-agl'),
    throttleFill: el('hud-throttle-fill'),
    throttleText: el('hud-throttle-text'),
    fuelFill: el('hud-fuel-fill'),
    fuelText: el('hud-fuel-text'),
    score: el('hud-score'),
    rings: el('hud-rings'),
    time: el('hud-time'),
    warning: el('hud-warning'),
    message: el('hud-message'),
    compass: el('hud-compass'),
    horizon: el('hud-horizon'),
    ringArrow: el('hud-ring-arrow'),
    cockpit: el('hud-cockpit'),
    messageUntil: 0,
    update(state, course, nowMs) {
      const speedKt = state.speed * KNOTS_PER_MS;
      const altFt = state.y * FEET_PER_M;
      const vsFpm = state.verticalSpeed * FEET_PER_M * 60;
      this.speed.textContent = fmt(speedKt);
      this.alt.textContent = fmt(altFt);
      this.vs.textContent = `${vsFpm >= 0 ? '+' : ''}${fmt(vsFpm)}`;
      this.agl.textContent = `AGL ${fmt(altitudeAGL(state) * FEET_PER_M)} FT`;
      this.throttleFill.style.width = `${Math.round(state.throttle * 100)}%`;
      this.throttleText.textContent = `THR ${Math.round(state.throttle * 100)}%`;
      this.fuelFill.style.width = `${Math.max(0, state.fuel)}%`;
      this.fuelFill.classList.toggle('low', state.fuel < 25);
      this.fuelText.textContent = `FUEL ${Math.round(state.fuel)}%`;
      this.score.textContent = fmt(state.score);
      this.rings.textContent = `RINGS ${state.ringsPassed}/${course.length}`;
      this.time.textContent = mmss(state.time);
      // Warnings, most urgent first.
      let warn = '';
      if (state.stalled) warn = 'STALL — NOSE DOWN, ADD POWER';
      else if (state.fuel <= 0) warn = 'FUEL EMPTY — GLIDE TO THE RUNWAY';
      else if (state.fuel < 10) warn = 'LOW FUEL';
      else if (altitudeAGL(state) < 30 && state.airborne && state.verticalSpeed < -8) warn = 'PULL UP';
      this.warning.textContent = warn;
      this.warning.classList.toggle('show', warn !== '');
      if (nowMs > this.messageUntil) this.message.textContent = '';
      this.drawCompass(state.heading);
      this.drawHorizon(state.pitch, state.roll);
      this.drawRingArrow(state, course);
    },
    showMessage(text, nowMs) {
      this.message.textContent = text;
      this.messageUntil = nowMs + 2800;
    },
    drawCompass(heading) {
      const canvas = this.compass;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(8, 18, 28, 0.55)';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(140, 220, 255, 0.9)';
      ctx.fillStyle = '#bfe9ff';
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const pxPerDeg = 3;
      const centre = w / 2;
      for (let d = -60; d <= 60; d += 5) {
        const deg = Math.round(((heading + d) % 360 + 360) % 360);
        const x = centre + d * pxPerDeg;
        const major = deg % 30 === 0;
        const len = major ? 14 : 7;
        ctx.beginPath();
        ctx.moveTo(x, 6);
        ctx.lineTo(x, 6 + len);
        ctx.stroke();
        if (major) {
          const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10);
          ctx.fillText(label, x, h - 12);
        }
      }
      // Centre caret + digital heading.
      ctx.fillStyle = '#ffb02e';
      ctx.beginPath();
      ctx.moveTo(centre - 7, 0);
      ctx.lineTo(centre + 7, 0);
      ctx.lineTo(centre, 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffb02e';
      ctx.font = 'bold 15px monospace';
      ctx.fillText(String(Math.round(heading)).padStart(3, '0'), centre, h - 26);
    },
    drawHorizon(pitchDeg, rollDeg) {
      const canvas = this.horizon;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const r = w / 2 - 4;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.translate(cx, cy);
      ctx.rotate((-rollDeg * Math.PI) / 180);
      const pitchPx = (pitchDeg * 2.2);
      ctx.translate(0, pitchPx);
      // Sky and ground.
      ctx.fillStyle = '#3f8fd2';
      ctx.fillRect(-r - 10, -r - 60, (r + 10) * 2, r + 60);
      ctx.fillStyle = '#8a6a42';
      ctx.fillRect(-r - 10, 0, (r + 10) * 2, r + 60);
      // Horizon line.
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r - 10, 0);
      ctx.lineTo(r + 10, 0);
      ctx.stroke();
      // Pitch ladder every 10 degrees.
      ctx.lineWidth = 1;
      ctx.font = '10px monospace';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      for (const p of [-20, -10, 10, 20]) {
        const y = -p * 2.2;
        ctx.beginPath();
        ctx.moveTo(-26, y);
        ctx.lineTo(26, y);
        ctx.stroke();
        ctx.fillText(String(Math.abs(p)), 30, y + 3);
      }
      ctx.restore();
      // Fixed aircraft symbol + bezel.
      ctx.strokeStyle = '#ffb02e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - 34, cy);
      ctx.lineTo(cx - 10, cy);
      ctx.moveTo(cx + 10, cy);
      ctx.lineTo(cx + 34, cy);
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx, cy + 8);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    },
    drawRingArrow(state, course) {
      const canvas = this.ringArrow;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const next = course[state.ringsPassed];
      if (!next) {
        ctx.fillStyle = '#ffb02e';
        ctx.font = 'bold 15px monospace';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(8, 18, 28, 0.9)';
        ctx.lineWidth = 4;
        ctx.strokeText('LAND ON', w / 2, h / 2 - 8);
        ctx.fillText('LAND ON', w / 2, h / 2 - 8);
        ctx.strokeText('THE RUNWAY', w / 2, h / 2 + 12);
        ctx.fillText('THE RUNWAY', w / 2, h / 2 + 12);
        return;
      }
      const bearing = bearingTo(state, next);
      const rel = angleDiff(bearing, state.heading);
      const dist = Math.hypot(next.x - state.x, next.y - state.y, next.z - state.z);
      ctx.save();
      ctx.translate(w / 2, 34);
      ctx.rotate((rel * Math.PI) / 180);
      ctx.fillStyle = '#ffb02e';
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.lineTo(14, 10);
      ctx.lineTo(0, 4);
      ctx.lineTo(-14, 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#dff3ff';
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(8, 18, 28, 0.9)';
      ctx.lineWidth = 4;
      ctx.strokeText(`RING ${next.index + 1}`, w / 2, h - 26);
      ctx.fillText(`RING ${next.index + 1}`, w / 2, h - 26);
      ctx.fillStyle = '#9fd8ff';
      ctx.font = '13px monospace';
      ctx.strokeText(`${fmt(dist)} m`, w / 2, h - 8);
      ctx.fillText(`${fmt(dist)} m`, w / 2, h - 8);
    },
    // Cockpit view: round gauges along the bottom of the screen.
    drawCockpitGauges(state) {
      const canvas = this.cockpit;
      if (!canvas || canvas.style.display === 'none') return;
      const ctx = canvas.getContext('2d');
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      // Dashboard panel.
      ctx.fillStyle = 'rgba(12, 16, 22, 0.88)';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(120, 200, 255, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
      const gauges = [
        { x: 90, label: 'AIRSPEED', value: state.speed * KNOTS_PER_MS, min: 0, max: 200, unit: 'KT', red: 55 },
        { x: 240, label: 'ALTITUDE', value: state.y * FEET_PER_M, min: 0, max: 6000, unit: 'FT', red: 0 },
        { x: 390, label: 'HEADING', value: state.heading, min: 0, max: 360, unit: 'DEG', red: 0 },
        { x: 540, label: 'FUEL', value: state.fuel, min: 0, max: 100, unit: '%', red: 25 },
      ];
      for (const g of gauges) {
        this.drawGauge(ctx, g.x, h / 2 + 6, 52, g);
      }
      // Throttle lever.
      const tx = 660;
      ctx.strokeStyle = '#5a6a78';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(tx, 18);
      ctx.lineTo(tx, h - 18);
      ctx.stroke();
      const ty = h - 18 - state.throttle * (h - 36);
      ctx.fillStyle = '#ffb02e';
      ctx.fillRect(tx - 14, ty - 7, 28, 14);
      ctx.fillStyle = '#bfe9ff';
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('THROTTLE', tx, h - 2 + 0);
      ctx.fillText(`${Math.round(state.throttle * 100)}%`, tx + 52, h / 2);
      // Vertical speed tape on the right.
      const vs = state.verticalSpeed * FEET_PER_M * 60;
      ctx.fillStyle = '#bfe9ff';
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`V/S ${vs >= 0 ? '+' : ''}${fmt(vs)} FPM`, 760, h / 2 - 4);
      ctx.fillText(`SCORE ${fmt(state.score)}`, 760, h / 2 + 18);
    },
    drawGauge(ctx, cx, cy, r, g) {
      ctx.save();
      ctx.translate(cx, cy);
      // Face.
      ctx.fillStyle = '#0b1218';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(160, 220, 255, 0.7)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Arc: green band, red below the redline.
      const span = Math.PI * 1.5;
      const start = Math.PI * 0.75;
      const frac = clamp((g.value - g.min) / (g.max - g.min), 0, 1);
      ctx.strokeStyle = '#37d67a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, r - 7, start, start + span * frac);
      ctx.stroke();
      if (g.red > 0) {
        ctx.strokeStyle = '#ff5a4e';
        ctx.beginPath();
        ctx.arc(0, 0, r - 7, start, start + span * (g.red / (g.max - g.min)));
        ctx.stroke();
      }
      // Needle.
      const ang = start + span * frac;
      ctx.strokeStyle = '#ffb02e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(ang) * (r - 14), Math.sin(ang) * (r - 14));
      ctx.stroke();
      // Digital readout + label.
      ctx.fillStyle = '#eaf7ff';
      ctx.font = 'bold 17px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(fmt(g.value), 0, 10);
      ctx.fillStyle = '#9fd8ff';
      ctx.font = '10px monospace';
      ctx.fillText(`${g.label} ${g.unit}`, 0, r + 14);
      ctx.restore();
    },
  };
  return hud;
}
