// Tastatur/Maus mit Pointer-Lock.
export class Input {
  keys = new Set<string>();
  pressed = new Set<string>();
  released = new Set<string>();
  mouse = { dx: 0, dy: 0, l: false, r: false, lP: false, rP: false, lR: false, rR: false, mP: false, wheel: 0 };
  locked = false;
  enabled = true;
  sensitivity = 1;
  invertY = false;
  constructor(private canvas: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      if (isTyping(e)) return;
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow') || (e.code === 'KeyF' && this.locked)) e.preventDefault();
    });
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.released.add(e.code);
    });
    addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.l = this.mouse.r = false;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.locked) {
        this.lock();
        return;
      }
      if (e.button === 0) {
        this.mouse.l = true;
        this.mouse.lP = true;
      }
      if (e.button === 2) {
        this.mouse.r = true;
        this.mouse.rP = true;
      }
      if (e.button === 1) {
        this.mouse.mP = true;
        e.preventDefault();
      }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0 && this.mouse.l) {
        this.mouse.l = false;
        this.mouse.lR = true;
      }
      if (e.button === 2 && this.mouse.r) {
        this.mouse.r = false;
        this.mouse.rR = true;
      }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouse.dx += e.movementX;
      this.mouse.dy += e.movementY;
    });
    addEventListener(
      'wheel',
      (e) => {
        if (this.locked) this.mouse.wheel += Math.sign(e.deltaY);
      },
      { passive: true },
    );
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) {
        this.mouse.l = this.mouse.r = false;
        this.onUnlock?.();
      }
    });
  }
  onUnlock?: () => void;
  lock() {
    if (!this.enabled) return;
    const r = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
    if (r && typeof r.catch === 'function') r.catch(() => {});
  }
  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }
  down(code: string) {
    return this.enabled && this.keys.has(code);
  }
  hit(code: string) {
    return this.enabled && this.pressed.has(code);
  }
  endFrame() {
    this.pressed.clear();
    this.released.clear();
    this.mouse.dx = this.mouse.dy = 0;
    this.mouse.lP = this.mouse.rP = this.mouse.lR = this.mouse.rR = this.mouse.mP = false;
    this.mouse.wheel = 0;
  }
}

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}
