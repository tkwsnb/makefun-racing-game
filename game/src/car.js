// 2D top-down vehicle dynamics: acceleration, early-braking corners, drifting, slipstream, boosts, collisions.

import { CAR_CLASSES, PHYSICS, SPEED_TO_KMH } from './config.js';

export function getCarClass(classId) {
  return CAR_CLASSES.find((c) => c.id === classId) || CAR_CLASSES[0];
}

export function createCar({ id, name, isPlayer, classId, livery, gridSlot, aiProfile = null }) {
  const spec = getCarClass(classId);
  return {
    id,
    name,
    isPlayer,
    spec,
    livery,
    aiProfile,
    x: gridSlot.x,
    y: gridSlot.y,
    vx: 0,
    vy: 0,
    angle: gridSlot.angle,
    visualSlip: 0,
    speed: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    kmh: 0,
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    drifting: false,
    driftDir: 0,
    driftTime: 0,
    driftIntensity: 0,
    boostTimer: 0,
    boostCooldown: 0,
    slipstream: false,
    slipstreamStrength: 0,
    slipstreamTarget: null,
    surface: 'road',
    scraping: false,
    scrapeCooldown: 0,
    wrongWay: false,
    nearestIndex: gridSlot.sp ? gridSlot.sp.index : 0,
    trackU: gridSlot.u,
    trackLateral: gridSlot.lateral,
    lap: 1,
    nextCheckpoint: 1,
    totalProgress: gridSlot.u > 0.5 ? gridSlot.u - 1 : gridSlot.u,
    lapStartTime: 0,
    currentLapTime: 0,
    bestLapTime: null,
    finished: false,
    finishTime: null,
    position: gridSlot.slot + 1,
    prevRearL: null,
    prevRearR: null,
  };
}

export function getRearWheelWorldPositions(car) {
  const cos = Math.cos(car.angle + car.visualSlip);
  const sin = Math.sin(car.angle + car.visualSlip);
  const rearOffset = -car.spec.length * 0.36;
  const trackHalf = car.spec.width * 0.42;
  const rx = car.x + cos * rearOffset;
  const ry = car.y + sin * rearOffset;
  return {
    left: { x: rx - sin * trackHalf, y: ry + cos * trackHalf },
    right: { x: rx + sin * trackHalf, y: ry - cos * trackHalf },
  };
}

function updateSlipstream(car, allCars) {
  if (car.forwardSpeed < PHYSICS.slipstreamMinSpeed) {
    car.slipstream = false;
    car.slipstreamStrength = Math.max(0, car.slipstreamStrength - 0.12);
    car.slipstreamTarget = null;
    return;
  }

  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;

  let bestStrength = 0;
  let bestTarget = null;

  for (const other of allCars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * fx + dy * fy;
    if (ahead < 48 || ahead > PHYSICS.slipstreamRange) continue;
    const side = Math.abs(dx * rx + dy * ry);
    if (side > PHYSICS.slipstreamHalfWidth) continue;
    const headingDot = Math.cos(car.angle - other.angle);
    if (headingDot < 0.72) continue;
    const strength = (1 - ahead / PHYSICS.slipstreamRange) * (1 - side / PHYSICS.slipstreamHalfWidth);
    if (strength > bestStrength) {
      bestStrength = strength;
      bestTarget = other;
    }
  }

  if (bestStrength > 0.08) {
    car.slipstream = true;
    car.slipstreamStrength = Math.min(1, car.slipstreamStrength + 0.08 + bestStrength * 0.08);
    car.slipstreamTarget = bestTarget;
  } else {
    car.slipstream = false;
    car.slipstreamStrength = Math.max(0, car.slipstreamStrength - 0.09);
    car.slipstreamTarget = null;
  }
}

