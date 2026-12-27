import { useEffect, useMemo, useRef, useState } from 'react';
import { Environment, Lightformer, MeshReflectorMaterial, RoundedBox } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { CylinderCollider, RapierRigidBody, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import {
  getGraphicsFlags,
  getGraphicsQuality,
  GraphicsQuality,
  subscribeGraphicsQuality,
} from '../utils/graphicsSettings';
import { getSoftRadialAlphaMap, getTableWoodMaps } from '../utils/woodTexture';
import {
  GpuAmbientParticles,
  PostProcessingPipeline,
  VolumetricLightBeam,
} from './GraphicsEffects3D';

function FramedPoster({
  position,
  rotation,
  palette,
  variant,
}: {
  position: [number, number, number];
  rotation: [number, number, number];
  palette: [string, string, string, string];
  variant: 0 | 1 | 2;
}) {
  return (
    <group position={position} rotation={rotation}>
      {/* Walnut Frame */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[7.2, 9.2, 0.35]} />
        <meshStandardMaterial color="#2a1a10" roughness={0.55} metalness={0.05} />
      </mesh>
      {/* Cream Matboard */}
      <mesh position={[0, 0, 0.15]} receiveShadow>
        <boxGeometry args={[6.4, 8.4, 0.08]} />
        <meshStandardMaterial color="#efe6d5" roughness={0.92} />
      </mesh>
      {/* Geometric Artwork Backdrop */}
      <mesh position={[0, 0, 0.2]}>
        <planeGeometry args={[5.2, 7.2]} />
        <meshStandardMaterial color={palette[0]} roughness={0.85} />
      </mesh>

      {variant === 0 && (
        <group position={[0, 0, 0.22]}>
          <mesh position={[0, 1.1, 0]}>
            <circleGeometry args={[1.65, 48]} />
            <meshStandardMaterial color={palette[1]} roughness={0.75} />
          </mesh>
          <mesh position={[-0.9, -1.3, 0.01]}>
            <planeGeometry args={[2.1, 3.1]} />
            <meshStandardMaterial color={palette[2]} roughness={0.75} />
          </mesh>
          <mesh position={[1.15, -1.65, 0.02]}>
            <circleGeometry args={[1.05, 48]} />
            <meshStandardMaterial color={palette[3]} roughness={0.75} />
          </mesh>
        </group>
      )}

      {variant === 1 && (
        <group position={[0, 0, 0.22]}>
          <mesh position={[0, 0.6, 0]}>
            <planeGeometry args={[3.6, 4.2]} />
            <meshStandardMaterial color={palette[1]} roughness={0.78} />
          </mesh>
          <mesh position={[0, 1.6, 0.01]}>
            <circleGeometry args={[1.3, 48]} />
            <meshStandardMaterial color={palette[2]} roughness={0.78} />
          </mesh>
          <mesh position={[0, -2.0, 0.02]}>
            <planeGeometry args={[4.2, 1.4]} />
            <meshStandardMaterial color={palette[3]} roughness={0.78} />
          </mesh>
        </group>
      )}

      {variant === 2 && (
        <group position={[0, 0, 0.22]}>
          <mesh position={[-0.7, 1.4, 0]} rotation={[0, 0, Math.PI / 4]}>
            <planeGeometry args={[2.3, 2.3]} />
            <meshStandardMaterial color={palette[1]} roughness={0.78} />
          </mesh>
          <mesh position={[0.75, -0.35, 0.01]}>
            <circleGeometry args={[1.45, 48]} />
            <meshStandardMaterial color={palette[2]} roughness={0.78} />
          </mesh>
          <mesh position={[-0.6, -2.15, 0.02]}>
            <planeGeometry args={[3.1, 1.1]} />
            <meshStandardMaterial color={palette[3]} roughness={0.78} />
          </mesh>
        </group>
      )}
    </group>
  );
}

function CoffeeMugProp({ position }: { position: [number, number, number] }) {
  const steamRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!steamRef.current) return;
    const t = clock.getElapsedTime();
    steamRef.current.children.forEach((child, idx) => {
      const phase = (t * 0.45 + idx * 0.33) % 1;
      child.position.y = 1.65 + phase * 1.4;
      child.position.x = Math.sin(t * 1.8 + idx * 2.1) * 0.12;
      child.rotation.z = t * 0.6 + idx;
      const scale = 0.6 + phase * 0.9;
      child.scale.set(scale, scale, scale);
      const mat = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
      mat.opacity = Math.sin(phase * Math.PI) * 0.16;
    });
  });

  return (
    <group position={position}>
      {/* Cork Coaster */}
      <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.35, 1.4, 0.1, 32]} />
        <meshStandardMaterial color="#b98b5b" roughness={0.92} />
      </mesh>
      {/* Ceramic Mug Body */}
      <mesh position={[0, 0.78, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.88, 0.8, 1.38, 32]} />
        <meshStandardMaterial color="#f2ece1" roughness={0.28} metalness={0.04} />
      </mesh>
      {/* Dark Roast Coffee Surface */}
      <mesh position={[0, 1.38, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.78, 32]} />
        <meshStandardMaterial color="#2a160c" roughness={0.12} metalness={0.1} />
      </mesh>
      {/* Mug Handle */}
      <mesh position={[0.9, 0.78, 0]} rotation={[0, 0, -Math.PI / 2]} castShadow>
        <torusGeometry args={[0.42, 0.11, 16, 28, Math.PI]} />
        <meshStandardMaterial color="#f2ece1" roughness={0.28} metalness={0.04} />
      </mesh>
      {/* Subtle Rising Steam */}
      <group ref={steamRef}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[0, 1.65 + i * 0.4, 0]}>
            <torusGeometry args={[0.24, 0.045, 8, 20]} />
            <meshBasicMaterial color="#fff8ee" transparent opacity={0.12} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function PottedSucculent({ position }: { position: [number, number, number] }) {
  const outerLeaves = useMemo(
    () =>
      Array.from({ length: 8 }, (_, idx) => ({
        angle: (idx / 8) * Math.PI * 2,
        tilt: 0.78,
        scale: 1,
      })),
    []
  );

  const innerLeaves = useMemo(
    () =>
      Array.from({ length: 6 }, (_, idx) => ({
        angle: (idx / 6) * Math.PI * 2 + 0.35,
        tilt: 0.42,
        scale: 0.72,
      })),
    []
  );

  return (
    <group position={position}>
      {/* Stone Coaster */}
      <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.55, 1.6, 0.1, 32]} />
        <meshStandardMaterial color="#4b4743" roughness={0.85} />
      </mesh>
      {/* Terracotta Pot */}
      <mesh position={[0, 0.82, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.18, 0.88, 1.45, 28]} />
        <meshStandardMaterial color="#b75e3c" roughness={0.82} />
      </mesh>
      {/* Pot Rim */}
      <mesh position={[0, 1.48, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.26, 1.24, 0.22, 28]} />
        <meshStandardMaterial color="#c26845" roughness={0.8} />
      </mesh>
      {/* Soil */}
      <mesh position={[0, 1.46, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.12, 24]} />
        <meshStandardMaterial color="#38281e" roughness={0.96} />
      </mesh>
      {/* Outer Succulent Rosette Leaves */}
      {outerLeaves.map((leaf, idx) => (
        <group key={`outer-${idx}`} position={[0, 1.56, 0]} rotation={[0, leaf.angle, 0]}>
          <mesh position={[0.48, 0.22, 0]} rotation={[0, 0, -leaf.tilt]} castShadow>
            <sphereGeometry args={[0.42, 14, 14]} />
            <meshStandardMaterial color="#5c8a62" roughness={0.62} />
          </mesh>
        </group>
      ))}
      {/* Inner Succulent Leaves */}
      {innerLeaves.map((leaf, idx) => (
        <group key={`inner-${idx}`} position={[0, 1.72, 0]} rotation={[0, leaf.angle, 0]}>
          <mesh
            position={[0.26, 0.18, 0]}
            rotation={[0, 0, -leaf.tilt]}
            scale={[leaf.scale, leaf.scale * 1.2, leaf.scale]}
            castShadow
          >
            <sphereGeometry args={[0.38, 14, 14]} />
            <meshStandardMaterial color="#76a878" roughness={0.58} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function PottedSunflower({ position }: { position: [number, number, number] }) {
  const stemSwayRef = useRef<THREE.Group>(null);

  const outerPetals = useMemo(
    () => Array.from({ length: 18 }, (_, i) => (i / 18) * Math.PI * 2),
    []
  );
  const innerPetals = useMemo(
    () => Array.from({ length: 18 }, (_, i) => ((i + 0.5) / 18) * Math.PI * 2),
    []
  );

  useFrame(({ clock }) => {
    if (!stemSwayRef.current) return;
    const t = clock.getElapsedTime();
    stemSwayRef.current.rotation.z = Math.sin(t * 0.9) * 0.028;
    stemSwayRef.current.rotation.x = Math.cos(t * 0.7) * 0.02;
  });

  return (
    <group position={position}>
      {/* Stone Coaster */}
      <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.45, 1.5, 0.1, 32]} />
        <meshStandardMaterial color="#4b4743" roughness={0.85} />
      </mesh>
      {/* Glazed Terracotta Pot */}
      <mesh position={[0, 0.85, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.12, 0.84, 1.5, 28]} />
        <meshStandardMaterial color="#c97249" roughness={0.68} />
      </mesh>
      {/* Pot Rim */}
      <mesh position={[0, 1.54, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.2, 1.18, 0.22, 28]} />
        <meshStandardMaterial color="#d47d54" roughness={0.65} />
      </mesh>
      {/* Soil */}
      <mesh position={[0, 1.52, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.06, 24]} />
        <meshStandardMaterial color="#38281e" roughness={0.96} />
      </mesh>

      {/* Swaying Stem, Leaves & Sunflower Blossom */}
      <group ref={stemSwayRef} position={[0, 1.5, 0]}>
        {/* Lower & Upper Green Stem */}
        <mesh position={[0, 1.45, 0]} castShadow>
          <cylinderGeometry args={[0.085, 0.125, 2.95, 14]} />
          <meshStandardMaterial color="#3e6b34" roughness={0.72} />
        </mesh>

        {/* Broad Sunflower Leaves on Stem */}
        <group position={[0, 0.95, 0]} rotation={[0, 0.55, 0]}>
          <mesh
            position={[0.42, 0.12, 0]}
            rotation={[0.15, 0, -0.62]}
            scale={[0.52, 0.08, 0.34]}
            castShadow
          >
            <sphereGeometry args={[1, 14, 12]} />
            <meshStandardMaterial color="#4f8342" roughness={0.65} />
          </mesh>
        </group>
        <group position={[0, 1.55, 0]} rotation={[0, -1.9, 0]}>
          <mesh
            position={[0.45, 0.1, 0]}
            rotation={[-0.1, 0, -0.58]}
            scale={[0.54, 0.08, 0.36]}
            castShadow
          >
            <sphereGeometry args={[1, 14, 12]} />
            <meshStandardMaterial color="#588f49" roughness={0.65} />
          </mesh>
        </group>
        <group position={[0, 2.1, 0]} rotation={[0, 2.45, 0]}>
          <mesh
            position={[0.38, 0.1, 0]}
            rotation={[0.08, 0, -0.52]}
            scale={[0.45, 0.075, 0.3]}
            castShadow
          >
            <sphereGeometry args={[1, 14, 12]} />
            <meshStandardMaterial color="#4d7e3f" roughness={0.65} />
          </mesh>
        </group>

        {/* Sunflower Head angled slightly toward the center table */}
        <group position={[0, 2.95, 0]} rotation={[0.42, 0.65, 0]}>
          {/* Green Receptacle / Calyx behind petals (apex pointing back to stem) */}
          <mesh position={[0, 0, -0.14]} rotation={[-Math.PI / 2, 0, 0]} castShadow>
            <coneGeometry args={[0.62, 0.34, 18]} />
            <meshStandardMaterial color="#426e37" roughness={0.72} />
          </mesh>

          {/* Outer Ring of Golden-Yellow Petals */}
          {outerPetals.map((angle, idx) => (
            <group key={`sp-outer-${idx}`} rotation={[0, 0, angle]}>
              <mesh
                position={[0, 0.88, -0.04]}
                rotation={[-0.12, 0, 0]}
                scale={[0.2, 0.56, 0.045]}
                castShadow
              >
                <sphereGeometry args={[1, 10, 10]} />
                <meshStandardMaterial color="#f5b400" roughness={0.52} />
              </mesh>
            </group>
          ))}

          {/* Inner Staggered Ring of Bright Yellow Petals */}
          {innerPetals.map((angle, idx) => (
            <group key={`sp-inner-${idx}`} rotation={[0, 0, angle]}>
              <mesh
                position={[0, 0.78, 0.02]}
                rotation={[0.06, 0, 0]}
                scale={[0.17, 0.48, 0.04]}
                castShadow
              >
                <sphereGeometry args={[1, 10, 10]} />
                <meshStandardMaterial color="#ffd230" roughness={0.48} />
              </mesh>
            </group>
          ))}

          {/* Dark Seed Center */}
          <mesh position={[0, 0, 0.04]} scale={[1, 1, 0.38]} castShadow>
            <sphereGeometry args={[0.56, 24, 18]} />
            <meshStandardMaterial color="#3b2313" roughness={0.94} />
          </mesh>
          {/* Golden-Brown Pollen Ring */}
          <mesh position={[0, 0, 0.14]}>
            <torusGeometry args={[0.4, 0.085, 10, 28]} />
            <meshStandardMaterial color="#7d4a18" roughness={0.88} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

function BrassCoasterSet({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.35, 1.38, 0.12, 32]} />
        <meshStandardMaterial color="#c49a5c" roughness={0.52} metalness={0.35} />
      </mesh>
      <mesh position={[0.12, 0.18, -0.08]} castShadow receiveShadow>
        <cylinderGeometry args={[1.25, 1.25, 0.1, 32]} />
        <meshStandardMaterial color="#a67c46" roughness={0.85} />
      </mesh>
    </group>
  );
}

function DiscoBallRig({ towerTopY }: { towerTopY: number }) {
  const rigRef = useRef<THREE.Group>(null);
  const ballRef = useRef<THREE.Group>(null);
  const lightsRef = useRef<THREE.Group>(null);
  const targetY = Math.max(13.5, towerTopY + 4.8);
  const currentYRef = useRef(targetY + 12);

  const mirrorTiles = useMemo(() => {
    const tiles: Array<{ pos: [number, number, number]; color: string }> = [];
    const palette = ['#f472b6', '#38bdf8', '#fde047', '#c084fc', '#e2e8f0'];
    for (let i = 0; i < 42; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 42);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const r = 1.48;
      tiles.push({
        pos: [
          r * Math.sin(phi) * Math.cos(theta),
          r * Math.cos(phi),
          r * Math.sin(phi) * Math.sin(theta),
        ],
        color: palette[i % palette.length],
      });
    }
    return tiles;
  }, []);

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime;
    const alpha = 1 - Math.exp(-5.5 * Math.min(delta, 0.05));
    currentYRef.current = THREE.MathUtils.lerp(currentYRef.current, targetY, alpha);
    const beatBob = Math.sin(t * Math.PI * 4) * 0.14;

    if (rigRef.current) {
      rigRef.current.position.y = currentYRef.current + beatBob;
    }
    if (ballRef.current) {
      ballRef.current.rotation.y = t * 1.9;
    }
    if (lightsRef.current) {
      lightsRef.current.rotation.y = -t * 2.4;
    }
  });

  return (
    <group ref={rigRef} position={[0, targetY + 12, 0]}>
      {/* Hanging Rod */}
      <mesh position={[0, 14, 0]}>
        <cylinderGeometry args={[0.07, 0.07, 26, 12]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </mesh>

      {/* Spinning Faceted Disco Ball */}
      <group ref={ballRef}>
        <mesh>
          <icosahedronGeometry args={[1.45, 2]} />
          <meshStandardMaterial
            color="#f8fafc"
            metalness={0.96}
            roughness={0.08}
            flatShading
            emissive="#a855f7"
            emissiveIntensity={0.35}
          />
        </mesh>
        {mirrorTiles.map((tile, idx) => (
          <mesh key={idx} position={tile.pos}>
            <boxGeometry args={[0.24, 0.24, 0.24]} />
            <meshBasicMaterial color={tile.color} />
          </mesh>
        ))}
      </group>

      {/* Sweeping Multi-Color Club Spotlights */}
      <group ref={lightsRef}>
        <pointLight position={[7.5, -2.5, 0]} color="#ec4899" intensity={95} distance={38} decay={1.4} />
        <pointLight position={[-7.5, -2.5, 0]} color="#22d3ee" intensity={95} distance={38} decay={1.4} />
        <pointLight position={[0, -2.5, 7.5]} color="#facc15" intensity={85} distance={38} decay={1.4} />
        <pointLight position={[0, -2.5, -7.5]} color="#a855f7" intensity={95} distance={38} decay={1.4} />
      </group>
    </group>
  );
}

