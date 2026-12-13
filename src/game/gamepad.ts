/**
 * Pure Web Gamepad API mapping & edge-trigger state tracker.
 * Supports Xbox, PlayStation, Switch Pro, and standard HID controllers.
 */

export interface GamepadButtonState {
  pressed: boolean;
  value?: number;
}

export interface GamepadLike {
  connected: boolean;
  id: string;
  axes: readonly number[];
  buttons: readonly GamepadButtonState[];
}

export interface GamepadInputSnapshot {
  connected: boolean;
  controllerName: string | null;
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  hasAimInput: boolean;
  sprintHeld: boolean;
  interactHeld: boolean;
  // Edge-triggered one-shot actions (true only on the frame the button is pressed)
  interactJustPressed: boolean;
  attackJustPressed: boolean;
  flashlightJustPressed: boolean;
  reloadJustPressed: boolean;
  prevWeaponJustPressed: boolean;
  nextWeaponJustPressed: boolean;
  cctvJustPressed: boolean;
  inventoryJustPressed: boolean;
  mapJustPressed: boolean;
  pauseJustPressed: boolean;
  cancelJustPressed: boolean;
}

export interface GamepadTracker {
  prevButtons: boolean[];
}

export const STICK_MOVE_DEADZONE = 0.2;
export const STICK_AIM_DEADZONE = 0.24;

export function createGamepadTracker(): GamepadTracker {
  return { prevButtons: new Array<boolean>(20).fill(false) };
}

function isBtnPressed(gp: GamepadLike, index: number): boolean {
  const b = gp.buttons[index];
  if (!b) return false;
  return Boolean(b.pressed || (typeof b.value === 'number' && b.value > 0.45));
}

function applyRadialDeadzone(rawX: number, rawY: number, deadzone: number): { x: number; y: number; active: boolean } {
  const mag = Math.hypot(rawX, rawY);
  if (mag < deadzone) return { x: 0, y: 0, active: false };
  const clamped = Math.min(1, mag);
  const scaled = (clamped - deadzone) / (1 - deadzone);
  return {
    x: (rawX / mag) * scaled,
    y: (rawY / mag) * scaled,
    active: true,
  };
}

export function pollGamepadSnapshot(
  gamepads: readonly (GamepadLike | null | undefined)[],
  tracker: GamepadTracker
): GamepadInputSnapshot {
  const active = gamepads.find((g): g is GamepadLike => Boolean(g && g.connected));
  if (!active) {
    tracker.prevButtons.fill(false);
    return {
      connected: false,
      controllerName: null,
      moveX: 0,
      moveY: 0,
      aimX: 0,
      aimY: 0,
      hasAimInput: false,
      sprintHeld: false,
      interactHeld: false,
      interactJustPressed: false,
      attackJustPressed: false,
      flashlightJustPressed: false,
      reloadJustPressed: false,
      prevWeaponJustPressed: false,
      nextWeaponJustPressed: false,
      cctvJustPressed: false,
      inventoryJustPressed: false,
      mapJustPressed: false,
      pauseJustPressed: false,
      cancelJustPressed: false,
    };
  }

  const curr: boolean[] = new Array<boolean>(20).fill(false);
  for (let i = 0; i < Math.min(20, active.buttons.length); i++) {
    curr[i] = isBtnPressed(active, i);
  }
  const justPressed = (idx: number): boolean => Boolean(curr[idx] && !tracker.prevButtons[idx]);

  // Left stick + D-Pad movement (axes 0, 1; D-Pad Left=14, Right=15, Up=12, Down=13)
  const ls = applyRadialDeadzone(active.axes[0] ?? 0, active.axes[1] ?? 0, STICK_MOVE_DEADZONE);
  let moveX = ls.x;
  let moveY = ls.y;
  if (!ls.active) {
    if (curr[14]) moveX -= 1;
    if (curr[15]) moveX += 1;
    // Allow D-Pad Left/Right to nudge movement if stick is idle
  }

  // Right stick aiming (axes 2, 3)
  const rs = applyRadialDeadzone(active.axes[2] ?? 0, active.axes[3] ?? 0, STICK_AIM_DEADZONE);

  // Standard Gamepad Mapping (Xbox / PlayStation / Switch Pro):
  // 0: A / Cross -> Interact / Action
  // 1: B / Circle -> Flashlight (or Cancel/Back in modals)
  // 2: X / Square -> Attack / Use weapon
  // 3: Y / Triangle -> Reload
  // 4: LB / L1 -> Previous weapon
  // 5: RB / R1 -> Next weapon
  // 6: LT / L2 -> Sprint (hold)
  // 7: RT / R2 -> Attack / Fire
  // 8: Back / View / Share -> Toggle Map
  // 9: Start / Menu / Options -> Pause
  // 10: L3 -> Sprint (hold)
  // 11: R3 -> CCTV / Tablet
  // 12: D-Pad Up -> CCTV / Tablet
  // 13: D-Pad Down -> Inventory Wheel
  const snapshot: GamepadInputSnapshot = {
    connected: true,
    controllerName: active.id || 'Mando',
    moveX,
    moveY,
    aimX: rs.x,
    aimY: rs.y,
    hasAimInput: rs.active,
    sprintHeld: curr[6] || curr[10],
    interactHeld: curr[0],
    interactJustPressed: justPressed(0),
    attackJustPressed: justPressed(7) || justPressed(2),
    flashlightJustPressed: justPressed(1),
    reloadJustPressed: justPressed(3),
    prevWeaponJustPressed: justPressed(4),
    nextWeaponJustPressed: justPressed(5),
    cctvJustPressed: justPressed(11) || justPressed(12),
    inventoryJustPressed: justPressed(13),
    mapJustPressed: justPressed(8),
    pauseJustPressed: justPressed(9),
    cancelJustPressed: justPressed(1),
  };

  for (let i = 0; i < 20; i++) {
    tracker.prevButtons[i] = curr[i];
  }

  return snapshot;
}

export function readBrowserGamepads(): readonly (GamepadLike | null)[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return [];
  }
  try {
    return Array.from(navigator.getGamepads());
  } catch {
    return [];
  }
}
