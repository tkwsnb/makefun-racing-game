// Entry point, fixed-timestep loop, camera tracking, screen state transitions, and test hook.

import { createAudio } from './audio.js';
import { FIXED_DT, VIEW_H, VIEW_W } from './config.js';
import { createEffects } from './effects.js';
import { createInput } from './input.js';
import { createRace, stepRace } from './race.js';
import { createRandom, parseQuerySeed } from './random.js';
import { bakeTrackCanvas, renderFrame } from './render.js';
import { buildShotScene } from './shots.js';
import { buildTrack } from './track.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const query = new URLSearchParams(window.location.search);
const shotParam = query.get('shot');
const seed = parseQuerySeed(window.location.search);

const input = createInput(canvas);
const audio = createAudio();
const rand = createRandom(seed);
const effects = createEffects(rand);

const state = {
  screen: 'title', // 'title' | 'racing' | 'paused' | 'finish'
  selectedClassId: 'apex',
  selectedTrackId: 'sunset',
  track: null,
  bakedTrack: null,
  race: null,
  camera: { x: 0, y: 0, zoom: 1.0 },
  timeSec: 0,
  titleButtons: [],
  frozenShot: false,
};

function loadTrack(trackId) {
  state.selectedTrackId = trackId;
  state.track = buildTrack(trackId, seed);
  state.bakedTrack = bakeTrackCanvas(state.track);
}

function startDemoTitle() {
  loadTrack(state.selectedTrackId);
  effects.clear();
  state.race = createRace(state.track, state.selectedClassId, true);
  // Spread demo cars nicely along the main straight and Turn 1 for instant motion
  state.race.cars.forEach((car, i) => {
    const pos = state.track.worldPointAt(0.95 + i * 0.016, (i % 2 === 0 ? -1 : 1) * 26);
    car.x = pos.x;
    car.y = pos.y;
    car.angle = pos.angle;
    car.vx = Math.cos(pos.angle) * 420;
    car.vy = Math.sin(pos.angle) * 420;
    car.speed = 420;
  });
  state.camera.x = state.race.playerCar.x;
  state.camera.y = state.race.playerCar.y;
  state.camera.zoom = 0.94;
  state.screen = 'title';
}

function startNewRace() {
  audio.unlock();
  loadTrack(state.selectedTrackId);
  effects.clear();
  state.race = createRace(state.track, state.selectedClassId, false);
  const p = state.race.playerCar;
  state.camera.x = p.x + Math.cos(p.angle) * 70;
  state.camera.y = p.y + Math.sin(p.angle) * 70;
  state.camera.zoom = 1.04;
  state.screen = 'racing';
}

function updateCamera(dt) {
  const car = state.race.playerCar;
  const lookDist = Math.min(135, 42 + car.speed * 0.16);
  const targetX = car.x + Math.cos(car.angle) * lookDist;
  const targetY = car.y + Math.sin(car.angle) * lookDist;
  const speedZoom = state.screen === 'title' ? 0.92 : 1.07 - Math.min(0.14, (car.speed / 720) * 0.14);

  const smooth = 1 - Math.exp(-6.5 * dt);
  state.camera.x += (targetX - state.camera.x) * smooth;
  state.camera.y += (targetY - state.camera.y) * smooth;
  state.camera.zoom += (speedZoom - state.camera.zoom) * (1 - Math.exp(-3.5 * dt));
}

function handleTitleInput() {
  if (input.wasPressed('Enter', 'Space')) {
    startNewRace();
    return;
  }
  if (input.pointer.clicked) {
    audio.unlock();
    const { x, y } = input.pointer;
    for (const btn of state.titleButtons) {
      if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
        if (btn.action === 'car') {
          state.selectedClassId = btn.value;
        } else if (btn.action === 'track') {
          if (state.selectedTrackId !== btn.value) {
            state.selectedTrackId = btn.value;
            startDemoTitle();
          }
        } else if (btn.action === 'start') {
          startNewRace();
        }
        break;
      }
    }
  }
}

