import React from 'react';
import { Scale } from 'lucide-react';
import { getItemName, LanguageCode } from '../../i18n/i18n';
import { HoldActionButton } from '../HoldActionButton';
import { ItemArtwork } from '../ItemArtwork';
import {
  describeSectorPath,
  getSlotAngle,
  getWheelNodeSize,
  getWheelStepAngle,
  TranslationFunction,
  WHEEL_CX,
  WHEEL_CY,
  WHEEL_HUB_RADIUS,
  WHEEL_OUTER_WEDGE_RADIUS,
  WHEEL_RING_RADIUS,
  WHEEL_SIZE,
  WheelSlot,
} from './backpackWheelModel';

interface BackpackWheelProps {
  slots: WheelSlot[];
  activeSlot: WheelSlot | null;
  activeIndex: number;
  wheelRef: React.RefObject<HTMLDivElement | null>;
  onWheelMouseMove: (event: React.MouseEvent<HTMLDivElement>) => void;
  onSelectSlot: (key: string) => void;
  controllerActionButton: string | null;
  lang: LanguageCode;
  t: TranslationFunction;
  children: React.ReactNode;
}

function getSlotBorderClass(slot: WheelSlot, isSelected: boolean): string {
  if (isSelected) {
    return 'border-[#9ad09e] bg-[#1e3224] shadow-[0_0_18px_rgba(127,179,130,0.38)] scale-110 z-20';
  }
  if (slot.accent === 'worn') return 'border-[#ddb055]/85 bg-[#292213] hover:border-[#f0c76e] z-10';
  if (slot.accent === 'danger') return 'border-[#b05646]/60 bg-[#1c1311] hover:border-[#d67563] z-10';
  if (slot.accent === 'warn') return 'border-[#c49c4f]/65 bg-[#211b11] hover:border-[#e8be6b] z-10';
  if (slot.accent === 'water') return 'border-[#5c94ad]/50 bg-[#101c21] hover:border-[#85bfd6] z-10';
  return 'border-white/14 bg-[#121c16] hover:border-white/35 z-10';
}

function getSlotItemName(slot: WheelSlot, lang: LanguageCode): string {
  if (slot.kind === 'ballast') return 'Debug Ballast';
  return (slot.kind !== 'bottle' && slot.label) || getItemName(slot.itemId, lang);
}

function getSlotTestId(slot: WheelSlot): string {
  if (slot.kind === 'bottle') return `wheel-node-${slot.bottle.uid}`;
  if (slot.kind === 'ballast') return 'wheel-node-ballast';
  return `wheel-node-${slot.itemId}`;
}

