import * as THREE from 'three';
import type { RaceoffBiome } from '../types';

export interface TrackSample {
  t: number; // [0..1)
  arcS: number; // meters from start line
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  yaw: number;
  pitch: number;
  bank: number;
  biome: RaceoffBiome;
}

export interface BiomeLandPatch {
  biome: RaceoffBiome;
  center: [number, number, number];
  radius: number;
  height: number;
  color: string;
}

export interface BiomeTreeProp {
  kind: 'FOREST' | 'TAIGA' | 'SAVANNAH' | 'PALM';
  position: [number, number, number];
  rotationY: number;
  scale: number;
  lean: number;
  tint: string;
}

export interface BiomeBuildingProp {
  position: [number, number, number];
  rotationY: number;
  width: number;
  depth: number;
  height: number;
  neonColor: string;
  signText: string;
  hasNeonSign: boolean;
}

export interface BiomeRockProp {
  position: [number, number, number];
  scale: [number, number, number];
  rotationY: number;
  color: string;
}

export interface JengaTrackBlockTransform {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  scale: [number, number, number];
  color: string;
  orderFrac: number; // 0..1 distance from start line for ripple morph animation
}

export interface CornerChevronProp {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  color: string;
}

export interface GeneratedRaceWorld {
  seed: number;
  roadWidth: number;
  totalLength: number;
  samples: TrackSample[];
  roadGeometry: THREE.BufferGeometry;
  roadBedGeometry: THREE.BufferGeometry;
  terrainGeometry: THREE.BufferGeometry;
  curbLeftGeometry: THREE.BufferGeometry;
  curbRightGeometry: THREE.BufferGeometry;
  /** Interlocking 3D Jenga blocks forming the actual driving road deck across the entire track. */
  jengaDeckBlocks: JengaTrackBlockTransform[];
  /** 2-tier stacked 3D Jenga blocks forming left & right track walls along the entire circuit. */
  jengaWallBlocks: JengaTrackBlockTransform[];
  /** Emissive HDR corner guide chevrons mounted along sharp turns. */
  cornerChevrons: CornerChevronProp[];
  biomePatches: BiomeLandPatch[];
  trees: BiomeTreeProp[];
  buildings: BiomeBuildingProp[];
  rocks: BiomeRockProp[];
  beachWaterCenter: [number, number, number];
  beachWaterRadius: number;
  cityPlazaCenter: [number, number, number];
  cityPlazaYaw: number;
  minimapPoints: Array<[number, number]>;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

function createSeededRng(seed: number): () => number {
  let s = (seed >>> 0) || 13371337;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates a deterministic, smooth, non-self-intersecting random race circuit
 * tuned to ~1,620 units (~44 seconds per lap at 37 u/s top speed) plus 5 distinct
 * randomized biome lands (Forest, Taiga, Savannah, City, Beach) & decorations!
 */
export function generateRaceWorld(seed: number): GeneratedRaceWorld {
  const rng = createSeededRng(seed);
  const roadWidth = 15.6;

  // Shuffle the 5 biomes randomly around the circuit each race
  const biomes: RaceoffBiome[] = ['FOREST', 'TAIGA', 'SAVANNAH', 'CITY', 'BEACH'];
  for (let i = biomes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [biomes[i], biomes[j]] = [biomes[j], biomes[i]];
  }

  // Build 16 smooth polar-Fourier control points with a clean flat Start/Finish straight at angle=0
  const controlCount = 16;
  const f1 = rng() * Math.PI * 2;
  const f2 = rng() * Math.PI * 2;
  const f3 = rng() * Math.PI * 2;
  const a1 = 44 + rng() * 34;
  const a2 = 28 + rng() * 26;
  const a3 = 14 + rng() * 16;
  const baseRadius = 215 + rng() * 26; // Circumference ~ 1,520–1,750 units -> ~42–46s per lap!

  const rawPts: THREE.Vector3[] = [];
  for (let i = 0; i < controlCount; i++) {
    const ang = (i / controlCount) * Math.PI * 2;
    let r =
      baseRadius +
      Math.sin(ang * 2 + f1) * a1 +
      Math.cos(ang * 3 + f2) * a2 +
      Math.sin(ang * 5 + f3) * a3;
    r = Math.max(118, Math.min(310, r));

    // Gentle rolling hills (flat around start/finish line near i=0, 1, 15)
    const distFromStart = Math.min(i, controlCount - i);
    const hillEnv = THREE.MathUtils.smoothstep(distFromStart, 1, 3.5);
    const y =
      Math.max(
        0,
        (Math.sin(ang * 2 + f2) * 7.5 + Math.cos(ang * 3 + f1) * 4.5 + 7.5) * hillEnv
      );

    rawPts.push(new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r));
  }

  // Translate so point 0 (Start/Finish) sits cleanly near world origin (0, 0, 0) facing +Z
  const p0 = rawPts[0].clone();
  for (const p of rawPts) {
    p.sub(p0);
  }

  const curve = new THREE.CatmullRomCurve3(rawPts, true, 'centripetal', 0.5);
  const totalLength = curve.getLength();

  const SAMPLE_COUNT = 360;
  const spacedPoints = curve.getSpacedPoints(SAMPLE_COUNT); // length SAMPLE_COUNT + 1 (last === first)
  const worldUp = new THREE.Vector3(0, 1, 0);

  const samples: TrackSample[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const prev = spacedPoints[(i - 1 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const curr = spacedPoints[i];
    const next = spacedPoints[(i + 1) % SAMPLE_COUNT];

    const tangent = next.clone().sub(prev).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, worldUp).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();

    // Subtle corner banking based on lateral curvature
    const tPrev = curr.clone().sub(prev).normalize();
    const tNext = next.clone().sub(curr).normalize();
    const crossY = tPrev.x * tNext.z - tPrev.z * tNext.x;
    const bank = THREE.MathUtils.clamp(crossY * 1.4, -0.14, 0.14);

    const yaw = Math.atan2(tangent.x, tangent.z);
    const pitch = Math.asin(THREE.MathUtils.clamp(tangent.y, -0.6, 0.6));
    const t = i / SAMPLE_COUNT;
    const biomeIdx = Math.min(4, Math.floor(t * 5));

    if (curr.x < minX) minX = curr.x;
    if (curr.x > maxX) maxX = curr.x;
    if (curr.z < minZ) minZ = curr.z;
    if (curr.z > maxZ) maxZ = curr.z;

    samples.push({
      t,
      arcS: t * totalLength,
      pos: curr.clone(),
      tangent,
      right,
      up,
      yaw,
      pitch,
      bank,
      biome: biomes[biomeIdx],
    });
  }

  // Build Road Ribbon & Red-White Side Curbs BufferGeometries
  const roadPositions: number[] = [];
  const roadNormals: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  const curbLPos: number[] = [];
  const curbLNorm: number[] = [];
  const curbLUv: number[] = [];
  const curbLIdx: number[] = [];

  const curbRPos: number[] = [];
  const curbRNorm: number[] = [];
  const curbRUv: number[] = [];
  const curbRIdx: number[] = [];

  // Solid embankment / bridge deck sides under elevated track sections
  const bedPos: number[] = [];
  const bedNorm: number[] = [];
  const bedUv: number[] = [];
  const bedIdx: number[] = [];

  const halfW = roadWidth * 0.5;
  const curbW = 1.55;
  const curbH = 0.44;

  for (let i = 0; i <= SAMPLE_COUNT; i++) {
    const s = samples[i % SAMPLE_COUNT];
    const vCoord = (i / SAMPLE_COUNT) * (totalLength / 14);

    // Apply banking roll to right/up vectors
    const cosB = Math.cos(s.bank);
    const sinB = Math.sin(s.bank);
    const bRight = s.right.clone().multiplyScalar(cosB).addScaledVector(s.up, sinB);
    const bUp = s.up.clone().multiplyScalar(cosB).addScaledVector(s.right, -sinB);

    const leftEdge = s.pos.clone().addScaledVector(bRight, -halfW);
    const rightEdge = s.pos.clone().addScaledVector(bRight, halfW);

    roadPositions.push(leftEdge.x, leftEdge.y + 0.22, leftEdge.z);
    roadPositions.push(rightEdge.x, rightEdge.y + 0.22, rightEdge.z);
    roadNormals.push(bUp.x, bUp.y, bUp.z, bUp.x, bUp.y, bUp.z);
    roadUvs.push(0, vCoord, 1, vCoord);

    // Left curb strip (slightly raised outer edge)
    const clIn = leftEdge.clone().addScaledVector(bUp, 0.24);
    const clOut = leftEdge.clone().addScaledVector(bRight, -curbW).addScaledVector(bUp, curbH);
    curbLPos.push(clOut.x, clOut.y, clOut.z, clIn.x, clIn.y, clIn.z);
    curbLNorm.push(bUp.x, bUp.y, bUp.z, bUp.x, bUp.y, bUp.z);
    curbLUv.push(0, vCoord * 2.2, 1, vCoord * 2.2);

    // Right curb strip
    const crIn = rightEdge.clone().addScaledVector(bUp, 0.24);
    const crOut = rightEdge.clone().addScaledVector(bRight, curbW).addScaledVector(bUp, curbH);
    curbRPos.push(crIn.x, crIn.y, crIn.z, crOut.x, crOut.y, crOut.z);
    curbRNorm.push(bUp.x, bUp.y, bUp.z, bUp.x, bUp.y, bUp.z);
    curbRUv.push(0, vCoord * 2.2, 1, vCoord * 2.2);

    // Embankment skirts dropping down to ground level (y = -0.8) on both sides
    const leftBot = leftEdge.clone().addScaledVector(bRight, -(curbW + 1.8));
    leftBot.y = -0.8;
    const rightBot = rightEdge.clone().addScaledVector(bRight, curbW + 1.8);
    rightBot.y = -0.8;
    const outLeftNorm = bRight.clone().multiplyScalar(-1);
    bedPos.push(
      clOut.x, clOut.y, clOut.z,
      leftBot.x, leftBot.y, leftBot.z,
      crOut.x, crOut.y, crOut.z,
      rightBot.x, rightBot.y, rightBot.z
    );
    bedNorm.push(
      outLeftNorm.x, 0.35, outLeftNorm.z,
      outLeftNorm.x, 0.35, outLeftNorm.z,
      bRight.x, 0.35, bRight.z,
      bRight.x, 0.35, bRight.z
    );
    bedUv.push(0, vCoord, 1, vCoord, 0, vCoord, 1, vCoord);

    if (i < SAMPLE_COUNT) {
      const base = i * 2;
      // Upward-facing (+Y) triangle winding!
      roadIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      curbLIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      curbRIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);

      const bBase = i * 4;
      // Left skirt & Right skirt quads
      bedIdx.push(bBase, bBase + 4, bBase + 1, bBase + 1, bBase + 4, bBase + 5);
      bedIdx.push(bBase + 2, bBase + 3, bBase + 6, bBase + 3, bBase + 7, bBase + 6);
    }
  }

  const makeGeo = (pos: number[], norm: number[], uv: number[], idx: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  };

  const roadGeometry = makeGeo(roadPositions, roadNormals, roadUvs, roadIndices);
  const roadBedGeometry = makeGeo(bedPos, bedNorm, bedUv, bedIdx);
  const curbLeftGeometry = makeGeo(curbLPos, curbLNorm, curbLUv, curbLIdx);
  const curbRightGeometry = makeGeo(curbRPos, curbRNorm, curbRUv, curbRIdx);

  // Build 3D Jenga Block Track Deck (4 interlocking planks across roadWidth) + 2-tier Jenga Track Walls!
  const jengaDeckBlocks: JengaTrackBlockTransform[] = [];
  const jengaWallBlocks: JengaTrackBlockTransform[] = [];
  const cornerChevrons: CornerChevronProp[] = [];

  const woodDeckShades = ['#e6c393', '#f0d6b0', '#d8ae78', '#cca06a', '#ebd0a4'];
  const woodWallShades = ['#d5a66e', '#c6935a', '#e0b782', '#be8a50'];
  const tmpMat = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpBasisX = new THREE.Vector3();
  const tmpBasisY = new THREE.Vector3();
  const tmpBasisZ = new THREE.Vector3();

  // Reorder deck blocks radiating outward from start line (0, 1, N-1, 2, N-2, ...)
  // so the saved Jenga tower blocks naturally populate the Start/Finish straight first!
  const stepOrder: number[] = [];
  stepOrder.push(0);
  for (let d = 1; d <= Math.floor(SAMPLE_COUNT / 2); d++) {
    stepOrder.push(d);
    const backIdx = SAMPLE_COUNT - d;
    if (backIdx !== d && backIdx < SAMPLE_COUNT) stepOrder.push(backIdx);
  }

  const segLen = totalLength / SAMPLE_COUNT;
  const lanes = 4;
  const plankW = (roadWidth - 0.36) / lanes; // ~3.81u wide interlocking Jenga planks
  const plankH = 0.44;
  const plankL = segLen * 1.03;

  for (let orderIdx = 0; orderIdx < stepOrder.length; orderIdx++) {
    const i = stepOrder[orderIdx];
    const s = samples[i];
    const cosB = Math.cos(s.bank);
    const sinB = Math.sin(s.bank);
    const bRight = s.right.clone().multiplyScalar(cosB).addScaledVector(s.up, sinB).normalize();
    const bUp = s.up.clone().multiplyScalar(cosB).addScaledVector(s.right, -sinB).normalize();
    const bFwd = s.tangent.clone().normalize();

    tmpBasisX.copy(bRight);
    tmpBasisY.copy(bUp);
    tmpBasisZ.copy(bFwd);
    tmpMat.makeBasis(tmpBasisX, tmpBasisY, tmpBasisZ);
    tmpQuat.setFromRotationMatrix(tmpMat);
    const qTuple: [number, number, number, number] = [tmpQuat.x, tmpQuat.y, tmpQuat.z, tmpQuat.w];
    const orderFrac = orderIdx / stepOrder.length;

    // 4 side-by-side wooden Jenga deck blocks across the road surface
    for (let lane = 0; lane < lanes; lane++) {
      const lat = -halfW + plankW * (lane + 0.5) + 0.18;
      // Subtle brick-bond longitudinal stagger on odd lanes so planks interlock visibly
      const stagger = lane % 2 === 1 ? segLen * 0.25 : 0;
      const p = s.pos
        .clone()
        .addScaledVector(bRight, lat)
        .addScaledVector(bFwd, stagger)
        .addScaledVector(bUp, 0.26);
      jengaDeckBlocks.push({
        position: [p.x, p.y, p.z],
        quaternion: qTuple,
        scale: [plankW - 0.1, plankH, plankL - 0.08],
        color: woodDeckShades[(i * 3 + lane * 2) % woodDeckShades.length],
        orderFrac,
      });
    }

    // Left & Right 2-tier stacked Jenga Track Walls lining the entire circuit!
    const isTightTurn = Math.abs(s.bank) > 0.042;
    for (const side of [-1, 1] as const) {
      const wallLat = side * (halfW + 0.92);
      for (let tier = 0; tier < 2; tier++) {
        const tierStagger = tier === 1 ? segLen * 0.5 : 0;
        const wp = s.pos
          .clone()
          .addScaledVector(bRight, wallLat)
          .addScaledVector(bFwd, tierStagger)
          .addScaledVector(bUp, 0.54 + tier * 0.86);
        const stripeColor =
          isTightTurn && tier === 1
            ? i % 2 === 0
              ? '#dc2626'
              : '#f8fafc'
            : woodWallShades[(i + tier * 2 + (side > 0 ? 1 : 0)) % woodWallShades.length];
        jengaWallBlocks.push({
          position: [wp.x, wp.y, wp.z],
          quaternion: qTuple,
          scale: [1.32, 0.82, plankL * 0.96],
          color: stripeColor,
          orderFrac,
        });
      }
    }

    // HDR Emissive Corner Chevron Guides on sharp outer turns (every 5th sample)
    if (isTightTurn && i % 5 === 0) {
      const outerSide = s.bank > 0 ? -1 : 1;
      const cp = s.pos
        .clone()
        .addScaledVector(bRight, outerSide * (halfW + 1.05))
        .addScaledVector(bUp, 2.55);
      cornerChevrons.push({
        position: [cp.x, cp.y, cp.z],
        quaternion: qTuple,
        color: s.biome === 'CITY' ? '#22d3ee' : '#fbbf24',
      });
    }
  }

  // Fast clearance check against the spline so decorations NEVER spawn on the track
  const isClearOfTrack = (x: number, z: number, clearance: number): boolean => {
    const cSq = clearance * clearance;
    for (let i = 0; i < SAMPLE_COUNT; i += 3) {
      const p = samples[i].pos;
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < cSq) return false;
    }
    return true;
  };

