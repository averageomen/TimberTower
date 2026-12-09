import { useEffect, useMemo, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { soundEngine } from '../audio/soundEngine';
import {
  BLOCK_HEIGHT,
  BLOCK_LENGTH,
  BLOCK_WIDTH,
  BlockState,
  sampleStandoffTowerFloorY,
  STANDOFF_BODY_DAMAGE,
  STANDOFF_HEADSHOT_DAMAGE,
  STANDOFF_INTRO_MS,
  STANDOFF_MAG_SIZE,
  STANDOFF_MAX_HP,
  STANDOFF_OUTRO_MS,
  STANDOFF_RELOAD_MS,
  StandoffHitPayload,
  StandoffHudSnapshot,
  StandoffPosePayload,
  StandoffShotPayload,
  StandoffState,
  Vec3,
} from '../types';

const EYE_HEIGHT = 0.88;
const SOLDIER_HEIGHT = 1.06;
const HEAD_CENTER_Y = 0.9;
const HEAD_RADIUS = 0.21;
const BODY_RADIUS = 0.27;
const BODY_MIN_Y = 0.05;
const BODY_MAX_Y = 0.78;
const MOVE_SPEED = 2.65;
const JUMP_VELOCITY = 5.45;
const GRAVITY = 15.2;
const FIRE_INTERVAL_MS = 108; // ~9.25 rounds/sec AR cadence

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
  lastShotAt: number;
  grounded: boolean;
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

/** Ray-vs-OBB test against the top Jenga blocks so incomplete top blocks provide real cover. */
function raycastTopBlocks(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  topBlocks: readonly BlockState[],
  maxDist: number
): number | null {
  let closest = maxDist;
  let hit = false;
  const hx = BLOCK_WIDTH / 2;
  const hy = BLOCK_HEIGHT / 2;
  const hz = BLOCK_LENGTH / 2;

  for (const b of topBlocks) {
    if (b.isRemoved) continue;
    const [bx, by, bz] = b.position;
    const [qx, qy, qz, qw] = b.quaternion;
    const yaw = Math.atan2(2 * (qw * qy + qx * qz), 1 - 2 * (qy * qy + qz * qz));
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);

    const relOx = origin.x - bx;
    const relOy = origin.y - by;
    const relOz = origin.z - bz;
    const lox = relOx * cos - relOz * sin;
    const loz = relOx * sin + relOz * cos;
    const ldx = dir.x * cos - dir.z * sin;
    const ldz = dir.x * sin + dir.z * cos;

    let tmin = 0.05;
    let tmax = closest;
    const axes: Array<[number, number, number]> = [
      [lox, ldx, hx],
      [relOy, dir.y, hy],
      [loz, ldz, hz],
    ];
    let valid = true;
    for (const [o, d, h] of axes) {
      if (Math.abs(d) < 1e-6) {
        if (o < -h || o > h) {
          valid = false;
          break;
        }
      } else {
        const inv = 1 / d;
        let t1 = (-h - o) * inv;
        let t2 = (h - o) * inv;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) {
          valid = false;
          break;
        }
      }
    }
    if (valid && tmin < closest) {
      closest = tmin;
      hit = true;
    }
  }
  return hit ? closest : null;
}

/** Pushes horizontal movement out of taller step blocks (incomplete top layer blocks act as cover/steps). */
function resolveHorizontalBlockCollision(
  x: number,
  z: number,
  feetY: number,
  topBlocks: readonly BlockState[]
): [number, number] {
  let outX = x;
  let outZ = z;
  const pad = 0.2;
  const hx = BLOCK_WIDTH / 2 + pad;
  const hz = BLOCK_LENGTH / 2 + pad;

  for (const b of topBlocks) {
    if (b.isRemoved) continue;
    const [bx, by, bz] = b.position;
    const topY = by + BLOCK_HEIGHT / 2;
    const botY = by - BLOCK_HEIGHT / 2;
    // Only collide horizontally with blocks taller than our step-up threshold
    if (topY <= feetY + 0.36 || botY >= feetY + SOLDIER_HEIGHT) continue;
    const [qx, qy, qz, qw] = b.quaternion;
    const yaw = Math.atan2(2 * (qw * qy + qx * qz), 1 - 2 * (qy * qy + qz * qz));
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const dx = outX - bx;
    const dz = outZ - bz;
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) < hx && Math.abs(lz) < hz) {
      const penX = hx - Math.abs(lx);
      const penZ = hz - Math.abs(lz);
      let nlx = lx;
      let nlz = lz;
      if (penX < penZ) {
        nlx = lx >= 0 ? hx : -hx;
      } else {
        nlz = lz >= 0 ? hz : -hz;
      }
      // Rotate back to world (+yaw)
      outX = bx + nlx * cos + nlz * sin;
      outZ = bz - nlx * sin + nlz * cos;
    }
  }
  return [outX, outZ];
}

/**
 * Detailed First-Person Assault Rifle Viewmodel attached to the duelist's camera.
 * Features tactical receiver, Picatinny handguard, red-dot optic, foregrip, animated 30-rd magazine,
 * reciprocating bolt, gloved soldier hands, muzzle flash starburst, walk bob, recoil & 3s reload animation.
 */
