// Race orchestration: 3-2-1-GO countdown, sequential checkpoints, lap timing, standings, finish results.

import { AI_ROSTER, PLAYER_LIVERY, TOTAL_LAPS } from './config.js';
import { computeAiControls } from './ai.js';
import { createCar, resolveCarCollisions, stepCar } from './car.js';

export function formatRaceTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.--';
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const hundredths = Math.floor((clamped * 100) % 100);
  return `${mins}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function createRace(track, playerClassId = 'apex', isDemo = false) {
  // Player starts P4 (index 3) on grid for instant overtaking excitement, or P1 in demo
  const slots = track.gridSlots;
  const aiDrivers = AI_ROSTER.map((ai, i) =>
    createCar({
      id: ai.id,
      name: ai.name,
      isPlayer: false,
      classId: ai.classId,
      livery: ai,
      gridSlot: slots[i],
      aiProfile: ai,
    }),
  );

  const playerCar = createCar({
    id: PLAYER_LIVERY.id,
    name: PLAYER_LIVERY.name,
    isPlayer: true,
    classId: playerClassId,
    livery: PLAYER_LIVERY,
    gridSlot: slots[3],
    aiProfile: {
      personality: 'steady',
      baseSkill: 1.0,
      brakeBias: 1.0,
      lineOffset: 0,
    },
  });

  const cars = [...aiDrivers, playerCar];

  return {
    track,
    cars,
    playerCar,
    isDemo,
    phase: isDemo ? 'racing' : 'countdown', // 'countdown' | 'racing' | 'finished'
    countdownTimer: isDemo ? 0 : 2.55,
    lastCountdownBeep: 4,
    goBannerTimer: 0,
    lapFlashTimer: 0,
    lapFlashText: '',
    raceTime: 0,
    totalLaps: TOTAL_LAPS,
    results: null,
  };
}

function updateCarCheckpoints(car, prevU, race, audio) {
  const curU = car.trackU;
  const cps = race.track.checkpoints;

  // Detect forward crossing of a checkpoint u threshold
  const crossed = (targetU) => {
    if (targetU === 0) {
      return prevU > 0.8 && curU < 0.2;
    }
    return prevU < targetU && curU >= targetU && curU - prevU < 0.25;
  };

  if (car.nextCheckpoint < cps.length) {
    const targetU = cps[car.nextCheckpoint].u;
    if (crossed(targetU)) {
      car.nextCheckpoint++;
      if (car.isPlayer && !race.isDemo && audio) {
        audio.playCheckpoint(false);
      }
    }
  } else if (crossed(0)) {
    // Completed a valid full lap!
    const lapTime = race.raceTime - car.lapStartTime;
    if (car.lapStartTime >= 0 && lapTime > 5) {
      if (car.bestLapTime === null || lapTime < car.bestLapTime) {
        car.bestLapTime = lapTime;
      }
    }
    car.lapStartTime = race.raceTime;
    car.nextCheckpoint = 1;

    if (!race.isDemo && car.lap >= race.totalLaps) {
      car.finished = true;
      car.finishTime = race.raceTime;
    } else {
      car.lap++;
      if (car.isPlayer && !race.isDemo) {
        if (audio) audio.playCheckpoint(true);
        race.lapFlashTimer = 1.6;
        race.lapFlashText = car.lap === race.totalLaps ? 'FINAL LAP!' : `LAP ${car.lap}/${race.totalLaps}`;
      }
    }
  }

  // Continuous progress value for accurate live standings
  let normalizedU = curU;
  if (car.lap === 1 && car.nextCheckpoint === 1 && curU > 0.75) {
    // Still behind the start line at grid launch
    normalizedU = curU - 1;
  }
  car.totalProgress = (car.lap - 1) + normalizedU + (car.finished ? 10 : 0);
  car.currentLapTime = Math.max(0, race.raceTime - car.lapStartTime);
}

export function sortStandings(cars) {
  const ordered = [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  ordered.forEach((car, idx) => {
    car.position = idx + 1;
  });
  return ordered;
}

export function buildFinishResults(race) {
  const standings = sortStandings(race.cars);
  const leaderTime = standings[0].finishTime ?? race.raceTime;
  return standings.map((car, idx) => {
    let totalTime = car.finishTime;
    if (totalTime === null) {
      // Project realistic remaining time based on remaining lap fraction
      const remainingLaps = Math.max(0.005, race.totalLaps - car.totalProgress);
      const estLapSeconds = race.raceTime / Math.max(0.6, car.totalProgress);
      totalTime = race.raceTime + remainingLaps * Math.max(22, Math.min(45, estLapSeconds));
    }
    const bestLap = car.bestLapTime ?? totalTime / race.totalLaps;
    return {
      position: idx + 1,
      id: car.id,
      name: car.name,
      isPlayer: car.isPlayer,
      className: car.spec.name,
      color: car.livery.body,
      totalTime,
      bestLap,
      gap: idx === 0 ? 0 : Math.max(0.01, totalTime - leaderTime),
    };
  });
}

export function stepRace(race, playerControls, dt, effects, audio) {
  if (race.goBannerTimer > 0) race.goBannerTimer = Math.max(0, race.goBannerTimer - dt);
  if (race.lapFlashTimer > 0) race.lapFlashTimer = Math.max(0, race.lapFlashTimer - dt);

  if (race.phase === 'countdown') {
    race.countdownTimer -= dt;
    const countNum = Math.ceil(race.countdownTimer / 0.85);
    if (countNum < race.lastCountdownBeep && countNum >= 1) {
      race.lastCountdownBeep = countNum;
      if (audio) audio.playCountdown(false);
    }
    if (race.countdownTimer <= 0) {
      race.phase = 'racing';
      race.goBannerTimer = 1.15;
      if (audio) audio.playCountdown(true);
    }
    // Allow player to rev engine on grid
    stepCar(race.playerCar, playerControls, race.track, race.cars, dt, effects, audio, false);
    sortStandings(race.cars);
    return;
  }

  if (race.phase === 'racing') {
    race.raceTime += dt;
  }

  const prevUs = race.cars.map((c) => c.trackU);

  for (const car of race.cars) {
    let controls;
    if (car.isPlayer && !race.isDemo && race.phase === 'racing') {
      controls = playerControls;
    } else {
      controls = computeAiControls(car, race.track, race.cars, race, race.isDemo);
    }
    stepCar(car, controls, race.track, race.cars, dt, effects, audio, true);
  }

  resolveCarCollisions(race.cars, effects, audio);

  if (race.phase === 'racing') {
    race.cars.forEach((car, i) => {
      updateCarCheckpoints(car, prevUs[i], race, audio);
    });
    sortStandings(race.cars);

    if (!race.isDemo && race.playerCar.finished) {
      race.phase = 'finished';
      race.results = buildFinishResults(race);
      if (audio) audio.playFinish(race.playerCar.position === 1);
      if (effects) {
        effects.spawnConfetti(race.playerCar.x, race.playerCar.y, 48);
      }
    }
  }
}
