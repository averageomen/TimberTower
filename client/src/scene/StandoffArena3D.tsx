import { useEffect, useMemo, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import type { RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { soundEngine } from '../audio/soundEngine';
import { getActiveBotModel, recordStandoffTelemetry } from '../ai/botLearning';
import {
  getAdaptiveCounterProfile,
  observeAdaptiveStandoffHit,
  observeAdaptiveStandoffResult,
} from '../ai/adaptiveSession';
import {
  BLOCK_HEIGHT,
  BLOCK_LENGTH,
  BLOCK_WIDTH,
  BlockState,
  BotDifficulty,
  STANDOFF_BODY_DAMAGE,
  STANDOFF_COUNTDOWN_MS,
  STANDOFF_HEADSHOT_DAMAGE,
  STANDOFF_INTRO_MS,
  STANDOFF_MAG_SIZE,
  STANDOFF_MAX_DURATION_MS,
  STANDOFF_MAX_HP,
  STANDOFF_OUTRO_MS,
  STANDOFF_RELOAD_MS,
  StandoffElimPayload,
  StandoffFighter,
  StandoffFighterHudInfo,
  StandoffHitPayload,
  StandoffHudSnapshot,
  StandoffPosePayload,
  StandoffShotPayload,
  StandoffState,
  Vec3,
} from '../types';
import type { ReplayStandoffSnap } from '../replay/replayTypes';
import { GpuAbilityParticles } from './GraphicsEffects3D';

const SOLDIER_SCALE = 0.58;
const STAND_EYE_HEIGHT = 0.52;
const CROUCH_EYE_HEIGHT = 0.34;
const SOLDIER_HEIGHT = 0.62;
const CROUCH_HEIGHT = 0.44; // Fits cleanly inside a 0.50-tall 1-layer Jenga gap!
const STAND_HEAD_CENTER_Y = 0.52;
const CROUCH_HEAD_CENTER_Y = 0.36;
const HEAD_RADIUS = 0.135;
const BODY_RADIUS = 0.165;
const BODY_MIN_Y = 0.03;
const STAND_BODY_MAX_Y = 0.45;
const CROUCH_BODY_MAX_Y = 0.31;
const MOVE_SPEED = 2.15;
const CROUCH_MOVE_MULT = 0.58;
const JUMP_VELOCITY = 4.65;
const GRAVITY = 15.2;
const FIRE_INTERVAL_MS = 380; // Crisp 6-shot revolver cadence
const FALL_LOSS_Y = 0.06; // Only lose when falling completely off the tower onto the table (Y=0)

// Stencil write mask for visible soldier & 1st-person gun meshes so through-walls X-ray
// ONLY draws where occluded behind Jenga blocks (never over visible body parts or the player's gun).
const OPAQUE_STENCIL_PROPS = {
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: THREE.AlwaysStencilFunc,
  stencilZPass: THREE.ReplaceStencilOp,
  stencilFail: THREE.KeepStencilOp,
  stencilZFail: THREE.KeepStencilOp,
} as const;

// Intro timeline milestones (ms) within STANDOFF_INTRO_MS (4400ms)
const INTRO_ZOOM_OUT_END = 1350;
const INTRO_RIFTS_OPEN = 1350;
const INTRO_SOLDIERS_DROP = 1700;
const INTRO_CAM_RIFT_START = 2900;
const INTRO_CAM_RIFT_ENTER = 3650;

// Outro exit timeline milestones (ms) within STANDOFF_OUTRO_MS (3600ms)
const OUTRO_BODY_RIFTS_OPEN = 250;
const OUTRO_BODIES_LIFT_START = 480;
const OUTRO_BODIES_VANISH = 1080;
const OUTRO_BODY_RIFTS_CLOSE = 1220;
const OUTRO_CAM_RIFT_OPEN = 1220;
const OUTRO_CAM_RIFT_DIVE = 1480;
const OUTRO_CAM_RIFT_ENTER = 2180;

interface TracerVisual {
  id: number;
  origin: Vec3;
  endPoint: Vec3;
  createdAt: number;
  isHeadshot: boolean;
}

interface FloatingDamageState {
  total: number;
  lastHitAt: number;
  isHeadshot: boolean;
  seq: number;
  anchorPos: Vec3;
}

interface SoldierRuntime {
  pos: THREE.Vector3;
  velY: number;
  yaw: number;
  pitch: number;
  hp: number;
  ammo: number;
  reloading: boolean;
  reloadStartedAt: number;
  walking: boolean;
  crouching: boolean;
  crouchBlend: number;
  lastShotAt: number;
  grounded: boolean;
  eliminated: boolean;
  botStrafeDir: number;
  botForwardDir?: number;
  botNextChangeAt: number;
  botCrouchUntilAt: number;
  botNextJumpAt?: number;
  botFlankUntilAt?: number;
}

function raySphereDist(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  center: THREE.Vector3,
  radius: number
): number | null {
  const ocX = origin.x - center.x;
  const ocY = origin.y - center.y;
  const ocZ = origin.z - center.z;
  const b = ocX * dir.x + ocY * dir.y + ocZ * dir.z;
  const c = ocX * ocX + ocY * ocY + ocZ * ocZ - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  if (t >= 0.05) return t;
  const t2 = -b + Math.sqrt(disc);
  return t2 >= 0.05 ? t2 : null;
}

function rayCylinderDist(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  baseX: number,
  baseZ: number,
  minY: number,
  maxY: number,
  radius: number
): number | null {
  const ox = origin.x - baseX;
  const oz = origin.z - baseZ;
  const a = dir.x * dir.x + dir.z * dir.z;
  if (a < 1e-6) {
    if (ox * ox + oz * oz <= radius * radius) {
      const tTop = (maxY - origin.y) / (dir.y || 1e-6);
      const tBot = (minY - origin.y) / (dir.y || 1e-6);
      const t = Math.min(tTop, tBot);
      return t >= 0.05 ? t : null;
    }
    return null;
  }
  const b = 2 * (ox * dir.x + oz * dir.z);
  const c = ox * ox + oz * oz - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t1 = (-b - sqrtD) / (2 * a);
  const t2 = (-b + sqrtD) / (2 * a);
  for (const t of [t1, t2]) {
    if (t >= 0.05) {
      const hitY = origin.y + dir.y * t;
      if (hitY >= minY && hitY <= maxY) return t;
    }
  }
  return null;
}

interface StandoffBlockCollider {
  id: number;
  center: THREE.Vector3;
  quat: THREE.Quaternion;
  invQuat: THREE.Quaternion;
  axisX: THREE.Vector3;
  axisY: THREE.Vector3;
  axisZ: THREE.Vector3;
  horizMagX: number;
  horizMagY: number;
  horizMagZ: number;
  minY: number;
  maxY: number;
  hx: number;
  hy: number;
  hz: number;
}

const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpClosest = new THREE.Vector3();
const _tmpPush = new THREE.Vector3();

/** Builds exact 3D OBB colliders for EVERY active block in the entire Jenga tower (works identically for flat, tilted, sideways, and vertical bricks!). */
function buildStandoffBlockColliders(
  blocks: readonly BlockState[],
  liveBodies?: Map<number, RapierRigidBody> | null
): StandoffBlockCollider[] {
  const hx = BLOCK_WIDTH / 2;
  const hy = BLOCK_HEIGHT / 2;
  const hz = BLOCK_LENGTH / 2;
  const colliders: StandoffBlockCollider[] = [];

  for (const b of blocks) {
    if (b.isRemoved) continue;
    let bx = Number.isFinite(b.position?.[0]) ? b.position[0] : 0;
    let by = Number.isFinite(b.position?.[1]) ? b.position[1] : 0;
    let bz = Number.isFinite(b.position?.[2]) ? b.position[2] : 0;
    let qx = Number.isFinite(b.quaternion?.[0]) ? b.quaternion[0] : 0;
    let qy = Number.isFinite(b.quaternion?.[1]) ? b.quaternion[1] : 0;
    let qz = Number.isFinite(b.quaternion?.[2]) ? b.quaternion[2] : 0;
    let qw = Number.isFinite(b.quaternion?.[3]) ? b.quaternion[3] : 1;

    const body = liveBodies?.get(b.id);
    if (body) {
      try {
        if (typeof body.isValid !== 'function' || body.isValid()) {
          const t = body.translation();
          const r = body.rotation();
          if (
            Number.isFinite(t.x) &&
            Number.isFinite(t.y) &&
            Number.isFinite(t.z) &&
            Number.isFinite(r.x) &&
            Number.isFinite(r.y) &&
            Number.isFinite(r.z) &&
            Number.isFinite(r.w)
          ) {
            bx = t.x;
            by = t.y;
            bz = t.z;
            qx = r.x;
            qy = r.y;
            qz = r.z;
            qw = r.w;
          }
        }
      } catch {
        // Fallback safely to committed React state transform
      }
    }

    const center = new THREE.Vector3(bx, by, bz);
    const quat = new THREE.Quaternion(qx, qy, qz, qw);
    if (quat.lengthSq() < 1e-8) {
      quat.set(0, 0, 0, 1);
    } else {
      quat.normalize();
    }
    const invQuat = quat.clone().invert();

    const axisX = new THREE.Vector3(1, 0, 0).applyQuaternion(quat);
    const axisY = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);
    const axisZ = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
    const worldHalfY =
      Math.abs(axisX.y) * hx + Math.abs(axisY.y) * hy + Math.abs(axisZ.y) * hz;

    colliders.push({
      id: b.id,
      center,
      quat,
      invQuat,
      axisX,
      axisY,
      axisZ,
      horizMagX: Math.hypot(axisX.x, axisX.z),
      horizMagY: Math.hypot(axisY.x, axisY.z),
      horizMagZ: Math.hypot(axisZ.x, axisZ.z),
      minY: by - worldHalfY,
      maxY: by + worldHalfY,
      hx,
      hy,
      hz,
    });
  }

  return colliders;
}

/** Ray-vs-single-OBB intersection test in full 3D with per-axis expansion margins. */
function raycastSingleOBB(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  c: StandoffBlockCollider,
  minDist: number,
  maxDist: number,
  marginX = 0,
  marginY = 0,
  marginZ = 0
): number | null {
  _tmpV1.copy(origin).sub(c.center).applyQuaternion(c.invQuat);
  _tmpV2.copy(dir).applyQuaternion(c.invQuat);

  let tmin = minDist;
  let tmax = maxDist;
  const ex = c.hx + marginX;
  const ey = c.hy + marginY;
  const ez = c.hz + marginZ;

  // X slab
  if (Math.abs(_tmpV2.x) < 1e-6) {
    if (_tmpV1.x < -ex || _tmpV1.x > ex) return null;
  } else {
    const inv = 1 / _tmpV2.x;
    let t1 = (-ex - _tmpV1.x) * inv;
    let t2 = (ex - _tmpV1.x) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  // Y slab
  if (Math.abs(_tmpV2.y) < 1e-6) {
    if (_tmpV1.y < -ey || _tmpV1.y > ey) return null;
  } else {
    const inv = 1 / _tmpV2.y;
    let t1 = (-ey - _tmpV1.y) * inv;
    let t2 = (ey - _tmpV1.y) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  // Z slab
  if (Math.abs(_tmpV2.z) < 1e-6) {
    if (_tmpV1.z < -ez || _tmpV1.z > ez) return null;
  } else {
    const inv = 1 / _tmpV2.z;
    let t1 = (-ez - _tmpV1.z) * inv;
    let t2 = (ez - _tmpV1.z) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return tmin;
}

/** Exact full-3D raycast against EVERY active block in the entire Jenga tower for bullet cover. */
function raycastAllBlocks(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  colliders: readonly StandoffBlockCollider[],
  maxDist: number
): number | null {
  let closest = maxDist;
  let hit = false;

  for (const c of colliders) {
    const t = raycastSingleOBB(origin, dir, c, 0.05, closest, 0, 0, 0);
    if (t !== null && t < closest) {
      closest = t;
      hit = true;
    }
  }
  return hit ? closest : null;
}

const _vertOrigin = new THREE.Vector3();
const _downDir = new THREE.Vector3(0, -1, 0);
const _upDir = new THREE.Vector3(0, 1, 0);

/**
 * Samples the highest walkable top surface across ALL Jenga blocks in the entire tower.
 * Always casts downward from strictly ABOVE each block (c.maxY + 0.5) so walking against
 * a vertical or tall tilted brick NEVER hits from inside and NEVER teleports the player up!
 */
function sampleAllBlocksFloorY(
  x: number,
  z: number,
  currentFeetY: number,
  colliders: readonly StandoffBlockCollider[],
  footMargin = 0.11,
  stepUpMax = 0.18
): number {
  let bestFloorY = -Infinity;
  const maxAcceptY = currentFeetY + stepUpMax;

  for (const c of colliders) {
    if (c.minY > maxAcceptY) continue;
    if (c.maxY <= bestFloorY) continue;

    const rayStartY = c.maxY + 0.5;
    _vertOrigin.set(x, rayStartY, z);
    const t = raycastSingleOBB(
      _vertOrigin,
      _downDir,
      c,
      0,
      rayStartY - c.minY + 0.25,
      footMargin * c.horizMagX,
      footMargin * c.horizMagY,
      footMargin * c.horizMagZ
    );
    if (t !== null) {
      const surfaceY = rayStartY - t;
      if (surfaceY <= maxAcceptY && surfaceY > bestFloorY) {
        bestFloorY = surfaceY;
      }
    }
  }
  return bestFloorY;
}

/**
 * Samples the lowest block underside ceiling overlapping (x, z) inside [minY, maxY]
 * by casting upward from strictly BELOW each block (c.minY - 0.5).
 */
function sampleAllBlocksCeilingY(
  x: number,
  z: number,
  minY: number,
  maxY: number,
  colliders: readonly StandoffBlockCollider[],
  headMargin = 0.11
): number {
  let lowestCeilingY = Infinity;

  for (const c of colliders) {
    if (c.maxY < minY || c.minY > maxY) continue;

    const rayStartY = c.minY - 0.5;
    _vertOrigin.set(x, rayStartY, z);
    const t = raycastSingleOBB(
      _vertOrigin,
      _upDir,
      c,
      0,
      c.maxY - rayStartY + 0.25,
      headMargin * c.horizMagX,
      headMargin * c.horizMagY,
      headMargin * c.horizMagZ
    );
    if (t !== null) {
      const botY = rayStartY + t;
      if (botY >= minY && botY <= maxY && botY < lowestCeilingY) {
        lowestCeilingY = botY;
      }
    }
  }
  return lowestCeilingY;
}

/**
 * 2-pass exact closest-point-on-OBB horizontal collision resolution against EVERY block in the tower.
 * Orientation-agnostic: works identically on flat, tilted, sideways, and vertical bricks!
 */
function resolveHorizontalAllBlockCollision(
  x: number,
  z: number,
  feetY: number,
  soldierHeight: number,
  colliders: readonly StandoffBlockCollider[]
): [number, number] {
  let outX = x;
  let outZ = z;
  const pad = 0.14;
  const stepUpTolerance = 0.18;
  const yLow = feetY + stepUpTolerance + 0.02;
  const yHigh = feetY + soldierHeight - 0.04;
  if (yHigh <= yLow) return [outX, outZ];

  const sampleYs = [yLow, (yLow + yHigh) * 0.5, yHigh];

  for (let pass = 0; pass < 2; pass++) {
    for (const c of colliders) {
      if (c.maxY <= yLow || c.minY >= yHigh) continue;

      for (let si = 0; si < sampleYs.length; si++) {
        const sy = sampleYs[si];
        if (sy < c.minY - 0.02 || sy > c.maxY + 0.02) continue;

        _tmpV1.set(outX - c.center.x, sy - c.center.y, outZ - c.center.z).applyQuaternion(c.invQuat);

        const cx = THREE.MathUtils.clamp(_tmpV1.x, -c.hx, c.hx);
        const cy = THREE.MathUtils.clamp(_tmpV1.y, -c.hy, c.hy);
        const cz = THREE.MathUtils.clamp(_tmpV1.z, -c.hz, c.hz);

        const inside =
          Math.abs(_tmpV1.x) < c.hx &&
          Math.abs(_tmpV1.y) < c.hy &&
          Math.abs(_tmpV1.z) < c.hz;

        if (!inside) {
          _tmpClosest.set(cx, cy, cz).applyQuaternion(c.quat).add(c.center);
          const dy = Math.abs(sy - _tmpClosest.y);
          if (dy > 0.09) continue;
          const dx = outX - _tmpClosest.x;
          const dz = outZ - _tmpClosest.z;
          const distXZ = Math.hypot(dx, dz);
          if (distXZ < pad && distXZ > 1e-5) {
            const push = pad - distXZ;
            outX += (dx / distXZ) * push;
            outZ += (dz / distXZ) * push;
          }
        } else {
          // Player center somehow stepped inside the OBB: push out along the shallowest HORIZONTAL local axis
          let bestPen = Infinity;
          let bestAxis: THREE.Vector3 | null = null;
          let bestSign = 1;

          if (c.horizMagX > 0.2) {
            const pen = (c.hx - Math.abs(_tmpV1.x) + pad) / c.horizMagX;
            if (pen < bestPen) {
              bestPen = pen;
              bestAxis = c.axisX;
              bestSign = _tmpV1.x >= 0 ? 1 : -1;
            }
          }
          if (c.horizMagY > 0.2) {
            const pen = (c.hy - Math.abs(_tmpV1.y) + pad) / c.horizMagY;
            if (pen < bestPen) {
              bestPen = pen;
              bestAxis = c.axisY;
              bestSign = _tmpV1.y >= 0 ? 1 : -1;
            }
          }
          if (c.horizMagZ > 0.2) {
            const pen = (c.hz - Math.abs(_tmpV1.z) + pad) / c.horizMagZ;
            if (pen < bestPen) {
              bestPen = pen;
              bestAxis = c.axisZ;
              bestSign = _tmpV1.z >= 0 ? 1 : -1;
            }
          }

          if (bestAxis && Number.isFinite(bestPen)) {
            const hxDir = bestAxis.x * bestSign;
            const hzDir = bestAxis.z * bestSign;
            const hLen = Math.hypot(hxDir, hzDir);
            if (hLen > 1e-4) {
              _tmpPush.set((hxDir / hLen) * bestPen, 0, (hzDir / hLen) * bestPen);
              outX += _tmpPush.x;
              outZ += _tmpPush.z;
            }
          }
        }
      }
    }
  }
  return [outX, outZ];
}

/**
 * Next-Gen Spacetime Tear Rift Portal:
 *  - Really RIPS open (razor hairline fracture zips open -> physically pries apart to reveal a deep
 *    swirling purple cosmic galaxy with parallax stars) and ZIPS shut when closing!
 *  - Concentric GLSL reality-ripple distortion waves with chromatic shimmer + jagged fracture cracks.
 *  - Dynamic cosmic violet pointLight illuminating the tower, blocks & soldiers in real time.
 *  - Swirling HDR GPU cosmic sparks.
 */
function FortniteRift3D({
  position,
  scale = 1,
  active,
  faceCamera = false,
}: {
  position: Vec3;
  scale?: number;
  active: boolean;
  faceCamera?: boolean;
}) {
  const { camera } = useThree();
  const rootRef = useRef<THREE.Group>(null);
  const tearMatRef = useRef<THREE.ShaderMaterial>(null);
  const rippleMatRef = useRef<THREE.ShaderMaterial>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const shardsRef = useRef<THREE.Group>(null);
  // 0 = completely sealed, 0..0.38 = hairline fracture slicing open, 0.38..1.0 = galaxy tear ripped wide open
  const openProgressRef = useRef<number>(0);
  const ripplePulseRef = useRef<number>(0);
  const prevActiveRef = useRef<boolean>(false);

  const tearUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpen: { value: 0 },
    }),
    []
  );

  const rippleUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpen: { value: 0 },
      uPulse: { value: 0 },
    }),
    []
  );

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;

    // Trigger a reality-shockwave ripple surge whenever the rift starts ripping open OR ripping closed
    if (active !== prevActiveRef.current) {
      prevActiveRef.current = active;
      ripplePulseRef.current = 1.0;
    }
    ripplePulseRef.current = Math.max(0, ripplePulseRef.current - dt * 1.45);

    // Smooth non-instant rip-open and rip-close timeline
    const openSpeed = active ? 2.15 : 2.35;
    if (active) {
      openProgressRef.current = Math.min(1, openProgressRef.current + dt * openSpeed);
    } else {
      openProgressRef.current = Math.max(0, openProgressRef.current - dt * openSpeed);
    }
    const p = openProgressRef.current;

    if (tearMatRef.current) {
      tearMatRef.current.uniforms.uTime.value = t;
      tearMatRef.current.uniforms.uOpen.value = p;
    }
    if (rippleMatRef.current) {
      rippleMatRef.current.uniforms.uTime.value = t;
      rippleMatRef.current.uniforms.uOpen.value = p;
      rippleMatRef.current.uniforms.uPulse.value = ripplePulseRef.current;
    }

    if (rootRef.current) {
      rootRef.current.visible = p > 0.004 || ripplePulseRef.current > 0.02;
      rootRef.current.scale.setScalar(scale);
      if (faceCamera) {
        rootRef.current.lookAt(camera.position);
      } else {
        // Billboard gently toward the camera so the galaxy window & reality tear always read cinematically
        rootRef.current.lookAt(camera.position);
      }
    }

    // Jagged lightning-glass stress cracks flex out during the rip and pinch back when closing
    if (shardsRef.current) {
      const crackSlice = THREE.MathUtils.smoothstep(p, 0.02, 0.42);
      const tearSpread = THREE.MathUtils.smoothstep(p, 0.34, 1.0);
      const jitter = 1 + Math.sin(t * 32) * 0.04;
      shardsRef.current.scale.set(
        Math.max(0.001, (0.28 + tearSpread * 0.92) * jitter),
        Math.max(0.001, crackSlice * 1.05 * jitter),
        1
      );
      shardsRef.current.visible = p > 0.02;
    }

    // Dynamic cosmic violet-magenta rift light (permanently mounted so zero shader recompiles!)
    if (lightRef.current) {
      const surge = 1.0 + ripplePulseRef.current * 0.85 + Math.sin(t * 24) * 0.14;
      lightRef.current.intensity = p > 0.005 ? 26 * Math.pow(p, 0.7) * surge : 0;
    }
  });

  return (
    <group ref={rootRef} position={position} visible={false}>
      {/* Dynamic Cosmic Purple Rift Lighting */}
      <pointLight
        ref={lightRef}
        position={[0, 0, 0.35]}
        color="#c084fc"
        intensity={0}
        distance={14}
        decay={1.7}
      />

      {/* Outer Reality-Ripple Spacetime Distortion Field (concentric lensing rings & chromatic shimmer) */}
      <mesh position={[0, 0, -0.04]} raycast={() => null}>
        <planeGeometry args={[4.4, 4.4]} />
        <shaderMaterial
          ref={rippleMatRef}
          uniforms={rippleUniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
          vertexShader={`
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={`
            uniform float uTime;
            uniform float uOpen;
            uniform float uPulse;
            varying vec2 vUv;

            void main() {
              vec2 p = (vUv - 0.5) * 2.0;
              float r = length(p);
              if (r > 1.0) discard;
              float ang = atan(p.y, p.x);

              // Warped spacetime radius (subtle angular gravitational lensing wobble)
              float warpedR = r + sin(ang * 5.0 - uTime * 3.0) * 0.025 + cos(ang * 8.0 + uTime * 2.2) * 0.015;

              // Expanding concentric ripples in reality
              float wave1 = sin(warpedR * 26.0 - uTime * 7.5);
              float wave2 = sin(warpedR * 15.0 - uTime * 4.6 + 1.4);
              float ring = pow(max(0.0, wave1), 5.0) * 0.65 + pow(max(0.0, wave2), 4.0) * 0.45;

              // Extra tear-open / tear-close shockwave ring
              float shockR = 1.0 - uPulse;
              float shockRing = exp(-pow((warpedR - shockR) * 14.0, 2.0)) * uPulse * 1.4;

              // Chromatic aberration shift across the ripple bands (cyan / electric violet / magenta)
              float radialEnv = smoothstep(1.0, 0.18, r) * smoothstep(0.05, 0.24, r);
              vec3 colA = vec3(0.45, 1.55, 2.55); // electric cyan-blue
              vec3 colB = vec3(1.95, 0.65, 2.85); // cosmic violet-magenta
              vec3 rippleCol = mix(colB, colA, 0.5 + 0.5 * sin(warpedR * 18.0 - uTime * 6.0));
              vec3 finalCol = rippleCol * ring + vec3(2.4, 1.6, 3.2) * shockRing;

              float visibility = max(smoothstep(0.0, 0.3, uOpen), uPulse * 0.85);
              float alpha = clamp((ring * 0.52 + shockRing * 0.7) * radialEnv * visibility, 0.0, 0.92);
              if (alpha < 0.01) discard;
              gl_FragColor = vec4(finalCol, alpha);
            }
          `}
        />
      </mesh>

      {/* Main Jagged Spacetime Tear Portal — Rips Open to Reveal a Swirling Purple Cosmic Galaxy! */}
      <mesh position={[0, 0, 0]} raycast={() => null}>
        <planeGeometry args={[2.9, 3.2]} />
        <shaderMaterial
          ref={tearMatRef}
          uniforms={tearUniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          toneMapped={false}
          vertexShader={`
            varying vec2 vUv;
            varying vec3 vViewDir;
            void main() {
              vUv = uv;
              vec4 worldPos = modelMatrix * vec4(position, 1.0);
              vViewDir = normalize(cameraPosition - worldPos.xyz);
              gl_Position = projectionMatrix * viewMatrix * worldPos;
            }
          `}
          fragmentShader={`
            uniform float uTime;
            uniform float uOpen;
            varying vec2 vUv;
            varying vec3 vViewDir;

            float hash(vec2 p) {
              return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
            }
            float noise(vec2 p) {
              vec2 i = floor(p);
              vec2 f = fract(p);
              vec2 u = f * f * (3.0 - 2.0 * f);
              return mix(
                mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
                mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
                u.y
              );
            }
            float fbm(vec2 p) {
              float v = 0.0;
              float a = 0.5;
              for (int i = 0; i < 4; i++) {
                v += a * noise(p);
                p = p * 2.05 + vec2(1.7, 9.2);
                a *= 0.5;
              }
              return v;
            }

            void main() {
              if (uOpen <= 0.002) discard;

              // Normalized portal coords (-1..1) with subtle diagonal cosmic slash tilt
              vec2 p = (vUv - 0.5) * 2.0;
              float c = cos(0.18);
              float s = sin(0.18);
              vec2 q = vec2(p.x * c - p.y * s, p.x * s + p.y * c);

              // Stage 1 (0..0.38): Jagged fracture slices vertically from center -> tips
              // Stage 2 (0.32..1.0): Tear physically pries wide open horizontally!
              float sliceLen = smoothstep(0.0, 0.38, uOpen) * 0.88;
              float tearWidth = smoothstep(0.26, 1.0, uOpen);
              if (sliceLen <= 0.005) discard;

              float yNorm = abs(q.y) / max(0.001, sliceLen);
              if (yNorm > 1.08) discard;

              // Jagged lightning-bolt centerline of the rip in space
              float jag =
                sin(q.y * 11.0 + 0.7) * 0.075 +
                sin(q.y * 25.0 - uTime * 4.5) * 0.022 +
                (noise(vec2(q.y * 6.5, uTime * 0.6)) - 0.5) * 0.11;

              // Diamond-almond tear profile (wide in middle, razor-sharp jagged points at top/bottom)
              float envY = pow(max(0.0, 1.0 - yNorm * yNorm), 0.72);
              float halfWidth = (0.012 + tearWidth * 0.56) * envY;

              // Extra jagged fractal edge serrations along the torn fabric of space
              float edgeJagged = (noise(vec2(q.y * 14.0, sign(q.x - jag) * 3.0 + uTime * 1.4)) - 0.5) * 0.09 * envY;
              float distToEdge = abs(q.x - jag) - (halfWidth + edgeJagged);

              // Inside the torn rip: Deep Swirling Purple Cosmic Galaxy with View Parallax!
              vec2 parallax = vViewDir.xy * 0.28;
              vec2 gUv = q * 1.35 + parallax;
              float gr = length(gUv);
              float ga = atan(gUv.y, gUv.x);

              // Spiral galaxy swirl distortion
              float swirlAngle = ga + 2.8 / (gr + 0.32) - uTime * 0.65;
              vec2 spiralCoord = vec2(cos(swirlAngle), sin(swirlAngle)) * gr * 2.4;

              float neb1 = fbm(spiralCoord + vec2(uTime * 0.12, -uTime * 0.09));
              float neb2 = fbm(spiralCoord * 1.8 - vec2(uTime * 0.18, uTime * 0.14));
              float spiralArm = pow(0.5 + 0.5 * sin(swirlAngle * 2.0 + neb1 * 3.6), 2.0);
              float coreGlow = exp(-gr * 2.6);

              vec3 deepSpace = vec3(0.025, 0.008, 0.075);
              vec3 violetNebula = vec3(0.55, 0.12, 0.95);
              vec3 magentaArm = vec3(1.15, 0.25, 1.45);
              vec3 cyanDust = vec3(0.28, 0.85, 1.65);
              vec3 galacticCore = vec3(2.2, 1.5, 2.8);

              vec3 galaxy = deepSpace;
              galaxy += violetNebula * neb1 * 1.15;
              galaxy += magentaArm * spiralArm * neb2 * 1.25;
              galaxy += cyanDust * pow(neb2, 2.6) * 0.85;
              galaxy += galacticCore * coreGlow * 0.95;

              // Multi-depth twinkling starfield inside the purple galaxy
              vec2 starGrid1 = floor((gUv + parallax * 0.6) * 28.0);
              float star1 = step(0.968, hash(starGrid1)) * (0.55 + 0.45 * sin(uTime * 5.0 + hash(starGrid1) * 40.0));
              vec2 starGrid2 = floor((gUv * 1.4 - parallax * 0.4) * 44.0);
              float star2 = step(0.978, hash(starGrid2)) * (0.5 + 0.5 * cos(uTime * 7.5 + hash(starGrid2) * 30.0));
              galaxy += vec3(2.2, 1.9, 2.6) * star1 + vec3(1.4, 2.1, 2.8) * star2;

              // Blinding HDR plasma seam burning along the torn rim of reality
              float innerMask = smoothstep(0.015, -0.028, distToEdge);
              float rimGlow = exp(-abs(distToEdge) * 24.0) * envY;
              float outerHalo = exp(-max(0.0, distToEdge) * 9.0) * envY * 0.55;
              // Razor white-hot fracture flash when first slicing open or zipping shut
              float crackFlash = (1.0 - tearWidth * 0.55) * exp(-abs(q.x - jag) * 32.0) * envY;

              vec3 rimCol = mix(vec3(1.6, 0.45, 3.0), vec3(0.65, 2.2, 3.2), 0.35 + 0.35 * sin(q.y * 12.0 - uTime * 8.0));
              vec3 whiteHot = vec3(3.2, 2.7, 3.6);

              vec3 col = galaxy * innerMask;
              col += rimCol * (rimGlow * 1.45 + outerHalo);
              col += whiteHot * (pow(rimGlow, 2.2) * 0.9 + crackFlash * 1.25);

              float alpha = clamp(innerMask * 0.98 + rimGlow * 0.92 + outerHalo * 0.65 + crackFlash * 0.85, 0.0, 1.0);
              alpha *= smoothstep(0.0, 0.08, uOpen);
              if (alpha < 0.01) discard;

              gl_FragColor = vec4(col, alpha);
            }
          `}
        />
      </mesh>

      {/* Jagged Cracked Reality Fracture Shards branching off the tear */}
      <group ref={shardsRef} position={[0, 0, 0.02]}>
        <mesh position={[0.42, 0.45, 0]} rotation={[0, 0, -0.68]} raycast={() => null}>
          <boxGeometry args={[0.045, 0.78, 0.02]} />
          <meshBasicMaterial color={[2.5, 1.1, 3.4]} transparent opacity={0.88} toneMapped={false} />
        </mesh>
        <mesh position={[-0.44, -0.38, 0]} rotation={[0, 0, -0.58]} raycast={() => null}>
          <boxGeometry args={[0.04, 0.72, 0.02]} />
          <meshBasicMaterial color={[1.1, 2.2, 3.4]} transparent opacity={0.85} toneMapped={false} />
        </mesh>
        <mesh position={[-0.4, 0.48, 0]} rotation={[0, 0, 0.72]} raycast={() => null}>
          <boxGeometry args={[0.038, 0.66, 0.02]} />
          <meshBasicMaterial color={[2.2, 0.85, 3.2]} transparent opacity={0.85} toneMapped={false} />
        </mesh>
        <mesh position={[0.4, -0.46, 0]} rotation={[0, 0, 0.64]} raycast={() => null}>
          <boxGeometry args={[0.038, 0.68, 0.02]} />
          <meshBasicMaterial color={[2.6, 1.4, 3.4]} transparent opacity={0.85} toneMapped={false} />
        </mesh>
      </group>

      {/* Swirling HDR GPU Cosmic Rift Sparks */}
      {active && (
        <GpuAbilityParticles
          count={38}
          bounds={[2.2, 2.6, 1.2]}
          colorA="#f0abfc"
          colorB="#38bdf8"
          speed={1.35}
          size={18}
          hdrBoost={2.3}
          mode="SWIRL"
          seedOffset={Math.round(Math.abs(position[0] * 17 + position[2] * 31)) + 9}
        />
      )}
    </group>
  );
}

/**
 * Detailed First-Person 6-Shot Revolver Viewmodel attached to the duelist's camera.
 * Features chrome/blued-steel frame, heavy ribbed barrel, fiber-optic front sight, walnut wood grip,
 * rotating 6-chamber fluted cylinder (rotates 60° every shot & swings out sideways during 3s reload),
 * animated hammer, recoil flip, muzzle flash starburst, walk bob & crouch tilt.
 */
function FirstPersonRevolver({
  teamColor,
  recoilRef,
  cylinderAngleRef,
  walkPhaseRef,
  walkingRef,
  crouchBlendRef,
  reloadProgressRef,
  muzzleFlashUntilRef,
}: {
  teamColor: string;
  recoilRef: React.MutableRefObject<number>;
  cylinderAngleRef: React.MutableRefObject<number>;
  walkPhaseRef: React.MutableRefObject<number>;
  walkingRef: React.MutableRefObject<boolean>;
  crouchBlendRef: React.MutableRefObject<number>;
  reloadProgressRef: React.MutableRefObject<number>;
  muzzleFlashUntilRef: React.MutableRefObject<number>;
}) {
  const { camera } = useThree();
  const rootRef = useRef<THREE.Group>(null);
  const gunPivotRef = useRef<THREE.Group>(null);
  const cylinderSwingRef = useRef<THREE.Group>(null);
  const cylinderSpinRef = useRef<THREE.Group>(null);
  const hammerRef = useRef<THREE.Mesh>(null);
  const flashRef = useRef<THREE.Group>(null);
  const smoothCylAngleRef = useRef<number>(0);

  const chamberAngles = useMemo(
    () => Array.from({ length: 6 }, (_, i) => (i / 6) * Math.PI * 2),
    []
  );

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const root = rootRef.current;
    const pivot = gunPivotRef.current;
    if (!root || !pivot) return;

    root.position.copy(camera.position);
    root.quaternion.copy(camera.quaternion);

    const t = clock.elapsedTime;
    const recoil = recoilRef.current;
    const reloadP = reloadProgressRef.current;
    const walkBob = walkingRef.current ? 1 : 0;
    const wp = walkPhaseRef.current;
    const crouchB = crouchBlendRef.current;

    const bobX = Math.cos(wp) * 0.011 * walkBob + Math.sin(t * 1.7) * 0.002;
    const bobY = Math.abs(Math.sin(wp)) * -0.013 * walkBob + Math.cos(t * 2.1) * 0.002;

    // 3.0s Revolver Reload Choreography (tilt sideways -> swing cylinder open -> load 6 shells -> snap shut)
    let relRoll = 0;
    let relPitch = 0;
    let relY = 0;
    let cylSwing = 0;
    let extraCylSpin = 0;

    if (reloadP > 0 && reloadP < 1) {
      if (reloadP < 0.16) {
        const u = reloadP / 0.16;
        relRoll = -u * 0.62;
        relPitch = u * 0.22;
        relY = -u * 0.025;
        cylSwing = u;
      } else if (reloadP < 0.72) {
        const u = (reloadP - 0.16) / 0.56;
        relRoll = -0.62 + Math.sin(t * 7) * 0.04;
        relPitch = 0.22 + Math.sin(u * Math.PI * 6) * 0.035;
        relY = -0.028;
        cylSwing = 1;
        extraCylSpin = u * Math.PI * 4;
      } else if (reloadP < 0.88) {
        const u = (reloadP - 0.72) / 0.16;
        relRoll = -0.62 * (1 - u);
        relPitch = 0.22 * (1 - u) + Math.sin(u * Math.PI) * 0.08;
        relY = -0.028 * (1 - u);
        cylSwing = 1 - u;
      } else {
        const u = (reloadP - 0.88) / 0.12;
        relRoll = 0.08 * Math.sin(u * Math.PI);
        relPitch = 0;
      }
    }

    pivot.position.set(
      0.19 - crouchB * 0.025 + bobX,
      -0.175 - crouchB * 0.01 + bobY + relY - recoil * 0.015,
      -0.41 + recoil * 0.08
    );
    pivot.rotation.set(
      0.01 + recoil * 0.38 + relPitch,
      -0.035,
      relRoll - crouchB * 0.08 + recoil * 0.06
    );

    if (cylinderSwingRef.current) {
      cylinderSwingRef.current.position.x = -cylSwing * 0.058;
      cylinderSwingRef.current.position.y = 0.015 - cylSwing * 0.012;
      cylinderSwingRef.current.rotation.z = cylSwing * 0.95;
    }

    smoothCylAngleRef.current = THREE.MathUtils.lerp(
      smoothCylAngleRef.current,
      cylinderAngleRef.current + extraCylSpin,
      Math.min(1, dt * 18)
    );
    if (cylinderSpinRef.current) {
      cylinderSpinRef.current.rotation.z = smoothCylAngleRef.current;
    }

    if (hammerRef.current) {
      hammerRef.current.rotation.x = -0.15 - recoil * 0.65;
    }

    const nowMs = performance.now();
    const showFlash = nowMs < muzzleFlashUntilRef.current;
    if (flashRef.current) {
      flashRef.current.visible = showFlash;
      if (showFlash) {
        flashRef.current.rotation.z = t * 55;
        const s = 0.95 + Math.random() * 0.45;
        flashRef.current.scale.set(s, s, s);
      }
    }
  });

  return (
    <group ref={rootRef}>
      <group ref={gunPivotRef} position={[0.19, -0.175, -0.41]}>
        {/* Sculpted Chrome-Steel Revolver Frame */}
        <mesh position={[0, 0.008, -0.02]} renderOrder={50}>
          <boxGeometry args={[0.036, 0.068, 0.145]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.22} metalness={0.92} {...OPAQUE_STENCIL_PROPS} />
        </mesh>
        {/* Top Strap Bridge over Cylinder */}
        <mesh position={[0, 0.046, -0.045]} renderOrder={50}>
          <boxGeometry args={[0.028, 0.012, 0.12]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.2} metalness={0.94} {...OPAQUE_STENCIL_PROPS} />
        </mesh>
        {/* Heavy Ribbed Octagonal Revolver Barrel */}
        <mesh position={[0, 0.028, -0.195]} rotation={[Math.PI / 2, 0, 0]} renderOrder={50}>
          <cylinderGeometry args={[0.016, 0.018, 0.22, 8]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.18} metalness={0.95} {...OPAQUE_STENCIL_PROPS} />
        </mesh>
        {/* Under-Barrel Ejector Shroud */}
        <mesh position={[0, 0.008, -0.175]} renderOrder={50}>
          <boxGeometry args={[0.022, 0.022, 0.18]} />
          <meshStandardMaterial color="#64748b" roughness={0.28} metalness={0.88} {...OPAQUE_STENCIL_PROPS} />
        </mesh>
        {/* Ventilated Top Rib + Glowing Fiber-Optic Front Sight */}
        <mesh position={[0, 0.047, -0.19]} renderOrder={50}>
          <boxGeometry args={[0.014, 0.01, 0.21]} />
          <meshStandardMaterial color="#334155" roughness={0.32} metalness={0.85} {...OPAQUE_STENCIL_PROPS} />
        </mesh>
        <mesh position={[0, 0.058, -0.29]} renderOrder={50}>
          <boxGeometry args={[0.008, 0.016, 0.018]} />
          <meshStandardMaterial
            color="#f97316"
            emissive="#fb923c"
            emissiveIntensity={0.85}
            roughness={0.2}
            {...OPAQUE_STENCIL_PROPS}
          />
        </mesh>
        {/* Rear Sight Notch */}
        <mesh position={[0, 0.056, 0.032]} renderOrder={50}>
          <boxGeometry args={[0.024, 0.01, 0.014]} />
          <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.85} {...OPAQUE_STENCIL_PROPS} />
        </mesh>

        {/* Swing-Out 6-Chamber Revolving Cylinder */}
        <group ref={cylinderSwingRef} position={[0, 0.015, -0.05]}>
          <group ref={cylinderSpinRef}>
            <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={50}>
              <cylinderGeometry args={[0.033, 0.033, 0.086, 18]} />
              <meshStandardMaterial color="#94a3b8" roughness={0.24} metalness={0.92} {...OPAQUE_STENCIL_PROPS} />
            </mesh>
            {/* 6 Brass Cartridge Rims visible at rear of cylinder */}
            {chamberAngles.map((ang, idx) => (
              <mesh
                key={idx}
                position={[Math.cos(ang) * 0.019, Math.sin(ang) * 0.019, 0.044]}
                rotation={[Math.PI / 2, 0, 0]}
                renderOrder={50}
              >
                <cylinderGeometry args={[0.0065, 0.0065, 0.006, 8]} />
                <meshStandardMaterial color="#eab308" roughness={0.28} metalness={0.88} {...OPAQUE_STENCIL_PROPS} />
              </mesh>
            ))}
          </group>
        </group>

        {/* Animated Hammer */}
        <mesh ref={hammerRef} position={[0, 0.044, 0.055]} rotation={[-0.15, 0, 0]} renderOrder={50}>
          <boxGeometry args={[0.012, 0.034, 0.024]} />
          <meshStandardMaterial color="#475569" roughness={0.25} metalness={0.9} {...OPAQUE_STENCIL_PROPS} />
        </mesh>

        {/* Trigger Guard & Trigger */}
        <mesh position={[0, -0.034, -0.01]} renderOrder={50}>
          <torusGeometry args={[0.024, 0.0045, 6, 14]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.25} metalness={0.9} {...OPAQUE_STENCIL_PROPS} />
        </mesh>

        {/* Walnut Wood Revolver Grip + Team Medallion */}
        <mesh position={[0, -0.068, 0.055]} rotation={[-0.36, 0, 0]} renderOrder={50}>
          <boxGeometry args={[0.038, 0.115, 0.052]} />
          <meshStandardMaterial color="#78350f" roughness={0.58} metalness={0.12} {...OPAQUE_STENCIL_PROPS} />
        </mesh>
        <mesh position={[-0.02, -0.062, 0.056]} rotation={[-0.36, 0, 0]} renderOrder={50}>
          <boxGeometry args={[0.004, 0.024, 0.024]} />
          <meshStandardMaterial
            color={teamColor}
            emissive={teamColor}
            emissiveIntensity={0.45}
            roughness={0.3}
            {...OPAQUE_STENCIL_PROPS}
          />
        </mesh>

        {/* Gloved Right Grip Hand & Tactical Wrist */}
        <mesh position={[0.006, -0.072, 0.062]} renderOrder={50}>
          <boxGeometry args={[0.052, 0.06, 0.064]} />
          <meshStandardMaterial color="#292524" roughness={0.82} {...OPAQUE_STENCIL_PROPS} />
        </mesh>
        <mesh position={[0.045, -0.14, 0.16]} rotation={[0.55, -0.25, 0.15]} renderOrder={50}>
          <cylinderGeometry args={[0.034, 0.04, 0.2, 10]} />
          <meshStandardMaterial color={teamColor} roughness={0.7} {...OPAQUE_STENCIL_PROPS} />
        </mesh>

        {/* Muzzle Flash Starburst (no dynamic pointLight so Three.js never recompiles shaders mid-fight!) */}
        <group ref={flashRef} position={[0, 0.028, -0.34]} visible={false}>
          <mesh renderOrder={53}>
            <planeGeometry args={[0.26, 0.068]} />
            <meshBasicMaterial
              color="#fef08a"
              transparent
              opacity={0.95}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 3]} renderOrder={53}>
            <planeGeometry args={[0.24, 0.06]} />
            <meshBasicMaterial
              color="#fb923c"
              transparent
              opacity={0.92}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <mesh rotation={[0, 0, -Math.PI / 3]} renderOrder={53}>
            <planeGeometry args={[0.24, 0.06]} />
            <meshBasicMaterial
              color="#fde047"
              transparent
              opacity={0.92}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/**
 * Miniature Toy Soldier 3D Figurine rendered on top of the Jenga tower (scaled 0.58x):
 * Supports animated walking legs, tactical crouching, pitch-tracking 6-shot Revolver, and rift drop-in!
 */
function MiniatureSoldierMesh({
  playerId,
  name,
  teamColor,
  helmetColor,
  xrayColor,
  showXrayThroughWalls,
  fightersMapRef,
  isDefeated,
  visible,
  dropOffsetYRef,
  scaleMultRef,
  showSpectatorName,
  damagePopup,
}: {
  playerId: string;
  name: string;
  teamColor: string;
  helmetColor: string;
  xrayColor: string;
  showXrayThroughWalls: boolean;
  fightersMapRef: React.MutableRefObject<Map<string, SoldierRuntime>>;
  isDefeated: boolean;
  visible: boolean;
  dropOffsetYRef: React.MutableRefObject<number>;
  scaleMultRef: React.MutableRefObject<number>;
  showSpectatorName: boolean;
  damagePopup: FloatingDamageState | null;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const bodyTiltRef = useRef<THREE.Group>(null);
  const upperBodyRef = useRef<THREE.Group>(null);
  const aimPivotRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const muzzleFlashRef = useRef<THREE.Mesh>(null);

  // Stencil-masked X-ray silhouette material: ONLY draws where occluded behind Jenga blocks
  // (GreaterDepth + NotEqual stencilRef=1), with zero self-overlap seams or bleed over visible parts!
  const xrayMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: xrayColor,
        transparent: true,
        opacity: 0.72,
        depthTest: true,
        depthFunc: THREE.GreaterDepth,
        depthWrite: false,
        stencilWrite: true,
        stencilRef: 1,
        stencilFunc: THREE.NotEqualStencilFunc,
        stencilZPass: THREE.ReplaceStencilOp,
        stencilFail: THREE.KeepStencilOp,
        stencilZFail: THREE.KeepStencilOp,
        toneMapped: false,
      }),
    [xrayColor]
  );

  useEffect(() => {
    return () => {
      xrayMaterial.dispose();
    };
  }, [xrayMaterial]);

  useFrame(({ clock }) => {
    const rt = fightersMapRef.current.get(playerId);
    if (!rt) {
      if (rootRef.current) rootRef.current.visible = false;
      return;
    }
    const fallen = isDefeated || rt.eliminated || rt.hp <= 0;
    if (rootRef.current) {
      rootRef.current.visible = visible;
      rootRef.current.position.set(rt.pos.x, rt.pos.y + dropOffsetYRef.current, rt.pos.z);
      rootRef.current.rotation.y = rt.yaw + Math.PI;
      const sm = Math.max(0.02, scaleMultRef.current);
      rootRef.current.scale.setScalar(sm);
    }
    if (!visible) return;

    if (showXrayThroughWalls) {
      xrayMaterial.opacity = fallen ? 0 : 0.65 + Math.sin(clock.elapsedTime * 5.2) * 0.1;
    }

    const crouchAmt = rt.crouchBlend;
    if (bodyTiltRef.current) {
      const targetFall = fallen ? -Math.PI / 2 : 0;
      bodyTiltRef.current.rotation.x = THREE.MathUtils.lerp(
        bodyTiltRef.current.rotation.x,
        targetFall,
        0.16
      );
    }
    if (upperBodyRef.current) {
      upperBodyRef.current.position.y = -crouchAmt * 0.26;
    }
    if (aimPivotRef.current) {
      aimPivotRef.current.rotation.x = -rt.pitch;
    }
    const stride = rt.walking && !fallen ? Math.sin(clock.elapsedTime * 13) * 0.52 : 0;
    if (leftLegRef.current) {
      leftLegRef.current.position.y = 0.36 - crouchAmt * 0.14;
      leftLegRef.current.rotation.x = THREE.MathUtils.lerp(
        leftLegRef.current.rotation.x,
        stride + crouchAmt * 0.52,
        0.25
      );
    }
    if (rightLegRef.current) {
      rightLegRef.current.position.y = 0.36 - crouchAmt * 0.14;
      rightLegRef.current.rotation.x = THREE.MathUtils.lerp(
        rightLegRef.current.rotation.x,
        -stride - crouchAmt * 0.42,
        0.25
      );
    }
    if (muzzleFlashRef.current) {
      const show = performance.now() - rt.lastShotAt < 75;
      muzzleFlashRef.current.visible = show;
      if (show) {
        muzzleFlashRef.current.rotation.z = clock.elapsedTime * 50;
      }
    }
  });

  const nowMs = performance.now();
  const showDmg = Boolean(visible && damagePopup && nowMs - damagePopup.lastHitAt < 1550);

  return (
    <group ref={rootRef} visible={visible}>
      <group ref={bodyTiltRef} scale={[SOLDIER_SCALE, SOLDIER_SCALE, SOLDIER_SCALE]}>
        {/* Miniature Toy Soldier Base Ring */}
        <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <ringGeometry args={[0.17, 0.25, 20]} />
          <meshBasicMaterial
            color={teamColor}
            transparent
            opacity={0.55}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>

        {/* Left Leg + Combat Boot */}
        <group ref={leftLegRef} position={[-0.085, 0.36, 0]}>
          <mesh position={[0, -0.14, 0]} castShadow raycast={() => null}>
            <capsuleGeometry args={[0.055, 0.17, 6, 8]} />
            <meshStandardMaterial color="#334155" roughness={0.7} {...OPAQUE_STENCIL_PROPS} />
          </mesh>
          <mesh position={[0, -0.31, 0.03]} castShadow raycast={() => null}>
            <boxGeometry args={[0.1, 0.085, 0.16]} />
            <meshStandardMaterial color="#1c1917" roughness={0.8} {...OPAQUE_STENCIL_PROPS} />
          </mesh>
          {showXrayThroughWalls && (
            <>
              <mesh position={[0, -0.14, 0]} renderOrder={40} material={xrayMaterial} raycast={() => null}>
                <capsuleGeometry args={[0.06, 0.17, 6, 8]} />
              </mesh>
              <mesh position={[0, -0.31, 0.03]} renderOrder={40} material={xrayMaterial} raycast={() => null}>
                <boxGeometry args={[0.106, 0.09, 0.166]} />
              </mesh>
            </>
          )}
        </group>

        {/* Right Leg + Combat Boot */}
        <group ref={rightLegRef} position={[0.085, 0.36, 0]}>
          <mesh position={[0, -0.14, 0]} castShadow raycast={() => null}>
            <capsuleGeometry args={[0.055, 0.17, 6, 8]} />
            <meshStandardMaterial color="#334155" roughness={0.7} {...OPAQUE_STENCIL_PROPS} />
          </mesh>
          <mesh position={[0, -0.31, 0.03]} castShadow raycast={() => null}>
            <boxGeometry args={[0.1, 0.085, 0.16]} />
            <meshStandardMaterial color="#1c1917" roughness={0.8} {...OPAQUE_STENCIL_PROPS} />
          </mesh>
          {showXrayThroughWalls && (
            <>
              <mesh position={[0, -0.14, 0]} renderOrder={40} material={xrayMaterial} raycast={() => null}>
                <capsuleGeometry args={[0.06, 0.17, 6, 8]} />
              </mesh>
              <mesh position={[0, -0.31, 0.03]} renderOrder={40} material={xrayMaterial} raycast={() => null}>
                <boxGeometry args={[0.106, 0.09, 0.166]} />
              </mesh>
            </>
          )}
        </group>

        {/* Upper Body (lowers smoothly when crouching!) */}
        <group ref={upperBodyRef}>
          <mesh position={[0, 0.56, 0]} castShadow raycast={() => null}>
            <boxGeometry args={[0.32, 0.36, 0.2]} />
            <meshStandardMaterial color={teamColor} roughness={0.58} metalness={0.18} {...OPAQUE_STENCIL_PROPS} />
          </mesh>
          <mesh position={[0, 0.57, 0.095]} castShadow raycast={() => null}>
            <boxGeometry args={[0.25, 0.25, 0.05]} />
            <meshStandardMaterial color="#1f2937" roughness={0.68} {...OPAQUE_STENCIL_PROPS} />
          </mesh>
          <mesh position={[0, 0.57, -0.12]} castShadow raycast={() => null}>
            <boxGeometry args={[0.22, 0.26, 0.09]} />
            <meshStandardMaterial color="#27272a" roughness={0.72} {...OPAQUE_STENCIL_PROPS} />
          </mesh>

          {/* Head & Combat Helmet */}
          <mesh position={[0, 0.86, 0]} castShadow raycast={() => null}>
            <sphereGeometry args={[0.135, 14, 12]} />
            <meshStandardMaterial color="#f5cba7" roughness={0.6} {...OPAQUE_STENCIL_PROPS} />
          </mesh>
          <mesh position={[0, 0.87, 0.11]} raycast={() => null}>
            <boxGeometry args={[0.19, 0.065, 0.065]} />
            <meshStandardMaterial
              color="#0f172a"
              emissive={teamColor}
              emissiveIntensity={0.45}
              roughness={0.15}
              metalness={0.85}
              {...OPAQUE_STENCIL_PROPS}
            />
          </mesh>
          <mesh position={[0, 0.915, -0.005]} castShadow raycast={() => null}>
            <sphereGeometry args={[0.162, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
            <meshStandardMaterial color={helmetColor} roughness={0.45} metalness={0.25} {...OPAQUE_STENCIL_PROPS} />
          </mesh>
          <mesh position={[0, 0.91, 0.04]} rotation={[0.12, 0, 0]} raycast={() => null}>
            <cylinderGeometry args={[0.166, 0.172, 0.035, 16]} />
            <meshStandardMaterial color={helmetColor} roughness={0.48} metalness={0.22} {...OPAQUE_STENCIL_PROPS} />
          </mesh>

          {showXrayThroughWalls && (
            <>
              <mesh position={[0, 0.56, 0]} renderOrder={40} material={xrayMaterial} raycast={() => null}>
                <boxGeometry args={[0.335, 0.375, 0.22]} />
              </mesh>
              <mesh position={[0, 0.57, -0.12]} renderOrder={40} material={xrayMaterial} raycast={() => null}>
                <boxGeometry args={[0.23, 0.27, 0.1]} />
              </mesh>
              <mesh position={[0, 0.86, 0]} renderOrder={40} material={xrayMaterial} raycast={() => null}>
                <sphereGeometry args={[0.145, 14, 12]} />
              </mesh>
              <mesh position={[0, 0.915, -0.005]} renderOrder={40} material={xrayMaterial} raycast={() => null}>
                <sphereGeometry args={[0.17, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6]} />
              </mesh>
            </>
          )}

          {/* Pitch-Tracking Arms + Miniature Chrome-and-Walnut 6-Shot Revolver */}
          <group ref={aimPivotRef} position={[0, 0.66, 0.05]}>
            <mesh position={[0.17, -0.01, 0.15]} rotation={[Math.PI / 2, 0, 0.12]} castShadow raycast={() => null}>
              <capsuleGeometry args={[0.048, 0.2, 6, 8]} />
              <meshStandardMaterial color={teamColor} roughness={0.62} {...OPAQUE_STENCIL_PROPS} />
            </mesh>
            <mesh position={[-0.1, -0.03, 0.18]} rotation={[Math.PI / 2, 0, -0.42]} castShadow raycast={() => null}>
              <capsuleGeometry args={[0.044, 0.18, 6, 8]} />
              <meshStandardMaterial color={teamColor} roughness={0.62} {...OPAQUE_STENCIL_PROPS} />
            </mesh>
            {/* Miniature 3D Revolver */}
            <group position={[0.12, 0.0, 0.28]}>
              <mesh castShadow raycast={() => null}>
                <boxGeometry args={[0.05, 0.07, 0.18]} />
                <meshStandardMaterial color="#cbd5e1" roughness={0.22} metalness={0.92} {...OPAQUE_STENCIL_PROPS} />
              </mesh>
              <mesh position={[0, 0.012, 0.16]} rotation={[Math.PI / 2, 0, 0]} castShadow raycast={() => null}>
                <cylinderGeometry args={[0.018, 0.02, 0.2, 8]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.2} metalness={0.95} {...OPAQUE_STENCIL_PROPS} />
              </mesh>
              <mesh position={[0, 0.005, 0.02]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
                <cylinderGeometry args={[0.036, 0.036, 0.08, 12]} />
                <meshStandardMaterial color="#94a3b8" roughness={0.25} metalness={0.92} {...OPAQUE_STENCIL_PROPS} />
              </mesh>
              <mesh position={[0, -0.06, -0.05]} rotation={[0.35, 0, 0]} raycast={() => null}>
                <boxGeometry args={[0.042, 0.095, 0.052]} />
                <meshStandardMaterial color="#78350f" roughness={0.6} {...OPAQUE_STENCIL_PROPS} />
              </mesh>
              <mesh ref={muzzleFlashRef} position={[0, 0.012, 0.28]} visible={false} raycast={() => null}>
                <octahedronGeometry args={[0.12, 0]} />
                <meshBasicMaterial color="#fde047" transparent opacity={0.95} />
              </mesh>
              {showXrayThroughWalls && (
                <>
                  <mesh renderOrder={40} material={xrayMaterial} raycast={() => null}>
                    <boxGeometry args={[0.056, 0.076, 0.19]} />
                  </mesh>
                  <mesh position={[0, 0.012, 0.16]} rotation={[Math.PI / 2, 0, 0]} renderOrder={40} material={xrayMaterial} raycast={() => null}>
                    <cylinderGeometry args={[0.022, 0.024, 0.21, 8]} />
                  </mesh>
                </>
              )}
            </group>
            {showXrayThroughWalls && (
              <>
                <mesh position={[0.17, -0.01, 0.15]} rotation={[Math.PI / 2, 0, 0.12]} renderOrder={40} material={xrayMaterial} raycast={() => null}>
                  <capsuleGeometry args={[0.053, 0.2, 6, 8]} />
                </mesh>
                <mesh position={[-0.1, -0.03, 0.18]} rotation={[Math.PI / 2, 0, -0.42]} renderOrder={40} material={xrayMaterial} raycast={() => null}>
                  <capsuleGeometry args={[0.049, 0.18, 6, 8]} />
                </mesh>
              </>
            )}
          </group>
        </group>
      </group>

      {/* Spectator Nametag Only */}
      {visible && showSpectatorName && (
        <Html position={[0, 0.82, 0]} center distanceFactor={11} zIndexRange={[18, 0]}>
          <div className="pointer-events-none whitespace-nowrap rounded bg-stone-950/85 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-100 shadow">
            {name}
          </div>
        </Html>
      )}

      {/* Fortnite-Style Accumulating Damage Counter floating above the Hit Player */}
      {showDmg && damagePopup && (
        <Html
          key={`dmg-${damagePopup.seq}`}
          position={[0.12, 0.78, 0]}
          center
          distanceFactor={8.5}
          zIndexRange={[35, 0]}
        >
          <div className="pointer-events-none select-none text-center drop-shadow-[0_3px_6px_rgba(0,0,0,0.95)]">
            {damagePopup.isHeadshot && (
              <div className="text-[9px] font-black uppercase tracking-widest text-yellow-300">
                HEADSHOT!
              </div>
            )}
            <div
              className={`font-black leading-none tracking-tight ${
                damagePopup.isHeadshot
                  ? 'text-3xl text-yellow-300'
                  : 'text-2xl text-white'
              }`}
              style={{
                textShadow: damagePopup.isHeadshot
                  ? '0 0 12px rgba(250,204,21,0.9), 0 2px 0 #78350f'
                  : '0 0 10px rgba(56,189,248,0.65), 0 2px 0 #0c0a09',
              }}
            >
              {damagePopup.total}
            </div>
          </div>
        </Html>
      )}
    </group>
  );
}

/** Fast glowing 3D bullet tracer streak from muzzle to impact point. */
function BulletTracerMesh({ tracer }: { tracer: TracerVisual }) {
  const matRef = useRef<THREE.MeshBasicMaterial>(null);

  const { mid, quat, len } = useMemo(() => {
    const a = new THREE.Vector3(...tracer.origin);
    const b = new THREE.Vector3(...tracer.endPoint);
    const dir = b.clone().sub(a);
    const length = Math.max(0.05, dir.length());
    const midpoint = a.clone().add(b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.normalize()
    );
    return {
      mid: [midpoint.x, midpoint.y, midpoint.z] as Vec3,
      quat: [q.x, q.y, q.z, q.w] as [number, number, number, number],
      len: length,
    };
  }, [tracer.origin, tracer.endPoint]);

  useFrame(() => {
    if (!matRef.current) return;
    const age = performance.now() - tracer.createdAt;
    matRef.current.opacity = Math.max(0, 0.92 * (1 - age / 150));
  });

  return (
    <group position={mid} quaternion={quat}>
      <mesh raycast={() => null}>
        <cylinderGeometry args={[0.0085, 0.0085, len, 6]} />
        <meshBasicMaterial
          ref={matRef}
          color={tracer.isHeadshot ? '#facc15' : '#fef08a'}
          transparent
          opacity={0.92}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

export interface StandoffArena3DProps {
  standoff: StandoffState;
  blocks: BlockState[];
  liveBlockBodiesRef?: React.MutableRefObject<Map<number, RapierRigidBody>>;
  myPlayerId: string | null;
  isLocalMode: boolean;
  isBotHost?: boolean;
  botFighterIds?: readonly string[];
  botDifficulty?: BotDifficulty | null;
  mouseSensitivity?: number;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  incomingPoseRef: React.MutableRefObject<Map<string, StandoffPosePayload>>;
  incomingShotsRef: React.MutableRefObject<StandoffShotPayload[]>;
  incomingHitsRef: React.MutableRefObject<StandoffHitPayload[]>;
  incomingElimsRef?: React.MutableRefObject<StandoffElimPayload[]>;
  onSendPose: (pose: StandoffPosePayload) => void;
  onSendShot: (shot: StandoffShotPayload) => void;
  onSendHit: (hit: StandoffHitPayload) => void;
  onSendElim?: (elim: StandoffElimPayload) => void;
  onLocalSpectateChange?: (spectating: boolean) => void;
  onHudUpdate: (snapshot: StandoffHudSnapshot) => void;
  onStandoffResolve: (
    winnerId: string | null,
    loserId: string | null,
    reason: 'ELIMINATED' | 'FELL_OFF' | 'TIMEOUT'
  ) => void;
  onStandoffOutroDone: () => void;
  replayStandoffRef?: React.MutableRefObject<ReplayStandoffSnap | null>;
}

export function StandoffArena3D({
  standoff,
  blocks,
  liveBlockBodiesRef,
  myPlayerId,
  isLocalMode,
  isBotHost = false,
  botFighterIds,
  botDifficulty = null,
  mouseSensitivity = 1.0,
  controlsRef,
  incomingPoseRef,
  incomingShotsRef,
  incomingHitsRef,
  incomingElimsRef,
  onSendPose,
  onSendShot,
  onSendHit,
  onSendElim,
  onLocalSpectateChange,
  onHudUpdate,
  onStandoffResolve,
  onStandoffOutroDone,
  replayStandoffRef,
}: StandoffArena3DProps) {
  const { camera, gl } = useThree();

  // Normalized fighter roster (2 for classic 1v1, N for GunJenga Free-For-All)
  const fightersList = useMemo<StandoffFighter[]>(() => {
    if (standoff.fighters && standoff.fighters.length >= 2) {
      return standoff.fighters;
    }
    return [
      {
        playerId: standoff.challengerId,
        playerName: standoff.challengerName,
        spawn: standoff.challengerSpawn,
        color: '#22c55e',
        helmetColor: '#166534',
        xrayColor: '#22ffa8',
      },
      {
        playerId: standoff.opponentId,
        playerName: standoff.opponentName,
        spawn: standoff.opponentSpawn,
        color: '#ef4444',
        helmetColor: '#991b1b',
        xrayColor: '#ff2e55',
      },
    ];
  }, [standoff]);

  const myFighterMeta = useMemo(
    () => (myPlayerId ? fightersList.find((f) => f.playerId === myPlayerId) ?? null : null),
    [fightersList, myPlayerId]
  );
  const isParticipant = Boolean(myFighterMeta);
  const localRoleId = myFighterMeta ? myFighterMeta.playerId : null;
  const primaryOpponentMeta = useMemo(
    () => fightersList.find((f) => f.playerId !== localRoleId) ?? fightersList[1] ?? fightersList[0],
    [fightersList, localRoleId]
  );

  // Full-tower exact 3D OBB colliders for EVERY non-removed block in the tower.
  // Never call Rapier WASM inside useMemo (React render); build pure-JS colliders first and
  // sync live Rapier transforms safely inside useEffect while <Physics paused={true}>!
  const allBlockCollidersRef = useRef<StandoffBlockCollider[]>([]);

  useMemo(() => {
    allBlockCollidersRef.current = buildStandoffBlockColliders(blocks, null);
  }, [blocks, standoff.id]);

  useEffect(() => {
    allBlockCollidersRef.current = buildStandoffBlockColliders(blocks, liveBlockBodiesRef?.current);
  }, [blocks, standoff.id, liveBlockBodiesRef]);

  const initialYawFor = (from: Vec3, to: Vec3) => Math.atan2(from[0] - to[0], from[2] - to[2]);

  const createInitialFighterMap = () => {
    const map = new Map<string, SoldierRuntime>();
    for (let i = 0; i < fightersList.length; i++) {
      const f = fightersList[i];
      const targetPos: Vec3 =
        fightersList.length === 2
          ? fightersList[1 - i].spawn
          : [0, f.spawn[1], 0];
      map.set(f.playerId, {
        pos: new THREE.Vector3(...f.spawn),
        velY: 0,
        yaw: initialYawFor(f.spawn, targetPos),
        pitch: 0,
        hp: STANDOFF_MAX_HP,
        ammo: STANDOFF_MAG_SIZE,
        reloading: false,
        reloadStartedAt: 0,
        walking: false,
        crouching: false,
        crouchBlend: 0,
        lastShotAt: 0,
        grounded: true,
        eliminated: false,
        botStrafeDir: i % 2 === 0 ? 1 : -1,
        botNextChangeAt: 0,
        botCrouchUntilAt: 0,
      });
    }
    return map;
  };

  const fightersMapRef = useRef<Map<string, SoldierRuntime>>(createInitialFighterMap());

  const overviewCamPos = useMemo<THREE.Vector3>(
    () => new THREE.Vector3(0, standoff.towerTopY + 7.4, 9.6),
    [standoff.towerTopY]
  );
  const overviewLookTarget = useMemo<THREE.Vector3>(
    () => new THREE.Vector3(0, standoff.towerTopY + 0.35, 0),
    [standoff.towerTopY]
  );
  // Personal sky rift placed directly in front of the panoramic overview camera
  const cameraRiftPos = useMemo<Vec3>(() => {
    const dir = overviewLookTarget.clone().sub(overviewCamPos).normalize();
    const p = overviewCamPos.clone().addScaledVector(dir, 3.6);
    return [p.x, p.y, p.z];
  }, [overviewCamPos, overviewLookTarget]);

  const savedCamPosRef = useRef<THREE.Vector3>(camera.position.clone());
  const savedTargetRef = useRef<THREE.Vector3>(
    controlsRef.current
      ? controlsRef.current.target.clone()
      : new THREE.Vector3(0, standoff.towerTopY * 0.5, 0)
  );
  const outroStartCamPosRef = useRef<THREE.Vector3 | null>(null);
  const outroStartCamQuatRef = useRef<THREE.Quaternion | null>(null);
  const mountedAtRef = useRef<number>(performance.now());
  const outroStartedPerfRef = useRef<number | null>(null);
  const outroDoneSentRef = useRef<boolean>(false);
  const resolvedSentRef = useRef<boolean>(false);
  const myEliminatedRef = useRef<boolean>(false);
  const botStandoffStatsRef = useRef<{
    activeStartedAt: number | null;
    shotsFired: number;
    shotsHit: number;
    headshots: number;
    damageDealt: number;
    damageTaken: number;
    crouchTimeSec: number;
    botFellOff: boolean;
  }>({
    activeStartedAt: null,
    shotsFired: 0,
    shotsHit: 0,
    headshots: 0,
    damageDealt: 0,
    damageTaken: 0,
    crouchTimeSec: 0,
    botFellOff: false,
  });

  const keysRef = useRef<Set<string>>(new Set());
  const mouseDownRef = useRef<boolean>(false);
  const pointerLockedRef = useRef<boolean>(false);
  const wasLockedRef = useRef<boolean>(false);
  const userUnlockedPointerRef = useRef<boolean>(false);
  const autoLockFiredCountdownRef = useRef<boolean>(false);
  const autoLockFiredActiveRef = useRef<boolean>(false);
  const mouseSensitivityRef = useRef<number>(mouseSensitivity);
  mouseSensitivityRef.current = mouseSensitivity;
  const recoilRef = useRef<number>(0);
  const cylinderAngleRef = useRef<number>(0);
  const walkPhaseRef = useRef<number>(0);
  const walkingRef = useRef<boolean>(false);
  const crouchBlendRef = useRef<number>(0);
  const reloadProgressRef = useRef<number>(0);
  const reloadStageFiredRef = useRef<number>(0);
  const muzzleFlashUntilRef = useRef<number>(0);
  const lastPoseSentRef = useRef<number>(0);
  const botLastPoseSentRef = useRef<Map<string, number>>(new Map());
  const botFighterIdSet = useMemo(
    () => new Set<string>(botFighterIds ?? []),
    [botFighterIds]
  );
  const lastHudSentRef = useRef<number>(0);
  const hitMarkerRef = useRef<{ isHeadshot: boolean; id: number } | null>(null);
  const damageFlashIdRef = useRef<number>(0);
  const localPhaseRef = useRef<'INTRO' | 'COUNTDOWN' | 'ACTIVE' | 'OUTRO'>('INTRO');
  const lastCountdownBeepRef = useRef<number | null>(null);
  const goBeepPlayedRef = useRef<boolean>(false);
  const soldierRiftSfxPlayedRef = useRef<boolean>(false);
  const camRiftSfxPlayedRef = useRef<boolean>(false);
  const outroBodyRiftSfxPlayedRef = useRef<boolean>(false);
  const outroCamRiftSfxPlayedRef = useRef<boolean>(false);
  const outroWinnerStaysFpRef = useRef<boolean>(false);
  const outroExitDiveStartPosRef = useRef<THREE.Vector3 | null>(null);
  const outroExitCamRiftPosRef = useRef<THREE.Vector3 | null>(null);
  const dropOffsetYRef = useRef<number>(1.35);
  const soldierScaleMultRef = useRef<number>(1);

  const [soldierRiftsOpen, setSoldierRiftsOpen] = useState(false);
  const [soldiersVisible, setSoldiersVisible] = useState(false);
  const [camRiftOpen, setCamRiftOpen] = useState(false);
  const [inFirstPerson, setInFirstPerson] = useState(false);
  const [myEliminated, setMyEliminated] = useState(false);
  const [exitBodyRifts, setExitBodyRifts] = useState<Array<{ id: string; pos: Vec3 }>>([]);
  const [exitBodyRiftsOpen, setExitBodyRiftsOpen] = useState(false);
  const [exitCamRiftPos, setExitCamRiftPos] = useState<Vec3 | null>(null);
  const [exitCamRiftOpen, setExitCamRiftOpen] = useState(false);

  const soldierRiftsOpenRef = useRef(false);
  const soldiersVisibleRef = useRef(false);
  const camRiftOpenRef = useRef(false);
  const inFirstPersonRef = useRef(false);
  const exitBodyRiftsOpenRef = useRef(false);
  const exitCamRiftOpenRef = useRef(false);

  const setSoldierRiftsOpenSafe = (v: boolean) => {
    if (soldierRiftsOpenRef.current !== v) {
      soldierRiftsOpenRef.current = v;
      setSoldierRiftsOpen(v);
    }
  };
  const setSoldiersVisibleSafe = (v: boolean) => {
    if (soldiersVisibleRef.current !== v) {
      soldiersVisibleRef.current = v;
      setSoldiersVisible(v);
    }
  };
  const setCamRiftOpenSafe = (v: boolean) => {
    if (camRiftOpenRef.current !== v) {
      camRiftOpenRef.current = v;
      setCamRiftOpen(v);
    }
  };
  const setInFirstPersonSafe = (v: boolean) => {
    if (inFirstPersonRef.current !== v) {
      inFirstPersonRef.current = v;
      setInFirstPerson(v);
    }
  };
  const setExitBodyRiftsOpenSafe = (v: boolean) => {
    if (exitBodyRiftsOpenRef.current !== v) {
      exitBodyRiftsOpenRef.current = v;
      setExitBodyRiftsOpen(v);
    }
  };
  const setExitCamRiftOpenSafe = (v: boolean) => {
    if (exitCamRiftOpenRef.current !== v) {
      exitCamRiftOpenRef.current = v;
      setExitCamRiftOpen(v);
    }
  };

  /** Immediately locks mouse pointer (uses Electron userGesture IPC when available so zero click is required!). */
  const requestStandoffPointerLock = () => {
    if (!isParticipant || myEliminatedRef.current || localPhaseRef.current === 'OUTRO') return;
    if (document.pointerLockElement === gl.domElement) {
      pointerLockedRef.current = true;
      wasLockedRef.current = true;
      return;
    }
    if (typeof window !== 'undefined' && window.jengaUpdater?.requestPointerLock) {
      void window.jengaUpdater.requestPointerLock();
    } else {
      try {
        const res = gl.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Browser blocked programmatic pointer lock without gesture
          });
        }
      } catch {
        // ignore
      }
    }
  };

  const [tracers, setTracers] = useState<TracerVisual[]>([]);
  const [damageByPlayer, setDamageByPlayer] = useState<Record<string, FloatingDamageState>>({});
  const damageMapRef = useRef<Record<string, FloatingDamageState>>({});
  const tracerIdRef = useRef<number>(1);

  useEffect(() => {
    mountedAtRef.current = performance.now();
    outroStartedPerfRef.current = null;
    outroStartCamPosRef.current = null;
    outroStartCamQuatRef.current = null;
    outroDoneSentRef.current = false;
    resolvedSentRef.current = false;
    myEliminatedRef.current = false;
    localPhaseRef.current = 'INTRO';
    lastCountdownBeepRef.current = null;
    goBeepPlayedRef.current = false;
    soldierRiftSfxPlayedRef.current = false;
    camRiftSfxPlayedRef.current = false;
    outroBodyRiftSfxPlayedRef.current = false;
    outroCamRiftSfxPlayedRef.current = false;
    outroWinnerStaysFpRef.current = false;
    outroExitDiveStartPosRef.current = null;
    outroExitCamRiftPosRef.current = null;
    wasLockedRef.current = false;
    userUnlockedPointerRef.current = false;
    autoLockFiredCountdownRef.current = false;
    autoLockFiredActiveRef.current = false;
    dropOffsetYRef.current = 1.35;
    soldierScaleMultRef.current = 1;
    cylinderAngleRef.current = 0;
    setSoldierRiftsOpenSafe(false);
    setSoldiersVisibleSafe(false);
    setCamRiftOpenSafe(false);
    setExitBodyRiftsOpenSafe(false);
    setExitCamRiftOpenSafe(false);
    setExitBodyRifts([]);
    setExitCamRiftPos(null);
    setInFirstPersonSafe(false);
    setMyEliminated(false);
    onLocalSpectateChange?.(false);

    savedCamPosRef.current.copy(camera.position);
    if (controlsRef.current) {
      savedTargetRef.current.copy(controlsRef.current.target);
    }
    fightersMapRef.current = createInitialFighterMap();
    damageMapRef.current = {};
    setDamageByPlayer({});
    setTracers([]);

    // Auto-lock pointer right away on Standoff mount so players don't need to click!
    if (isParticipant) {
      requestStandoffPointerLock();
    }
  }, [standoff.id]);

  useEffect(() => {
    if (standoff.phase === 'OUTRO') {
      localPhaseRef.current = 'OUTRO';
      outroStartedPerfRef.current = performance.now();
      outroStartCamPosRef.current = camera.position.clone();
      outroStartCamQuatRef.current = camera.quaternion.clone();
      outroBodyRiftSfxPlayedRef.current = false;
      outroCamRiftSfxPlayedRef.current = false;
      outroExitDiveStartPosRef.current = null;
      outroExitCamRiftPosRef.current = null;
      mouseDownRef.current = false;
      setSoldierRiftsOpenSafe(false);
      setCamRiftOpenSafe(false);
      onLocalSpectateChange?.(false);

      // Winner (or any alive participant on a 60s TIMEOUT draw) stays in 1st-person to watch bodies rift away & dive into their own exit Rift!
      const winnerStaysFp = Boolean(
        isParticipant &&
          !myEliminatedRef.current &&
          localRoleId &&
          (standoff.winnerId === localRoleId || standoff.reason === 'TIMEOUT')
      );
      outroWinnerStaysFpRef.current = winnerStaysFp;
      if (!winnerStaysFp) {
        setInFirstPersonSafe(false);
        if (isParticipant && document.pointerLockElement === gl.domElement) {
          try {
            document.exitPointerLock();
          } catch {
            // ignore
          }
        }
      }

      // Snapshot actual live body positions so Exit Rifts open right above every soldier body!
      const bodyRifts: Array<{ id: string; pos: Vec3 }> = [];
      for (const f of fightersList) {
        if (winnerStaysFp && f.playerId === localRoleId) continue;
        const rt = fightersMapRef.current.get(f.playerId);
        if (!rt) continue;
        bodyRifts.push({
          id: f.playerId,
          pos: [rt.pos.x, rt.pos.y + 1.35, rt.pos.z],
        });
      }
      setExitBodyRifts(bodyRifts);

      if (isParticipant && standoff.winnerId) {
        soundEngine.playStandoffOutcome(standoff.winnerId === myPlayerId);
      }
    }
  }, [standoff.phase, standoff.winnerId, isParticipant, localRoleId, myPlayerId, fightersList, camera, gl.domElement]);

  // FPS Input Listeners (WASD, Space, Ctrl/C/Shift Crouch, R Reload, Pointer Lock mouse look, LMB Fire)
  useEffect(() => {
    if (!isParticipant || !localRoleId) return;
    const canvas = gl.domElement;

    const startReload = () => {
      if (myEliminatedRef.current) return;
      const myRt = fightersMapRef.current.get(localRoleId);
      if (
        !myRt ||
        localPhaseRef.current !== 'ACTIVE' ||
        myRt.reloading ||
        myRt.ammo >= STANDOFF_MAG_SIZE ||
        myRt.hp <= 0 ||
        myRt.eliminated
      ) {
        return;
      }
      myRt.reloading = true;
      myRt.reloadStartedAt = performance.now();
      reloadStageFiredRef.current = 1;
      soundEngine.playStandoffReload('MAG_OUT');
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (myEliminatedRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const key = e.key.toLowerCase();
      keysRef.current.add(key);
      if (key === ' ') {
        e.preventDefault();
        const myRt = fightersMapRef.current.get(localRoleId);
        if (myRt && localPhaseRef.current === 'ACTIVE' && myRt.grounded && myRt.hp > 0 && !myRt.eliminated) {
          myRt.velY = JUMP_VELOCITY;
          myRt.grounded = false;
        }
      } else if (key === 'r') {
        e.preventDefault();
        startReload();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    const onMouseMove = (e: MouseEvent) => {
      if (myEliminatedRef.current) return;
      const inWinnerOutroLook =
        localPhaseRef.current === 'OUTRO' &&
        outroWinnerStaysFpRef.current &&
        inFirstPersonRef.current &&
        !outroExitDiveStartPosRef.current;
      if (
        localPhaseRef.current !== 'ACTIVE' &&
        localPhaseRef.current !== 'COUNTDOWN' &&
        !inWinnerOutroLook
      ) {
        return;
      }
      const locked = document.pointerLockElement === canvas;
      if (!locked && (e.buttons & 2) === 0) return;
      const myRt = fightersMapRef.current.get(localRoleId);
      if (!myRt || myRt.eliminated) return;
      const sensitivity = 0.0022 * Math.max(0.15, Math.min(4, mouseSensitivityRef.current));
      myRt.yaw -= e.movementX * sensitivity;
      myRt.pitch = THREE.MathUtils.clamp(
        myRt.pitch - e.movementY * sensitivity,
        -1.22,
        1.22
      );
    };

    const onMouseDown = (e: MouseEvent) => {
      if (myEliminatedRef.current || localPhaseRef.current === 'OUTRO') return;
      if (e.button === 0) {
        userUnlockedPointerRef.current = false;
        if (document.pointerLockElement !== canvas) {
          requestStandoffPointerLock();
        }
        mouseDownRef.current = true;
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        mouseDownRef.current = false;
      }
    };

    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === canvas;
      if (locked) {
        wasLockedRef.current = true;
        userUnlockedPointerRef.current = false;
      } else if (
        wasLockedRef.current &&
        localPhaseRef.current !== 'OUTRO' &&
        !myEliminatedRef.current
      ) {
        userUnlockedPointerRef.current = true;
      }
      pointerLockedRef.current = locked;
    };

    const onBlur = () => {
      keysRef.current.clear();
      mouseDownRef.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('blur', onBlur);
      if (document.pointerLockElement === canvas) {
        try {
          document.exitPointerLock();
        } catch {
          // ignore
        }
      }
    };
  }, [isParticipant, localRoleId, gl.domElement]);

  const recordDamagePopup = (
    targetId: string,
    damage: number,
    isHeadshot: boolean,
    anchorPos: Vec3
  ) => {
    const now = performance.now();
    const prev = damageMapRef.current[targetId];
    const withinCombo = prev && now - prev.lastHitAt < 1500;
    const next: FloatingDamageState = {
      total: (withinCombo ? prev.total : 0) + damage,
      lastHitAt: now,
      isHeadshot,
      seq: (prev?.seq ?? 0) + 1,
      anchorPos,
    };
    damageMapRef.current = { ...damageMapRef.current, [targetId]: next };
    setDamageByPlayer({ ...damageMapRef.current });
  };

  const pushTracer = (origin: Vec3, endPoint: Vec3, isHeadshot: boolean) => {
    const now = performance.now();
    const tObj: TracerVisual = {
      id: tracerIdRef.current++,
      origin,
      endPoint,
      createdAt: now,
      isHeadshot,
    };
    setTracers((prev) => [...prev.filter((tr) => now - tr.createdAt < 180), tObj].slice(-24));
  };

  /** Marks a fighter eliminated; in multi-player FFA transitions early-eliminated local players into free Spectator Mode until 1 survivor remains. */
  const markFighterEliminated = (
    victimId: string,
    killerId: string | null,
    reason: 'ELIMINATED' | 'FELL_OFF',
    broadcast = true
  ) => {
    const victimRt = fightersMapRef.current.get(victimId);
    if (!victimRt) return;
    const wasAlreadyEliminated = victimRt.eliminated;
    victimRt.eliminated = true;
    victimRt.hp = 0;

    if (!wasAlreadyEliminated && broadcast && !isLocalMode && onSendElim) {
      onSendElim({
        standoffId: standoff.id,
        playerId: victimId,
        killerId,
        reason,
        ts: performance.now(),
      });
    }

    const aliveFighters = fightersList.filter((f) => {
      const rt = fightersMapRef.current.get(f.playerId);
      return rt && !rt.eliminated && rt.hp > 0;
    });

    if (aliveFighters.length <= 1 && !resolvedSentRef.current) {
      const winnerId =
        aliveFighters[0]?.playerId ??
        (killerId && killerId !== victimId ? killerId : null) ??
        fightersList.find((f) => f.playerId !== victimId)?.playerId ??
        fightersList[0].playerId;
      resolvedSentRef.current = true;

      // Record Standoff combat telemetry ONLY for genuine Human-vs-Bot duels (never sum two bots fighting each other!)
      const hasBotFighter = isLocalMode
        ? fightersList.some((f) => f.playerId !== localRoleId)
        : fightersList.some((f) => botFighterIdSet.has(f.playerId));
      const hasHumanFighter = isLocalMode
        ? fightersList.some((f) => f.playerId === localRoleId)
        : fightersList.some((f) => !botFighterIdSet.has(f.playerId));
      if (hasBotFighter && hasHumanFighter && (isLocalMode || isBotHost)) {
        const st = botStandoffStatsRef.current;
        const durationMs = st.activeStartedAt
          ? Math.max(400, Math.round(performance.now() - st.activeStartedAt))
          : 1000;
        const botWon = isLocalMode
          ? winnerId !== localRoleId
          : botFighterIdSet.has(winnerId);
        observeAdaptiveStandoffResult(botWon);
        recordStandoffTelemetry({
          difficulty: botDifficulty ?? 'NORMAL',
          isFreeForAll: fightersList.length > 2,
          fighterCount: fightersList.length,
          botWon,
          reason,
          botFellOff:
            st.botFellOff ||
            (reason === 'FELL_OFF' &&
              (isLocalMode ? victimId !== localRoleId : botFighterIdSet.has(victimId))),
          shotsFired: st.shotsFired,
          shotsHit: st.shotsHit,
          headshots: st.headshots,
          damageDealt: st.damageDealt,
          damageTaken: st.damageTaken,
          crouchTimeSec: Number(st.crouchTimeSec.toFixed(2)),
          duelDurationMs: durationMs,
        });
      }

      onStandoffResolve(winnerId, victimId, reason);
      return;
    }

    // More than 1 survivor remains in FFA -> drop early-eliminated local player smoothly into free Spectator Mode!
    if (victimId === localRoleId && !myEliminatedRef.current) {
      myEliminatedRef.current = true;
      setMyEliminated(true);
      setInFirstPersonSafe(false);
      mouseDownRef.current = false;
      keysRef.current.clear();
      if (document.pointerLockElement === gl.domElement) {
        try {
          document.exitPointerLock();
        } catch {
          // ignore
        }
      }
      camera.position.copy(overviewCamPos);
      camera.lookAt(overviewLookTarget);
      if (controlsRef.current) {
        controlsRef.current.target.copy(overviewLookTarget);
        controlsRef.current.update();
      }
      onLocalSpectateChange?.(true);
      soundEngine.playStandoffOutcome(false);
    }
  };

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const now = performance.now();

    // 1. Advance local phase: INTRO -> COUNTDOWN -> ACTIVE -> OUTRO
    const elapsedSinceMount = now - mountedAtRef.current;
    const countdownEndMs = STANDOFF_INTRO_MS + STANDOFF_COUNTDOWN_MS;
    let countdownSec = 0;
    let fightFlash = false;
    let riftFlashOpacity = 0;
    let introStage: 'ZOOM_OUT' | 'RIFTS_SPAWN' | 'RIFT_WARP' = 'ZOOM_OUT';

    if (standoff.phase !== 'OUTRO') {
      if (elapsedSinceMount < STANDOFF_INTRO_MS) {
        localPhaseRef.current = 'INTRO';

        if (elapsedSinceMount < INTRO_ZOOM_OUT_END) {
          introStage = 'ZOOM_OUT';
        } else if (elapsedSinceMount < INTRO_CAM_RIFT_START) {
          introStage = 'RIFTS_SPAWN';
        } else {
          introStage = 'RIFT_WARP';
        }

        const shouldOpenTowerRifts =
          elapsedSinceMount >= INTRO_RIFTS_OPEN && elapsedSinceMount < INTRO_CAM_RIFT_START + 120;
        setSoldierRiftsOpenSafe(shouldOpenTowerRifts);
        if (elapsedSinceMount >= INTRO_RIFTS_OPEN && !soldierRiftSfxPlayedRef.current) {
          soldierRiftSfxPlayedRef.current = true;
          soundEngine.playStandoffRift(false);
        }

        if (elapsedSinceMount >= INTRO_SOLDIERS_DROP) {
          setSoldiersVisibleSafe(true);
          const dropU = THREE.MathUtils.clamp((elapsedSinceMount - INTRO_SOLDIERS_DROP) / 420, 0, 1);
          const dropEase = 1 - Math.pow(1 - dropU, 3);
          dropOffsetYRef.current = 1.35 * (1 - dropEase);
        } else {
          dropOffsetYRef.current = 1.35;
        }

        if (isParticipant && !myEliminatedRef.current) {
          const shouldOpenCamRift =
            elapsedSinceMount >= INTRO_CAM_RIFT_START &&
            elapsedSinceMount < INTRO_CAM_RIFT_ENTER + 120;
          setCamRiftOpenSafe(shouldOpenCamRift);
          if (elapsedSinceMount >= INTRO_CAM_RIFT_START && !camRiftSfxPlayedRef.current) {
            camRiftSfxPlayedRef.current = true;
            soundEngine.playStandoffRift(true);
          }
          const isNowFp = elapsedSinceMount >= INTRO_CAM_RIFT_ENTER;
          setInFirstPersonSafe(isNowFp);
          if (elapsedSinceMount >= INTRO_CAM_RIFT_ENTER - 220) {
            const distFromPeak = Math.abs(elapsedSinceMount - INTRO_CAM_RIFT_ENTER);
            if (elapsedSinceMount < INTRO_CAM_RIFT_ENTER) {
              riftFlashOpacity = THREE.MathUtils.clamp(1 - distFromPeak / 220, 0, 1);
            } else {
              riftFlashOpacity = THREE.MathUtils.clamp(1 - distFromPeak / 680, 0, 1);
            }
          }
        }
      } else if (elapsedSinceMount < countdownEndMs) {
        localPhaseRef.current = 'COUNTDOWN';
        dropOffsetYRef.current = 0;
        soldierScaleMultRef.current = 1;
        setSoldiersVisibleSafe(true);
        setSoldierRiftsOpenSafe(false);
        setCamRiftOpenSafe(false);
        if (isParticipant && !myEliminatedRef.current) {
          setInFirstPersonSafe(true);
          if (!autoLockFiredCountdownRef.current) {
            autoLockFiredCountdownRef.current = true;
            if (!pointerLockedRef.current && !userUnlockedPointerRef.current) {
              requestStandoffPointerLock();
            }
          }
        }

        const remMs = Math.max(0, countdownEndMs - elapsedSinceMount);
        countdownSec = Math.max(1, Math.ceil(remMs / 1000));
        if (lastCountdownBeepRef.current !== countdownSec) {
          lastCountdownBeepRef.current = countdownSec;
          soundEngine.playStandoffCountdownTick(false);
        }
      } else {
        localPhaseRef.current = 'ACTIVE';
        dropOffsetYRef.current = 0;
        soldierScaleMultRef.current = 1;
        setSoldiersVisibleSafe(true);
        if (isParticipant && !myEliminatedRef.current) {
          setInFirstPersonSafe(true);
          if (!autoLockFiredActiveRef.current) {
            autoLockFiredActiveRef.current = true;
            if (!pointerLockedRef.current && !userUnlockedPointerRef.current) {
              requestStandoffPointerLock();
            }
          }
        }
        if (!goBeepPlayedRef.current) {
          goBeepPlayedRef.current = true;
          soundEngine.playStandoffCountdownTick(true);
        }
        fightFlash = elapsedSinceMount - countdownEndMs < 750;

        // 1-minute Standoff timeout -> rift both/all fighters out as a Draw with NO punishment!
        const activeElapsedMs = Math.max(0, elapsedSinceMount - countdownEndMs);
        if (activeElapsedMs >= STANDOFF_MAX_DURATION_MS && !resolvedSentRef.current) {
          resolvedSentRef.current = true;
          onStandoffResolve(null, null, 'TIMEOUT');
        }
      }
    } else {
      localPhaseRef.current = 'OUTRO';
      const outroElapsed = now - (outroStartedPerfRef.current ?? now);

      // 1a. Open Exit Rifts above all soldier bodies and suck them up & vanish
      const shouldOpenBodyRifts =
        outroElapsed >= OUTRO_BODY_RIFTS_OPEN && outroElapsed < OUTRO_BODY_RIFTS_CLOSE;
      setExitBodyRiftsOpenSafe(shouldOpenBodyRifts);
      if (outroElapsed >= OUTRO_BODY_RIFTS_OPEN && !outroBodyRiftSfxPlayedRef.current) {
        outroBodyRiftSfxPlayedRef.current = true;
        soundEngine.playStandoffRift(false);
      }

      if (outroElapsed < OUTRO_BODIES_LIFT_START) {
        dropOffsetYRef.current = 0;
        soldierScaleMultRef.current = 1;
        setSoldiersVisibleSafe(true);
      } else if (outroElapsed < OUTRO_BODIES_VANISH) {
        const liftU = THREE.MathUtils.clamp(
          (outroElapsed - OUTRO_BODIES_LIFT_START) /
            (OUTRO_BODIES_VANISH - OUTRO_BODIES_LIFT_START),
          0,
          1
        );
        const liftEase = liftU * liftU;
        dropOffsetYRef.current = 1.35 * liftEase;
        soldierScaleMultRef.current = Math.max(0.04, 1 - 0.94 * liftEase);
        setSoldiersVisibleSafe(true);
      } else {
        setSoldiersVisibleSafe(false);
      }

      // 1b. Winner stays in 1st-person until their own Exit Rift opens ahead and they dive through it!
      if (outroWinnerStaysFpRef.current) {
        if (outroElapsed >= OUTRO_CAM_RIFT_OPEN && !outroExitCamRiftPosRef.current) {
          const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
          fwd.y = THREE.MathUtils.clamp(fwd.y, -0.18, 0.35);
          fwd.normalize();
          const riftWorldPos = camera.position.clone().addScaledVector(fwd, 2.25);
          outroExitCamRiftPosRef.current = riftWorldPos;
          setExitCamRiftPos([riftWorldPos.x, riftWorldPos.y, riftWorldPos.z]);
          setExitCamRiftOpenSafe(true);
          if (!outroCamRiftSfxPlayedRef.current) {
            outroCamRiftSfxPlayedRef.current = true;
            soundEngine.playStandoffRift(true);
          }
        }

        if (outroElapsed >= OUTRO_CAM_RIFT_DIVE && !outroExitDiveStartPosRef.current) {
          outroExitDiveStartPosRef.current = camera.position.clone();
          outroStartCamQuatRef.current = camera.quaternion.clone();
        }

        if (outroElapsed >= OUTRO_CAM_RIFT_ENTER - 220) {
          const distFromPeak = Math.abs(outroElapsed - OUTRO_CAM_RIFT_ENTER);
          if (outroElapsed < OUTRO_CAM_RIFT_ENTER) {
            riftFlashOpacity = THREE.MathUtils.clamp(1 - distFromPeak / 220, 0, 1);
          } else {
            riftFlashOpacity = THREE.MathUtils.clamp(1 - distFromPeak / 680, 0, 1);
          }
        }

        if (outroElapsed >= OUTRO_CAM_RIFT_ENTER) {
          setInFirstPersonSafe(false);
          setExitCamRiftOpenSafe(false);
          if (document.pointerLockElement === gl.domElement) {
            try {
              document.exitPointerLock();
            } catch {
              // ignore
            }
          }
        }
      }
    }

    // Smoothly blend crouch animation for all fighters every frame
    for (const rt of fightersMapRef.current.values()) {
      rt.crouchBlend = THREE.MathUtils.lerp(
        rt.crouchBlend,
        rt.crouching ? 1 : 0,
        Math.min(1, dt * 14)
      );
    }

    // 2. Consume incoming online poses, shots, hits, and eliminations for ALL fighters
    if (!isLocalMode) {
      for (const f of fightersList) {
        if (f.playerId === localRoleId && !myEliminatedRef.current) continue;
        const pose = incomingPoseRef.current.get(f.playerId);
        if (!pose || pose.standoffId !== standoff.id) continue;
        const rt = fightersMapRef.current.get(f.playerId);
        if (!rt) continue;
        rt.pos.lerp(new THREE.Vector3(...pose.position), 0.35);
        rt.yaw = pose.yaw;
        rt.pitch = pose.pitch;
        rt.hp = Math.min(rt.hp, pose.hp);
        rt.ammo = pose.ammo;
        rt.reloading = pose.reloading;
        rt.walking = pose.walking;
        rt.crouching = Boolean(pose.crouching);
        if ((pose.eliminated || pose.hp <= 0) && !rt.eliminated) {
          markFighterEliminated(
            f.playerId,
            null,
            pose.eliminatedReason ?? 'ELIMINATED',
            false
          );
        }
      }

      if (incomingShotsRef.current.length > 0) {
        const batch = incomingShotsRef.current.splice(0, incomingShotsRef.current.length);
        for (const shot of batch) {
          if (shot.standoffId !== standoff.id) continue;
          if (shot.shooterId === localRoleId) continue;
          const shooterRt = fightersMapRef.current.get(shot.shooterId);
          if (shooterRt) shooterRt.lastShotAt = now;
          pushTracer(shot.origin, shot.endPoint, Boolean(shot.isHeadshot));
          soundEngine.playStandoffShot(false);
        }
      }

      if (incomingHitsRef.current.length > 0) {
        const hits = incomingHitsRef.current.splice(0, incomingHitsRef.current.length);
        for (const hit of hits) {
          if (hit.standoffId !== standoff.id) continue;
          const victimRt = fightersMapRef.current.get(hit.targetId);
          if (!victimRt) continue;
          victimRt.hp = Math.max(0, Math.min(victimRt.hp, hit.newHp));
          recordDamagePopup(hit.targetId, hit.damage, hit.isHeadshot, hit.hitPoint);
          if (hit.targetId === localRoleId) {
            damageFlashIdRef.current += 1;
            soundEngine.playStandoffHit(hit.isHeadshot);
          }
          if (victimRt.hp <= 0 && !victimRt.eliminated) {
            markFighterEliminated(
              hit.targetId,
              hit.shooterId,
              'ELIMINATED',
              hit.targetId === localRoleId
            );
          }
        }
      }

      if (incomingElimsRef && incomingElimsRef.current.length > 0) {
        const elims = incomingElimsRef.current.splice(0, incomingElimsRef.current.length);
        for (const elim of elims) {
          if (elim.standoffId !== standoff.id) continue;
          markFighterEliminated(elim.playerId, elim.killerId, elim.reason, false);
        }
      }
    }

    const allColliders = allBlockCollidersRef.current;

    // 3. Tactical Bot AI (supports Local 1v1 / multi-bot FFA AND Online Host-controlled AI Bots!)
    // Driven by learned Standoff combat weights (aim spread, headshot bias, crouch-dodge, edge safety)
    const shouldSimulateBots =
      (isLocalMode || (isBotHost && botFighterIdSet.size > 0)) &&
      localPhaseRef.current === 'ACTIVE' &&
      !resolvedSentRef.current;
    if (shouldSimulateBots) {
      const sw = getActiveBotModel().standoffWeights;
      const adaptProfile =
        botDifficulty === 'ADAPTIVE' ? getAdaptiveCounterProfile() : null;
      const adaptThreat = adaptProfile?.playerSkillThreat ?? 0;
      // General AI is tuned fairer (wider spread, slightly slower cadence);
      // ADAPTIVE starts fair and dynamically sharpens mid-duel whenever the player out-aims or beats it!
      const diffAimScale =
        botDifficulty === 'EASY'
          ? 1.65
          : botDifficulty === 'ADAPTIVE'
            ? Math.max(0.72, 1.14 - adaptThreat * 0.42)
            : botDifficulty === 'HARD'
              ? 1.05
              : 1.25;
      const diffCooldownScale =
        botDifficulty === 'EASY'
          ? 1.4
          : botDifficulty === 'ADAPTIVE'
            ? Math.max(0.8, 1.08 - adaptThreat * 0.28)
            : botDifficulty === 'HARD'
              ? 1.02
              : 1.15;
      const effectiveHeadshotBias =
        botDifficulty === 'ADAPTIVE'
          ? Math.min(0.46, sw.headshotBias + adaptThreat * 0.18)
          : botDifficulty === 'EASY'
            ? sw.headshotBias * 0.6
            : sw.headshotBias;
      if (botStandoffStatsRef.current.activeStartedAt === null) {
        botStandoffStatsRef.current.activeStartedAt = now;
      }

      for (const botMeta of fightersList) {
        const isControlledBot = isLocalMode
          ? botMeta.playerId !== localRoleId
          : botFighterIdSet.has(botMeta.playerId);
        if (!isControlledBot) continue;
        const bot = fightersMapRef.current.get(botMeta.playerId);
        if (!bot || bot.eliminated || bot.hp <= 0) continue;

        // Pick nearest alive target (human OR another bot in GunJenga FFA!)
        let targetId: string | null = null;
        let targetRt: SoldierRuntime | null = null;
        let bestDist = Infinity;
        for (const cand of fightersList) {
          if (cand.playerId === botMeta.playerId) continue;
          const crt = fightersMapRef.current.get(cand.playerId);
          if (!crt || crt.eliminated || crt.hp <= 0) continue;
          const d = bot.pos.distanceTo(crt.pos);
          if (d < bestDist) {
            bestDist = d;
            targetId = cand.playerId;
            targetRt = crt;
          }
        }
        if (!targetId || !targetRt) continue;

        const dx = targetRt.pos.x - bot.pos.x;
        const dz = targetRt.pos.z - bot.pos.z;
        bot.yaw = Math.atan2(-dx, -dz);
        const horizDist = Math.max(0.4, Math.hypot(dx, dz));
        bot.pitch = THREE.MathUtils.clamp(
          Math.atan2(targetRt.pos.y - bot.pos.y, horizDist),
          -0.6,
          0.6
        );

        // Compute target head/body positions & check real Line-of-Sight (LOS) BEFORE moving or firing!
        const targetHeadY =
          targetRt.pos.y +
          THREE.MathUtils.lerp(STAND_HEAD_CENTER_Y, CROUCH_HEAD_CENTER_Y, targetRt.crouchBlend);
        const targetBodyMaxY =
          targetRt.pos.y +
          THREE.MathUtils.lerp(STAND_BODY_MAX_Y, CROUCH_BODY_MAX_Y, targetRt.crouchBlend);
        const targetBodyMidY = (targetRt.pos.y + BODY_MIN_Y + targetBodyMaxY) * 0.5;
        const botMuzzleY = bot.pos.y + (bot.crouching ? 0.29 : 0.42);
        const originVec = new THREE.Vector3(bot.pos.x, botMuzzleY, bot.pos.z);

        const checkLosFrom = (ox: number, oy: number, oz: number, ty: number): boolean => {
          const from = new THREE.Vector3(ox, oy, oz);
          const to = new THREE.Vector3(targetRt.pos.x, ty, targetRt.pos.z);
          const dist = from.distanceTo(to);
          if (dist < 0.15) return true;
          const dir = to.sub(from).normalize();
          const wallHit = raycastAllBlocks(from, dir, allColliders, dist - 0.08);
          return wallHit === null;
        };

        const hasHeadLOS = checkLosFrom(originVec.x, originVec.y, originVec.z, targetHeadY);
        const hasBodyLOS = checkLosFrom(originVec.x, originVec.y, originVec.z, targetBodyMidY);
        const hasLOS = hasHeadLOS || hasBodyLOS;

        const fwdX = dx / horizDist;
        const fwdZ = dz / horizDist;
        const rightX = Math.cos(bot.yaw);
        const rightZ = -Math.sin(bot.yaw);

        // Tactical movement & flanking:
        // - If LOS is blocked by a wall/brick, stand up and actively flank around cover or jump-peek!
        // - If LOS is clear, strafe unpredictably, manage distance, crouch-dodge, and hop frequently!
        if (!hasLOS) {
          // Stand up to move faster and see over low bricks
          bot.botCrouchUntilAt = 0;
          if (now > (bot.botFlankUntilAt ?? 0)) {
            const flankOptions: Array<{ s: number; f: number }> = [
              { s: 1, f: 0.35 },
              { s: -1, f: 0.35 },
              { s: 1, f: 0.75 },
              { s: -1, f: 0.75 },
              { s: 1, f: -0.2 },
              { s: -1, f: -0.2 },
            ];
            let bestOpt = { s: bot.botStrafeDir || 1, f: 0.45 };
            let bestOptScore = -Infinity;
            for (const opt of flankOptions) {
              const probeDist = 0.85;
              const px = bot.pos.x + (rightX * opt.s + fwdX * opt.f) * probeDist;
              const pz = bot.pos.z + (rightZ * opt.s + fwdZ * opt.f) * probeDist;
              const pFloor = sampleAllBlocksFloorY(px, pz, bot.pos.y + 0.55, allColliders, 0.04, 0.65);
              if (!Number.isFinite(pFloor)) continue;
              const stepUp = pFloor - bot.pos.y;
              if (stepUp > 0.58) continue;
              const seesHead = checkLosFrom(px, pFloor + 0.42, pz, targetHeadY);
              const seesBody = checkLosFrom(px, pFloor + 0.42, pz, targetBodyMidY);
              const score =
                (seesHead ? 120 : 0) +
                (seesBody ? 90 : 0) +
                (stepUp > 0.1 ? 22 : 0) + // Prefer climbing to high ground for sightlines!
                (opt.s === bot.botStrafeDir ? 8 : 0) +
                Math.random() * 14;
              if (score > bestOptScore) {
                bestOptScore = score;
                bestOpt = opt;
              }
            }
            bot.botStrafeDir = bestOpt.s;
            bot.botForwardDir = bestOpt.f;
            bot.botFlankUntilAt = now + 850 + Math.random() * 450;
          }
          // Jump-peek over cover if jumping would grant LOS (or periodically while flanking)
          const jumpWouldSee = checkLosFrom(bot.pos.x, bot.pos.y + 0.88, bot.pos.z, targetHeadY);
          if (bot.grounded && (jumpWouldSee || now > (bot.botNextJumpAt ?? 0))) {
            bot.velY = JUMP_VELOCITY;
            bot.grounded = false;
            bot.botNextJumpAt = now + 1100 + Math.random() * 850;
          }
        } else {
          // Clear LOS: dynamic strafing, spacing, occasional crouch-dodge, and frequent tactical jumping!
          if (now > bot.botNextChangeAt) {
            bot.botStrafeDir = Math.random() < 0.5 ? -1 : 1;
            bot.botForwardDir =
              horizDist < 1.05 ? -0.45 : horizDist > 2.85 ? 0.3 : (Math.random() - 0.5) * 0.35;
            const baseStrafe = sw.strafeIntervalMs;
            bot.botNextChangeAt = now + baseStrafe * (0.68 + Math.random() * 0.55);
            if (Math.random() < sw.crouchOnHitChance * 0.58) {
              bot.botCrouchUntilAt = now + 480 + Math.random() * 460;
            }
          }
          if (bot.grounded && now > (bot.botNextJumpAt ?? 0)) {
            bot.velY = JUMP_VELOCITY * (0.92 + Math.random() * 0.1);
            bot.grounded = false;
            bot.botCrouchUntilAt = 0;
            bot.botNextJumpAt = now + 1350 + Math.random() * 1150;
          }
        }

        bot.crouching = bot.grounded && now < bot.botCrouchUntilAt;
        if (bot.crouching) {
          botStandoffStatsRef.current.crouchTimeSec += dt;
        }

        const moveFwd = bot.botForwardDir ?? 0;
        const rawDirX = rightX * bot.botStrafeDir + fwdX * moveFwd;
        const rawDirZ = rightZ * bot.botStrafeDir + fwdZ * moveFwd;
        const rawDirLen = Math.hypot(rawDirX, rawDirZ) || 1;
        const moveDirX = rawDirX / rawDirLen;
        const moveDirZ = rawDirZ / rawDirLen;

        const botSpeed =
          (bot.crouching ? 0.78 : hasLOS ? 1.32 : 1.52) * (0.9 + sw.aggression * 0.22);
        const botHeight = bot.crouching ? CROUCH_HEIGHT : SOLDIER_HEIGHT;
        const [candX, candZ] = resolveHorizontalAllBlockCollision(
          bot.pos.x + moveDirX * botSpeed * dt,
          bot.pos.z + moveDirZ * botSpeed * dt,
          bot.pos.y,
          botHeight,
          allColliders
        );

        // Probe next step & cliff-edge lookahead margin (sw.edgeMargin) so the bot never jumps or strafes off the tower!
        const candFloor = sampleAllBlocksFloorY(
          candX,
          candZ,
          bot.pos.y + (bot.grounded ? 0.18 : 0.06),
          allColliders,
          0.04,
          0.62
        );
        const lookaheadX = candX + moveDirX * sw.edgeMargin;
        const lookaheadZ = candZ + moveDirZ * sw.edgeMargin;
        const edgeFloor = sampleAllBlocksFloorY(
          lookaheadX,
          lookaheadZ,
          bot.pos.y + 0.55,
          allColliders,
          0.04,
          0.75
        );
        const highStepAhead = sampleAllBlocksFloorY(
          candX + moveDirX * 0.24,
          candZ + moveDirZ * 0.24,
          bot.pos.y + 0.62,
          allColliders,
          0.04,
          0.62
        );

        // Vault up onto a higher brick if there is a climbable step ahead!
        if (
          bot.grounded &&
          Number.isFinite(highStepAhead) &&
          highStepAhead - bot.pos.y > 0.16 &&
          highStepAhead - bot.pos.y <= 0.6
        ) {
          bot.velY = JUMP_VELOCITY;
          bot.grounded = false;
          bot.botNextJumpAt = now + 950;
        }

        const safeToAdvance =
          Number.isFinite(candFloor) &&
          Number.isFinite(edgeFloor) &&
          (bot.grounded ? candFloor - bot.pos.y <= 0.28 : true);

        if (safeToAdvance) {
          bot.pos.x = candX;
          bot.pos.z = candZ;
          bot.walking = true;
        } else {
          // Blocked by a cliff edge or tall wall -> pivot flank direction immediately!
          bot.botStrafeDir *= -1;
          bot.botForwardDir = hasLOS ? 0 : 0.25;
          bot.botFlankUntilAt = 0;
          bot.walking = false;
        }

        // Full vertical jump & gravity simulation for bots
        const currentFloor = sampleAllBlocksFloorY(
          bot.pos.x,
          bot.pos.z,
          bot.pos.y,
          allColliders,
          0.04,
          0.26
        );
        if (!bot.grounded || !Number.isFinite(currentFloor) || bot.pos.y > currentFloor + 0.04) {
          bot.velY -= GRAVITY * dt;
          const nextY = bot.pos.y + bot.velY * dt;
          if (Number.isFinite(currentFloor) && bot.velY <= 0 && nextY <= currentFloor + 0.04) {
            bot.pos.y = currentFloor;
            bot.velY = 0;
            bot.grounded = true;
          } else {
            bot.pos.y = nextY;
            bot.grounded = false;
          }
        } else {
          bot.pos.y = currentFloor;
          bot.velY = 0;
          bot.grounded = true;
        }

        if (bot.pos.y <= FALL_LOSS_Y && !bot.eliminated) {
          bot.pos.y = 0;
          botStandoffStatsRef.current.botFellOff = true;
          markFighterEliminated(botMeta.playerId, null, 'FELL_OFF', !isLocalMode);
          continue;
        }

        // In Online Mode, broadcast this Bot's live pose so all online players see it move & crouch smoothly!
        if (!isLocalMode) {
          const lastSent = botLastPoseSentRef.current.get(botMeta.playerId) ?? 0;
          if (now - lastSent >= 45) {
            botLastPoseSentRef.current.set(botMeta.playerId, now);
            onSendPose({
              standoffId: standoff.id,
              playerId: botMeta.playerId,
              position: [bot.pos.x, bot.pos.y, bot.pos.z],
              yaw: bot.yaw,
              pitch: bot.pitch,
              hp: bot.hp,
              ammo: bot.ammo,
              reloading: bot.reloading,
              walking: bot.walking,
              crouching: bot.crouching,
              ts: now,
            });
          }
        }

        if (bot.reloading) {
          if (now - bot.reloadStartedAt >= STANDOFF_RELOAD_MS) {
            bot.reloading = false;
            bot.ammo = STANDOFF_MAG_SIZE;
          }
        } else if (!hasLOS && bot.ammo <= 2) {
          // Smart tactical reload while safely behind cover!
          bot.reloading = true;
          bot.reloadStartedAt = now;
        } else if (
          hasLOS &&
          now - bot.lastShotAt >=
            sw.fireCooldownMs * diffCooldownScale * (0.85 + Math.random() * 0.32)
        ) {
          bot.lastShotAt = now;
          bot.ammo = Math.max(0, bot.ammo - 1);
          botStandoffStatsRef.current.shotsFired += 1;
          const liveMuzzleY = bot.pos.y + (bot.crouching ? 0.29 : 0.42);
          const shotOrigin = new THREE.Vector3(bot.pos.x, liveMuzzleY, bot.pos.z);
          // Aim at whichever part of the enemy actually has clear Line of Sight!
          const aimForHead = hasHeadLOS && (!hasBodyLOS || Math.random() < effectiveHeadshotBias);
          const aimTargetY = aimForHead ? targetHeadY : targetBodyMidY + 0.04;
          const rawSpread = horizDist * sw.aimSpreadRad * diffAimScale;
          const spread = THREE.MathUtils.clamp(
            myEliminatedRef.current ? rawSpread * 0.78 : rawSpread,
            botDifficulty === 'ADAPTIVE' ? Math.max(0.12, 0.19 - adaptThreat * 0.07) : 0.18,
            0.56
          );
          const aimVec = new THREE.Vector3(
            targetRt.pos.x - shotOrigin.x + (Math.random() - 0.5) * spread,
            aimTargetY - shotOrigin.y + (Math.random() - 0.5) * (spread * 0.65),
            targetRt.pos.z - shotOrigin.z + (Math.random() - 0.5) * spread
          ).normalize();
          const distToTarget = shotOrigin.distanceTo(
            new THREE.Vector3(targetRt.pos.x, aimTargetY, targetRt.pos.z)
          );
          const blockHit = raycastAllBlocks(shotOrigin, aimVec, allColliders, distToTarget);
          const headHit = raySphereDist(
            shotOrigin,
            aimVec,
            new THREE.Vector3(targetRt.pos.x, targetHeadY, targetRt.pos.z),
            HEAD_RADIUS * 0.8
          );
          const bodyHit = rayCylinderDist(
            shotOrigin,
            aimVec,
            targetRt.pos.x,
            targetRt.pos.z,
            targetRt.pos.y + BODY_MIN_Y,
            targetBodyMaxY,
            BODY_RADIUS * 0.85
          );
          let hitDist: number | null = null;
          let isHead = false;
          if (headHit !== null && (blockHit === null || headHit < blockHit)) {
            hitDist = headHit;
            isHead = true;
          } else if (bodyHit !== null && (blockHit === null || bodyHit < blockHit)) {
            hitDist = bodyHit;
          }
          const endVec = shotOrigin
            .clone()
            .addScaledVector(aimVec, hitDist ?? blockHit ?? 24);
          pushTracer(
            [shotOrigin.x, shotOrigin.y, shotOrigin.z],
            [endVec.x, endVec.y, endVec.z],
            isHead
          );
          soundEngine.playStandoffShot(false);
          if (!isLocalMode) {
            const shotDmg =
              hitDist !== null
                ? isHead
                  ? STANDOFF_HEADSHOT_DAMAGE
                  : STANDOFF_BODY_DAMAGE
                : 0;
            onSendShot({
              standoffId: standoff.id,
              shooterId: botMeta.playerId,
              origin: [shotOrigin.x, shotOrigin.y, shotOrigin.z],
              endPoint: [endVec.x, endVec.y, endVec.z],
              hitTargetId: hitDist !== null ? targetId : null,
              damage: shotDmg,
              isHeadshot: isHead,
              ts: now,
            });
          }
          if (hitDist !== null) {
            const dmg = isHead ? STANDOFF_HEADSHOT_DAMAGE : STANDOFF_BODY_DAMAGE;
            botStandoffStatsRef.current.shotsHit += 1;
            if (isHead) botStandoffStatsRef.current.headshots += 1;
            botStandoffStatsRef.current.damageDealt += dmg;
            if (targetId === localRoleId) {
              observeAdaptiveStandoffHit(false, dmg, isHead);
            }
            targetRt.hp = Math.max(0, targetRt.hp - dmg);
            if (targetId === localRoleId) {
              damageFlashIdRef.current += 1;
            }
            soundEngine.playStandoffHit(isHead);
            recordDamagePopup(targetId, dmg, isHead, [endVec.x, endVec.y, endVec.z]);
            if (!isLocalMode) {
              onSendHit({
                standoffId: standoff.id,
                shooterId: botMeta.playerId,
                targetId,
                damage: dmg,
                isHeadshot: isHead,
                newHp: targetRt.hp,
                hitPoint: [endVec.x, endVec.y, endVec.z],
                ts: now,
              });
            }
            if (targetRt.hp <= 0 && !targetRt.eliminated) {
              markFighterEliminated(targetId, botMeta.playerId, 'ELIMINATED', !isLocalMode);
            }
          }
          if (bot.ammo <= 0) {
            bot.reloading = true;
            bot.reloadStartedAt = now;
          }
        }
      }
    }

    // 4. Local Participant FPS Simulation, Crouching, 6-Shot Revolver & Fortnite Rift Camera Intro
    const myRt = localRoleId ? fightersMapRef.current.get(localRoleId) ?? null : null;
    if (isParticipant && localRoleId && myRt && !myEliminatedRef.current) {
      recoilRef.current = THREE.MathUtils.lerp(recoilRef.current, 0, Math.min(1, dt * 12));
      crouchBlendRef.current = myRt.crouchBlend;

      if (localPhaseRef.current === 'INTRO') {
        if (elapsedSinceMount < INTRO_ZOOM_OUT_END) {
          const u = THREE.MathUtils.clamp(elapsedSinceMount / INTRO_ZOOM_OUT_END, 0, 1);
          const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
          camera.position.lerpVectors(savedCamPosRef.current, overviewCamPos, ease);
          const lookPt = new THREE.Vector3().lerpVectors(
            savedTargetRef.current,
            overviewLookTarget,
            ease
          );
          camera.lookAt(lookPt);
        } else if (elapsedSinceMount < INTRO_CAM_RIFT_START) {
          const u = (elapsedSinceMount - INTRO_ZOOM_OUT_END) / (INTRO_CAM_RIFT_START - INTRO_ZOOM_OUT_END);
          camera.position.set(
            Math.sin(u * Math.PI * 0.4) * 0.85,
            overviewCamPos.y - u * 0.25,
            overviewCamPos.z - u * 0.35
          );
          camera.lookAt(overviewLookTarget);
        } else if (elapsedSinceMount < INTRO_CAM_RIFT_ENTER) {
          const u = THREE.MathUtils.clamp(
            (elapsedSinceMount - INTRO_CAM_RIFT_START) / (INTRO_CAM_RIFT_ENTER - INTRO_CAM_RIFT_START),
            0,
            1
          );
          const easeIn = u * u * u;
          const startPos = new THREE.Vector3(
            Math.sin(Math.PI * 0.4) * 0.85,
            overviewCamPos.y - 0.25,
            overviewCamPos.z - 0.35
          );
          const riftTarget = new THREE.Vector3(...cameraRiftPos);
          camera.position.lerpVectors(startPos, riftTarget, easeIn);
          camera.lookAt(riftTarget);
        } else {
          camera.position.set(myRt.pos.x, myRt.pos.y + STAND_EYE_HEIGHT, myRt.pos.z);
          camera.rotation.order = 'YXZ';
          camera.rotation.y = myRt.yaw;
          camera.rotation.x = myRt.pitch;
          camera.rotation.z = 0;
        }
      } else if (localPhaseRef.current === 'COUNTDOWN') {
        const keys = keysRef.current;
        myRt.crouching = keys.has('control') || keys.has('c') || keys.has('shift');
        myRt.walking = false;
        walkingRef.current = false;
        const eyeH = THREE.MathUtils.lerp(STAND_EYE_HEIGHT, CROUCH_EYE_HEIGHT, myRt.crouchBlend);
        camera.position.set(myRt.pos.x, myRt.pos.y + eyeH, myRt.pos.z);
        camera.rotation.order = 'YXZ';
        camera.rotation.y = myRt.yaw;
        camera.rotation.x = myRt.pitch;
        camera.rotation.z = 0;
        if (!isLocalMode && now - lastPoseSentRef.current >= 50) {
          lastPoseSentRef.current = now;
          onSendPose({
            standoffId: standoff.id,
            playerId: localRoleId,
            position: [myRt.pos.x, myRt.pos.y, myRt.pos.z],
            yaw: myRt.yaw,
            pitch: myRt.pitch,
            hp: myRt.hp,
            ammo: myRt.ammo,
            reloading: false,
            walking: false,
            crouching: myRt.crouching,
            eliminated: false,
            ts: now,
          });
        }
      } else if (localPhaseRef.current === 'ACTIVE') {
        // 4a. 3.0-second 6-Shot Revolver Reload progression
        if (myRt.reloading) {
          const prog = THREE.MathUtils.clamp(
            (now - myRt.reloadStartedAt) / STANDOFF_RELOAD_MS,
            0,
            1
          );
          reloadProgressRef.current = prog;
          if (prog >= 0.3 && reloadStageFiredRef.current < 2) {
            reloadStageFiredRef.current = 2;
            soundEngine.playStandoffReload('MAG_IN');
          }
          if (prog >= 0.55 && reloadStageFiredRef.current < 3) {
            reloadStageFiredRef.current = 3;
            soundEngine.playStandoffReload('MAG_IN');
          }
          if (prog >= 0.78 && reloadStageFiredRef.current < 4) {
            reloadStageFiredRef.current = 4;
            soundEngine.playStandoffReload('BOLT');
          }
          if (prog >= 1) {
            myRt.reloading = false;
            myRt.ammo = STANDOFF_MAG_SIZE;
            reloadProgressRef.current = 0;
            reloadStageFiredRef.current = 0;
          }
        } else {
          reloadProgressRef.current = 0;
        }

        // 4b. WASD Movement + Crouch (Ctrl/C/Shift) + Full-Tower Block Collision + Complete Fall-Off Check
        const keys = keysRef.current;
        const wantsCrouch = keys.has('control') || keys.has('c') || keys.has('shift');
        if (wantsCrouch) {
          myRt.crouching = true;
        } else if (myRt.crouching) {
          const standCeil = sampleAllBlocksCeilingY(
            myRt.pos.x,
            myRt.pos.z,
            myRt.pos.y + CROUCH_HEIGHT - 0.06,
            myRt.pos.y + SOLDIER_HEIGHT + 0.02,
            allColliders
          );
          myRt.crouching = Number.isFinite(standCeil);
        } else {
          myRt.crouching = false;
        }

        const curHeight = myRt.crouching ? CROUCH_HEIGHT : SOLDIER_HEIGHT;
        const fwd =
          (keys.has('w') || keys.has('arrowup') ? 1 : 0) -
          (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
        const str =
          (keys.has('d') || keys.has('arrowright') ? 1 : 0) -
          (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
        const isMoving = fwd !== 0 || str !== 0;
        myRt.walking = isMoving && myRt.grounded;
        walkingRef.current = myRt.walking;
        if (myRt.walking) {
          walkPhaseRef.current += dt * (myRt.crouching ? 7.5 : 11.5);
        }

        let targetX = myRt.pos.x;
        let targetZ = myRt.pos.z;
        if (isMoving && myRt.hp > 0) {
          const forwardX = -Math.sin(myRt.yaw);
          const forwardZ = -Math.cos(myRt.yaw);
          const rightX = Math.cos(myRt.yaw);
          const rightZ = -Math.sin(myRt.yaw);
          let moveX = forwardX * fwd + rightX * str;
          let moveZ = forwardZ * fwd + rightZ * str;
          const len = Math.hypot(moveX, moveZ) || 1;
          const curSpeed = myRt.crouching ? MOVE_SPEED * CROUCH_MOVE_MULT : MOVE_SPEED;
          targetX += (moveX / len) * curSpeed * dt;
          targetZ += (moveZ / len) * curSpeed * dt;
        }

        const [resolvedX, resolvedZ] = resolveHorizontalAllBlockCollision(
          targetX,
          targetZ,
          myRt.pos.y,
          curHeight,
          allColliders
        );
        myRt.pos.x = resolvedX;
        myRt.pos.z = resolvedZ;

        myRt.velY -= GRAVITY * dt;
        let nextY = myRt.pos.y + myRt.velY * dt;

        if (myRt.velY > 0) {
          const ceilY = sampleAllBlocksCeilingY(
            myRt.pos.x,
            myRt.pos.z,
            myRt.pos.y + curHeight - 0.05,
            nextY + curHeight + 0.02,
            allColliders
          );
          if (Number.isFinite(ceilY) && nextY + curHeight > ceilY) {
            nextY = Math.min(nextY, ceilY - curHeight);
            myRt.velY = 0;
          }
        }

        const floorY = sampleAllBlocksFloorY(
          myRt.pos.x,
          myRt.pos.z,
          myRt.pos.y,
          allColliders,
          0.11,
          0.18
        );
        if (Number.isFinite(floorY) && myRt.velY <= 0 && nextY <= floorY) {
          myRt.pos.y = floorY;
          myRt.velY = 0;
          myRt.grounded = true;
        } else {
          myRt.pos.y = nextY;
          myRt.grounded = false;
        }

        // Only lose if the player falls completely off the tower onto the table (Y <= 0.06)
        if (myRt.pos.y <= FALL_LOSS_Y && !myRt.eliminated) {
          myRt.pos.y = 0;
          myRt.velY = 0;
          myRt.grounded = true;
          markFighterEliminated(localRoleId, null, 'FELL_OFF', true);
        }

        // 4c. First-Person Camera Sync
        if (!myEliminatedRef.current) {
          const eyeH = THREE.MathUtils.lerp(STAND_EYE_HEIGHT, CROUCH_EYE_HEIGHT, myRt.crouchBlend);
          const headBobY = myRt.walking
            ? Math.abs(Math.sin(walkPhaseRef.current)) * (myRt.crouching ? 0.016 : 0.028)
            : 0;
          camera.position.set(myRt.pos.x, myRt.pos.y + eyeH + headBobY, myRt.pos.z);
          camera.rotation.order = 'YXZ';
          camera.rotation.y = myRt.yaw;
          camera.rotation.x = THREE.MathUtils.clamp(
            myRt.pitch + recoilRef.current * 0.085,
            -1.28,
            1.28
          );
          camera.rotation.z = 0;
        }

        // 4d. 6-Shot Revolver Shooting against ALL alive enemy fighters
        if (
          !myEliminatedRef.current &&
          mouseDownRef.current &&
          !myRt.reloading &&
          myRt.hp > 0 &&
          !resolvedSentRef.current &&
          now - myRt.lastShotAt >= FIRE_INTERVAL_MS
        ) {
          if (myRt.ammo <= 0) {
            myRt.lastShotAt = now;
            soundEngine.playStandoffDryFire();
            myRt.reloading = true;
            myRt.reloadStartedAt = now;
            reloadStageFiredRef.current = 1;
            soundEngine.playStandoffReload('MAG_OUT');
          } else {
            myRt.lastShotAt = now;
            myRt.ammo -= 1;
            cylinderAngleRef.current += Math.PI / 3;
            recoilRef.current = Math.min(1, recoilRef.current + 0.85);
            muzzleFlashUntilRef.current = now + 68;
            soundEngine.playStandoffShot(true);

            const rayOrigin = camera.position.clone();
            const aimDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
            const muzzleOffset = new THREE.Vector3(0.18, -0.14, -0.74).applyQuaternion(
              camera.quaternion
            );
            const muzzlePos = rayOrigin.clone().add(muzzleOffset);

            const blockDist = raycastAllBlocks(rayOrigin, aimDir, allColliders, 60);

            let bestHitDist: number | null = null;
            let bestHitTargetId: string | null = null;
            let bestIsHeadshot = false;

            for (const cand of fightersList) {
              if (cand.playerId === localRoleId) continue;
              const enemyRt = fightersMapRef.current.get(cand.playerId);
              if (!enemyRt || enemyRt.eliminated || enemyRt.hp <= 0) continue;

              const enemyHeadY =
                enemyRt.pos.y +
                THREE.MathUtils.lerp(STAND_HEAD_CENTER_Y, CROUCH_HEAD_CENTER_Y, enemyRt.crouchBlend);
              const enemyBodyMaxY =
                enemyRt.pos.y +
                THREE.MathUtils.lerp(STAND_BODY_MAX_Y, CROUCH_BODY_MAX_Y, enemyRt.crouchBlend);

              const headDist = raySphereDist(
                rayOrigin,
                aimDir,
                new THREE.Vector3(enemyRt.pos.x, enemyHeadY, enemyRt.pos.z),
                HEAD_RADIUS
              );
              const bodyDist = rayCylinderDist(
                rayOrigin,
                aimDir,
                enemyRt.pos.x,
                enemyRt.pos.z,
                enemyRt.pos.y + BODY_MIN_Y,
                enemyBodyMaxY,
                BODY_RADIUS
              );

              let candDist: number | null = null;
              let candHead = false;
              if (headDist !== null && (blockDist === null || headDist < blockDist)) {
                candDist = headDist;
                candHead = true;
              } else if (bodyDist !== null && (blockDist === null || bodyDist < blockDist)) {
                candDist = bodyDist;
                candHead = false;
              }

              if (candDist !== null && (bestHitDist === null || candDist < bestHitDist)) {
                bestHitDist = candDist;
                bestHitTargetId = cand.playerId;
                bestIsHeadshot = candHead;
              }
            }

            const endDist = bestHitDist ?? blockDist ?? 32;
            const endPoint = rayOrigin.clone().addScaledVector(aimDir, endDist);
            const originArr: Vec3 = [muzzlePos.x, muzzlePos.y, muzzlePos.z];
            const endArr: Vec3 = [endPoint.x, endPoint.y, endPoint.z];

            pushTracer(originArr, endArr, bestIsHeadshot);

            const damage =
              bestHitDist !== null
                ? bestIsHeadshot
                  ? STANDOFF_HEADSHOT_DAMAGE
                  : STANDOFF_BODY_DAMAGE
                : 0;
            onSendShot({
              standoffId: standoff.id,
              shooterId: localRoleId,
              origin: originArr,
              endPoint: endArr,
              hitTargetId: bestHitTargetId,
              damage,
              isHeadshot: bestIsHeadshot,
              ts: now,
            });

            if (bestHitDist !== null && bestHitTargetId) {
              const victimRt = fightersMapRef.current.get(bestHitTargetId);
              if (victimRt) {
                const newHp = Math.max(0, victimRt.hp - damage);
                victimRt.hp = newHp;
                if ((isLocalMode || isBotHost) && bestHitTargetId !== localRoleId) {
                  botStandoffStatsRef.current.damageTaken += damage;
                  observeAdaptiveStandoffHit(true, damage, bestIsHeadshot);
                  const sw = getActiveBotModel().standoffWeights;
                  // Reactive evasion when hit: evasive jump OR crouch-dodge + strafe juke!
                  if (victimRt.grounded && Math.random() < 0.52) {
                    victimRt.velY = JUMP_VELOCITY;
                    victimRt.grounded = false;
                    victimRt.botCrouchUntilAt = 0;
                    victimRt.botStrafeDir *= -1;
                  } else if (Math.random() < sw.crouchOnHitChance) {
                    victimRt.botCrouchUntilAt = now + 520 + Math.random() * 420;
                    victimRt.botStrafeDir *= -1;
                  }
                }
                hitMarkerRef.current = { isHeadshot: bestIsHeadshot, id: now };
                soundEngine.playStandoffHit(bestIsHeadshot);
                recordDamagePopup(bestHitTargetId, damage, bestIsHeadshot, endArr);
                onSendHit({
                  standoffId: standoff.id,
                  shooterId: localRoleId,
                  targetId: bestHitTargetId,
                  damage,
                  isHeadshot: bestIsHeadshot,
                  newHp,
                  hitPoint: endArr,
                  ts: now,
                });
                if (newHp <= 0 && !victimRt.eliminated) {
                  markFighterEliminated(bestHitTargetId, localRoleId, 'ELIMINATED', true);
                }
              }
            }
          }
        }

        if (!isLocalMode && now - lastPoseSentRef.current >= 33) {
          lastPoseSentRef.current = now;
          onSendPose({
            standoffId: standoff.id,
            playerId: localRoleId,
            position: [myRt.pos.x, myRt.pos.y, myRt.pos.z],
            yaw: myRt.yaw,
            pitch: myRt.pitch,
            hp: myRt.hp,
            ammo: myRt.ammo,
            reloading: myRt.reloading,
            walking: myRt.walking,
            crouching: myRt.crouching,
            eliminated: myRt.eliminated,
            ts: now,
          });
        }
      } else if (localPhaseRef.current === 'OUTRO') {
        const outroStart = outroStartedPerfRef.current ?? now;
        const outroElapsed = now - outroStart;

        if (outroWinnerStaysFpRef.current) {
          if (outroElapsed < OUTRO_CAM_RIFT_DIVE) {
            // Winner remains in 1st-person on the tower watching bodies rift away & Exit Rift open ahead
            const eyeH = THREE.MathUtils.lerp(STAND_EYE_HEIGHT, CROUCH_EYE_HEIGHT, myRt.crouchBlend);
            camera.position.set(myRt.pos.x, myRt.pos.y + eyeH, myRt.pos.z);
            camera.rotation.order = 'YXZ';
            camera.rotation.y = myRt.yaw;
            camera.rotation.x = myRt.pitch;
            camera.rotation.z = 0;
            crouchBlendRef.current = myRt.crouchBlend;
            walkingRef.current = false;
          } else if (
            outroElapsed < OUTRO_CAM_RIFT_ENTER &&
            outroExitDiveStartPosRef.current &&
            outroExitCamRiftPosRef.current
          ) {
            // Winner's 1st-person camera accelerates straight into the Exit Rift!
            const diveU = THREE.MathUtils.clamp(
              (outroElapsed - OUTRO_CAM_RIFT_DIVE) /
                (OUTRO_CAM_RIFT_ENTER - OUTRO_CAM_RIFT_DIVE),
              0,
              1
            );
            const diveEase = diveU * diveU * diveU;
            camera.position.lerpVectors(
              outroExitDiveStartPosRef.current,
              outroExitCamRiftPosRef.current,
              diveEase
            );
            const dummy = new THREE.Object3D();
            dummy.position.copy(outroExitDiveStartPosRef.current);
            dummy.lookAt(outroExitCamRiftPosRef.current);
            if (outroStartCamQuatRef.current) {
              const lookEase = 1 - Math.pow(1 - diveU, 2);
              camera.quaternion.slerpQuaternions(
                outroStartCamQuatRef.current,
                dummy.quaternion,
                lookEase
              );
            } else {
              camera.lookAt(outroExitCamRiftPosRef.current);
            }
          } else {
            // Emerged out of the Exit Rift into sky view -> smoothly glide back to pre-standoff camera!
            const skyU = THREE.MathUtils.clamp(
              (outroElapsed - OUTRO_CAM_RIFT_ENTER) /
                Math.max(1, STANDOFF_OUTRO_MS - OUTRO_CAM_RIFT_ENTER),
              0,
              1
            );
            const ease =
              skyU < 0.5 ? 4 * skyU * skyU * skyU : 1 - Math.pow(-2 * skyU + 2, 3) / 2;
            camera.position.lerpVectors(overviewCamPos, savedCamPosRef.current, ease);
            const lookPt = new THREE.Vector3().lerpVectors(
              overviewLookTarget,
              savedTargetRef.current,
              ease
            );
            camera.lookAt(lookPt);
            if (controlsRef.current) {
              controlsRef.current.target.copy(lookPt);
              controlsRef.current.update();
            }
          }
        } else {
          // Defeated participant watches bodies rift away, then smoothly glides back to pre-standoff sky view
          const swoopU = THREE.MathUtils.clamp(
            (outroElapsed - 1400) / Math.max(1, STANDOFF_OUTRO_MS - 1400),
            0,
            1
          );
          const ease =
            swoopU < 0.5 ? 4 * swoopU * swoopU * swoopU : 1 - Math.pow(-2 * swoopU + 2, 3) / 2;
          if (outroStartCamPosRef.current) {
            camera.position.lerpVectors(outroStartCamPosRef.current, savedCamPosRef.current, ease);
          }
          const skyLookQuat = new THREE.Quaternion();
          const dummy = new THREE.Object3D();
          dummy.position.copy(camera.position);
          dummy.lookAt(savedTargetRef.current);
          skyLookQuat.copy(dummy.quaternion);
          if (outroStartCamQuatRef.current) {
            camera.quaternion.slerpQuaternions(outroStartCamQuatRef.current, skyLookQuat, ease);
          }
          if (controlsRef.current) {
            controlsRef.current.target.copy(savedTargetRef.current);
            controlsRef.current.update();
          }
        }

        if (outroElapsed >= STANDOFF_OUTRO_MS && !outroDoneSentRef.current) {
          outroDoneSentRef.current = true;
          onStandoffOutroDone();
        }
      }
    } else if (localPhaseRef.current === 'OUTRO') {
      const outroStart = outroStartedPerfRef.current ?? now;
      const outroElapsed = now - outroStart;
      if (isParticipant && myEliminatedRef.current) {
        const swoopU = THREE.MathUtils.clamp(
          (outroElapsed - 1400) / Math.max(1, STANDOFF_OUTRO_MS - 1400),
          0,
          1
        );
        const ease =
          swoopU < 0.5 ? 4 * swoopU * swoopU * swoopU : 1 - Math.pow(-2 * swoopU + 2, 3) / 2;
        if (outroStartCamPosRef.current) {
          camera.position.lerpVectors(outroStartCamPosRef.current, savedCamPosRef.current, ease);
        }
        if (controlsRef.current) {
          controlsRef.current.target.copy(savedTargetRef.current);
          controlsRef.current.update();
        }
        if (outroElapsed >= STANDOFF_OUTRO_MS && !outroDoneSentRef.current) {
          outroDoneSentRef.current = true;
          onStandoffOutroDone();
        }
      } else if (outroElapsed >= STANDOFF_OUTRO_MS + 200 && !outroDoneSentRef.current) {
        outroDoneSentRef.current = true;
        onStandoffOutroDone();
      }
    }

    // 5. Push throttled HUD snapshot (~30 Hz) including ALL fighters' live HP bars!
    if (now - lastHudSentRef.current >= 33) {
      lastHudSentRef.current = now;
      const fightersHud: StandoffFighterHudInfo[] = fightersList.map((f) => {
        const rt = fightersMapRef.current.get(f.playerId);
        return {
          playerId: f.playerId,
          name: f.playerName,
          hp: Math.max(0, Math.round(rt?.hp ?? 0)),
          ammo: rt?.ammo ?? 0,
          reloading: Boolean(rt?.reloading),
          eliminated: Boolean(rt?.eliminated || (rt?.hp ?? 0) <= 0),
          color: f.color,
          isMe: f.playerId === localRoleId,
        };
      });
      const aliveCount = fightersHud.filter((f) => !f.eliminated).length;
      const leftMeta = myFighterMeta ?? fightersList[0];
      const rightMeta = primaryOpponentMeta;
      const leftRt = fightersMapRef.current.get(leftMeta.playerId);
      const rightRt = fightersMapRef.current.get(rightMeta.playerId);

      const activeRemainingSec =
        localPhaseRef.current === 'ACTIVE'
          ? Math.max(
              0,
              Math.ceil(
                (STANDOFF_MAX_DURATION_MS - Math.max(0, elapsedSinceMount - countdownEndMs)) / 1000
              )
            )
          : Math.ceil(STANDOFF_MAX_DURATION_MS / 1000);

      if (replayStandoffRef) {
        const r3 = (v: number) => Math.round(v * 1000) / 1000;
        const recentTracers = tracers
          .filter((tr) => now - tr.createdAt < 260)
          .slice(-8)
          .map((tr) => ({
            origin: [r3(tr.origin[0]), r3(tr.origin[1]), r3(tr.origin[2])] as [number, number, number],
            endPoint: [r3(tr.endPoint[0]), r3(tr.endPoint[1]), r3(tr.endPoint[2])] as [number, number, number],
            isHeadshot: tr.isHeadshot,
          }));
        replayStandoffRef.current = {
          phase: localPhaseRef.current,
          fighters: fightersList.map((f) => {
            const rt = fightersMapRef.current.get(f.playerId);
            return {
              playerId: f.playerId,
              name: f.playerName,
              color: f.color,
              pos: [
                r3(rt?.pos.x ?? 0),
                r3(rt?.pos.y ?? 0),
                r3(rt?.pos.z ?? 0),
              ],
              yaw: r3(rt?.yaw ?? 0),
              pitch: r3(rt?.pitch ?? 0),
              hp: Math.max(0, Math.round(rt?.hp ?? 0)),
              maxHp: STANDOFF_MAX_HP,
              ammo: rt?.ammo ?? 0,
              reloading: Boolean(rt?.reloading),
              crouching: Boolean(rt?.crouching),
              eliminated: Boolean(rt?.eliminated || (rt?.hp ?? 0) <= 0),
            };
          }),
          tracers: recentTracers,
          countdownSec,
        };
      }

      onHudUpdate({
        myHp: Math.max(0, Math.round(leftRt?.hp ?? 0)),
        enemyHp: Math.max(0, Math.round(rightRt?.hp ?? 0)),
        myName: leftMeta.playerName,
        enemyName: rightMeta.playerName,
        ammo: leftRt?.ammo ?? 0,
        enemyAmmo: rightRt?.ammo ?? 0,
        maxAmmo: STANDOFF_MAG_SIZE,
        reloading: Boolean(leftRt?.reloading),
        enemyReloading: Boolean(rightRt?.reloading),
        reloadProgress: reloadProgressRef.current,
        crouching: Boolean(leftRt?.crouching),
        riftFlashOpacity,
        pointerLocked: pointerLockedRef.current,
        hitMarker:
          hitMarkerRef.current && now - hitMarkerRef.current.id < 180
            ? hitMarkerRef.current
            : null,
        damageFlashId: damageFlashIdRef.current,
        phase: localPhaseRef.current,
        introStage,
        countdownSec,
        timeRemainingSec: activeRemainingSec,
        fightFlash,
        isParticipant: isParticipant && !myEliminatedRef.current,
        isFreeForAll: Boolean(standoff.isFreeForAll),
        myEliminated: myEliminatedRef.current,
        aliveCount,
        totalFighters: fightersList.length,
        fighters: fightersHud,
        winnerName: standoff.winnerName ?? null,
        loserName: standoff.loserName ?? null,
        reason: standoff.reason ?? null,
      });
    }
  });

  const isSpectatingNow = !isParticipant || myEliminated;

  return (
    <group>
      {/* Fortnite Dimensional Rifts above EVERY fighter's tower spawn! */}
      {fightersList.map((f) => (
        <FortniteRift3D
          key={`rift-${f.playerId}`}
          position={[f.spawn[0], f.spawn[1] + 1.35, f.spawn[2]]}
          scale={0.95}
          active={soldierRiftsOpen}
        />
      ))}

      {/* Personal Camera Fortnite Rift (each duelist dives straight into this rift to enter 1st-person!) */}
      {isParticipant && !myEliminated && (
        <FortniteRift3D
          position={cameraRiftPos}
          scale={1.55}
          active={camRiftOpen}
          faceCamera
        />
      )}

      {/* Exit Fortnite Rifts above EVERY soldier's live body position during Outro! */}
      {exitBodyRifts.map((r) => (
        <FortniteRift3D
          key={`exit-body-rift-${r.id}`}
          position={r.pos}
          scale={0.95}
          active={exitBodyRiftsOpen}
        />
      ))}

      {/* Personal Camera Exit Rift (winner dives straight into this Rift from 1st-person to return to sky view!) */}
      {exitCamRiftPos && (
        <FortniteRift3D
          position={exitCamRiftPos}
          scale={1.35}
          active={exitCamRiftOpen}
          faceCamera
        />
      )}

      {/* First-Person 6-Shot Revolver Viewmodel (stays visible during winner's 1st-person Rift exit!) */}
      {isParticipant && !myEliminated && inFirstPerson && myFighterMeta && (
        <FirstPersonRevolver
          teamColor={myFighterMeta.color}
          recoilRef={recoilRef}
          cylinderAngleRef={cylinderAngleRef}
          walkPhaseRef={walkPhaseRef}
          walkingRef={walkingRef}
          crouchBlendRef={crouchBlendRef}
          reloadProgressRef={reloadProgressRef}
          muzzleFlashUntilRef={muzzleFlashUntilRef}
        />
      )}

      {/* Miniature Toy Soldiers for ALL participating fighters */}
      {fightersList.map((f) => {
        const isMe = f.playerId === localRoleId;
        if (isMe && inFirstPerson && !myEliminated) return null;
        const rt = fightersMapRef.current.get(f.playerId);
        const isDefeated = Boolean(
          (standoff.phase === 'OUTRO' && standoff.winnerId && standoff.winnerId !== f.playerId) ||
            rt?.eliminated ||
            (rt?.hp ?? 0) <= 0
        );
        return (
          <MiniatureSoldierMesh
            key={`soldier-${f.playerId}`}
            playerId={f.playerId}
            name={f.playerName}
            teamColor={f.color}
            helmetColor={f.helmetColor}
            xrayColor={f.xrayColor}
            showXrayThroughWalls={!isMe && standoff.phase !== 'OUTRO'}
            fightersMapRef={fightersMapRef}
            isDefeated={isDefeated}
            visible={soldiersVisible}
            dropOffsetYRef={dropOffsetYRef}
            scaleMultRef={soldierScaleMultRef}
            showSpectatorName={isSpectatingNow}
            damagePopup={damageByPlayer[f.playerId] ?? null}
          />
        );
      })}

      {/* Live Glowing 3D Bullet Tracers */}
      {tracers.map((tr) => (
        <BulletTracerMesh key={tr.id} tracer={tr} />
      ))}
    </group>
  );
}