function FirstPersonAssaultRifle({
  teamColor,
  recoilRef,
  walkPhaseRef,
  walkingRef,
  reloadProgressRef,
  muzzleFlashUntilRef,
}: {
  teamColor: string;
  recoilRef: React.MutableRefObject<number>;
  walkPhaseRef: React.MutableRefObject<number>;
  walkingRef: React.MutableRefObject<boolean>;
  reloadProgressRef: React.MutableRefObject<number>;
  muzzleFlashUntilRef: React.MutableRefObject<number>;
}) {
  const { camera } = useThree();
  const rootRef = useRef<THREE.Group>(null);
  const gunPivotRef = useRef<THREE.Group>(null);
  const magRef = useRef<THREE.Group>(null);
  const boltRef = useRef<THREE.Mesh>(null);
  const flashRef = useRef<THREE.Group>(null);
  const flashLightRef = useRef<THREE.PointLight>(null);

  useFrame(({ clock }) => {
    const root = rootRef.current;
    const pivot = gunPivotRef.current;
    if (!root || !pivot) return;

    root.position.copy(camera.position);
    root.quaternion.copy(camera.quaternion);

    const t = clock.elapsedTime;
    const recoil = recoilRef.current;
    const reloadP = reloadProgressRef.current; // 0 = not reloading, >0..1 = reloading
    const walkBob = walkingRef.current ? 1 : 0;
    const wp = walkPhaseRef.current;

    const bobX = Math.cos(wp) * 0.012 * walkBob + Math.sin(t * 1.6) * 0.002;
    const bobY = Math.abs(Math.sin(wp)) * -0.014 * walkBob + Math.cos(t * 2.1) * 0.002;

    // 3-second reload choreography
    let relRoll = 0;
    let relPitch = 0;
    let relY = 0;
    let relZ = 0;
    let magDropY = 0;
    let magRotX = 0;
    let boltPullZ = 0;

    if (reloadP > 0 && reloadP < 1) {
      if (reloadP < 0.16) {
        const u = reloadP / 0.16;
        relRoll = u * 0.52;
        relPitch = u * 0.24;
        relY = -u * 0.03;
      } else if (reloadP < 0.34) {
        const u = (reloadP - 0.16) / 0.18;
        relRoll = 0.52;
        relPitch = 0.24;
        relY = -0.03;
        magDropY = -u * 0.22;
        magRotX = u * 0.25;
      } else if (reloadP < 0.62) {
        relRoll = 0.54 + Math.sin(t * 5) * 0.03;
        relPitch = 0.24;
        relY = -0.035;
        magDropY = -0.24;
        magRotX = 0.25;
      } else if (reloadP < 0.78) {
        const u = (reloadP - 0.62) / 0.16;
        relRoll = 0.52 * (1 - u * 0.35);
        relPitch = 0.24 + (u > 0.75 ? (1 - u) * 0.18 : 0);
        relY = -0.035 + u * 0.02;
        magDropY = -0.24 * (1 - u);
        magRotX = 0.25 * (1 - u);
      } else if (reloadP < 0.92) {
        const u = (reloadP - 0.78) / 0.14;
        relRoll = 0.34 * (1 - u);
        relPitch = 0.14 * (1 - u);
        boltPullZ = Math.sin(u * Math.PI) * 0.055;
        relZ = Math.sin(u * Math.PI) * 0.014;
      } else {
        const u = (reloadP - 0.92) / 0.08;
        relRoll = 0;
        relPitch = 0.04 * (1 - u);
      }
    }

    pivot.position.set(
      0.225 + bobX,
      -0.2 + bobY + relY - recoil * 0.018,
      -0.44 + recoil * 0.075 + relZ
    );
    pivot.rotation.set(
      0.015 + recoil * 0.15 + relPitch,
      -0.045,
      relRoll + recoil * 0.04
    );

    if (magRef.current) {
      magRef.current.position.y = -0.085 + magDropY;
      magRef.current.rotation.x = 0.18 + magRotX;
    }
    if (boltRef.current) {
      boltRef.current.position.z = -0.015 + Math.max(recoil * 0.042, boltPullZ);
    }

    const nowMs = performance.now();
    const showFlash = nowMs < muzzleFlashUntilRef.current;
    if (flashRef.current) {
      flashRef.current.visible = showFlash;
      if (showFlash) {
        flashRef.current.rotation.z = t * 47;
        const s = 0.85 + Math.random() * 0.45;
        flashRef.current.scale.set(s, s, s);
      }
    }
    if (flashLightRef.current) {
      flashLightRef.current.intensity = showFlash ? 16 : 0;
    }
  });

  return (
    <group ref={rootRef}>
      <group ref={gunPivotRef} position={[0.225, -0.2, -0.44]}>
        {/* Upper & Lower Receiver */}
        <mesh position={[0, 0.01, -0.02]} renderOrder={50}>
          <boxGeometry args={[0.058, 0.078, 0.24]} />
          <meshStandardMaterial color="#1f2937" roughness={0.35} metalness={0.78} />
        </mesh>
        {/* Top Picatinny Rail */}
        <mesh position={[0, 0.053, -0.07]} renderOrder={50}>
          <boxGeometry args={[0.032, 0.012, 0.34]} />
          <meshStandardMaterial color="#111827" roughness={0.4} metalness={0.85} />
        </mesh>
        {/* Tactical Slotted Handguard */}
        <mesh position={[0, 0.016, -0.23]} renderOrder={50}>
          <boxGeometry args={[0.052, 0.058, 0.22]} />
          <meshStandardMaterial color="#27272a" roughness={0.42} metalness={0.72} />
        </mesh>
        {/* Team Accent Stripe along Handguard */}
        <mesh position={[-0.027, 0.022, -0.22]} renderOrder={50}>
          <boxGeometry args={[0.004, 0.014, 0.17]} />
          <meshStandardMaterial
            color={teamColor}
            emissive={teamColor}
            emissiveIntensity={0.45}
            roughness={0.3}
          />
        </mesh>
        {/* Fluted Barrel & Compensator */}
        <mesh position={[0, 0.018, -0.41]} rotation={[Math.PI / 2, 0, 0]} renderOrder={50}>
          <cylinderGeometry args={[0.012, 0.014, 0.19, 12]} />
          <meshStandardMaterial color="#0f172a" roughness={0.28} metalness={0.92} />
        </mesh>
        <mesh position={[0, 0.018, -0.51]} rotation={[Math.PI / 2, 0, 0]} renderOrder={50}>
          <cylinderGeometry args={[0.018, 0.015, 0.048, 12]} />
          <meshStandardMaterial color="#334155" roughness={0.3} metalness={0.9} />
        </mesh>
        {/* Holographic Red-Dot Sight Housing + Glowing Reticle */}
        <group position={[0, 0.082, -0.03]}>
          <mesh position={[0, -0.018, 0]} renderOrder={50}>
            <boxGeometry args={[0.044, 0.018, 0.088]} />
            <meshStandardMaterial color="#111827" roughness={0.38} metalness={0.8} />
          </mesh>
          <mesh position={[-0.021, 0.008, 0]} renderOrder={50}>
            <boxGeometry args={[0.007, 0.044, 0.072]} />
            <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.82} />
          </mesh>
          <mesh position={[0.021, 0.008, 0]} renderOrder={50}>
            <boxGeometry args={[0.007, 0.044, 0.072]} />
            <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.82} />
          </mesh>
          <mesh position={[0, 0.028, 0]} renderOrder={50}>
            <boxGeometry args={[0.048, 0.007, 0.072]} />
            <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.82} />
          </mesh>
          {/* Sight Glass + Glowing Red Dot */}
          <mesh position={[0, 0.008, 0]} renderOrder={51}>
            <planeGeometry args={[0.036, 0.034]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.14} depthWrite={false} />
          </mesh>
          <mesh position={[0, 0.008, -0.005]} renderOrder={52}>
            <sphereGeometry args={[0.0032, 8, 8]} />
            <meshBasicMaterial color="#ef4444" />
          </mesh>
        </group>
        {/* Reciprocating Charging Bolt */}
        <mesh ref={boltRef} position={[0.032, 0.024, -0.015]} renderOrder={50}>
          <boxGeometry args={[0.014, 0.018, 0.052]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.22} metalness={0.92} />
        </mesh>
        {/* Curved 30-Round Magazine (animates out & in on reload!) */}
        <group ref={magRef} position={[0, -0.085, -0.09]} rotation={[0.18, 0, 0]}>
          <mesh renderOrder={50}>
            <boxGeometry args={[0.036, 0.14, 0.062]} />
            <meshStandardMaterial color="#18181b" roughness={0.5} metalness={0.62} />
          </mesh>
          <mesh position={[0, -0.03, 0]} renderOrder={50}>
            <boxGeometry args={[0.039, 0.014, 0.065]} />
            <meshStandardMaterial color={teamColor} roughness={0.4} metalness={0.3} />
          </mesh>
        </group>
        {/* Pistol Grip */}
        <mesh position={[0, -0.072, 0.048]} rotation={[-0.28, 0, 0]} renderOrder={50}>
          <boxGeometry args={[0.04, 0.105, 0.048]} />
          <meshStandardMaterial color="#1c1917" roughness={0.75} metalness={0.2} />
        </mesh>
        {/* Angled Tactical Foregrip */}
        <mesh position={[0, -0.042, -0.23]} rotation={[0.25, 0, 0]} renderOrder={50}>
          <boxGeometry args={[0.034, 0.068, 0.036]} />
          <meshStandardMaterial color="#1c1917" roughness={0.72} metalness={0.25} />
        </mesh>
        {/* Buttstock */}
        <mesh position={[0, 0.002, 0.16]} renderOrder={50}>
          <boxGeometry args={[0.046, 0.088, 0.16]} />
          <meshStandardMaterial color="#27272a" roughness={0.55} metalness={0.45} />
        </mesh>
        {/* Gloved Left Support Hand & Tactical Sleeve */}
        <mesh position={[-0.025, -0.055, -0.22]} rotation={[0.2, 0.35, -0.25]} renderOrder={50}>
          <boxGeometry args={[0.056, 0.055, 0.085]} />
          <meshStandardMaterial color="#292524" roughness={0.82} />
        </mesh>
        <mesh position={[-0.09, -0.12, -0.14]} rotation={[0.45, 0.55, -0.35]} renderOrder={50}>
          <cylinderGeometry args={[0.034, 0.04, 0.22, 10]} />
          <meshStandardMaterial color={teamColor} roughness={0.7} />
        </mesh>
        {/* Gloved Right Trigger Hand */}
        <mesh position={[0.012, -0.075, 0.055]} renderOrder={50}>
          <boxGeometry args={[0.054, 0.058, 0.068]} />
          <meshStandardMaterial color="#292524" roughness={0.82} />
        </mesh>
        {/* Muzzle Flash Starburst + Dynamic Flash Light */}
        <pointLight
          ref={flashLightRef}
          position={[0, 0.02, -0.56]}
          color="#fbbf24"
          intensity={0}
          distance={6}
        />
        <group ref={flashRef} position={[0, 0.018, -0.56]} visible={false}>
          <mesh renderOrder={53}>
            <planeGeometry args={[0.24, 0.06]} />
            <meshBasicMaterial
              color="#fef08a"
              transparent
              opacity={0.94}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 3]} renderOrder={53}>
            <planeGeometry args={[0.22, 0.055]} />
            <meshBasicMaterial
              color="#fb923c"
              transparent
              opacity={0.9}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <mesh rotation={[0, 0, -Math.PI / 3]} renderOrder={53}>
            <planeGeometry args={[0.22, 0.055]} />
            <meshBasicMaterial
              color="#fde047"
              transparent
              opacity={0.9}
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
 * Miniature Toy Soldier 3D Figurine rendered on top of the Jenga tower:
 * Visible to the opposing FPS player AND to all spectators watching from the orbital camera!
 */
