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
    const thickness = 1 + rng() * 3.5;
    const lightDelta = (rng() - 0.52) * 14;
    const satDelta = (rng() - 0.5) * 8;
    const alpha = 0.14 + rng() * 0.24;

    dCtx.strokeStyle = `hsla(${baseHue + (rng() - 0.5) * 4}, ${Math.min(
      85,
      Math.max(15, baseSat + satDelta)
    )}%, ${Math.min(88, Math.max(12, baseLight + lightDelta))}%, ${alpha})`;
    dCtx.lineWidth = thickness;

    const bumpShade = Math.round(118 + lightDelta * 1.4);
    bCtx.strokeStyle = `rgba(${bumpShade}, ${bumpShade}, ${bumpShade}, ${alpha * 0.9})`;
    bCtx.lineWidth = thickness;

    const roughShade = Math.round(145 - lightDelta * 1.1);
    rCtx.strokeStyle = `rgba(${roughShade}, ${roughShade}, ${roughShade}, ${alpha * 0.85})`;
    rCtx.lineWidth = thickness;

    const waveAmp = 2 + rng() * 8;
    const waveFreq = 0.008 + rng() * 0.015;
    const phase = rng() * Math.PI * 2;

    const tracePath = (ctx: CanvasRenderingContext2D) => {
      ctx.beginPath();
      for (let x = 0; x <= width; x += 16) {
        const y = yBase + Math.sin(x * waveFreq + phase) * waveAmp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    tracePath(dCtx);
    tracePath(bCtx);
    tracePath(rCtx);
  }

  // Fine wood pores
  for (let i = 0; i < 420; i++) {
    const x = rng() * width;
    const y = rng() * height;
    const len = 8 + rng() * 28;
    const shade = rng() > 0.5 ? 'rgba(65, 38, 16, 0.11)' : 'rgba(255, 232, 198, 0.09)';
    dCtx.fillStyle = shade;
    dCtx.fillRect(x, y, len, 1.1);

    bCtx.fillStyle = 'rgba(95, 95, 95, 0.16)';
    bCtx.fillRect(x, y, len, 1);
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

  const normalCanvas = buildNormalMapFromHeightCanvas(bumpCanvas, 2.8);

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
