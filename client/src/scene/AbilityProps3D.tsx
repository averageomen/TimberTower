import { useEffect, useMemo, useRef, useState } from 'react';
import { Html, RoundedBox, Sparkles } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RapierRigidBody, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import {
  BabyOilPuddleState,
  BLOCK_HEIGHT,
  BLOCK_LENGTH,
  BLOCK_WIDTH,
  DivineAscensionEffect,
  KarateSmashState,
  LawAndOrderState,
  MirageHellMistState,
  PigeonLandingState,
  Quat,
  RaptureState,
  ShimWedgeState,
  SmiteEffectState,
  Vec3,
} from '../types';
import {
  getBlockTintColor,
  getBlockWoodMaps,
  getHologramGridAlphaMap,
  getSmokeCloudMaps,
  getSoftRadialAlphaMap,
} from '../utils/woodTexture';
import {
  GpuAbilityParticles,
  VolumetricAbilityShaft,
  VolumetricFogShroud,
} from './GraphicsEffects3D';

export function ShimWedgeMesh({ wedge }: { wedge: ShimWedgeState }) {
  const woodMaps = useMemo(() => getBlockWoodMaps(2), []);
  const normalScaleVec = useMemo(() => new THREE.Vector2(0.65, 0.65), []);
  const wedgeGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.48, -0.09);
    shape.lineTo(0.48, -0.09);
    shape.lineTo(0.48, 0.14);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.65,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    geo.center();
    return geo;
  }, []);

  useEffect(() => {
    return () => {
      wedgeGeo.dispose();
    };
  }, [wedgeGeo]);

  return (
    <RigidBody
      type="fixed"
      name={`shim-wedge-${wedge.id}`}
      position={wedge.position}
      quaternion={wedge.quaternion}
      colliders={false}
      friction={1.35}
      restitution={0.02}
    >
      <CuboidCollider args={[0.42, 0.085, 0.3]} friction={1.35} restitution={0.02} />
      <mesh geometry={wedgeGeo} castShadow receiveShadow>
        <meshPhysicalMaterial
          map={woodMaps.map}
          normalMap={woodMaps.normalMap}
          normalScale={normalScaleVec}
          roughnessMap={woodMaps.roughnessMap}
          color="#fbbf24"
          emissive="#d97706"
          emissiveIntensity={0.38}
          roughness={0.32}
          metalness={0.08}
          clearcoat={0.85}
          clearcoatRoughness={0.14}
          envMapIntensity={1.35}
        />
      </mesh>
    </RigidBody>
  );
}

const CORNER_OFFSETS: Array<[number, number]> = [
  [1.35, 1.35],
  [-1.35, 1.35],
  [-1.35, -1.35],
  [1.35, -1.35],
];

export function PlumpPigeonMesh({
  pigeon,
  towerTopY,
  isDynamic,
  onPigeonPoop,
}: {
  pigeon: PigeonLandingState;
  towerTopY: number;
  isDynamic: boolean;
  onPigeonPoop?: (x: number, z: number) => void;
}) {
  const bodyRef = useRef<RapierRigidBody | null>(null);
  const visualGroupRef = useRef<THREE.Group>(null);
  const leftWingRef = useRef<THREE.Mesh>(null);
  const rightWingRef = useRef<THREE.Mesh>(null);
  const headGroupRef = useRef<THREE.Group>(null);
  const spawnedPerfRef = useRef(performance.now());
  const landedRef = useRef(false);
  const targetPoopsRef = useRef<number>(Math.random() < 0.25 ? 2 : 1);
  const poopsDoneRef = useRef<number>(0);
  const nextPoopAtSecRef = useRef<number>(1.85 + Math.random() * 0.95);
  const squatUntilRef = useRef(0);

  const corner = CORNER_OFFSETS[pigeon.cornerIndex % CORNER_OFFSETS.length];
  const initialPos: [number, number, number] = useMemo(
    () => [corner[0] * 1.6, towerTopY + 5.5, corner[1] * 1.6],
    [corner, towerTopY]
  );

  useFrame(({ clock }) => {
    const body = bodyRef.current;
    const t = clock.elapsedTime;
    const ageSec = (performance.now() - spawnedPerfRef.current) / 1000;

    // Cute pigeon head-bob + wing flap while descending
    const isSwooping = ageSec < 1.15;
    if (leftWingRef.current && rightWingRef.current) {
      const flap = isSwooping ? Math.sin(t * 24) * 0.72 : Math.sin(t * 6) * 0.06;
      leftWingRef.current.rotation.z = 0.18 + flap;
      rightWingRef.current.rotation.z = -0.18 - flap;
    }
    if (headGroupRef.current) {
      headGroupRef.current.position.z = 0.42 + Math.sin(t * 9) * 0.055;
    }
    if (visualGroupRef.current) {
      const isSquatting = performance.now() < squatUntilRef.current;
      visualGroupRef.current.rotation.z = isSwooping
        ? 0
        : isSquatting
          ? Math.sin(t * 28) * 0.16
          : Math.sin(t * 8) * 0.11;
      visualGroupRef.current.position.y = isSquatting ? -0.1 : 0;
    }

    if (!body) return;
    try {
      if (typeof body.isValid === 'function' && !body.isValid()) return;

      // 100% chance for the pigeon to shit once, and a 25% chance to shit a second time while waddling!
      if (
        isDynamic &&
        !isSwooping &&
        poopsDoneRef.current < targetPoopsRef.current &&
        ageSec >= nextPoopAtSecRef.current
      ) {
        poopsDoneRef.current += 1;
        nextPoopAtSecRef.current = ageSec + 2.2 + Math.random() * 1.05;
        squatUntilRef.current = performance.now() + 550;
        const posNow = body.translation();
        onPigeonPoop?.(posNow.x, posNow.z);
      }

      // Target corner -> slow waddle loop across the top layer to shift weight naturally
      const waddleAngle = (pigeon.cornerIndex * Math.PI) / 2 + Math.max(0, ageSec - 1.15) * 0.55;
      const waddleRadius = 1.15 + Math.sin(ageSec * 1.3) * 0.35;
      const targetX = Math.cos(waddleAngle) * waddleRadius;
      const targetZ = Math.sin(waddleAngle) * waddleRadius;

      const cur = body.translation();
      const faceYaw = Math.atan2(targetX - cur.x, targetZ - cur.z);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), faceYaw);

      if (isDynamic) {
        body.wakeUp();
        if (isSwooping) {
          const frac = Math.min(1, ageSec / 1.15);
          const ease = 1 - Math.pow(1 - frac, 2.5);
          const desiredX = THREE.MathUtils.lerp(initialPos[0], corner[0], ease);
          const desiredY = THREE.MathUtils.lerp(initialPos[1], towerTopY + 0.48, ease);
          const desiredZ = THREE.MathUtils.lerp(initialPos[2], corner[1], ease);
          body.setLinvel(
            {
              x: (desiredX - cur.x) * 8,
              y: (desiredY - cur.y) * 8,
              z: (desiredZ - cur.z) * 8,
            },
            true
          );
          body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
          body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        } else {
          if (!landedRef.current) {
            landedRef.current = true;
          }
          // Real gravity pulls the plump pigeon onto the top blocks while gentle horizontal velocity waddles it around
          const curVel = body.linvel();
          const vx = THREE.MathUtils.clamp((targetX - cur.x) * 1.65, -0.95, 0.95);
          const vz = THREE.MathUtils.clamp((targetZ - cur.z) * 1.65, -0.95, 0.95);
          // Keep upright & resting on top without flipping
          const vy = cur.y < towerTopY - 0.8 ? 3.5 : Math.min(curVel.y, 0.4);
          body.setLinvel({ x: vx, y: vy, z: vz }, true);
          body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
          body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
      } else {
        const frac = Math.min(1, ageSec / 1.15);
        const ease = 1 - Math.pow(1 - frac, 2.5);
        const px = isSwooping
          ? THREE.MathUtils.lerp(initialPos[0], corner[0], ease)
          : targetX;
        const py = isSwooping
          ? THREE.MathUtils.lerp(initialPos[1], towerTopY + 0.46, ease)
          : towerTopY + 0.46;
        const pz = isSwooping
          ? THREE.MathUtils.lerp(initialPos[2], corner[1], ease)
          : targetZ;
        body.setNextKinematicTranslation({ x: px, y: py, z: pz });
        body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
      }
    } catch {
      // Ignore disposed handle
    }
  });

  return (
    <RigidBody
      ref={bodyRef}
      name={`pigeon-landing-${pigeon.id}`}
      type={isDynamic ? 'dynamic' : 'kinematicPosition'}
      position={initialPos}
      colliders={false}
      mass={0.48}
      friction={0.85}
      restitution={0.02}
      linearDamping={1.2}
      angularDamping={3.0}
      canSleep={false}
    >
      <CuboidCollider args={[0.36, 0.34, 0.45]} position={[0, 0.34, 0]} friction={0.85} />
      <group ref={visualGroupRef}>
        {/* Plump Grey Torso */}
        <mesh position={[0, 0.42, 0]} scale={[1.05, 0.92, 1.25]} castShadow receiveShadow>
          <sphereGeometry args={[0.42, 20, 16]} />
          <meshPhysicalMaterial color="#94a3b8" roughness={0.62} clearcoat={0.28} sheen={0.65} sheenColor="#cbd5e1" />
        </mesh>

        {/* Iridescent Green Neck Collar */}
        <mesh position={[0, 0.68, 0.25]} rotation={[0.25, 0, 0]} castShadow>
          <cylinderGeometry args={[0.2, 0.28, 0.24, 18]} />
          <meshPhysicalMaterial
            color="#10b981"
            emissive="#047857"
            emissiveIntensity={0.35}
            metalness={0.62}
            roughness={0.22}
            clearcoat={1.0}
            clearcoatRoughness={0.08}
            iridescence={0.85}
            envMapIntensity={1.65}
          />
        </mesh>

        {/* Bobbing Head + Beak + Eyes */}
        <group ref={headGroupRef} position={[0, 0.86, 0.42]}>
          <mesh castShadow>
            <sphereGeometry args={[0.22, 16, 14]} />
            <meshPhysicalMaterial color="#cbd5e1" roughness={0.58} clearcoat={0.25} sheen={0.5} />
          </mesh>
          {/* Orange Beak */}
          <mesh position={[0, -0.02, 0.24]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <coneGeometry args={[0.07, 0.22, 10]} />
            <meshPhysicalMaterial color="#f97316" roughness={0.28} clearcoat={0.8} />
          </mesh>
          {/* Eyes */}
          <mesh position={[0.16, 0.04, 0.1]}>
            <sphereGeometry args={[0.045, 10, 10]} />
            <meshBasicMaterial color="#fef08a" />
          </mesh>
          <mesh position={[-0.16, 0.04, 0.1]}>
            <sphereGeometry args={[0.045, 10, 10]} />
            <meshBasicMaterial color="#fef08a" />
          </mesh>
          <mesh position={[0.19, 0.04, 0.11]}>
            <sphereGeometry args={[0.022, 8, 8]} />
            <meshBasicMaterial color="#09090b" />
          </mesh>
          <mesh position={[-0.19, 0.04, 0.11]}>
            <sphereGeometry args={[0.022, 8, 8]} />
            <meshBasicMaterial color="#09090b" />
          </mesh>
        </group>

        {/* Flapping Wings */}
        <mesh ref={leftWingRef} position={[0.4, 0.44, -0.04]} scale={[0.32, 0.65, 1.1]} castShadow>
          <sphereGeometry args={[0.4, 14, 12]} />
          <meshStandardMaterial color="#475569" roughness={0.82} />
        </mesh>
        <mesh ref={rightWingRef} position={[-0.4, 0.44, -0.04]} scale={[0.32, 0.65, 1.1]} castShadow>
          <sphereGeometry args={[0.4, 14, 12]} />
          <meshStandardMaterial color="#475569" roughness={0.82} />
        </mesh>

        {/* Tail Feathers */}
        <mesh position={[0, 0.36, -0.58]} rotation={[-0.35, 0, 0]} castShadow>
          <boxGeometry args={[0.36, 0.08, 0.46]} />
          <meshStandardMaterial color="#334155" roughness={0.85} />
        </mesh>

        {/* Little Orange Feet */}
        <mesh position={[0.14, 0.08, 0.05]}>
          <cylinderGeometry args={[0.035, 0.035, 0.2, 8]} />
          <meshStandardMaterial color="#fb923c" roughness={0.6} />
        </mesh>
        <mesh position={[-0.14, 0.08, 0.05]}>
          <cylinderGeometry args={[0.035, 0.035, 0.2, 8]} />
          <meshStandardMaterial color="#fb923c" roughness={0.6} />
        </mesh>
      </group>
    </RigidBody>
  );
}

/**
 * Baby Oil 3D Effect:
 * 1) A glossy pink-capped Baby Oil bottle descends from the sky above the tower
 * 2) Tilts upside down & squeezes a continuous stream + droplets of glistening oil onto the top layer blocks
 * 3) Ascends back up, leaving the coated top-layer blocks slippery for the duration!
 */
