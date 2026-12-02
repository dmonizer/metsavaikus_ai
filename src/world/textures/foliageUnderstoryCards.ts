import { createSeededRandom as seededRand } from '../seededRandom';

export function paintFernFrondCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  grassPatternCanvas: CanvasImageSource
): void {
  const rand = seededRand(304);
  ctx.clearRect(0, 0, w, h);
  const gPat = ctx.createPattern(grassPatternCanvas, 'repeat')!;
  ctx.strokeStyle = '#476928';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128, h - 8);
  ctx.lineTo(128, 24);
  ctx.stroke();

  for (let y = h - 54; y >= 28; y -= 14) {
    const progress = (h - 54 - y) / (h - 82);
    const pinnaLen = Math.sin(progress * Math.PI) * 110 + 14;
    for (const side of [-1, 1]) {
      ctx.fillStyle = gPat;
      ctx.beginPath();
      ctx.moveTo(128, y);
      ctx.quadraticCurveTo(128 + side * pinnaLen * 0.58, y - 12, 128 + side * pinnaLen, y - 5);
      ctx.quadraticCurveTo(128 + side * pinnaLen * 0.52, y + 8, 128, y + 6);
      ctx.fill();
      ctx.fillStyle = rand() > 0.45 ? 'rgba(116,158,52,0.22)' : 'rgba(28,62,18,0.26)';
      ctx.fill();
    }
  }
}

export function paintTallUndergrowthCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  grassPatternCanvas: CanvasImageSource
): void {
  const rand = seededRand(419);
  ctx.clearRect(0, 0, w, h);
  const gPat = ctx.createPattern(grassPatternCanvas, 'repeat')!;

  for (let i = 0; i < 64; i++) {
    const bx = w * 0.1 + (i / 63) * (w * 0.8) + (rand() - 0.5) * 26;
    const by = h - 1;
    const bh = 140 + rand() * 210;
    const lean = (bx - w * 0.5) * 0.58 + (rand() - 0.5) * 140;
    const bw = 4.6 + rand() * 5.2;
    const cpx = bx + lean * 0.45;
    const cpy = by - bh * 0.55;
    const tx = Math.max(10, Math.min(w - 10, bx + lean));
    const ty = Math.max(20, by - bh);

    ctx.beginPath();
    ctx.moveTo(bx - bw * 0.5, by);
    ctx.quadraticCurveTo(cpx - bw * 0.24, cpy, tx, ty);
    ctx.quadraticCurveTo(cpx + bw * 0.24, cpy, bx + bw * 0.5, by);
    ctx.closePath();
    ctx.fillStyle = gPat;
    ctx.fill();

    const shade = ctx.createLinearGradient(bx, by, tx, ty);
    shade.addColorStop(0, 'rgba(22,38,14,0.58)');
    shade.addColorStop(0.55, 'rgba(66,104,34,0.25)');
    shade.addColorStop(1, rand() < 0.25 ? 'rgba(176,164,84,0.45)' : 'rgba(134,172,62,0.38)');
    ctx.fillStyle = shade;
    ctx.fill();
  }

  for (let i = 0; i < 16; i++) {
    const lx = w * 0.16 + rand() * (w * 0.68);
    const ly = h * 0.42 + rand() * (h * 0.44);
    const ang = (rand() - 0.5) * 1.4;
    const len = 34 + rand() * 32;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ang);
    for (let k = -2; k <= 2; k++) {
      ctx.fillStyle = rand() > 0.4 ? 'rgba(72,114,34,0.92)' : 'rgba(98,144,48,0.9)';
      ctx.beginPath();
      ctx.ellipse(k * 9, -Math.abs(k) * 4, len * 0.34, len * 0.18, k * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  for (let i = 0; i < 38; i++) {
    const bx = w * 0.18 + rand() * (w * 0.64);
    const by = h - 2;
    const bh = 280 + rand() * 210;
    const lean = (bx - w * 0.5) * 0.52 + (rand() - 0.5) * 155;
    const bw = 3.2 + rand() * 3.6;
    const cpx = bx + lean * 0.42;
    const cpy = by - bh * 0.58;
    const tx = Math.max(12, Math.min(w - 12, bx + lean));
    const ty = Math.max(12, by - bh);

    ctx.beginPath();
    ctx.moveTo(bx - bw * 0.45, by);
    ctx.quadraticCurveTo(cpx - bw * 0.2, cpy, tx, ty);
    ctx.quadraticCurveTo(cpx + bw * 0.2, cpy, bx + bw * 0.45, by);
    ctx.closePath();
    ctx.fillStyle = gPat;
    ctx.fill();

    const shade = ctx.createLinearGradient(bx, by, tx, ty);
    const straw = rand() < 0.28;
    shade.addColorStop(0, 'rgba(28,46,18,0.5)');
    shade.addColorStop(0.55, straw ? 'rgba(132,126,56,0.36)' : 'rgba(78,118,38,0.22)');
    shade.addColorStop(1, straw ? 'rgba(202,188,104,0.62)' : 'rgba(154,186,74,0.44)');
    ctx.fillStyle = shade;
    ctx.fill();
  }

  for (let i = 0; i < 15; i++) {
    const sx = w * 0.2 + rand() * (w * 0.6);
    const sy = 22 + rand() * 170;
    const lean = (sx - w * 0.5) * 0.48 + (rand() - 0.5) * 90;
    const tipX = Math.max(18, Math.min(w - 18, sx + lean));
    ctx.strokeStyle = rand() < 0.55 ? 'rgba(156,150,86,0.84)' : 'rgba(104,136,56,0.86)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(sx, h - 6);
    ctx.quadraticCurveTo(sx + lean * 0.4, (h + sy) * 0.5, tipX, sy);
    ctx.stroke();

    if (i % 7 === 0) {
      for (let f = 0; f < 7; f++) {
        ctx.fillStyle = rand() > 0.35 ? 'rgba(226,222,182,0.82)' : 'rgba(198,200,142,0.84)';
        ctx.beginPath();
        ctx.arc(
          tipX + (rand() - 0.5) * 22,
          sy + (rand() - 0.5) * 12,
          2.0 + rand() * 1.8,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    } else {
      for (let k = 0; k < 10; k++) {
        ctx.fillStyle = rand() > 0.35 ? 'rgba(194,180,104,0.88)' : 'rgba(146,162,76,0.86)';
        ctx.beginPath();
        ctx.ellipse(
          tipX + (rand() - 0.5) * 22,
          sy + k * 7.5,
          3.0,
          6.0,
          (rand() - 0.5) * 1.1,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }
  }
}