import { useEffect, useEffectEvent, useState, type RefObject } from 'react';
import {
  BACKPACK_ACTION_HOLD_MS, ButtonHold, GAMEPAD_BUTTONS, GamepadReader, getBackpackActionButton, getStandardGamepad,
  OPTIONS_HOLD_BUTTON, resolveGamepadBindings, TOUCHPAD_BUTTON, TOUCHPAD_HOLD_BUTTON, type GamepadBindings,
} from '../game/gamepadInput';
import {
  findColumnSiblingIndex,
  getGamepadHoldKey,
  resolveGamepadHoldTarget,
} from './gamepadMenuHelpers';
import { showHoldFeedback } from './holdFeedback';

const ACTION_FLASH_MS = 180;

export type MapStickInput = (zoomY: number, panX: number, panY: number, deltaSeconds: number) => void;

export function useGamepadMenu(
  root: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  bindings: GamepadBindings,
  onBack: () => void,
  onCaptureButton: ((button: number) => void) | null,
  mapStickInput: RefObject<MapStickInput | null>,
): number {
  const [buttonCount, setButtonCount] = useState(0);
  const goBack = useEffectEvent(onBack);
  const isCapturing = useEffectEvent(() => onCaptureButton !== null);
  const captureInput = useEffectEvent((reader: GamepadReader) => {
    if (!onCaptureButton) return false;
    const button = GAMEPAD_BUTTONS.findIndex((label, index) => label && reader.wasPressed(index));
    if (button >= 0) onCaptureButton(button);
    return true;
  });
  const setConnection = useEffectEvent((count: number) => {
    if (count !== buttonCount) setButtonCount(count);
  });
  const resolveBindings = useEffectEvent((hasTouchpad: boolean) => resolveGamepadBindings(bindings, hasTouchpad));

  useEffect(() => {
    const reader = new GamepadReader();
    const actionHold = new ButtonHold();
    let frame = 0;
    let lastFrameAt: number | null = null;
    let holdTarget: HTMLButtonElement | null = null;
    let heldItemKey: string | undefined;
    let holdButton = 0;
    let flashUntil = 0;
    let wasCapturing = false;

    const clearAction = () => {
      showHoldFeedback(holdTarget, 0);
      actionHold.reset();
      holdTarget = null;
      heldItemKey = undefined;
      flashUntil = 0;
    };

    const resetInput = () => {
      reader.reset();
      lastFrameAt = null;
      if (holdTarget) clearAction();
    };

    const poll = (now: number) => {
      frame = requestAnimationFrame(poll);
      const pad = document.hidden ? undefined : getStandardGamepad();
      setConnection(pad?.buttons.length ?? 0);
      if (!enabled || !pad || !document.hasFocus()) {
        resetInput();
        return;
      }
      const capture = isCapturing();
      if (wasCapturing && !capture) resetInput();
      wasCapturing = capture;
      const activeBindings = resolveBindings(!!pad.buttons[TOUCHPAD_BUTTON]);
      reader.update(pad, false, { bindings: activeBindings, now, capture });
      const deltaSeconds = lastFrameAt === null ? 0 : Math.min(0.05, (now - lastFrameAt) / 1000);
      lastFrameAt = now;
      const mapInput = mapStickInput.current;
      const moveMap = mapInput && (reader.move.y || reader.look.x || reader.look.y);
      if (!reader.pressed && !holdTarget && !moveMap) return;
      if (captureInput(reader)) return;

      const dialogs = root.current?.querySelectorAll<HTMLElement>('[aria-modal="true"]');
      const scope = root.current?.querySelector('dialog[open]') ?? dialogs?.[dialogs.length - 1] ??
        root.current?.querySelector('[data-testid="title-screen"], [data-testid="sleeping-overlay"]');
      if (!scope) {
        if (holdTarget) clearAction();
        return;
      }

      const previousSlot = reader.wasPressed(4);
      const nextSlot = reader.wasPressed(5);
      if (previousSlot || nextSlot) {
        const slots = Array.from(scope.querySelectorAll<HTMLButtonElement>('[data-gamepad-wheel-slot]'));
        if (slots.length > 0) {
          const selected = slots.findIndex((slot) => slot.getAttribute('aria-pressed') === 'true');
          const next = selected < 0 ? 0 : (selected + (nextSlot ? 1 : -1) + slots.length) % slots.length;
          clearAction();
          slots[next].click();
          slots[next].focus({ preventScroll: true });
          return;
        }
      }

      const shortcut = [...scope.querySelectorAll<HTMLButtonElement>('[data-gamepad-shortcut]')]
        .find((button) => !button.disabled && reader.wasPressed(Number(button.dataset.gamepadShortcut)));
      if (shortcut) {
        clearAction();
        shortcut.click();
        return;
      }

      const next = reader.wasPressed(13);
      const previous = reader.wasPressed(12);
      const increase = reader.wasPressed(15);
      const decrease = reader.wasPressed(14);
      const duration = scope.querySelector<HTMLInputElement>('[data-gamepad-duration]');
      if (duration && (increase || decrease)) {
        stepGamepadRange(duration, increase);
        return;
      }

      const back = activeBindings.pause;
      if (reader.wasPressed(1) || (((back > 1 && back < 12) || back === TOUCHPAD_BUTTON || back === TOUCHPAD_HOLD_BUTTON || back === OPTIONS_HOLD_BUTTON) && reader.wasPressed(back))) {
        clearAction();
        goBack();
        return;
      }

      if (scope.hasAttribute('data-gamepad-map') && moveMap) {
        mapInput(reader.move.y, reader.look.x, reader.look.y, deltaSeconds);
      }

      const focused = document.activeElement;
      const wheel = scope.hasAttribute('data-gamepad-action-wheel');
      const primary = wheel ? scope.querySelector<HTMLButtonElement>('[data-gamepad-primary]') : null;
      const usesPrimary = wheel && (!scope.contains(focused) || focused === primary ||
        !!focused?.hasAttribute('data-gamepad-wheel-slot'));
      const navigating = next || previous || increase || decrease;
      const actionButton = getBackpackActionButton(activeBindings);
      const actionPressed = reader.wasPressed(actionButton);
      const confirmPressed = reader.wasPressed(0);
      const target = resolveGamepadHoldTarget(scope, focused, usesPrimary, primary, navigating);
      const targetKey = target ? getGamepadHoldKey(target) : undefined;
      if (holdTarget && (target !== holdTarget || !holdTarget.isConnected || targetKey !== heldItemKey)) {
        clearAction();
      }
      const focusedHold = !usesPrimary && target !== null;
      const startedWithConfirm = focusedHold && confirmPressed;
      const startedWithAction = (usesPrimary || focusedHold) && actionPressed;
      if (target && (startedWithConfirm || startedWithAction)) {
        holdTarget = target;
        heldItemKey = targetKey;
        holdButton = startedWithConfirm ? 0 : actionButton;
        flashUntil = 0;
      }
      if (holdTarget) {
        const duration = Number(holdTarget.dataset.holdMs) || BACKPACK_ACTION_HOLD_MS;
        const pressedNow = holdButton === 0 ? confirmPressed : actionPressed;
        const heldNow = reader.isHeld(holdButton);
        const outcome = actionHold.update(heldNow, pressedNow, now, duration);
        if (outcome === 'complete') flashUntil = now + ACTION_FLASH_MS;
        showHoldFeedback(holdTarget, actionHold.progress, now < flashUntil);
        if (outcome === 'complete') holdTarget.click();
        if (!heldNow && now >= flashUntil) clearAction();
      }

      const confirm = confirmPressed && !usesPrimary && !focusedHold;
      if (!confirm && !navigating) return;
      const controls = Array.from(scope.querySelectorAll<HTMLElement>(
        'button:not(:disabled), a[href], select:not(:disabled), input:is([type="checkbox"], [type="range"]):not(:disabled)',
      )).filter((control) => control.getClientRects().length > 0 && !control.closest('[inert]'));
      if (controls.length === 0) return;
      const index = controls.findIndex((control) => control === document.activeElement);
      const active = controls[index];
      if (active instanceof HTMLSelectElement && (increase || decrease)) {
        const direction = increase ? 1 : -1;
        let option = active.selectedIndex + direction;
        while (active.options[option]?.disabled) option += direction;
        if (active.options[option]) {
          active.selectedIndex = option;
          if (!active.hasAttribute('data-gamepad-confirm')) {
            active.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
      } else if (active instanceof HTMLInputElement && active.type === 'range' && (increase || decrease)) {
        stepGamepadRange(active, increase);
      } else if (confirm && active?.hasAttribute('data-gamepad-confirm')) {
        active.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (confirm && active) {
        active.click();
      } else if (increase || decrease) {
        const entries = controls.map((control) => ({
          columnId: control.closest<HTMLElement>('[data-gamepad-column]')?.dataset.gamepadColumn ?? '',
        }));
        const columnTarget = index >= 0 ? findColumnSiblingIndex(entries, index, increase) : null;
        const targetIndex = columnTarget ??
          (index < 0 ? 0 : (index + (increase ? 1 : -1) + controls.length) % controls.length);
        controls[targetIndex].focus({ focusVisible: true });
      } else if (index < 0 || next || previous) {
        const targetIndex = index < 0 ? (previous ? controls.length - 1 : 0)
          : (index + (next ? 1 : -1) + controls.length) % controls.length;
        controls[targetIndex].focus({ focusVisible: true });
      }
    };

    window.addEventListener('blur', resetInput);
    document.addEventListener('visibilitychange', resetInput);
    frame = requestAnimationFrame(poll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('blur', resetInput);
      document.removeEventListener('visibilitychange', resetInput);
      clearAction();
    };
  }, [enabled, root, mapStickInput]);

  return buttonCount;
}

function stepGamepadRange(input: HTMLInputElement, increase: boolean): void {
  if (increase) input.stepUp();
  else input.stepDown();
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