export function BabyOilEffect3D({
  puddle,
  towerTopY,
}: {
  puddle: BabyOilPuddleState;
  towerTopY: number;
}) {
  const isDiddyParty = Boolean(puddle.isDiddyParty);
  const bottleGroupRef = useRef<THREE.Group>(null);
  const bottleBodyRef = useRef<THREE.Group>(null);
  const streamRef = useRef<THREE.Mesh>(null);
  const dropletsGroupRef = useRef<THREE.Group>(null);
  const partyRingsRef = useRef<THREE.Group>(null);
  const partyRainRef = useRef<THREE.Group>(null);
  const spawnedPerfRef = useRef<number>(performance.now());
  const prevIdRef = useRef<number>(puddle.id);

  useEffect(() => {
    if (puddle.id !== prevIdRef.current) {
      prevIdRef.current = puddle.id;
      spawnedPerfRef.current = performance.now();
    }
  }, [puddle.id]);

  const dropletSeeds = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        phase: (i / 14) * Math.PI * 2,
        angle: (i * 2.39996) % (Math.PI * 2),
        spread: 0.1 + (i % 4) * 0.065,
        speed: 1.55 + (i % 3) * 0.25,
        size: 0.07 + (i % 3) * 0.025,
      })),
    []
  );

  const partyRainSeeds = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => ({
        phase: (i / 24) * 1.0,
        angle: (i * 2.39996) % (Math.PI * 2),
        radius: 2.25 + (i % 5) * 0.18,
        speed: 0.42 + (i % 4) * 0.12,
        size: 0.075 + (i % 3) * 0.025,
      })),
    []
  );

  useFrame(({ clock }) => {
    const ageSec = (performance.now() - spawnedPerfRef.current) / 1000;
    const t = clock.elapsedTime;

    // Bottle lifecycle: 0..0.75s drop in, 0.75..2.35s tilt & squirt, 2.35..3.1s zoom away
    if (bottleGroupRef.current) {
      if (ageSec < 0.75) {
        bottleGroupRef.current.visible = true;
        const frac = ageSec / 0.75;
        const ease = 1 - Math.pow(1 - frac, 3);
        bottleGroupRef.current.position.set(
          THREE.MathUtils.lerp(1.4, 0.35, ease),
          towerTopY + THREE.MathUtils.lerp(10.5, 3.15, ease),
          THREE.MathUtils.lerp(-1.2, 0.15, ease)
        );
        bottleGroupRef.current.rotation.set(0.15 * ease, t * 0.8, Math.PI * 0.88 * ease);
      } else if (ageSec < 2.35) {
        bottleGroupRef.current.visible = true;
        const squirtT = ageSec - 0.75;
        const wobbleX = Math.sin(squirtT * 5.2) * 0.32;
        const wobbleZ = Math.cos(squirtT * 4.4) * 0.28;
        bottleGroupRef.current.position.set(
          0.25 + wobbleX,
          towerTopY + 3.05 + Math.sin(squirtT * 11) * 0.1,
          0.1 + wobbleZ
        );
        bottleGroupRef.current.rotation.set(
          0.16 + Math.sin(squirtT * 6) * 0.12,
          squirtT * 1.4,
          Math.PI * 0.92 + Math.sin(squirtT * 9) * 0.08
        );
        if (bottleBodyRef.current) {
          const baseScale = isDiddyParty ? 1.28 : 1;
          const squeeze = 1 - Math.abs(Math.sin(squirtT * 9)) * 0.16;
          bottleBodyRef.current.scale.set(
            squeeze * baseScale,
            (1 + (1 - squeeze) * 0.45) * baseScale,
            squeeze * baseScale
          );
        }
      } else if (ageSec < 3.1) {
        bottleGroupRef.current.visible = true;
        const outFrac = (ageSec - 2.35) / 0.75;
        const easeIn = outFrac * outFrac;
        bottleGroupRef.current.position.set(
          0.25 + easeIn * 1.6,
          towerTopY + 3.05 + easeIn * 11.5,
          0.1
        );
        bottleGroupRef.current.rotation.set(0, outFrac * 3.5, Math.PI * 0.92 * (1 - outFrac));
        if (bottleBodyRef.current) {
          const baseScale = isDiddyParty ? 1.28 : 1;
          bottleBodyRef.current.scale.set(baseScale, baseScale, baseScale);
        }
      } else {
        bottleGroupRef.current.visible = false;
      }
    }

    // Squirt stream & falling oil droplets (active 0.72s -> 2.38s)
    const isSquirting = ageSec >= 0.72 && ageSec <= 2.38;
    if (streamRef.current) {
      streamRef.current.visible = isSquirting;
      if (isSquirting) {
        const pulse = (0.85 + Math.sin(t * 28) * 0.28) * (isDiddyParty ? 1.6 : 1);
        streamRef.current.position.set(0.18, towerTopY + 1.45, 0.08);
        streamRef.current.scale.set(pulse, 1, pulse);
      }
    }
    if (dropletsGroupRef.current) {
      dropletsGroupRef.current.visible = isSquirting;
      if (isSquirting) {
        dropletsGroupRef.current.children.forEach((child, idx) => {
          const seed = dropletSeeds[idx];
          if (!seed) return;
          const cycle = ((ageSec - 0.72) * seed.speed + seed.phase) % 1;
          const y = towerTopY + 2.65 * (1 - cycle) + 0.06;
          const r = seed.spread * (0.35 + cycle * (isDiddyParty ? 3.2 : 2.1));
          child.position.set(
            0.18 + Math.cos(seed.angle + t * 2.2) * r,
            y,
            0.08 + Math.sin(seed.angle + t * 2.2) * r
          );
          const stretch = 1 + cycle * 0.65;
          const sz = seed.size * (isDiddyParty ? 1.35 : 1);
          child.scale.set(sz, sz * stretch, sz);
        });
      }
    }

    // Persistent full-tower Diddy Party neon rings & cascading purple-gold oil rain
    if (isDiddyParty && partyRingsRef.current) {
      const h = Math.max(4, towerTopY + 0.5);
      partyRingsRef.current.children.forEach((child, idx) => {
        const frac = ((t * 0.22 + idx / 3) % 1);
        child.position.y = 0.25 + frac * (h - 0.25);
        child.rotation.z = t * (idx % 2 === 0 ? 1.1 : -1.1);
        const pulse = 1 + Math.sin(t * 4.5 + idx * 2) * 0.05;
        child.scale.set(pulse, pulse, 1);
      });
    }
    if (isDiddyParty && partyRainRef.current) {
      const h = Math.max(4, towerTopY + 1.2);
      partyRainRef.current.children.forEach((child, idx) => {
        const seed = partyRainSeeds[idx];
        if (!seed) return;
        const frac = (t * seed.speed + seed.phase) % 1;
        const y = h * (1 - frac);
        const angle = seed.angle + t * 0.35;
        child.position.set(
          Math.cos(angle) * seed.radius,
          y,
          Math.sin(angle) * seed.radius
        );
        child.scale.set(seed.size, seed.size * 2.2, seed.size);
      });
    }
  });

  return (
    <group>
      {/* Descending & Squirting Baby Oil Bottle */}
      <group ref={bottleGroupRef} position={[1.4, towerTopY + 10.5, -1.2]}>
        <group ref={bottleBodyRef}>
          {/* Main oil bottle body */}
          <mesh position={[0, 0, 0]} scale={[1.15, 1, 0.68]} castShadow raycast={() => null}>
            <cylinderGeometry args={[0.42, 0.46, 1.45, 24]} />
            <meshPhysicalMaterial
              color={isDiddyParty ? '#d8b4fe' : '#fffbeb'}
              emissive={isDiddyParty ? '#9333ea' : '#fef08a'}
              emissiveIntensity={isDiddyParty ? 0.68 : 0.26}
              roughness={0.04}
              metalness={isDiddyParty ? 0.28 : 0.08}
              clearcoat={1.0}
              clearcoatRoughness={0.03}
              ior={1.48}
              reflectivity={1.0}
              envMapIntensity={1.8}
              transparent
              opacity={0.9}
            />
          </mesh>
          {/* Rounded shoulders */}
          <mesh position={[0, 0.72, 0]} scale={[1.15, 0.55, 0.68]} raycast={() => null}>
            <sphereGeometry args={[0.42, 20, 14]} />
            <meshPhysicalMaterial
              color={isDiddyParty ? '#d8b4fe' : '#fffbeb'}
              emissive={isDiddyParty ? '#7e22ce' : '#000000'}
              emissiveIntensity={isDiddyParty ? 0.42 : 0}
              roughness={0.04}
              metalness={isDiddyParty ? 0.28 : 0.08}
              clearcoat={1.0}
              clearcoatRoughness={0.03}
              ior={1.48}
              envMapIntensity={1.8}
              transparent
              opacity={0.9}
            />
          </mesh>
          {/* Label band */}
          <mesh position={[0, -0.04, 0]} scale={[1.18, 1, 0.71]} raycast={() => null}>
            <cylinderGeometry args={[0.425, 0.445, 0.72, 24]} />
            <meshPhysicalMaterial
              color={isDiddyParty ? '#c026d3' : '#f472b6'}
              emissive={isDiddyParty ? '#a855f7' : '#db2777'}
              emissiveIntensity={isDiddyParty ? 0.95 : 0.32}
              roughness={0.18}
              clearcoat={0.85}
            />
          </mesh>
          {/* Bottle neck */}
          <mesh position={[0, 0.96, 0]} raycast={() => null}>
            <cylinderGeometry args={[0.17, 0.21, 0.26, 16]} />
            <meshStandardMaterial color={isDiddyParty ? '#facc15' : '#fde68a'} roughness={0.12} />
          </mesh>
          {/* Flip cap + squirt nozzle */}
          <mesh position={[0, 1.18, 0]} raycast={() => null}>
            <cylinderGeometry args={[0.2, 0.2, 0.26, 16]} />
            <meshStandardMaterial
              color={isDiddyParty ? '#facc15' : '#ec4899'}
              emissive={isDiddyParty ? '#d97706' : '#be185d'}
              emissiveIntensity={isDiddyParty ? 0.45 : 0.2}
              roughness={0.22}
              metalness={isDiddyParty ? 0.55 : 0.1}
            />
          </mesh>
          <mesh position={[0, 1.36, 0]} raycast={() => null}>
            <cylinderGeometry args={[0.055, 0.085, 0.16, 12]} />
            <meshStandardMaterial color={isDiddyParty ? '#fde047' : '#f9a8d4'} roughness={0.2} />
          </mesh>
        </group>
      </group>

      {/* Squirting oil stream */}
      <mesh ref={streamRef} visible={false} raycast={() => null}>
        <cylinderGeometry args={[0.06, 0.13, 2.75, 14]} />
        <meshStandardMaterial
          color={isDiddyParty ? '#f0abfc' : '#fef9c3'}
          emissive={isDiddyParty ? '#c026d3' : '#fde047'}
          emissiveIntensity={isDiddyParty ? 0.72 : 0.45}
          roughness={0.04}
          metalness={0.25}
          transparent
          opacity={0.85}
        />
      </mesh>

      {/* Falling splash droplets */}
      <group ref={dropletsGroupRef} visible={false}>
        {dropletSeeds.map((_, idx) => (
          <mesh key={idx} raycast={() => null}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshStandardMaterial
              color={isDiddyParty ? '#e879f9' : '#fef08a'}
              emissive={isDiddyParty ? '#a855f7' : '#facc15'}
              emissiveIntensity={isDiddyParty ? 0.65 : 0.4}
              roughness={0.04}
              metalness={0.25}
              transparent
              opacity={0.88}
            />
          </mesh>
        ))}
      </group>

      {/* Diddy Party (SUPER) full-tower HDR neon rings, volumetric shimmer & GPU rain */}
      {isDiddyParty && (
        <>
          <group ref={partyRingsRef}>
            {[0, 1, 2].map((idx) => (
              <mesh key={idx} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
                <torusGeometry args={[2.75, 0.05, 12, 48]} />
                <meshBasicMaterial
                  color={idx === 1 ? [2.4, 2.0, 0.4] : [2.2, 0.65, 2.5]}
                  transparent
                  opacity={0.72}
                  depthWrite={false}
                  toneMapped={false}
                />
              </mesh>
            ))}
          </group>
          <group ref={partyRainRef}>
            {partyRainSeeds.map((_, idx) => (
              <mesh key={idx} raycast={() => null}>
                <sphereGeometry args={[1, 10, 8]} />
                <meshPhysicalMaterial
                  color={idx % 3 === 0 ? '#fde047' : '#e879f9'}
                  emissive={idx % 3 === 0 ? '#eab308' : '#a855f7'}
                  emissiveIntensity={1.25}
                  roughness={0.03}
                  metalness={0.32}
                  clearcoat={1.0}
                  transparent
                  opacity={0.86}
                />
              </mesh>
            ))}
          </group>
          <GpuAbilityParticles
            count={84}
            bounds={[5.8, Math.max(6, towerTopY + 1.5), 5.8]}
            position={[0, Math.max(2.8, towerTopY * 0.5), 0]}
            colorA="#f0abfc"
            colorB="#fde047"
            speed={1.15}
            size={24}
            hdrBoost={2.1}
            mode="RAIN"
            seedOffset={puddle.id + 17}
          />
        </>
      )}
    </group>
  );
}

/**
 * The Rapture 3D Heavenly Light Beam:
 * Shines a tall column of radiant golden-white light straight down from the ceiling onto the raptured block,
 * complete with a shadow-casting overhead celestial spotlight, tracking warm point light, and radiant ground pool.
 */
