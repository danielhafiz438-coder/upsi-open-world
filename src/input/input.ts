/** Device-independent input abstraction: keyboard, mouse/pointer lock, touch (via UI joystick),
 *  and gamepad all feed the same actions. Controls reset on blur/visibility/pointercancel so no key sticks. */

export type Action =
  | 'forward' | 'back' | 'left' | 'right' | 'sprint' | 'jump' | 'crouch'
  | 'ascend' | 'descend' | 'interact' | 'boost' | 'toggleView' | 'exit' | 'boostDown';

const DEFAULT_MAP: Record<Action, string[]> = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  jump: ['Space'],
  crouch: ['KeyC', 'ControlLeft'],
  ascend: ['Space', 'KeyQ'],
  descend: ['ControlLeft', 'KeyZ'],
  interact: ['KeyE', 'KeyF'],
  boost: ['ShiftLeft', 'ShiftRight'],
  toggleView: ['KeyV'],
  exit: ['Escape'],
  boostDown: ['ShiftLeft'],
};

export class Input {
  down = new Set<string>();
  lookX = 0;
  lookY = 0;
  wheel = 0;
  dragging = false;
  dragButton = -1;
  dragX = 0;
  dragY = 0;
  pointerLocked = false;
  lastPointer = { x: 0, y: 0, moved: false };
  /** virtual touch controls driven by the mobile HUD */
  mobile = {
    moveX: 0, moveY: 0, looking: false, lookDX: 0, lookDY: 0,
    jump: false, sprint: false, boost: false, up: 0, down: 0, interact: false,
  };
  private edge = new Set<Action>();
  private map = DEFAULT_MAP;
  private el: HTMLElement | null = null;
  private gamepadIndex: number | null = null;
  private bound: Array<[EventTarget, string, EventListener]> = [];

