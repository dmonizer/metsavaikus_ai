export interface MetricRulerTick {
  distanceM: number;
  offsetPx: number;
}

export function computeMetricRulerTicks(lengthPx: number, metersPerPixel: number): MetricRulerTick[] {
  if (!Number.isFinite(metersPerPixel) || metersPerPixel <= 0 || lengthPx <= 0) return [];
  const targetStep = lengthPx * metersPerPixel / 5;
  const magnitude = 10 ** Math.floor(Math.log10(targetStep));
  const step = [1, 2, 5, 10].find((value) => value * magnitude >= targetStep)! * magnitude;
  const ticks: MetricRulerTick[] = [];
  for (let distanceM = 0; distanceM <= lengthPx * metersPerPixel; distanceM += step) {
    ticks.push({ distanceM: Math.round(distanceM * 1000) / 1000, offsetPx: distanceM / metersPerPixel });
  }
  return ticks;
}
