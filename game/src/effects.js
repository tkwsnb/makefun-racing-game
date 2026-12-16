// Visual feedback systems: persistent tire skidmarks, drift smoke, boost flames, sparks, confetti, speed lines.

import { VIEW_H, VIEW_W } from './config.js';

export function createEffects(rand = Math.random) {
  const MAX_SKIDS = 520;
  const skids = [];
  const particles = [];
  const speedLines = [];

  for (let i = 0; i < 24; i++) {
    speedLines.push({
      angle: (i / 24) * Math.PI * 2 + (rand() - 0.5) * 0.12,
      dist: 0.56 + rand() * 0.36,
      len: 70 + rand() * 95,
      phase: rand(),
    });
  }

  function addSkid(x1, y1, x2, y2, alpha = 0.45) {
    if (Math.hypot(x2 - x1, y2 - y1) > 42) return;
    skids.push({ x1, y1, x2, y2, alpha });
    if (skids.length > MAX_SKIDS) skids.shift();
  }

  function spawnSmoke(x, y, vx, vy, alpha = 0.5) {
    if (particles.length > 360) return;
    particles.push({
      kind: 'smoke',
      x: x + (rand() - 0.5) * 6,
      y: y + (rand() - 0.5) * 6,
      vx: vx + (rand() - 0.5) * 32,
      vy: vy + (rand() - 0.5) * 32,
      size: 6 + rand() * 6,
      grow: 24 + rand() * 16,
      life: 0.42 + rand() * 0.25,
      maxLife: 0.65,
      alpha,
      color: '#ece9e4',
    });
  }

  function spawnBoostFlame(x, y, vx, vy) {
    if (particles.length > 360) return;
    particles.push({
      kind: 'flame',
      x: x + (rand() - 0.5) * 5,
      y: y + (rand() - 0.5) * 5,
      vx: vx + (rand() - 0.5) * 45,
      vy: vy + (rand() - 0.5) * 45,
      size: 7 + rand() * 5,
      grow: -16,
      life: 0.16 + rand() * 0.08,
      maxLife: 0.24,
      alpha: 0.95,
      color: rand() < 0.4 ? '#5cf2ff' : '#ff9f24',
    });
  }

  function spawnSparks(x, y, vx, vy, count = 4) {
    for (let i = 0; i < count; i++) {
      if (particles.length > 360) return;
      const a = rand() * Math.PI * 2;
      const spd = 85 + rand() * 175;
      particles.push({
        kind: 'spark',
        x,
        y,
        vx: vx + Math.cos(a) * spd,
        vy: vy + Math.sin(a) * spd,
        size: 2.5 + rand() * 2,
        grow: -4,
        life: 0.22 + rand() * 0.18,
        maxLife: 0.4,
        alpha: 1,
        color: rand() < 0.5 ? '#ffe47a' : '#ff7b24',
      });
    }
  }

  function spawnDust(x, y, color) {
    if (particles.length > 360) return;
    particles.push({
      kind: 'smoke',
      x: x + (rand() - 0.5) * 8,
      y: y + (rand() - 0.5) * 8,
      vx: (rand() - 0.5) * 40,
      vy: (rand() - 0.5) * 40,
      size: 5 + rand() * 5,
      grow: 16,
      life: 0.35 + rand() * 0.15,
      maxLife: 0.5,
      alpha: 0.45,
      color,
    });
  }

  function spawnConfetti(x, y, count = 40) {
    const palette = ['#ff6a1a', '#ffd147', '#4be8ff', '#3be384', '#ffffff', '#ff64c8'];
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const spd = 60 + rand() * 220;
      particles.push({
        kind: 'confetti',
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 5 + rand() * 4,
        grow: 0,
        life: 1.4 + rand() * 1.1,
        maxLife: 2.5,
        alpha: 1,
        color: palette[Math.floor(rand() * palette.length)],
        rot: rand() * Math.PI * 2,
      });
    }
  }

  function update(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-2.8 * dt);
      p.vy *= Math.exp(-2.8 * dt);
      p.size = Math.max(1, p.size + p.grow * dt);
      if (p.rot !== undefined) p.rot += 5 * dt;
    }

    for (const line of speedLines) {
      line.phase = (line.phase + dt * 2.6) % 1;
    }
  }

  function drawWorldSkids(ctx) {
    if (skids.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = 5.5;
    for (const s of skids) {
      ctx.strokeStyle = `rgba(18, 18, 22, ${s.alpha})`;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawWorldParticles(ctx) {
    if (particles.length === 0) return;
    ctx.save();
    for (const p of particles) {
      const t = Math.max(0, p.life / p.maxLife);
      const a = Math.min(1, t * p.alpha);
      if (p.kind === 'spark') {
        ctx.globalAlpha = a;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.055, p.y - p.vy * 0.055);
        ctx.stroke();
      } else if (p.kind === 'flame') {
        ctx.globalAlpha = a;
        const grad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.size * 1.45);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.35, p.color);
        grad.addColorStop(1, 'rgba(255, 110, 20, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 1.45, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'confetti') {
        ctx.globalAlpha = a;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
        ctx.restore();
      } else {
        // Soft wispy radial smoke / dust puff
        ctx.globalAlpha = a * 0.78;
        const grad = ctx.createRadialGradient(p.x, p.y, p.size * 0.15, p.x, p.y, p.size * 1.35);
        grad.addColorStop(0, p.color);
        grad.addColorStop(0.55, p.color);
        grad.addColorStop(1, 'rgba(235, 232, 226, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 1.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawSlipstreamTrails(ctx, cars) {
    ctx.save();
    for (const car of cars) {
      if (!car.slipstream || !car.slipstreamTarget) continue;
      const t = car.slipstreamTarget;
      const dx = car.x - t.x;
      const dy = car.y - t.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      ctx.strokeStyle = `rgba(110, 236, 255, ${0.28 + car.slipstreamStrength * 0.45})`;
      ctx.lineWidth = 3;
      for (const offset of [-13, 13]) {
        ctx.beginPath();
        ctx.moveTo(t.x + nx * offset, t.y + ny * offset);
        ctx.lineTo(car.x + nx * offset * 0.8, car.y + ny * offset * 0.8);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawSpeedLines(ctx, kmh, boostActive) {
    const intensity = Math.max(0, (kmh - 132) / 92) + (boostActive ? 0.35 : 0);
    if (intensity <= 0.02) return;
    const cx = VIEW_W * 0.5;
    const cy = VIEW_H * 0.5;
    const rx = VIEW_W * 0.52;
    const ry = VIEW_H * 0.52;

    ctx.save();
    ctx.lineCap = 'round';
    for (const line of speedLines) {
      const cos = Math.cos(line.angle);
      const sin = Math.sin(line.angle);
      const outer = 1.06;
      const inner = Math.max(0.68, outer - (0.14 + line.phase * 0.16) * Math.min(1.2, intensity));
      ctx.strokeStyle = boostActive
        ? `rgba(120, 240, 255, ${Math.min(0.55, intensity * 0.42)})`
        : `rgba(255, 238, 210, ${Math.min(0.42, intensity * 0.32)})`;
      ctx.lineWidth = boostActive ? 2.6 : 1.9;
      ctx.beginPath();
      ctx.moveTo(cx + cos * rx * inner, cy + sin * ry * inner);
      ctx.lineTo(cx + cos * rx * outer, cy + sin * ry * outer);
      ctx.stroke();
    }
    ctx.restore();
  }

  function clear() {
    skids.length = 0;
    particles.length = 0;
  }

  return {
    addSkid,
    spawnSmoke,
    spawnBoostFlame,
    spawnSparks,
    spawnDust,
    spawnConfetti,
    update,
    drawWorldSkids,
    drawWorldParticles,
    drawSlipstreamTrails,
    drawSpeedLines,
    clear,
  };
}
