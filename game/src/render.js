// Offscreen track baking, car silhouette rendering, sunset lighting, HUD, minimap, title and finish screens.

import { CAR_CLASSES, HUD_COLORS, PLAYER_LIVERY, VIEW_H, VIEW_W } from './config.js';
import { formatRaceTime } from './race.js';
import { TRACK_DEFINITIONS } from './track.js';

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function ordinal(pos) {
  if (pos === 1) return '1st';
  if (pos === 2) return '2nd';
  if (pos === 3) return '3rd';
  return `${pos}th`;
}

function strokeClosedSpline(ctx, samples) {
  ctx.beginPath();
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i];
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.stroke();
}

export function bakeTrackCanvas(track) {
  const { bounds, samples, halfWidth, theme } = track;
  const scale = 0.85;
  const cw = Math.ceil(bounds.width * scale);
  const ch = Math.ceil(bounds.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');

  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-bounds.minX, -bounds.minY);

  // 1. Base terrain (lush mowed grass or warm canyon floor)
  ctx.fillStyle = theme.grassBase;
  ctx.fillRect(bounds.minX, bounds.minY, bounds.width, bounds.height);

  ctx.save();
  ctx.fillStyle = theme.grassStripe;
  const stripeW = 84;
  for (let x = bounds.minX - bounds.height; x < bounds.maxX + bounds.height; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, bounds.minY);
    ctx.lineTo(x + stripeW, bounds.minY);
    ctx.lineTo(x + stripeW - bounds.height * 0.45, bounds.maxY);
    ctx.lineTo(x - bounds.height * 0.45, bounds.maxY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 2. Gravel run-off traps on outside of tight corners
  ctx.save();
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i];
    if (Math.abs(p.curvature) > 0.00175) {
      const outside = -Math.sign(p.curvature);
      const gx = p.x + p.nx * outside * (halfWidth + 46);
      const gy = p.y + p.ny * outside * (halfWidth + 46);
      ctx.fillStyle = theme.gravel;
      ctx.beginPath();
      ctx.arc(gx, gy, 54, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Subtle gravel texture dots
  ctx.fillStyle = theme.gravelSpeck;
  for (let i = 0; i < samples.length; i += 2) {
    const p = samples[i];
    if (Math.abs(p.curvature) > 0.00175) {
      const outside = -Math.sign(p.curvature);
      const gx = p.x + p.nx * outside * (halfWidth + 38 + ((i * 19) % 36));
      const gy = p.y + p.ny * outside * (halfWidth + 38 + ((i * 23) % 36));
      ctx.fillRect(gx, gy, 4, 4);
    }
  }
  ctx.restore();

  // 3. Outer track shoulder & barrier trackside fencing
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = theme.grassDark;
  ctx.lineWidth = (halfWidth + 24) * 2;
  strokeClosedSpline(ctx, samples);

  // Outer barrier walls with red/white safety markings on sharp corners
  ctx.save();
  for (let i = 0; i < samples.length; i += 3) {
    const p = samples[i];
    const next = samples[(i + 3) % samples.length];
    if (Math.abs(p.curvature) > 0.0018) {
      const outside = -Math.sign(p.curvature);
      const dist = halfWidth + 112;
      ctx.strokeStyle = ((i / 3) | 0) % 2 === 0 ? theme.wall : theme.wallStripe;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(p.x + p.nx * outside * dist, p.y + p.ny * outside * dist);
      ctx.lineTo(next.x + next.nx * outside * dist, next.y + next.ny * outside * dist);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 4. Kerb base ring (alternating red/white or yellow/black segments on corners)
  ctx.save();
  for (let i = 0; i < samples.length; i++) {
    if (!track.kerbMask[i]) continue;
    const p = samples[i];
    const next = samples[(i + 1) % samples.length];
    const color = Math.floor(i / 2) % 2 === 0 ? theme.kerbA : theme.kerbB;
    ctx.strokeStyle = color;
    ctx.lineWidth = 14;
    for (const side of [-1, 1]) {
      const offset = halfWidth + 4;
      ctx.beginPath();
      ctx.moveTo(p.x + p.nx * side * offset, p.y + p.ny * side * offset);
      ctx.lineTo(next.x + next.nx * side * offset, next.y + next.ny * side * offset);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 5. Main asphalt roadbed + darker racing groove
  ctx.strokeStyle = theme.asphalt;
  ctx.lineWidth = halfWidth * 2;
  strokeClosedSpline(ctx, samples);

  ctx.strokeStyle = theme.asphaltDark;
  ctx.lineWidth = halfWidth * 1.15;
  strokeClosedSpline(ctx, samples);

  // Crisp edge boundary lines
  ctx.strokeStyle = theme.edgeLine;
  ctx.lineWidth = 3.5;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      const ex = p.x + p.nx * side * (halfWidth - 6);
      const ey = p.y + p.ny * side * (halfWidth - 6);
      if (i === 0) ctx.moveTo(ex, ey);
      else ctx.lineTo(ex, ey);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Subtle dashed centerline on straights
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 3;
  ctx.setLineDash([20, 26]);
  strokeClosedSpline(ctx, samples);
  ctx.restore();

  // 6. Sector checkpoint tarmac stripes (sectors 1 and 2)
  for (let c = 1; c < track.checkpoints.length; c++) {
    const sp = track.checkpoints[c].sample;
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.rotate(sp.angle);
    ctx.strokeStyle = 'rgba(255, 209, 71, 0.42)';
    ctx.lineWidth = 5;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.moveTo(0, -halfWidth + 8);
    ctx.lineTo(0, halfWidth - 8);
    ctx.stroke();
    ctx.restore();
  }

  // 7. Starting grid painted boxes
  for (const slot of track.gridSlots) {
    ctx.save();
    ctx.translate(slot.x, slot.y);
    ctx.rotate(slot.angle);
    ctx.strokeStyle = 'rgba(248, 245, 239, 0.78)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(22, -20);
    ctx.lineTo(34, -20);
    ctx.lineTo(34, 20);
    ctx.lineTo(22, 20);
    ctx.stroke();
    ctx.restore();
  }

  // 8. Iconic Checkered Start / Finish Line at u = 0 (unobstructed in front of the gantry)
  const startSp = samples[0];
  ctx.save();
  ctx.translate(startSp.x, startSp.y);
  ctx.rotate(startSp.angle);
  const cols = 4;
  const rows = 14;
  const cellW = 11.5;
  const cellH = ((halfWidth - 4) * 2) / rows;
  const startX = -(cols * cellW) * 0.5;
  const startY = -(halfWidth - 4);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#faf7f0' : '#14151a';
      ctx.fillRect(startX + c * cellW, startY + r * cellH, cellW + 0.5, cellH + 0.5);
    }
  }
  // Bold sunset-orange border frame around checkered strip
  ctx.strokeStyle = '#ff6a1a';
  ctx.lineWidth = 3;
  ctx.strokeRect(startX - 2, startY, cols * cellW + 4, (halfWidth - 4) * 2);

  // Subtle painted "FINISH" road text just before line
  ctx.save();
  ctx.rotate(-Math.PI * 0.5);
  ctx.fillStyle = 'rgba(255, 250, 240, 0.28)';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FINISH', 0, -40);
  ctx.restore();
  ctx.restore();

  // 9. Brake marker boards (100 / 50) always upright & readable
  for (const bm of track.brakeMarkers) {
    ctx.save();
    ctx.translate(bm.x, bm.y);
    ctx.fillStyle = theme.shadowColor;
    roundRectPath(ctx, -12, -10, 32, 24, 4);
    ctx.fill();
    ctx.fillStyle = '#f8f5ef';
    roundRectPath(ctx, -16, -13, 32, 24, 4);
    ctx.fill();
    ctx.strokeStyle = '#e8382c';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#181a24';
    ctx.font = '900 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bm.label, 0, -1);
    ctx.restore();
  }

  // 10. Grandstands with sunset shadow & spectators
  const crowdColors = ['#ff7a24', '#ffd147', '#4be8ff', '#f5f5f5', '#ff5978', '#3be384'];
  for (const gs of track.stands) {
    ctx.save();
    ctx.translate(gs.x, gs.y);
    ctx.rotate(gs.angle);
    const hw = gs.length * 0.5;
    const hd = gs.depth * 0.5;
    // Shadow
    ctx.fillStyle = theme.shadowColor;
    ctx.fillRect(-hw + 14, -hd + 16, gs.length, gs.depth);
    // Concrete base
    ctx.fillStyle = '#383b47';
    ctx.fillRect(-hw, -hd, gs.length, gs.depth);
    // Tiered rows + spectators
    for (let row = 0; row < 4; row++) {
      const ry = -hd + 8 + row * ((gs.depth - 18) / 4);
      ctx.fillStyle = row % 2 === 0 ? '#4d5263' : '#595f73';
      ctx.fillRect(-hw + 8, ry, gs.length - 16, 10);
      for (let x = -hw + 14; x < hw - 14; x += 11) {
        const idx = Math.abs(Math.floor(x * 7 + row * 13)) % crowdColors.length;
        ctx.fillStyle = crowdColors[idx];
        ctx.beginPath();
        ctx.arc(x, ry + 5, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Roof awning strip on back edge
    ctx.fillStyle = '#e8e2d6';
    ctx.fillRect(-hw, hd - 14, gs.length, 14);
    ctx.fillStyle = '#ff6a1a';
    ctx.fillRect(-hw, hd - 14, gs.length, 4);
    ctx.restore();
  }

  // 11. Trees / foliage props with golden-hour shadows
  for (const prop of track.props) {
    ctx.save();
    // Sunset directional shadow (+12, +14)
    ctx.fillStyle = theme.shadowColor;
    ctx.beginPath();
    ctx.arc(prop.x + 11, prop.y + 13, prop.radius * 1.02, 0, Math.PI * 2);
    ctx.fill();

    // Base crown
    ctx.fillStyle = theme.treeCrown;
    ctx.beginPath();
    ctx.arc(prop.x, prop.y, prop.radius, 0, Math.PI * 2);
    ctx.fill();

    // Warm sunlit highlight on top-left side
    ctx.fillStyle = theme.treeHighlight;
    ctx.beginPath();
    ctx.arc(prop.x - prop.radius * 0.25, prop.y - prop.radius * 0.25, prop.radius * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
  return { canvas, scale, bounds };
}

function drawBoostPads(ctx, track, timeSec) {
  const pulse = (timeSec * 3.2) % 1;
  for (const pad of track.boostPads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    const hw = pad.length * 0.5;
    const hh = pad.width * 0.5;

    // Pad housing
    ctx.fillStyle = 'rgba(12, 24, 38, 0.82)';
    roundRectPath(ctx, -hw, -hh, pad.length, pad.width, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(75, 232, 255, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Animated glowing chevrons
    for (let i = 0; i < 3; i++) {
      const frac = ((i / 3) + pulse) % 1;
      const cx = -hw + 14 + frac * (pad.length - 28);
      const alpha = Math.sin(frac * Math.PI);
      ctx.strokeStyle = i === 1 ? `rgba(255, 214, 72, ${0.4 + alpha * 0.6})` : `rgba(75, 232, 255, ${0.4 + alpha * 0.6})`;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 8, -hh + 8);
      ctx.lineTo(cx + 6, 0);
      ctx.lineTo(cx - 8, hh - 8);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function drawCarSilhouette(ctx, spec, livery, options = {}) {
  const {
    braking = false,
    boostActive = false,
    steer = 0,
    showShadow = true,
    scale = 1,
  } = options;

  ctx.save();
  ctx.scale(scale, scale);

  const hl = spec.length * 0.5;
  const hw = spec.width * 0.5;

  // Sunset drop shadow
  if (showShadow) {
    ctx.save();
    ctx.translate(7, 9);
    ctx.fillStyle = 'rgba(12, 8, 18, 0.44)';
    roundRectPath(ctx, -hl, -hw, spec.length, spec.width, 8);
    ctx.fill();
    ctx.restore();
  }

  // Boost underglow aura
  if (boostActive) {
    const grad = ctx.createRadialGradient(-hl * 0.9, 0, 2, -hl * 0.9, 0, 32);
    grad.addColorStop(0, 'rgba(92, 242, 255, 0.85)');
    grad.addColorStop(0.5, 'rgba(255, 152, 36, 0.45)');
    grad.addColorStop(1, 'rgba(255, 152, 36, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(-hl * 0.9, 0, 32, 0, Math.PI * 2);
    ctx.fill();
  }

  // Four wheels (front wheels visually turn with steering!)
  const wheelCoords = [
    { x: hl * 0.58, y: -hw - 1.5, front: true },
    { x: hl * 0.58, y: hw + 1.5, front: true },
    { x: -hl * 0.58, y: -hw - 1.5, front: false },
    { x: -hl * 0.58, y: hw + 1.5, front: false },
  ];
  ctx.fillStyle = '#14151b';
  for (const w of wheelCoords) {
    ctx.save();
    ctx.translate(w.x, w.y);
    if (w.front) ctx.rotate(steer * 0.34);
    roundRectPath(ctx, -6.5, -3.2, 13, 6.4, 2);
    ctx.fill();
    ctx.restore();
  }

  // Distinct chassis silhouette per class!
  ctx.fillStyle = livery.body;
  ctx.strokeStyle = livery.bodyDark;
  ctx.lineWidth = 2;

  if (spec.chassis === 'proto') {
    // STREAK V12: pointed aerodynamic nose, sculpted sidepods, twin rear fins
    ctx.beginPath();
    ctx.moveTo(hl + 3, 0);
    ctx.quadraticCurveTo(hl - 2, -hw * 0.78, hl * 0.3, -hw);
    ctx.lineTo(-hl * 0.88, -hw * 0.95);
    ctx.lineTo(-hl, -hw * 0.6);
    ctx.lineTo(-hl, hw * 0.6);
    ctx.lineTo(-hl * 0.88, hw * 0.95);
    ctx.lineTo(hl * 0.3, hw);
    ctx.quadraticCurveTo(hl - 2, hw * 0.78, hl + 3, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Twin aero fins on tail
    ctx.fillStyle = livery.accent;
    ctx.fillRect(-hl - 2, -hw + 1, 14, 3.5);
    ctx.fillRect(-hl - 2, hw - 4.5, 14, 3.5);
  } else if (spec.chassis === 'hatch') {
    // SPARK RS: compact wide-body rally hatch with flared arches
    roundRectPath(ctx, -hl, -hw, spec.length, spec.width, 7);
    ctx.fill();
    ctx.stroke();
    // Chunky flared fender accents
    ctx.fillStyle = livery.bodyDark;
    ctx.fillRect(-hl * 0.75, -hw - 1, 16, 3);
    ctx.fillRect(-hl * 0.75, hw - 2, 16, 3);
    ctx.fillRect(hl * 0.28, -hw - 1, 14, 3);
    ctx.fillRect(hl * 0.28, hw - 2, 14, 3);
  } else {
    // APEX GT: sleek mid-engine GT coupe
    ctx.beginPath();
    ctx.moveTo(hl, -hw * 0.65);
    ctx.quadraticCurveTo(hl + 3, 0, hl, hw * 0.65);
    ctx.lineTo(hl * 0.55, hw);
    ctx.lineTo(-hl * 0.8, hw);
    ctx.lineTo(-hl, hw * 0.78);
    ctx.lineTo(-hl, -hw * 0.78);
    ctx.lineTo(-hl * 0.8, -hw);
    ctx.lineTo(hl * 0.55, -hw);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Center racing stripe
  ctx.fillStyle = livery.stripe;
  ctx.fillRect(-hl * 0.86, -3, spec.length * 0.86, 6);

  // Cockpit canopy / windshield
  ctx.fillStyle = livery.cockpit;
  if (spec.chassis === 'proto') {
    ctx.beginPath();
    ctx.ellipse(2, 0, 12, 7.2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (spec.chassis === 'hatch') {
    roundRectPath(ctx, -10, -hw * 0.64, 21, hw * 1.28, 4);
    ctx.fill();
    // Roof scoop
    ctx.fillStyle = livery.accent;
    ctx.fillRect(-6, -3, 8, 6);
  } else {
    roundRectPath(ctx, -10, -hw * 0.62, 23, hw * 1.24, 5);
    ctx.fill();
  }

  // Windshield specular glint
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.beginPath();
  ctx.moveTo(4, -hw * 0.45);
  ctx.lineTo(10, -hw * 0.38);
  ctx.lineTo(8, hw * 0.38);
  ctx.lineTo(4, hw * 0.45);
  ctx.closePath();
  ctx.fill();

  // Rear wing (GT coupe & prototype)
  if (spec.chassis !== 'hatch') {
    ctx.fillStyle = '#181a24';
    ctx.fillRect(-hl - 2, -hw + 1, 6, spec.width - 2);
    ctx.fillStyle = livery.accent;
    ctx.fillRect(-hl - 1, -hw + 2, 2.5, spec.width - 4);
  }

  // Headlights
  ctx.fillStyle = '#fff9d6';
  ctx.fillRect(hl - 3.5, -hw * 0.68, 3.5, 4.5);
  ctx.fillRect(hl - 3.5, hw * 0.68 - 4.5, 3.5, 4.5);

  // Tail / Brake lights with bright red bloom when braking!
  if (braking) {
    ctx.fillStyle = 'rgba(255, 48, 48, 0.45)';
    ctx.beginPath();
    ctx.arc(-hl - 3, -hw * 0.56, 8, 0, Math.PI * 2);
    ctx.arc(-hl - 3, hw * 0.56, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff3838';
  } else {
    ctx.fillStyle = '#a82222';
  }
  ctx.fillRect(-hl, -hw * 0.66, 3, 5);
  ctx.fillRect(-hl, hw * 0.66 - 5, 3, 5);

  ctx.restore();
}

function drawStartGantry(ctx, track, race) {
  const sp = track.samples[0];
  const hw = track.halfWidth;

  ctx.save();
  ctx.translate(sp.x, sp.y);
  ctx.rotate(sp.angle);
  // Position gantry just past the checkered finish strip so the checkered pattern stays 100% visible
  ctx.translate(42, 0);

  // Shadow on tarmac
  ctx.fillStyle = 'rgba(10, 8, 16, 0.32)';
  ctx.fillRect(16, -hw - 26, 22, (hw + 26) * 2);

  // Support pylons outside track edges
  ctx.fillStyle = '#3d4152';
  ctx.fillRect(-10, -hw - 32, 20, 24);
  ctx.fillRect(-10, hw + 8, 20, 24);

  // Overhead truss beam
  ctx.fillStyle = '#1b1f2c';
  roundRectPath(ctx, -12, -hw - 22, 24, (hw + 22) * 2, 5);
  ctx.fill();
  ctx.strokeStyle = '#ff6a1a';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // 5 Race start lights on gantry
  let litRed = 0;
  let allGreen = false;
  if (race.phase === 'countdown') {
    const elapsed = 2.55 - race.countdownTimer;
    litRed = Math.min(5, Math.max(1, Math.ceil((elapsed / 2.55) * 5)));
  } else if (race.goBannerTimer > 0) {
    allGreen = true;
  }

  for (let i = 0; i < 5; i++) {
    const ly = -56 + i * 28;
    ctx.fillStyle = '#0d0f15';
    ctx.beginPath();
    ctx.arc(0, ly, 7.5, 0, Math.PI * 2);
    ctx.fill();

    if (allGreen) {
      ctx.fillStyle = '#3be384';
      ctx.shadowColor = '#3be384';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(0, ly, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else if (i < litRed) {
      ctx.fillStyle = '#ff3838';
      ctx.shadowColor = '#ff3838';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(0, ly, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else {
      ctx.fillStyle = '#3d2424';
      ctx.beginPath();
      ctx.arc(0, ly, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawMinimap(ctx, track, cars) {
  const x = VIEW_W - 208;
  const y = VIEW_H - 188;
  const w = 184;
  const h = 166;

  ctx.save();
  ctx.fillStyle = HUD_COLORS.panelBg;
  ctx.strokeStyle = HUD_COLORS.panelBorder;
  ctx.lineWidth = 2;
  roundRectPath(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();

  // Compute uniform scale to fit track cleanly inside panel
  const pad = 20;
  const tw = track.bounds.width - 620;
  const th = track.bounds.height - 620;
  const scale = Math.min((w - pad * 2) / tw, (h - pad * 2) / th);
  const cx = (track.bounds.minX + track.bounds.maxX) * 0.5;
  const cy = (track.bounds.minY + track.bounds.maxY) * 0.5;
  const ox = x + w * 0.5;
  const oy = y + h * 0.5 + 4;

  const toMap = (wx, wy) => ({
    mx: ox + (wx - cx) * scale,
    my: oy + (wy - cy) * scale,
  });

  // Track label
  ctx.fillStyle = HUD_COLORS.textMuted;
  ctx.font = '800 10px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(track.name, x + 12, y + 17);

  // Track outer dark outline + bright inner track ribbon
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  track.minimapPoints.forEach((p, idx) => {
    const m = toMap(p.x, p.y);
    if (idx === 0) ctx.moveTo(m.mx, m.my);
    else ctx.lineTo(m.mx, m.my);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.strokeStyle = '#d9dce6';
  ctx.lineWidth = 5.5;
  ctx.stroke();

  // Boost pad ticks on minimap
  for (const padObj of track.boostPads) {
    const m = toMap(padObj.x, padObj.y);
    ctx.fillStyle = HUD_COLORS.accentCyan;
    ctx.beginPath();
    ctx.arc(m.mx, m.my, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Finish line bar on minimap
  const startP = track.samples[0];
  const sm = toMap(startP.x, startP.y);
  ctx.strokeStyle = HUD_COLORS.accentOrange;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(sm.mx - startP.nx * 7, sm.my - startP.ny * 7);
  ctx.lineTo(sm.mx + startP.nx * 7, sm.my + startP.ny * 7);
  ctx.stroke();

  // Cars on minimap (AI first, player on top with white halo)
  for (const car of cars) {
    if (car.isPlayer) continue;
    const m = toMap(car.x, car.y);
    ctx.fillStyle = car.livery.body;
    ctx.strokeStyle = '#0d0f16';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(m.mx, m.my, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  const player = cars.find((c) => c.isPlayer);
  if (player) {
    const m = toMap(player.x, player.y);
    ctx.fillStyle = player.livery.body;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(m.mx, m.my, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawHud(ctx, race, muted) {
  const player = race.playerCar;

  ctx.save();

  // --- TOP-LEFT: Position + Compact Standings Strip ---
  ctx.fillStyle = HUD_COLORS.panelBg;
  ctx.strokeStyle = HUD_COLORS.panelBorder;
  ctx.lineWidth = 2;
  roundRectPath(ctx, 22, 18, 212, 86, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = HUD_COLORS.textMuted;
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('POS', 36, 40);

  ctx.fillStyle = player.position === 1 ? HUD_COLORS.accentGold : HUD_COLORS.textMain;
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.fillText(String(player.position), 74, 58);

  ctx.fillStyle = HUD_COLORS.textMuted;
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText(`/${race.cars.length}`, 102, 56);

  // Mini color dots showing live order P1..P4 with generous spacing
  const ordered = [...race.cars].sort((a, b) => a.position - b.position);
  ordered.forEach((c, idx) => {
    const cx = 34 + idx * 48;
    const cy = 82;
    ctx.fillStyle = c.livery.body;
    ctx.beginPath();
    ctx.arc(cx + 5, cy, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c.isPlayer ? '#ffffff' : HUD_COLORS.textMuted;
    ctx.font = c.isPlayer ? '800 11px system-ui, sans-serif' : '700 10px system-ui, sans-serif';
    ctx.fillText(c.name.slice(0, 3), cx + 13, cy + 4);
  });

  // --- TOP-CENTER: Large Unmistakable LAP Counter ---
  const lapW = 216;
  const lapX = (VIEW_W - lapW) * 0.5;
  ctx.fillStyle = HUD_COLORS.panelBg;
  ctx.strokeStyle = HUD_COLORS.panelBorder;
  ctx.lineWidth = 2;
  roundRectPath(ctx, lapX, 18, lapW, 64, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = HUD_COLORS.accentOrange;
  ctx.font = '900 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('LAP', lapX + 50, 56);

  ctx.fillStyle = HUD_COLORS.textMain;
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.fillText(`${Math.min(player.lap, race.totalLaps)}/${race.totalLaps}`, lapX + 134, 62);

  // --- TOP-RIGHT: Speedometer (km/h) + Speed/RPM Bar ---
  const spdW = 224;
  const spdX = VIEW_W - spdW - 22;
  ctx.fillStyle = HUD_COLORS.panelBg;
  ctx.strokeStyle = player.boostTimer > 0 ? HUD_COLORS.accentCyan : HUD_COLORS.panelBorder;
  ctx.lineWidth = 2;
  roundRectPath(ctx, spdX, 18, spdW, 86, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = player.boostTimer > 0 ? HUD_COLORS.accentCyan : HUD_COLORS.textMain;
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(player.kmh), spdX + 144, 64);

  ctx.fillStyle = HUD_COLORS.textMuted;
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('KM/H', spdX + 150, 62);

  // Segmented speed bar
  const barX = spdX + 16;
  const barY = 78;
  const barW = spdW - 32;
  const segments = 14;
  const segGap = 4;
  const segW = (barW - segGap * (segments - 1)) / segments;
  const fillFrac = Math.min(1, player.kmh / 230);
  const litSegs = Math.round(fillFrac * segments);

  for (let i = 0; i < segments; i++) {
    const sx = barX + i * (segW + segGap);
    if (i < litSegs) {
      if (player.boostTimer > 0) ctx.fillStyle = HUD_COLORS.accentCyan;
      else if (i >= 11) ctx.fillStyle = HUD_COLORS.accentRed;
      else if (i >= 8) ctx.fillStyle = HUD_COLORS.accentOrange;
      else if (i >= 5) ctx.fillStyle = HUD_COLORS.accentGold;
      else ctx.fillStyle = HUD_COLORS.accentGreen;
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    }
    roundRectPath(ctx, sx, barY, segW, 11, 3);
    ctx.fill();
  }

  // --- BOTTOM-LEFT: Current Lap & Best Lap Times ---
  ctx.fillStyle = HUD_COLORS.panelBg;
  ctx.strokeStyle = HUD_COLORS.panelBorder;
  ctx.lineWidth = 2;
  roundRectPath(ctx, 22, VIEW_H - 96, 248, 74, 14);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.fillStyle = HUD_COLORS.textMuted;
  ctx.fillText('TIME', 38, VIEW_H - 64);
  ctx.fillText('BEST', 38, VIEW_H - 36);

  ctx.font = '900 22px monospace';
  ctx.fillStyle = HUD_COLORS.textMain;
  ctx.fillText(formatRaceTime(player.currentLapTime), 96, VIEW_H - 62);
  ctx.fillStyle = HUD_COLORS.accentGold;
  ctx.fillText(formatRaceTime(player.bestLapTime), 96, VIEW_H - 34);

  // Tiny mute indicator if muted
  if (muted) {
    ctx.fillStyle = HUD_COLORS.panelBg;
    roundRectPath(ctx, 280, VIEW_H - 54, 78, 30, 8);
    ctx.fill();
    ctx.fillStyle = HUD_COLORS.textMuted;
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MUTED', 319, VIEW_H - 35);
  }

  // --- STATUS CALLOUT PILLS (anchored cleanly below top-center lap bar, off the car) ---
  const badges = [];
  if (player.wrongWay) badges.push({ text: 'WRONG WAY!', bg: '#d92626', fg: '#ffffff' });
  if (player.boostTimer > 0) badges.push({ text: 'BOOST!', bg: '#11a6d4', fg: '#ffffff' });
  if (player.drifting) badges.push({ text: 'DRIFT', bg: '#ff6a1a', fg: '#ffffff' });
  if (player.slipstream) badges.push({ text: 'SLIPSTREAM', bg: '#20b6d9', fg: '#ffffff' });

  let badgeY = 94;
  for (const b of badges.slice(0, 2)) {
    const bw = Math.max(132, b.text.length * 14 + 34);
    const bx = (VIEW_W - bw) * 0.5;
    ctx.fillStyle = b.bg;
    roundRectPath(ctx, bx, badgeY, bw, 32, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = b.fg;
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(b.text, VIEW_W * 0.5, badgeY + 22);
    badgeY += 38;
  }

  // Lap flash banner
  if (race.lapFlashTimer > 0 && race.lapFlashText) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, race.lapFlashTimer * 1.4);
    ctx.fillStyle = 'rgba(14, 16, 24, 0.85)';
    roundRectPath(ctx, VIEW_W * 0.5 - 150, 146, 300, 48, 12);
    ctx.fill();
    ctx.strokeStyle = HUD_COLORS.accentGold;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = HUD_COLORS.accentGold;
    ctx.font = '900 28px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(race.lapFlashText, VIEW_W * 0.5, 179);
    ctx.restore();
  }

  // --- COUNTDOWN & GO! OVERLAY ---
  if (race.phase === 'countdown') {
    const num = Math.max(1, Math.ceil(race.countdownTimer / 0.85));
    const sub = (race.countdownTimer % 0.85) / 0.85;
    const scale = 0.92 + sub * 0.28;
    ctx.save();
    ctx.translate(VIEW_W * 0.5, VIEW_H * 0.36);
    ctx.scale(scale, scale);
    ctx.font = '900 132px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 12;
    ctx.strokeStyle = 'rgba(12, 14, 22, 0.88)';
    ctx.strokeText(String(num), 0, 0);
    ctx.fillStyle = num === 1 ? '#ff4d3b' : '#ffd147';
    ctx.fillText(String(num), 0, 0);
    ctx.restore();
  } else if (race.goBannerTimer > 0) {
    const t = race.goBannerTimer / 1.15;
    ctx.save();
    ctx.translate(VIEW_W * 0.5, VIEW_H * 0.27);
    // Stylized speed afterimages
    for (const [dx, alpha] of [
      [-28, 0.24 * t],
      [-13, 0.44 * t],
    ]) {
      ctx.globalAlpha = alpha;
      ctx.font = 'italic 900 132px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#4be8ff';
      ctx.fillText('GO!', dx, 0);
    }
    ctx.globalAlpha = Math.min(1, t * 1.4);
    ctx.font = 'italic 900 132px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 12;
    ctx.strokeStyle = 'rgba(10, 16, 20, 0.9)';
    ctx.strokeText('GO!', 0, 0);
    ctx.fillStyle = '#3be384';
    ctx.fillText('GO!', 0, 0);
    ctx.restore();
  }

  // --- BOTTOM-RIGHT: Minimap ---
  drawMinimap(ctx, race.track, race.cars);

  ctx.restore();
}

export function drawTitleOverlay(ctx, selectedClassId, selectedTrackId, pointer) {
  const buttons = [];

  ctx.save();
  // Subtle gradient scrim so live demo circuit glows underneath while UI stays ultra crisp
  const scrim = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  scrim.addColorStop(0, 'rgba(14, 12, 22, 0.78)');
  scrim.addColorStop(0.5, 'rgba(14, 12, 22, 0.58)');
  scrim.addColorStop(1, 'rgba(14, 12, 22, 0.86)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Title Logo: VELOCITY LOOP
  ctx.save();
  ctx.textAlign = 'center';
  const titleGrad = ctx.createLinearGradient(340, 62, 940, 148);
  titleGrad.addColorStop(0, '#ffd147');
  titleGrad.addColorStop(0.45, '#ff7a24');
  titleGrad.addColorStop(1, '#ff3b5c');

  ctx.font = 'italic 900 84px system-ui, sans-serif';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(12, 10, 18, 0.9)';
  ctx.strokeText('VELOCITY LOOP', VIEW_W * 0.5, 118);
  ctx.fillStyle = titleGrad;
  ctx.fillText('VELOCITY LOOP', VIEW_W * 0.5, 118);

  ctx.fillStyle = '#e7dfd3';
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText('TOP-DOWN CIRCUIT RACING  •  3 LAPS  •  DRIFT, DRAFT & BOOST', VIEW_W * 0.5, 152);
  ctx.restore();

  // --- TRACK SELECTOR ---
  ctx.fillStyle = HUD_COLORS.textMuted;
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SELECT CIRCUIT', VIEW_W * 0.5, 194);

  const trackW = 248;
  const trackH = 66;
  const trackGap = 24;
  const trackStartX = (VIEW_W - (trackW * 2 + trackGap)) * 0.5;
  TRACK_DEFINITIONS.forEach((td, i) => {
    const bx = trackStartX + i * (trackW + trackGap);
    const by = 206;
    const selected = td.id === selectedTrackId;
    const hovered = pointer.x >= bx && pointer.x <= bx + trackW && pointer.y >= by && pointer.y <= by + trackH;

    ctx.fillStyle = selected ? 'rgba(255, 106, 26, 0.26)' : hovered ? 'rgba(255, 255, 255, 0.12)' : HUD_COLORS.panelBg;
    ctx.strokeStyle = selected ? HUD_COLORS.accentOrange : HUD_COLORS.panelBorder;
    ctx.lineWidth = selected ? 3 : 1.5;
    roundRectPath(ctx, bx, by, trackW, trackH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = HUD_COLORS.textMain;
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.fillText(td.id === 'sunset' ? 'SUNSET LOOP' : 'CANYON HAIRPIN', bx + 18, by + 30);
    ctx.fillStyle = selected ? HUD_COLORS.accentGold : HUD_COLORS.textMuted;
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText(td.id === 'sunset' ? 'FAST GP CIRCUIT' : 'TECHNICAL SWITCHBACK', bx + 18, by + 50);

    buttons.push({ action: 'track', value: td.id, x: bx, y: by, w: trackW, h: trackH });
  });

  // --- CAR CLASS SELECTOR ---
  ctx.fillStyle = HUD_COLORS.textMuted;
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SELECT MACHINE', VIEW_W * 0.5, 304);

  const cardW = 264;
  const cardH = 188;
  const cardGap = 22;
  const cardStartX = (VIEW_W - (cardW * 3 + cardGap * 2)) * 0.5;

  CAR_CLASSES.forEach((carClass, i) => {
    const bx = cardStartX + i * (cardW + cardGap);
    const by = 318;
    const selected = carClass.id === selectedClassId;
    const hovered = pointer.x >= bx && pointer.x <= bx + cardW && pointer.y >= by && pointer.y <= by + cardH;

    ctx.fillStyle = selected ? 'rgba(255, 106, 26, 0.24)' : hovered ? 'rgba(255, 255, 255, 0.12)' : HUD_COLORS.panelBg;
    ctx.strokeStyle = selected ? HUD_COLORS.accentOrange : HUD_COLORS.panelBorder;
    ctx.lineWidth = selected ? 3 : 1.5;
    roundRectPath(ctx, bx, by, cardW, cardH, 14);
    ctx.fill();
    ctx.stroke();

    // Car silhouette preview
    ctx.save();
    ctx.translate(bx + cardW * 0.5, by + 52);
    drawCarSilhouette(ctx, carClass, PLAYER_LIVERY, { scale: 1.55, showShadow: false });
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = HUD_COLORS.textMain;
    ctx.font = '900 19px system-ui, sans-serif';
    ctx.fillText(carClass.name, bx + cardW * 0.5, by + 102);

    ctx.fillStyle = HUD_COLORS.accentGold;
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.fillText(carClass.tagline, bx + cardW * 0.5, by + 119);

    // 3 Stat bars: SPD, ACC, DRF
    const rows = [
      ['SPD', carClass.stats.speed],
      ['ACC', carClass.stats.accel],
      ['DRF', carClass.stats.drift],
    ];
    rows.forEach(([label, val], rIdx) => {
      const ry = by + 134 + rIdx * 16;
      ctx.textAlign = 'left';
      ctx.fillStyle = HUD_COLORS.textMuted;
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.fillText(label, bx + 24, ry + 9);
      for (let s = 0; s < 5; s++) {
        ctx.fillStyle = s < val ? HUD_COLORS.accentOrange : 'rgba(255, 255, 255, 0.16)';
        roundRectPath(ctx, bx + 64 + s * 34, ry, 28, 9, 3);
        ctx.fill();
      }
    });

    buttons.push({ action: 'car', value: carClass.id, x: bx, y: by, w: cardW, h: cardH });
  });

  // --- START BUTTON ---
  const startW = 420;
  const startH = 62;
  const startX = (VIEW_W - startW) * 0.5;
  const startY = 538;
  const startHover = pointer.x >= startX && pointer.x <= startX + startW && pointer.y >= startY && pointer.y <= startY + startH;

  const btnGrad = ctx.createLinearGradient(startX, startY, startX + startW, startY);
  btnGrad.addColorStop(0, startHover ? '#ff8833' : '#ff6a1a');
  btnGrad.addColorStop(1, startHover ? '#ff546c' : '#e8384f');
  ctx.fillStyle = btnGrad;
  roundRectPath(ctx, startX, startY, startW, startH, 16);
  ctx.fill();
  ctx.strokeStyle = '#fff1d6';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillText('CLICK OR PRESS ENTER TO START', VIEW_W * 0.5, startY + 39);
  buttons.push({ action: 'start', value: true, x: startX, y: startY, w: startW, h: startH });

  // Controls guide footer
  ctx.fillStyle = '#d4d0de';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText(
    'W/S or ↑/↓: GAS & BRAKE   •   A/D or ←/→: STEER   •   SPACE: DRIFT   •   R: RESTART   •   P: PAUSE   •   M: MUTE',
    VIEW_W * 0.5,
    648,
  );

  ctx.restore();
  return buttons;
}

export function drawFinishOverlay(ctx, race) {
  const results = race.results || [];
  const playerRow = results.find((r) => r.isPlayer) || results[0];
  const pos = playerRow ? playerRow.position : race.playerCar.position;

  ctx.save();
  // Dimmed backdrop over live sunset track & checkered finish line
  ctx.fillStyle = 'rgba(12, 13, 22, 0.58)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Main results card
  const cw = 760;
  const ch = 490;
  const cx = (VIEW_W - cw) * 0.5;
  const cy = (VIEW_H - ch) * 0.5;

  ctx.fillStyle = 'rgba(18, 20, 32, 0.94)';
  ctx.strokeStyle = pos === 1 ? HUD_COLORS.accentGold : HUD_COLORS.accentOrange;
  ctx.lineWidth = 3;
  roundRectPath(ctx, cx, cy, cw, ch, 20);
  ctx.fill();
  ctx.stroke();

  // Checkered ribbon accent along card top
  ctx.save();
  roundRectPath(ctx, cx + 2, cy + 2, cw - 4, 16, 18);
  ctx.clip();
  for (let i = 0; i < 48; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f8f5ef' : '#181a24';
    ctx.fillRect(cx + i * 16, cy + 2, 16, 16);
  }
  ctx.restore();

  // Header: FINISH! 1st
  ctx.textAlign = 'center';
  ctx.font = 'italic 900 62px system-ui, sans-serif';
  ctx.fillStyle = pos === 1 ? HUD_COLORS.accentGold : HUD_COLORS.accentOrange;
  ctx.fillText(`FINISH!  ${ordinal(pos)}`, VIEW_W * 0.5, cy + 92);

  ctx.fillStyle = HUD_COLORS.textMuted;
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillText(
    `${race.track.name}  •  ${race.totalLaps} LAPS COMPLETE  •  BEST LAP ${formatRaceTime(playerRow ? playerRow.bestLap : null)}`,
    VIEW_W * 0.5,
    cy + 124,
  );

  // Table column headers
  const tableX = cx + 44;
  const tableW = cw - 88;
  const headerY = cy + 166;
  ctx.textAlign = 'left';
  ctx.fillStyle = HUD_COLORS.textMuted;
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.fillText('POS', tableX + 12, headerY);
  ctx.fillText('DRIVER', tableX + 82, headerY);
  ctx.fillText('MACHINE', tableX + 242, headerY);
  ctx.fillText('RACE TIME', tableX + 398, headerY);
  ctx.fillText('BEST LAP', tableX + 548, headerY);

  // 4 Driver rows
  results.forEach((row, i) => {
    const ry = cy + 182 + i * 56;
    ctx.fillStyle = row.isPlayer ? 'rgba(255, 106, 26, 0.25)' : 'rgba(255, 255, 255, 0.05)';
    ctx.strokeStyle = row.isPlayer ? HUD_COLORS.accentOrange : 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = row.isPlayer ? 2 : 1;
    roundRectPath(ctx, tableX, ry, tableW, 46, 10);
    ctx.fill();
    ctx.stroke();

    // Position
    ctx.textAlign = 'left';
    ctx.fillStyle = row.position === 1 ? HUD_COLORS.accentGold : HUD_COLORS.textMain;
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText(ordinal(row.position), tableX + 12, ry + 31);

    // Color swatch + Driver name
    ctx.fillStyle = row.color;
    roundRectPath(ctx, tableX + 82, ry + 13, 18, 20, 4);
    ctx.fill();
    ctx.fillStyle = HUD_COLORS.textMain;
    ctx.font = '900 19px system-ui, sans-serif';
    ctx.fillText(row.isPlayer ? 'YOU' : row.name, tableX + 112, ry + 30);

    // Car class
    ctx.fillStyle = HUD_COLORS.textMuted;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(row.className, tableX + 242, ry + 29);

    // Total Time
    ctx.fillStyle = HUD_COLORS.textMain;
    ctx.font = '900 19px monospace';
    ctx.fillText(formatRaceTime(row.totalTime), tableX + 398, ry + 30);

    // Best Lap
    ctx.fillStyle = row.isPlayer ? HUD_COLORS.accentGold : '#c9c5d4';
    ctx.font = '800 18px monospace';
    ctx.fillText(formatRaceTime(row.bestLap), tableX + 548, ry + 30);
  });

  // Footer CTA
  ctx.textAlign = 'center';
  ctx.fillStyle = HUD_COLORS.accentOrange;
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.fillText('PRESS ENTER OR R TO RACE AGAIN', VIEW_W * 0.5, cy + ch - 44);
  ctx.fillStyle = HUD_COLORS.textMuted;
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('PRESS ESC FOR TITLE SCREEN', VIEW_W * 0.5, cy + ch - 18);

  ctx.restore();
}

export function drawPauseOverlay(ctx) {
  ctx.save();
  ctx.fillStyle = 'rgba(12, 13, 22, 0.65)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  ctx.fillStyle = HUD_COLORS.panelBg;
  ctx.strokeStyle = HUD_COLORS.accentOrange;
  ctx.lineWidth = 3;
  roundRectPath(ctx, VIEW_W * 0.5 - 210, VIEW_H * 0.5 - 95, 420, 190, 18);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = HUD_COLORS.textMain;
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText('PAUSED', VIEW_W * 0.5, VIEW_H * 0.5 - 22);

  ctx.fillStyle = HUD_COLORS.accentGold;
  ctx.font = '800 18px system-ui, sans-serif';
  ctx.fillText('P / ESC: RESUME   •   R: RESTART', VIEW_W * 0.5, VIEW_H * 0.5 + 32);

  ctx.fillStyle = HUD_COLORS.textMuted;
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText('M: TOGGLE SOUND', VIEW_W * 0.5, VIEW_H * 0.5 + 66);
  ctx.restore();
}

export function renderFrame(ctx, state) {
  const { race, bakedTrack, effects, camera, screen, timeSec, muted, selectedClassId, selectedTrackId, pointer } = state;

  ctx.save();
  ctx.fillStyle = race.track.theme.grassBase;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // --- WORLD CAMERA TRANSFORM ---
  ctx.save();
  ctx.translate(VIEW_W * 0.5, VIEW_H * 0.5);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  // Baked track layer
  const { canvas: trackImg, scale, bounds } = bakedTrack;
  ctx.drawImage(
    trackImg,
    0,
    0,
    trackImg.width,
    trackImg.height,
    bounds.minX,
    bounds.minY,
    trackImg.width / scale,
    trackImg.height / scale,
  );

  // Dynamic road overlays
  drawBoostPads(ctx, race.track, timeSec);
  effects.drawWorldSkids(ctx);
  effects.drawSlipstreamTrails(ctx, race.cars);

  // Cars sorted by y so shadows/bodies layer naturally
  const drawCars = [...race.cars].sort((a, b) => a.y - b.y);
  for (const car of drawCars) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle + car.visualSlip);
    drawCarSilhouette(ctx, car.spec, car.livery, {
      braking: car.brake > 0.1 || (car.drifting && car.speed > 180),
      boostActive: car.boostTimer > 0,
      steer: car.steer,
      showShadow: true,
    });
    ctx.restore();

    // Subtle floating player indicator triangle when racing closely in a pack
    if (car.isPlayer && screen === 'racing') {
      ctx.save();
      ctx.translate(car.x, car.y - 36);
      ctx.fillStyle = '#ffd147';
      ctx.strokeStyle = '#14151c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 7);
      ctx.lineTo(-6, -4);
      ctx.lineTo(6, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // Overhead Start/Finish Gantry (cars drive beneath it!)
  drawStartGantry(ctx, race.track, race);

  // World particles on top of cars
  effects.drawWorldParticles(ctx);

  ctx.restore();

  // --- WARM SUNSET GOLDEN-HOUR ATMOSPHERE ---
  const sunGrad = ctx.createLinearGradient(0, 0, VIEW_W, VIEW_H);
  sunGrad.addColorStop(0, race.track.theme.sunsetTint);
  sunGrad.addColorStop(0.6, 'rgba(255, 160, 80, 0.02)');
  sunGrad.addColorStop(1, 'rgba(20, 12, 34, 0.22)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // --- SPEED LINES ---
  if (screen === 'racing' || screen === 'finish') {
    effects.drawSpeedLines(ctx, race.playerCar.kmh, race.playerCar.boostTimer > 0);
  }

  // --- SCREEN OVERLAYS & HUD ---
  let titleButtons = [];
  if (screen === 'title') {
    titleButtons = drawTitleOverlay(ctx, selectedClassId, selectedTrackId, pointer);
  } else if (screen === 'racing') {
    drawHud(ctx, race, muted);
  } else if (screen === 'paused') {
    drawHud(ctx, race, muted);
    drawPauseOverlay(ctx);
  } else if (screen === 'finish') {
    drawHud(ctx, race, muted);
    drawFinishOverlay(ctx, race);
  }

  ctx.restore();
  return titleButtons;
}
