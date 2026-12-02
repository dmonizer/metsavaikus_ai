export function drawCompassRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  innerR: number,
  playerYaw: number
): void {
  const tickInner = innerR + 1.5;
  for (let deg = 0; deg < 360; deg += 15) {
    const screenAngle = -Math.PI * 0.5 + (deg * Math.PI) / 180 + playerYaw;
    const isCardinal = deg % 90 === 0;
    const isIntercardinal = deg % 45 === 0 && !isCardinal;
    const tickLen = isCardinal ? 0 : isIntercardinal ? 4.8 : 2.6;
    if (tickLen > 0) {
      const cosA = Math.cos(screenAngle);
      const sinA = Math.sin(screenAngle);
      ctx.strokeStyle = isIntercardinal
        ? 'rgba(222, 232, 210, 0.6)'
        : 'rgba(176, 194, 172, 0.34)';
      ctx.lineWidth = isIntercardinal ? 1.2 : 0.9;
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
    const screenAngle = -Math.PI * 0.5 + (c.deg * Math.PI) / 180 + playerYaw;
    const lx = cx + Math.cos(screenAngle) * labelRadius;
    const ly = cy + Math.sin(screenAngle) * labelRadius;

    if (c.isNorth) {
      ctx.fillStyle = '#c44937';
      ctx.beginPath();
      ctx.arc(lx, ly, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#fff5ee';
    } else {
      ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#d3e0cf';
    }
    ctx.fillText(c.label, lx, ly + 0.4);
  }

  ctx.fillStyle = '#f3d89b';
  ctx.beginPath();
  ctx.moveTo(cx, cy - innerR + 5.5);
  ctx.lineTo(cx - 3.2, cy - innerR + 0.5);
  ctx.lineTo(cx + 3.2, cy - innerR + 0.5);
  ctx.closePath();
  ctx.fill();
}
