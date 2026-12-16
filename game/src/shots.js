// Deterministic screenshot scene composer (?shot=cover|drift|start|finish&seed=1).
// Builds authentic in-engine race states so every screenshot is rendered directly by renderFrame().

import { SPEED_TO_KMH } from './config.js';
import { getRearWheelWorldPositions } from './car.js';
import { buildFinishResults, createRace, sortStandings } from './race.js';
import { createRandom } from './random.js';
import { buildTrack } from './track.js';

function placeCarOnTrack(car, track, u, lateral, speed, opts = {}) {
  const pos = track.worldPointAt(u, lateral);
  car.x = pos.x;
  car.y = pos.y;
  car.angle = pos.angle + (opts.angleOffset || 0);
  car.visualSlip = opts.visualSlip || 0;
  car.vx = Math.cos(pos.angle) * speed;
  car.vy = Math.sin(pos.angle) * speed;
  car.speed = speed;
  car.forwardSpeed = speed;
  car.kmh = opts.kmh !== undefined ? opts.kmh : Math.round(speed * SPEED_TO_KMH);
  car.trackU = ((u % 1) + 1) % 1;
  car.trackLateral = lateral;
  car.lap = opts.lap || 1;
  car.nextCheckpoint = opts.nextCheckpoint || 2;
  car.totalProgress = (car.lap - 1) + (car.trackU > 0.85 && car.lap === 1 && !opts.crossedStart ? car.trackU - 1 : car.trackU);
  car.drifting = Boolean(opts.drifting);
  car.steer = opts.steer || 0;
  car.brake = opts.brake || 0;
  car.boostTimer = opts.boostTimer || 0;
  car.slipstream = Boolean(opts.slipstream);
  car.slipstreamStrength = opts.slipstreamStrength || 0;
  car.slipstreamTarget = opts.slipstreamTarget || null;
  car.currentLapTime = opts.currentLapTime ?? 0;
  car.bestLapTime = opts.bestLapTime ?? null;
  car.finished = Boolean(opts.finished);
  car.finishTime = opts.finishTime ?? null;
}

