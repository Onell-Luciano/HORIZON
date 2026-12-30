/** Déplacement par position physique (ZQSD/WASD), actions par lettre. */
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set();
    this.queue = [];
    this.look = { x: 0, y: 0 };
    this.wheel = 0;
    this.enabled = false;
    this.drag = false;
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault();
      this.down.add(e.code);
      if (e.repeat) return;
      const digit = /^(?:Digit|Numpad)([1-5])$/.exec(e.code);
      if (digit) this.queue.push(digit[1]);
      else if (e.code === 'Space') this.queue.push('jump');
      else if (e.key.length === 1) this.queue.push(e.key.toLowerCase());
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (this.locked && e.button === 0) this.queue.push('e');
      this.drag = true;
    });
    addEventListener('mouseup', () => { this.drag = false; });
    addEventListener('mousemove', (e) => {
      if (!this.enabled || !(this.locked || this.drag)) return;
      this.look.x += e.movementX;
      this.look.y += e.movementY;
    });
    addEventListener('wheel', (e) => { if (this.enabled) this.wheel += Math.sign(e.deltaY); }, { passive: true });
  }

  get locked() { return document.pointerLockElement === this.canvas; }

  async lock() {
    // refusé dans certaines iframes : le glisser-souris prend le relais
    try { await this.canvas.requestPointerLock(); } catch { /* repli : glisser */ }
  }

  has(...codes) { return codes.some((c) => this.down.has(c)); }

  axis() {
    return {
      x: (this.has('KeyD', 'ArrowRight') ? 1 : 0) - (this.has('KeyA', 'ArrowLeft') ? 1 : 0),
      z: (this.has('KeyW') ? 1 : 0) - (this.has('KeyS') ? 1 : 0),
    };
  }

  take() {
    const out = { actions: this.queue, look: this.look, wheel: this.wheel };
    this.queue = [];
    this.look = { x: 0, y: 0 };
    this.wheel = 0;
    return out;
  }

  reset() {
    this.down.clear();
    this.take();
  }
}
