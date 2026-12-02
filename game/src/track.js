// Circuit spline geometry, kerbs, gravel zones, checkpoints, boost pads, props, and minimap helpers.

import { TRACK_THEMES } from './config.js';
import { createRandom } from './random.js';

export const TRACK_DEFINITIONS = [
  {
    id: 'sunset',
    themeKey: 'sunset',
    halfWidth: 104,
    boostUs: [0.065, 0.725],
    checkpointUs: [0.0, 0.34, 0.68],
    // Counter-clockwise circuit: long bottom Main Straight heading East (+x),
    // sweeping Turn 1, upper-east S-curves, dramatic Northern Hairpin, wide West Sweeper.
    controlPoints: [
      [-640, 720],
      [-140, 720],
      [340, 720],
      [780, 720],
      [1130, 570],
      [1210, 220],
      [960, -100],
      [640, -30],
      [470, -330],
      [280, -660],
      [-50, -780],
      [-260, -560],
      [-120, -230],
      [-510, -150],
      [-960, -340],
      [-1190, -20],
      [-1070, 450],
    ],
    // Index of the dramatic hairpin (approximate u for shots & gravel emphasis)
    hairpinU: 0.455,
    grandstands: [
      { u: 0.04, side: 1, length: 320, depth: 76 },
      { u: 0.96, side: -1, length: 240, depth: 66 },
      { u: 0.455, side: -1, length: 210, depth: 62 },
    ],
  },
  {
    id: 'canyon',
    themeKey: 'canyon',
    halfWidth: 96,
    boostUs: [0.07, 0.58],
    checkpointUs: [0.0, 0.35, 0.7],
    // Technical switchback circuit with twin hairpins & quick esses.
    controlPoints: [
      [-560, 680],
      [-80, 680],
      [380, 680],
      [760, 620],
      [980, 340],
      [760, 120],
      [420, 180],
      [360, -110],
      [760, -240],
      [940, -560],
      [560, -760],
      [120, -610],
      [-180, -760],
      [-620, -660],
      [-860, -340],
      [-560, -100],
      [-940, 160],
      [-1040, 500],
    ],
    hairpinU: 0.41,
    grandstands: [
      { u: 0.045, side: 1, length: 280, depth: 70 },
      { u: 0.41, side: -1, length: 190, depth: 60 },
    ],
  },
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function sampleClosedSpline(controlPoints, rawStepsPerSeg = 26) {
  const n = controlPoints.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = controlPoints[(i - 1 + n) % n];
    const p1 = controlPoints[i];
    const p2 = controlPoints[(i + 1) % n];
    const p3 = controlPoints[(i + 2) % n];
    for (let s = 0; s < rawStepsPerSeg; s++) {
      const t = s / rawStepsPerSeg;
      raw.push({
        x: catmullRom(p0[0], p1[0], p2[0], p3[0], t),
        y: catmullRom(p0[1], p1[1], p2[1], p3[1], t),
      });
    }
  }
  return raw;
}

function resampleUniform(raw, sampleCount = 720) {
  const m = raw.length;
  const cum = [0];
  let total = 0;
  for (let i = 0; i < m; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % m];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    cum.push(total);
  }

  const samples = [];
  let cursor = 0;
  for (let i = 0; i < sampleCount; i++) {
    const target = (i / sampleCount) * total;
    while (cursor < m - 1 && cum[cursor + 1] < target) cursor++;
    const segLen = Math.max(1e-6, cum[cursor + 1] - cum[cursor]);
    const frac = (target - cum[cursor]) / segLen;
    const a = raw[cursor];
    const b = raw[(cursor + 1) % m];
    samples.push({
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
      s: target,
      u: i / sampleCount,
    });
  }

  // Compute smooth tangents, normals, and signed curvature
  for (let i = 0; i < sampleCount; i++) {
    const prev = samples[(i - 2 + sampleCount) % sampleCount];
    const next = samples[(i + 2) % sampleCount];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len;
    const ty = dy / len;
    samples[i].tx = tx;
    samples[i].ty = ty;
    samples[i].nx = -ty; // Right-hand normal in screen coordinates (+y down)
    samples[i].ny = tx;
    samples[i].angle = Math.atan2(ty, tx);
  }

  const stepLen = total / sampleCount;
  for (let i = 0; i < sampleCount; i++) {
    const prev = samples[(i - 3 + sampleCount) % sampleCount];
    const next = samples[(i + 3) % sampleCount];
    let dAngle = next.angle - prev.angle;
    while (dAngle > Math.PI) dAngle -= Math.PI * 2;
    while (dAngle < -Math.PI) dAngle += Math.PI * 2;
    samples[i].curvature = dAngle / (6 * stepLen);
  }

  return { samples, totalLength: total, stepLen };
}

