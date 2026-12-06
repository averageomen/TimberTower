import { useEffect, useMemo, useRef } from 'react';
import { Html, Sparkles } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RapierRigidBody, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { BabyOilPuddleState, PigeonLandingState, ShimWedgeState } from '../types';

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

/**
 * Baby Oil 3D Effect:
 * 1) A glossy pink-capped Baby Oil bottle descends from the sky above the tower
 * 2) Tilts upside down & squeezes a continuous stream + droplets of glistening oil onto the top layer
 * 3) Ascends back up and leaves a wide, glossy, ultra-slippery oil puddle on the top layer for 2 rounds!
 */
export function BabyOilEffect3D({
  puddle,
  towerTopY,
}: {
  puddle: BabyOilPuddleState;
  towerTopY: number;
}) {
  const bottleGroupRef = useRef<THREE.Group>(null);
  const bottleBodyRef = useRef<THREE.Group>(null);
  const streamRef = useRef<THREE.Mesh>(null);
  const dropletsGroupRef = useRef<THREE.Group>(null);
  const puddleGroupRef = useRef<THREE.Group>(null);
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
        spread: 0.14 + (i % 4) * 0.09,
        speed: 1.55 + (i % 3) * 0.25,
        size: 0.07 + (i % 3) * 0.025,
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
          const squeeze = 1 - Math.abs(Math.sin(squirtT * 9)) * 0.16;
          bottleBodyRef.current.scale.set(squeeze, 1 + (1 - squeeze) * 0.45, squeeze);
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
          bottleBodyRef.current.scale.set(1, 1, 1);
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
        const pulse = 0.85 + Math.sin(t * 28) * 0.28;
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
          const r = seed.spread * (0.35 + cycle * 2.1);
          child.position.set(
            0.18 + Math.cos(seed.angle + t * 2.2) * r,
            y,
            0.08 + Math.sin(seed.angle + t * 2.2) * r
          );
          const stretch = 1 + cycle * 0.65;
          child.scale.set(seed.size, seed.size * stretch, seed.size);
        });
      }
    }

    // Top-layer glistening oil puddle grows as squirt lands and stays for 2 rounds!
    if (puddleGroupRef.current) {
      const growFrac = THREE.MathUtils.clamp((ageSec - 0.78) / 1.35, 0, 1);
      const easeOut = 1 - Math.pow(1 - growFrac, 2.2);
      const shimmer = 1 + Math.sin(t * 2.6) * 0.015;
      puddleGroupRef.current.visible = growFrac > 0.01;
      puddleGroupRef.current.position.set(0, towerTopY + 0.018, 0);
      puddleGroupRef.current.scale.set(easeOut * shimmer, 1, easeOut * shimmer);
    }
  });

  return (
    <group>
      {/* Descending & Squirting Baby Oil Bottle */}
      <group ref={bottleGroupRef} position={[1.4, towerTopY + 10.5, -1.2]}>
        <group ref={bottleBodyRef}>
          {/* Main clear-white oil bottle body */}
          <mesh position={[0, 0, 0]} scale={[1.15, 1, 0.68]} castShadow raycast={() => null}>
            <cylinderGeometry args={[0.42, 0.46, 1.45, 22]} />
            <meshStandardMaterial
              color="#fffbeb"
              emissive="#fef08a"
              emissiveIntensity={0.22}
              roughness={0.08}
              metalness={0.12}
              transparent
              opacity={0.92}
            />
          </mesh>
          {/* Rounded shoulders */}
          <mesh position={[0, 0.72, 0]} scale={[1.15, 0.55, 0.68]} raycast={() => null}>
            <sphereGeometry args={[0.42, 18, 12]} />
            <meshStandardMaterial
              color="#fffbeb"
              roughness={0.08}
              metalness={0.12}
              transparent
              opacity={0.92}
            />
          </mesh>
          {/* Pink Baby Oil label band */}
          <mesh position={[0, -0.04, 0]} scale={[1.18, 1, 0.71]} raycast={() => null}>
            <cylinderGeometry args={[0.425, 0.445, 0.72, 22]} />
            <meshStandardMaterial
              color="#f472b6"
              emissive="#db2777"
              emissiveIntensity={0.25}
              roughness={0.35}
            />
          </mesh>
          {/* Bottle neck */}
          <mesh position={[0, 0.96, 0]} raycast={() => null}>
            <cylinderGeometry args={[0.17, 0.21, 0.26, 16]} />
            <meshStandardMaterial color="#fde68a" roughness={0.12} />
          </mesh>
          {/* Hot-pink flip cap + squirt nozzle */}
          <mesh position={[0, 1.18, 0]} raycast={() => null}>
            <cylinderGeometry args={[0.2, 0.2, 0.26, 16]} />
            <meshStandardMaterial
              color="#ec4899"
              emissive="#be185d"
              emissiveIntensity={0.2}
              roughness={0.28}
            />
          </mesh>
          <mesh position={[0, 1.36, 0]} raycast={() => null}>
            <cylinderGeometry args={[0.055, 0.085, 0.16, 12]} />
            <meshStandardMaterial color="#f9a8d4" roughness={0.2} />
          </mesh>
        </group>
      </group>

      {/* Squirting golden-clear oil stream */}
      <mesh ref={streamRef} visible={false} raycast={() => null}>
        <cylinderGeometry args={[0.06, 0.13, 2.75, 14]} />
        <meshStandardMaterial
          color="#fef9c3"
          emissive="#fde047"
          emissiveIntensity={0.45}
          roughness={0.04}
          metalness={0.25}
          transparent
          opacity={0.82}
        />
      </mesh>

      {/* Falling splash droplets */}
      <group ref={dropletsGroupRef} visible={false}>
        {dropletSeeds.map((_, idx) => (
          <mesh key={idx} raycast={() => null}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshStandardMaterial
              color="#fef08a"
              emissive="#facc15"
              emissiveIntensity={0.4}
              roughness={0.04}
              metalness={0.2}
              transparent
              opacity={0.88}
            />
          </mesh>
        ))}
      </group>

      {/* Persistent Glossy Top-Layer Baby Oil Puddle */}
      <group ref={puddleGroupRef} position={[0, towerTopY + 0.018, 0]} visible={false}>
        {/* Main glistening puddle covering the top layer */}
        <mesh rotation={[-Math.PI / 2, 0, 0.25]} scale={[1.12, 0.96, 1]} raycast={() => null}>
          <circleGeometry args={[2.05, 32]} />
          <meshStandardMaterial
            color="#fef9c3"
            emissive="#fde047"
            emissiveIntensity={0.24}
            roughness={0.03}
            metalness={0.34}
            transparent
            opacity={0.74}
            depthWrite={false}
          />
        </mesh>
        {/* Secondary iridescent pink-pearl oil sheen lobes */}
        <mesh position={[0.78, 0.004, 0.62]} rotation={[-Math.PI / 2, 0, 0.6]} scale={[1.15, 0.78, 1]} raycast={() => null}>
          <circleGeometry args={[0.92, 22]} />
          <meshStandardMaterial
            color="#fbcfe8"
            emissive="#f472b6"
            emissiveIntensity={0.22}
            roughness={0.02}
            metalness={0.42}
            transparent
            opacity={0.55}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[-0.86, 0.004, -0.55]} rotation={[-Math.PI / 2, 0, -0.4]} scale={[1.05, 0.85, 1]} raycast={() => null}>
          <circleGeometry args={[0.88, 22]} />
          <meshStandardMaterial
            color="#e0f2fe"
            emissive="#38bdf8"
            emissiveIntensity={0.18}
            roughness={0.02}
            metalness={0.42}
            transparent
            opacity={0.48}
            depthWrite={false}
          />
        </mesh>
        {/* Gloss specular highlight pools */}
        <mesh position={[-0.38, 0.007, 0.45]} rotation={[-Math.PI / 2, 0, 0.3]} scale={[1.4, 0.55, 1]} raycast={() => null}>
          <circleGeometry args={[0.42, 16]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.42} depthWrite={false} />
        </mesh>
        <mesh position={[0.52, 0.007, -0.42]} rotation={[-Math.PI / 2, 0, -0.2]} scale={[1.2, 0.5, 1]} raycast={() => null}>
          <circleGeometry args={[0.32, 16]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.38} depthWrite={false} />
        </mesh>

        <Sparkles
          count={20}
          scale={[4.2, 0.45, 4.2]}
          position={[0, 0.22, 0]}
          size={2.6}
          speed={0.55}
          color="#fef08a"
        />

        <Html position={[0, 0.52, 0]} center distanceFactor={16} zIndexRange={[10, 0]}>
          <div className="pointer-events-none whitespace-nowrap rounded-full border border-pink-300/80 bg-pink-950/90 px-2.5 py-0.5 text-[10px] font-extrabold text-pink-100 shadow-lg">
            🛢️ BABY OIL SLICK!
          </div>
        </Html>
      </group>
    </group>
  );
}
