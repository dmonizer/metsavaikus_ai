export function drawCompassRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  innerR: number,
  ringRotationRad: number,
  fineTicks = false
): void {
  const tickInner = innerR + 1.5;
  const stepDeg = fineTicks ? 5 : 15;
  for (let deg = 0; deg < 360; deg += stepDeg) {
    const screenAngle = -Math.PI * 0.5 + (deg * Math.PI) / 180 + ringRotationRad;
    const isCardinal = deg % 90 === 0;
    const isMajor = deg % 30 === 0;
    const isIntercardinal = deg % 45 === 0 && !isCardinal;
    const tickLen = isCardinal
      ? 0
      : fineTicks
        ? isMajor
          ? 5.0
          : deg % 10 === 0
            ? 3.4
            : 1.9
        : isIntercardinal
          ? 4.8
          : 2.6;
    if (tickLen > 0) {
      const cosA = Math.cos(screenAngle);
      const sinA = Math.sin(screenAngle);
      ctx.strokeStyle = isMajor || isIntercardinal
        ? fineTicks
          ? 'rgba(228, 234, 230, 0.72)'
          : 'rgba(228, 232, 229, 0.58)'
        : fineTicks
          ? 'rgba(182, 192, 186, 0.38)'
          : 'rgba(182, 188, 184, 0.34)';
      ctx.lineWidth = isMajor || isIntercardinal ? 1.2 : 0.85;
      ctx.beginPath();
      ctx.moveTo(cx + cosA * tickInner, cy + sinA * tickInner);
      ctx.lineTo(cx + cosA * (tickInner + tickLen), cy + sinA * (tickInner + tickLen));
      ctx.stroke();
    }
  }

  const cardinals: Array<{ label: string; deg: number; isNorth: boolean }> = [
    { label: 'N', deg: 0, isNorth: true },
    { label: 'E', deg: 90, isNorth: false },
    { label: 'S', deg: 180, isNorth: false },
    { label: 'W', deg: 270, isNorth: false },
  ];
  const labelRadius = innerR + 7.4;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const c of cardinals) {
    const screenAngle = -Math.PI * 0.5 + (c.deg * Math.PI) / 180 + ringRotationRad;
    const lx = cx + Math.cos(screenAngle) * labelRadius;
    const ly = cy + Math.sin(screenAngle) * labelRadius;

    if (c.isNorth) {
      ctx.fillStyle = fineTicks ? '#d94d3f' : '#e8ece9';
      ctx.beginPath();
      ctx.arc(lx, ly, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = fineTicks ? '#fff8f5' : '#0e100f';
    } else {
      ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#cfd5d1';
    }
    ctx.fillText(c.label, lx, ly + 0.4);
  }

  ctx.fillStyle = '#f2f4f2';
  ctx.beginPath();
  ctx.moveTo(cx, cy - innerR + 5.5);
  ctx.lineTo(cx - 3.2, cy - innerR + 0.5);
  ctx.lineTo(cx + 3.2, cy - innerR + 0.5);
  ctx.closePath();
  ctx.fill();
}

export function drawSilvaBezelAndNeedle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  dialR: number,
  bezelBearingDeg: number,
  needleScreenAngleRad: number,
  translucent = false
): void {
  const bezelRad = (-bezelBearingDeg * Math.PI) / 180;
  const northNeedleAngle = -Math.PI * 0.5 + needleScreenAngleRad;
  let alignDiff = ((northNeedleAngle - (-Math.PI * 0.5 + bezelRad) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  const aligned = Math.abs(alignDiff) < (3.5 * Math.PI) / 180;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(bezelRad);

  ctx.strokeStyle = translucent ? 'rgba(228, 102, 86, 0.45)' : 'rgba(218, 96, 80, 0.28)';
  ctx.lineWidth = 0.85;
  for (let i = -2; i <= 2; i++) {
    if (i === 0) continue;
    const mx = i * (dialR * 0.28);
    const halfSpan = Math.sqrt(Math.max(0, dialR * dialR * 0.78 - mx * mx));
    ctx.beginPath();
    ctx.moveTo(mx, -halfSpan);
    ctx.lineTo(mx, halfSpan);
    ctx.stroke();
  }

  ctx.strokeStyle = aligned ? '#ff725e' : 'rgba(226, 98, 82, 0.84)';
  ctx.lineWidth = aligned ? 2.1 : 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -dialR * 0.88);
  ctx.lineTo(6.4, -dialR * 0.36);
  ctx.lineTo(3.2, -dialR * 0.36);
  ctx.moveTo(0, -dialR * 0.88);
  ctx.lineTo(-6.4, -dialR * 0.36);
  ctx.lineTo(-3.2, -dialR * 0.36);
  ctx.stroke();
  ctx.restore();

  const needleLen = dialR * 0.74;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(northNeedleAngle + Math.PI * 0.5);

  ctx.strokeStyle = 'rgba(10, 14, 12, 0.72)';
  ctx.lineWidth = 1;

  ctx.fillStyle = '#d94d3f';
  ctx.beginPath();
  ctx.moveTo(0, -needleLen);
  ctx.lineTo(4.4, 0);
  ctx.lineTo(-4.4, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e8eeea';
  ctx.beginPath();
  ctx.moveTo(0, needleLen * 0.82);
  ctx.lineTo(3.8, 0);
  ctx.lineTo(-3.8, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#1b201d';
  ctx.strokeStyle = '#e5ebe7';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(0, 0, 3.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = translucent ? 'rgba(224, 234, 226, 0.52)' : 'rgba(216, 222, 218, 0.36)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, dialR, 0, Math.PI * 2);
  ctx.stroke();

  drawCompassRing(ctx, cx, cy, dialR, bezelRad, true);
}
