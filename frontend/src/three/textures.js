import * as THREE from 'three';

/** Soft round sprite for spray mist particles. */
export function mistTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The service report sheet that flies out at the end of the story. */
export function reportTexture() {
  const W = 600;
  const H = 780;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');

  g.fillStyle = '#fbfcfb';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#0d1a14';
  g.fillRect(0, 0, W, 110);
  g.fillStyle = '#4cecaa';
  g.font = '700 34px "Space Grotesk", sans-serif';
  g.fillText('PestSentry', 40, 62);
  g.fillStyle = '#9fb3a9';
  g.font = '500 18px "JetBrains Mono", monospace';
  g.fillText('SERVICE REPORT  ·  PS-2026-000142', 40, 92);

  const rows = [
    ['Target pest', 'German cockroach'],
    ['Activity', 'Heavy → follow-up booked'],
    ['Product', 'Gel bait  ·  PCP no. recorded'],
    ['Placed at', 'Kitchen cabinets, hinges, under sink'],
    ['Technician', 'Licence no. recorded'],
    ['Customer', 'Signed on site'],
  ];
  let y = 160;
  for (const [k, val] of rows) {
    g.fillStyle = '#6b7a73';
    g.font = '500 16px "JetBrains Mono", monospace';
    g.fillText(k.toUpperCase(), 40, y);
    g.fillStyle = '#0d1a14';
    g.font = '600 24px Inter, sans-serif';
    g.fillText(val, 40, y + 32);
    g.fillStyle = '#e3e9e6';
    g.fillRect(40, y + 50, W - 80, 2);
    y += 86;
  }

  // stamp
  g.save();
  g.translate(W - 150, H - 120);
  g.rotate(-0.18);
  g.strokeStyle = '#12b073';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(0, 0, 78, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#12b073';
  g.font = '700 22px "Space Grotesk", sans-serif';
  g.textAlign = 'center';
  g.fillText('PROVINCE', 0, -14);
  g.fillText('CHECK ✓', 0, 16);
  g.font = '500 14px "JetBrains Mono", monospace';
  g.fillText('LOCKED', 0, 42);
  g.restore();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
