import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RapierRigidBody, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { PigeonLandingState, ShimWedgeState } from '../types';

export function ShimWedgeMesh({ wedge }: { wedge: ShimWedgeState }) {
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
        <meshStandardMaterial
          color="#f59e0b"
          emissive="#b45309"
          emissiveIntensity={0.22}
          roughness={0.52}
          metalness={0.05}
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
  const poopCheckDoneRef = useRef(false);
  const poopDelaySecRef = useRef(2.2 + Math.random() * 1.4);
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

      // 55% chance for the pigeon to drop a slippery splat on the top blocks while waddling!
      if (
        isDynamic &&
        !isSwooping &&
        !poopCheckDoneRef.current &&
        ageSec >= poopDelaySecRef.current
      ) {
        poopCheckDoneRef.current = true;
        if (Math.random() < 0.55) {
          squatUntilRef.current = performance.now() + 550;
          const posNow = body.translation();
          onPigeonPoop?.(posNow.x, posNow.z);
        }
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
        <mesh position={[0, 0.42, 0]} scale={[1.05, 0.92, 1.25]} castShadow>
          <sphereGeometry args={[0.42, 20, 16]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.78} />
        </mesh>

        {/* Iridescent Green Neck Collar */}
        <mesh position={[0, 0.68, 0.25]} rotation={[0.25, 0, 0]} castShadow>
          <cylinderGeometry args={[0.2, 0.28, 0.24, 16]} />
          <meshStandardMaterial
            color="#10b981"
            emissive="#047857"
            emissiveIntensity={0.25}
            metalness={0.45}
            roughness={0.35}
          />
        </mesh>

        {/* Bobbing Head + Beak + Eyes */}
        <group ref={headGroupRef} position={[0, 0.86, 0.42]}>
          <mesh castShadow>
            <sphereGeometry args={[0.22, 16, 14]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.7} />
          </mesh>
          {/* Orange Beak */}
          <mesh position={[0, -0.02, 0.24]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <coneGeometry args={[0.07, 0.22, 10]} />
            <meshStandardMaterial color="#f97316" roughness={0.5} />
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