export function RaptureBeam3D({
  rapture,
  towerTopY,
}: {
  rapture: RaptureState;
  towerTopY: number;
}) {
  const innerRef = useRef<THREE.Mesh>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const outerHaloRef = useRef<THREE.Mesh>(null);
  const spotTargetRef = useRef<THREE.Object3D>(null);
  const spotLightRef = useRef<THREE.SpotLight>(null);
  const trackingLightRef = useRef<THREE.PointLight>(null);
  const poolMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const beamHeight = towerTopY + 34;
  const radialAlphaMap = useMemo(() => getSoftRadialAlphaMap(), []);

  useEffect(() => {
    if (spotLightRef.current && spotTargetRef.current) {
      spotLightRef.current.target = spotTargetRef.current;
    }
  }, []);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const pulse = 1 + Math.sin(t * 5.2) * 0.08;
    if (innerRef.current) {
      innerRef.current.scale.set(0.92 + Math.sin(t * 8.1) * 0.1, 1, 0.92 + Math.sin(t * 8.1) * 0.1);
    }
    if (haloRef.current) {
      haloRef.current.rotation.z = t * 1.1;
    }
    if (outerHaloRef.current) {
      outerHaloRef.current.rotation.z = -t * 0.72;
      outerHaloRef.current.scale.setScalar(pulse);
    }
    if (spotLightRef.current) {
      spotLightRef.current.intensity = 155 + Math.sin(t * 4.5) * 24;
    }
    if (trackingLightRef.current) {
      // Soft pulsing celestial warmth illuminating surrounding Jenga blocks
      trackingLightRef.current.intensity = 42 + Math.sin(t * 6.4) * 10;
    }
    if (poolMatRef.current) {
      poolMatRef.current.opacity = 0.48 + Math.sin(t * 4.2) * 0.12;
    }
  });

  return (
    <group position={[rapture.originPos[0], 0, rapture.originPos[2]]}>
      {/* Spotlight target anchored at the base of the beam */}
      <object3D ref={spotTargetRef} position={[0, Math.max(0.2, rapture.originPos[1] - 1.5), 0]} />

      {/* Overhead Shadow-Casting Celestial Spotlight — casts dramatic golden god-ray shadows across tower & table! */}
      <spotLight
        ref={spotLightRef}
        position={[0, Math.max(towerTopY + 18, 28), 0]}
        color="#fff2c2"
        intensity={155}
        distance={60}
        angle={0.32}
        penumbra={0.82}
        decay={1.2}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0005}
      />

      {/* Mid-beam warm golden illumination light bathing nearby blocks */}
      <pointLight
        ref={trackingLightRef}
        position={[0, rapture.targetHoldPos[1] + 0.6, 0]}
        color="#fde68a"
        intensity={42}
        distance={22}
        decay={1.55}
      />

      {/* Secondary lower fill light so the origin cavity glows warmly */}
      <pointLight
        position={[0, Math.max(1.2, rapture.originPos[1] + 0.4), 0]}
        color="#fef08a"
        intensity={24}
        distance={14}
        decay={1.8}
      />

      {/* Outer Wide GLSL Volumetric Heavenly Light Shaft */}
      <VolumetricAbilityShaft
        topRadius={1.55}
        bottomRadius={3.2}
        height={beamHeight}
        position={[0, beamHeight / 2, 0]}
        color="#fde047"
        intensity={0.36}
        hdrBoost={1.85}
        streakCount={14}
        speed={0.65}
      />

      {/* Inner Intense White-Gold Volumetric Beam */}
      <VolumetricAbilityShaft
        topRadius={0.85}
        bottomRadius={1.75}
        height={beamHeight}
        position={[0, beamHeight / 2, 0]}
        color="#fffbeb"
        intensity={0.48}
        hdrBoost={2.35}
        streakCount={8}
        speed={-1.05}
      />

      {/* Bright radiant white-gold core */}
      <mesh ref={innerRef} position={[0, beamHeight / 2, 0]} raycast={() => null}>
        <cylinderGeometry args={[0.42, 0.92, beamHeight, 22, 1, true]} />
        <meshBasicMaterial
          color={[2.6, 2.4, 1.75]}
          transparent
          opacity={0.3}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>

      {/* Glowing golden light pool projected on the tabletop beneath the heavenly beam */}
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <circleGeometry args={[3.6, 36]} />
        <meshBasicMaterial
          ref={poolMatRef}
          color={[2.4, 2.05, 1.05]}
          alphaMap={radialAlphaMap}
          transparent
          opacity={0.5}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>

      {/* Radiant HDR blooming overhead double halo rings */}
      <mesh
        ref={haloRef}
        position={[0, rapture.targetHoldPos[1] + 1.05, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        raycast={() => null}
      >
        <torusGeometry args={[1.65, 0.095, 14, 42]} />
        <meshBasicMaterial
          color={[2.9, 2.4, 0.78]}
          transparent
          opacity={0.94}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh
        ref={outerHaloRef}
        position={[0, rapture.targetHoldPos[1] + 1.32, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        raycast={() => null}
      >
        <torusGeometry args={[2.35, 0.055, 12, 48]} />
        <meshBasicMaterial
          color={[2.4, 2.15, 1.1]}
          transparent
          opacity={0.72}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      <GpuAbilityParticles
        count={76}
        bounds={[3.8, Math.max(12, towerTopY + 5), 3.8]}
        position={[0, towerTopY * 0.6 + 2, 0]}
        colorA="#fffbeb"
        colorB="#facc15"
        speed={1.45}
        size={26}
        hdrBoost={2.35}
        mode="RISE"
        seedOffset={71}
      />
    </group>
  );
}

/**
 * Divine Intervention 3D Ascension:
 * Places a glowing golden halo over the falling block and slowly levitates & fades it into heaven.
 */
export function DivineAscension3D({
  ascension,
}: {
  ascension: DivineAscensionEffect;
}) {
  const isSuper = Boolean(ascension.isSuper);
  const groupRef = useRef<THREE.Group>(null);
  const blockMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const haloMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const outerHaloMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const beamMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const spawnedPerfRef = useRef<number>(performance.now());
  const prevIdRef = useRef<number>(ascension.id);

  useEffect(() => {
    if (ascension.id !== prevIdRef.current) {
      prevIdRef.current = ascension.id;
      spawnedPerfRef.current = performance.now();
    }
  }, [ascension.id]);

  useFrame(({ clock }) => {
    const ageSec = (performance.now() - spawnedPerfRef.current) / 1000;
    const duration = 2.8;
    const frac = Math.min(1, ageSec / duration);
    if (groupRef.current) {
      groupRef.current.visible = frac < 1;
      const liftY = Math.pow(frac, 1.25) * 9.5;
      groupRef.current.position.set(
        ascension.position[0],
        ascension.position[1] + liftY,
        ascension.position[2]
      );
      groupRef.current.rotation.y = Math.sin(clock.elapsedTime * 2.2) * 0.25;
    }
    const alpha = Math.max(0, 1 - Math.pow(frac, 1.45));
    if (blockMatRef.current) {
      blockMatRef.current.opacity = alpha * 0.92;
    }
    if (haloMatRef.current) {
      haloMatRef.current.opacity = alpha;
    }
    if (outerHaloMatRef.current) {
      outerHaloMatRef.current.opacity = alpha * 0.85;
    }
    if (beamMatRef.current) {
      beamMatRef.current.opacity = alpha * (isSuper ? 0.34 : 0.26);
    }
  });

  return (
    <group ref={groupRef} position={ascension.position}>
      {/* True GLSL Volumetric Heavenly Shaft around ascending block */}
      <VolumetricAbilityShaft
        topRadius={isSuper ? 1.15 : 0.9}
        bottomRadius={isSuper ? 2.15 : 1.75}
        height={14}
        position={[0, 5.5, 0]}
        color={isSuper ? '#c084fc' : '#fef08a'}
        intensity={isSuper ? 0.42 : 0.34}
        hdrBoost={2.0}
        streakCount={10}
        speed={1.1}
      />
      {/* Glowing HDR Halo above the ascending block */}
      <mesh position={[0, 0.82, 0]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
        <torusGeometry args={[1.05, 0.088, 12, 36]} />
        <meshBasicMaterial
          ref={haloMatRef}
          color={isSuper ? [2.5, 0.85, 2.8] : [2.8, 2.35, 0.7]}
          transparent
          opacity={1}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      {isSuper && (
        <mesh position={[0, 1.12, 0]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
          <torusGeometry args={[1.45, 0.065, 12, 40]} />
          <meshBasicMaterial
            ref={outerHaloMatRef}
            color={[2.7, 2.25, 0.65]}
            transparent
            opacity={0.88}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}
      {/* Ascending glossy clearcoat translucent block */}
      <group quaternion={ascension.quaternion}>
        <RoundedBox args={[BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_LENGTH]} radius={0.04} smoothness={3} raycast={() => null}>
          <meshPhysicalMaterial
            ref={blockMatRef}
            color={isSuper ? '#f3e8ff' : '#fef9c3'}
            emissive={isSuper ? '#a855f7' : '#facc15'}
            emissiveIntensity={isSuper ? 1.45 : 1.1}
            transparent
            opacity={0.92}
            roughness={0.12}
            clearcoat={1.0}
            clearcoatRoughness={0.08}
          />
        </RoundedBox>
      </group>
      <GpuAbilityParticles
        count={isSuper ? 56 : 36}
        bounds={[3.8, 2.8, 3.8]}
        colorA={isSuper ? '#f0abfc' : '#fffbeb'}
        colorB={isSuper ? '#fde047' : '#facc15'}
        speed={1.25}
        size={24}
        hdrBoost={2.1}
        mode="RISE"
        seedOffset={ascension.id + 13}
      />
    </group>
  );
}

/**
 * Divine Protection (SUPER version of Divine Intervention) 3D Persistent Guardian Aura:
 * Surrounds the tower in a translucent amethyst divine shield & counter-rotating purple-gold halo rings
 * for the entire rest of the active turn!
 */
export function DivineProtectionAura3D({ towerTopY }: { towerTopY: number }) {
  const domeRef = useRef<THREE.Mesh>(null);
  const ringTopRef = useRef<THREE.Mesh>(null);
  const ringMidRef = useRef<THREE.Mesh>(null);
  const ringBaseRef = useRef<THREE.Mesh>(null);
  const auraHeight = Math.max(8, towerTopY + 2.4);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const pulse = 1 + Math.sin(t * 2.8) * 0.03;
    if (domeRef.current) {
      domeRef.current.scale.set(pulse, 1, pulse);
      domeRef.current.rotation.y = t * 0.25;
      (domeRef.current.material as THREE.MeshBasicMaterial).opacity =
        0.11 + Math.sin(t * 3.4) * 0.035;
    }
    if (ringTopRef.current) {
      ringTopRef.current.rotation.z = t * 0.9;
      ringTopRef.current.position.y = towerTopY + 1.35 + Math.sin(t * 2.2) * 0.18;
    }
    if (ringMidRef.current) {
      ringMidRef.current.rotation.z = -t * 0.65;
      ringMidRef.current.rotation.x = Math.PI / 2 + Math.sin(t * 1.4) * 0.16;
    }
    if (ringBaseRef.current) {
      ringBaseRef.current.rotation.z = t * 0.55;
    }
  });

  const hologramAlpha = useMemo(() => getHologramGridAlphaMap(), []);

  return (
    <group>
      {/* Volumetric GLSL Amethyst Divine Barrier */}
      <VolumetricAbilityShaft
        topRadius={3.45}
        bottomRadius={3.68}
        height={auraHeight}
        position={[0, auraHeight / 2, 0]}
        color="#c084fc"
        intensity={0.34}
        hdrBoost={1.85}
        streakCount={14}
        speed={0.8}
      />
      {/* Alpha-mapped holographic hex/grid divine barrier veil */}
      <mesh ref={domeRef} position={[0, auraHeight / 2, 0]} raycast={() => null}>
        <cylinderGeometry args={[3.5, 3.7, auraHeight, 36, 1, true]} />
        <meshBasicMaterial
          color={[1.6, 0.7, 2.3]}
          alphaMap={hologramAlpha}
          transparent
          opacity={0.18}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      {/* Overhead royal-purple & gold HDR divine halo */}
      <mesh
        ref={ringTopRef}
        position={[0, towerTopY + 1.35, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        raycast={() => null}
      >
        <torusGeometry args={[2.55, 0.088, 14, 52]} />
        <meshBasicMaterial color={[2.5, 0.9, 2.8]} transparent opacity={0.88} depthWrite={false} toneMapped={false} />
      </mesh>
      {/* Mid-tower tilted guardian shield ring */}
      <mesh
        ref={ringMidRef}
        position={[0, auraHeight * 0.5, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        raycast={() => null}
      >
        <torusGeometry args={[3.58, 0.058, 12, 52]} />
        <meshBasicMaterial color={[2.6, 2.1, 0.65]} transparent opacity={0.72} depthWrite={false} toneMapped={false} />
      </mesh>
      {/* Base radiant violet seal ring */}
      <mesh
        ref={ringBaseRef}
        position={[0, 0.08, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        raycast={() => null}
      >
        <torusGeometry args={[3.62, 0.08, 12, 52]} />
        <meshBasicMaterial color={[2.0, 0.85, 2.6]} transparent opacity={0.82} depthWrite={false} toneMapped={false} />
      </mesh>
      <pointLight
        position={[0, towerTopY + 1.6, 0]}
        color="#c084fc"
        intensity={24}
        distance={20}
      />
      <GpuAbilityParticles
        count={76}
        bounds={[7.2, auraHeight + 1.2, 7.2]}
        position={[0, auraHeight * 0.5, 0]}
        colorA="#f0abfc"
        colorB="#fde047"
        speed={0.95}
        size={24}
        hdrBoost={2.0}
        mode="SWIRL"
        seedOffset={89}
      />
    </group>
  );
}

/**
 * Row Call (SUPER version of Zone Call) 3D Holographic Target Lock:
 * Wraps the exact locked row in a pulsing neon royal-purple laser perimeter frame + corner brackets!
 */
export function RowCallHighlight3D({
  layer,
  isPreview = false,
}: {
  layer: number;
  isPreview?: boolean;
}) {
  const frameRef = useRef<THREE.Group>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const yCenter = layer * BLOCK_HEIGHT + BLOCK_HEIGHT / 2;
  const half = 2.58;
  const barLen = half * 2;
  const corners: Array<[number, number]> = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ];

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const pulse = 1 + Math.sin(t * 5.2) * 0.025;
    if (frameRef.current) {
      frameRef.current.scale.set(pulse, 1, pulse);
    }
    if (ringMatRef.current) {
      ringMatRef.current.opacity = 0.68 + Math.sin(t * 6.5) * 0.25;
    }
  });

  return (
    <group position={[0, yCenter, 0]}>
      <group ref={frameRef}>
        {/* 4 glowing neon purple laser perimeter rails around the locked row */}
        <mesh position={[0, 0, -half]} raycast={() => null}>
          <boxGeometry args={[barLen, 0.075, 0.075]} />
          <meshBasicMaterial ref={ringMatRef} color="#e879f9" transparent opacity={0.85} depthWrite={false} />
        </mesh>
        <mesh position={[0, 0, half]} raycast={() => null}>
          <boxGeometry args={[barLen, 0.075, 0.075]} />
          <meshBasicMaterial color="#e879f9" transparent opacity={0.85} depthWrite={false} />
        </mesh>
        <mesh position={[-half, 0, 0]} raycast={() => null}>
          <boxGeometry args={[0.075, 0.075, barLen]} />
          <meshBasicMaterial color="#e879f9" transparent opacity={0.85} depthWrite={false} />
        </mesh>
        <mesh position={[half, 0, 0]} raycast={() => null}>
          <boxGeometry args={[0.075, 0.075, barLen]} />
          <meshBasicMaterial color="#e879f9" transparent opacity={0.85} depthWrite={false} />
        </mesh>

        {/* Translucent alpha-mapped holographic royal-purple band covering the locked layer edges */}
        <mesh raycast={() => null}>
          <boxGeometry args={[barLen - 0.04, BLOCK_HEIGHT * 0.96, barLen - 0.04]} />
          <meshBasicMaterial
            color={[1.9, 0.75, 2.5]}
            alphaMap={getHologramGridAlphaMap()}
            transparent
            opacity={0.22}
            side={THREE.DoubleSide}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>

        {/* 4 vertical HDR glowing corner target-lock pillars */}
        {corners.map(([cx, cz], idx) => (
          <mesh key={idx} position={[cx, 0, cz]} raycast={() => null}>
            <boxGeometry args={[0.14, BLOCK_HEIGHT + 0.24, 0.14]} />
            <meshBasicMaterial color={[2.6, 0.95, 2.9]} transparent opacity={0.95} depthWrite={false} toneMapped={false} />
          </mesh>
        ))}
      </group>

      <GpuAbilityParticles
        count={42}
        bounds={[5.8, BLOCK_HEIGHT * 1.5, 5.8]}
        colorA="#f0abfc"
        colorB="#a855f7"
        speed={0.95}
        size={22}
        hdrBoost={2.1}
        mode="SWIRL"
        seedOffset={layer + 211}
      />

      <Html position={[half + 0.55, 0.12, half + 0.55]} center distanceFactor={16} zIndexRange={[12, 0]}>
        <div className="pointer-events-none whitespace-nowrap rounded-full border border-purple-300/90 bg-purple-950/95 px-2.5 py-0.5 text-[10px] font-black tracking-wide text-purple-100 shadow-lg shadow-purple-500/50">
          {isPreview ? `★ 🎯 CLICK TO LOCK ROW #${layer + 1}` : `★ 🎯 ROW #${layer + 1} ONLY`}
        </div>
      </Html>
    </group>
  );
}

function PendingChainedBlockMesh({
  blockId,
  position,
  quaternion,
}: {
  blockId: number;
  position: Vec3;
  quaternion?: Quat;
}) {
  const woodMaps = useMemo(() => getBlockWoodMaps(blockId % 6), [blockId]);
  const tint = useMemo(() => getBlockTintColor(blockId), [blockId]);
  const matRef = useRef<THREE.MeshStandardMaterial>(null);

  useFrame(({ clock }) => {
    if (!matRef.current) return;
    const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 34 + blockId);
    matRef.current.emissiveIntensity = 0.45 + 0.95 * pulse;
  });

  return (
    <RigidBody
      type="fixed"
      position={position}
      quaternion={quaternion ?? [0, 0, 0, 1]}
      colliders={false}
    >
      <CuboidCollider args={[BLOCK_WIDTH / 2, BLOCK_HEIGHT / 2, BLOCK_LENGTH / 2]} />
      <RoundedBox
        args={[BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_LENGTH]}
        radius={0.04}
        smoothness={2}
        castShadow
        receiveShadow
        raycast={() => null}
      >
        <meshPhysicalMaterial
          ref={matRef}
          map={woodMaps.map}
          normalMap={woodMaps.normalMap}
          roughnessMap={woodMaps.roughnessMap}
          color={tint}
          emissive="#c026d3"
          emissiveIntensity={1.35}
          roughness={0.35}
          clearcoat={0.7}
        />
      </RoundedBox>
    </RigidBody>
  );
}

/**
 * Smite / Super-Smite 3D Pinpoint Lightning Strike + Sequential Visible Chain Lightning:
 * - Standard Smite: single sky-to-block cyan lightning bolt + ash puff.
 * - Super-Smite: 3 sequential strikes (t=0.00s Sky->#1, t=0.48s visible chain #1->#2, t=0.96s visible chain #2->#3),
 *   with chained target blocks remaining physically solid until their lightning bolt hits and vaporizes them!
 */
export function SmiteLightning3D({
  smite,
  towerTopY,
}: {
  smite: SmiteEffectState;
  towerTopY: number;
}) {
  const skyBoltGroupRef = useRef<THREE.Group>(null);
  const chain1GroupRef = useRef<THREE.Group>(null);
  const chain2GroupRef = useRef<THREE.Group>(null);
  const travelOrb1Ref = useRef<THREE.Mesh>(null);
  const travelOrb2Ref = useRef<THREE.Mesh>(null);
  const ashGroupRef = useRef<THREE.Group>(null);
  const shockRingsRef = useRef<THREE.Group>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const spawnedPerfRef = useRef<number>(performance.now());
  const prevIdRef = useRef<number>(smite.id);

  const isSuperSmite = Boolean(smite.isSuper);
  const chainedTargets = smite.chainedTargets ?? [];
  const [struckChainCount, setStruckChainCount] = useState<number>(isSuperSmite ? 0 : chainedTargets.length);

  useEffect(() => {
    if (smite.id !== prevIdRef.current) {
      prevIdRef.current = smite.id;
      spawnedPerfRef.current = performance.now();
    }
    if (!isSuperSmite || chainedTargets.length === 0) {
      setStruckChainCount(chainedTargets.length);
      return;
    }
    setStruckChainCount(0);
    const t1 = window.setTimeout(() => setStruckChainCount(1), 480);
    const t2 =
      chainedTargets.length >= 2
        ? window.setTimeout(() => setStruckChainCount(2), 960)
        : null;
    return () => {
      window.clearTimeout(t1);
      if (t2 !== null) window.clearTimeout(t2);
    };
  }, [smite.id, isSuperSmite, chainedTargets.length]);

  // Build jagged lightning polyline + segments between two 3D points (with optional outward arc bow so chains read clearly around the tower)
  const buildBolt = (
    from: THREE.Vector3,
    to: THREE.Vector3,
    steps: number,
    seed: number,
    jitterAmp: number,
    outwardBow = 0
  ) => {
    const midCenter = from.clone().add(to).multiplyScalar(0.5);
    const radialOut = new THREE.Vector3(midCenter.x, 0, midCenter.z);
    if (radialOut.lengthSq() < 0.05) {
      radialOut.set(Math.cos(seed), 0, Math.sin(seed));
    }
    radialOut.normalize();

    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const arcWeight = Math.sin(f * Math.PI);
      const jitter = i === 0 || i === steps ? 0 : arcWeight * jitterAmp;
      const jx = i === 0 || i === steps ? 0 : Math.sin(i * 4.3 + seed) * jitter;
      const jy = i === 0 || i === steps ? 0 : Math.cos(i * 6.1 + seed) * (jitter * 0.45);
      const jz = i === 0 || i === steps ? 0 : Math.cos(i * 5.7 + seed) * jitter;
      pts.push(
        new THREE.Vector3(
          THREE.MathUtils.lerp(from.x, to.x, f) + radialOut.x * outwardBow * arcWeight + jx,
          THREE.MathUtils.lerp(from.y, to.y, f) + jy,
          THREE.MathUtils.lerp(from.z, to.z, f) + radialOut.z * outwardBow * arcWeight + jz
        )
      );
    }
    const segs: Array<{ pos: Vec3; quat: Quat; len: number }> = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const dir = b.clone().sub(a);
      const len = dir.length();
      if (len < 1e-4) continue;
      const q = new THREE.Quaternion().setFromUnitVectors(up, dir.normalize());
      segs.push({
        pos: [mid.x, mid.y, mid.z],
        quat: [q.x, q.y, q.z, q.w],
        len,
      });
    }
    return { pts, segs };
  };

  // Pre-build Sky -> Target 1, Chain 1 (Target 1 -> Target 2), and Chain 2 (Target 2 -> Target 3)
  const { skySegs, chain1, chain2 } = useMemo(() => {
    const startY = Math.max(towerTopY + 14, smite.position[1] + 16);
    const target1 = new THREE.Vector3(...smite.position);
    const sky = buildBolt(
      new THREE.Vector3(smite.position[0], startY, smite.position[2]),
      target1,
      10,
      smite.id,
      0.95,
      0
    );
    const target2 = chainedTargets[0] ? new THREE.Vector3(...chainedTargets[0].position) : null;
    const target3 = chainedTargets[1] ? new THREE.Vector3(...chainedTargets[1].position) : null;
    const c1 = target2
      ? buildBolt(target1, target2, 10, smite.id + 31, 0.72, 1.45)
      : { pts: [] as THREE.Vector3[], segs: [] as Array<{ pos: Vec3; quat: Quat; len: number }> };
    const c2 =
      target2 && target3
        ? buildBolt(target2, target3, 10, smite.id + 67, 0.72, 1.55)
        : { pts: [] as THREE.Vector3[], segs: [] as Array<{ pos: Vec3; quat: Quat; len: number }> };
    return { skySegs: sky.segs, chain1: c1, chain2: c2 };
  }, [smite.id, smite.position, chainedTargets, towerTopY]);

  const strikeOrigins = useMemo<Array<{ pos: Vec3; strikeAtSec: number }>>(
    () => [
      { pos: smite.position, strikeAtSec: 0 },
      ...chainedTargets.map((ct, idx) => ({
        pos: ct.position,
        strikeAtSec: isSuperSmite ? (idx + 1) * 0.48 : 0,
      })),
    ],
    [smite.position, chainedTargets, isSuperSmite]
  );

  const ashPuffs = useMemo(
    () =>
      strikeOrigins.flatMap((entry, oIdx) =>
        Array.from({ length: oIdx === 0 ? 14 : 12 }, (_, i) => {
          const count = oIdx === 0 ? 14 : 12;
          const angle = (i / count) * Math.PI * 2 + oIdx * 0.7;
          const speed = 0.65 + (i % 4) * 0.35;
          return {
            origin: entry.pos,
            strikeAtSec: entry.strikeAtSec,
            vx: Math.cos(angle) * speed,
            vy: 0.35 + (i % 3) * 0.32,
            vz: Math.sin(angle) * speed,
            size: 0.24 + (i % 4) * 0.1,
            isEmber: i % 3 === 0,
          };
        })
      ),
    [strikeOrigins]
  );

  const samplePolyline = (pts: THREE.Vector3[], frac: number): THREE.Vector3 | null => {
    if (pts.length < 2) return null;
    const clamped = THREE.MathUtils.clamp(frac, 0, 1);
    const scaled = clamped * (pts.length - 1);
    const i0 = Math.min(pts.length - 2, Math.floor(scaled));
    const t = scaled - i0;
    return pts[i0].clone().lerp(pts[i0 + 1], t);
  };

  useFrame(({ clock }) => {
    const ageSec = (performance.now() - spawnedPerfRef.current) / 1000;
    const flicker = Math.sin(clock.elapsedTime * 78) > -0.45;

    // 1. Sky-to-Target-1 Bolt
    const skyDur = isSuperSmite ? 0.92 : 0.55;
    if (skyBoltGroupRef.current) {
      skyBoltGroupRef.current.visible = ageSec < skyDur && flicker;
    }

    // 2. Super-Smite Chain Arc #1 (Target 1 -> Target 2): travels 0.20s -> 0.48s, crackles through 1.48s
    if (chain1GroupRef.current && isSuperSmite && chain1.segs.length > 0) {
      const startT = 0.2;
      const arriveT = 0.48;
      const endT = 1.48;
      const visible = ageSec >= startT && ageSec < endT && flicker;
      chain1GroupRef.current.visible = visible;
      if (visible) {
        const travelFrac = THREE.MathUtils.clamp((ageSec - startT) / (arriveT - startT), 0, 1);
        const total = chain1GroupRef.current.children.length;
        chain1GroupRef.current.children.forEach((child, idx) => {
          child.visible = idx / Math.max(1, total) <= travelFrac;
        });
      }
      if (travelOrb1Ref.current) {
        const inFlight = ageSec >= startT && ageSec <= arriveT + 0.08;
        travelOrb1Ref.current.visible = inFlight;
        if (inFlight) {
          const frac = THREE.MathUtils.clamp((ageSec - startT) / (arriveT - startT), 0, 1);
          const p = samplePolyline(chain1.pts, frac);
          if (p) travelOrb1Ref.current.position.copy(p);
          const s = 0.34 + Math.sin(clock.elapsedTime * 60) * 0.1;
          travelOrb1Ref.current.scale.set(s, s, s);
        }
      }
    }

    // 3. Super-Smite Chain Arc #2 (Target 2 -> Target 3): travels 0.68s -> 0.96s, crackles through 1.72s
    if (chain2GroupRef.current && isSuperSmite && chain2.segs.length > 0) {
      const startT = 0.68;
      const arriveT = 0.96;
      const endT = 1.72;
      const visible = ageSec >= startT && ageSec < endT && flicker;
      chain2GroupRef.current.visible = visible;
      if (visible) {
        const travelFrac = THREE.MathUtils.clamp((ageSec - startT) / (arriveT - startT), 0, 1);
        const total = chain2GroupRef.current.children.length;
        chain2GroupRef.current.children.forEach((child, idx) => {
          child.visible = idx / Math.max(1, total) <= travelFrac;
        });
      }
      if (travelOrb2Ref.current) {
        const inFlight = ageSec >= startT && ageSec <= arriveT + 0.08;
        travelOrb2Ref.current.visible = inFlight;
        if (inFlight) {
          const frac = THREE.MathUtils.clamp((ageSec - startT) / (arriveT - startT), 0, 1);
          const p = samplePolyline(chain2.pts, frac);
          if (p) travelOrb2Ref.current.position.copy(p);
          const s = 0.38 + Math.sin(clock.elapsedTime * 60) * 0.12;
          travelOrb2Ref.current.scale.set(s, s, s);
        }
      }
    }

    // 4. Dynamic Point Light jumps to whichever target was just struck!
    if (lightRef.current) {
      if (!isSuperSmite) {
        lightRef.current.intensity = ageSec < 0.55 ? 42 * (1 - ageSec / 0.55) : 0;
      } else {
        let activeStrikeIdx = 0;
        for (let i = strikeOrigins.length - 1; i >= 0; i--) {
          if (ageSec >= strikeOrigins[i].strikeAtSec) {
            activeStrikeIdx = i;
            break;
          }
        }
        const activeOrigin = strikeOrigins[activeStrikeIdx];
        const localAge = ageSec - activeOrigin.strikeAtSec;
        lightRef.current.position.set(
          activeOrigin.pos[0],
          activeOrigin.pos[1],
          activeOrigin.pos[2]
        );
        lightRef.current.intensity =
          localAge >= 0 && localAge < 0.68 ? (activeStrikeIdx === 2 ? 85 : 68) * (1 - localAge / 0.68) : 0;
      }
    }

    // 5. Sequential Shockwave Rings (each ring triggers at its own strikeAtSec!)
    if (shockRingsRef.current && isSuperSmite) {
      let anyVisible = false;
      shockRingsRef.current.children.forEach((child, idx) => {
        const originEntry = strikeOrigins[idx];
        if (!originEntry) {
          child.visible = false;
          return;
        }
        const localAge = ageSec - originEntry.strikeAtSec;
        const ringDur = idx === 2 ? 1.25 : 1.05;
        if (localAge < 0 || localAge >= ringDur) {
          child.visible = false;
          return;
        }
        anyVisible = true;
        child.visible = true;
        const ringFrac = localAge / ringDur;
        const maxScale = idx === 2 ? 4.8 : idx === 0 ? 4.2 : 3.8;
        const s = 0.35 + Math.pow(ringFrac, 0.62) * maxScale;
        child.scale.set(s, s, s);
        const mat = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, 0.94 * (1 - ringFrac));
      });
      shockRingsRef.current.visible = anyVisible;
    }

    // 6. Sequential Ash & Ember Bursts (each target explodes into ash at its own strikeAtSec!)
    if (ashGroupRef.current) {
      let anyAshVisible = false;
      ashGroupRef.current.children.forEach((child, idx) => {
        const p = ashPuffs[idx];
        if (!p) {
          child.visible = false;
          return;
        }
        const localAge = ageSec - p.strikeAtSec;
        if (localAge < 0 || localAge >= 1.95) {
          child.visible = false;
          return;
        }
        anyAshVisible = true;
        child.visible = true;
        const ashFrac = localAge / 1.95;
        const spread = 1 - Math.pow(1 - ashFrac, 2);
        child.position.set(
          p.origin[0] + p.vx * spread * 2.15,
          p.origin[1] + p.vy * spread * 1.95,
          p.origin[2] + p.vz * spread * 2.15
        );
        const s = p.size * (0.65 + spread * 1.45) * Math.max(0.01, 1 - ashFrac * 0.75);
        child.scale.set(s, s, s);
      });
      ashGroupRef.current.visible = anyAshVisible;
    }
  });

  const renderBoltSeg = (
    seg: { pos: Vec3; quat: Quat; len: number },
    key: string,
    coreRadius: number,
    glowRadius: number,
    glowColor: string
  ) => (
    <group key={key} position={seg.pos} quaternion={seg.quat}>
      {/* Super-bright HDR white-hot lightning core (blooms crisply in UnrealBloomPass) */}
      <mesh raycast={() => null}>
        <cylinderGeometry args={[coreRadius, coreRadius, seg.len + 0.08, 8]} />
        <meshBasicMaterial color={[3.6, 3.8, 4.2]} toneMapped={false} />
      </mesh>
      <mesh raycast={() => null}>
        <cylinderGeometry args={[glowRadius, glowRadius, seg.len + 0.08, 8]} />
        <meshBasicMaterial
          color={glowColor}
          transparent
          opacity={isSuperSmite ? 0.78 : 0.55}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
    </group>
  );

  return (
    <group>
      {/* Keep chained target blocks physically solid & crackling until their chain bolt strikes them! */}
      {isSuperSmite &&
        chainedTargets.map((ct, idx) =>
          idx >= struckChainCount ? (
            <PendingChainedBlockMesh
              key={`pending-chain-${smite.id}-${ct.blockId}`}
              blockId={ct.blockId}
              position={ct.position}
              quaternion={ct.quaternion}
            />
          ) : null
        )}

      <pointLight
        ref={lightRef}
        position={smite.position}
        color={isSuperSmite ? '#e879f9' : '#7dd3fc'}
        intensity={isSuperSmite ? 68 : 42}
        distance={isSuperSmite ? 24 : 14}
      />

      {/* Strike #1: Sky -> Target 1 */}
      <group ref={skyBoltGroupRef}>
        {skySegs.map((seg, idx) =>
          renderBoltSeg(
            seg,
            `sky-${idx}`,
            isSuperSmite ? 0.12 : 0.075,
            isSuperSmite ? 0.36 : 0.2,
            isSuperSmite ? '#c026d3' : '#38bdf8'
          )
        )}
      </group>

      {/* Strike #2: Visible Chain Arc (Target 1 -> Target 2) */}
      {isSuperSmite && chain1.segs.length > 0 && (
        <>
          <group ref={chain1GroupRef} visible={false}>
            {chain1.segs.map((seg, idx) =>
              renderBoltSeg(seg, `c1-${idx}`, 0.11, 0.34, '#e879f9')
            )}
          </group>
          <mesh ref={travelOrb1Ref} visible={false} raycast={() => null}>
            <sphereGeometry args={[1, 12, 10]} />
            <meshBasicMaterial color="#fdf4ff" />
          </mesh>
        </>
      )}

      {/* Strike #3: Visible Chain Arc (Target 2 -> Target 3) */}
      {isSuperSmite && chain2.segs.length > 0 && (
        <>
          <group ref={chain2GroupRef} visible={false}>
            {chain2.segs.map((seg, idx) =>
              renderBoltSeg(seg, `c2-${idx}`, 0.13, 0.4, '#a855f7')
            )}
          </group>
          <mesh ref={travelOrb2Ref} visible={false} raycast={() => null}>
            <sphereGeometry args={[1, 12, 10]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        </>
      )}

      {/* Sequential Shockwave Rings at each struck target */}
      {isSuperSmite && (
        <group ref={shockRingsRef}>
          {strikeOrigins.map((entry, idx) => (
            <mesh
              key={`super-ring-${idx}`}
              position={entry.pos}
              rotation={[Math.PI / 2, 0, 0]}
              visible={false}
              raycast={() => null}
            >
              <torusGeometry args={[1, 0.095, 10, 32]} />
              <meshBasicMaterial
                color={idx === 2 ? '#f0abfc' : idx === 1 ? '#e879f9' : '#a855f7'}
                transparent
                opacity={0.94}
                depthWrite={false}
              />
            </mesh>
          ))}
        </group>
      )}

      {/* Sequential Ash & Ember Bursts */}
      <group ref={ashGroupRef}>
        {ashPuffs.map((p, idx) => (
          <mesh key={idx} visible={false} raycast={() => null}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshStandardMaterial
              color={p.isEmber ? (isSuperSmite ? '#e879f9' : '#fb923c') : '#57534e'}
              emissive={p.isEmber ? (isSuperSmite ? '#a855f7' : '#f97316') : '#292524'}
              emissiveIntensity={p.isEmber ? 1.35 : 0.15}
              roughness={0.95}
              transparent
              opacity={p.isEmber ? 0.92 : 0.62}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/**
 * Reworked Karate Flick — Super Smash Bros. Ultimate Final Smash Impact, Collision-Free Launch & Blast-Zone KO!
 * Phase 1 (0..1.5s): Crimson-and-black 3D starburst & hitstop rings crackling around the zoomed-in struck block.
 * Phase 2 (1.5..2.15s): Collision-free tumbling block rockets diagonally out with fiery Smash knockback smoke trail.
 * Phase 3 (2.15..3.7s): Giant Smash Bros Blast-Zone KO energy pillar shooting inward toward the tower + starburst + flying stars.
 */
export function KarateSmashEffect3D({ smash }: { smash: KarateSmashState }) {
  const startedPerfRef = useRef<number>(performance.now());
  const prevIdRef = useRef<number>(smash.id);

  const impactGroupRef = useRef<THREE.Group>(null);
  const impactRingARef = useRef<THREE.Mesh>(null);
  const impactRingBRef = useRef<THREE.Mesh>(null);
  const impactLightRef = useRef<THREE.PointLight>(null);

  const flightGroupRef = useRef<THREE.Group>(null);
  const flyingBlockRef = useRef<THREE.Mesh>(null);
  const smokeTrailGroupRef = useRef<THREE.Group>(null);

  const koGroupRef = useRef<THREE.Group>(null);
  const koBeamOuterRef = useRef<THREE.Mesh>(null);
  const koBeamMidRef = useRef<THREE.Mesh>(null);
  const koBeamCoreRef = useRef<THREE.Mesh>(null);
  const koCoreFlashRef = useRef<THREE.Mesh>(null);
  const koRing1Ref = useRef<THREE.Mesh>(null);
  const koRing2Ref = useRef<THREE.Mesh>(null);
  const koRing3Ref = useRef<THREE.Mesh>(null);
  const koStarsGroupRef = useRef<THREE.Group>(null);
  const koLightRef = useRef<THREE.PointLight>(null);

  const woodMaps = useMemo(() => getBlockWoodMaps(smash.blockId % 6), [smash.blockId]);
  const blockTint = useMemo(() => getBlockTintColor(smash.blockId), [smash.blockId]);

  const impactSpikes = useMemo(() => {
    const spikes: Array<{ quat: THREE.Quaternion; len: number; isBlack: boolean }> = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 14; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 14);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const dir = new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.sin(theta)
      ).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(up, dir);
      spikes.push({
        quat,
        len: 2.1 + (i % 3) * 0.75,
        isBlack: i % 3 === 0,
      });
    }
    return spikes;
  }, []);

  const smokeSeeds = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        lag: (i + 1) * 0.058,
        jitterX: Math.sin(i * 2.7) * 0.32,
        jitterY: Math.cos(i * 3.1) * 0.32,
        jitterZ: Math.sin(i * 4.3) * 0.32,
        baseSize: 0.28 + (i % 4) * 0.12,
        isFire: i < 4,
      })),
    []
  );

  const koStarSeeds = useMemo(() => {
    const colors = ['#ffffff', '#fde047', '#38bdf8', '#fb7185', '#ef4444'];
    return Array.from({ length: 20 }, (_, i) => {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 20);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i + 0.7;
      return {
        dx: Math.sin(phi) * Math.cos(theta),
        dy: Math.cos(phi),
        dz: Math.sin(phi) * Math.sin(theta),
        speed: 5.5 + (i % 5) * 1.9,
        size: 0.26 + (i % 3) * 0.14,
        color: colors[i % colors.length],
      };
    });
  }, []);

  // Orientation so the giant Smash Bros KO pillar points straight from blastPos INWARD toward the tower!
  const koBeamQuat = useMemo(() => {
    const inward = new THREE.Vector3(
      smash.origin[0] - smash.blastPos[0],
      smash.origin[1] - smash.blastPos[1],
      smash.origin[2] - smash.blastPos[2]
    ).normalize();
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), inward);
  }, [smash.origin, smash.blastPos]);

  useFrame(({ clock }) => {
    if (prevIdRef.current !== smash.id) {
      prevIdRef.current = smash.id;
      startedPerfRef.current = performance.now();
    }
    const elapsedMs = performance.now() - startedPerfRef.current;
    const impactMs = smash.impactDurationMs;
    const flightMs = smash.flightDurationMs;
    const koMs = smash.koDurationMs;
    const launchEndMs = impactMs + flightMs;
    const totalMs = launchEndMs + koMs;

    const inImpact = elapsedMs < impactMs;
    const inFlight = elapsedMs >= impactMs && elapsedMs < launchEndMs;
    const inKo = elapsedMs >= launchEndMs && elapsedMs < totalMs;

    // Phase 1: Smash Ultimate 3D impact burst & hitstop rings
    if (impactGroupRef.current) {
      impactGroupRef.current.visible = inImpact;
      if (inImpact) {
        const u = Math.min(1, elapsedMs / impactMs);
        const snap = u < 0.1 ? 0.35 + (u / 0.1) * 1.05 : 1.12 + Math.sin(clock.elapsedTime * 38) * 0.16;
        impactGroupRef.current.scale.set(snap, snap, snap);
        impactGroupRef.current.rotation.z = Math.sin(clock.elapsedTime * 42) * 0.14;
      }
    }
    if (impactRingARef.current && inImpact) {
      const pulse = 0.85 + ((elapsedMs % 360) / 360) * 1.45;
      impactRingARef.current.scale.set(pulse, pulse, pulse);
      impactRingARef.current.rotation.x = clock.elapsedTime * 6;
      impactRingARef.current.rotation.y = clock.elapsedTime * 4.5;
    }
    if (impactRingBRef.current && inImpact) {
      const pulse = 0.7 + (((elapsedMs + 180) % 360) / 360) * 1.65;
      impactRingBRef.current.scale.set(pulse, pulse, pulse);
      impactRingBRef.current.rotation.z = -clock.elapsedTime * 5.2;
      impactRingBRef.current.rotation.x = Math.PI / 3;
    }
    if (impactLightRef.current) {
      impactLightRef.current.intensity = inImpact
        ? 45 + Math.sin(clock.elapsedTime * 48) * 20
        : 0;
    }

    // Phase 2: Collision-free launched block tumbling diagonally with Smash knockback smoke trail
    if (flightGroupRef.current) {
      flightGroupRef.current.visible = inFlight;
    }
    if (inFlight && flyingBlockRef.current) {
      const rawT = Math.min(1, (elapsedMs - impactMs) / Math.max(1, flightMs));
      const posT = 1 - Math.pow(1 - rawT, 1.32);
      const bx = smash.origin[0] + (smash.blastPos[0] - smash.origin[0]) * posT;
      const by =
        smash.origin[1] +
        (smash.blastPos[1] - smash.origin[1]) * posT +
        Math.sin(rawT * Math.PI) * 1.35;
      const bz = smash.origin[2] + (smash.blastPos[2] - smash.origin[2]) * posT;
      flyingBlockRef.current.position.set(bx, by, bz);
      const spinSec = (elapsedMs - impactMs) / 1000;
      flyingBlockRef.current.rotation.set(
        spinSec * 22,
        spinSec * 18,
        spinSec * 15
      );

      if (smokeTrailGroupRef.current) {
        smokeTrailGroupRef.current.children.forEach((child, idx) => {
          const seed = smokeSeeds[idx];
          const trailT = posT - seed.lag;
          if (trailT <= 0.01) {
            child.visible = false;
            return;
          }
          child.visible = true;
          const sx =
            smash.origin[0] +
            (smash.blastPos[0] - smash.origin[0]) * trailT +
            seed.jitterX * (1 + rawT);
          const sy =
            smash.origin[1] +
            (smash.blastPos[1] - smash.origin[1]) * trailT +
            Math.sin(Math.min(1, trailT) * Math.PI) * 1.35 +
            seed.jitterY * (1 + rawT);
          const sz =
            smash.origin[2] +
            (smash.blastPos[2] - smash.origin[2]) * trailT +
            seed.jitterZ * (1 + rawT);
          child.position.set(sx, sy, sz);
          const puffScale = seed.baseSize * (1.25 + (posT - trailT) * 2.6) * (1 - rawT * 0.25);
          child.scale.set(puffScale, puffScale, puffScale);
        });
      }
    }

    // Phase 3: Giant Super Smash Bros. Ultimate Blast-Zone KO Pillar & Explosion
    if (koGroupRef.current) {
      koGroupRef.current.visible = inKo;
    }
    if (inKo) {
      const u = Math.min(1, (elapsedMs - launchEndMs) / Math.max(1, koMs));
      // Rapid snap-in (0..0.12), fierce hold, then crisp taper-out just like SSBU Blast Zone KO!
      const widthEnv =
        u < 0.1
          ? 0.2 + (u / 0.1) * 1.15
          : Math.max(0.001, (1 - (u - 0.1) / 0.9) * (1.22 + Math.sin(u * 42) * 0.1));
      const lenEnv = u < 0.08 ? 0.3 + (u / 0.08) * 0.85 : Math.max(0.05, 1.15 - u * 0.45);
      const fade = Math.max(0, 1 - Math.pow(u, 1.45));

      if (koBeamOuterRef.current) {
        koBeamOuterRef.current.scale.set(widthEnv, lenEnv, widthEnv);
        (koBeamOuterRef.current.material as THREE.MeshBasicMaterial).opacity = 0.62 * fade;
      }
      if (koBeamMidRef.current) {
        koBeamMidRef.current.scale.set(widthEnv * 0.9, lenEnv * 0.95, widthEnv * 0.9);
        (koBeamMidRef.current.material as THREE.MeshBasicMaterial).opacity = 0.78 * fade;
      }
      if (koBeamCoreRef.current) {
        koBeamCoreRef.current.scale.set(widthEnv * 0.75, lenEnv, widthEnv * 0.75);
        (koBeamCoreRef.current.material as THREE.MeshBasicMaterial).opacity = 0.96 * fade;
      }
      if (koCoreFlashRef.current) {
        const coreS = u < 0.12 ? 0.5 + (u / 0.12) * 3.4 : Math.max(0.01, 3.9 * (1 - u));
        koCoreFlashRef.current.scale.set(coreS, coreS, coreS);
        (koCoreFlashRef.current.material as THREE.MeshBasicMaterial).opacity = 0.95 * fade;
      }
      if (koRing1Ref.current) {
        const r1 = 0.5 + u * 8.2;
        koRing1Ref.current.scale.set(r1, r1, r1);
        (koRing1Ref.current.material as THREE.MeshBasicMaterial).opacity = 0.92 * fade;
      }
      if (koRing2Ref.current) {
        const r2 = 0.4 + Math.pow(u, 0.8) * 10.5;
        koRing2Ref.current.scale.set(r2, r2, r2);
        (koRing2Ref.current.material as THREE.MeshBasicMaterial).opacity = 0.78 * fade;
      }
      if (koRing3Ref.current) {
        const r3 = 0.3 + Math.pow(u, 0.65) * 6.4;
        koRing3Ref.current.scale.set(r3, r3, r3);
        (koRing3Ref.current.material as THREE.MeshBasicMaterial).opacity = 0.85 * fade;
      }
      if (koStarsGroupRef.current) {
        const spread = 1 - Math.pow(1 - u, 2.2);
        koStarsGroupRef.current.children.forEach((child, idx) => {
          const s = koStarSeeds[idx];
          const dist = s.speed * spread;
          child.position.set(s.dx * dist, s.dy * dist, s.dz * dist);
          child.rotation.set(u * 12 + idx, u * 9, u * 7);
          const sc = s.size * (1.25 - u * 0.95);
          child.scale.set(sc, sc, sc);
        });
      }
      if (koLightRef.current) {
        koLightRef.current.intensity = 95 * Math.pow(1 - u, 1.5);
      }
    } else if (koLightRef.current) {
      koLightRef.current.intensity = 0;
    }
  });

  return (
    <group>
      {/* Phase 1: 3D Smash Ultimate Impact Starburst & Rings */}
      <pointLight
        ref={impactLightRef}
        position={smash.origin}
        color="#ff1e42"
        intensity={0}
        distance={14}
      />
      <group ref={impactGroupRef} position={smash.origin} visible={false}>
        {impactSpikes.map((sp, idx) => (
          <group key={idx} quaternion={sp.quat}>
            <mesh position={[0, sp.len * 0.52, 0]} raycast={() => null}>
              <coneGeometry args={[sp.isBlack ? 0.19 : 0.14, sp.len, 4]} />
              <meshBasicMaterial
                color={sp.isBlack ? '#09090b' : idx % 2 === 0 ? '#ef4444' : '#ffffff'}
                transparent
                opacity={sp.isBlack ? 0.95 : 0.92}
                depthWrite={false}
              />
            </mesh>
          </group>
        ))}
        <mesh ref={impactRingARef} raycast={() => null}>
          <torusGeometry args={[1.6, 0.085, 10, 36]} />
          <meshBasicMaterial color="#ef4444" transparent opacity={0.92} depthWrite={false} />
        </mesh>
        <mesh ref={impactRingBRef} raycast={() => null}>
          <torusGeometry args={[1.95, 0.11, 10, 36]} />
          <meshBasicMaterial color="#09090b" transparent opacity={0.88} depthWrite={false} />
        </mesh>
      </group>

      {/* Phase 2: Collision-Free Tumbling Block + Fiery Smash Knockback Smoke Trail */}
      <group ref={flightGroupRef} visible={false}>
        <RoundedBox
          ref={flyingBlockRef}
          args={[BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_LENGTH]}
          radius={0.04}
          smoothness={2}
          raycast={() => null}
        >
          <meshStandardMaterial
            map={woodMaps.map}
            roughness={0.42}
            color={blockTint}
            emissive="#ff2a2a"
            emissiveIntensity={1.05}
          />
        </RoundedBox>
        <group ref={smokeTrailGroupRef}>
          {smokeSeeds.map((seed, idx) => (
            <mesh key={idx} visible={false} raycast={() => null}>
              <sphereGeometry args={[1, 10, 8]} />
              <meshBasicMaterial
                color={seed.isFire ? (idx % 2 === 0 ? '#fef08a' : '#f97316') : '#f5f5f4'}
                transparent
                opacity={seed.isFire ? 0.9 : 0.72}
                depthWrite={false}
              />
            </mesh>
          ))}
        </group>
      </group>

      {/* Phase 3: Giant Super Smash Bros. Ultimate Blast-Zone KO Pillar & Starburst */}
      <pointLight
        ref={koLightRef}
        position={smash.blastPos}
        color="#7dd3fc"
        intensity={0}
        distance={42}
      />
      <group ref={koGroupRef} position={smash.blastPos} visible={false}>
        {/* Inward-shooting multi-layered HDR & Volumetric Smash Blast-Zone KO energy column */}
        <group quaternion={koBeamQuat}>
          <VolumetricAbilityShaft
            topRadius={3.9}
            bottomRadius={0.65}
            height={15.0}
            position={[0, 7.5, 0]}
            color="#ef4444"
            intensity={0.55}
            hdrBoost={2.4}
            streakCount={16}
            speed={3.2}
          />
          <mesh ref={koBeamOuterRef} position={[0, 7.2, 0]} raycast={() => null}>
            <cylinderGeometry args={[3.4, 0.55, 14.4, 24, 1, true]} />
            <meshBasicMaterial
              color={[2.6, 0.4, 0.45]}
              transparent
              opacity={0.62}
              side={THREE.DoubleSide}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
          <mesh ref={koBeamMidRef} position={[0, 6.8, 0]} raycast={() => null}>
            <cylinderGeometry args={[2.35, 0.4, 13.6, 22, 1, true]} />
            <meshBasicMaterial
              color={[0.55, 2.2, 3.0]}
              transparent
              opacity={0.78}
              side={THREE.DoubleSide}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
          <mesh ref={koBeamCoreRef} position={[0, 6.5, 0]} raycast={() => null}>
            <cylinderGeometry args={[1.25, 0.25, 13.0, 18, 1, true]} />
            <meshBasicMaterial
              color={[3.6, 3.6, 3.8]}
              transparent
              opacity={0.96}
              side={THREE.DoubleSide}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          {/* Twin HDR shockwave rings perpendicular to the blast column */}
          <mesh ref={koRing1Ref} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
            <torusGeometry args={[1, 0.085, 12, 42]} />
            <meshBasicMaterial color={[3.2, 3.2, 3.4]} transparent opacity={0.92} depthWrite={false} toneMapped={false} />
          </mesh>
          <mesh ref={koRing2Ref} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
            <torusGeometry args={[1, 0.065, 12, 42]} />
            <meshBasicMaterial color={[0.65, 2.2, 3.0]} transparent opacity={0.78} depthWrite={false} toneMapped={false} />
          </mesh>
          <mesh ref={koRing3Ref} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
            <torusGeometry args={[1, 0.095, 12, 42]} />
            <meshBasicMaterial color={[2.8, 0.45, 0.5]} transparent opacity={0.85} depthWrite={false} toneMapped={false} />
          </mesh>
        </group>

        {/* Blinding HDR KO core sphere */}
        <mesh ref={koCoreFlashRef} raycast={() => null}>
          <sphereGeometry args={[1, 16, 14]} />
          <meshBasicMaterial color={[3.8, 3.8, 4.0]} transparent opacity={0.95} depthWrite={false} toneMapped={false} />
        </mesh>

        {/* Explosive radial flying star shards */}
        <group ref={koStarsGroupRef}>
          {koStarSeeds.map((s, idx) => (
            <mesh key={idx} raycast={() => null}>
              <octahedronGeometry args={[1, 0]} />
              <meshBasicMaterial color={s.color} toneMapped={false} />
            </mesh>
          ))}
        </group>

        <GpuAbilityParticles
          count={90}
          bounds={[11, 11, 11]}
          colorA="#fef08a"
          colorB="#38bdf8"
          speed={2.2}
          size={30}
          hdrBoost={2.5}
          mode="SWIRL"
          seedOffset={smash.id + 41}
        />
      </group>
    </group>
  );
}