export const BackpackWheel: React.FC<BackpackWheelProps> = ({
  slots,
  activeSlot,
  activeIndex,
  wheelRef,
  onWheelMouseMove,
  onSelectSlot,
  controllerActionButton,
  lang,
  t,
  children,
}) => {
  const stepAngle = getWheelStepAngle(slots.length);
  const activeStartAngle =
    activeIndex >= 0 ? getSlotAngle(activeIndex, stepAngle) - stepAngle / 2 : 0;
  const activeEndAngle = activeStartAngle + stepAngle;
  const nodeSize = getWheelNodeSize(slots.length);

  return (
    <div className="lg:col-span-8 p-4 md:p-5 flex flex-col items-center justify-center bg-[#0d1410]">
      <div className="w-full flex items-center justify-between text-[11px] text-[#8da38c] mb-2 px-1">
        <span>{controllerActionButton
          ? t('gamepad.wheelHoldHint', { button: controllerActionButton })
          : t('backpack.wheelHint')}</span>
        <span className="font-mono tabular-nums text-[#b5c7b4]">
          {t('backpack.wheelItemsCount', { count: slots.length })}
        </span>
      </div>

      <div
        ref={wheelRef}
        data-testid="radial-wheel"
        onMouseMove={onWheelMouseMove}
        className="relative aspect-square select-none"
        style={{ width: `${WHEEL_SIZE}px`, maxWidth: '100%' }}
      >
        <svg
          viewBox={`0 0 ${WHEEL_SIZE} ${WHEEL_SIZE}`}
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <circle
            cx={WHEEL_CX}
            cy={WHEEL_CY}
            r={WHEEL_OUTER_WEDGE_RADIUS}
            fill="#0a100c"
            stroke="rgba(255,255,255,0.10)"
            strokeWidth="1.5"
          />
          <circle
            cx={WHEEL_CX}
            cy={WHEEL_CY}
            r={WHEEL_RING_RADIUS}
            fill="none"
            stroke="rgba(165,195,163,0.12)"
            strokeWidth="1"
            strokeDasharray="4 5"
          />

          {slots.length > 1 &&
            slots.map((s, idx) => {
              const a = getSlotAngle(idx, stepAngle) - stepAngle / 2;
              return (
                <line
                  key={s.key}
                  x1={WHEEL_CX + Math.cos(a) * WHEEL_HUB_RADIUS}
                  y1={WHEEL_CY + Math.sin(a) * WHEEL_HUB_RADIUS}
                  x2={WHEEL_CX + Math.cos(a) * WHEEL_OUTER_WEDGE_RADIUS}
                  y2={WHEEL_CY + Math.sin(a) * WHEEL_OUTER_WEDGE_RADIUS}
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth="1"
                />
              );
            })}

          {activeSlot && slots.length > 1 && (
            <path
              d={describeSectorPath(
                WHEEL_CX,
                WHEEL_CY,
                WHEEL_HUB_RADIUS,
                WHEEL_OUTER_WEDGE_RADIUS - 1,
                activeStartAngle,
                activeEndAngle
              )}
              fill="rgba(79, 122, 88, 0.24)"
              stroke="rgba(143, 192, 146, 0.55)"
              strokeWidth="1.5"
            />
          )}
          {activeSlot && slots.length === 1 && (
            <circle
              cx={WHEEL_CX}
              cy={WHEEL_CY}
              r={(WHEEL_HUB_RADIUS + WHEEL_OUTER_WEDGE_RADIUS) / 2}
              fill="none"
              stroke="rgba(143, 192, 146, 0.35)"
              strokeWidth={WHEEL_OUTER_WEDGE_RADIUS - WHEEL_HUB_RADIUS}
            />
          )}
        </svg>

        {slots.map((slot, idx) => {
          const angle = getSlotAngle(idx, stepAngle);
          const x = WHEEL_CX + Math.cos(angle) * WHEEL_RING_RADIUS;
          const y = WHEEL_CY + Math.sin(angle) * WHEEL_RING_RADIUS;
          const isSelected = idx === activeIndex;
          const itemName = getSlotItemName(slot, lang);

          return (
            <HoldActionButton
              key={slot.key}
              holdMs={0}
              data-testid={getSlotTestId(slot)}
              aria-label={itemName}
              data-gamepad-wheel-slot
              aria-pressed={isSelected}
              title={itemName}
              onMouseEnter={() => onSelectSlot(slot.key)}
              onAction={() => onSelectSlot(slot.key)}
              style={{
                left: `${(x / WHEEL_SIZE) * 100}%`,
                top: `${(y / WHEEL_SIZE) * 100}%`,
                width: `${(nodeSize / WHEEL_SIZE) * 100}%`,
                height: `${(nodeSize / WHEEL_SIZE) * 100}%`,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 flex items-center justify-center transition-transform duration-120 cursor-pointer ${getSlotBorderClass(slot, isSelected)}`}
            >
              {slot.kind === 'ballast' ? (
                <Scale className={slots.length > 12 ? 'w-6 h-6 text-[#e3cb8c]' : 'w-8 h-8 text-[#e3cb8c]'} />
              ) : (
                <ItemArtwork
                  itemId={slot.itemId}
                  waterFillRatio={
                    slot.kind === 'bottle'
                      ? slot.bottle.waterLiters / Math.max(0.1, slot.bottle.capacityLiters)
                      : 1
                  }
                  waterQuality={slot.kind === 'bottle' ? slot.bottle.waterQuality : 'clean'}
                  className={slots.length > 12 ? 'w-8 h-8' : 'w-10 h-10'}
                />
              )}
              <span className="absolute -bottom-1.5 right-0 px-1.5 py-0.25 rounded bg-[#090f0b] border border-white/15 font-mono tabular-nums text-[9.5px] font-semibold text-[#e6efe4] leading-tight">
                {slot.badge}
              </span>
            </HoldActionButton>
          );
        })}

        <div
          data-testid="wheel-center-hub"
          style={{
            width: `${((WHEEL_HUB_RADIUS * 2 - 6) / WHEEL_SIZE) * 100}%`,
            height: `${((WHEEL_HUB_RADIUS * 2 - 6) / WHEEL_SIZE) * 100}%`,
          }}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#0e1611] border border-white/16 shadow-[inset_0_0_28px_rgba(0,0,0,0.65)] flex items-center justify-center z-30"
        >
          {children}
        </div>
      </div>
    </div>
  );
};