export function EnvironmentScene({
  towerTopY = 9,
  discoActive = false,
}: {
  towerTopY?: number;
  discoActive?: boolean;
}) {
  const tableMaps = useMemo(() => getTableWoodMaps(), []);
  const radialAlphaMap = useMemo(() => getSoftRadialAlphaMap(), []);
  const tableNormalScale = useMemo(() => new THREE.Vector2(0.45, 0.45), []);
  const [graphicsQuality, setGraphicsQualityState] = useState<GraphicsQuality>(() =>
    getGraphicsQuality()
  );
  useEffect(() => subscribeGraphicsQuality(setGraphicsQualityState), []);
  const gfx = useMemo(() => getGraphicsFlags(graphicsQuality), [graphicsQuality]);

  const tableVisualRef = useRef<THREE.Group>(null);
  const tableBodyRef = useRef<RapierRigidBody | null>(null);
  const currentBounceYRef = useRef(0);
  const keyLightY = Math.max(24, towerTopY + 18);
  const shadowExtent = Math.max(20, towerTopY + 10);
  const shadowFar = Math.max(72, towerTopY + 60);
  const overheadLightY = Math.max(18, towerTopY + 10);
  const overheadDistance = Math.max(52, towerTopY + 40);
  const fogNear = Math.max(68, towerTopY * 1.8 + 48);
  const fogFar = Math.max(175, towerTopY * 3.2 + 125);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    let targetY = 0;
    if (discoActive) {
      // Smooth C-infinity cosine bounce (~120 BPM) whose downward accel stays below gravity
      // so the entire Rapier tower rides smoothly up & down on the bouncing table!
      targetY = (0.5 - 0.5 * Math.cos(clock.elapsedTime * Math.PI * 4)) * 0.14;
    }
    const alpha = discoActive ? 1 - Math.exp(-24 * dt) : 1 - Math.exp(-10 * dt);
    currentBounceYRef.current = THREE.MathUtils.lerp(currentBounceYRef.current, targetY, alpha);
    const yOffset = Math.abs(currentBounceYRef.current) < 0.0005 ? 0 : currentBounceYRef.current;

    if (tableVisualRef.current) {
      tableVisualRef.current.position.y = yOffset;
    }
    if (tableBodyRef.current) {
      try {
        if (typeof tableBodyRef.current.isValid !== 'function' || tableBodyRef.current.isValid()) {
          tableBodyRef.current.setNextKinematicTranslation({ x: 0, y: yOffset, z: 0 });
        }
      } catch {
        // Ignore disposed body
      }
    }
  });

  return (
    <>
      <color attach="background" args={[discoActive ? '#0a0614' : '#1d1510']} />
      <fog attach="fog" args={[discoActive ? '#0a0614' : '#1d1510', fogNear, fogFar]} />

      {/* Rich HDR Image-Based Lighting (IBL) without external HDRI fetches (open ceiling for tall towers) */}
      <Environment resolution={256} frames={1}>
        <Lightformer
          form="circle"
          intensity={3.6}
          color="#ffe3b8"
          scale={18}
          position={[0, 28, 0]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.9}
          color="#fff1dc"
          scale={[22, 18, 1]}
          position={[-22, 14, 14]}
          target={[0, 6, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.15}
          color="#b8cff2"
          scale={[20, 18, 1]}
          position={[22, 14, -14]}
          target={[0, 6, 0]}
        />
        <Lightformer
          form="ring"
          intensity={1.2}
          color="#d4935a"
          scale={16}
          position={[0, -4, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
      </Environment>

      {/* Volumetric Overhead Light Shaft (God-Rays) & 100% GPU-Driven Ambient Dust Particles */}
      {!discoActive && <VolumetricLightBeam enabled={gfx.volumetricLight} />}
      <GpuAmbientParticles enabled={gfx.gpuParticles} count={gfx.gpuParticleCount} />

      {/* HDR Bloom + Camera Motion Blur Post-Processing Pipeline */}
      <PostProcessingPipeline hdrBloom={gfx.hdrBloom} motionBlur={gfx.motionBlur} />

      {/* Cozy Room Lighting (dims dramatically during Disco Fever) */}
      <ambientLight intensity={discoActive ? 0.14 : 0.44} color={discoActive ? '#c4b5fd' : '#ffebd4'} />
      <hemisphereLight
        args={[discoActive ? '#7e22ce' : '#ffecd2', discoActive ? '#09090b' : '#332217', discoActive ? 0.2 : 0.52]}
      />

      {/* Overhead Directional Key Light with high-res Shadow Mapping */}
      <directionalLight
        position={[10, keyLightY, 11]}
        intensity={discoActive ? 0.38 : 1.85}
        color={discoActive ? '#e9d5ff' : '#fff0d8'}
        castShadow
        shadow-mapSize={[gfx.shadowMapSize, gfx.shadowMapSize]}
        shadow-camera-near={2}
        shadow-camera-far={shadowFar}
        shadow-camera-left={-shadowExtent}
        shadow-camera-right={shadowExtent}
        shadow-camera-top={shadowExtent}
        shadow-camera-bottom={-shadowExtent}
        shadow-bias={-0.0003}
        shadow-normalBias={0.025}
      />

      {/* Warm Overhead Pool Light floating safely above the current tower top */}
      <pointLight
        position={[0, overheadLightY, 0]}
        intensity={discoActive ? 16 : 78}
        distance={overheadDistance}
        decay={1.5}
        color={discoActive ? '#c084fc' : '#ffd79d'}
      />

      {/* Soft Cool Rim Light for Depth */}
      <directionalLight
        position={[-16, Math.max(14, towerTopY + 6), -16]}
        intensity={discoActive ? 0.22 : 0.55}
        color="#a9c5eb"
      />

      {discoActive && <DiscoBallRig towerTopY={towerTopY} />}

      {/* Authoritative Physics Table Collider (kinematic so Disco Fever physically bounces the tower!) */}
      <RigidBody
        ref={tableBodyRef}
        type="kinematicPosition"
        name="table-surface"
        friction={0.8}
        restitution={0.05}
      >
        <CylinderCollider args={[0.45, 15]} position={[0, -0.45, 0]} />
      </RigidBody>

      {/* Catcher Collider far below table to detect off-table falls */}
      <RigidBody type="fixed" name="floor-catcher" friction={0.8} restitution={0.05}>
        <CylinderCollider args={[0.5, 40]} position={[0, -10.5, 0]} />
      </RigidBody>

      {/* Richly Textured Circular Walnut Table with PBR Normal Map, Clearcoat & Planar Reflections */}
      <group ref={tableVisualRef}>
        <mesh position={[0, -0.45, 0]} receiveShadow castShadow>
          <cylinderGeometry args={[15, 14.8, 0.9, 72]} />
          <meshPhysicalMaterial
            map={tableMaps.map}
            normalMap={tableMaps.normalMap}
            normalScale={tableNormalScale}
            roughnessMap={tableMaps.roughnessMap}
            roughness={0.44}
            metalness={0.06}
            clearcoat={0.72}
            clearcoatRoughness={0.18}
            envMapIntensity={1.25}
          />
        </mesh>

        {/* Real-Time Planar Reflections on the Lacquered Walnut Tabletop */}
        {gfx.planarReflections && (
          <mesh position={[0, 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <circleGeometry args={[14.65, 72]} />
            <MeshReflectorMaterial
              mirror={0.38}
              blur={[240, 90]}
              resolution={gfx.reflectionResolution}
              mixBlur={0.9}
              mixStrength={0.55}
              depthScale={0.45}
              minDepthThreshold={0.4}
              maxDepthThreshold={1.4}
              color="#7a4c2d"
              map={tableMaps.map}
              normalMap={tableMaps.normalMap}
              normalScale={tableNormalScale}
              roughnessMap={tableMaps.roughnessMap}
              roughness={0.42}
              metalness={0.12}
            />
          </mesh>
        )}

        {/* Beveled Outer Brass & Dark Walnut Rim */}
        <mesh position={[0, -0.45, 0]} rotation={[Math.PI / 2, 0, 0]} receiveShadow castShadow>
          <torusGeometry args={[15.0, 0.48, 24, 72]} />
          <meshPhysicalMaterial
            color="#362013"
            roughness={0.38}
            metalness={0.14}
            clearcoat={0.65}
            clearcoatRoughness={0.2}
          />
        </mesh>
        <mesh position={[0, -0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[14.7, 0.06, 12, 72]} />
          <meshPhysicalMaterial
            color="#c49555"
            roughness={0.24}
            metalness={0.85}
            clearcoat={0.5}
            clearcoatRoughness={0.15}
          />
        </mesh>

        {/* Table Pedestal Column & Foot */}
        <mesh position={[0, -5.2, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[2.1, 2.7, 8.8, 36]} />
          <meshStandardMaterial color="#2a190f" roughness={0.58} />
        </mesh>
        <mesh position={[0, -9.6, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[6.2, 6.8, 0.8, 42]} />
          <meshStandardMaterial color="#24150c" roughness={0.6} />
        </mesh>

        {/* Table Props (bounce in sync with the table!) */}
        <CoffeeMugProp position={[-9.8, 0, 5.4]} />
        <PottedSucculent position={[9.6, 0, -6.2]} />
        <PottedSunflower position={[-9.2, 0, -6.2]} />
        <BrassCoasterSet position={[9.4, 0, 6.1]} />

        {/* Center Subtle Woven Table Mat with Soft Feathered Alpha Map */}
        <mesh position={[0, 0.009, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[4.55, 64]} />
          <meshStandardMaterial
            color="#2b1d14"
            roughness={0.92}
            alphaMap={radialAlphaMap}
            transparent
            opacity={0.92}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[0, 0.013, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[4.16, 4.28, 64]} />
          <meshPhysicalMaterial
            color="#c69859"
            roughness={0.35}
            metalness={0.72}
            clearcoat={0.4}
          />
        </mesh>
      </group>

      {/* Cozy Open-Top Loft Floor, Rug & Tall Walls (no ceiling so camera can zoom high above tall towers) */}
      <group>
        {/* Warm Hardwood Floor */}
        <mesh position={[0, -10.05, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[120, 120]} />
          <meshStandardMaterial color="#342115" roughness={0.78} />
        </mesh>
        {/* Woven Area Rug */}
        <mesh position={[0, -9.98, 0]} receiveShadow>
          <cylinderGeometry args={[20, 20, 0.08, 64]} />
          <meshStandardMaterial color="#4c382c" roughness={0.96} />
        </mesh>

        {/* Back Wall (tall, open top) */}
        <mesh position={[0, 50, -48]} receiveShadow>
          <planeGeometry args={[120, 120]} />
          <meshStandardMaterial color="#3a2c24" roughness={0.92} />
        </mesh>
        {/* Left Wall */}
        <mesh position={[-48, 50, 0]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
          <planeGeometry args={[120, 120]} />
          <meshStandardMaterial color="#322620" roughness={0.92} />
        </mesh>
        {/* Right Wall */}
        <mesh position={[48, 50, 0]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
          <planeGeometry args={[120, 120]} />
          <meshStandardMaterial color="#322620" roughness={0.92} />
        </mesh>
        {/* Front Wall */}
        <mesh position={[0, 50, 48]} rotation={[0, Math.PI, 0]} receiveShadow>
          <planeGeometry args={[120, 120]} />
          <meshStandardMaterial color="#362821" roughness={0.92} />
        </mesh>

        {/* Baseboards */}
        <mesh position={[0, -9.2, -47.7]}>
          <boxGeometry args={[98, 1.6, 0.4]} />
          <meshStandardMaterial color="#23160f" roughness={0.65} />
        </mesh>
        <mesh position={[-47.7, -9.2, 0]}>
          <boxGeometry args={[0.4, 1.6, 98]} />
          <meshStandardMaterial color="#23160f" roughness={0.65} />
        </mesh>
        <mesh position={[47.7, -9.2, 0]}>
          <boxGeometry args={[0.4, 1.6, 98]} />
          <meshStandardMaterial color="#23160f" roughness={0.65} />
        </mesh>
        <mesh position={[0, -9.2, 47.7]}>
          <boxGeometry args={[98, 1.6, 0.4]} />
          <meshStandardMaterial color="#23160f" roughness={0.65} />
        </mesh>

        {/* Framed Geometric Posters */}
        <FramedPoster
          position={[-12, 9.5, -47.6]}
          rotation={[0, 0, 0]}
          palette={['#e8dcc8', '#c85b3b', '#3f6251', '#d8a24a']}
          variant={0}
        />
        <FramedPoster
          position={[0, 9.5, -47.6]}
          rotation={[0, 0, 0]}
          palette={['#23303b', '#d9994a', '#e8d7be', '#b8533b']}
          variant={1}
        />
        <FramedPoster
          position={[12, 9.5, -47.6]}
          rotation={[0, 0, 0]}
          palette={['#dcd2c0', '#2b473e', '#d68345', '#8e3b2e']}
          variant={2}
        />
        <FramedPoster
          position={[-47.6, 9.5, -6]}
          rotation={[0, Math.PI / 2, 0]}
          palette={['#e5d8c2', '#445c4b', '#d4823e', '#26313a']}
          variant={0}
        />
        <FramedPoster
          position={[47.6, 9.5, 6]}
          rotation={[0, -Math.PI / 2, 0]}
          palette={['#2a2e35', '#e0a24b', '#87a08a', '#f0e5d1']}
          variant={2}
        />

        {/* Subtle Wooden Side Shelf on Left Wall */}
        <group position={[-46.4, 2.2, 8]}>
          <RoundedBox args={[2.2, 0.35, 11]} radius={0.06} smoothness={2} castShadow receiveShadow>
            <meshStandardMaterial color="#4e301c" roughness={0.6} />
          </RoundedBox>
          <mesh position={[0, 1.2, -2.8]} castShadow>
            <cylinderGeometry args={[0.7, 0.55, 2.1, 20]} />
            <meshStandardMaterial color="#c47a52" roughness={0.75} />
          </mesh>
          <mesh position={[0, 1.0, 2.2]} castShadow>
            <boxGeometry args={[1.2, 1.7, 0.5]} />
            <meshStandardMaterial color="#3c5a4f" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.9, 2.8]} castShadow>
            <boxGeometry args={[1.2, 1.5, 0.45]} />
            <meshStandardMaterial color="#b45a3c" roughness={0.8} />
          </mesh>
        </group>
      </group>
    </>
  );
}