  const biomeRgb: Record<RaceoffBiome, THREE.Color> = {
    FOREST: new THREE.Color('#2e6334'),
    TAIGA: new THREE.Color('#b6ccdc'),
    SAVANNAH: new THREE.Color('#c79748'),
    CITY: new THREE.Color('#353e4c'),
    BEACH: new THREE.Color('#ebd094'),
  };

  const biomePatches: BiomeLandPatch[] = [];
  const trees: BiomeTreeProp[] = [];
  const buildings: BiomeBuildingProp[] = [];
  const rocks: BiomeRockProp[] = [];

  const neonColors = ['#f472b6', '#22d3ee', '#c084fc', '#fde047', '#34d399', '#fb7185'];
  const citySigns = ['TIMBER GP', 'NITRO', 'TURBO', 'DRIFT', 'RIFT', 'APEX'];

  // Pre-select Beach ocean cove & City neon plaza centers before building the heightfield so terrain carves smoothly around them!
  let beachWaterCenter: [number, number, number] = [0, -0.4, 0];
  const beachWaterRadius = 46;
  let cityPlazaCenter: [number, number, number] = [0, 0, 0];
  let cityPlazaYaw = 0;

  for (let bIdx = 0; bIdx < 5; bIdx++) {
    const biome = biomes[bIdx];
    const startI = Math.floor((bIdx / 5) * SAMPLE_COUNT);
    const endI = Math.floor(((bIdx + 1) / 5) * SAMPLE_COUNT);
    const midSample = samples[Math.floor((startI + endI) * 0.5) % SAMPLE_COUNT];

    if (biome === 'BEACH') {
      const tryOffsets = [66, -66, 84, -84];
      let chosenX = midSample.pos.x + midSample.right.x * 74;
      let chosenZ = midSample.pos.z + midSample.right.z * 74;
      for (const off of tryOffsets) {
        const tx = midSample.pos.x + midSample.right.x * off;
        const tz = midSample.pos.z + midSample.right.z * off;
        if (isClearOfTrack(tx, tz, halfW + 46)) {
          chosenX = tx;
          chosenZ = tz;
          break;
        }
      }
      beachWaterCenter = [chosenX, Math.max(-0.5, midSample.pos.y - 1.1), chosenZ];
    }
    if (biome === 'CITY') {
      const tryOffsets = [-44, 44, -58, 58];
      let chosenX = midSample.pos.x - midSample.right.x * 46;
      let chosenZ = midSample.pos.z - midSample.right.z * 46;
      for (const off of tryOffsets) {
        const tx = midSample.pos.x + midSample.right.x * off;
        const tz = midSample.pos.z + midSample.right.z * off;
        if (isClearOfTrack(tx, tz, halfW + 26)) {
          chosenX = tx;
          chosenZ = tz;
          break;
        }
      }
      cityPlazaCenter = [chosenX, midSample.pos.y - 0.25, chosenZ];
      cityPlazaYaw = midSample.yaw;
    }
  }

