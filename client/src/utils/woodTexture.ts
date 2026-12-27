import * as THREE from 'three';

export interface WoodMaterialMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

const blockMapsCache = new Map<number, WoodMaterialMaps>();
let tableMapsCache: WoodMaterialMaps | null = null;
let radialAlphaMapCache: THREE.CanvasTexture | null = null;
let organicSplatAlphaCache: THREE.CanvasTexture | null = null;
let hologramGridAlphaCache: THREE.CanvasTexture | null = null;
let flameAlphaCache: THREE.CanvasTexture | null = null;
let smokeCloudTexCache: { map: THREE.CanvasTexture; alphaMap: THREE.CanvasTexture } | null = null;
let iceMapsCache: WoodMaterialMaps | null = null;
let leadMapsCache: WoodMaterialMaps | null = null;
let tungstenMapsCache: WoodMaterialMaps | null = null;
let charredMapsCache: WoodMaterialMaps | null = null;
let bouncyMapsCache: WoodMaterialMaps | null = null;

/** Computes a genuine tangent-space Sobel normal map from a grayscale heightfield canvas. */
function buildNormalMapFromHeightCanvas(
  heightCanvas: HTMLCanvasElement,
  strength = 2.6
): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return srcData[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

/** Soft feathered radial alpha map for organic mat edges, glossy decals & volumetric fades. */
export function getSoftRadialAlphaMap(): THREE.CanvasTexture {
  if (radialAlphaMapCache) return radialAlphaMapCache;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.05,
    size * 0.5,
    size * 0.5,
    size * 0.5
  );
  grad.addColorStop(0.0, 'rgb(255, 255, 255)');
  grad.addColorStop(0.74, 'rgb(255, 255, 255)');
  grad.addColorStop(0.92, 'rgb(140, 140, 140)');
  grad.addColorStop(1.0, 'rgb(0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  radialAlphaMapCache = tex;
  return tex;
}

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function generateWoodMaps(
  seed: number,
  baseHue: number,
  baseSat: number,
  baseLight: number,
  grainDensity: number,
  repeatX: number,
  repeatY: number
): WoodMaterialMaps {
  const width = 512;
  const height = 512;
  const rng = createSeededRng(seed);

  const diffuseCanvas = document.createElement('canvas');
  diffuseCanvas.width = width;
  diffuseCanvas.height = height;
  const dCtx = diffuseCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d')!;

  dCtx.fillStyle = `hsl(${baseHue}, ${baseSat}%, ${baseLight}%)`;
  dCtx.fillRect(0, 0, width, height);

  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(0, 0, width, height);

  rCtx.fillStyle = 'rgb(155, 155, 155)';
  rCtx.fillRect(0, 0, width, height);

  // Subtle growth-ring bands along the length of the plank
  for (let i = 0; i < grainDensity; i++) {
    const yBase = rng() * height;
    const thickness = 1 + rng() * 3.8;
    const lightDelta = (rng() - 0.52) * 18;
    const satDelta = (rng() - 0.5) * 10;
    const alpha = 0.16 + rng() * 0.28;

    dCtx.strokeStyle = `hsla(${baseHue + (rng() - 0.5) * 4.5}, ${Math.min(
      88,
      Math.max(15, baseSat + satDelta)
    )}%, ${Math.min(88, Math.max(12, baseLight + lightDelta))}%, ${alpha})`;
    dCtx.lineWidth = thickness;

    const bumpShade = Math.round(122 + lightDelta * 2.1);
    bCtx.strokeStyle = `rgba(${bumpShade}, ${bumpShade}, ${bumpShade}, ${Math.min(1, alpha * 1.15)})`;
    bCtx.lineWidth = thickness;

    const roughShade = Math.round(150 - lightDelta * 1.6);
    rCtx.strokeStyle = `rgba(${roughShade}, ${roughShade}, ${roughShade}, ${alpha * 0.95})`;
    rCtx.lineWidth = thickness;

    const waveAmp = 2 + rng() * 9.5;
    const waveFreq = 0.007 + rng() * 0.016;
    const phase = rng() * Math.PI * 2;

    const tracePath = (ctx: CanvasRenderingContext2D) => {
      ctx.beginPath();
      for (let x = 0; x <= width; x += 14) {
        const y =
          yBase +
          Math.sin(x * waveFreq + phase) * waveAmp +
          Math.sin(x * waveFreq * 2.3 + phase * 1.7) * (waveAmp * 0.28);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    tracePath(dCtx);
    tracePath(bCtx);
    tracePath(rCtx);
  }

  // Natural wood knots with concentric grain rings (gives rich PBR + normal map depth)
  const knotCount = 1 + Math.floor(rng() * 2);
  for (let k = 0; k < knotCount; k++) {
    const kx = 70 + rng() * (width - 140);
    const ky = 60 + rng() * (height - 120);
    const krx = 16 + rng() * 22;
    const kry = 6 + rng() * 9;
    for (let ring = 4; ring >= 1; ring--) {
      const f = ring / 4;
      dCtx.save();
      dCtx.translate(kx, ky);
      dCtx.scale(1, kry / krx);
      dCtx.beginPath();
      dCtx.arc(0, 0, krx * f, 0, Math.PI * 2);
      dCtx.fillStyle = `hsla(${baseHue - 6}, ${Math.min(80, baseSat + 6)}%, ${Math.max(
        14,
        baseLight - 18 * (1.2 - f)
      )}%, 0.28)`;
      dCtx.fill();
      dCtx.restore();

      bCtx.save();
      bCtx.translate(kx, ky);
      bCtx.scale(1, kry / krx);
      bCtx.beginPath();
      bCtx.arc(0, 0, krx * f, 0, Math.PI * 2);
      bCtx.strokeStyle = `rgba(${Math.round(92 + f * 48)}, ${Math.round(92 + f * 48)}, ${Math.round(
        92 + f * 48
      )}, 0.45)`;
      bCtx.lineWidth = 2.2;
      bCtx.stroke();
      bCtx.restore();
    }
  }

  // Fine wood pores & medullary ray flecks
  for (let i = 0; i < 620; i++) {
    const x = rng() * width;
    const y = rng() * height;
    const len = 8 + rng() * 34;
    const isDarkPore = rng() > 0.42;
    dCtx.fillStyle = isDarkPore ? 'rgba(58, 32, 12, 0.14)' : 'rgba(255, 236, 206, 0.11)';
    dCtx.fillRect(x, y, len, isDarkPore ? 1.25 : 1.0);

    bCtx.fillStyle = isDarkPore ? 'rgba(72, 72, 72, 0.24)' : 'rgba(176, 176, 176, 0.16)';
    bCtx.fillRect(x, y, len, 1.2);

    rCtx.fillStyle = isDarkPore ? 'rgba(215, 215, 215, 0.22)' : 'rgba(110, 110, 110, 0.16)';
    rCtx.fillRect(x, y, len, 1.2);
  }

  const configureTexture = (
    canvas: HTMLCanvasElement,
    isColor: boolean
  ): THREE.CanvasTexture => {
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.anisotropy = 8;
    if (isColor) {
      texture.colorSpace = THREE.SRGBColorSpace;
    }
    texture.needsUpdate = true;
    return texture;
  };

  const normalCanvas = buildNormalMapFromHeightCanvas(bumpCanvas, 3.8);

  return {
    map: configureTexture(diffuseCanvas, true),
    bumpMap: configureTexture(bumpCanvas, false),
    normalMap: configureTexture(normalCanvas, false),
    roughnessMap: configureTexture(roughCanvas, false),
  };
}

export function getBlockWoodMaps(variantIndex: number): WoodMaterialMaps {
  const safeVariant = ((variantIndex % 6) + 6) % 6;
  const cached = blockMapsCache.get(safeVariant);
  if (cached) return cached;

  const palette = [
    { hue: 33, sat: 54, light: 69 },
    { hue: 30, sat: 50, light: 64 },
    { hue: 35, sat: 58, light: 72 },
    { hue: 28, sat: 46, light: 61 },
    { hue: 34, sat: 52, light: 67 },
    { hue: 31, sat: 55, light: 66 },
  ][safeVariant];

  const maps = generateWoodMaps(
    1337 + safeVariant * 97,
    palette.hue,
    palette.sat,
    palette.light,
    115,
    1,
    1
  );
  blockMapsCache.set(safeVariant, maps);
  return maps;
}

export function getTableWoodMaps(): WoodMaterialMaps {
  if (tableMapsCache) return tableMapsCache;
  tableMapsCache = generateWoodMaps(9001, 24, 42, 26, 150, 2, 2);
  return tableMapsCache;
}

export function getBlockTintColor(blockId: number): string {
  const rng = createSeededRng(4200 + blockId * 31);
  const hue = (33 + (rng() - 0.5) * 6) / 360;
  const sat = (18 + rng() * 12) / 100;
  const light = (92 + (rng() - 0.5) * 10) / 100;
  return `#${new THREE.Color().setHSL(hue, sat, light).getHexString()}`;
}

function finalizePbrMaps(
  diffuseCanvas: HTMLCanvasElement,
  heightCanvas: HTMLCanvasElement,
  roughCanvas: HTMLCanvasElement,
  normalStrength: number,
  repeatX = 1,
  repeatY = 1
): WoodMaterialMaps {
  const prep = (c: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 8;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };
  const normalCanvas = buildNormalMapFromHeightCanvas(heightCanvas, normalStrength);
  return {
    map: prep(diffuseCanvas, true),
    bumpMap: prep(heightCanvas, false),
    normalMap: prep(normalCanvas, false),
    roughnessMap: prep(roughCanvas, false),
  };
}

/** Crystalline fractured Ice PBR + Normal + Roughness maps for Ice Block ability. */
export function getIceBlockMaps(): WoodMaterialMaps {
  if (iceMapsCache) return iceMapsCache;
  const size = 512;
  const rng = createSeededRng(7701);

  const dC = document.createElement('canvas');
  const hC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  dC.width = hC.width = rC.width = size;
  dC.height = hC.height = rC.height = size;
  const dCtx = dC.getContext('2d')!;
  const hCtx = hC.getContext('2d')!;
  const rCtx = rC.getContext('2d')!;

  const grad = dCtx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#c8f5ff');
  grad.addColorStop(0.5, '#7dd3fc');
  grad.addColorStop(1, '#bae6fd');
  dCtx.fillStyle = grad;
  dCtx.fillRect(0, 0, size, size);

  hCtx.fillStyle = 'rgb(132,132,132)';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(36,36,36)';
  rCtx.fillRect(0, 0, size, size);

  // Crystalline frost facets
  for (let i = 0; i < 65; i++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const r = 18 + rng() * 58;
    const sides = 5 + Math.floor(rng() * 3);
    const rot = rng() * Math.PI * 2;
    const drawPoly = (ctx: CanvasRenderingContext2D) => {
      ctx.beginPath();
      for (let s = 0; s < sides; s++) {
        const a = rot + (s / sides) * Math.PI * 2;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    };
    drawPoly(dCtx);
    dCtx.fillStyle = rng() > 0.5 ? 'rgba(240, 253, 255, 0.22)' : 'rgba(14, 165, 233, 0.16)';
    dCtx.fill();

    drawPoly(hCtx);
    const hs = Math.round(100 + rng() * 68);
    hCtx.fillStyle = `rgba(${hs},${hs},${hs},0.35)`;
    hCtx.fill();

    drawPoly(rCtx);
    const rs = Math.round(18 + rng() * 55);
    rCtx.fillStyle = `rgba(${rs},${rs},${rs},0.45)`;
    rCtx.fill();
  }

  // Sharp internal glacier fracture lines
  for (let i = 0; i < 42; i++) {
    let x = rng() * size;
    let y = rng() * size;
    const segs = 3 + Math.floor(rng() * 4);
    const trace = (ctx: CanvasRenderingContext2D) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      let cx = x;
      let cy = y;
      for (let s = 0; s < segs; s++) {
        cx += (rng() - 0.5) * 95;
        cy += (rng() - 0.5) * 95;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    };
    dCtx.strokeStyle = 'rgba(255,255,255,0.52)';
    dCtx.lineWidth = 1.4;
    trace(dCtx);

    hCtx.strokeStyle = 'rgba(40,40,40,0.75)';
    hCtx.lineWidth = 2.0;
    trace(hCtx);

    rCtx.strokeStyle = 'rgba(145,145,145,0.6)';
    rCtx.lineWidth = 2.0;
    trace(rCtx);
  }

  iceMapsCache = finalizePbrMaps(dC, hC, rC, 4.4);
  return iceMapsCache;
}

/** Machined brushed-metal PBR + Normal + Roughness maps for Lead (3x) and Tungsten (10x) blocks. */
export function getMetalBlockMaps(variant: 'LEAD' | 'TUNGSTEN'): WoodMaterialMaps {
  if (variant === 'LEAD' && leadMapsCache) return leadMapsCache;
  if (variant === 'TUNGSTEN' && tungstenMapsCache) return tungstenMapsCache;

  const size = 512;
  const rng = createSeededRng(variant === 'TUNGSTEN' ? 8809 : 8801);
  const dC = document.createElement('canvas');
  const hC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  dC.width = hC.width = rC.width = size;
  dC.height = hC.height = rC.height = size;
  const dCtx = dC.getContext('2d')!;
  const hCtx = hC.getContext('2d')!;
  const rCtx = rC.getContext('2d')!;

  dCtx.fillStyle = variant === 'TUNGSTEN' ? '#2c1f4a' : '#64748b';
  dCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = 'rgb(128,128,128)';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = variant === 'TUNGSTEN' ? 'rgb(52,52,52)' : 'rgb(88,88,88)';
  rCtx.fillRect(0, 0, size, size);

  // Fine anisotropic brushed metal streaks
  for (let i = 0; i < 420; i++) {
    const y = rng() * size;
    const h = 1 + rng() * 2.2;
    const bright = rng() > 0.5;
    dCtx.fillStyle =
      variant === 'TUNGSTEN'
        ? bright
          ? 'rgba(192, 132, 252, 0.14)'
          : 'rgba(15, 10, 32, 0.24)'
        : bright
          ? 'rgba(226, 232, 240, 0.16)'
          : 'rgba(30, 41, 59, 0.22)';
    dCtx.fillRect(0, y, size, h);

    hCtx.fillStyle = bright ? 'rgba(165,165,165,0.22)' : 'rgba(90,90,90,0.22)';
    hCtx.fillRect(0, y, size, h);

    rCtx.fillStyle = bright ? 'rgba(35,35,35,0.25)' : 'rgba(120,120,120,0.22)';
    rCtx.fillRect(0, y, size, h);
  }

  // Forged chamfer panel grooves & rivets
  hCtx.strokeStyle = 'rgba(42,42,42,0.75)';
  hCtx.lineWidth = 5;
  hCtx.strokeRect(18, 18, size - 36, size - 36);
  dCtx.strokeStyle =
    variant === 'TUNGSTEN' ? 'rgba(217, 70, 239, 0.35)' : 'rgba(15, 23, 42, 0.38)';
  dCtx.lineWidth = 4;
  dCtx.strokeRect(18, 18, size - 36, size - 36);

  const maps = finalizePbrMaps(dC, hC, rC, 3.6);
  if (variant === 'TUNGSTEN') tungstenMapsCache = maps;
  else leadMapsCache = maps;
  return maps;
}

/** Cracked alligator-charred wood with glowing magma fissures for Burning Hand & Inferno. */
export function getCharredWoodMaps(): WoodMaterialMaps {
  if (charredMapsCache) return charredMapsCache;
  const size = 512;
  const rng = createSeededRng(6661);
  const dC = document.createElement('canvas');
  const hC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  dC.width = hC.width = rC.width = size;
  dC.height = hC.height = rC.height = size;
  const dCtx = dC.getContext('2d')!;
  const hCtx = hC.getContext('2d')!;
  const rCtx = rC.getContext('2d')!;

  dCtx.fillStyle = '#29150e';
  dCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = 'rgb(165,165,165)';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(215,215,215)';
  rCtx.fillRect(0, 0, size, size);

  // Alligator char plates & ember cracks
  for (let i = 0; i < 85; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 22 + rng() * 54;
    const h = 14 + rng() * 34;
    dCtx.fillStyle = rng() > 0.3 ? 'rgba(28, 16, 12, 0.65)' : 'rgba(85, 32, 16, 0.45)';
    dCtx.fillRect(x, y, w, h);
    dCtx.strokeStyle = rng() > 0.45 ? 'rgba(251, 146, 60, 0.72)' : 'rgba(239, 68, 68, 0.58)';
    dCtx.lineWidth = 1.8;
    dCtx.strokeRect(x, y, w, h);

    hCtx.fillStyle = 'rgba(185,185,185,0.5)';
    hCtx.fillRect(x + 2, y + 2, w - 4, h - 4);
    hCtx.strokeStyle = 'rgba(25,25,25,0.9)';
    hCtx.lineWidth = 3.2;
    hCtx.strokeRect(x, y, w, h);

    rCtx.strokeStyle = 'rgba(70,70,70,0.75)';
    rCtx.lineWidth = 2.5;
    rCtx.strokeRect(x, y, w, h);
  }

  charredMapsCache = finalizePbrMaps(dC, hC, rC, 4.8);
  return charredMapsCache;
}

/** Quilted high-gloss inflatable vinyl PBR + Normal + Roughness maps for Bouncy Castle. */
export function getBouncyRubberMaps(): WoodMaterialMaps {
  if (bouncyMapsCache) return bouncyMapsCache;
  const size = 512;
  const dC = document.createElement('canvas');
  const hC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  dC.width = hC.width = rC.width = size;
  dC.height = hC.height = rC.height = size;
  const dCtx = dC.getContext('2d')!;
  const hCtx = hC.getContext('2d')!;
  const rCtx = rC.getContext('2d')!;

  dCtx.fillStyle = '#f472b6';
  dCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = 'rgb(145,145,145)';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(45,45,45)';
  rCtx.fillRect(0, 0, size, size);

  const step = 64;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const cx = x + step / 2;
      const cy = y + step / 2;
      const dGrad = dCtx.createRadialGradient(cx, cy, 4, cx, cy, step * 0.52);
      dGrad.addColorStop(0, '#fbcfe8');
      dGrad.addColorStop(0.75, '#ec4899');
      dGrad.addColorStop(1, '#be185d');
      dCtx.fillStyle = dGrad;
      dCtx.fillRect(x, y, step, step);

      const hGrad = hCtx.createRadialGradient(cx, cy, 2, cx, cy, step * 0.55);
      hGrad.addColorStop(0, 'rgb(235,235,235)');
      hGrad.addColorStop(0.78, 'rgb(155,155,155)');
      hGrad.addColorStop(1, 'rgb(52,52,52)');
      hCtx.fillStyle = hGrad;
      hCtx.fillRect(x, y, step, step);
    }
  }

  bouncyMapsCache = finalizePbrMaps(dC, hC, rC, 4.2, 2, 1);
  return bouncyMapsCache;
}

/** Organic splattered & feathered alpha map for liquid puddles, Baby Oil sheen, and bird splats. */
export function getOrganicSplatAlphaMap(): THREE.CanvasTexture {
  if (organicSplatAlphaCache) return organicSplatAlphaCache;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = createSeededRng(31415);

  ctx.fillStyle = 'rgb(0,0,0)';
  ctx.fillRect(0, 0, size, size);

  // Soft central organic body
  const baseGrad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.46);
  baseGrad.addColorStop(0, 'rgb(255,255,255)');
  baseGrad.addColorStop(0.68, 'rgb(245,245,245)');
  baseGrad.addColorStop(0.88, 'rgb(120,120,120)');
  baseGrad.addColorStop(1, 'rgb(0,0,0)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Irregular organic lobes around the perimeter
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rng() * 0.25;
    const dist = size * (0.24 + rng() * 0.15);
    const lx = size / 2 + Math.cos(a) * dist;
    const ly = size / 2 + Math.sin(a) * dist;
    const lr = size * (0.06 + rng() * 0.09);
    const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, lr);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.65, 'rgba(220,220,220,0.65)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  organicSplatAlphaCache = tex;
  return tex;
}

/** Precision holographic blueprint grid + scanline alpha map for Law & Order, Row Call & shields. */
export function getHologramGridAlphaMap(): THREE.CanvasTexture {
  if (hologramGridAlphaCache) return hologramGridAlphaCache;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgb(42,42,42)';
  ctx.fillRect(0, 0, size, size);

  // Fine horizontal scanlines
  ctx.fillStyle = 'rgb(84,84,84)';
  for (let y = 0; y < size; y += 8) {
    ctx.fillRect(0, y, size, 2);
  }

  // Crisp blueprint grid lines
  ctx.strokeStyle = 'rgb(245,245,245)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= size; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  hologramGridAlphaCache = tex;
  return tex;
}

/** Vertical wispy multi-tongue flame alpha map for Inferno & Burning Hand fire plumes. */
export function getFlameAlphaMap(): THREE.CanvasTexture {
  if (flameAlphaCache) return flameAlphaCache;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgb(0,0,0)';
  ctx.fillRect(0, 0, size, size);

  // Sculpted teardrop flame core + 3 wispy rising tongues
  const tongues = [
    { cx: 0.5, cy: 0.68, rx: 0.28, ry: 0.34, a: 1.0 },
    { cx: 0.5, cy: 0.44, rx: 0.18, ry: 0.36, a: 0.88 },
    { cx: 0.36, cy: 0.62, rx: 0.14, ry: 0.26, a: 0.72 },
    { cx: 0.64, cy: 0.60, rx: 0.14, ry: 0.28, a: 0.72 },
    { cx: 0.48, cy: 0.22, rx: 0.08, ry: 0.2, a: 0.6 },
  ];
  for (const t of tongues) {
    ctx.save();
    ctx.translate(t.cx * size, t.cy * size);
    ctx.scale(1, t.ry / t.rx);
    const g = ctx.createRadialGradient(0, 0, size * 0.01, 0, 0, t.rx * size);
    g.addColorStop(0, `rgba(255,255,255,${t.a})`);
    g.addColorStop(0.52, `rgba(210,210,210,${t.a * 0.75})`);
    g.addColorStop(0.85, `rgba(60,60,60,${t.a * 0.35})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, t.rx * size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  flameAlphaCache = tex;
  return tex;
}

/** Soft billowing volumetric smoke puff texture + feathered alpha map for Smoke Screen & Mirage Hell. */
export function getSmokeCloudMaps(): { map: THREE.CanvasTexture; alphaMap: THREE.CanvasTexture } {
  if (smokeCloudTexCache) return smokeCloudTexCache;
  const size = 256;
  const rng = createSeededRng(50509);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const alphaCanvas = document.createElement('canvas');
  alphaCanvas.width = size;
  alphaCanvas.height = size;
  const aCtx = alphaCanvas.getContext('2d')!;

  // Top-lit soft volume shading on the diffuse map
  const shadeGrad = cCtx.createLinearGradient(0, 0, 0, size);
  shadeGrad.addColorStop(0, '#e2e8f0');
  shadeGrad.addColorStop(0.48, '#94a3b8');
  shadeGrad.addColorStop(1, '#334155');
  cCtx.fillStyle = shadeGrad;
  cCtx.fillRect(0, 0, size, size);

  aCtx.fillStyle = 'rgb(0,0,0)';
  aCtx.fillRect(0, 0, size, size);

  // Dense opaque central cloud core so each smoke puff genuinely blocks vision (zero peek-through!)
  const coreGrad = aCtx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.04,
    size * 0.5,
    size * 0.5,
    size * 0.36
  );
  coreGrad.addColorStop(0, 'rgba(255,255,255,1)');
  coreGrad.addColorStop(0.65, 'rgba(255,255,255,0.96)');
  coreGrad.addColorStop(1, 'rgba(255,255,255,0)');
  aCtx.fillStyle = coreGrad;
  aCtx.fillRect(0, 0, size, size);

  // Layer 26 overlapping soft billowing cloud puffs for a thick fluffy cumulus silhouette
  for (let i = 0; i < 26; i++) {
    const angle = (i / 26) * Math.PI * 2 + rng() * 0.5;
    const dist = i < 6 ? rng() * size * 0.14 : size * (0.14 + rng() * 0.21);
    const cx = size * 0.5 + Math.cos(angle) * dist;
    const cy = size * 0.5 + Math.sin(angle) * dist;
    const r = size * (0.16 + rng() * 0.18);

    const aGrad = aCtx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    aGrad.addColorStop(0, 'rgba(255,255,255,0.96)');
    aGrad.addColorStop(0.55, 'rgba(240,240,240,0.72)');
    aGrad.addColorStop(0.84, 'rgba(110,110,110,0.22)');
    aGrad.addColorStop(1, 'rgba(0,0,0,0)');
    aCtx.fillStyle = aGrad;
    aCtx.beginPath();
    aCtx.arc(cx, cy, r, 0, Math.PI * 2);
    aCtx.fill();

    // Subtle internal highlight/shadow mottling on diffuse
    const lit = cy < size * 0.52;
    const cGrad = cCtx.createRadialGradient(cx, cy - r * 0.18, r * 0.05, cx, cy, r);
    cGrad.addColorStop(0, lit ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.22)');
    cGrad.addColorStop(1, 'rgba(128,128,128,0)');
    cCtx.fillStyle = cGrad;
    cCtx.beginPath();
    cCtx.arc(cx, cy, r, 0, Math.PI * 2);
    cCtx.fill();
  }

  // Ensure smooth circular outer boundary fade so quads NEVER show hard edges
  aCtx.globalCompositeOperation = 'destination-in';
  const maskGrad = aCtx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.18,
    size * 0.5,
    size * 0.5,
    size * 0.49
  );
  maskGrad.addColorStop(0, 'rgba(255,255,255,1)');
  maskGrad.addColorStop(0.72, 'rgba(255,255,255,0.92)');
  maskGrad.addColorStop(1, 'rgba(255,255,255,0)');
  aCtx.fillStyle = maskGrad;
  aCtx.fillRect(0, 0, size, size);
  aCtx.globalCompositeOperation = 'source-over';

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const alphaMap = new THREE.CanvasTexture(alphaCanvas);
  alphaMap.needsUpdate = true;

  smokeCloudTexCache = { map, alphaMap };
  return smokeCloudTexCache;
}