/**
 * Law & Order 3D Holographic Realignment Effect:
 * Projects a cyan holographic blueprint grid cage around the tower, sweeps a glowing horizontal laser
 * scanner from bottom to top in sync with the wave realignment, and floats golden holographic scales above!
 */
export function LawAndOrderEffect3D({
  lawAndOrder,
  towerTopY,
}: {
  lawAndOrder: LawAndOrderState;
  towerTopY: number;
}) {
  const isPerfect = Boolean(lawAndOrder.isPerfectAlignment);
  const spawnBlocks = lawAndOrder.spawnBlocks ?? [];
  const startedPerfRef = useRef<number>(performance.now());
  const prevIdRef = useRef<number>(lawAndOrder.id);

  const rootRef = useRef<THREE.Group>(null);
  const scannerRef = useRef<THREE.Group>(null);
  const scalesRef = useRef<THREE.Group>(null);
  const cageMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const lockFlashRef = useRef<THREE.Mesh>(null);
  const scanLightRef = useRef<THREE.PointLight>(null);
  const spawnBlocksGroupRef = useRef<THREE.Group>(null);

  const maxLayerForSpawn = useMemo(() => {
    let m = 1;
    for (const mv of lawAndOrder.moves) {
      if (mv.toLayer > m) m = mv.toLayer;
    }
    for (const sb of spawnBlocks) {
      if (sb.layer > m) m = sb.layer;
    }
    return m;
  }, [lawAndOrder.moves, spawnBlocks]);

  const cageHeight = Math.max(4, towerTopY + 0.65);
  const cageHalf = 2.38;

  const cornerPositions: Array<[number, number]> = [
    [-cageHalf, -cageHalf],
    [cageHalf, -cageHalf],
    [-cageHalf, cageHalf],
    [cageHalf, cageHalf],
  ];

  useFrame(({ clock }) => {
    if (prevIdRef.current !== lawAndOrder.id) {
      prevIdRef.current = lawAndOrder.id;
      startedPerfRef.current = performance.now();
    }
    const elapsedMs = performance.now() - startedPerfRef.current;
    const durationMs = lawAndOrder.durationMs || 2200;
    const u = Math.min(1, elapsedMs / Math.max(1, durationMs));
    const t = clock.elapsedTime;

    // Fade envelope: quick snap-in, hold strong through scan, crisp fade-out at tail
    const env = u < 0.08 ? u / 0.08 : u > 0.88 ? Math.max(0, (1 - u) / 0.12) : 1;

    // Horizontal scanner sweeps bottom -> top (0..0.78), then crisp downward verification flash (0.78..0.95)
    const scanFrac =
      u < 0.78
        ? u / 0.78
        : u < 0.94
          ? 1 - (u - 0.78) / 0.16
          : 0;
    const scanY = 0.12 + scanFrac * (cageHeight - 0.12);

    if (scannerRef.current) {
      scannerRef.current.position.y = scanY;
      scannerRef.current.visible = env > 0.02;
    }
    if (scanLightRef.current) {
      scanLightRef.current.position.y = scanY + 0.25;
      scanLightRef.current.intensity = (isPerfect ? 36 : 28) * env;
    }
    if (cageMatRef.current) {
      cageMatRef.current.opacity = (0.28 + Math.sin(t * 14) * 0.07) * env;
    }
    if (scalesRef.current) {
      scalesRef.current.position.y = cageHeight + 1.65 + Math.sin(t * 3.5) * 0.14;
      scalesRef.current.rotation.y = t * 1.15;
      const scaleS = (isPerfect ? 1.12 : 1) * (0.85 + 0.15 * Math.min(1, u * 5));
      scalesRef.current.scale.set(scaleS, scaleS, scaleS);
    }
    if (lockFlashRef.current) {
      const inLock = u >= 0.76 && u <= 0.96;
      lockFlashRef.current.visible = inLock;
      if (inLock) {
        const lu = (u - 0.76) / 0.2;
        const s = 1 + lu * 0.55;
        lockFlashRef.current.scale.set(s, 1, s);
        (lockFlashRef.current.material as THREE.MeshBasicMaterial).opacity = 0.65 * (1 - lu);
      }
    }
    if (isPerfect && spawnBlocksGroupRef.current) {
      spawnBlocksGroupRef.current.children.forEach((child, idx) => {
        const sb = spawnBlocks[idx];
        if (!sb) return;
        const layerFrac = sb.layer / maxLayerForSpawn;
        const appearStart = layerFrac * 0.58;
        const appearEnd = Math.min(0.86, appearStart + 0.16);
        const localT = THREE.MathUtils.clamp(
          (u - appearStart) / Math.max(0.01, appearEnd - appearStart),
          0,
          1
        );
        if (localT <= 0.001) {
          child.visible = false;
        } else {
          child.visible = true;
          // Crisp pop-in with slight elastic overshoot as the laser scanner materializes each gap block
          const overshoot =
            localT < 0.75
              ? (localT / 0.75) * 1.06
              : 1.06 - ((localT - 0.75) / 0.25) * 0.06;
          child.scale.set(overshoot, overshoot, overshoot);
        }
      });
    }
  });

  const primaryColor = isPerfect ? '#c084fc' : '#22d3ee';
  const pillarColor = isPerfect ? '#e879f9' : '#67e8f9';
  const baseRingColor = isPerfect ? '#d946ef' : '#38bdf8';
  const railColor = isPerfect ? '#fdf4ff' : '#ecfeff';
  const flashColor = isPerfect ? '#e879f9' : '#fde047';

  return (
    <group ref={rootRef}>
      <pointLight
        ref={scanLightRef}
        position={[0, 2, 0]}
        color={primaryColor}
        intensity={24}
        distance={18}
      />

      {/* Holographic Alpha-Mapped Blueprint Grid Alignment Cage */}
      <mesh position={[0, cageHeight / 2, 0]} raycast={() => null}>
        <boxGeometry args={[cageHalf * 2, cageHeight, cageHalf * 2]} />
        <meshBasicMaterial
          ref={cageMatRef}
          color={isPerfect ? [1.9, 0.75, 2.5] : [0.45, 2.1, 2.5]}
          alphaMap={getHologramGridAlphaMap()}
          transparent
          opacity={0.34}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* 4 HDR Glowing Vertical Corner Laser Pillars */}
      {cornerPositions.map(([cx, cz], idx) => (
        <mesh key={idx} position={[cx, cageHeight / 2, cz]} raycast={() => null}>
          <cylinderGeometry args={[isPerfect ? 0.065 : 0.048, isPerfect ? 0.065 : 0.048, cageHeight, 10]} />
          <meshBasicMaterial
            color={isPerfect ? [2.3, 0.8, 2.7] : [0.7, 2.4, 2.6]}
            transparent
            opacity={0.9}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ))}

      {/* Base Holographic Blueprint Pad */}
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <ringGeometry args={[2.9, 3.35, 36]} />
        <meshBasicMaterial
          color={baseRingColor}
          transparent
          opacity={0.58}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Rising Horizontal Holographic Laser Scanner Plane */}
      <group ref={scannerRef} position={[0, 0.2, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <planeGeometry args={[cageHalf * 2 + 0.35, cageHalf * 2 + 0.35]} />
          <meshBasicMaterial
            color={primaryColor}
            transparent
            opacity={isPerfect ? 0.34 : 0.28}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        {/* Crisp 4-bar glowing laser perimeter frame */}
        <mesh position={[0, 0, cageHalf + 0.16]} raycast={() => null}>
          <boxGeometry args={[cageHalf * 2 + 0.38, 0.055, 0.055]} />
          <meshBasicMaterial color={railColor} />
        </mesh>
        <mesh position={[0, 0, -(cageHalf + 0.16)]} raycast={() => null}>
          <boxGeometry args={[cageHalf * 2 + 0.38, 0.055, 0.055]} />
          <meshBasicMaterial color={railColor} />
        </mesh>
        <mesh position={[cageHalf + 0.16, 0, 0]} raycast={() => null}>
          <boxGeometry args={[0.055, 0.055, cageHalf * 2 + 0.38]} />
          <meshBasicMaterial color={railColor} />
        </mesh>
        <mesh position={[-(cageHalf + 0.16), 0, 0]} raycast={() => null}>
          <boxGeometry args={[0.055, 0.055, cageHalf * 2 + 0.38]} />
          <meshBasicMaterial color={railColor} />
        </mesh>
      </group>

      {/* Perfect Alignment: Holographic Materializing Gap-Fill Blocks */}
      {isPerfect && spawnBlocks.length > 0 && (
        <group ref={spawnBlocksGroupRef}>
          {spawnBlocks.map((sb) => (
            <group
              key={sb.id}
              position={sb.position}
              quaternion={sb.quaternion}
              visible={false}
            >
              <RoundedBox
                args={[BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_LENGTH]}
                radius={0.04}
                smoothness={2}
                raycast={() => null}
              >
                <meshStandardMaterial
                  color="#f0abfc"
                  emissive="#a855f7"
                  emissiveIntensity={1.15}
                  roughness={0.22}
                  metalness={0.35}
                  transparent
                  opacity={0.86}
                />
              </RoundedBox>
            </group>
          ))}
        </group>
      )}

      {/* Lock-In Holographic Completion Pulse Shell */}
      <mesh ref={lockFlashRef} position={[0, cageHeight / 2, 0]} visible={false} raycast={() => null}>
        <cylinderGeometry args={[3.15, 3.15, cageHeight, 24, 1, true]} />
        <meshBasicMaterial
          color={flashColor}
          transparent
          opacity={0.5}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Floating Golden Holographic Scales of Justice above Tower */}
      <group ref={scalesRef} position={[0, cageHeight + 1.65, 0]}>
        {/* Halo ring */}
        <mesh rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
          <torusGeometry args={[1.65, 0.055, 10, 36]} />
          <meshBasicMaterial color={isPerfect ? '#e879f9' : '#fde047'} transparent opacity={0.9} depthWrite={false} />
        </mesh>
        {isPerfect && (
          <mesh rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
            <torusGeometry args={[2.05, 0.045, 10, 40]} />
            <meshBasicMaterial color="#fde047" transparent opacity={0.8} depthWrite={false} />
          </mesh>
        )}
        {/* Center pillar */}
        <mesh position={[0, 0.15, 0]} raycast={() => null}>
          <cylinderGeometry args={[0.06, 0.09, 1.35, 12]} />
          <meshBasicMaterial color="#facc15" transparent opacity={0.92} />
        </mesh>
        {/* Crossbar */}
        <mesh position={[0, 0.72, 0]} raycast={() => null}>
          <boxGeometry args={[2.1, 0.075, 0.075]} />
          <meshBasicMaterial color="#fef08a" />
        </mesh>
        {/* Left scale pan */}
        <mesh position={[-0.95, 0.32, 0]} raycast={() => null}>
          <cylinderGeometry args={[0.02, 0.02, 0.75, 6]} />
          <meshBasicMaterial color={pillarColor} transparent opacity={0.85} />
        </mesh>
        <mesh position={[-0.95, -0.06, 0]} raycast={() => null}>
          <cylinderGeometry args={[0.42, 0.24, 0.12, 16]} />
          <meshBasicMaterial color="#facc15" transparent opacity={0.88} />
        </mesh>
        {/* Right scale pan */}
        <mesh position={[0.95, 0.32, 0]} raycast={() => null}>
          <cylinderGeometry args={[0.02, 0.02, 0.75, 6]} />
          <meshBasicMaterial color={pillarColor} transparent opacity={0.85} />
        </mesh>
        <mesh position={[0.95, -0.06, 0]} raycast={() => null}>
          <cylinderGeometry args={[0.42, 0.24, 0.12, 16]} />
          <meshBasicMaterial color="#facc15" transparent opacity={0.88} />
        </mesh>
      </group>

      <GpuAbilityParticles
        count={isPerfect ? 96 : 64}
        bounds={[5.6, cageHeight + 1.6, 5.6]}
        position={[0, cageHeight * 0.5 + 0.5, 0]}
        colorA={pillarColor}
        colorB="#fde047"
        speed={1.35}
        size={24}
        hdrBoost={2.1}
        mode="RISE"
        seedOffset={lawAndOrder.id + 53}
      />
    </group>
  );
}

