import { useEffect, useMemo, useRef, useState } from 'react';
import { Html, Sparkles } from '@react-three/drei';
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
  STANDOFF_COUNTDOWN_MS,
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

const SOLDIER_SCALE = 0.58;
const STAND_EYE_HEIGHT = 0.52;
const CROUCH_EYE_HEIGHT = 0.34;
const SOLDIER_HEIGHT = 0.62;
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

// Intro timeline milestones (ms) within STANDOFF_INTRO_MS (4400ms)
const INTRO_ZOOM_OUT_END = 1350;
const INTRO_RIFTS_OPEN = 1350;
const INTRO_SOLDIERS_DROP = 1700;
const INTRO_CAM_RIFT_START = 2900;
const INTRO_CAM_RIFT_ENTER = 3650;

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
  const pad = 0.13;
  const hx = BLOCK_WIDTH / 2 + pad;
  const hz = BLOCK_LENGTH / 2 + pad;

  for (const b of topBlocks) {
    if (b.isRemoved) continue;
    const [bx, by, bz] = b.position;
    const topY = by + BLOCK_HEIGHT / 2;
    const botY = by - BLOCK_HEIGHT / 2;
    if (topY <= feetY + 0.24 || botY >= feetY + SOLDIER_HEIGHT) continue;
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
      outX = bx + nlx * cos + nlz * sin;
      outZ = bz - nlx * sin + nlz * cos;
    }
  }
  return [outX, outZ];
}

