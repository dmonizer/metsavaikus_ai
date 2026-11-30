import { useEffect, useEffectEvent, useState, type RefObject } from 'react';
import { GamepadReader, getStandardGamepad } from '../game/gamepadInput';

export function useGamepadMenu(
  root: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  backButton: number,
  onBack: () => void,
): boolean {
  const [connected, setConnected] = useState(false);
  const goBack = useEffectEvent(onBack);
  const setConnection = useEffectEvent((value: boolean) => {
    if (value !== connected) setConnected(value);
  });
  const backControl = useEffectEvent(() => backButton);

  useEffect(() => {
    const reader = new GamepadReader();
    let frame = 0;

    const poll = () => {
      frame = requestAnimationFrame(poll);
      const pad = document.hidden ? undefined : getStandardGamepad();
      setConnection(!!pad);
      if (!enabled || !document.hasFocus()) {
        reader.reset();
        return;
      }
      reader.update(pad);
      if (!reader.pressed) return;

      const dialogs = root.current?.querySelectorAll<HTMLElement>('[aria-modal="true"]');
      const scope = root.current?.querySelector('dialog[open]') ?? dialogs?.[dialogs.length - 1] ??
        root.current?.querySelector('[data-testid="title-screen"], [data-testid="sleeping-overlay"]');
      if (!scope) return;

      const back = backControl();
      if (reader.wasPressed(1) || (back > 1 && back < 12 && reader.wasPressed(back))) {
        goBack();
        return;
      }

      const confirm = reader.wasPressed(0);
      const next = reader.wasPressed(13);
      const previous = reader.wasPressed(12);
      const increase = reader.wasPressed(15);
      const decrease = reader.wasPressed(14);
      if (!confirm && !next && !previous && !increase && !decrease) return;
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
        if (increase) active.stepUp();
        else active.stepDown();
        active.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (confirm && active?.hasAttribute('data-gamepad-confirm')) {
        active.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (confirm && active) {
        active.click();
      } else if (index < 0 || next || previous) {
        const target = index < 0 ? (previous ? controls.length - 1 : 0)
          : (index + (next ? 1 : -1) + controls.length) % controls.length;
        controls[target].focus({ focusVisible: true });
      }
    };

    frame = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(frame);
  }, [enabled, root]);

  return connected;
}
