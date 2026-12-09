import React, { useEffect, useRef } from 'react';
import { BACKPACK_ACTION_HOLD_MS, ButtonHold } from '../game/gamepadInput';
import { useInputMode } from './InputModeContext';
import {
  resolveButtonShortcut,
  shouldIgnoreHoldButtonClick,
  type GamepadButtonTarget,
} from './gamepadMenuHelpers';
import { showHoldFeedback } from './holdFeedback';

const ACTION_FLASH_MS = 160;
const CLICK_GUARD_MS = 60;
const DEFAULT_SHORTCUT_CLASS =
  'inline-flex items-center rounded border border-white/20 bg-black/35 px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none tracking-normal normal-case text-current opacity-85 shrink-0';

export interface HoldActionButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  onAction: () => void;
  holdMs?: number;
  highlightMs?: number;
  kbShortcut?: string | null;
  gamepadShortcut?: string | null;
  gamepadAction?: GamepadButtonTarget;
  blurOnAction?: boolean;
  shortcutClassName?: string;
}

export const HoldActionButton: React.FC<HoldActionButtonProps> = ({
  onAction,
  holdMs = BACKPACK_ACTION_HOLD_MS,
  highlightMs = ACTION_FLASH_MS,
  kbShortcut,
  gamepadShortcut,
  gamepadAction,
  blurOnAction = false,
  shortcutClassName,
  className,
  disabled,
  type = 'button',
  tabIndex,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  onPointerLeave,
  onKeyDown,
  onKeyUp,
  onBlur,
  children,
  ...rest
}) => {
  const isHold = holdMs > 0;
  const { controller, controllerConnected, actionButtonLabel } = useInputMode();
  const shortcut = resolveButtonShortcut({
    controllerConnected,
    controller,
    actionButtonLabel,
    kbShortcut,
    gamepadShortcut,
    gamepadAction,
  });

  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const holdRef = useRef(new ButtonHold());
  const modeRef = useRef<'none' | 'pointer' | 'keyboard'>('none');
  const flashUntilRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const pointerGuardRef = useRef(false);
  const keyboardGuardRef = useRef(false);
  const guardTimerRef = useRef<number | null>(null);
  const onActionRef = useRef(onAction);
  onActionRef.current = onAction;

  const stopLoop = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const clearGuardTimer = () => {
    if (guardTimerRef.current !== null) {
      window.clearTimeout(guardTimerRef.current);
      guardTimerRef.current = null;
    }
  };

  const triggerAction = () => {
    onActionRef.current();
    if (blurOnAction || tabIndex === -1) {
      buttonRef.current?.blur();
    }
  };

  const stepFrame = (now: number) => {
    rafRef.current = null;
    if (modeRef.current !== 'none') {
      if (disabled) {
        modeRef.current = 'none';
        holdRef.current.reset();
        flashUntilRef.current = 0;
        showHoldFeedback(buttonRef.current, 0, false);
        return;
      }
      const outcome = holdRef.current.update(true, false, now, holdMs);
      if (outcome === 'complete') {
        modeRef.current = 'none';
        flashUntilRef.current = now + highlightMs;
        showHoldFeedback(buttonRef.current, 1, true);
        triggerAction();
      } else {
        showHoldFeedback(buttonRef.current, holdRef.current.progress, now < flashUntilRef.current);
      }
      rafRef.current = requestAnimationFrame(stepFrame);
      return;
    }
    if (now < flashUntilRef.current) {
      showHoldFeedback(buttonRef.current, 1, true);
      rafRef.current = requestAnimationFrame(stepFrame);
      return;
    }
    showHoldFeedback(buttonRef.current, 0, false);
  };

  const beginHold = (mode: 'pointer' | 'keyboard') => {
    if (disabled || !isHold) return;
    const now = performance.now();
    modeRef.current = mode;
    flashUntilRef.current = 0;
    holdRef.current.update(true, true, now, holdMs);
    showHoldFeedback(buttonRef.current, 0, false);
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(stepFrame);
    }
  };

  const cancelActiveHold = (mode?: 'pointer' | 'keyboard') => {
    if (mode && modeRef.current !== mode) return;
    modeRef.current = 'none';
    holdRef.current.reset();
    if (performance.now() >= flashUntilRef.current) {
      stopLoop();
      showHoldFeedback(buttonRef.current, 0, false);
    }
  };

  useEffect(() => {
    if (disabled || !isHold) {
      modeRef.current = 'none';
      holdRef.current.reset();
      flashUntilRef.current = 0;
      stopLoop();
      showHoldFeedback(buttonRef.current, 0, false);
    }
  }, [disabled, isHold]);

  useEffect(() => () => {
    stopLoop();
    clearGuardTimer();
    holdRef.current.reset();
  }, []);

  const mergedClassName = isHold
    ? className ? `hold-feedback ${className}` : 'hold-feedback'
    : className;

  return (
    <button
      ref={buttonRef}
      type={type}
      tabIndex={tabIndex}
      disabled={disabled}
      data-hold-action={isHold ? 'true' : undefined}
      data-hold-ms={isHold ? holdMs : undefined}
      className={mergedClassName}
      onPointerDown={(e) => {
        onPointerDown?.(e);
        if (!isHold || e.defaultPrevented || disabled) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        clearGuardTimer();
        pointerGuardRef.current = true;
        beginHold('pointer');
      }}
      onPointerUp={(e) => {
        onPointerUp?.(e);
        if (!isHold) return;
        cancelActiveHold('pointer');
        clearGuardTimer();
        guardTimerRef.current = window.setTimeout(() => {
          pointerGuardRef.current = false;
          guardTimerRef.current = null;
        }, CLICK_GUARD_MS);
      }}
      onPointerCancel={(e) => {
        onPointerCancel?.(e);
        if (!isHold) return;
        clearGuardTimer();
        pointerGuardRef.current = false;
        cancelActiveHold('pointer');
      }}
      onPointerLeave={(e) => {
        onPointerLeave?.(e);
        if (!isHold) return;
        clearGuardTimer();
        pointerGuardRef.current = false;
        cancelActiveHold('pointer');
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (!isHold || (e.key !== ' ' && e.key !== 'Enter')) return;
        e.preventDefault();
        if (e.repeat || disabled) return;
        keyboardGuardRef.current = true;
        beginHold('keyboard');
      }}
      onKeyUp={(e) => {
        onKeyUp?.(e);
        if (!isHold || (e.key !== ' ' && e.key !== 'Enter')) return;
        e.preventDefault();
        keyboardGuardRef.current = false;
        cancelActiveHold('keyboard');
      }}
      onBlur={(e) => {
        onBlur?.(e);
        if (!isHold) return;
        clearGuardTimer();
        pointerGuardRef.current = false;
        keyboardGuardRef.current = false;
        cancelActiveHold();
      }}
      onClick={(e) => {
        if (disabled) return;
        if (
          isHold &&
          shouldIgnoreHoldButtonClick(e.detail, pointerGuardRef.current, keyboardGuardRef.current)
        ) {
          pointerGuardRef.current = false;
          return;
        }
        triggerAction();
      }}
      {...rest}
    >
      {children}
      {shortcut && (
        <kbd
          data-shortcut={shortcut}
          className={shortcutClassName ?? DEFAULT_SHORTCUT_CLASS}
        >
          {shortcut}
        </kbd>
      )}
    </button>
  );
};