/**
 * Fortnite-style Dimensional Spatial Rift Portal (jagged electric cyan-white crack + swirling halos + sparks).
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
  const ringARef = useRef<THREE.Mesh>(null);
  const ringBRef = useRef<THREE.Mesh>(null);
  const shardsRef = useRef<THREE.Group>(null);
  const curScaleRef = useRef<number>(0.001);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const targetScale = active ? scale : 0.001;
    curScaleRef.current = THREE.MathUtils.lerp(
      curScaleRef.current,
      targetScale,
      Math.min(1, dt * (active ? 10 : 12))
    );
    if (rootRef.current) {
      rootRef.current.visible = curScaleRef.current > 0.015;
      rootRef.current.scale.setScalar(curScaleRef.current);
      if (faceCamera) {
        rootRef.current.lookAt(camera.position);
      } else {
        rootRef.current.rotation.y = clock.elapsedTime * 1.4;
      }
    }
    const t = clock.elapsedTime;
    if (ringARef.current) {
      ringARef.current.rotation.z = t * 3.8;
    }
    if (ringBRef.current) {
      ringBRef.current.rotation.z = -t * 5.2;
      ringBRef.current.rotation.x = Math.sin(t * 3) * 0.35;
    }
    if (shardsRef.current) {
      const jitter = 1 + Math.sin(t * 28) * 0.06;
      shardsRef.current.scale.set(jitter, jitter, 1);
    }
  });

  return (
    <group ref={rootRef} position={position} visible={false}>
      <pointLight color="#67e8f9" intensity={26} distance={10} />
      {/* Blinding White-Cyan Spatial Core */}
      <mesh raycast={() => null}>
        <octahedronGeometry args={[0.38, 1]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.95} />
      </mesh>
      {/* Jagged Fortnite Rift Fracture Shards (iconic butterfly/crack burst) */}
      <group ref={shardsRef}>
        <mesh position={[0, 0, 0]} rotation={[0, 0, 0.15]} raycast={() => null}>
          <boxGeometry args={[0.14, 1.85, 0.06]} />
          <meshBasicMaterial color="#e0f2fe" />
        </mesh>
        <mesh position={[0.22, 0.25, 0]} rotation={[0, 0, -0.58]} raycast={() => null}>
          <boxGeometry args={[0.11, 1.35, 0.05]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.92} />
        </mesh>
        <mesh position={[-0.24, -0.22, 0]} rotation={[0, 0, -0.52]} raycast={() => null}>
          <boxGeometry args={[0.1, 1.25, 0.05]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.92} />
        </mesh>
        <mesh position={[-0.25, 0.28, 0]} rotation={[0, 0, 0.66]} raycast={() => null}>
          <boxGeometry args={[0.09, 1.15, 0.05]} />
          <meshBasicMaterial color="#7dd3fc" transparent opacity={0.9} />
        </mesh>
        <mesh position={[0.25, -0.28, 0]} rotation={[0, 0, 0.62]} raycast={() => null}>
          <boxGeometry args={[0.09, 1.15, 0.05]} />
          <meshBasicMaterial color="#818cf8" transparent opacity={0.85} />
        </mesh>
      </group>
      {/* Swirling Cyan Energy Rings */}
      <mesh ref={ringARef} raycast={() => null}>
        <torusGeometry args={[0.78, 0.055, 10, 32]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.85} depthWrite={false} />
      </mesh>
      <mesh ref={ringBRef} raycast={() => null}>
        <torusGeometry args={[1.05, 0.032, 8, 32]} />
        <meshBasicMaterial color="#a5f3fc" transparent opacity={0.68} depthWrite={false} />
      </mesh>
      <Sparkles count={24} scale={[2.2, 2.4, 2.2]} size={3.2} speed={1.4} color="#67e8f9" />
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
  const flashLightRef = useRef<THREE.PointLight>(null);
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
    if (flashLightRef.current) {
      flashLightRef.current.intensity = showFlash ? 20 : 0;
    }
  });

  return (
    <group ref={rootRef}>
      <group ref={gunPivotRef} position={[0.19, -0.175, -0.41]}>
        {/* Sculpted Chrome-Steel Revolver Frame */}
        <mesh position={[0, 0.008, -0.02]} renderOrder={50}>
          <boxGeometry args={[0.036, 0.068, 0.145]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.22} metalness={0.92} />
        </mesh>
        {/* Top Strap Bridge over Cylinder */}
        <mesh position={[0, 0.046, -0.045]} renderOrder={50}>
          <boxGeometry args={[0.028, 0.012, 0.12]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.2} metalness={0.94} />
        </mesh>
        {/* Heavy Ribbed Octagonal Revolver Barrel */}
        <mesh position={[0, 0.028, -0.195]} rotation={[Math.PI / 2, 0, 0]} renderOrder={50}>
          <cylinderGeometry args={[0.016, 0.018, 0.22, 8]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.18} metalness={0.95} />
        </mesh>
        {/* Under-Barrel Ejector Shroud */}
        <mesh position={[0, 0.008, -0.175]} renderOrder={50}>
          <boxGeometry args={[0.022, 0.022, 0.18]} />
          <meshStandardMaterial color="#64748b" roughness={0.28} metalness={0.88} />
        </mesh>
        {/* Ventilated Top Rib + Glowing Fiber-Optic Front Sight */}
        <mesh position={[0, 0.047, -0.19]} renderOrder={50}>
          <boxGeometry args={[0.014, 0.01, 0.21]} />
          <meshStandardMaterial color="#334155" roughness={0.32} metalness={0.85} />
        </mesh>
        <mesh position={[0, 0.058, -0.29]} renderOrder={50}>
          <boxGeometry args={[0.008, 0.016, 0.018]} />
          <meshStandardMaterial
            color="#f97316"
            emissive="#fb923c"
            emissiveIntensity={0.85}
            roughness={0.2}
          />
        </mesh>
        {/* Rear Sight Notch */}
        <mesh position={[0, 0.056, 0.032]} renderOrder={50}>
          <boxGeometry args={[0.024, 0.01, 0.014]} />
          <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.85} />
        </mesh>

        {/* Swing-Out 6-Chamber Revolving Cylinder */}
        <group ref={cylinderSwingRef} position={[0, 0.015, -0.05]}>
          <group ref={cylinderSpinRef}>
            <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={50}>
              <cylinderGeometry args={[0.033, 0.033, 0.086, 18]} />
              <meshStandardMaterial color="#94a3b8" roughness={0.24} metalness={0.92} />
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
                <meshStandardMaterial color="#eab308" roughness={0.28} metalness={0.88} />
              </mesh>
            ))}
          </group>
        </group>

        {/* Animated Hammer */}
        <mesh ref={hammerRef} position={[0, 0.044, 0.055]} rotation={[-0.15, 0, 0]} renderOrder={50}>
          <boxGeometry args={[0.012, 0.034, 0.024]} />
          <meshStandardMaterial color="#475569" roughness={0.25} metalness={0.9} />
        </mesh>

        {/* Trigger Guard & Trigger */}
        <mesh position={[0, -0.034, -0.01]} renderOrder={50}>
          <torusGeometry args={[0.024, 0.0045, 6, 14]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.25} metalness={0.9} />
        </mesh>

        {/* Walnut Wood Revolver Grip + Team Medallion */}
        <mesh position={[0, -0.068, 0.055]} rotation={[-0.36, 0, 0]} renderOrder={50}>
          <boxGeometry args={[0.038, 0.115, 0.052]} />
          <meshStandardMaterial color="#78350f" roughness={0.58} metalness={0.12} />
        </mesh>
        <mesh position={[-0.02, -0.062, 0.056]} rotation={[-0.36, 0, 0]} renderOrder={50}>
          <boxGeometry args={[0.004, 0.024, 0.024]} />
          <meshStandardMaterial
            color={teamColor}
            emissive={teamColor}
            emissiveIntensity={0.45}
            roughness={0.3}
          />
        </mesh>

        {/* Gloved Right Grip Hand & Tactical Wrist */}
        <mesh position={[0.006, -0.072, 0.062]} renderOrder={50}>
          <boxGeometry args={[0.052, 0.06, 0.064]} />
          <meshStandardMaterial color="#292524" roughness={0.82} />
        </mesh>
        <mesh position={[0.045, -0.14, 0.16]} rotation={[0.55, -0.25, 0.15]} renderOrder={50}>
          <cylinderGeometry args={[0.034, 0.04, 0.2, 10]} />
          <meshStandardMaterial color={teamColor} roughness={0.7} />
        </mesh>

        {/* Muzzle Flash Starburst + Warm Flash Light */}
        <pointLight
          ref={flashLightRef}
          position={[0, 0.028, -0.34]}
          color="#fbbf24"
          intensity={0}
          distance={6.5}
        />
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
  name,
  teamColor,
  helmetColor,
  runtimeRef,
  isDefeated,
  visible,
  dropOffsetYRef,
  showSpectatorName,
  damagePopup,
}: {
  name: string;
  teamColor: string;
  helmetColor: string;
  runtimeRef: React.MutableRefObject<SoldierRuntime>;
  isDefeated: boolean;
  visible: boolean;
  dropOffsetYRef: React.MutableRefObject<number>;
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

  useFrame(({ clock }) => {
    const rt = runtimeRef.current;
    if (rootRef.current) {
      rootRef.current.visible = visible;
      rootRef.current.position.set(rt.pos.x, rt.pos.y + dropOffsetYRef.current, rt.pos.z);
      rootRef.current.rotation.y = rt.yaw + Math.PI;
    }
    if (!visible) return;

    const crouchAmt = rt.crouchBlend;
    if (bodyTiltRef.current) {
      const targetFall = isDefeated ? -Math.PI / 2 : 0;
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
    const stride = rt.walking && !isDefeated ? Math.sin(clock.elapsedTime * 13) * 0.52 : 0;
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

        {/* Upper Body (lowers smoothly when crouching!) */}
        <group ref={upperBodyRef}>
          <mesh position={[0, 0.56, 0]} castShadow raycast={() => null}>
            <boxGeometry args={[0.32, 0.36, 0.2]} />
            <meshStandardMaterial color={teamColor} roughness={0.58} metalness={0.18} />
          </mesh>
          <mesh position={[0, 0.57, 0.095]} castShadow raycast={() => null}>
            <boxGeometry args={[0.25, 0.25, 0.05]} />
            <meshStandardMaterial color="#1f2937" roughness={0.68} />
          </mesh>
          <mesh position={[0, 0.57, -0.12]} castShadow raycast={() => null}>
            <boxGeometry args={[0.22, 0.26, 0.09]} />
            <meshStandardMaterial color="#27272a" roughness={0.72} />
          </mesh>

          {/* Head & Combat Helmet */}
          <mesh position={[0, 0.86, 0]} castShadow raycast={() => null}>
            <sphereGeometry args={[0.135, 14, 12]} />
            <meshStandardMaterial color="#f5cba7" roughness={0.6} />
          </mesh>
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
          <mesh position={[0, 0.915, -0.005]} castShadow raycast={() => null}>
            <sphereGeometry args={[0.162, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
            <meshStandardMaterial color={helmetColor} roughness={0.45} metalness={0.25} />
          </mesh>
          <mesh position={[0, 0.91, 0.04]} rotation={[0.12, 0, 0]} raycast={() => null}>
            <cylinderGeometry args={[0.166, 0.172, 0.035, 16]} />
            <meshStandardMaterial color={helmetColor} roughness={0.48} metalness={0.22} />
          </mesh>

          {/* Pitch-Tracking Arms + Miniature Chrome-and-Walnut 6-Shot Revolver */}
          <group ref={aimPivotRef} position={[0, 0.66, 0.05]}>
            <mesh position={[0.17, -0.01, 0.15]} rotation={[Math.PI / 2, 0, 0.12]} castShadow raycast={() => null}>
              <capsuleGeometry args={[0.048, 0.2, 6, 8]} />
              <meshStandardMaterial color={teamColor} roughness={0.62} />
            </mesh>
            <mesh position={[-0.1, -0.03, 0.18]} rotation={[Math.PI / 2, 0, -0.42]} castShadow raycast={() => null}>
              <capsuleGeometry args={[0.044, 0.18, 6, 8]} />
              <meshStandardMaterial color={teamColor} roughness={0.62} />
            </mesh>
            {/* Miniature 3D Revolver */}
            <group position={[0.12, 0.0, 0.28]}>
              <mesh castShadow raycast={() => null}>
                <boxGeometry args={[0.05, 0.07, 0.18]} />
                <meshStandardMaterial color="#cbd5e1" roughness={0.22} metalness={0.92} />
              </mesh>
              <mesh position={[0, 0.012, 0.16]} rotation={[Math.PI / 2, 0, 0]} castShadow raycast={() => null}>
                <cylinderGeometry args={[0.018, 0.02, 0.2, 8]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.2} metalness={0.95} />
              </mesh>
              <mesh position={[0, 0.005, 0.02]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
                <cylinderGeometry args={[0.036, 0.036, 0.08, 12]} />
                <meshStandardMaterial color="#94a3b8" roughness={0.25} metalness={0.92} />
              </mesh>
              <mesh position={[0, -0.06, -0.05]} rotation={[0.35, 0, 0]} raycast={() => null}>
                <boxGeometry args={[0.042, 0.095, 0.052]} />
                <meshStandardMaterial color="#78350f" roughness={0.6} />
              </mesh>
              <mesh ref={muzzleFlashRef} position={[0, 0.012, 0.28]} visible={false} raycast={() => null}>
                <octahedronGeometry args={[0.12, 0]} />
                <meshBasicMaterial color="#fde047" transparent opacity={0.95} />
              </mesh>
            </group>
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
  myPlayerId: string | null;
  isLocalMode: boolean;
  mouseSensitivity?: number;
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
  mouseSensitivity = 1.0,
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
    crouching: false,
    crouchBlend: 0,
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
    crouching: false,
    crouchBlend: 0,
    lastShotAt: 0,
    grounded: true,
  });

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

  const keysRef = useRef<Set<string>>(new Set());
  const mouseDownRef = useRef<boolean>(false);
  const pointerLockedRef = useRef<boolean>(false);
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
  const lastHudSentRef = useRef<number>(0);
  const hitMarkerRef = useRef<{ isHeadshot: boolean; id: number } | null>(null);
  const damageFlashIdRef = useRef<number>(0);
  const localPhaseRef = useRef<'INTRO' | 'COUNTDOWN' | 'ACTIVE' | 'OUTRO'>('INTRO');
  const lastCountdownBeepRef = useRef<number | null>(null);
  const goBeepPlayedRef = useRef<boolean>(false);
  const soldierRiftSfxPlayedRef = useRef<boolean>(false);
  const camRiftSfxPlayedRef = useRef<boolean>(false);
  const dropOffsetYRef = useRef<number>(1.35);

  const [soldierRiftsOpen, setSoldierRiftsOpen] = useState(false);
  const [soldiersVisible, setSoldiersVisible] = useState(false);
  const [camRiftOpen, setCamRiftOpen] = useState(false);
  const [inFirstPerson, setInFirstPerson] = useState(false);

  // Local AI bot state
  const botStrafeDirRef = useRef<number>(1);
  const botNextChangeRef = useRef<number>(0);
  const botCrouchUntilRef = useRef<number>(0);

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
    localPhaseRef.current = 'INTRO';
    lastCountdownBeepRef.current = null;
    goBeepPlayedRef.current = false;
    soldierRiftSfxPlayedRef.current = false;
    camRiftSfxPlayedRef.current = false;
    dropOffsetYRef.current = 1.35;
    cylinderAngleRef.current = 0;
    setSoldierRiftsOpen(false);
    setSoldiersVisible(false);
    setCamRiftOpen(false);
    setInFirstPerson(false);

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
      crouching: false,
      crouchBlend: 0,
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
      crouching: false,
      crouchBlend: 0,
      lastShotAt: 0,
      grounded: true,
    };
    damageMapRef.current = {};
    setDamageByPlayer({});
    setTracers([]);
  }, [standoff.id]);

  useEffect(() => {
    if (standoff.phase === 'OUTRO') {
      localPhaseRef.current = 'OUTRO';
      outroStartedPerfRef.current = performance.now();
      outroStartCamPosRef.current = camera.position.clone();
      outroStartCamQuatRef.current = camera.quaternion.clone();
      mouseDownRef.current = false;
      setInFirstPerson(false);
      setSoldierRiftsOpen(false);
      setCamRiftOpen(false);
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

  // FPS Input Listeners (WASD, Space, Ctrl/C/Shift Crouch, R Reload, Pointer Lock mouse look, LMB Fire)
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
      if (localPhaseRef.current !== 'ACTIVE' && localPhaseRef.current !== 'COUNTDOWN') return;
      const locked = document.pointerLockElement === canvas;
      if (!locked && (e.buttons & 2) === 0) return;
      const myRt = isChallenger ? challengerRef.current : opponentRef.current;
      const sensitivity = 0.0022 * Math.max(0.15, Math.min(4, mouseSensitivityRef.current));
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

    // 1. Advance local phase: INTRO (Zoom Out -> Fortnite Rifts Spawn Soldiers -> Dive Into Camera Rift) -> COUNTDOWN -> ACTIVE -> OUTRO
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

        // Open tower-top Fortnite Rifts at 1.35s & play Rift crack SFX
        const shouldOpenTowerRifts =
          elapsedSinceMount >= INTRO_RIFTS_OPEN && elapsedSinceMount < INTRO_CAM_RIFT_START + 120;
        if (shouldOpenTowerRifts !== soldierRiftsOpen) {
          setSoldierRiftsOpen(shouldOpenTowerRifts);
        }
        if (elapsedSinceMount >= INTRO_RIFTS_OPEN && !soldierRiftSfxPlayedRef.current) {
          soldierRiftSfxPlayedRef.current = true;
          soundEngine.playStandoffRift(false);
        }

        // Teleport miniature soldiers out of the twin rifts at 1.70s with smooth drop onto tower top
        if (elapsedSinceMount >= INTRO_SOLDIERS_DROP) {
          if (!soldiersVisible) setSoldiersVisible(true);
          const dropU = THREE.MathUtils.clamp((elapsedSinceMount - INTRO_SOLDIERS_DROP) / 420, 0, 1);
          const dropEase = 1 - Math.pow(1 - dropU, 3);
          dropOffsetYRef.current = 1.35 * (1 - dropEase);
        } else {
          dropOffsetYRef.current = 1.35;
        }

        // Open personal camera rift at 2.90s & dive camera straight into it
        if (isParticipant) {
          const shouldOpenCamRift =
            elapsedSinceMount >= INTRO_CAM_RIFT_START &&
            elapsedSinceMount < INTRO_CAM_RIFT_ENTER + 120;
          if (shouldOpenCamRift !== camRiftOpen) {
            setCamRiftOpen(shouldOpenCamRift);
          }
          if (elapsedSinceMount >= INTRO_CAM_RIFT_START && !camRiftSfxPlayedRef.current) {
            camRiftSfxPlayedRef.current = true;
            soundEngine.playStandoffRift(true);
          }
          const isNowFp = elapsedSinceMount >= INTRO_CAM_RIFT_ENTER;
          if (isNowFp !== inFirstPerson) {
            setInFirstPerson(isNowFp);
          }
          // Cyan-white Rift Warp Flash peaks right as camera pierces the rift at 3.65s!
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
        if (!soldiersVisible) setSoldiersVisible(true);
        if (soldierRiftsOpen) setSoldierRiftsOpen(false);
        if (camRiftOpen) setCamRiftOpen(false);
        if (isParticipant && !inFirstPerson) setInFirstPerson(true);

        const remMs = Math.max(0, countdownEndMs - elapsedSinceMount);
        countdownSec = Math.max(1, Math.ceil(remMs / 1000));
        if (lastCountdownBeepRef.current !== countdownSec) {
          lastCountdownBeepRef.current = countdownSec;
          soundEngine.playStandoffCountdownTick(false);
        }
      } else {
        localPhaseRef.current = 'ACTIVE';
        dropOffsetYRef.current = 0;
        if (!soldiersVisible) setSoldiersVisible(true);
        if (isParticipant && !inFirstPerson) setInFirstPerson(true);
        if (!goBeepPlayedRef.current) {
          goBeepPlayedRef.current = true;
          soundEngine.playStandoffCountdownTick(true);
        }
        fightFlash = elapsedSinceMount - countdownEndMs < 750;
      }
    } else {
      localPhaseRef.current = 'OUTRO';
      dropOffsetYRef.current = 0;
      if (!soldiersVisible) setSoldiersVisible(true);
    }

    // Smoothly blend crouch animation for both soldiers every frame
    challengerRef.current.crouchBlend = THREE.MathUtils.lerp(
      challengerRef.current.crouchBlend,
      challengerRef.current.crouching ? 1 : 0,
      Math.min(1, dt * 14)
    );
    opponentRef.current.crouchBlend = THREE.MathUtils.lerp(
      opponentRef.current.crouchBlend,
      opponentRef.current.crouching ? 1 : 0,
      Math.min(1, dt * 14)
    );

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
        rt.crouching = Boolean(cPose.crouching);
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
        rt.crouching = Boolean(oPose.crouching);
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

    // 3. Local Mode Tactical Bot Opponent (revolver bursts + occasional tactical crouch!)
    if (isLocalMode && localPhaseRef.current === 'ACTIVE' && !resolvedSentRef.current) {
      const bot = opponentRef.current;
      const player = challengerRef.current;
      if (bot.hp > 0 && player.hp > 0) {
        const dx = player.pos.x - bot.pos.x;
        const dz = player.pos.z - bot.pos.z;
        bot.yaw = Math.atan2(-dx, -dz);
        const horizDist = Math.max(0.4, Math.hypot(dx, dz));
        bot.pitch = THREE.MathUtils.clamp(
          Math.atan2(player.pos.y - bot.pos.y, horizDist),
          -0.6,
          0.6
        );

        if (now > botNextChangeRef.current) {
          botStrafeDirRef.current = Math.random() < 0.5 ? -1 : 1;
          botNextChangeRef.current = now + 750 + Math.random() * 900;
          if (Math.random() < 0.35) {
            botCrouchUntilRef.current = now + 700 + Math.random() * 600;
          }
        }
        bot.crouching = now < botCrouchUntilRef.current;

        const rightX = Math.cos(bot.yaw);
        const rightZ = -Math.sin(bot.yaw);
        const botSpeed = bot.crouching ? 0.72 : 1.18;
        const candX = bot.pos.x + rightX * botStrafeDirRef.current * botSpeed * dt;
        const candZ = bot.pos.z + rightZ * botStrafeDirRef.current * botSpeed * dt;
        const candFloor = sampleStandoffTowerFloorY(candX, candZ, bot.pos.y, topBlocks, 0.02, 0.24);
        if (Number.isFinite(candFloor) && Math.abs(candFloor - bot.pos.y) < 0.26) {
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
        } else if (now - bot.lastShotAt >= 680 + Math.random() * 140) {
          bot.lastShotAt = now;
          bot.ammo = Math.max(0, bot.ammo - 1);
          const botMuzzleY = bot.pos.y + (bot.crouching ? 0.29 : 0.42);
          const originVec = new THREE.Vector3(bot.pos.x, botMuzzleY, bot.pos.z);
          const playerHeadY =
            player.pos.y +
            THREE.MathUtils.lerp(STAND_HEAD_CENTER_Y, CROUCH_HEAD_CENTER_Y, player.crouchBlend);
          const playerBodyMaxY =
            player.pos.y +
            THREE.MathUtils.lerp(STAND_BODY_MAX_Y, CROUCH_BODY_MAX_Y, player.crouchBlend);
          const aimVec = new THREE.Vector3(
            player.pos.x - originVec.x + (Math.random() - 0.5) * 0.42,
            playerHeadY - 0.08 - originVec.y + (Math.random() - 0.5) * 0.28,
            player.pos.z - originVec.z + (Math.random() - 0.5) * 0.42
          ).normalize();
          const distToPlayer = originVec.distanceTo(
            new THREE.Vector3(player.pos.x, playerHeadY - 0.08, player.pos.z)
          );
          const blockHit = raycastTopBlocks(originVec, aimVec, topBlocks, distToPlayer);
          const headHit = raySphereDist(
            originVec,
            aimVec,
            new THREE.Vector3(player.pos.x, playerHeadY, player.pos.z),
            HEAD_RADIUS * 0.8
          );
          const bodyHit = rayCylinderDist(
            originVec,
            aimVec,
            player.pos.x,
            player.pos.z,
            player.pos.y + BODY_MIN_Y,
            playerBodyMaxY,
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
          if (bot.ammo <= 0) {
            bot.reloading = true;
            bot.reloadStartedAt = now;
          }
        }
      }
    }

    // 4. Local Participant FPS Simulation, Crouching, 6-Shot Revolver & Fortnite Rift Camera Intro
    if (isParticipant && localRoleId && enemyRoleId) {
      const myRt = isChallenger ? challengerRef.current : opponentRef.current;
      const enemyRt = isChallenger ? opponentRef.current : challengerRef.current;

      recoilRef.current = THREE.MathUtils.lerp(recoilRef.current, 0, Math.min(1, dt * 12));
      crouchBlendRef.current = myRt.crouchBlend;

      if (localPhaseRef.current === 'INTRO') {
        if (elapsedSinceMount < INTRO_ZOOM_OUT_END) {
          // Stage 1: Zoom OUT over the top of the Jenga tower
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
          // Stage 2: Hold panoramic overlook with subtle drift as twin Fortnite Rifts teleport the 2 soldiers in
          const u = (elapsedSinceMount - INTRO_ZOOM_OUT_END) / (INTRO_CAM_RIFT_START - INTRO_ZOOM_OUT_END);
          camera.position.set(
            Math.sin(u * Math.PI * 0.4) * 0.85,
            overviewCamPos.y - u * 0.25,
            overviewCamPos.z - u * 0.35
          );
          camera.lookAt(overviewLookTarget);
        } else if (elapsedSinceMount < INTRO_CAM_RIFT_ENTER) {
          // Stage 3a: Accelerate camera straight INTO the glowing personal Fortnite Rift!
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
          // Stage 3b: Emerged from the Rift directly inside the miniature soldier's 1st-person eyes!
          camera.position.set(myRt.pos.x, myRt.pos.y + STAND_EYE_HEIGHT, myRt.pos.z);
          camera.rotation.order = 'YXZ';
          camera.rotation.y = myRt.yaw;
          camera.rotation.x = myRt.pitch;
          camera.rotation.z = 0;
        }
      } else if (localPhaseRef.current === 'COUNTDOWN') {
        // Locked in 1st-person eyes during 3-2-1 countdown: can aim & crouch-peek in place, CANNOT move or shoot!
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

        // 4b. WASD Movement + Crouch (Ctrl/C/Shift) + Gravity + Tower Edge Fall-Off
        const keys = keysRef.current;
        myRt.crouching = keys.has('control') || keys.has('c') || keys.has('shift');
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

        if (isMoving && myRt.hp > 0) {
          const forwardX = -Math.sin(myRt.yaw);
          const forwardZ = -Math.cos(myRt.yaw);
          const rightX = Math.cos(myRt.yaw);
          const rightZ = -Math.sin(myRt.yaw);
          let moveX = forwardX * fwd + rightX * str;
          let moveZ = forwardZ * fwd + rightZ * str;
          const len = Math.hypot(moveX, moveZ) || 1;
          const curSpeed = myRt.crouching ? MOVE_SPEED * CROUCH_MOVE_MULT : MOVE_SPEED;
          moveX = (moveX / len) * curSpeed * dt;
          moveZ = (moveZ / len) * curSpeed * dt;

          const [nextX, nextZ] = resolveHorizontalBlockCollision(
            myRt.pos.x + moveX,
            myRt.pos.z + moveZ,
            myRt.pos.y,
            topBlocks
          );
          myRt.pos.x = nextX;
          myRt.pos.z = nextZ;
        }

        myRt.velY -= GRAVITY * dt;
        const nextY = myRt.pos.y + myRt.velY * dt;
        const floorY = sampleStandoffTowerFloorY(
          myRt.pos.x,
          myRt.pos.z,
          myRt.pos.y,
          topBlocks,
          0.09,
          0.24
        );
        if (Number.isFinite(floorY) && myRt.velY <= 0 && nextY <= floorY) {
          myRt.pos.y = floorY;
          myRt.velY = 0;
          myRt.grounded = true;
        } else {
          myRt.pos.y = nextY;
          myRt.grounded = false;
        }

        if (myRt.pos.y < standoff.towerTopY - 2.35 && !resolvedSentRef.current) {
          resolvedSentRef.current = true;
          onStandoffResolve(enemyRoleId, localRoleId, 'FELL_OFF');
        }

        // 4c. First-Person Camera Sync (standing/crouching eye height + gentle walk bob + revolver recoil)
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

        // 4d. 6-Shot Revolver Shooting (25 body dmg, 42 headshot dmg)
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
            myRt.reloading = true;
            myRt.reloadStartedAt = now;
            reloadStageFiredRef.current = 1;
            soundEngine.playStandoffReload('MAG_OUT');
          } else {
            myRt.lastShotAt = now;
            myRt.ammo -= 1;
            cylinderAngleRef.current += Math.PI / 3; // Rotate 6-shot cylinder 60 degrees
            recoilRef.current = Math.min(1, recoilRef.current + 0.85);
            muzzleFlashUntilRef.current = now + 68;
            soundEngine.playStandoffShot(true);

            // Crisp dead-accurate revolver aim ray
            const rayOrigin = camera.position.clone();
            const aimDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
            const muzzleOffset = new THREE.Vector3(0.18, -0.14, -0.74).applyQuaternion(
              camera.quaternion
            );
            const muzzlePos = rayOrigin.clone().add(muzzleOffset);

            // Dynamic crouching hitboxes on enemy soldier!
            const enemyHeadY =
              enemyRt.pos.y +
              THREE.MathUtils.lerp(STAND_HEAD_CENTER_Y, CROUCH_HEAD_CENTER_Y, enemyRt.crouchBlend);
            const enemyBodyMaxY =
              enemyRt.pos.y +
              THREE.MathUtils.lerp(STAND_BODY_MAX_Y, CROUCH_BODY_MAX_Y, enemyRt.crouchBlend);

            const blockDist = raycastTopBlocks(rayOrigin, aimDir, topBlocks, 60);
            const headDist =
              enemyRt.hp > 0
                ? raySphereDist(
                    rayOrigin,
                    aimDir,
                    new THREE.Vector3(enemyRt.pos.x, enemyHeadY, enemyRt.pos.z),
                    HEAD_RADIUS
                  )
                : null;
            const bodyDist =
              enemyRt.hp > 0
                ? rayCylinderDist(
                    rayOrigin,
                    aimDir,
                    enemyRt.pos.x,
                    enemyRt.pos.z,
                    enemyRt.pos.y + BODY_MIN_Y,
                    enemyBodyMaxY,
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

            const damage =
              hitDist !== null
                ? isHeadshot
                  ? STANDOFF_HEADSHOT_DAMAGE
                  : STANDOFF_BODY_DAMAGE
                : 0;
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
            ts: now,
          });
        }
      } else if (localPhaseRef.current === 'OUTRO') {
        const outroStart = outroStartedPerfRef.current ?? now;
        const u = THREE.MathUtils.clamp((now - outroStart) / STANDOFF_OUTRO_MS, 0, 1);
        const swoopU = THREE.MathUtils.clamp((u - 0.28) / 0.72, 0, 1);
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
        if (u >= 1 && !outroDoneSentRef.current) {
          outroDoneSentRef.current = true;
          onStandoffOutroDone();
        }
      }
    } else if (localPhaseRef.current === 'OUTRO') {
      const outroStart = outroStartedPerfRef.current ?? now;
      if (now - outroStart >= STANDOFF_OUTRO_MS + 200 && !outroDoneSentRef.current) {
        outroDoneSentRef.current = true;
        onStandoffOutroDone();
      }
    }

    // 5. Push throttled HUD snapshot (~30 Hz for smooth rift flash & reload progress)
    if (now - lastHudSentRef.current >= 33) {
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
        crouching: leftRt.crouching,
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
        fightFlash,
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
      {/* Twin Fortnite Dimensional Rifts above the Tower spawns (visible to duelists & spectators!) */}
      <FortniteRift3D
        position={[
          standoff.challengerSpawn[0],
          standoff.challengerSpawn[1] + 1.35,
          standoff.challengerSpawn[2],
        ]}
        scale={0.95}
        active={soldierRiftsOpen}
      />
      <FortniteRift3D
        position={[
          standoff.opponentSpawn[0],
          standoff.opponentSpawn[1] + 1.35,
          standoff.opponentSpawn[2],
        ]}
        scale={0.95}
        active={soldierRiftsOpen}
      />

      {/* Personal Camera Fortnite Rift (each duelist dives straight into this rift to enter 1st-person!) */}
      {isParticipant && (
        <FortniteRift3D
          position={cameraRiftPos}
          scale={1.55}
          active={camRiftOpen}
          faceCamera
        />
      )}

      {/* First-Person 6-Shot Revolver Viewmodel (shown once emerged from Rift into 1st-person!) */}
      {isParticipant && inFirstPerson && standoff.phase !== 'OUTRO' && (
        <FirstPersonRevolver
          teamColor={isChallenger ? '#22c55e' : '#ef4444'}
          recoilRef={recoilRef}
          cylinderAngleRef={cylinderAngleRef}
          walkPhaseRef={walkPhaseRef}
          walkingRef={walkingRef}
          crouchBlendRef={crouchBlendRef}
          reloadProgressRef={reloadProgressRef}
          muzzleFlashUntilRef={muzzleFlashUntilRef}
        />
      )}

      {/* Miniature Toy Soldier #1 (Challenger — Emerald Tactical) */}
      {(!isChallenger || !inFirstPerson) && (
        <MiniatureSoldierMesh
          name={standoff.challengerName}
          teamColor="#22c55e"
          helmetColor="#166534"
          runtimeRef={challengerRef}
          isDefeated={challengerDefeated}
          visible={soldiersVisible}
          dropOffsetYRef={dropOffsetYRef}
          showSpectatorName={!isParticipant}
          damagePopup={damageByPlayer[standoff.challengerId] ?? null}
        />
      )}

      {/* Miniature Toy Soldier #2 (Opponent — Crimson Tactical) */}
      {(!isOpponent || !inFirstPerson) && (
        <MiniatureSoldierMesh
          name={standoff.opponentName}
          teamColor="#ef4444"
          helmetColor="#991b1b"
          runtimeRef={opponentRef}
          isDefeated={opponentDefeated}
          visible={soldiersVisible}
          dropOffsetYRef={dropOffsetYRef}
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
