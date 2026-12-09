import { useEffect, useRef } from 'react';
import {
  DEFAULT_GAMEPAD_SETTINGS,
  GAMEPAD_ACTIONS,
  GAMEPAD_BUTTONS,
  OPTIONS_HOLD_BUTTON,
  TOUCHPAD_HOLD_BUTTON,
  rebindGamepad,
  type GamepadAction,
  type GamepadSettings,
} from '../game/gamepadInput';
import { useLanguage } from '../i18n/i18n';
import { HoldActionButton } from './HoldActionButton';

interface Props {
  settings: GamepadSettings;
  connected: boolean;
  onChange: (settings: GamepadSettings) => void;
  captureAction: GamepadAction | null;
  onCaptureActionChange: (action: GamepadAction | null) => void;
  onClose: () => void;
}

const captureOption = 'capture';
const controlStyle = 'rounded border border-white/20 bg-[#18231c] px-3 py-1.5 text-[#eef3ec]';

export function GamepadSettingsDialog({
  settings, connected, onChange, captureAction, onCaptureActionChange, onClose,
}: Props) {
  const { t } = useLanguage();
  const sharedMapButton = settings.bindings.map === settings.bindings.pause;
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby="gamepad-settings-title"
      onCancel={(event) => {
        event.preventDefault();
        if (captureAction) onCaptureActionChange(null);
        else onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(92vw,30rem)] overflow-y-auto rounded-lg border border-white/12 bg-[#101813] p-5 text-[#eef3ec] backdrop:bg-[#070b09]/78"
    >
      <div className="flex items-center justify-between gap-4">
        <h2 id="gamepad-settings-title" className="font-display text-xl">{t('gamepad.title')}</h2>
        <HoldActionButton
          holdMs={0}
          autoFocus
          kbShortcut="Esc"
          gamepadAction="menuBack"
          className={`inline-flex items-center gap-1.5 cursor-pointer ${controlStyle}`}
          onAction={onClose}
        >
          {t('gamepad.back')}
        </HoldActionButton>
      </div>
      <p role="status" className="mt-2 text-sm text-[#a5b9a4]">
        {t(connected ? 'gamepad.connected' : 'gamepad.disconnected')}
      </p>
      {captureAction && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded border border-[#e8d6a4]/40 px-3 py-2 text-sm">
          <p role="status">
            {t('gamepad.captureWaiting', { action: t(`gamepad.action.${captureAction}`) })}
          </p>
          <HoldActionButton
            holdMs={0}
            className={`inline-flex items-center gap-1.5 cursor-pointer ${controlStyle}`}
            onAction={() => onCaptureActionChange(null)}
          >
            {t('gamepad.captureCancel')}
          </HoldActionButton>
        </div>
      )}
      <div className="mt-4 grid gap-2 text-sm">
        <label className="flex justify-between gap-3">
          {t('gamepad.swapSticks')}
          <input type="checkbox" checked={settings.swapSticks}
            onChange={(event) => onChange({ ...settings, swapSticks: event.target.checked })} />
        </label>
        <label className="flex justify-between gap-3">
          {t('gamepad.invertLook')}
          <input type="checkbox" checked={settings.invertLook}
            onChange={(event) => onChange({ ...settings, invertLook: event.target.checked })} />
        </label>
        <label className="flex justify-between gap-3">
          {t('gamepad.sensitivity')}
          <input type="range" min={0.5} max={2} step={0.1} value={settings.sensitivity}
            onChange={(event) => onChange({ ...settings, sensitivity: event.target.valueAsNumber })} />
        </label>
      </div>
      <div className="mt-4 grid gap-2 border-t border-white/12 pt-4 text-sm">
        {GAMEPAD_ACTIONS.map((action) => (
          <label key={action} className="flex items-center justify-between gap-3">
            {sharedMapButton && action === 'map' ? t('gamepad.mapHold') : t(`gamepad.action.${action}`)}
            <select
              className={controlStyle}
              value={captureAction === action ? captureOption : settings.bindings[action]}
              data-gamepad-confirm
              onBlur={(event) => {
                event.currentTarget.value = captureAction === action ? captureOption : String(settings.bindings[action]);
              }}
              onChange={(event) => {
                const button = event.currentTarget.value;
                if (button === captureOption) {
                  onCaptureActionChange(action);
                } else {
                  onCaptureActionChange(null);
                  onChange(rebindGamepad(settings, action, Number(button)));
                }
              }}
            >
              <option value={captureOption}>{t('gamepad.captureOption')}</option>
              {GAMEPAD_BUTTONS.map((name, index) => name && (
                <option key={name} value={index}>
                  {index === TOUCHPAD_HOLD_BUTTON ? t('gamepad.touchpadHold')
                    : index === OPTIONS_HOLD_BUTTON ? t('gamepad.optionsHold') : name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <p className="mt-3 text-xs text-[#a5b9a4]">{t('gamepad.swapHint')}</p>
      <HoldActionButton
        holdMs={0}
        className={`mt-4 inline-flex items-center gap-1.5 cursor-pointer ${controlStyle}`}
        onAction={() => {
          onCaptureActionChange(null);
          onChange(DEFAULT_GAMEPAD_SETTINGS);
        }}
      >
        {t('gamepad.reset')}
      </HoldActionButton>
    </dialog>
  );
}