export function buildTrack(trackId = 'sunset', seed = 1) {
  const def = TRACK_DEFINITIONS.find((d) => d.id === trackId) || TRACK_DEFINITIONS[0];
  const theme = TRACK_THEMES[def.themeKey];
  const raw = sampleClosedSpline(def.controlPoints, 28);
  const { samples, totalLength, stepLen } = resampleUniform(raw, 720);
  const count = samples.length;

  // Shift u=0 so the finish line sits right near the middle of the Main Straight (x ~ 260, y ~ 720)
  let startIndex = 0;
  let bestScore = Infinity;
  for (let i = 0; i < count; i++) {
    const p = samples[i];
    // Prefer bottom main straight heading East (tx > 0.95)
    if (p.tx > 0.95 && p.y > 400) {
      const dist = Math.hypot(p.x - 240, p.y - 720);
      if (dist < bestScore) {
        bestScore = dist;
        startIndex = i;
      }
    }
  }

  const ordered = [];
  for (let i = 0; i < count; i++) {
    const src = samples[(startIndex + i) % count];
    ordered.push({
      ...src,
      index: i,
      s: i * stepLen,
      u: i / count,
    });
  }

  // Compute world bounding box with generous scenery margin
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of ordered) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const margin = 420;
  const bounds = {
    minX: minX - margin,
    minY: minY - margin,
    maxX: maxX + margin,
    maxY: maxY + margin,
    width: maxX - minX + margin * 2,
    height: maxY - minY + margin * 2,
  };

  function sampleAtU(u) {
    const wrapped = ((u % 1) + 1) % 1;
    const f = wrapped * count;
    const i0 = Math.floor(f) % count;
    const i1 = (i0 + 1) % count;
    const frac = f - Math.floor(f);
    const a = ordered[i0];
    const b = ordered[i1];
    let da = b.angle - a.angle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const angle = a.angle + da * frac;
    const tx = Math.cos(angle);
    const ty = Math.sin(angle);
    return {
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
      tx,
      ty,
      nx: -ty,
      ny: tx,
      angle,
      curvature: a.curvature + (b.curvature - a.curvature) * frac,
      u: wrapped,
      s: wrapped * totalLength,
      index: i0,
    };
  }

  function worldPointAt(u, lateralOffset = 0) {
    const sp = sampleAtU(u);
    return {
      x: sp.x + sp.nx * lateralOffset,
      y: sp.y + sp.ny * lateralOffset,
      angle: sp.angle,
      sp,
    };
  }

  // Fast nearest-sample lookup with optional hint index
  function findNearest(x, y, hintIndex = -1) {
    let bestIdx = 0;
    let bestD2 = Infinity;

    if (hintIndex >= 0 && hintIndex < count) {
      const windowSize = 36;
      for (let off = -windowSize; off <= windowSize; off++) {
        const idx = (hintIndex + off + count) % count;
        const p = ordered[idx];
        const dx = x - p.x;
        const dy = y - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = idx;
        }
      }
      // Fallback to global search if far from hint
      if (bestD2 > 360 * 360) {
        for (let i = 0; i < count; i += 3) {
          const p = ordered[i];
          const dx = x - p.x;
          const dy = y - p.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = i;
          }
        }
        // Local refine
        for (let off = -3; off <= 3; off++) {
          const idx = (bestIdx + off + count) % count;
          const p = ordered[idx];
          const dx = x - p.x;
          const dy = y - p.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = idx;
          }
        }
      }
    } else {
      for (let i = 0; i < count; i++) {
        const p = ordered[i];
        const dx = x - p.x;
        const dy = y - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = i;
        }
      }
    }

    const p = ordered[bestIdx];
    const dx = x - p.x;
    const dy = y - p.y;
    const lateral = dx * p.nx + dy * p.ny;
    const along = dx * p.tx + dy * p.ty;
    const u = ((p.u + along / totalLength) % 1 + 1) % 1;
    const absLat = Math.abs(lateral);

    let surface = 'road';
    if (absLat > def.halfWidth + 13) {
      const outsideCorner = Math.abs(p.curvature) > 0.0017 && Math.sign(lateral) === -Math.sign(p.curvature);
      surface = outsideCorner && absLat < def.halfWidth + 95 ? 'gravel' : 'grass';
    } else if (absLat > def.halfWidth - 4) {
      surface = 'kerb';
    }

    return {
      index: bestIdx,
      sample: p,
      lateral,
      absLat,
      u,
      surface,
      dist: Math.sqrt(bestD2),
    };
  }

  // Build boost pads on track
  const boostPads = def.boostUs.map((u, i) => {
    const sp = sampleAtU(u);
    return {
      id: i,
      u,
      x: sp.x,
      y: sp.y,
      angle: sp.angle,
      length: 78,
      width: 44,
    };
  });

  // Build checkpoints
  const checkpoints = def.checkpointUs.map((u, idx) => ({
    index: idx,
    u,
    sample: sampleAtU(u),
  }));

  // Build deterministic scenery props (trees / rocks / distance boards) outside the road corridor
  const rand = createRandom(seed * 997 + (def.id === 'canyon' ? 31 : 7));
  const props = [];
  const clearance = def.halfWidth + 148;
  for (let i = 0; i < 190; i++) {
    const px = bounds.minX + 80 + rand() * (bounds.width - 160);
    const py = bounds.minY + 80 + rand() * (bounds.height - 160);
    const nearest = findNearest(px, py);
    if (nearest.dist > clearance && nearest.dist < 560) {
      // Avoid overlapping grandstands
      let nearStand = false;
      for (const gs of def.grandstands) {
        const gp = worldPointAt(gs.u, gs.side * (def.halfWidth + 128));
        if (Math.hypot(px - gp.x, py - gp.y) < gs.length * 0.65) {
          nearStand = true;
          break;
        }
      }
      if (!nearStand) {
        props.push({
          x: px,
          y: py,
          radius: 18 + rand() * 22,
          variant: rand() < 0.72 ? 'tree' : 'bush',
          seed: rand(),
        });
      }
    }
  }

  // Identify kerb runs where curvature exceeds threshold
  const kerbMask = ordered.map((p) => Math.abs(p.curvature) > 0.00145);

  // Brake marker boards placed strictly on the approach before major tight corners
  const brakeMarkers = [];
  let inSharpZone = false;
  for (let i = 0; i < count; i++) {
    const p = ordered[i];
    const sharp = Math.abs(p.curvature) > 0.0029;
    if (sharp && !inSharpZone) {
      inSharpZone = true;
      const outsideSign = -Math.sign(p.curvature) || 1;
      for (const [distStep, label] of [
        [24, '100'],
        [12, '50'],
      ]) {
        const mp = ordered[(i - distStep + count) % count];
        brakeMarkers.push({
          x: mp.x + mp.nx * outsideSign * (def.halfWidth + 32),
          y: mp.y + mp.ny * outsideSign * (def.halfWidth + 32),
          angle: mp.angle,
          label,
        });
      }
    } else if (!sharp && Math.abs(p.curvature) < 0.0016) {
      inSharpZone = false;
    }
  }

  // Starting grid slots behind u = 0 (Finish line)
  const gridSlots = [0, 1, 2, 3].map((slot) => {
    const row = Math.floor(slot / 2);
    const col = slot % 2 === 0 ? -1 : 1;
    const distBack = 92 + row * 94 + (slot % 2) * 28;
    const u = ((1 - distBack / totalLength) % 1 + 1) % 1;
    const lateral = col * (def.halfWidth * 0.4);
    return {
      slot,
      u,
      lateral,
      ...worldPointAt(u, lateral),
    };
  });

  // Grandstands placed cleanly beside straight and hairpin
  const stands = def.grandstands.map((gs) => {
    const offset = gs.side * (def.halfWidth + 118);
    const pos = worldPointAt(gs.u, offset);
    return {
      x: pos.x,
      y: pos.y,
      angle: pos.angle + (gs.side < 0 ? Math.PI : 0),
      length: gs.length,
      depth: gs.depth,
      side: gs.side,
    };
  });

  // Precomputed simplified minimap polyline
  const minimapPoints = [];
  for (let i = 0; i < count; i += 6) {
    minimapPoints.push({ x: ordered[i].x, y: ordered[i].y });
  }

  return {
    id: def.id,
    name: theme.name,
    subtitle: theme.subtitle,
    theme,
    halfWidth: def.halfWidth,
    samples: ordered,
    totalLength,
    stepLen,
    bounds,
    boostPads,
    checkpoints,
    props,
    kerbMask,
    brakeMarkers,
    gridSlots,
    stands,
    minimapPoints,
    hairpinU: def.hairpinU,
    sampleAtU,
    worldPointAt,
    findNearest,
  };
}
