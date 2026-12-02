import { createSeededRandom as seededRand } from '../seededRandom';

export function paintMossCarpet(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  imgForestFloor: CanvasImageSource,
  imgMeadowGrass: CanvasImageSource
): void {
  const rand = seededRand(347);
  ctx.drawImage(imgForestFloor, 0, 0, w, h);
  ctx.globalAlpha = 0.42;
  ctx.drawImage(imgMeadowGrass, 0, 0, w, h);
  ctx.globalAlpha = 1.0;

  ctx.fillStyle = 'rgba(66, 98, 32, 0.58)';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 240; i++) {
    const cx = rand() * w;
    const cy = rand() * h;
    const rad = 14 + rand() * 34;
    const isSunlit = rand() > 0.42;
    const colInner = isSunlit
      ? rand() > 0.5
        ? 'rgba(128,162,56,0.42)'
        : 'rgba(98,136,42,0.44)'
      : 'rgba(38,64,22,0.48)';
    for (const ox of [-w, 0, w]) {
      for (const oy of [-h, 0, h]) {
        if (cx + ox < -rad || cx + ox > w + rad || cy + oy < -rad || cy + oy > h + rad) continue;
        const g = ctx.createRadialGradient(cx + ox, cy + oy, 1, cx + ox, cy + oy, rad);
        g.addColorStop(0, colInner);
        g.addColorStop(1, 'rgba(58,86,28,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.lineCap = 'round';
  for (let i = 0; i < 1650; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const arms = 3 + Math.floor(rand() * 3);
    const baseA = rand() * Math.PI * 2;
    const len = 4 + rand() * 7.5;
    const bright = rand();
    ctx.strokeStyle =
      bright > 0.68
        ? 'rgba(164,194,74,0.62)'
        : bright > 0.3
          ? 'rgba(108,144,44,0.58)'
          : 'rgba(42,70,22,0.62)';
    ctx.lineWidth = 1.3 + rand() * 1.1;
    for (let a = 0; a < arms; a++) {
      const ang = baseA + (a / arms) * Math.PI * 2 + (rand() - 0.5) * 0.45;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
  }

  for (let i = 0; i < 110; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const a = rand() * Math.PI * 2;
    const l = 6 + rand() * 10;
    ctx.strokeStyle = rand() > 0.25 ? 'rgba(98,66,34,0.44)' : 'rgba(186,196,158,0.46)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
}