  // Dynamic continuous heightfield function: raises ground cleanly under every track hill & biome section so NOTHING floats!
  const sampleTerrainAt = (x: number, z: number): { y: number; biome: RaceoffBiome; distToTrack: number } => {
    let bestIdx = 0;
    let bestDSq = Infinity;
    for (let i = 0; i < SAMPLE_COUNT; i += 2) {
      const p = samples[i].pos;
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDSq) {
        bestDSq = dSq;
        bestIdx = i;
      }
    }
    const s = samples[bestIdx];
    const dist = Math.sqrt(bestDSq);
    // Hug right beneath the Jenga track deck along the entire circuit!
    const roadBaseY = s.pos.y - 0.35;

    // Gentle multi-octave scenic hills outside the track corridor
    const outerBlend = THREE.MathUtils.smoothstep(dist, halfW + 5.5, halfW + 48);
    const biomeAmp =
      s.biome === 'TAIGA'
        ? 1.65
        : s.biome === 'SAVANNAH'
          ? 1.15
          : s.biome === 'FOREST'
            ? 1.05
            : s.biome === 'CITY'
              ? 0.25
              : 0.45;
    const wave =
      (Math.sin(x * 0.021 + z * 0.014 + f1) * 3.4 +
        Math.cos(z * 0.026 - x * 0.013 + f2) * 2.6 +
        Math.sin((x + z) * 0.048 + f3) * 1.1) *
      biomeAmp;
    let y = roadBaseY + wave * outerBlend;

