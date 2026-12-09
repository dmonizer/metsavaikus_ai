import React, { createContext, useContext, useMemo } from 'react';
import {
  GAMEPAD_BUTTONS,
  getBackpackActionButton,
  type GamepadSettings,
} from '../game/gamepadInput';

export interface InputModeContextValue {
  controller: GamepadSettings | null;
  controllerConnected: boolean;
  actionButtonLabel: string | null;
}

const DEFAULT_INPUT_MODE: InputModeContextValue = {
  controller: null,
  controllerConnected: false,
  actionButtonLabel: null,
};

const InputModeContext = createContext<InputModeContextValue>(DEFAULT_INPUT_MODE);

interface InputModeProviderProps {
  controller: GamepadSettings | null;
  controllerConnected: boolean;
  children: React.ReactNode;
}

export const InputModeProvider: React.FC<InputModeProviderProps> = ({
  controller,
  controllerConnected,
  children,
}) => {
  const actionButtonLabel = controller
    ? GAMEPAD_BUTTONS[getBackpackActionButton(controller.bindings)]
    : null;

  const value = useMemo<InputModeContextValue>(
    () => ({
      controller,
      controllerConnected,
      actionButtonLabel,
    }),
    [controller, controllerConnected, actionButtonLabel]
  );

  return <InputModeContext.Provider value={value}>{children}</InputModeContext.Provider>;
};

export function useInputMode(): InputModeContextValue {
  return useContext(InputModeContext);
}
