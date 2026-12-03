import React from 'react';
import { Zap } from 'lucide-react';

const TEST_EVENT_OPTIONS = [
  'player.weapon.fire',
  'weather.thunder',
  'player.kick',
  'object.break',
  'object.impact',
  'object.door.open',
  'object.door.close',
  'player.land',
];

export interface SoundscapeDiagnosticsTestEventControlsProps {
  onTriggerEvent: (type: string, intensity?: number) => void;
}

export const SoundscapeDiagnosticsTestEventControls: React.FC<SoundscapeDiagnosticsTestEventControlsProps> = ({
  onTriggerEvent,
}) => (
    <div className="pt-1 flex flex-wrap gap-1.5">
      {TEST_EVENT_OPTIONS.map((evtType) => (
        <button
          key={evtType}
          type="button"
          data-testid={`diag-event-${evtType}`}
          onClick={() => onTriggerEvent(evtType, 1.0)}
          className="px-2 py-1 rounded bg-[#17231c] hover:bg-[#223429] border border-white/12 font-mono text-[10.5px] text-[#cfe0cd] flex items-center gap-1 cursor-pointer"
        >
          <Zap className="w-3 h-3 text-[#e0b86d]" />
          {evtType}
        </button>
      ))}
    </div>
);
