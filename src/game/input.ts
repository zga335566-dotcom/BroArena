export interface MoveIntent {
  x: number;
  y: number;
}

const keys = new Set<string>();
const touchMove: MoveIntent = { x: 0, y: 0 };
let attackQueued = false;
let bootsQueued = false;
let pierceQueued = false;
let altHeld = false;

const GAME_CODES = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'AltLeft',
  'AltRight',
  'KeyI',
  'KeyJ',
  'KeyP',
  'KeyM',
  'Escape',
  'KeyR',
  'KeyE',
  'Digit1',
  'Digit2',
  'Digit3',
  'Numpad1',
  'Numpad2',
  'Numpad3',
  'Tab',
]);

const BROWSER_CHORDS = new Set(['KeyD', 'KeyL', 'KeyF', 'KeyS', 'KeyR', 'KeyP', 'KeyA']);

export function bindKeyboard(): void {
  window.addEventListener('keydown', onKeyDown, { capture: true });
  window.addEventListener('keyup', onKeyUp, { capture: true });
  window.addEventListener('blur', releaseKeys);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseKeys();
  });
}

export function bindBrowserShortcutBlock(): void {
  window.addEventListener('keydown', blockBrowserShortcut);
  window.addEventListener('keyup', blockBrowserShortcut);
}

export function setTouchMove(x: number, y: number): void {
  touchMove.x = x;
  touchMove.y = y;
}

export function queueAttack(): void {
  attackQueued = true;
}

export function consumeAttack(): boolean {
  const queued = attackQueued;
  attackQueued = false;
  return queued;
}

export function queueBootsAbility(): void {
  bootsQueued = true;
}

export function consumeBootsAbility(): boolean {
  const queued = bootsQueued;
  bootsQueued = false;
  return queued;
}

export function consumePierce(): boolean {
  const queued = pierceQueued;
  pierceQueued = false;
  return queued;
}

export function isAltHeld(): boolean {
  return altHeld || keys.has('AltLeft') || keys.has('AltRight');
}

export function readMoveIntent(): MoveIntent {
  let x = touchMove.x;
  let y = touchMove.y;

  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;

  const length = Math.hypot(x, y);
  if (length > 1) {
    x /= length;
    y /= length;
  }

  return { x, y };
}

function onKeyDown(event: KeyboardEvent): void {
  syncAlt(event);
  keys.add(event.code);
  if (event.code === 'Space') attackQueued = true;
  if ((event.code === 'ShiftLeft' || event.code === 'ShiftRight') && !event.repeat) bootsQueued = true;
  if (event.code === 'KeyE' && !event.repeat) pierceQueued = true;
}

function onKeyUp(event: KeyboardEvent): void {
  syncAlt(event);
  keys.delete(event.code);
}

function blockBrowserShortcut(event: KeyboardEvent): void {
  if (shouldCapture(event)) event.preventDefault();
}

function shouldCapture(event: KeyboardEvent): boolean {
  const target = event.target;
  if (target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
    return false;
  }
  if (event.code === 'F12') return false;
  if (event.ctrlKey && event.shiftKey && (event.code === 'KeyI' || event.code === 'KeyJ' || event.code === 'KeyC')) {
    return false;
  }
  if (event.altKey || event.code === 'AltLeft' || event.code === 'AltRight') return true;
  if ((event.ctrlKey || event.metaKey) && BROWSER_CHORDS.has(event.code)) return true;
  if (event.code === 'F5') return false;
  return GAME_CODES.has(event.code);
}

function syncAlt(event: KeyboardEvent): void {
  altHeld = event.altKey || event.getModifierState('Alt');
}

function releaseKeys(): void {
  keys.clear();
  setTouchMove(0,0);
  altHeld = false;
}
