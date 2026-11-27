// Ridgeline Courier — keyboard and mouse.
// One job: turn keys and pointer drags into stick, throttle and game commands.
// The game reads a fresh input snapshot every frame; nothing here knows
// about the flight model or the renderer.

export function createInput() {
  const keys = new Set();
  const input = {
    pitch: 0, // -1 (nose down) .. +1 (nose up)
    roll: 0, // -1 (bank left) .. +1 (bank right)
    throttleTarget: 0, // 0..1, set by W/S or the mouse wheel
    brake: false,
    mousePitch: 0,
    mouseRoll: 0,
    dragging: false,
    pressed: new Set(), // keys pressed since the last snapshot (edge triggers)
    attach() {
      window.addEventListener('keydown', (e) => {
        if (e.repeat) return;
        keys.add(e.code);
        input.pressed.add(e.code);
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
          e.preventDefault();
        }
      });
      window.addEventListener('keyup', (e) => keys.delete(e.code));
      window.addEventListener('blur', () => keys.clear());
      const canvas = document.getElementById('game-canvas');
      if (canvas) {
        canvas.addEventListener('pointerdown', (e) => {
          input.dragging = true;
          canvas.setPointerCapture(e.pointerId);
          input.dragX = e.clientX;
          input.dragY = e.clientY;
        });
        canvas.addEventListener('pointermove', (e) => {
          if (!input.dragging) return;
          const dx = e.clientX - input.dragX;
          const dy = e.clientY - input.dragY;
          input.mouseRoll = Math.max(-1, Math.min(1, dx / 160));
          input.mousePitch = Math.max(-1, Math.min(1, -dy / 160));
        });
        const endDrag = () => {
          input.dragging = false;
          input.mouseRoll = 0;
          input.mousePitch = 0;
        };
        canvas.addEventListener('pointerup', endDrag);
        canvas.addEventListener('pointercancel', endDrag);
        canvas.addEventListener('wheel', (e) => {
          e.preventDefault();
          input.throttleTarget = Math.max(0, Math.min(1, input.throttleTarget - Math.sign(e.deltaY) * 0.08));
        }, { passive: false });
      }
    },
    // Read the current control positions. Call once per frame.
    snapshot() {
      const up = keys.has('ArrowUp') || keys.has('KeyI') ? 1 : 0;
      const down = keys.has('ArrowDown') || keys.has('KeyK') ? 1 : 0;
      const left = keys.has('ArrowLeft') || keys.has('KeyJ') ? 1 : 0;
      const right = keys.has('ArrowRight') || keys.has('KeyL') ? 1 : 0;
      if (keys.has('KeyW')) input.throttleTarget = Math.min(1, input.throttleTarget + 0.02);
      if (keys.has('KeyS')) input.throttleTarget = Math.max(0, input.throttleTarget - 0.02);
      input.pitch = up - down + input.mousePitch;
      input.roll = right - left + input.mouseRoll;
      input.pitch = Math.max(-1, Math.min(1, input.pitch));
      input.roll = Math.max(-1, Math.min(1, input.roll));
      input.brake = keys.has('Space');
      input.throttle = input.throttleTarget;
      const pressed = new Set(input.pressed);
      input.pressed.clear();
      return { ...input, pressed };
    },
    wasPressed(snapshot, ...codes) {
      return codes.some((c) => snapshot.pressed.has(c));
    },
  };
  return input;
}