function tickFixed(dt) {
  state.timeSec += dt;

  if (input.wasPressed('KeyM')) {
    audio.toggleMute();
  }

  if (state.screen === 'title') {
    handleTitleInput();
    stepRace(state.race, { throttle: 0, brake: 0, steer: 0, handbrake: false }, dt, effects, null);
    effects.update(dt);
    updateCamera(dt);
    audio.updateEngine(0, 0, false, false);
    return;
  }

  if (state.screen === 'paused') {
    if (input.wasPressed('KeyP', 'Escape')) {
      state.screen = 'racing';
    } else if (input.wasPressed('KeyR')) {
      startNewRace();
    }
    audio.updateEngine(0, 0, false, false);
    return;
  }

  if (state.screen === 'finish') {
    if (input.wasPressed('Enter', 'KeyR')) {
      startNewRace();
      return;
    }
    if (input.wasPressed('Escape')) {
      startDemoTitle();
      return;
    }
    // Keep cars coasting on autopilot & confetti floating behind the finish screen
    stepRace(state.race, { throttle: 0, brake: 0, steer: 0, handbrake: false }, dt, effects, null);
    effects.update(dt);
    updateCamera(dt);
    audio.updateEngine(0, 0, false, false);
    return;
  }

  // Active racing screen
  if (input.wasPressed('KeyP', 'Escape')) {
    state.screen = 'paused';
    return;
  }
  if (input.wasPressed('KeyR')) {
    startNewRace();
    return;
  }

  const controls = input.getDrivingControls();
  stepRace(state.race, controls, dt, effects, audio);
  effects.update(dt);
  updateCamera(dt);

  const p = state.race.playerCar;
  audio.updateEngine(p.speed / p.spec.maxSpeed, p.driftIntensity, p.boostTimer > 0, true);

  if (state.race.phase === 'finished') {
    state.screen = 'finish';
  }
}

function drawCurrentFrame() {
  state.titleButtons = renderFrame(ctx, {
    race: state.race,
    bakedTrack: state.bakedTrack,
    effects,
    camera: state.camera,
    screen: state.screen,
    timeSec: state.timeSec,
    muted: audio.isMuted(),
    selectedClassId: state.selectedClassId,
    selectedTrackId: state.selectedTrackId,
    pointer: input.pointer,
  });
}

// Expose deterministic inspection hook for automated playtesting
window.__game = {
  state() {
    const p = state.race?.playerCar;
    return {
      screen: state.screen,
      phase: state.race?.phase,
      track: state.selectedTrackId,
      carClass: state.selectedClassId,
      raceTime: state.race ? Number(state.race.raceTime.toFixed(2)) : 0,
      lap: p ? p.lap : 0,
      totalLaps: state.race ? state.race.totalLaps : 0,
      position: p ? p.position : 0,
      kmh: p ? p.kmh : 0,
      drifting: p ? p.drifting : false,
      boost: p ? p.boostTimer > 0 : false,
      slipstream: p ? p.slipstream : false,
      wrongWay: p ? p.wrongWay : false,
      x: p ? Math.round(p.x) : 0,
      y: p ? Math.round(p.y) : 0,
      angle: p ? Number(p.angle.toFixed(3)) : 0,
      trackU: p ? Number(p.trackU.toFixed(4)) : 0,
      nextCheckpoint: p ? p.nextCheckpoint : 0,
      finished: p ? p.finished : false,
      results: state.race?.results || null,
    };
  },
  // Compute steering angle error toward upcoming track point for automated playtest driver
  navHint() {
    const p = state.race?.playerCar;
    if (!p || !state.track) return null;
    const look = state.track.sampleAtU(p.trackU + 0.032);
    const far = state.track.sampleAtU(p.trackU + 0.055);
    const desired = Math.atan2(look.y - p.y, look.x - p.x);
    let err = desired - p.angle;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    return {
      err: Number(err.toFixed(3)),
      curvature: Number(Math.max(Math.abs(look.curvature), Math.abs(far.curvature)).toFixed(5)),
    };
  },
};

if (shotParam) {
  // Deterministic static scene capture mode (?shot=cover|drift|start|finish)
  const scene = buildShotScene(shotParam, seed, effects);
  state.track = scene.track;
  state.bakedTrack = bakeTrackCanvas(scene.track);
  state.race = scene.race;
  state.screen = scene.screen;
  state.timeSec = scene.timeSec;
  state.camera = scene.camera;
  state.frozenShot = true;
  drawCurrentFrame();
} else {
  startDemoTitle();
  drawCurrentFrame();

  let accumulator = 0;
  let lastTs = performance.now();

  function loop(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;
    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      tickFixed(FIXED_DT);
      input.endFrame();
      accumulator -= FIXED_DT;
    }
    drawCurrentFrame();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