/**
 * Eagle Landing (SUPER version of Pigeon Landing):
 * A fierce Bald Eagle swoops onto the top row, poops twice on different top blocks,
 * then snatches an unpooped top-row block in its golden talons and flies away into the sky!
 */
export function EagleLandingMesh({
  eagle,
  towerTopY,
  isLocalSimulator,
  onEaglePoop,
  onEagleGrabTopBlock,
}: {
  eagle: PigeonLandingState;
  towerTopY: number;
  isLocalSimulator: boolean;
  onEaglePoop?: (worldX: number, worldZ: number) => void;
  onEagleGrabTopBlock?: () => boolean;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const leftWingRef = useRef<THREE.Group>(null);
  const rightWingRef = useRef<THREE.Group>(null);
  const carriedBlockRef = useRef<THREE.Mesh>(null);

  const startedPerfRef = useRef<number>(performance.now());
  const prevIdRef = useRef<number>(eagle.id);
  const poop1DoneRef = useRef(false);
  const poop2DoneRef = useRef(false);
  const grabDoneRef = useRef(false);
  const carryingBlockRef = useRef(false);

  const corners: Array<[number, number]> = [
    [-1.25, -1.25],
    [1.25, -1.25],
    [1.25, 1.25],
    [-1.25, 1.25],
  ];
  const cornerA = corners[eagle.cornerIndex % 4];
  const cornerB = corners[(eagle.cornerIndex + 2) % 4];
  const grabSpot: [number, number] = [0, 0];

  useFrame(({ clock }) => {
    if (prevIdRef.current !== eagle.id) {
      prevIdRef.current = eagle.id;
      startedPerfRef.current = performance.now();
      poop1DoneRef.current = false;
      poop2DoneRef.current = false;
      grabDoneRef.current = false;
      carryingBlockRef.current = false;
    }

    const ageSec = (performance.now() - startedPerfRef.current) / 1000;
    const t = clock.elapsedTime;
    const root = rootRef.current;
    if (!root) return;

    // Hide cleanly after flying far away
    if (ageSec > 5.6) {
      root.visible = false;
      return;
    }
    root.visible = true;

    const startX = cornerA[0] * 7.5;
    const startY = towerTopY + 12.5;
    const startZ = cornerA[1] * 7.5;
    const perchY = towerTopY + 0.56;

    let px = cornerA[0];
    let py = perchY;
    let pz = cornerA[1];
    let flapSpeed = 3.5;
    let flapAmp = 0.14;
    let yaw = Math.atan2(-cornerA[0], -cornerA[1]);

    if (ageSec < 1.0) {
      // Phase 1: Swoop in & land on Corner A
      const u = ageSec / 1.0;
      const ease = 1 - Math.pow(1 - u, 2.4);
      px = THREE.MathUtils.lerp(startX, cornerA[0], ease);
      py = THREE.MathUtils.lerp(startY, perchY, ease);
      pz = THREE.MathUtils.lerp(startZ, cornerA[1], ease);
      flapSpeed = 16;
      flapAmp = 0.65;
      yaw = Math.atan2(cornerA[0] - startX, cornerA[1] - startZ);
    } else if (ageSec < 1.55) {
      // Phase 2: Perch & Poop #1
      px = cornerA[0];
      py = perchY;
      pz = cornerA[1];
      if (isLocalSimulator && !poop1DoneRef.current && ageSec >= 1.2) {
        poop1DoneRef.current = true;
        onEaglePoop?.(cornerA[0], cornerA[1]);
      }
    } else if (ageSec < 2.2) {
      // Phase 3: Hop/glide across top row to Corner B
      const u = (ageSec - 1.55) / 0.65;
      px = THREE.MathUtils.lerp(cornerA[0], cornerB[0], u);
      py = perchY + Math.sin(u * Math.PI) * 1.15;
      pz = THREE.MathUtils.lerp(cornerA[1], cornerB[1], u);
      flapSpeed = 14;
      flapAmp = 0.5;
      yaw = Math.atan2(cornerB[0] - cornerA[0], cornerB[1] - cornerA[1]);
    } else if (ageSec < 2.75) {
      // Phase 4: Perch & Poop #2
      px = cornerB[0];
      py = perchY;
      pz = cornerB[1];
      if (isLocalSimulator && !poop2DoneRef.current && ageSec >= 2.38) {
        poop2DoneRef.current = true;
        onEaglePoop?.(cornerB[0], cornerB[1]);
      }
    } else if (ageSec < 3.2) {
      // Phase 5: Swoop to unpooped top-row block & grab it!
      const u = (ageSec - 2.75) / 0.45;
      px = THREE.MathUtils.lerp(cornerB[0], grabSpot[0], u);
      py = perchY + Math.sin(u * Math.PI) * 0.65;
      pz = THREE.MathUtils.lerp(cornerB[1], grabSpot[1], u);
      flapSpeed = 17;
      flapAmp = 0.6;
      yaw = Math.atan2(grabSpot[0] - cornerB[0], grabSpot[1] - cornerB[1]);
    } else {
      // Phase 6: Clutch unpooped top block in talons & soar skyward!
      if (!grabDoneRef.current) {
        grabDoneRef.current = true;
        if (isLocalSimulator) {
          carryingBlockRef.current = Boolean(onEagleGrabTopBlock?.());
        } else {
          carryingBlockRef.current = true;
        }
      }
      const u = Math.min(1, (ageSec - 3.2) / 2.2);
      const ease = u * u;
      const exitX = -cornerA[0] * 14;
      const exitZ = -cornerA[1] * 14;
      px = THREE.MathUtils.lerp(grabSpot[0], exitX, ease);
      py = perchY + ease * 24 + u * 2.5;
      pz = THREE.MathUtils.lerp(grabSpot[1], exitZ, ease);
      flapSpeed = 19;
      flapAmp = 0.72;
      yaw = Math.atan2(exitX, exitZ);
    }

    root.position.set(px, py, pz);
    root.rotation.set(0, yaw, 0);

    const flap = Math.sin(t * flapSpeed) * flapAmp;
    if (leftWingRef.current) leftWingRef.current.rotation.z = 0.25 + flap;
    if (rightWingRef.current) rightWingRef.current.rotation.z = -0.25 - flap;
    if (carriedBlockRef.current) {
      carriedBlockRef.current.visible = carryingBlockRef.current;
    }
  });

  return (
    <group
      ref={rootRef}
      scale={[1.18, 1.18, 1.18]}
      position={[cornerA[0] * 7.5, towerTopY + 12.5, cornerA[1] * 7.5]}
    >
      {/* Royal-purple HDR cosmic aura ring beneath the Super Eagle */}
      <mesh position={[0, 0.06, 0]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
        <torusGeometry args={[1.15, 0.065, 12, 36]} />
        <meshBasicMaterial color={[2.2, 0.85, 2.7]} transparent opacity={0.86} depthWrite={false} toneMapped={false} />
      </mesh>
      <pointLight position={[0, 0.9, 0]} color="#c084fc" intensity={14} distance={11} />
      {/* Dark Brown Majestic Eagle Body */}
      <mesh position={[0, 0.55, 0]} scale={[1.1, 0.95, 1.55]} castShadow receiveShadow raycast={() => null}>
        <sphereGeometry args={[0.52, 20, 16]} />
        <meshPhysicalMaterial color="#451a03" roughness={0.55} clearcoat={0.35} sheen={0.7} sheenColor="#a16207" />
      </mesh>
      {/* Crisp White Bald Eagle Head */}
      <group position={[0, 1.02, 0.55]}>
        <mesh castShadow raycast={() => null}>
          <sphereGeometry args={[0.3, 18, 16]} />
          <meshPhysicalMaterial color="#f8fafc" roughness={0.48} clearcoat={0.3} sheen={0.6} />
        </mesh>
        {/* Hooked Metallic Golden Beak */}
        <mesh position={[0, -0.05, 0.34]} rotation={[Math.PI * 0.56, 0, 0]} castShadow raycast={() => null}>
          <coneGeometry args={[0.11, 0.34, 12]} />
          <meshPhysicalMaterial color="#f59e0b" roughness={0.18} metalness={0.82} clearcoat={1.0} envMapIntensity={1.6} />
        </mesh>
        {/* Fierce HDR Glowing Eyes */}
        <mesh position={[0.2, 0.06, 0.14]} raycast={() => null}>
          <sphereGeometry args={[0.055, 10, 10]} />
          <meshBasicMaterial color={[2.8, 2.3, 0.6]} toneMapped={false} />
        </mesh>
        <mesh position={[-0.2, 0.06, 0.14]} raycast={() => null}>
          <sphereGeometry args={[0.055, 10, 10]} />
          <meshBasicMaterial color={[2.8, 2.3, 0.6]} toneMapped={false} />
        </mesh>
      </group>
      {/* Wide Sweeping Dark-Brown Wings with Super Violet-Gold Energy Trim */}
      <group ref={leftWingRef} position={[0.92, 0.68, -0.05]}>
        <mesh castShadow raycast={() => null}>
          <boxGeometry args={[1.55, 0.11, 0.82]} />
          <meshStandardMaterial color="#291002" roughness={0.78} />
        </mesh>
        <mesh position={[0.62, 0.02, -0.15]} raycast={() => null}>
          <boxGeometry args={[0.38, 0.06, 0.72]} />
          <meshBasicMaterial color="#d946ef" transparent opacity={0.85} />
        </mesh>
      </group>
      <group ref={rightWingRef} position={[-0.92, 0.68, -0.05]}>
        <mesh castShadow raycast={() => null}>
          <boxGeometry args={[1.55, 0.11, 0.82]} />
          <meshStandardMaterial color="#291002" roughness={0.78} />
        </mesh>
        <mesh position={[-0.62, 0.02, -0.15]} raycast={() => null}>
          <boxGeometry args={[0.38, 0.06, 0.72]} />
          <meshBasicMaterial color="#d946ef" transparent opacity={0.85} />
        </mesh>
      </group>
      {/* White Fan Tail */}
      <mesh position={[0, 0.5, -0.92]} rotation={[0.25, 0, 0]} castShadow raycast={() => null}>
        <boxGeometry args={[0.72, 0.08, 0.68]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.68} />
      </mesh>
      {/* Golden Talons */}
      <mesh position={[0.22, 0.12, 0.1]} raycast={() => null}>
        <cylinderGeometry args={[0.06, 0.08, 0.36, 8]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.4} />
      </mesh>
      <mesh position={[-0.22, 0.12, 0.1]} raycast={() => null}>
        <cylinderGeometry args={[0.06, 0.08, 0.36, 8]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.4} />
      </mesh>
      {/* Stolen Top-Row Wood Block Clutched in Talons */}
      <RoundedBox
        ref={carriedBlockRef}
        visible={false}
        position={[0, -0.26, 0.1]}
        rotation={[0, Math.PI / 2, 0]}
        args={[BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_LENGTH]}
        radius={0.04}
        smoothness={2}
        raycast={() => null}
      >
        <meshStandardMaterial color="#d4a373" roughness={0.62} emissive="#a855f7" emissiveIntensity={0.22} />
      </RoundedBox>
      <Sparkles count={28} scale={[4.0, 2.5, 4.0]} position={[0, 0.7, 0]} size={3.4} speed={1.25} color="#e879f9" />
    </group>
  );
}

/**
 * Mirage Hell 3D Opaque Purple Mist:
 * Completely engulfs the entire Jenga tower in dense swirling purple fog for 3.0s so players
 * cannot see where the 3 new Mirage Blocks spawned!
 */
export function MirageHellMist3D({
  mist,
  towerTopY,
}: {
  mist: MirageHellMistState;
  towerTopY: number;
}) {
  const startedPerfRef = useRef<number>(performance.now());
  const prevIdRef = useRef<number>(mist.id);
  const groupRef = useRef<THREE.Group>(null);
  const runeRingARef = useRef<THREE.Mesh>(null);
  const runeRingBRef = useRef<THREE.Mesh>(null);
  const puffsGroupRef = useRef<THREE.Group>(null);
  const lightRef = useRef<THREE.PointLight>(null);

  const mistHeight = Math.max(12, towerTopY + 4.5);
  const cloudMaps = useMemo(() => getSmokeCloudMaps(), []);

  const puffs = useMemo(
    () =>
      Array.from({ length: 58 }, (_, i) => {
        const angle = (i / 58) * Math.PI * 2 * 4;
        const heightFrac = (i + 0.5) / 58;
        const radius = 2.1 + (i % 4) * 0.95;
        return {
          angle,
          heightFrac,
          radius,
          size: 5.6 + (i % 4) * 1.25,
          spin: (i % 2 === 0 ? 1 : -1) * (0.42 + (i % 3) * 0.2),
          rotSpeed: (i % 2 === 0 ? 1 : -1) * (0.35 + (i % 3) * 0.14),
          color: i % 3 === 0 ? '#581c87' : i % 3 === 1 ? '#7e22ce' : '#3b0764',
        };
      }),
    []
  );

  useFrame(({ clock }) => {
    if (prevIdRef.current !== mist.id) {
      prevIdRef.current = mist.id;
      startedPerfRef.current = performance.now();
    }
    const elapsedMs = performance.now() - startedPerfRef.current;
    const durationMs = mist.durationMs || 3000;
    const u = elapsedMs / Math.max(1, durationMs);
    const group = groupRef.current;
    if (!group) return;
    if (u >= 1) {
      group.visible = false;
      return;
    }
    group.visible = true;

    // Fast opaque swell-in (0..0.18), 100% opaque hold (0.18..0.82), smooth eerie dissolve (0.82..1.0)
    const opacityEnv =
      u < 0.18 ? u / 0.18 : u > 0.82 ? Math.max(0, (1 - u) / 0.18) : 1;
    const t = clock.elapsedTime;

    if (runeRingARef.current) {
      runeRingARef.current.rotation.z = t * 1.4;
      runeRingARef.current.position.y = mistHeight * 0.35 + Math.sin(t * 2.2) * 0.8;
      (runeRingARef.current.material as THREE.MeshBasicMaterial).opacity = 0.82 * opacityEnv;
    }
    if (runeRingBRef.current) {
      runeRingBRef.current.rotation.z = -t * 1.15;
      runeRingBRef.current.position.y = mistHeight * 0.72 + Math.cos(t * 2.0) * 0.8;
      (runeRingBRef.current.material as THREE.MeshBasicMaterial).opacity = 0.78 * opacityEnv;
    }
    if (puffsGroupRef.current) {
      puffsGroupRef.current.children.forEach((child, idx) => {
        const p = puffs[idx];
        const a = p.angle + t * p.spin;
        const r = p.radius * (0.85 + 0.18 * Math.sin(t * 2.2 + idx));
        child.position.set(
          Math.cos(a) * r,
          0.6 + p.heightFrac * mistHeight + Math.sin(t * 2.5 + idx) * 0.4,
          Math.sin(a) * r
        );
        const s = p.size * (0.72 + 0.35 * opacityEnv);
        child.scale.set(s * 1.15, s * 0.92, 1);
        const mat = (child as THREE.Sprite).material as THREE.SpriteMaterial;
        mat.opacity = 0.96 * opacityEnv;
        mat.rotation = idx * 0.7 + t * p.rotSpeed;
      });
    }
    if (lightRef.current) {
      lightRef.current.intensity = 38 * opacityEnv;
    }
  });

  return (
    <group ref={groupRef}>
      <pointLight
        ref={lightRef}
        position={[0, mistHeight * 0.55, 0]}
        color="#c084fc"
        intensity={38}
        distance={26}
      />
      {/* Volumetric Swirling Mystic Shroud hiding the tower cleanly without hard cylinder edges */}
      <VolumetricFogShroud
        topRadius={4.5}
        bottomRadius={4.9}
        height={mistHeight + 1.6}
        position={[0, mistHeight / 2, 0]}
        colorDeep="#2e064f"
        colorLit="#7e22ce"
        colorRim="#f0abfc"
        opacity={0.98}
        speed={0.85}
        emissiveBoost={0.32}
      />
      {/* Counter-rotating HDR arcane fuchsia vortex rings + volumetric light column */}
      <VolumetricAbilityShaft
        topRadius={5.8}
        bottomRadius={6.2}
        height={mistHeight + 2.0}
        position={[0, mistHeight / 2, 0]}
        color="#a855f7"
        intensity={0.42}
        hdrBoost={1.95}
        streakCount={12}
        speed={1.2}
      />
      <mesh
        ref={runeRingARef}
        position={[0, mistHeight * 0.35, 0]}
        rotation={[Math.PI / 2 + 0.14, 0, 0]}
        raycast={() => null}
      >
        <torusGeometry args={[6.1, 0.13, 14, 56]} />
        <meshBasicMaterial color={[2.5, 0.75, 2.8]} transparent opacity={0.85} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh
        ref={runeRingBRef}
        position={[0, mistHeight * 0.72, 0]}
        rotation={[Math.PI / 2 - 0.14, 0, 0]}
        raycast={() => null}
      >
        <torusGeometry args={[5.9, 0.12, 14, 56]} />
        <meshBasicMaterial color={[1.9, 0.85, 2.7]} transparent opacity={0.8} depthWrite={false} toneMapped={false} />
      </mesh>
      {/* Dense Swirling Alpha-Mapped Billowing Purple Cloud Sprites */}
      <group ref={puffsGroupRef}>
        {puffs.map((p, idx) => (
          <sprite key={idx} raycast={() => null}>
            <spriteMaterial
              map={cloudMaps.map}
              alphaMap={cloudMaps.alphaMap}
              color={p.color}
              transparent
              opacity={0.85}
              depthWrite={false}
            />
          </sprite>
        ))}
      </group>
      <GpuAbilityParticles
        count={110}
        bounds={[11, mistHeight + 2.2, 11]}
        position={[0, mistHeight * 0.5, 0]}
        colorA="#f0abfc"
        colorB="#a855f7"
        speed={1.45}
        size={28}
        hdrBoost={2.15}
        mode="SWIRL"
        seedOffset={mist.id + 101}
      />
    </group>
  );
}