export function buildShotScene(shotName, seed, effects) {
  const rand = createRandom(seed * 73 + 17);
  const track = buildTrack('sunset', seed);
  const race = createRace(track, 'apex', false);
  effects.clear();

  const [kai, sora, vex, player] = race.cars;

  // --- SHOT 1: COVER — Mid-race 4-car pack charging toward the checkered finish line ---
  if (shotName === 'cover' || shotName === 'play') {
    race.phase = 'racing';
    race.raceTime = 30.84;

    // Place all 4 cars in a tense pack charging toward the checkered finish line at u = 0
    placeCarOnTrack(kai, track, 0.976, -24, 608, { lap: 2, currentLapTime: 15.12, bestLapTime: 15.62 });
    placeCarOnTrack(player, track, 0.96, -16, 613, {
      lap: 2,
      kmh: 187,
      boostTimer: 0,
      slipstream: true,
      slipstreamStrength: 0.92,
      slipstreamTarget: kai,
      currentLapTime: 15.26,
      bestLapTime: 15.58,
    });
    placeCarOnTrack(sora, track, 0.949, 34, 598, { lap: 2, currentLapTime: 15.38, bestLapTime: 15.74 });
    placeCarOnTrack(vex, track, 0.938, -42, 602, { lap: 2, currentLapTime: 15.49, bestLapTime: 15.68 });

    // Subtle fiery exhaust glow & sparks behind player
    for (let i = 0; i < 6; i++) {
      effects.spawnBoostFlame(
        player.x - 30 - i * 5.5,
        player.y + (rand() - 0.5) * 4,
        -120,
        (rand() - 0.5) * 18,
      );
    }

    sortStandings(race.cars);
    // Frame the camera to show the 4-car battle, unobstructed checkered finish line, gantry, and boost pad ahead!
    const camTarget = track.worldPointAt(0.985, 0);
    return {
      track,
      race,
      screen: 'racing',
      timeSec: 4.2,
      camera: { x: camTarget.x + 28, y: camTarget.y - 6, zoom: 0.96 },
    };
  }

  // --- SHOT 2: DRIFT — Dramatic side-by-side drift through the Northern Hairpin ---
  if (shotName === 'drift') {
    race.phase = 'racing';
    race.raceTime = 24.48;

    const apexU = track.hairpinU;
    // Player pitched sideways drifting cleanly around the inside red/white apex kerb
    placeCarOnTrack(player, track, apexU, -36, 468, {
      lap: 2,
      kmh: 143,
      drifting: true,
      steer: -0.95,
      visualSlip: -0.44,
      angleOffset: -0.1,
      currentLapTime: 8.86,
      bestLapTime: 15.62,
    });
    // Blue AI car battling right alongside on the outside racing line
    placeCarOnTrack(kai, track, apexU + 0.006, 36, 462, {
      lap: 2,
      drifting: true,
      steer: -0.7,
      visualSlip: -0.24,
      currentLapTime: 8.8,
      bestLapTime: 15.7,
    });
    // Green & Purple AI cars braking cleanly behind on entry (not overlapping player smoke)
    placeCarOnTrack(sora, track, apexU - 0.044, -22, 435, { lap: 2, brake: 0.9, currentLapTime: 9.15 });
    placeCarOnTrack(vex, track, apexU - 0.056, 26, 470, { lap: 2, brake: 0.7, currentLapTime: 9.32 });

    // Lay bold curved twin skid marks leading cleanly along the inside apex into player's rear tires
    let prevL = null;
    let prevR = null;
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      const u = apexU - 0.036 + frac * 0.036;
      const lat = 4 - frac * 40;
      const p = track.worldPointAt(u, lat);
      const slipAngle = p.angle - frac * 0.5;
      const cos = Math.cos(slipAngle);
      const sin = Math.sin(slipAngle);
      const rx = p.x - cos * 19;
      const ry = p.y - sin * 19;
      const curL = { x: rx - sin * 11, y: ry + cos * 11 };
      const curR = { x: rx + sin * 11, y: ry - cos * 11 };
      if (prevL && prevR) {
        effects.addSkid(prevL.x, prevL.y, curL.x, curL.y, 0.7);
        effects.addSkid(prevR.x, prevR.y, curR.x, curR.y, 0.7);
      }
      prevL = curL;
      prevR = curR;

      // Soft billowing tire smoke trail behind rear wheels
      if (i > 14) {
        const alpha = 0.22 + ((i - 14) / (steps - 14)) * 0.52;
        effects.spawnSmoke(curL.x, curL.y, 0, 0, alpha);
        effects.spawnSmoke(curR.x, curR.y, 0, 0, alpha);
      }
    }

    // Extra dense wispy smoke + glowing orange drift sparks off player's rear tires
    const rear = getRearWheelWorldPositions(player);
    for (let i = 0; i < 8; i++) {
      effects.spawnSmoke(rear.left.x + (rand() - 0.5) * 14, rear.left.y + (rand() - 0.5) * 14, 0, 0, 0.68);
      effects.spawnSmoke(rear.right.x + (rand() - 0.5) * 14, rear.right.y + (rand() - 0.5) * 14, 0, 0, 0.68);
    }
    effects.spawnSparks(rear.left.x, rear.left.y, -Math.cos(player.angle) * 60, -Math.sin(player.angle) * 60, 14);

    sortStandings(race.cars);
    const camPos = track.worldPointAt(apexU - 0.004, 0);
    return {
      track,
      race,
      screen: 'racing',
      timeSec: 2.1,
      camera: { x: camPos.x, y: camPos.y, zoom: 1.08 },
    };
  }

  // --- SHOT 3: START — Grid launch right at GO! with checkered line and green gantry ---
  if (shotName === 'start') {
    race.phase = 'racing';
    race.goBannerTimer = 0.95;
    race.raceTime = 0.42;

    const launchSpeeds = [175, 168, 162, 186];
    race.cars.forEach((car, idx) => {
      const slot = track.gridSlots[idx];
      const shiftU = 0.002 + (idx === 3 ? 0.0015 : 0);
      placeCarOnTrack(car, track, slot.u + shiftU, slot.lateral, launchSpeeds[idx], {
        lap: 1,
        nextCheckpoint: 1,
        currentLapTime: 0.42,
      });
      // Soft exhaust launch smoke puffs + launch skid marks behind every car on grid
      const rear = getRearWheelWorldPositions(car);
      for (let p = 0; p < 4; p++) {
        effects.spawnSmoke(rear.left.x - p * 7, rear.left.y, -25, 0, 0.48);
        effects.spawnSmoke(rear.right.x - p * 7, rear.right.y, -25, 0, 0.48);
      }
      effects.addSkid(rear.left.x - 24, rear.left.y, rear.left.x, rear.left.y, 0.48);
      effects.addSkid(rear.right.x - 24, rear.right.y, rear.right.x, rear.right.y, 0.48);
    });

    sortStandings(race.cars);
    const camPos = track.worldPointAt(0.992, 0);
    return {
      track,
      race,
      screen: 'racing',
      timeSec: 0.42,
      camera: { x: camPos.x, y: camPos.y - 10, zoom: 1.02 },
    };
  }

  // --- SHOT 4: FINISH — Victory results screen over dimmed sunset finish line ---
  race.phase = 'finished';
  race.raceTime = 46.38;

  placeCarOnTrack(player, track, 0.016, -12, 520, {
    lap: 3,
    kmh: 168,
    finished: true,
    finishTime: 46.38,
    currentLapTime: 14.92,
    bestLapTime: 14.92,
    crossedStart: true,
  });
  placeCarOnTrack(kai, track, 0.004, 24, 515, {
    lap: 3,
    finished: true,
    finishTime: 46.84,
    bestLapTime: 15.18,
    crossedStart: true,
  });
  placeCarOnTrack(sora, track, 0.991, -32, 505, {
    lap: 3,
    finished: true,
    finishTime: 47.42,
    bestLapTime: 15.35,
  });
  placeCarOnTrack(vex, track, 0.979, 18, 500, {
    lap: 3,
    finished: true,
    finishTime: 47.96,
    bestLapTime: 15.24,
  });

  race.results = buildFinishResults(race);
  effects.spawnConfetti(player.x, player.y, 72);
  effects.spawnConfetti(player.x - 180, player.y - 160, 24);
  effects.spawnConfetti(player.x + 220, player.y + 140, 24);

  const camPos = track.worldPointAt(0.032, 0);
  return {
    track,
    race,
    screen: 'finish',
    timeSec: 10.4,
    camera: { x: camPos.x, y: camPos.y, zoom: 0.98 },
  };
}
