// AI steering, early-braking lookahead, racing lines, overtaking, drifting, and close-pack rubber-banding.

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function computeAiControls(car, track, allCars, raceState, isDemo = false) {
  const profile = car.aiProfile || {
    personality: 'steady',
    baseSkill: 0.99,
    brakeBias: 1.0,
    lineOffset: 0,
  };

  // Look ahead along the circuit for racing line and upcoming corner severity
  const speedRatio = Math.min(1.2, car.speed / car.spec.maxSpeed);
  const lookAheadU = 0.024 + speedRatio * 0.028;
  const targetSample = track.sampleAtU(car.trackU + lookAheadU);

  // Inspect curvature ahead at multiple distances so AI brakes BEFORE corners
  let maxCurvature = 0;
  let turnSign = 0;
  for (const deltaU of [0.014, 0.028, 0.045, 0.065]) {
    const sp = track.sampleAtU(car.trackU + deltaU);
    const absK = Math.abs(sp.curvature);
    if (absK > maxCurvature) {
      maxCurvature = absK;
      turnSign = Math.sign(sp.curvature);
    }
  }

  // Dynamic racing line: apex hug on corners, plus personality bias
  let desiredLat = profile.lineOffset * (track.halfWidth * 0.52);
  if (maxCurvature > 0.0016) {
    // Inside of turn is +turnSign * normal (right turn has curvature > 0 -> +normal is inside)
    desiredLat = turnSign * track.halfWidth * 0.56;
  }

  // Steer subtly toward upcoming boost pad if within range
  for (const pad of track.boostPads) {
    let du = pad.u - car.trackU;
    if (du < -0.5) du += 1;
    if (du > 0.004 && du < 0.042) {
      desiredLat *= 0.25;
      break;
    }
  }

  // Overtaking / avoidance offset when close behind another car
  for (const other of allCars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 115 && dist > 1) {
      const fwdDot = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
      if (fwdDot > 10) {
        const otherLat = other.trackLateral;
        const passSide = otherLat > 0 ? -1 : 1;
        const aggression = profile.personality === 'aggressive' ? 0.65 : 0.45;
        desiredLat = passSide * track.halfWidth * aggression;
      }
    }
  }

  desiredLat = Math.max(-track.halfWidth * 0.72, Math.min(track.halfWidth * 0.72, desiredLat));
  const targetX = targetSample.x + targetSample.nx * desiredLat;
  const targetY = targetSample.y + targetSample.ny * desiredLat;

  const desiredAngle = Math.atan2(targetY - car.y, targetX - car.x);
  const angleErr = wrapAngle(desiredAngle - car.angle);
  const steer = Math.max(-1, Math.min(1, angleErr * 2.25));

  // Target speed from corner curvature (early braking!)
  let paceFactor = profile.baseSkill;

  // Personality nuance: 'closer' accelerates pace on Lap 2 and Lap 3
  if (profile.personality === 'closer') {
    if (car.lap >= 3) paceFactor += 0.045;
    else if (car.lap === 2) paceFactor += 0.02;
  } else if (profile.personality === 'aggressive') {
    paceFactor += 0.015;
  }

  // Gentle rubber-banding relative to player (keeps pack tight through final lap)
  if (!isDemo && !car.isPlayer && raceState && raceState.playerCar) {
    const gap = car.totalProgress - raceState.playerCar.totalProgress;
    if (gap > 0.06) {
      paceFactor *= Math.max(0.92, 1 - (gap - 0.06) * 0.45);
    } else if (gap < -0.04) {
      paceFactor *= Math.min(1.16, 1 + (-gap - 0.04) * 0.72);
    }
  }

  // Compute safe corner speed (early braking before hairpins, fast commitment on sweepers)
  const curvatureLimit = maxCurvature > 0.0014
    ? Math.max(295, (car.spec.maxSpeed * 1.01) / (1 + maxCurvature * 190 * profile.brakeBias))
    : car.spec.maxSpeed * 1.06;
  const targetSpeed = curvatureLimit * paceFactor;

  let throttle = 1;
  let brake = 0;
  let handbrake = false;

  if (car.speed > targetSpeed + 28) {
    throttle = 0;
    brake = Math.min(1, (car.speed - targetSpeed) / 140);
  } else if (car.speed > targetSpeed) {
    throttle = 0.35;
  }

  // Stylish controlled drift in tight hairpins when turning hard
  if (maxCurvature > 0.003 && Math.abs(angleErr) > 0.32 && car.speed > 270 && car.surface === 'road') {
    handbrake = true;
    throttle = 0.85;
    brake = 0;
  }

  return { throttle, brake, steer, handbrake };
}
