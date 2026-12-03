import { useRef, useState, type MouseEvent } from 'react';
import { getWheelStepAngle, WHEEL_HUB_RADIUS, WHEEL_SIZE, type WheelSlot } from './backpackWheelModel';

export function useWheelSelection(slots: WheelSlot[]) {
  const wheelRef = useRef<HTMLDivElement>(null);
  const [selectedKey, onSelectSlot] = useState<string | null>(null);
  const selectedIndex = slots.findIndex((slot) => slot.key === selectedKey);
  const activeIndex = slots.length === 0 ? -1 : Math.max(0, selectedIndex);

  const onWheelMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    if (slots.length <= 1 || !wheelRef.current) return;
    const rect = wheelRef.current.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const scaledHubRadius = (WHEEL_HUB_RADIUS / WHEEL_SIZE) * rect.width;
    if (Math.hypot(dx, dy) < scaledHubRadius * 0.94) return;

    const angle = Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2;
    const step = getWheelStepAngle(slots.length);
    const index = Math.floor((angle + step / 2) / step) % slots.length;
    onSelectSlot(slots[index].key);
  };

  return {
    activeIndex,
    activeSlot: slots[activeIndex] ?? null,
    wheelRef,
    onWheelMouseMove,
    onSelectSlot,
  };
}