function MiniatureSoldierMesh({
  name,
  teamColor,
  helmetColor,
  runtimeRef,
  isDefeated,
  showSpectatorName,
  damagePopup,
}: {
  name: string;
  teamColor: string;
  helmetColor: string;
  runtimeRef: React.MutableRefObject<SoldierRuntime>;
  isDefeated: boolean;
  showSpectatorName: boolean;
  damagePopup: FloatingDamageState | null;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const bodyTiltRef = useRef<THREE.Group>(null);
  const aimPivotRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const muzzleFlashRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const rt = runtimeRef.current;
    if (rootRef.current) {
      rootRef.current.position.copy(rt.pos);
      rootRef.current.rotation.y = rt.yaw + Math.PI;
    }
    if (bodyTiltRef.current) {
      const targetFall = isDefeated ? -Math.PI / 2 : 0;
      bodyTiltRef.current.rotation.x = THREE.MathUtils.lerp(
        bodyTiltRef.current.rotation.x,
        targetFall,
        0.16
      );
    }
    if (aimPivotRef.current) {
      aimPivotRef.current.rotation.x = -rt.pitch;
    }
    const stride = rt.walking && !isDefeated ? Math.sin(clock.elapsedTime * 13) * 0.55 : 0;
    if (leftLegRef.current) {
      leftLegRef.current.rotation.x = THREE.MathUtils.lerp(
        leftLegRef.current.rotation.x,
        stride,
        0.25
      );
    }
    if (rightLegRef.current) {
      rightLegRef.current.rotation.x = THREE.MathUtils.lerp(
        rightLegRef.current.rotation.x,
        -stride,
        0.25
      );
    }
    if (muzzleFlashRef.current) {
      const show = performance.now() - rt.lastShotAt < 70;
      muzzleFlashRef.current.visible = show;
      if (show) {
        muzzleFlashRef.current.rotation.z = clock.elapsedTime * 50;
      }
    }
  });

  const nowMs = performance.now();
  const showDmg = Boolean(damagePopup && nowMs - damagePopup.lastHitAt < 1550);

  return (
    <group ref={rootRef}>
      <group ref={bodyTiltRef}>
        {/* Miniature Toy Soldier Base Ring (subtle tactical stance highlight) */}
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
            <meshStandardMaterial color="#334155" roughness={0.7} />
          </mesh>
          <mesh position={[0, -0.31, 0.03]} castShadow raycast={() => null}>
            <boxGeometry args={[0.1, 0.085, 0.16]} />
            <meshStandardMaterial color="#1c1917" roughness={0.8} />
          </mesh>
        </group>

        {/* Right Leg + Combat Boot */}
        <group ref={rightLegRef} position={[0.085, 0.36, 0]}>
          <mesh position={[0, -0.14, 0]} castShadow raycast={() => null}>
            <capsuleGeometry args={[0.055, 0.17, 6, 8]} />
            <meshStandardMaterial color="#334155" roughness={0.7} />
          </mesh>
          <mesh position={[0, -0.31, 0.03]} castShadow raycast={() => null}>
            <boxGeometry args={[0.1, 0.085, 0.16]} />
            <meshStandardMaterial color="#1c1917" roughness={0.8} />
          </mesh>
        </group>

        {/* Armored Tactical Torso + Plate Carrier Vest */}
        <mesh position={[0, 0.56, 0]} castShadow raycast={() => null}>
          <boxGeometry args={[0.32, 0.36, 0.2]} />
          <meshStandardMaterial color={teamColor} roughness={0.58} metalness={0.18} />
        </mesh>
        {/* Plate Carrier + Ammo Pouches */}
        <mesh position={[0, 0.57, 0.095]} castShadow raycast={() => null}>
          <boxGeometry args={[0.25, 0.25, 0.05]} />
          <meshStandardMaterial color="#1f2937" roughness={0.68} />
        </mesh>
        {/* Tactical Backpack */}
        <mesh position={[0, 0.57, -0.12]} castShadow raycast={() => null}>
          <boxGeometry args={[0.22, 0.26, 0.09]} />
          <meshStandardMaterial color="#27272a" roughness={0.72} />
        </mesh>

        {/* Head (Exact Headshot Hitbox Target!) */}
        <mesh position={[0, 0.86, 0]} castShadow raycast={() => null}>
          <sphereGeometry args={[0.135, 14, 12]} />
          <meshStandardMaterial color="#f5cba7" roughness={0.6} />
        </mesh>
        {/* Tactical Visor Goggles */}
        <mesh position={[0, 0.87, 0.11]} raycast={() => null}>
          <boxGeometry args={[0.19, 0.065, 0.065]} />
          <meshStandardMaterial
            color="#0f172a"
            emissive={teamColor}
            emissiveIntensity={0.45}
            roughness={0.15}
            metalness={0.85}
          />
        </mesh>
        {/* Tactical Combat Helmet Dome + Brim */}
        <mesh position={[0, 0.915, -0.005]} castShadow raycast={() => null}>
          <sphereGeometry args={[0.162, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
          <meshStandardMaterial color={helmetColor} roughness={0.45} metalness={0.25} />
        </mesh>
        <mesh position={[0, 0.91, 0.04]} rotation={[0.12, 0, 0]} raycast={() => null}>
          <cylinderGeometry args={[0.166, 0.172, 0.035, 16]} />
          <meshStandardMaterial color={helmetColor} roughness={0.48} metalness={0.22} />
        </mesh>

        {/* Pitch-Tracking Arms + Miniature Assault Rifle */}
        <group ref={aimPivotRef} position={[0, 0.66, 0.05]}>
          {/* Right Arm */}
          <mesh position={[0.18, -0.02, 0.12]} rotation={[Math.PI / 2, 0, 0.18]} castShadow raycast={() => null}>
            <capsuleGeometry args={[0.048, 0.18, 6, 8]} />
            <meshStandardMaterial color={teamColor} roughness={0.62} />
          </mesh>
          {/* Left Support Arm */}
          <mesh position={[-0.12, -0.03, 0.22]} rotation={[Math.PI / 2, 0, -0.45]} castShadow raycast={() => null}>
            <capsuleGeometry args={[0.046, 0.2, 6, 8]} />
            <meshStandardMaterial color={teamColor} roughness={0.62} />
          </mesh>
          {/* Miniature 3D Assault Rifle */}
          <group position={[0.11, -0.02, 0.28]}>
            <mesh castShadow raycast={() => null}>
              <boxGeometry args={[0.065, 0.085, 0.42]} />
              <meshStandardMaterial color="#18181b" roughness={0.35} metalness={0.8} />
            </mesh>
            {/* Barrel */}
            <mesh position={[0, 0.01, 0.28]} rotation={[Math.PI / 2, 0, 0]} castShadow raycast={() => null}>
              <cylinderGeometry args={[0.016, 0.018, 0.2, 8]} />
              <meshStandardMaterial color="#0f172a" roughness={0.25} metalness={0.92} />
            </mesh>
            {/* Magazine */}
            <mesh position={[0, -0.09, 0.04]} rotation={[-0.15, 0, 0]} raycast={() => null}>
              <boxGeometry args={[0.042, 0.12, 0.065]} />
              <meshStandardMaterial color="#27272a" roughness={0.5} metalness={0.65} />
            </mesh>
            {/* Red-dot optic */}
            <mesh position={[0, 0.065, -0.02]} raycast={() => null}>
              <boxGeometry args={[0.045, 0.04, 0.085]} />
              <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.8} />
            </mesh>
            {/* Live Muzzle Flash */}
            <mesh ref={muzzleFlashRef} position={[0, 0.01, 0.41]} visible={false} raycast={() => null}>
              <octahedronGeometry args={[0.11, 0]} />
              <meshBasicMaterial color="#fde047" transparent opacity={0.95} />
            </mesh>
          </group>
        </group>
      </group>

      {/* Spectator Nametag Only (HP bars are shown solely in the UI) */}
      {showSpectatorName && (
        <Html position={[0, 1.32, 0]} center distanceFactor={11} zIndexRange={[18, 0]}>
          <div className="pointer-events-none whitespace-nowrap rounded bg-stone-950/85 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-100 shadow">
            {name}
          </div>
        </Html>
      )}

      {/* Fortnite-Style Accumulating Damage Counter floating above the Hit Player */}
      {showDmg && damagePopup && (
        <Html
          key={`dmg-${damagePopup.seq}`}
          position={[0.18, 1.24, 0]}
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

/** Fast glowing 3D bullet tracer streak from muzzle to impact point (visible to both fighters & spectators). */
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
        <cylinderGeometry args={[0.012, 0.012, len, 6]} />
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
  myPlayerId: string | null;
  isLocalMode: boolean;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  incomingPoseRef: React.MutableRefObject<Map<string, StandoffPosePayload>>;
  incomingShotsRef: React.MutableRefObject<StandoffShotPayload[]>;
  incomingHitsRef: React.MutableRefObject<StandoffHitPayload[]>;
  onSendPose: (pose: StandoffPosePayload) => void;
  onSendShot: (shot: StandoffShotPayload) => void;
  onSendHit: (hit: StandoffHitPayload) => void;
  onHudUpdate: (snapshot: StandoffHudSnapshot) => void;
  onStandoffResolve: (
    winnerId: string,
    loserId: string,
    reason: 'ELIMINATED' | 'FELL_OFF'
  ) => void;
  onStandoffOutroDone: () => void;
}

export function StandoffArena3D({
  standoff,
  blocks,
  myPlayerId,
  isLocalMode,
  controlsRef,
  incomingPoseRef,
  incomingShotsRef,
  incomingHitsRef,
  onSendPose,
  onSendShot,
  onSendHit,
  onHudUpdate,
  onStandoffResolve,
  onStandoffOutroDone,
}: StandoffArena3DProps) {
  const { camera, gl } = useThree();

  const isChallenger = myPlayerId === standoff.challengerId;
  const isOpponent = myPlayerId === standoff.opponentId;
  const isParticipant = isChallenger || isOpponent;
  const localRoleId = isParticipant ? myPlayerId! : null;
  const enemyRoleId = isChallenger
    ? standoff.opponentId
    : isOpponent
      ? standoff.challengerId
      : null;

  const topBlocks = useMemo(() => {
    const active = blocks.filter((b) => !b.isRemoved);
    let maxLayer = 0;
    for (const b of active) {
      if (b.layer > maxLayer) maxLayer = b.layer;
    }
    return active.filter((b) => b.layer >= Math.max(0, maxLayer - 2));
  }, [blocks]);

  const initialYawFor = (from: Vec3, to: Vec3) => Math.atan2(from[0] - to[0], from[2] - to[2]);

  const challengerRef = useRef<SoldierRuntime>({
    pos: new THREE.Vector3(...standoff.challengerSpawn),
    velY: 0,
    yaw: initialYawFor(standoff.challengerSpawn, standoff.opponentSpawn),
    pitch: 0,
    hp: STANDOFF_MAX_HP,
    ammo: STANDOFF_MAG_SIZE,
    reloading: false,
    reloadStartedAt: 0,
    walking: false,
    lastShotAt: 0,
    grounded: true,
  });
  const opponentRef = useRef<SoldierRuntime>({
    pos: new THREE.Vector3(...standoff.opponentSpawn),
    velY: 0,
    yaw: initialYawFor(standoff.opponentSpawn, standoff.challengerSpawn),
    pitch: 0,
    hp: STANDOFF_MAX_HP,
    ammo: STANDOFF_MAG_SIZE,
    reloading: false,
    reloadStartedAt: 0,
    walking: false,
    lastShotAt: 0,
    grounded: true,
  });

  const savedCamPosRef = useRef<THREE.Vector3>(camera.position.clone());
  const savedTargetRef = useRef<THREE.Vector3>(
    controlsRef.current ? controlsRef.current.target.clone() : new THREE.Vector3(0, standoff.towerTopY * 0.5, 0)
  );
  const outroStartCamPosRef = useRef<THREE.Vector3 | null>(null);
  const outroStartCamQuatRef = useRef<THREE.Quaternion | null>(null);
  const mountedAtRef = useRef<number>(performance.now());
  const outroStartedPerfRef = useRef<number | null>(null);
  const outroDoneSentRef = useRef<boolean>(false);
  const resolvedSentRef = useRef<boolean>(false);

  const keysRef = useRef<Set<string>>(new Set());
  const mouseDownRef = useRef<boolean>(false);
  const pointerLockedRef = useRef<boolean>(false);
  const recoilRef = useRef<number>(0);
  const walkPhaseRef = useRef<number>(0);
  const walkingRef = useRef<boolean>(false);
  const reloadProgressRef = useRef<number>(0);
  const reloadStageFiredRef = useRef<number>(0);
  const muzzleFlashUntilRef = useRef<number>(0);
  const consecutiveShotsRef = useRef<number>(0);
  const lastPoseSentRef = useRef<number>(0);
  const lastHudSentRef = useRef<number>(0);
  const hitMarkerRef = useRef<{ isHeadshot: boolean; id: number } | null>(null);
  const damageFlashIdRef = useRef<number>(0);
  const localPhaseRef = useRef<'INTRO' | 'ACTIVE' | 'OUTRO'>('INTRO');

  // Local AI bot state (when testing in Local Mode)
  const botStrafeDirRef = useRef<number>(1);
  const botNextChangeRef = useRef<number>(0);
  const botBurstRemainingRef = useRef<number>(4);
  const botNextBurstAtRef = useRef<number>(0);

  const [tracers, setTracers] = useState<TracerVisual[]>([]);
  const [damageByPlayer, setDamageByPlayer] = useState<Record<string, FloatingDamageState>>({});
  const damageMapRef = useRef<Record<string, FloatingDamageState>>({});
  const tracerIdRef = useRef<number>(1);

  // Reset per-standoff state when standoff.id changes
  useEffect(() => {
    mountedAtRef.current = performance.now();
    outroStartedPerfRef.current = null;
    outroStartCamPosRef.current = null;
    outroStartCamQuatRef.current = null;
    outroDoneSentRef.current = false;
    resolvedSentRef.current = false;
    localPhaseRef.current = 'INTRO';
    savedCamPosRef.current.copy(camera.position);
    if (controlsRef.current) {
      savedTargetRef.current.copy(controlsRef.current.target);
    }
    challengerRef.current = {
      pos: new THREE.Vector3(...standoff.challengerSpawn),
      velY: 0,
      yaw: initialYawFor(standoff.challengerSpawn, standoff.opponentSpawn),
      pitch: 0,
      hp: STANDOFF_MAX_HP,
      ammo: STANDOFF_MAG_SIZE,
      reloading: false,
      reloadStartedAt: 0,
      walking: false,
      lastShotAt: 0,
      grounded: true,
    };
    opponentRef.current = {
      pos: new THREE.Vector3(...standoff.opponentSpawn),
      velY: 0,
      yaw: initialYawFor(standoff.opponentSpawn, standoff.challengerSpawn),
      pitch: 0,
      hp: STANDOFF_MAX_HP,
      ammo: STANDOFF_MAG_SIZE,
      reloading: false,
      reloadStartedAt: 0,
      walking: false,
      lastShotAt: 0,
      grounded: true,
    };
    damageMapRef.current = {};
    setDamageByPlayer({});
    setTracers([]);
  }, [standoff.id]);

  // Trigger outro transition when standoff.phase flips to OUTRO
  useEffect(() => {
    if (standoff.phase === 'OUTRO') {
      localPhaseRef.current = 'OUTRO';
      outroStartedPerfRef.current = performance.now();
      outroStartCamPosRef.current = camera.position.clone();
      outroStartCamQuatRef.current = camera.quaternion.clone();
      mouseDownRef.current = false;
      if (isParticipant && document.pointerLockElement === gl.domElement) {
        try {
          document.exitPointerLock();
        } catch {
          // ignore
        }
      }
      if (isParticipant && standoff.winnerId) {
        soundEngine.playStandoffOutcome(standoff.winnerId === myPlayerId);
      }
    }
  }, [standoff.phase, standoff.winnerId, isParticipant, myPlayerId, camera, gl.domElement]);

  // FPS Input Listeners (WASD, Space, R reload, Pointer Lock mouse look, Left-Click fire)
  useEffect(() => {
    if (!isParticipant) return;
    const canvas = gl.domElement;

    const startReload = () => {
      const myRt = isChallenger ? challengerRef.current : opponentRef.current;
      if (
        localPhaseRef.current !== 'ACTIVE' ||
        myRt.reloading ||
        myRt.ammo >= STANDOFF_MAG_SIZE ||
        myRt.hp <= 0
      ) {
        return;
      }
      myRt.reloading = true;
      myRt.reloadStartedAt = performance.now();
      reloadStageFiredRef.current = 1;
      soundEngine.playStandoffReload('MAG_OUT');
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const key = e.key.toLowerCase();
      keysRef.current.add(key);
      if (key === ' ') {
        e.preventDefault();
        const myRt = isChallenger ? challengerRef.current : opponentRef.current;
        if (localPhaseRef.current === 'ACTIVE' && myRt.grounded && myRt.hp > 0) {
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
      if (localPhaseRef.current !== 'ACTIVE') return;
      const locked = document.pointerLockElement === canvas;
      if (!locked && (e.buttons & 2) === 0) return;
      const myRt = isChallenger ? challengerRef.current : opponentRef.current;
      const sensitivity = 0.0022;
      myRt.yaw -= e.movementX * sensitivity;
      myRt.pitch = THREE.MathUtils.clamp(
        myRt.pitch - e.movementY * sensitivity,
        -1.22,
        1.22
      );
    };

    const onMouseDown = (e: MouseEvent) => {
      if (localPhaseRef.current === 'OUTRO') return;
      if (e.button === 0) {
        if (document.pointerLockElement !== canvas) {
          try {
            canvas.requestPointerLock?.();
          } catch {
            // ignore
          }
        }
        mouseDownRef.current = true;
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        mouseDownRef.current = false;
        consecutiveShotsRef.current = 0;
      }
    };

    const onPointerLockChange = () => {
      pointerLockedRef.current = document.pointerLockElement === canvas;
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
  }, [isParticipant, isChallenger, gl.domElement]);

  // Helper to record accumulating Fortnite-style damage popup over a hit soldier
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
    setTracers((prev) => [...prev.filter((tr) => now - tr.createdAt < 180), tObj].slice(-18));
  };

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const now = performance.now();

    // 1. Prune expired tracers & damage popups cleanly
    const elapsedSinceMount = now - mountedAtRef.current;
    if (standoff.phase !== 'OUTRO') {
      localPhaseRef.current = elapsedSinceMount < STANDOFF_INTRO_MS ? 'INTRO' : 'ACTIVE';
    } else {
      localPhaseRef.current = 'OUTRO';
    }

    // 2. Consume incoming online poses, shots, and hits
    if (!isLocalMode) {
      const cPose = incomingPoseRef.current.get(standoff.challengerId);
      if (cPose && cPose.standoffId === standoff.id && !isChallenger) {
        const rt = challengerRef.current;
        rt.pos.lerp(new THREE.Vector3(...cPose.position), 0.35);
        rt.yaw = cPose.yaw;
        rt.pitch = cPose.pitch;
        rt.hp = Math.min(rt.hp, cPose.hp);
        rt.ammo = cPose.ammo;
        rt.reloading = cPose.reloading;
        rt.walking = cPose.walking;
      }
      const oPose = incomingPoseRef.current.get(standoff.opponentId);
      if (oPose && oPose.standoffId === standoff.id && !isOpponent) {
        const rt = opponentRef.current;
        rt.pos.lerp(new THREE.Vector3(...oPose.position), 0.35);
        rt.yaw = oPose.yaw;
        rt.pitch = oPose.pitch;
        rt.hp = Math.min(rt.hp, oPose.hp);
        rt.ammo = oPose.ammo;
        rt.reloading = oPose.reloading;
        rt.walking = oPose.walking;
      }

      if (incomingShotsRef.current.length > 0) {
        const batch = incomingShotsRef.current.splice(0, incomingShotsRef.current.length);
        for (const shot of batch) {
          if (shot.standoffId !== standoff.id) continue;
          if (shot.shooterId === localRoleId) continue;
          const shooterRt =
            shot.shooterId === standoff.challengerId
              ? challengerRef.current
              : opponentRef.current;
          shooterRt.lastShotAt = now;
          pushTracer(shot.origin, shot.endPoint, Boolean(shot.isHeadshot));
          soundEngine.playStandoffShot(false);
        }
      }

      if (incomingHitsRef.current.length > 0) {
        const hits = incomingHitsRef.current.splice(0, incomingHitsRef.current.length);
        for (const hit of hits) {
          if (hit.standoffId !== standoff.id) continue;
          const victimRt =
            hit.targetId === standoff.challengerId
              ? challengerRef.current
              : opponentRef.current;
          victimRt.hp = Math.max(0, Math.min(victimRt.hp, hit.newHp));
          recordDamagePopup(hit.targetId, hit.damage, hit.isHeadshot, hit.hitPoint);
          if (hit.targetId === localRoleId) {
            damageFlashIdRef.current += 1;
            soundEngine.playStandoffHit(hit.isHeadshot);
            if (victimRt.hp <= 0 && !resolvedSentRef.current && enemyRoleId) {
              resolvedSentRef.current = true;
              onStandoffResolve(enemyRoleId, localRoleId, 'ELIMINATED');
            }
          }
        }
      }
    }

    // 3. Local Mode Tactical Bot Opponent (so Standoff is fully playable & testable in Local Mode!)
    if (isLocalMode && localPhaseRef.current === 'ACTIVE' && !resolvedSentRef.current) {
      const bot = opponentRef.current;
      const player = challengerRef.current;
      if (bot.hp > 0 && player.hp > 0) {
        const dx = player.pos.x - bot.pos.x;
        const dz = player.pos.z - bot.pos.z;
        const targetYaw = Math.atan2(-dx, -dz);
        bot.yaw = targetYaw;
        const horizDist = Math.max(0.4, Math.hypot(dx, dz));
        bot.pitch = THREE.MathUtils.clamp(
          Math.atan2(player.pos.y - bot.pos.y, horizDist),
          -0.6,
          0.6
        );

        if (now > botNextChangeRef.current) {
          botStrafeDirRef.current = Math.random() < 0.5 ? -1 : 1;
          botNextChangeRef.current = now + 750 + Math.random() * 900;
        }
        const rightX = Math.cos(bot.yaw);
        const rightZ = -Math.sin(bot.yaw);
        const candX = bot.pos.x + rightX * botStrafeDirRef.current * 1.45 * dt;
        const candZ = bot.pos.z + rightZ * botStrafeDirRef.current * 1.45 * dt;
        const candFloor = sampleStandoffTowerFloorY(candX, candZ, bot.pos.y, topBlocks, 0.02, 0.36);
        if (Number.isFinite(candFloor) && Math.abs(candFloor - bot.pos.y) < 0.4) {
          bot.pos.x = candX;
          bot.pos.z = candZ;
          bot.pos.y = candFloor;
          bot.walking = true;
        } else {
          botStrafeDirRef.current *= -1;
          bot.walking = false;
        }

        if (bot.reloading) {
          if (now - bot.reloadStartedAt >= STANDOFF_RELOAD_MS) {
            bot.reloading = false;
            bot.ammo = STANDOFF_MAG_SIZE;
          }
        } else if (now >= botNextBurstAtRef.current && now - bot.lastShotAt >= 185) {
          bot.lastShotAt = now;
          bot.ammo = Math.max(0, bot.ammo - 1);
          const originVec = new THREE.Vector3(bot.pos.x, bot.pos.y + 0.72, bot.pos.z);
          const aimVec = new THREE.Vector3(
            player.pos.x - originVec.x + (Math.random() - 0.5) * 0.55,
            player.pos.y + 0.65 - originVec.y + (Math.random() - 0.5) * 0.45,
            player.pos.z - originVec.z + (Math.random() - 0.5) * 0.55
          ).normalize();
          const distToPlayer = originVec.distanceTo(
            new THREE.Vector3(player.pos.x, player.pos.y + 0.65, player.pos.z)
          );
          const blockHit = raycastTopBlocks(originVec, aimVec, topBlocks, distToPlayer);
          const headHit = raySphereDist(
            originVec,
            aimVec,
            new THREE.Vector3(player.pos.x, player.pos.y + HEAD_CENTER_Y, player.pos.z),
            HEAD_RADIUS * 0.8
          );
          const bodyHit = rayCylinderDist(
            originVec,
            aimVec,
            player.pos.x,
            player.pos.z,
            player.pos.y + BODY_MIN_Y,
            player.pos.y + BODY_MAX_Y,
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
          const endVec = originVec
            .clone()
            .addScaledVector(aimVec, hitDist ?? blockHit ?? 24);
          pushTracer(
            [originVec.x, originVec.y, originVec.z],
            [endVec.x, endVec.y, endVec.z],
            isHead
          );
          soundEngine.playStandoffShot(false);
          if (hitDist !== null) {
            const dmg = isHead ? STANDOFF_HEADSHOT_DAMAGE : STANDOFF_BODY_DAMAGE;
            player.hp = Math.max(0, player.hp - dmg);
            damageFlashIdRef.current += 1;
            soundEngine.playStandoffHit(isHead);
            recordDamagePopup(
              standoff.challengerId,
              dmg,
              isHead,
              [endVec.x, endVec.y, endVec.z]
            );
            if (player.hp <= 0 && !resolvedSentRef.current) {
              resolvedSentRef.current = true;
              onStandoffResolve(standoff.opponentId, standoff.challengerId, 'ELIMINATED');
            }
          }
          botBurstRemainingRef.current -= 1;
          if (bot.ammo <= 0) {
            bot.reloading = true;
            bot.reloadStartedAt = now;
          } else if (botBurstRemainingRef.current <= 0) {
            botBurstRemainingRef.current = 3 + Math.floor(Math.random() * 4);
            botNextBurstAtRef.current = now + 520 + Math.random() * 550;
          }
        }
      }
    }

    // 4. Local Participant FPS Simulation, Shooting, Reloading & Camera Control
    if (isParticipant && localRoleId && enemyRoleId) {
      const myRt = isChallenger ? challengerRef.current : opponentRef.current;
      const enemyRt = isChallenger ? opponentRef.current : challengerRef.current;

      // Decay weapon recoil smoothly
      recoilRef.current = THREE.MathUtils.lerp(recoilRef.current, 0, Math.min(1, dt * 16));

      if (localPhaseRef.current === 'INTRO') {
        const u = THREE.MathUtils.clamp(elapsedSinceMount / STANDOFF_INTRO_MS, 0, 1);
        const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
        const targetEye = new THREE.Vector3(myRt.pos.x, myRt.pos.y + EYE_HEIGHT, myRt.pos.z);
        camera.position.lerpVectors(savedCamPosRef.current, targetEye, ease);
        const targetLook = new THREE.Vector3(
          enemyRt.pos.x,
          enemyRt.pos.y + EYE_HEIGHT * 0.92,
          enemyRt.pos.z
        );
        const curLook = new THREE.Vector3().lerpVectors(savedTargetRef.current, targetLook, ease);
        camera.lookAt(curLook);
      } else if (localPhaseRef.current === 'ACTIVE') {
        // 4a. Reload timer progression (3.0 seconds)
        if (myRt.reloading) {
          const prog = THREE.MathUtils.clamp(
            (now - myRt.reloadStartedAt) / STANDOFF_RELOAD_MS,
            0,
            1
          );
          reloadProgressRef.current = prog;
          if (prog >= 0.64 && reloadStageFiredRef.current < 2) {
            reloadStageFiredRef.current = 2;
            soundEngine.playStandoffReload('MAG_IN');
          }
          if (prog >= 0.8 && reloadStageFiredRef.current < 3) {
            reloadStageFiredRef.current = 3;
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

        // 4b. WASD Movement + Gravity + Real Jenga Block Floor & Edge Fall-Off Detection
        const keys = keysRef.current;
        const fwd = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
        const str = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
        const isMoving = fwd !== 0 || str !== 0;
        myRt.walking = isMoving && myRt.grounded;
        walkingRef.current = myRt.walking;
        if (myRt.walking) {
          walkPhaseRef.current += dt * 11.5;
        }

        if (isMoving && myRt.hp > 0) {
          const forwardX = -Math.sin(myRt.yaw);
          const forwardZ = -Math.cos(myRt.yaw);
          const rightX = Math.cos(myRt.yaw);
          const rightZ = -Math.sin(myRt.yaw);
          let moveX = forwardX * fwd + rightX * str;
          let moveZ = forwardZ * fwd + rightZ * str;
          const len = Math.hypot(moveX, moveZ) || 1;
          moveX = (moveX / len) * MOVE_SPEED * dt;
          moveZ = (moveZ / len) * MOVE_SPEED * dt;

          const [nextX, nextZ] = resolveHorizontalBlockCollision(
            myRt.pos.x + moveX,
            myRt.pos.z + moveZ,
            myRt.pos.y,
            topBlocks
          );
          myRt.pos.x = nextX;
          myRt.pos.z = nextZ;
        }

        // Vertical gravity & support sampling against real top Jenga blocks
        myRt.velY -= GRAVITY * dt;
        const nextY = myRt.pos.y + myRt.velY * dt;
        const floorY = sampleStandoffTowerFloorY(
          myRt.pos.x,
          myRt.pos.z,
          myRt.pos.y,
          topBlocks,
          0.14,
          0.36
        );
        if (Number.isFinite(floorY) && myRt.velY <= 0 && nextY <= floorY) {
          myRt.pos.y = floorY;
          myRt.velY = 0;
          myRt.grounded = true;
        } else {
          myRt.pos.y = nextY;
          myRt.grounded = false;
        }

        // Instant fall-off defeat if player drops off the Jenga tower!
        if (myRt.pos.y < standoff.towerTopY - 2.35 && !resolvedSentRef.current) {
          resolvedSentRef.current = true;
          onStandoffResolve(enemyRoleId, localRoleId, 'FELL_OFF');
        }

        // 4c. First-Person Camera Sync (with gentle walk head-bob & recoil kick)
        const headBobY = myRt.walking ? Math.abs(Math.sin(walkPhaseRef.current)) * 0.032 : 0;
        camera.position.set(myRt.pos.x, myRt.pos.y + EYE_HEIGHT + headBobY, myRt.pos.z);
        camera.rotation.order = 'YXZ';
        camera.rotation.y = myRt.yaw;
        camera.rotation.x = THREE.MathUtils.clamp(myRt.pitch + recoilRef.current * 0.045, -1.28, 1.28);
        camera.rotation.z = 0;

        // 4d. Full-Auto / Tap-Fire AR Shooting (25 body dmg, 42 headshot dmg)
        if (
          mouseDownRef.current &&
          !myRt.reloading &&
          myRt.hp > 0 &&
          !resolvedSentRef.current &&
          now - myRt.lastShotAt >= FIRE_INTERVAL_MS
        ) {
          if (myRt.ammo <= 0) {
            myRt.lastShotAt = now;
            soundEngine.playStandoffDryFire();
            // Auto-trigger 3s reload when pulling trigger on empty mag
            myRt.reloading = true;
            myRt.reloadStartedAt = now;
            reloadStageFiredRef.current = 1;
            soundEngine.playStandoffReload('MAG_OUT');
          } else {
            myRt.lastShotAt = now;
            myRt.ammo -= 1;
            consecutiveShotsRef.current += 1;
            recoilRef.current = Math.min(1, recoilRef.current + 0.42);
            muzzleFlashUntilRef.current = now + 55;
            soundEngine.playStandoffShot(true);

            // Compute aim ray with crisp accuracy (tiny recoil spread on sustained spray)
            const rayOrigin = camera.position.clone();
            const aimDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
            const spread = Math.min(0.022, Math.max(0, consecutiveShotsRef.current - 1) * 0.0032);
            if (spread > 0) {
              aimDir.x += (Math.random() - 0.5) * spread;
              aimDir.y += (Math.random() - 0.5) * spread;
              aimDir.z += (Math.random() - 0.5) * spread;
              aimDir.normalize();
            }

            // Compute visual muzzle world origin (right-front of camera) for bullet tracer
            const muzzleOffset = new THREE.Vector3(0.22, -0.17, -0.95).applyQuaternion(
              camera.quaternion
            );
            const muzzlePos = rayOrigin.clone().add(muzzleOffset);

            // Raycast against enemy Headbox (42 dmg), Bodybox (25 dmg), and Top Jenga Block Cover
            const blockDist = raycastTopBlocks(rayOrigin, aimDir, topBlocks, 60);
            const enemyHeadCenter = new THREE.Vector3(
              enemyRt.pos.x,
              enemyRt.pos.y + HEAD_CENTER_Y,
              enemyRt.pos.z
            );
            const headDist =
              enemyRt.hp > 0
                ? raySphereDist(rayOrigin, aimDir, enemyHeadCenter, HEAD_RADIUS)
                : null;
            const bodyDist =
              enemyRt.hp > 0
                ? rayCylinderDist(
                    rayOrigin,
                    aimDir,
                    enemyRt.pos.x,
                    enemyRt.pos.z,
                    enemyRt.pos.y + BODY_MIN_Y,
                    enemyRt.pos.y + BODY_MAX_Y,
                    BODY_RADIUS
                  )
                : null;

            let hitDist: number | null = null;
            let isHeadshot = false;
            if (headDist !== null && (blockDist === null || headDist < blockDist)) {
              hitDist = headDist;
              isHeadshot = true;
            } else if (bodyDist !== null && (blockDist === null || bodyDist < blockDist)) {
              hitDist = bodyDist;
              isHeadshot = false;
            }

            const endDist = hitDist ?? blockDist ?? 32;
            const endPoint = rayOrigin.clone().addScaledVector(aimDir, endDist);
            const originArr: Vec3 = [muzzlePos.x, muzzlePos.y, muzzlePos.z];
            const endArr: Vec3 = [endPoint.x, endPoint.y, endPoint.z];

            pushTracer(originArr, endArr, isHeadshot);

            const damage = hitDist !== null ? (isHeadshot ? STANDOFF_HEADSHOT_DAMAGE : STANDOFF_BODY_DAMAGE) : 0;
            onSendShot({
              standoffId: standoff.id,
              shooterId: localRoleId,
              origin: originArr,
              endPoint: endArr,
              hitTargetId: hitDist !== null ? enemyRoleId : null,
              damage,
              isHeadshot,
              ts: now,
            });

            if (hitDist !== null) {
              const newHp = Math.max(0, enemyRt.hp - damage);
              enemyRt.hp = newHp;
              hitMarkerRef.current = { isHeadshot, id: now };
              soundEngine.playStandoffHit(isHeadshot);
              recordDamagePopup(enemyRoleId, damage, isHeadshot, endArr);
              onSendHit({
                standoffId: standoff.id,
                shooterId: localRoleId,
                targetId: enemyRoleId,
                damage,
                isHeadshot,
                newHp,
                hitPoint: endArr,
                ts: now,
              });
              if (newHp <= 0 && !resolvedSentRef.current) {
                resolvedSentRef.current = true;
                onStandoffResolve(localRoleId, enemyRoleId, 'ELIMINATED');
              }
            }
          }
        }

        // 4e. Broadcast our live FPS soldier pose at ~30 Hz for enemy & spectators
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
            ts: now,
          });
        }
      } else if (localPhaseRef.current === 'OUTRO') {
        const outroStart = outroStartedPerfRef.current ?? now;
        const u = THREE.MathUtils.clamp((now - outroStart) / STANDOFF_OUTRO_MS, 0, 1);
        // Pause briefly (0..0.3) so loser falls & result banner lands, then swoop smoothly back to sky!
        const swoopU = THREE.MathUtils.clamp((u - 0.28) / 0.72, 0, 1);
        const ease = swoopU < 0.5 ? 4 * swoopU * swoopU * swoopU : 1 - Math.pow(-2 * swoopU + 2, 3) / 2;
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
        if (u >= 1 && !outroDoneSentRef.current) {
          outroDoneSentRef.current = true;
          onStandoffOutroDone();
        }
      }
    } else if (localPhaseRef.current === 'OUTRO') {
      // Spectators also clear Standoff cleanly if coordinator/host finishes outro
      const outroStart = outroStartedPerfRef.current ?? now;
      if (now - outroStart >= STANDOFF_OUTRO_MS + 200 && !outroDoneSentRef.current) {
        outroDoneSentRef.current = true;
        onStandoffOutroDone();
      }
    }

    // 5. Push throttled HUD snapshot (~20 Hz)
    if (now - lastHudSentRef.current >= 50) {
      lastHudSentRef.current = now;
      const leftRt = isOpponent ? opponentRef.current : challengerRef.current;
      const rightRt = isOpponent ? challengerRef.current : opponentRef.current;
      onHudUpdate({
        myHp: Math.max(0, Math.round(leftRt.hp)),
        enemyHp: Math.max(0, Math.round(rightRt.hp)),
        myName: isOpponent ? standoff.opponentName : standoff.challengerName,
        enemyName: isOpponent ? standoff.challengerName : standoff.opponentName,
        ammo: leftRt.ammo,
        enemyAmmo: rightRt.ammo,
        maxAmmo: STANDOFF_MAG_SIZE,
        reloading: leftRt.reloading,
        enemyReloading: rightRt.reloading,
        reloadProgress: reloadProgressRef.current,
        pointerLocked: pointerLockedRef.current,
        hitMarker:
          hitMarkerRef.current && now - hitMarkerRef.current.id < 180
            ? hitMarkerRef.current
            : null,
        damageFlashId: damageFlashIdRef.current,
        phase: localPhaseRef.current,
        isParticipant,
        winnerName: standoff.winnerName ?? null,
        loserName: standoff.loserName ?? null,
        reason: standoff.reason ?? null,
      });
    }
  });

  const challengerDefeated =
    standoff.loserId === standoff.challengerId || challengerRef.current.hp <= 0;
  const opponentDefeated =
    standoff.loserId === standoff.opponentId || opponentRef.current.hp <= 0;

  return (
    <group>
      {/* First-Person Assault Rifle Viewmodel (only for the 2 dueling players during ACTIVE phase) */}
      {isParticipant && localPhaseRef.current === 'ACTIVE' && (
        <FirstPersonAssaultRifle
          teamColor={isChallenger ? '#22c55e' : '#ef4444'}
          recoilRef={recoilRef}
          walkPhaseRef={walkPhaseRef}
          walkingRef={walkingRef}
          reloadProgressRef={reloadProgressRef}
          muzzleFlashUntilRef={muzzleFlashUntilRef}
        />
      )}

      {/* Miniature Toy Soldier #1 (Challenger — Emerald Tactical): visible to opponent & all spectators */}
      {(!isChallenger || localPhaseRef.current !== 'ACTIVE') && (
        <MiniatureSoldierMesh
          name={standoff.challengerName}
          teamColor="#22c55e"
          helmetColor="#166534"
          runtimeRef={challengerRef}
          isDefeated={challengerDefeated}
          showSpectatorName={!isParticipant}
          damagePopup={damageByPlayer[standoff.challengerId] ?? null}
        />
      )}

      {/* Miniature Toy Soldier #2 (Opponent — Crimson Tactical): visible to challenger & all spectators */}
      {(!isOpponent || localPhaseRef.current !== 'ACTIVE') && (
        <MiniatureSoldierMesh
          name={standoff.opponentName}
          teamColor="#ef4444"
          helmetColor="#991b1b"
          runtimeRef={opponentRef}
          isDefeated={opponentDefeated}
          showSpectatorName={!isParticipant}
          damagePopup={damageByPlayer[standoff.opponentId] ?? null}
        />
      )}

      {/* Live Glowing 3D Bullet Tracers */}
      {tracers.map((tr) => (
        <BulletTracerMesh key={tr.id} tracer={tr} />
      ))}
    </group>
  );
}
