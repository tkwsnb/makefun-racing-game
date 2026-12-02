// Keyboard and mouse input manager mapped to virtual 1280x720 canvas coordinates.

import { VIEW_H, VIEW_W } from './config.js';

export function createInput(canvas) {
  const held = new Set();
  const pressed = new Set();
  const pointer = { x: VIEW_W * 0.5, y: VIEW_H * 0.5, down: false, clicked: false };

  function toCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: VIEW_W * 0.5, y: VIEW_H * 0.5 };
    return {
      x: ((clientX - rect.left) / rect.width) * VIEW_W,
      y: ((clientY - rect.top) / rect.height) * VIEW_H,
    };
  }

  function onKeyDown(e) {
    const code = e.code || e.key;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }
    if (!held.has(code)) {
      pressed.add(code);
    }
    held.add(code);
  }

  function onKeyUp(e) {
    const code = e.code || e.key;
    held.delete(code);
  }

  function onBlur() {
    held.clear();
    pressed.clear();
    pointer.down = false;
  }

  function onMouseMove(e) {
    const pos = toCanvasCoords(e.clientX, e.clientY);
    pointer.x = pos.x;
    pointer.y = pos.y;
  }

  function onMouseDown(e) {
    if (e.button !== 0) return;
    const pos = toCanvasCoords(e.clientX, e.clientY);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.down = true;
    pointer.clicked = true;
  }

  function onMouseUp() {
    pointer.down = false;
  }

  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);

  return {
    isHeld(...codes) {
      return codes.some((c) => held.has(c));
    },
    wasPressed(...codes) {
      return codes.some((c) => pressed.has(c));
    },
    getDrivingControls() {
      const accel = held.has('ArrowUp') || held.has('KeyW');
      const brake = held.has('ArrowDown') || held.has('KeyS');
      const left = held.has('ArrowLeft') || held.has('KeyA');
      const right = held.has('ArrowRight') || held.has('KeyD');
      const handbrake = held.has('Space');
      return {
        throttle: accel ? 1 : 0,
        brake: brake ? 1 : 0,
        steer: (right ? 1 : 0) - (left ? 1 : 0),
        handbrake,
      };
    },
    pointer,
    endFrame() {
      pressed.clear();
      pointer.clicked = false;
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
    },
  };
}