export function stepCar(car, controls, track, allCars, dt, effects, audio, allowMove) {
  car.throttle = controls.throttle || 0;
  car.brake = controls.brake || 0;
  car.steer = controls.steer || 0;
  car.handbrake = Boolean(controls.handbrake);
  car.scraping = false;
  if (car.boostCooldown > 0) car.boostCooldown = Math.max(0, car.boostCooldown - dt);
  if (car.scrapeCooldown > 0) car.scrapeCooldown = Math.max(0, car.scrapeCooldown - dt);

  if (!allowMove) {
    // Rev smoke on grid during countdown
    if (car.throttle > 0 && effects && Math.random() < 0.25) {
      const cos = Math.cos(car.angle);
      const sin = Math.sin(car.angle);
      effects.spawnSmoke(
        car.x - cos * (car.spec.length * 0.52),
        car.y - sin * (car.spec.length * 0.52),
        -cos * 45,
        -sin * 45,
        0.38,
      );
    }
    return;
  }

  if (car.boostTimer > 0) {
    car.boostTimer = Math.max(0, car.boostTimer - dt);
  }

  updateSlipstream(car, allCars);

  const spec = car.spec;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;

  let vFwd = car.vx * fx + car.vy * fy;
  let vLat = car.vx * rx + car.vy * ry;

  // Determine surface under car
  const nearest = track.findNearest(car.x, car.y, car.nearestIndex);
  car.nearestIndex = nearest.index;
  car.trackU = nearest.u;
  car.trackLateral = nearest.lateral;
  car.surface = nearest.surface;

  const isOffTrack = car.surface === 'grass' || car.surface === 'gravel';

  // Effective top speed and acceleration
  let speedMult = 1.0;
  let accelMult = 1.0;
  if (car.boostTimer > 0) {
    speedMult *= PHYSICS.boostSpeedMult;
    accelMult *= PHYSICS.boostAccelMult;
  }
  if (car.slipstream) {
    speedMult *= 1 + (PHYSICS.slipstreamSpeedMult - 1) * Math.max(0.4, car.slipstreamStrength);
    accelMult *= PHYSICS.slipstreamAccelMult;
  }
  if (isOffTrack) {
    speedMult *= PHYSICS.offTrackMaxRatio;
  }

  const maxSpeed = spec.maxSpeed * speedMult;

  // Drift state detection & exit mini-boost
  const wantsDrift = car.handbrake && Math.abs(car.steer) > 0.15 && vFwd > 210 && !isOffTrack;
  const naturalSlipDrift = Math.abs(vLat) > 125 && vFwd > 250 && !isOffTrack;
  const prevDrifting = car.drifting;

  if (wantsDrift) {
    car.drifting = true;
    car.driftDir = car.driftDir === 0 ? Math.sign(car.steer) : car.driftDir;
    car.driftTime += dt;
  } else if (naturalSlipDrift && car.drifting) {
    car.driftTime += dt * 0.7;
  } else {
    if (prevDrifting && car.driftTime >= PHYSICS.driftBoostMinTime && !isOffTrack) {
      car.boostTimer = Math.max(car.boostTimer, PHYSICS.driftBoostDuration);
      if (car.isPlayer && audio) audio.playBoost();
    }
    car.drifting = false;
    car.driftDir = 0;
    car.driftTime = 0;
  }

  // Longitudinal forces
  if (car.throttle > 0) {
    const speedFrac = Math.max(0, vFwd / Math.max(1, maxSpeed));
    const torqueCurve = Math.max(0.22, 1.15 - speedFrac * 0.85);
    vFwd += spec.accel * accelMult * torqueCurve * car.throttle * dt;
  }
  if (car.brake > 0) {
    if (vFwd > 18) {
      vFwd -= spec.brake * car.brake * dt;
      if (vFwd < 0) vFwd = 0;
    } else {
      vFwd -= spec.accel * 0.65 * car.brake * dt;
      if (vFwd < -spec.reverseSpeed) vFwd = -spec.reverseSpeed;
    }
  }

  // Natural rolling/aero drag + off-track penalty
  let drag = PHYSICS.coastDrag;
  if (car.surface === 'grass') drag += PHYSICS.offTrackGrassDrag;
  else if (car.surface === 'gravel') drag += PHYSICS.offTrackGravelDrag;
  else if (car.surface === 'kerb') drag += PHYSICS.kerbDrag;
  if (car.drifting) drag += 0.32;

  vFwd -= vFwd * drag * dt;
  if (vFwd > maxSpeed) {
    vFwd -= (vFwd - maxSpeed) * Math.min(1, dt * 4.5);
  }

  // Steering: smooth speed curve, slightly heavier at extreme top speed (rewards early braking!)
  const absSpeed = Math.abs(vFwd);
  const steerSpeedFactor = Math.min(1, absSpeed / 145) * (1 - Math.max(0, (absSpeed - 460) / 850));
  const reverseSign = vFwd < -5 ? -1 : 1;
  const steerMult = car.drifting ? spec.driftSteerBoost : 1.0;
  const turnRate = spec.steerRate * steerSpeedFactor * steerMult * car.steer * reverseSign;
  car.angle += turnRate * dt;

  // Recompute heading vectors after turn and apply lateral grip
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const nrx = -nfy;
  const nry = nfx;

  // Transfer small forward momentum into lateral slip when turning sharply at high speed
  const cornerSlip = turnRate * vFwd * (car.drifting ? 0.34 : 0.14);
  vLat -= cornerSlip * dt;

  const grip = car.drifting
    ? spec.driftGrip
    : isOffTrack
      ? spec.grip * 0.52
      : spec.grip;
  vLat *= Math.exp(-grip * dt);

  // Reconstruct world velocity
  car.vx = nfx * vFwd + nrx * vLat;
  car.vy = nfy * vFwd + nry * vLat;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Enforce outer containment barrier around the circuit
  const postNearest = track.findNearest(car.x, car.y, car.nearestIndex);
  car.nearestIndex = postNearest.index;
  car.trackU = postNearest.u;
  car.trackLateral = postNearest.lateral;
  car.surface = postNearest.surface;

  const maxLat = track.halfWidth + PHYSICS.barrierMargin;
  if (Math.abs(postNearest.lateral) > maxLat) {
    const sign = Math.sign(postNearest.lateral);
    const sp = postNearest.sample;
    car.x = sp.x + sp.nx * sign * maxLat;
    car.y = sp.y + sp.ny * sign * maxLat;
    const outVel = car.vx * sp.nx * sign + car.vy * sp.ny * sign;
    if (outVel > 0) {
      car.vx -= sp.nx * sign * outVel * 1.28;
      car.vy -= sp.ny * sign * outVel * 1.28;
    }
    car.vx *= 0.86;
    car.vy *= 0.86;
    car.scraping = true;
    if (effects) {
      effects.spawnSparks(car.x + sp.nx * sign * 12, car.y + sp.ny * sign * 12, -car.vx * 0.3, -car.vy * 0.3, 6);
    }
    if (car.isPlayer && audio && car.scrapeCooldown <= 0) {
      audio.playScrape();
      car.scrapeCooldown = 0.28;
    }
  }

  // Recompute speeds & visual drift slip angle
  car.forwardSpeed = car.vx * nfx + car.vy * nfy;
  car.lateralSpeed = car.vx * nrx + car.vy * nry;
  car.speed = Math.hypot(car.vx, car.vy);
  car.kmh = Math.round(car.speed * SPEED_TO_KMH);

  const targetSlip = car.drifting
    ? Math.max(-0.46, Math.min(0.46, car.steer * 0.32 - (car.lateralSpeed / 560) * 0.25))
    : Math.max(-0.18, Math.min(0.18, -car.lateralSpeed / 900));
  car.visualSlip += (targetSlip - car.visualSlip) * Math.min(1, dt * 11);

  car.driftIntensity = car.drifting
    ? Math.min(1, 0.5 + Math.abs(car.lateralSpeed) / 220)
    : Math.max(0, (Math.abs(car.lateralSpeed) - 90) / 180);

  // Check boost pads
  if (car.boostCooldown <= 0) {
    for (const pad of track.boostPads) {
      if (Math.hypot(car.x - pad.x, car.y - pad.y) < 46) {
        car.boostTimer = Math.max(car.boostTimer, PHYSICS.boostDuration);
        car.boostCooldown = 0.7;
        if (car.isPlayer && audio) audio.playBoost();
        break;
      }
    }
  }

  // Wrong-way check
  const dotTangent = nfx * postNearest.sample.tx + nfy * postNearest.sample.ty;
  car.wrongWay = dotTangent < -0.35 && car.forwardSpeed > 45;

  // Emit visual effects (skidmarks, tire smoke, boost flames, off-track dust)
  if (effects) {
    const wheels = getRearWheelWorldPositions(car);
    const layingSkids = (car.drifting || car.driftIntensity > 0.35 || (car.brake > 0 && car.speed > 260)) && !isOffTrack;
    if (layingSkids && car.prevRearL && car.prevRearR) {
      const alpha = car.drifting ? 0.56 : 0.32;
      effects.addSkid(car.prevRearL.x, car.prevRearL.y, wheels.left.x, wheels.left.y, alpha);
      effects.addSkid(car.prevRearR.x, car.prevRearR.y, wheels.right.x, wheels.right.y, alpha);
    }
    car.prevRearL = wheels.left;
    car.prevRearR = wheels.right;

    if (car.drifting && car.speed > 170) {
      effects.spawnSmoke(wheels.left.x, wheels.left.y, -car.vx * 0.14, -car.vy * 0.14, 0.55);
      effects.spawnSmoke(wheels.right.x, wheels.right.y, -car.vx * 0.14, -car.vy * 0.14, 0.55);
      if (car.driftTime > PHYSICS.driftBoostMinTime) {
        effects.spawnSparks(wheels.left.x, wheels.left.y, -car.vx * 0.25, -car.vy * 0.25, 1);
      }
    }

    if (car.boostTimer > 0) {
      const ex = car.x - nfx * (spec.length * 0.54);
      const ey = car.y - nfy * (spec.length * 0.54);
      effects.spawnBoostFlame(ex, ey, -nfx * 150, -nfy * 150);
    }

    if (isOffTrack && car.speed > 95) {
      effects.spawnDust(
        wheels.left.x,
        wheels.left.y,
        car.surface === 'gravel' ? '#d4a373' : '#4f7a44',
      );
    }
  }
}

export function resolveCarCollisions(cars, effects, audio) {
  const minDist = PHYSICS.carRadius * 2;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.001 && d < minDist) {
        const nx = dx / d;
        const ny = dy / d;
        const overlap = (minDist - d) * 0.52;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const relNormal = rvx * nx + rvy * ny;
        if (relNormal < 0) {
          const impulse = -relNormal * 0.65;
          a.vx -= nx * impulse;
          a.vy -= ny * impulse;
          b.vx += nx * impulse;
          b.vy += ny * impulse;
          a.scraping = true;
          b.scraping = true;

          if (effects && Math.abs(relNormal) > 35) {
            effects.spawnSparks((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 0, 0, 5);
          }
          if ((a.isPlayer || b.isPlayer) && audio && a.scrapeCooldown <= 0) {
            audio.playScrape();
            a.scrapeCooldown = 0.25;
          }
        }
      }
    }
  }
}
