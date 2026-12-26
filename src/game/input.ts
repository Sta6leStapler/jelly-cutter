import { Direction } from '../core/types';

export interface InputCallbacks {
  onMove: (dir: Direction) => void;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  /** Called on a clean click or tap on the canvas (not a swipe) */
  onTap?: (clientX: number, clientY: number) => void;
}

/**
 * Attach keyboard (Arrow/WASD/Z/Y/R), touch swipe, and click/tap input handlers.
 * Returns a cleanup function.
 */
export function attachPlayInput(
  swipeTarget: HTMLElement,
  callbacks: InputCallbacks,
): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.altKey) return;
    if (e.ctrlKey) {
      if (e.key === 'y' || e.key === 'Y' || (e.shiftKey && (e.key === 'z' || e.key === 'Z'))) {
        e.preventDefault();
        callbacks.onRedo();
      } else if (e.key === 'z' || e.key === 'Z') {
        e.preventDefault();
        callbacks.onUndo();
      }
      return;
    }

    let dir: Direction | null = null;
    switch (e.key) {
      case 'ArrowUp':
      case 'w':
      case 'W':
        dir = 'up';
        break;
      case 'ArrowDown':
      case 's':
      case 'S':
        dir = 'down';
        break;
      case 'ArrowLeft':
      case 'a':
      case 'A':
        dir = 'left';
        break;
      case 'ArrowRight':
      case 'd':
      case 'D':
        dir = 'right';
        break;
      case 'z':
      case 'Z':
        e.preventDefault();
        if (e.shiftKey) callbacks.onRedo();
        else callbacks.onUndo();
        return;
      case 'y':
      case 'Y':
        e.preventDefault();
        callbacks.onRedo();
        return;
      case 'Backspace':
        e.preventDefault();
        callbacks.onUndo();
        return;
      case 'r':
      case 'R':
        e.preventDefault();
        callbacks.onReset();
        return;
    }
    if (dir) {
      e.preventDefault();
      callbacks.onMove(dir);
    }
  };

  let touchActive = false;
  let startX = 0;
  let startY = 0;
  let anchorX = 0;
  let anchorY = 0;
  let swiped = false;
  const SWIPE_THRESHOLD = 28;
  const TAP_MAX_DRIFT = 14;

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Never hijack clicks on UI buttons or overlays
    if ((e.target as HTMLElement | null)?.closest('button, .clear-overlay')) {
      return;
    }
    touchActive = true;
    swiped = false;
    startX = e.clientX;
    startY = e.clientY;
    anchorX = e.clientX;
    anchorY = e.clientY;
    try {
      swipeTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!touchActive) return;
    const dx = e.clientX - anchorX;
    const dy = e.clientY - anchorY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (Math.max(absX, absY) < SWIPE_THRESHOLD) return;

    swiped = true;
    const dir: Direction =
      absX > absY ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
    callbacks.onMove(dir);
    // Reset anchor for continuous fluid dragging on mobile
    anchorX = e.clientX;
    anchorY = e.clientY;
  };

  const onPointerUp = (e: PointerEvent) => {
    if (!touchActive) return;
    touchActive = false;
    if (!swiped && callbacks.onTap) {
      const drift = Math.hypot(e.clientX - startX, e.clientY - startY);
      if (drift <= TAP_MAX_DRIFT) {
        callbacks.onTap(e.clientX, e.clientY);
      }
    }
  };

  const onPointerCancel = () => {
    touchActive = false;
    swiped = false;
  };

  window.addEventListener('keydown', onKeyDown);
  swipeTarget.addEventListener('pointerdown', onPointerDown);
  swipeTarget.addEventListener('pointermove', onPointerMove);
  swipeTarget.addEventListener('pointerup', onPointerUp);
  swipeTarget.addEventListener('pointercancel', onPointerCancel);

  return () => {
    window.removeEventListener('keydown', onKeyDown);
    swipeTarget.removeEventListener('pointerdown', onPointerDown);
    swipeTarget.removeEventListener('pointermove', onPointerMove);
    swipeTarget.removeEventListener('pointerup', onPointerUp);
    swipeTarget.removeEventListener('pointercancel', onPointerCancel);
  };
}