  attach(el: HTMLElement) {
    this.el = el;
    const add = (t: EventTarget, ev: string, fn: EventListener) => { t.addEventListener(ev, fn); this.bound.push([t, ev, fn]); };
    add(window, 'keydown', ((e: Event) => {
      const ke = e as KeyboardEvent;
      if ((ke.target as HTMLElement)?.tagName === 'INPUT' || (ke.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (this.codeToActions(ke.code).length) {
        if (!ke.repeat) for (const a of this.codeToActions(ke.code)) this.edge.add(a);
        if (ke.code === 'Space' || ke.code.startsWith('Arrow')) ke.preventDefault();
      }
      this.down.add(ke.code);
    }) as EventListener);
    add(window, 'keyup', ((e: Event) => this.down.delete((e as KeyboardEvent).code)) as EventListener);
    add(window, 'blur', (() => this.reset()) as EventListener);
    add(document, 'visibilitychange', (() => { if (document.hidden) this.reset(); }) as EventListener);
    add(el, 'pointerdown', ((e: Event) => {
      const pe = e as PointerEvent;
      this.dragging = true; this.dragButton = pe.button;
      this.lastPointer = { x: pe.clientX, y: pe.clientY, moved: false };
      if (this.wantLock) el.requestPointerLock?.();
    }) as EventListener);
    add(window, 'pointerup', (() => { this.dragging = false; this.dragButton = -1; }) as EventListener);
    add(window, 'pointercancel', (() => { this.dragging = false; this.dragButton = -1; }) as EventListener);
    add(window, 'pointermove', ((e: Event) => {
      const pe = e as PointerEvent;
      if (this.pointerLocked) { this.lookX += pe.movementX; this.lookY += pe.movementY; return; }
      if (this.dragging) {
        this.lookX += pe.clientX - this.lastPointer.x;
        this.lookY += pe.clientY - this.lastPointer.y;
        this.lastPointer = { x: pe.clientX, y: pe.clientY, moved: true };
      }
    }) as EventListener);
    add(el, 'wheel', ((e: Event) => { const we = e as WheelEvent; this.wheel += Math.sign(we.deltaY); we.preventDefault(); }) as EventListener);
    add(document, 'pointerlockchange', (() => { this.pointerLocked = document.pointerLockElement === el; }) as EventListener);
    add(window, 'gamepadconnected', ((e: Event) => { this.gamepadIndex = (e as GamepadEvent).gamepad.index; }) as EventListener);
  }

  wantLock = true;

  detach() {
    for (const [t, ev, fn] of this.bound) t.removeEventListener(ev, fn);
    this.bound = [];
  }

  private codeToActions(code: string): Action[] {
    const out: Action[] = [];
    for (const k of Object.keys(this.map) as Action[]) if (this.map[k].includes(code)) out.push(k);
    return out;
  }

  reset() {
    this.down.clear();
    this.lookX = this.lookY = 0;
    this.dragging = false;
    this.dragButton = -1;
    this.mobile.moveX = this.mobile.moveY = 0;
    this.mobile.looking = false;
    this.mobile.jump = this.mobile.sprint = this.mobile.boost = this.mobile.interact = false;
    this.mobile.up = this.mobile.down = 0;
  }

  isDown(a: Action): boolean {
    if (this.map[a].some((c) => this.down.has(c))) return true;
    switch (a) {
      case 'forward': return this.mobile.moveY < -0.2;
      case 'back': return this.mobile.moveY > 0.2;
      case 'left': return this.mobile.moveX < -0.2;
      case 'right': return this.mobile.moveX > 0.2;
      case 'sprint': return this.mobile.sprint;
      case 'boost': return this.mobile.boost || this.mobile.sprint;
      case 'jump': return this.mobile.jump;
      case 'interact': return this.mobile.interact;
      case 'ascend': return this.mobile.up > 0.2;
      case 'descend': return this.mobile.down > 0.2;
      default: return false;
    }
  }

  /** Edge-triggered action press (consumed once). */
  consume(a: Action): boolean {
    if (this.edge.has(a)) { this.edge.delete(a); return true; }
    return false;
  }

  axis(mode: 'ground' | 'fly' = 'ground'): { x: number; y: number } {
    let x = 0, y = 0;
    if (this.isDown('forward')) y -= 1;
    if (this.isDown('back')) y += 1;
    if (this.isDown('left')) x -= 1;
    if (this.isDown('right')) x += 1;
    if (mode === 'ground' && Math.abs(this.mobile.moveX) > 0.05) x += this.mobile.moveX;
    if (mode === 'ground' && Math.abs(this.mobile.moveY) > 0.05) y += this.mobile.moveY;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  }

  consumeLook(): [number, number] {
    let dx = this.lookX + this.mobile.lookDX;
    let dy = this.lookY + this.mobile.lookDY;
    this.lookX = 0; this.lookY = 0;
    this.mobile.lookDX = 0; this.mobile.lookDY = 0;
    // left stick right-look on gamepad
    const gp = this.gamepad();
    if (gp) {
      const ax = gp.axes[2] ?? 0, ay = gp.axes[3] ?? 0;
      if (Math.abs(ax) > 0.15) dx += ax * 14;
      if (Math.abs(ay) > 0.15) dy += ay * 10;
    }
    return [dx, dy];
  }

  consumeWheel(): number {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  }

  private gamepad(): Gamepad | null {
    if (this.gamepadIndex === null || !navigator.getGamepads) return null;
    return navigator.getGamepads()[this.gamepadIndex] ?? null;
  }

  /** Gamepad left stick + triggers merged into move axis. */
  gamepadAxis(): { x: number; y: number; boost: boolean; jump: boolean } | null {
    const gp = this.gamepad();
    if (!gp) return null;
    const x = Math.abs(gp.axes[0] ?? 0) > 0.15 ? gp.axes[0] : 0;
    const y = Math.abs(gp.axes[1] ?? 0) > 0.15 ? gp.axes[1] : 0;
    const boost = (gp.buttons[7]?.value ?? 0) > 0.2 || (gp.buttons[0]?.pressed ?? false);
    const jump = gp.buttons[0]?.pressed ?? false;
    return { x, y, boost, jump };
  }

  isTouch(): boolean {
    return typeof window !== 'undefined' && (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);
  }
}