    // Carve natural sandy bay around Beach planar-reflective ocean
    const dWater = Math.hypot(x - beachWaterCenter[0], z - beachWaterCenter[2]);
    if (dWater < beachWaterRadius + 18) {
      const basinT = 1 - THREE.MathUtils.smoothstep(dWater, beachWaterRadius * 0.72, beachWaterRadius + 18);
      y = THREE.MathUtils.lerp(y, beachWaterCenter[1] - 1.35, basinT * (1 - (1 - outerBlend) * 0.9));
    }

    // Level smooth urban terrace beneath City planar-reflective neon plaza
    const dPlaza = Math.hypot(x - cityPlazaCenter[0], z - cityPlazaCenter[2]);
    if (dPlaza < 36) {
      const plazaT = 1 - THREE.MathUtils.smoothstep(dPlaza, 20, 36);
      y = THREE.MathUtils.lerp(y, cityPlazaCenter[1] - 0.16, plazaT * outerBlend);
    }

    return { y, biome: s.biome, distToTrack: dist };
  };

  // Generate Continuous Vertex-Colored Dynamic Terrain Heightfield Mesh (136x136 grid covering entire world!)
  const terrainPad = 155;
  const tMinX = minX - terrainPad;
  const tMaxX = maxX + terrainPad;
  const tMinZ = minZ - terrainPad;
  const tMaxZ = maxZ + terrainPad;
  const gridN = 136;
  const tVertCount = (gridN + 1) * (gridN + 1);
  const tPositions = new Float32Array(tVertCount * 3);
  const tColors = new Float32Array(tVertCount * 3);
  const tUvs = new Float32Array(tVertCount * 2);
  const tIndices: number[] = [];

  for (let gz = 0; gz <= gridN; gz++) {
    const vz = gz / gridN;
    const wz = THREE.MathUtils.lerp(tMinZ, tMaxZ, vz);
    for (let gx = 0; gx <= gridN; gx++) {
      const vx = gx / gridN;
      const wx = THREE.MathUtils.lerp(tMinX, tMaxX, vx);
      const sample = sampleTerrainAt(wx, wz);
      const vi = gz * (gridN + 1) + gx;
      tPositions[vi * 3] = wx;
      tPositions[vi * 3 + 1] = sample.y;
      tPositions[vi * 3 + 2] = wz;
      tUvs[vi * 2] = vx * 24;
      tUvs[vi * 2 + 1] = vz * 24;

      const baseCol = biomeRgb[sample.biome];
      // Subtle ambient elevation tint (richer dark valleys, sunlit hilltops)
      const shade = THREE.MathUtils.clamp(0.88 + sample.y * 0.015, 0.76, 1.14);
      tColors[vi * 3] = Math.min(1, baseCol.r * shade);
      tColors[vi * 3 + 1] = Math.min(1, baseCol.g * shade);
      tColors[vi * 3 + 2] = Math.min(1, baseCol.b * shade);
    }
  }

  for (let gz = 0; gz < gridN; gz++) {
    for (let gx = 0; gx < gridN; gx++) {
      const a = gz * (gridN + 1) + gx;
      const b = a + 1;
      const c = (gz + 1) * (gridN + 1) + gx;
      const d = c + 1;
      tIndices.push(a, c, b, b, c, d);
    }
  }

  const terrainGeometry = new THREE.BufferGeometry();
  terrainGeometry.setAttribute('position', new THREE.BufferAttribute(tPositions, 3));
  terrainGeometry.setAttribute('color', new THREE.BufferAttribute(tColors, 3));
  terrainGeometry.setAttribute('uv', new THREE.BufferAttribute(tUvs, 2));
  terrainGeometry.setIndex(tIndices);
  terrainGeometry.computeVertexNormals();
  terrainGeometry.computeBoundingSphere();

  // Populate 5 distinct biome decorations firmly rooted into the dynamic terrain heightfield!
  for (let bIdx = 0; bIdx < 5; bIdx++) {
    const biome = biomes[bIdx];
    const startI = Math.floor((bIdx / 5) * SAMPLE_COUNT);
    const endI = Math.floor(((bIdx + 1) / 5) * SAMPLE_COUNT);

    // Scatter biome-specific decorations along both sides of the sector (ZERO floating props!)
    const propSlots = biome === 'CITY' ? 30 : 48;
    for (let p = 0; p < propSlots; p++) {
      const sIdx =
        (startI + Math.floor(rng() * Math.max(1, endI - startI))) % SAMPLE_COUNT;
      const s = samples[sIdx];
      const side = rng() > 0.5 ? 1 : -1;
      const minOff = biome === 'CITY' ? 21.0 : 16.5;
      const offset = minOff + rng() * 58;
      const px = s.pos.x + s.right.x * side * offset + (rng() - 0.5) * 6;
      const pz = s.pos.z + s.right.z * side * offset + (rng() - 0.5) * 6;
      const clearance = biome === 'CITY' ? halfW + 11.5 : halfW + 5.8;
      if (!isClearOfTrack(px, pz, clearance)) continue;

      // Skip placing trees/buildings inside the Beach ocean water!
      if (Math.hypot(px - beachWaterCenter[0], pz - beachWaterCenter[2]) < beachWaterRadius + 3) {
        continue;
      }

      // Sample EXACT raised terrain height at (px, pz) & embed 0.38u into slope so NOTHING ever floats!
      const py = sampleTerrainAt(px, pz).y - 0.38;

      if (biome === 'CITY') {
        const w = 8 + rng() * 11;
        const d = 8 + rng() * 11;
        const h = 18 + rng() * 44;
        buildings.push({
          position: [px, py, pz],
          rotationY: s.yaw + (rng() > 0.5 ? 0 : Math.PI * 0.5),
          width: w,
          depth: d,
          height: h,
          neonColor: neonColors[Math.floor(rng() * neonColors.length)],
          signText: citySigns[Math.floor(rng() * citySigns.length)],
          hasNeonSign: rng() < 0.55,
        });
      } else {
        const treeKind: BiomeTreeProp['kind'] =
          biome === 'FOREST'
            ? 'FOREST'
            : biome === 'TAIGA'
              ? 'TAIGA'
              : biome === 'SAVANNAH'
                ? 'SAVANNAH'
                : 'PALM';
        const tint =
          treeKind === 'FOREST'
            ? rng() > 0.4
              ? '#2f7d3a'
              : '#4a934a'
            : treeKind === 'TAIGA'
              ? rng() > 0.45
                ? '#2d5c4e'
                : '#3a6f5e'
              : treeKind === 'SAVANNAH'
                ? rng() > 0.4
                  ? '#7b8c32'
                  : '#949e38'
                : rng() > 0.4
                  ? '#3fa34d'
                  : '#57b857';
        trees.push({
          kind: treeKind,
          position: [px, py, pz],
          rotationY: rng() * Math.PI * 2,
          scale: 0.85 + rng() * 0.72,
          lean: (rng() - 0.5) * 0.24,
          tint,
        });

        // Add scattered boulders / rocks in natural biomes
        if (rng() < 0.28) {
          const rx = px + (rng() - 0.5) * 9;
          const rz = pz + (rng() - 0.5) * 9;
          if (
            isClearOfTrack(rx, rz, halfW + 5.2) &&
            Math.hypot(rx - beachWaterCenter[0], rz - beachWaterCenter[2]) > beachWaterRadius + 2
          ) {
            const sy = 0.85 + rng() * 1.25;
            const ry = sampleTerrainAt(rx, rz).y - 0.25 + sy * 0.35;
            rocks.push({
              position: [rx, ry, rz],
              scale: [1.4 + rng() * 2.0, sy, 1.3 + rng() * 1.9],
              rotationY: rng() * Math.PI * 2,
              color:
                biome === 'TAIGA'
                  ? '#8fa3b0'
                  : biome === 'SAVANNAH'
                    ? '#a47244'
                    : biome === 'BEACH'
                      ? '#c4b49a'
                      : '#68706e',
            });
          }
        }
      }
    }
  }

  // Build normalized 2D minimap polyline [0..1, 0..1]
  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const span = Math.max(spanX, spanZ);
  const padX = (span - spanX) * 0.5;
  const padZ = (span - spanZ) * 0.5;
  const minimapPoints: Array<[number, number]> = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 4) {
    const p = samples[i].pos;
    minimapPoints.push([(p.x - minX + padX) / span, (p.z - minZ + padZ) / span]);
  }

  return {
    seed,
    roadWidth,
    totalLength,
    samples,
    roadGeometry,
    roadBedGeometry,
    terrainGeometry,
    curbLeftGeometry,
    curbRightGeometry,
    jengaDeckBlocks,
    jengaWallBlocks,
    cornerChevrons,
    biomePatches,
    trees,
    buildings,
    rocks,
    beachWaterCenter,
    beachWaterRadius,
    cityPlazaCenter,
    cityPlazaYaw,
    minimapPoints,
    bounds: { minX, maxX, minZ, maxZ },
  };
}

/** Projects a world (x, z) position onto the nearest pre-sampled track frame (ultra-fast local + global search). */
export function projectOntoTrack(
  world: GeneratedRaceWorld,
  x: number,
  z: number,
  hintIndex?: number
): { sampleIdx: number; sample: TrackSample; lateral: number; distSq: number } {
  const samples = world.samples;
  const n = samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (typeof hintIndex === 'number' && hintIndex >= 0 && hintIndex < n) {
    // Search +/- 18 samples around hint first
    for (let off = -18; off <= 18; off++) {
      const idx = (hintIndex + off + n) % n;
      const p = samples[idx].pos;
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }
  }

  // Fallback global search if car teleported or jumped far away
  if (bestDistSq > 1600) {
    for (let i = 0; i < n; i++) {
      const p = samples[i].pos;
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  const s = samples[bestIdx];
  const relX = x - s.pos.x;
  const relZ = z - s.pos.z;
  const lateral = relX * s.right.x + relZ * s.right.z;
  return { sampleIdx: bestIdx, sample: s, lateral, distSq: bestDistSq };
}

// ---------- Cached Procedural PBR, Normal & Alpha Maps for Raceoff ----------

export interface RaceoffTextures {
  asphaltMap: THREE.CanvasTexture;
  asphaltNormalMap: THREE.CanvasTexture;
  asphaltRoughnessMap: THREE.CanvasTexture;
  curbMap: THREE.CanvasTexture;
  checkeredMap: THREE.CanvasTexture;
  foliageAlphaMap: THREE.CanvasTexture;
  palmFrondAlphaMap: THREE.CanvasTexture;
  barkNormalMap: THREE.CanvasTexture;
  cityFacadeMap: THREE.CanvasTexture;
  cityFacadeEmissiveMap: THREE.CanvasTexture;
  cityFacadeNormalMap: THREE.CanvasTexture;
}

let cachedRaceTextures: RaceoffTextures | null = null;

function buildSobelNormal(srcCanvas: HTMLCanvasElement, strength = 3.2): THREE.CanvasTexture {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const src = srcCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const oCtx = out.getContext('2d')!;
  const img = oCtx.createImageData(w, h);
  const dst = img.data;
  const get = (x: number, y: number) => src[((((y % h) + h) % h) * w + (((x % w) + w) % w)) * 4] / 255;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (get(x + 1, y - 1) + 2 * get(x + 1, y) + get(x + 1, y + 1) - (get(x - 1, y - 1) + 2 * get(x - 1, y) + get(x - 1, y + 1))) * strength;
      const dy = (get(x - 1, y + 1) + 2 * get(x, y + 1) + get(x + 1, y + 1) - (get(x - 1, y - 1) + 2 * get(x, y - 1) + get(x + 1, y - 1))) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      dst[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      dst[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      dst[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      dst[i + 3] = 255;
    }
  }
  oCtx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(out);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function getRaceoffTextures(): RaceoffTextures {
  if (cachedRaceTextures) return cachedRaceTextures;
  const rng = createSeededRng(91919);

  // 1. PBR Asphalt diffuse + height + roughness
  const aSize = 512;
  const aDiff = document.createElement('canvas');
  const aHeight = document.createElement('canvas');
  const aRough = document.createElement('canvas');
  aDiff.width = aHeight.width = aRough.width = aSize;
  aDiff.height = aHeight.height = aRough.height = aSize;
  const adCtx = aDiff.getContext('2d')!;
  const ahCtx = aHeight.getContext('2d')!;
  const arCtx = aRough.getContext('2d')!;

  adCtx.fillStyle = '#262930';
  adCtx.fillRect(0, 0, aSize, aSize);
  ahCtx.fillStyle = 'rgb(128,128,128)';
  ahCtx.fillRect(0, 0, aSize, aSize);
  arCtx.fillStyle = 'rgb(180,180,180)';
  arCtx.fillRect(0, 0, aSize, aSize);

  // Fine asphalt pebble aggregate noise
  for (let i = 0; i < 6500; i++) {
    const x = rng() * aSize;
    const y = rng() * aSize;
    const v = Math.floor(28 + rng() * 34);
    adCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    adCtx.fillRect(x, y, 2, 2);
    const hv = Math.floor(90 + rng() * 80);
    ahCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    ahCtx.fillRect(x, y, 2, 2);
  }
  // Subtle tire rubber racing groove sheen
  adCtx.fillStyle = 'rgba(12,14,18,0.22)';
  adCtx.fillRect(aSize * 0.22, 0, aSize * 0.14, aSize);
  adCtx.fillRect(aSize * 0.64, 0, aSize * 0.14, aSize);
  arCtx.fillStyle = 'rgba(95,95,95,0.5)';
  arCtx.fillRect(aSize * 0.22, 0, aSize * 0.14, aSize);
  arCtx.fillRect(aSize * 0.64, 0, aSize * 0.14, aSize);

  // Crisp white edge lines & dashed amber center line
  adCtx.fillStyle = '#f8fafc';
  adCtx.fillRect(14, 0, 12, aSize);
  adCtx.fillRect(aSize - 26, 0, 12, aSize);
  adCtx.fillStyle = '#fbbf24';
  for (let y = 20; y < aSize; y += 128) {
    adCtx.fillRect(aSize * 0.5 - 5, y, 10, 68);
  }

  const asphaltMap = new THREE.CanvasTexture(aDiff);
  asphaltMap.wrapS = THREE.RepeatWrapping;
  asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.colorSpace = THREE.SRGBColorSpace;
  asphaltMap.anisotropy = 8;

  const asphaltNormalMap = buildSobelNormal(aHeight, 2.8);
  const asphaltRoughnessMap = new THREE.CanvasTexture(aRough);
  asphaltRoughnessMap.wrapS = THREE.RepeatWrapping;
  asphaltRoughnessMap.wrapT = THREE.RepeatWrapping;

  // 2. Red & White Racing Curb Map
  const curbC = document.createElement('canvas');
  curbC.width = 64;
  curbC.height = 128;
  const ccCtx = curbC.getContext('2d')!;
  ccCtx.fillStyle = '#dc2626';
  ccCtx.fillRect(0, 0, 64, 64);
  ccCtx.fillStyle = '#f8fafc';
  ccCtx.fillRect(0, 64, 64, 64);
  const curbMap = new THREE.CanvasTexture(curbC);
  curbMap.wrapS = THREE.RepeatWrapping;
  curbMap.wrapT = THREE.RepeatWrapping;
  curbMap.colorSpace = THREE.SRGBColorSpace;

  // 3. Checkered Start/Finish Line Map
  const chkC = document.createElement('canvas');
  chkC.width = 256;
  chkC.height = 128;
  const chkCtx = chkC.getContext('2d')!;
  const sq = 32;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 8; x++) {
      chkCtx.fillStyle = (x + y) % 2 === 0 ? '#ffffff' : '#111827';
      chkCtx.fillRect(x * sq, y * sq, sq, sq);
    }
  }
  const checkeredMap = new THREE.CanvasTexture(chkC);
  checkeredMap.colorSpace = THREE.SRGBColorSpace;
  checkeredMap.anisotropy = 8;

  // 4. Organic Leafy Foliage Alpha Map (for Forest, Taiga, Savannah canopies)
  const fC = document.createElement('canvas');
  fC.width = 256;
  fC.height = 256;
  const fCtx = fC.getContext('2d')!;
  fCtx.fillStyle = 'rgb(0,0,0)';
  fCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 42; i++) {
    const a = rng() * Math.PI * 2;
    const d = Math.pow(rng(), 0.7) * 86;
    const cx = 128 + Math.cos(a) * d;
    const cy = 128 + Math.sin(a) * d;
    const r = 18 + rng() * 24;
    const g = fCtx.createRadialGradient(cx, cy, 2, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.75, 'rgba(235,235,235,0.92)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    fCtx.fillStyle = g;
    fCtx.beginPath();
    fCtx.arc(cx, cy, r, 0, Math.PI * 2);
    fCtx.fill();
  }
  const foliageAlphaMap = new THREE.CanvasTexture(fC);

  // 5. Feathery Palm Frond Alpha Map (for Beach Palm trees)
  const pC = document.createElement('canvas');
  pC.width = 256;
  pC.height = 128;
  const pCtx = pC.getContext('2d')!;
  pCtx.fillStyle = 'rgb(0,0,0)';
  pCtx.fillRect(0, 0, 256, 128);
  pCtx.strokeStyle = 'rgb(255,255,255)';
  pCtx.lineWidth = 6;
  pCtx.beginPath();
  pCtx.moveTo(8, 64);
  pCtx.quadraticCurveTo(130, 56, 248, 64);
  pCtx.stroke();
  for (let x = 22; x < 242; x += 11) {
    const env = Math.sin(((x - 12) / 234) * Math.PI);
    const len = 16 + env * 44;
    pCtx.lineWidth = 4.5;
    pCtx.beginPath();
    pCtx.moveTo(x, 64);
    pCtx.quadraticCurveTo(x + 6, 64 - len * 0.55, x + 16, 64 - len);
    pCtx.moveTo(x, 64);
    pCtx.quadraticCurveTo(x + 6, 64 + len * 0.55, x + 16, 64 + len);
    pCtx.stroke();
  }
  const palmFrondAlphaMap = new THREE.CanvasTexture(pC);

  // 6. Tree Bark Normal Map
  const bH = document.createElement('canvas');
  bH.width = 128;
  bH.height = 256;
  const bhCtx = bH.getContext('2d')!;
  bhCtx.fillStyle = 'rgb(128,128,128)';
  bhCtx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 80; i++) {
    const x = rng() * 128;
    const shade = rng() > 0.5 ? 200 : 52;
    bhCtx.strokeStyle = `rgba(${shade},${shade},${shade},0.65)`;
    bhCtx.lineWidth = 2 + rng() * 3;
    bhCtx.beginPath();
    bhCtx.moveTo(x, 0);
    bhCtx.lineTo(x + (rng() - 0.5) * 14, 256);
    bhCtx.stroke();
  }
  const barkNormalMap = buildSobelNormal(bH, 3.6);

  // 7. City Skyscraper Window Grid Diffuse, Emissive & Normal Map
  const cD = document.createElement('canvas');
  const cE = document.createElement('canvas');
  const cH = document.createElement('canvas');
  cD.width = cE.width = cH.width = 256;
  cD.height = cE.height = cH.height = 512;
  const cdCtx = cD.getContext('2d')!;
  const ceCtx = cE.getContext('2d')!;
  const chCtx = cH.getContext('2d')!;

  cdCtx.fillStyle = '#1e2430';
  cdCtx.fillRect(0, 0, 256, 512);
  ceCtx.fillStyle = '#000000';
  ceCtx.fillRect(0, 0, 256, 512);
  chCtx.fillStyle = 'rgb(180,180,180)';
  chCtx.fillRect(0, 0, 256, 512);

  for (let row = 0; row < 24; row++) {
    for (let col = 0; col < 8; col++) {
      const wx = 10 + col * 30;
      const wy = 10 + row * 20;
      const lit = rng() < 0.58;
      cdCtx.fillStyle = lit ? '#93c5fd' : '#0f172a';
      cdCtx.fillRect(wx, wy, 20, 12);
      chCtx.fillStyle = 'rgb(70,70,70)';
      chCtx.fillRect(wx, wy, 20, 12);
      if (lit) {
        const warm = rng();
        ceCtx.fillStyle = warm < 0.45 ? '#fde68a' : warm < 0.78 ? '#67e8f9' : '#f0abfc';
        ceCtx.fillRect(wx + 1, wy + 1, 18, 10);
      }
    }
  }
  const cityFacadeMap = new THREE.CanvasTexture(cD);
  cityFacadeMap.wrapS = THREE.RepeatWrapping;
  cityFacadeMap.wrapT = THREE.RepeatWrapping;
  cityFacadeMap.colorSpace = THREE.SRGBColorSpace;
  const cityFacadeEmissiveMap = new THREE.CanvasTexture(cE);
  cityFacadeEmissiveMap.wrapS = THREE.RepeatWrapping;
  cityFacadeEmissiveMap.wrapT = THREE.RepeatWrapping;
  cityFacadeEmissiveMap.colorSpace = THREE.SRGBColorSpace;
  const cityFacadeNormalMap = buildSobelNormal(cH, 3.2);

  cachedRaceTextures = {
    asphaltMap,
    asphaltNormalMap,
    asphaltRoughnessMap,
    curbMap,
    checkeredMap,
    foliageAlphaMap,
    palmFrondAlphaMap,
    barkNormalMap,
    cityFacadeMap,
    cityFacadeEmissiveMap,
    cityFacadeNormalMap,
  };
  return cachedRaceTextures;
}
