import { useEffect, useMemo, useRef } from 'react';
import { Html, MeshReflectorMaterial, RoundedBox } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import {
  BiomeBuildingProp,
  BiomeTreeProp,
  CornerChevronProp,
  GeneratedRaceWorld,
  generateRaceWorld,
  getRaceoffTextures,
  JengaTrackBlockTransform,
  projectOntoTrack,
} from '../raceoff/raceTrackGen';
import {
  BLOCK_HEIGHT,
  BLOCK_LENGTH,
  BLOCK_WIDTH,
  BlockState,
  RACEOFF_COUNTDOWN_MS,
  RACEOFF_INTRO_MS,
  RACEOFF_MAX_DURATION_MS,
  RACEOFF_OUTRO_MS,
  RACEOFF_TOTAL_LAPS,
  RaceoffFinishPayload,
  RaceoffHudSnapshot,
  RaceoffPosePayload,
  RaceoffRacerHudInfo,
  RaceoffState,
} from '../types';
import { getGraphicsFlags, getGraphicsQuality } from '../utils/graphicsSettings';
import { getBlockWoodMaps } from '../utils/woodTexture';
import { GpuAbilityParticles } from './GraphicsEffects3D';

export interface RaceoffArenaProps {
  raceoff: RaceoffState;
  mode: 'LOCAL' | 'ONLINE';
  myPlayerId: string | null;
  isAuthority: boolean;
  remotePosesRef: React.MutableRefObject<Map<string, RaceoffPosePayload>>;
  spectatorMode: 'BIRDS_EYE' | 'FOLLOW';
  spectatorTargetId: string | null;
  onLocalLoaded: () => void;
  onBroadcastPose: (pose: RaceoffPosePayload) => void;
  onReportFinish: (payload: RaceoffFinishPayload) => void;
  onRaceTimeout: () => void;
  onHudUpdate: (snap: RaceoffHudSnapshot) => void;
}

interface RacerSimState {
  playerId: string;
  name: string;
  color: string;
  isBot: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  steer: number;
  sampleIdx: number;
  lap: number;
  maxSectorPassed: number; // 0..3 anti-shortcut lap progression
  progress: number;
  drifting: boolean;
  driftCharge: number;
  boostTimer: number;
  braking: boolean;
  finished: boolean;
  finishMs: number;
  wheelSpin: number;
  aiLaneOffset: number;
  aiTopSpeedMult: number;
  wrongWay: boolean;
}

/**
 * Giant Cosmic Purple Galaxy Rift used for:
 * - Ripping open the background at race start to reveal the sunlit sky
 * - Opening right in front of every player's camera at race end to softly pull them back to Timber Stack!
 */
function CosmicPortalRift3D({
  position,
  positionRef,
  scale = 1,
  openProgressRef,
  lookAtCamera = true,
}: {
  position?: [number, number, number];
  positionRef?: React.MutableRefObject<[number, number, number]>;
  scale?: number;
  openProgressRef: React.MutableRefObject<number>;
  lookAtCamera?: boolean;
}) {
  const { camera } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const lightRef = useRef<THREE.PointLight>(null);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpen: { value: 0 },
    }),
    []
  );

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const openProgress = openProgressRef.current;
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = t;
      matRef.current.uniforms.uOpen.value = openProgress;
    }
    if (groupRef.current) {
      if (positionRef) {
        const p = positionRef.current;
        groupRef.current.position.set(p[0], p[1], p[2]);
      }
      groupRef.current.visible = openProgress > 0.005;
      groupRef.current.scale.setScalar(scale);
      if (lookAtCamera) {
        groupRef.current.lookAt(camera.position);
      }
    }
    if (lightRef.current) {
      lightRef.current.intensity = openProgress > 0.01 ? 34 * openProgress : 0;
    }
  });

  return (
    <group ref={groupRef} position={position ?? [0, 0, 0]} visible={false}>
      <pointLight ref={lightRef} color="#c084fc" intensity={0} distance={40} decay={1.5} />
      <mesh raycast={() => null}>
        <planeGeometry args={[6.4, 7.0]} />
        <shaderMaterial
          ref={matRef}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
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
            varying vec2 vUv;

            float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
            float noise(vec2 p) {
              vec2 i = floor(p); vec2 f = fract(p);
              vec2 u = f * f * (3.0 - 2.0 * f);
              return mix(
                mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
                u.y
              );
            }
            void main() {
              if (uOpen <= 0.005) discard;
              vec2 p = (vUv - 0.5) * 2.0;
              float slice = smoothstep(0.0, 0.35, uOpen) * 0.92;
              float width = smoothstep(0.25, 1.0, uOpen);
              float yN = abs(p.y) / max(0.001, slice);
              if (yN > 1.08) discard;
              float env = pow(max(0.0, 1.0 - yN * yN), 0.7);
              float jag = sin(p.y * 10.0 + 0.8) * 0.07 + sin(p.y * 23.0 - uTime * 5.0) * 0.02;
              float dist = abs(p.x - jag) - (0.015 + width * 0.68) * env;

              float r = length(p);
              float a = atan(p.y, p.x) + 2.6 / (r + 0.35) - uTime * 0.7;
              float neb = noise(vec2(cos(a), sin(a)) * r * 3.5 + uTime * 0.2);
              float star = step(0.975, hash(floor(p * 34.0)));
              vec3 galaxy = vec3(0.04, 0.01, 0.1) + vec3(0.75, 0.18, 1.25) * neb + vec3(2.2, 1.8, 2.8) * star;

              float inner = smoothstep(0.02, -0.03, dist);
              float rim = exp(-abs(dist) * 22.0) * env;
              vec3 rimCol = mix(vec3(1.8, 0.5, 3.2), vec3(0.6, 2.2, 3.2), 0.5 + 0.5 * sin(p.y * 10.0 - uTime * 7.0));
              vec3 col = galaxy * inner + rimCol * rim * 1.6 + vec3(3.2, 2.7, 3.5) * pow(rim, 2.5);
              float alpha = clamp(inner * 0.98 + rim * 0.95, 0.0, 1.0) * smoothstep(0.0, 0.1, uOpen);
              if (alpha < 0.01) discard;
              gl_FragColor = vec4(col, alpha);
            }
          `}
        />
      </mesh>
    </group>
  );
}

/**
 * Full 3D Daylight Sky Dome with sunlit gradient, glowing solar disc, drifting clouds,
 * and smooth uSkyReveal transition as the Giant Background Rift rips open the studio sky!
 */
function RaceSkyDome3D({
  skyRevealRef,
}: {
  skyRevealRef: React.MutableRefObject<number>;
}) {
  const { camera } = useThree();
  const meshRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSkyReveal: { value: 0 },
    }),
    []
  );

  useFrame(({ clock }) => {
    if (meshRef.current) {
      meshRef.current.position.copy(camera.position);
    }
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = clock.elapsedTime;
      matRef.current.uniforms.uSkyReveal.value = skyRevealRef.current;
    }
  });

  return (
    <mesh ref={meshRef} frustumCulled={false} renderOrder={-10} raycast={() => null}>
      <sphereGeometry args={[920, 32, 20]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
        fog={false}
        vertexShader={`
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `}
        fragmentShader={`
          uniform float uTime;
          uniform float uSkyReveal;
          varying vec3 vDir;

          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
          float noise(vec2 p) {
            vec2 i = floor(p); vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
              mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }
          float fbm(vec2 p) {
            float v = 0.0; float a = 0.5;
            for (int i = 0; i < 4; i++) {
              v += a * noise(p);
              p = p * 2.03 + vec2(17.1, 31.7);
              a *= 0.5;
            }
            return v;
          }

          void main() {
            vec3 d = normalize(vDir);
            float h = clamp(d.y, -0.25, 1.0);

            // Vibrant Mario Kart sunlit sky gradient
            vec3 horizonCol = vec3(0.82, 0.94, 1.0);
            vec3 midSkyCol  = vec3(0.32, 0.68, 0.96);
            vec3 zenithCol  = vec3(0.11, 0.36, 0.78);
            vec3 groundFade = vec3(0.42, 0.66, 0.58);

            vec3 sky = h >= 0.0
              ? mix(horizonCol, mix(midSkyCol, zenithCol, pow(h, 0.62)), smoothstep(0.0, 0.65, h))
              : mix(horizonCol, groundFade, smoothstep(0.0, -0.22, h));

            // Glowing warm sun disc & atmospheric halo
            vec3 sunDir = normalize(vec3(0.55, 0.58, 0.42));
            float sunDot = max(dot(d, sunDir), 0.0);
            sky += vec3(1.0, 0.92, 0.72) * pow(sunDot, 12.0) * 0.42;
            sky += vec3(1.5, 1.42, 1.18) * smoothstep(0.9965, 0.9992, sunDot);

            // Soft drifting cumulus clouds above the horizon
            if (d.y > 0.04) {
              vec2 cloudUv = d.xz / (d.y + 0.24) * 1.45 + vec2(uTime * 0.012, uTime * 0.006);
              float c = fbm(cloudUv);
              float cloudMask = smoothstep(0.49, 0.74, c) * smoothstep(0.04, 0.24, d.y) * smoothstep(0.95, 0.45, d.y);
              vec3 cloudCol = mix(vec3(0.92, 0.96, 1.0), vec3(1.0, 0.98, 0.92), pow(sunDot, 3.0));
              sky = mix(sky, cloudCol, cloudMask * 0.82);
            }

            // Dark Jenga studio backdrop before the Giant Background Rift rips open the sky
            vec3 studioDark = mix(vec3(0.09, 0.06, 0.05), vec3(0.16, 0.11, 0.08), clamp(d.y * 0.6 + 0.4, 0.0, 1.0));
            vec3 finalCol = mix(studioDark, sky, clamp(uSkyReveal, 0.0, 1.0));
            gl_FragColor = vec4(finalCol, 1.0);
          }
        `}
      />
    </mesh>
  );
}

/**
 * Animates all saved Jenga tower blocks smoothly morphing DIRECTLY out of the Jenga tower
 * into the Start/Finish section of the Jenga Block Track Deck during INTRO, and back into the exact tower on Outro!
 */
function TransformingTowerBlocks({
  savedBlocks,
  deckTargets,
  phase,
  introFracRef,
  outroFracRef,
}: {
  savedBlocks: BlockState[];
  deckTargets: JengaTrackBlockTransform[];
  phase: RaceoffState['phase'];
  introFracRef: React.MutableRefObject<number>;
  outroFracRef: React.MutableRefObject<number>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const woodMaps = useMemo(() => getBlockWoodMaps(1), []);
  const morphRef = useRef(0); // 0 = exact Jenga tower, 1 = locked into the Jenga Block Track Deck!

  const targets = useMemo(() => {
    return savedBlocks.map((b, i) => {
      const slot = deckTargets[i % Math.max(1, deckTargets.length)];
      const destPos = slot
        ? new THREE.Vector3(...slot.position)
        : new THREE.Vector3(0, 0.26, i * 2);
      const destQuat = slot
        ? new THREE.Quaternion(...slot.quaternion)
        : new THREE.Quaternion();
      const destScale = slot
        ? new THREE.Vector3(
            slot.scale[0] / BLOCK_WIDTH,
            slot.scale[1] / BLOCK_HEIGHT,
            slot.scale[2] / BLOCK_LENGTH
          )
        : new THREE.Vector3(1, 1, 1);
      return {
        origPos: new THREE.Vector3(...b.position),
        origQuat: new THREE.Quaternion(...b.quaternion),
        origScale: new THREE.Vector3(1, 1, 1),
        destPos,
        destQuat,
        destScale,
      };
    });
  }, [savedBlocks, deckTargets]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    let wantTrack = 1;
    if (phase === 'LOADING') {
      wantTrack = 0; // Hold exact saved Jenga tower until everyone finishes loading!
    } else if (phase === 'INTRO') {
      // Morph all Jenga tower blocks directly into the Start/Finish Jenga Track Deck (0.04 -> 0.44)
      wantTrack = THREE.MathUtils.smoothstep(introFracRef.current, 0.04, 0.44);
    } else if (phase === 'OUTRO') {
      wantTrack = Math.max(0, 1 - outroFracRef.current * 1.35);
    }
    morphRef.current = THREE.MathUtils.lerp(morphRef.current, wantTrack, Math.min(1, dt * 6.8));
    const u = THREE.MathUtils.smoothstep(morphRef.current, 0, 1);

    const g = groupRef.current;
    if (!g) return;
    for (let i = 0; i < targets.length; i++) {
      const child = g.children[i];
      const t = targets[i];
      if (!child || !t) continue;
      const arcY = Math.sin(u * Math.PI) * (5.8 + (i % 7) * 0.9);
      child.position.lerpVectors(t.origPos, t.destPos, u);
      child.position.y += arcY;
      child.quaternion.slerpQuaternions(t.origQuat, t.destQuat, u);
      child.scale.lerpVectors(t.origScale, t.destScale, u);
    }
  });

  return (
    <group ref={groupRef}>
      {savedBlocks.map((b) => (
        <RoundedBox
          key={b.id}
          args={[BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_LENGTH]}
          radius={0.04}
          smoothness={1}
          castShadow
          receiveShadow
          raycast={() => null}
        >
          <meshPhysicalMaterial
            map={woodMaps.map}
            normalMap={woodMaps.normalMap}
            normalScale={new THREE.Vector2(0.75, 0.75)}
            roughnessMap={woodMaps.roughnessMap}
            color="#e9c89b"
            roughness={0.5}
            clearcoat={0.38}
            clearcoatRoughness={0.28}
          />
        </RoundedBox>
      ))}
    </group>
  );
}

/**
 * Ultra-fast PBR + Wood-Grain Normal-Mapped + Clearcoat InstancedMesh rendering:
 * - All extra spawned Jenga Deck blocks covering the ENTIRE ~1,620u circuit
 * - All 2-tier stacked Jenga Track Walls lining both sides of the circuit!
 */
function JengaTrackInstances({
  deckBlocks,
  wallBlocks,
}: {
  deckBlocks: JengaTrackBlockTransform[];
  wallBlocks: JengaTrackBlockTransform[];
}) {
  const deckRef = useRef<THREE.InstancedMesh>(null);
  const wallRef = useRef<THREE.InstancedMesh>(null);
  const woodMaps = useMemo(() => getBlockWoodMaps(2), []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    if (deckRef.current) {
      deckBlocks.forEach((b, i) => {
        dummy.position.set(b.position[0], b.position[1], b.position[2]);
        dummy.quaternion.set(b.quaternion[0], b.quaternion[1], b.quaternion[2], b.quaternion[3]);
        dummy.scale.set(b.scale[0], b.scale[1], b.scale[2]);
        dummy.updateMatrix();
        deckRef.current!.setMatrixAt(i, dummy.matrix);
        col.set(b.color);
        deckRef.current!.setColorAt(i, col);
      });
      deckRef.current.instanceMatrix.needsUpdate = true;
      if (deckRef.current.instanceColor) deckRef.current.instanceColor.needsUpdate = true;
      deckRef.current.computeBoundingSphere();
    }

    if (wallRef.current) {
      wallBlocks.forEach((b, i) => {
        dummy.position.set(b.position[0], b.position[1], b.position[2]);
        dummy.quaternion.set(b.quaternion[0], b.quaternion[1], b.quaternion[2], b.quaternion[3]);
        dummy.scale.set(b.scale[0], b.scale[1], b.scale[2]);
        dummy.updateMatrix();
        wallRef.current!.setMatrixAt(i, dummy.matrix);
        col.set(b.color);
        wallRef.current!.setColorAt(i, col);
      });
      wallRef.current.instanceMatrix.needsUpdate = true;
      if (wallRef.current.instanceColor) wallRef.current.instanceColor.needsUpdate = true;
      wallRef.current.computeBoundingSphere();
    }
  }, [deckBlocks, wallBlocks]);

  return (
    <group>
      {/* Interlocking 3D Jenga Block Road Surface covering the entire circuit */}
      {deckBlocks.length > 0 && (
        <instancedMesh
          ref={deckRef}
          args={[undefined, undefined, deckBlocks.length]}
          receiveShadow
          castShadow
          frustumCulled={false}
          raycast={() => null}
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshPhysicalMaterial
            map={woodMaps.map}
            normalMap={woodMaps.normalMap}
            normalScale={new THREE.Vector2(0.8, 0.8)}
            roughnessMap={woodMaps.roughnessMap}
            roughness={0.5}
            metalness={0.04}
            clearcoat={0.42}
            clearcoatRoughness={0.26}
            envMapIntensity={1.15}
          />
        </instancedMesh>
      )}

      {/* 2-Tier Stacked Wooden Jenga Track Walls lining left & right edges */}
      {wallBlocks.length > 0 && (
        <instancedMesh
          ref={wallRef}
          args={[undefined, undefined, wallBlocks.length]}
          castShadow
          receiveShadow
          frustumCulled={false}
          raycast={() => null}
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshPhysicalMaterial
            map={woodMaps.map}
            normalMap={woodMaps.normalMap}
            normalScale={new THREE.Vector2(0.9, 0.9)}
            roughnessMap={woodMaps.roughnessMap}
            roughness={0.54}
            metalness={0.06}
            clearcoat={0.34}
            clearcoatRoughness={0.3}
            envMapIntensity={1.1}
          />
        </instancedMesh>
      )}
    </group>
  );
}

/**
 * Volumetric Golden Sun God-Ray Shafts pouring diagonally across the Jenga circuit & biomes!
 */
function VolumetricSunShafts3D({ world }: { world: GeneratedRaceWorld }) {
  const shafts = useMemo(() => {
    const out: Array<{ pos: [number, number, number]; radius: number; height: number; tint: string }> = [];
    const n = world.samples.length;
    for (let k = 0; k < 7; k++) {
      const s = world.samples[Math.floor((k / 7) * n) % n];
      const tint =
        s.biome === 'CITY'
          ? '#67e8f9'
          : s.biome === 'TAIGA'
            ? '#bae6fd'
            : '#fde68a';
      out.push({
        pos: [s.pos.x + 12, s.pos.y + 38, s.pos.z + 10],
        radius: 14 + (k % 3) * 4,
        height: 92,
        tint,
      });
    }
    return out;
  }, [world]);

  return (
    <group>
      {shafts.map((sh, i) => (
        <mesh
          key={i}
          position={sh.pos}
          rotation={[0.22, 0, -0.34]}
          raycast={() => null}
        >
          <cylinderGeometry args={[sh.radius * 0.28, sh.radius, sh.height, 18, 1, true]} />
          <shaderMaterial
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
            uniforms={{
              uColor: { value: new THREE.Color(sh.tint) },
            }}
            vertexShader={`
              varying vec2 vUv;
              varying vec3 vNormal;
              varying vec3 vViewDir;
              void main() {
                vUv = uv;
                vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
                vNormal = normalize(normalMatrix * normal);
                vViewDir = normalize(-mvPos.xyz);
                gl_Position = projectionMatrix * mvPos;
              }
            `}
            fragmentShader={`
              uniform vec3 uColor;
              varying vec2 vUv;
              varying vec3 vNormal;
              varying vec3 vViewDir;
              void main() {
                float edgeSoft = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.6);
                float verticalFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
                float alpha = edgeSoft * verticalFade * 0.14;
                gl_FragColor = vec4(uColor * 1.45, alpha);
              }
            `}
          />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Ambient Biome GPU Particles (falling Taiga snow, golden Forest/Savannah sun-motes, City neon rain, Beach mist).
 */
function RaceAmbientGpuParticles({ world }: { world: GeneratedRaceWorld }) {
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const geo = useMemo(() => {
    const count = 420;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const biomeCol: Record<string, THREE.Color> = {
      FOREST: new THREE.Color('#bef264'),
      TAIGA: new THREE.Color('#e0f2fe'),
      SAVANNAH: new THREE.Color('#fde68a'),
      CITY: new THREE.Color('#f472b6'),
      BEACH: new THREE.Color('#7dd3fc'),
    };
    const n = world.samples.length;
    for (let i = 0; i < count; i++) {
      const s = world.samples[(i * 7) % n];
      const angle = (i * 2.39996) % (Math.PI * 2);
      const rad = 4 + (i % 19) * 3.1;
      positions[i * 3] = s.pos.x + Math.cos(angle) * rad;
      positions[i * 3 + 1] = s.pos.y + 1.5 + (i % 14) * 1.6;
      positions[i * 3 + 2] = s.pos.z + Math.sin(angle) * rad;
      const c = biomeCol[s.biome] ?? biomeCol.FOREST;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      seeds[i] = (i * 0.137) % 1.0;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    return g;
  }, [world]);

  useEffect(() => () => geo.dispose(), [geo]);

  useFrame(({ clock }) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = clock.elapsedTime;
    }
  });

  return (
    <points geometry={geo} frustumCulled={false} raycast={() => null}>
      <shaderMaterial
        ref={matRef}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
        uniforms={{ uTime: { value: 0 } }}
        vertexShader={`
          attribute vec3 aColor;
          attribute float aSeed;
          uniform float uTime;
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vColor = aColor;
            vec3 p = position;
            p.y += sin(uTime * 0.8 + aSeed * 18.0) * 1.4 - mod(uTime * 1.1 + aSeed * 12.0, 10.0) * 0.35;
            p.x += cos(uTime * 0.6 + aSeed * 14.0) * 1.2;
            vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = clamp(160.0 / max(1.0, -mvPos.z), 2.5, 11.0);
            vAlpha = 0.45 + 0.4 * sin(uTime * 2.5 + aSeed * 25.0);
            gl_Position = projectionMatrix * mvPos;
          }
        `}
        fragmentShader={`
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float glow = pow(1.0 - d * 2.0, 2.0);
            gl_FragColor = vec4(vColor * 1.65, glow * vAlpha);
          }
        `}
      />
    </points>
  );
}

/** Detailed 3D PBR Sports Coupe with Clearcoat Paint, Spinning/Steering Wheels & HDR Lights. */
function RaceCarMesh({
  racer,
  simMapRef,
  isLocalDriver,
}: {
  racer: { playerId: string; playerName: string; color: string; isBot: boolean };
  simMapRef: React.MutableRefObject<Map<string, RacerSimState>>;
  isLocalDriver: boolean;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const wheelFLRef = useRef<THREE.Group>(null);
  const wheelFRRef = useRef<THREE.Group>(null);
  const wheelRLRef = useRef<THREE.Mesh>(null);
  const wheelRRRef = useRef<THREE.Mesh>(null);
  const brakeMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const driftSparksRef = useRef<THREE.Group>(null);

  useFrame(() => {
    const s = simMapRef.current.get(racer.playerId);
    if (!s || !rootRef.current) return;
    rootRef.current.position.set(s.x, s.y + 0.56, s.z);
    rootRef.current.rotation.set(s.pitch, s.yaw, s.roll, 'YXZ');

    // Steer front wheels + spin all 4 wheels accurately by travel distance
    if (wheelFLRef.current) {
      wheelFLRef.current.rotation.y = s.steer * 0.45;
      wheelFLRef.current.children[0].rotation.x = s.wheelSpin;
    }
    if (wheelFRRef.current) {
      wheelFRRef.current.rotation.y = s.steer * 0.45;
      wheelFRRef.current.children[0].rotation.x = s.wheelSpin;
    }
    if (wheelRLRef.current) wheelRLRef.current.rotation.x = s.wheelSpin;
    if (wheelRRRef.current) wheelRRRef.current.rotation.x = s.wheelSpin;

    // Brighten HDR taillights when braking
    if (brakeMatRef.current) {
      const bright = s.braking ? 3.8 : 1.5;
      brakeMatRef.current.color.setRGB(bright, 0.18, 0.14);
    }
    if (driftSparksRef.current) {
      driftSparksRef.current.visible = (s.drifting || s.boostTimer > 0) && s.speed > 10;
    }
  });

  return (
    <group ref={rootRef}>
      {/* Sculpted Glossy Clearcoat Main Body Chassis */}
      <RoundedBox args={[2.1, 0.62, 4.35]} radius={0.14} smoothness={2} position={[0, 0.12, 0]} castShadow receiveShadow>
        <meshPhysicalMaterial
          color={racer.color}
          metalness={0.58}
          roughness={0.16}
          clearcoat={1.0}
          clearcoatRoughness={0.05}
          envMapIntensity={1.65}
        />
      </RoundedBox>

      {/* Aerodynamic Hood Scoop & Carbon Front Splitter */}
      <mesh position={[0, 0.38, 1.05]} rotation={[0.12, 0, 0]} castShadow>
        <boxGeometry args={[1.45, 0.22, 1.55]} />
        <meshPhysicalMaterial
          color={racer.color}
          metalness={0.62}
          roughness={0.14}
          clearcoat={1.0}
          clearcoatRoughness={0.04}
        />
      </mesh>
      <mesh position={[0, -0.14, 2.12]} castShadow>
        <boxGeometry args={[2.16, 0.1, 0.42]} />
        <meshPhysicalMaterial color="#18181b" roughness={0.35} metalness={0.5} clearcoat={0.6} />
      </mesh>

      {/* Tinted Reflective Glass Cockpit Canopy */}
      <RoundedBox args={[1.64, 0.56, 2.05]} radius={0.16} smoothness={2} position={[0, 0.56, -0.18]} castShadow>
        <meshPhysicalMaterial
          color="#0f172a"
          roughness={0.05}
          metalness={0.25}
          clearcoat={1.0}
          clearcoatRoughness={0.02}
          ior={1.52}
          envMapIntensity={2.0}
        />
      </RoundedBox>

      {/* Carbon GT Rear Wing Spoiler */}
      <mesh position={[-0.74, 0.62, -1.85]} castShadow>
        <boxGeometry args={[0.1, 0.48, 0.34]} />
        <meshStandardMaterial color="#18181b" roughness={0.4} metalness={0.7} />
      </mesh>
      <mesh position={[0.74, 0.62, -1.85]} castShadow>
        <boxGeometry args={[0.1, 0.48, 0.34]} />
        <meshStandardMaterial color="#18181b" roughness={0.4} metalness={0.7} />
      </mesh>
      <mesh position={[0, 0.86, -1.9]} rotation={[0.12, 0, 0]} castShadow>
        <boxGeometry args={[2.22, 0.08, 0.52]} />
        <meshPhysicalMaterial color="#111827" roughness={0.22} metalness={0.65} clearcoat={0.9} />
      </mesh>

      {/* HDR Emissive Headlights + Volumetric Light Beams */}
      <mesh position={[-0.68, 0.16, 2.16]}>
        <boxGeometry args={[0.42, 0.16, 0.08]} />
        <meshBasicMaterial color={[2.8, 2.75, 2.2]} toneMapped={false} />
      </mesh>
      <mesh position={[0.68, 0.16, 2.16]}>
        <boxGeometry args={[0.42, 0.16, 0.08]} />
        <meshBasicMaterial color={[2.8, 2.75, 2.2]} toneMapped={false} />
      </mesh>
      {[-0.68, 0.68].map((hx, idx) => (
        <mesh key={`beam-${idx}`} position={[hx, 0.08, 4.9]} rotation={[Math.PI * 0.52, 0, 0]} raycast={() => null}>
          <coneGeometry args={[1.05, 5.4, 12, 1, true]} />
          <meshBasicMaterial
            color="#fef9c3"
            transparent
            opacity={0.09}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}

      {/* Subtle HDR Emissive Chassis Underglow */}
      <mesh position={[0, -0.22, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <planeGeometry args={[1.9, 3.8]} />
        <meshBasicMaterial
          color={racer.color}
          transparent
          opacity={0.22}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* HDR Brake / Taillight Bar */}
      <mesh position={[0, 0.24, -2.18]}>
        <boxGeometry args={[1.82, 0.14, 0.06]} />
        <meshBasicMaterial ref={brakeMatRef} color={[1.6, 0.18, 0.14]} toneMapped={false} />
      </mesh>

      {/* 4 Wheels (Front Steerable + Rear Driven) */}
      <group ref={wheelFLRef} position={[-1.08, -0.14, 1.32]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.42, 0.42, 0.34, 18]} />
          <meshStandardMaterial color="#18181b" roughness={0.85} metalness={0.1} />
        </mesh>
      </group>
      <group ref={wheelFRRef} position={[1.08, -0.14, 1.32]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.42, 0.42, 0.34, 18]} />
          <meshStandardMaterial color="#18181b" roughness={0.85} metalness={0.1} />
        </mesh>
      </group>
      <mesh ref={wheelRLRef} position={[-1.08, -0.14, -1.32]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.44, 0.44, 0.38, 18]} />
        <meshStandardMaterial color="#18181b" roughness={0.85} metalness={0.1} />
      </mesh>
      <mesh ref={wheelRRRef} position={[1.08, -0.14, -1.32]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.44, 0.44, 0.38, 18]} />
        <meshStandardMaterial color="#18181b" roughness={0.85} metalness={0.1} />
      </mesh>

      {/* Drift & Boost Exhaust GPU Sparks */}
      <group ref={driftSparksRef} position={[0, -0.12, -2.2]} visible={false}>
        <GpuAbilityParticles
          count={26}
          bounds={[1.8, 0.6, 1.4]}
          colorA="#fde047"
          colorB="#38bdf8"
          speed={1.9}
          size={18}
          hdrBoost={2.4}
          mode="RISE"
          seedOffset={19}
        />
      </group>

      {!isLocalDriver && (
        <Html position={[0, 1.75, 0]} center distanceFactor={24} zIndexRange={[10, 0]}>
          <div className="pointer-events-none whitespace-nowrap rounded-full border border-white/30 bg-stone-950/85 px-2.5 py-0.5 text-[10px] font-bold text-white shadow">
            {racer.isBot ? '🤖 ' : ''}
            {racer.playerName}
          </div>
        </Html>
      )}
    </group>
  );
}

/** Biome Trees with Normal-Mapped Bark & Alpha-Mapped Leaf / Palm Canopies + Shadows. */
function BiomeTreeMesh({
  tree,
  textures,
}: {
  tree: BiomeTreeProp;
  textures: ReturnType<typeof getRaceoffTextures>;
}) {
  if (tree.kind === 'TAIGA') {
    return (
      <group position={tree.position} rotation={[0, tree.rotationY, 0]} scale={tree.scale}>
        <mesh position={[0, 2.2, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.28, 0.48, 4.4, 8]} />
          <meshPhysicalMaterial color="#4a3121" normalMap={textures.barkNormalMap} roughness={0.88} />
        </mesh>
        {[3.8, 6.2, 8.3].map((h, i) => (
          <mesh key={i} position={[0, h, 0]} castShadow>
            <coneGeometry args={[2.8 - i * 0.65, 3.6 - i * 0.4, 8]} />
            <meshPhysicalMaterial
              color={i === 2 ? '#dbeafe' : tree.tint}
              roughness={0.78}
              clearcoat={i === 2 ? 0.4 : 0.08}
            />
          </mesh>
        ))}
      </group>
    );
  }

  if (tree.kind === 'SAVANNAH') {
    return (
      <group position={tree.position} rotation={[0, tree.rotationY, tree.lean * 0.45]} scale={tree.scale}>
        {/* Iconic branching Acacia trunk + twin upper limbs */}
        <mesh position={[0, 2.5, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.24, 0.46, 5.0, 8]} />
          <meshPhysicalMaterial color="#5c422a" normalMap={textures.barkNormalMap} roughness={0.9} />
        </mesh>
        <mesh position={[-1.0, 4.3, 0.25]} rotation={[0.1, 0, 0.55]} castShadow>
          <cylinderGeometry args={[0.12, 0.22, 2.8, 6]} />
          <meshPhysicalMaterial color="#5c422a" normalMap={textures.barkNormalMap} roughness={0.9} />
        </mesh>
        <mesh position={[1.1, 4.4, -0.25]} rotation={[-0.1, 0, -0.58]} castShadow>
          <cylinderGeometry args={[0.12, 0.22, 2.9, 6]} />
          <meshPhysicalMaterial color="#5c422a" normalMap={textures.barkNormalMap} roughness={0.9} />
        </mesh>
        {/* Lush 3D volumetric umbrella Acacia crown (visible from EVERY angle!) */}
        <mesh position={[0, 5.45, 0]} scale={[4.4, 0.72, 4.0]} castShadow receiveShadow>
          <dodecahedronGeometry args={[1, 1]} />
          <meshPhysicalMaterial color={tree.tint} roughness={0.84} />
        </mesh>
        <mesh position={[-1.9, 5.15, 0.5]} scale={[2.7, 0.58, 2.5]} castShadow>
          <dodecahedronGeometry args={[1, 0]} />
          <meshPhysicalMaterial color="#9ba842" roughness={0.82} />
        </mesh>
        <mesh position={[2.0, 5.25, -0.45]} scale={[2.6, 0.55, 2.4]} castShadow>
          <dodecahedronGeometry args={[1, 0]} />
          <meshPhysicalMaterial color={tree.tint} roughness={0.84} />
        </mesh>
      </group>
    );
  }

  if (tree.kind === 'PALM') {
    return (
      <group position={tree.position} rotation={[0, tree.rotationY, 0]} scale={tree.scale}>
        {/* Curved ribbed palm trunk */}
        <mesh position={[0.45, 3.6, 0]} rotation={[0, 0, -0.18 + tree.lean]} castShadow>
          <cylinderGeometry args={[0.24, 0.44, 7.6, 8]} />
          <meshPhysicalMaterial color="#785334" normalMap={textures.barkNormalMap} roughness={0.85} />
        </mesh>
        {/* 6 Feathery alpha-mapped Palm Fronds radiating from the crown */}
        <group position={[1.1, 7.2, 0]}>
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const ang = (i / 6) * Math.PI * 2;
            return (
              <group key={i} rotation={[0, ang, 0]}>
                <mesh position={[2.1, -0.3, 0]} rotation={[0.22, 0, -0.34]} castShadow>
                  <planeGeometry args={[4.6, 2.2]} />
                  <meshPhysicalMaterial
                    color={tree.tint}
                    alphaMap={textures.palmFrondAlphaMap}
                    alphaTest={0.32}
                    side={THREE.DoubleSide}
                    roughness={0.55}
                    clearcoat={0.32}
                  />
                </mesh>
              </group>
            );
          })}
        </group>
      </group>
    );
  }

  // FOREST deciduous oak/maple with crossed alpha-mapped leafy foliage cards
  return (
    <group position={tree.position} rotation={[0, tree.rotationY, 0]} scale={tree.scale}>
      <mesh position={[0, 2.4, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.32, 0.52, 4.8, 8]} />
        <meshPhysicalMaterial color="#513521" normalMap={textures.barkNormalMap} roughness={0.88} />
      </mesh>
      {[0, Math.PI / 3, (2 * Math.PI) / 3].map((rot, idx) => (
        <mesh key={idx} position={[0, 5.8, 0]} rotation={[0, rot, 0]} castShadow>
          <planeGeometry args={[6.4, 6.2]} />
          <meshPhysicalMaterial
            color={tree.tint}
            alphaMap={textures.foliageAlphaMap}
            alphaTest={0.35}
            side={THREE.DoubleSide}
            roughness={0.78}
          />
        </mesh>
      ))}
    </group>
  );
}

/** City Skyscraper with PBR Normal-Mapped Glass Facade, Emissive Windows & HDR Neon Trim/Signs. */
function CitySkyscraperMesh({
  b,
  textures,
}: {
  b: BiomeBuildingProp;
  textures: ReturnType<typeof getRaceoffTextures>;
}) {
  return (
    <group position={[b.position[0], b.position[1] + b.height * 0.5, b.position[2]]} rotation={[0, b.rotationY, 0]}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[b.width, b.height, b.depth]} />
        <meshPhysicalMaterial
          map={textures.cityFacadeMap}
          normalMap={textures.cityFacadeNormalMap}
          emissiveMap={textures.cityFacadeEmissiveMap}
          emissive="#ffffff"
          emissiveIntensity={1.15}
          roughness={0.18}
          metalness={0.62}
          clearcoat={0.95}
          clearcoatRoughness={0.08}
          envMapIntensity={1.6}
        />
      </mesh>
      {/* HDR Rooftop Neon Crown Strip */}
      <mesh position={[0, b.height * 0.5 + 0.25, 0]}>
        <boxGeometry args={[b.width + 0.3, 0.45, b.depth + 0.3]} />
        <meshBasicMaterial color={b.neonColor} toneMapped={false} />
      </mesh>
      {/* Glowing Neon Signboard on Selected Skyscrapers */}
      {b.hasNeonSign && (
        <group position={[0, b.height * 0.22, b.depth * 0.5 + 0.35]}>
          <mesh>
            <boxGeometry args={[b.width * 0.78, 2.4, 0.22]} />
            <meshPhysicalMaterial
              color="#09090b"
              emissive={b.neonColor}
              emissiveIntensity={1.9}
              roughness={0.15}
              clearcoat={1.0}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

export function RaceoffArena3D({
  raceoff,
  mode,
  myPlayerId,
  isAuthority,
  remotePosesRef,
  spectatorMode,
  spectatorTargetId,
  onLocalLoaded,
  onBroadcastPose,
  onReportFinish,
  onRaceTimeout,
  onHudUpdate,
}: RaceoffArenaProps) {
  const { camera } = useThree();
  const gfx = useMemo(() => getGraphicsFlags(getGraphicsQuality()), []);

  const world = useMemo<GeneratedRaceWorld>(() => generateRaceWorld(raceoff.seed), [raceoff.seed]);
  const textures = useMemo(() => getRaceoffTextures(), []);

  useEffect(() => {
    const pCam = camera as THREE.PerspectiveCamera;
    const prevFar = pCam.far;
    if (pCam.isPerspectiveCamera) {
      pCam.far = 1400;
      pCam.updateProjectionMatrix();
    }
    return () => {
      if (pCam.isPerspectiveCamera) {
        pCam.far = prevFar || 320;
        pCam.updateProjectionMatrix();
      }
      world.roadGeometry.dispose();
      world.roadBedGeometry.dispose();
      world.terrainGeometry.dispose();
      world.curbLeftGeometry.dispose();
      world.curbRightGeometry.dispose();
    };
  }, [world, camera]);

  // Signal local client map & PBR textures loaded so synchronized start waits for every player
  const sentReadyRef = useRef(false);
  useEffect(() => {
    if (sentReadyRef.current) return;
    const tId = window.setTimeout(() => {
      sentReadyRef.current = true;
      onLocalLoaded();
    }, 950);
    return () => window.clearTimeout(tId);
  }, [onLocalLoaded, raceoff.id]);

  // Keyboard driving controls
  const keysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      keysRef.current.add(e.code);
    };
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.code);
    const blur = () => keysRef.current.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  // Initialize racer simulation states neatly on the 2-wide F1/Mario Kart starting grid behind Start Line
  const simMapRef = useRef<Map<string, RacerSimState>>(new Map());
  useEffect(() => {
    const m = new Map<string, RacerSimState>();
    const n = world.samples.length;
    raceoff.racers.forEach((r, idx) => {
      const gridRow = Math.floor(idx / 2);
      const gridSide = idx % 2 === 0 ? -3.1 : 3.1;
      const startSampleIdx = (n - 3 - gridRow * 2 + n) % n;
      const s = world.samples[startSampleIdx];
      m.set(r.playerId, {
        playerId: r.playerId,
        name: r.playerName,
        color: r.color,
        isBot: r.isBot,
        x: s.pos.x + s.right.x * gridSide,
        y: s.pos.y + 0.48,
        z: s.pos.z + s.right.z * gridSide,
        yaw: s.yaw,
        pitch: s.pitch,
        roll: s.bank,
        speed: 0,
        steer: 0,
        sampleIdx: startSampleIdx,
        lap: 1,
        maxSectorPassed: 0,
        progress: 0,
        drifting: false,
        driftCharge: 0,
        boostTimer: 0,
        braking: false,
        finished: false,
        finishMs: 0,
        wheelSpin: 0,
        aiLaneOffset: ((idx % 3) - 1) * 2.6,
        aiTopSpeedMult:
          r.botDifficulty === 'HARD' || r.botDifficulty === 'ADAPTIVE'
            ? 0.96 + (idx % 3) * 0.025
            : r.botDifficulty === 'EASY'
              ? 0.82
              : 0.9,
        wrongWay: false,
      });
    });
    simMapRef.current = m;
  }, [raceoff.id, raceoff.racers, world]);

  // Audio lifecycle: start realistic engine & Mario Kart music during countdown/racing; clean up on exit!
  const isParticipant = useMemo(
    () => Boolean(myPlayerId && raceoff.racers.some((r) => r.playerId === myPlayerId && !r.isBot)),
    [myPlayerId, raceoff.racers]
  );

  useEffect(() => {
    if (raceoff.phase === 'COUNTDOWN' || raceoff.phase === 'RACING') {
      soundEngine.startRaceEngine();
      if (raceoff.phase === 'RACING') {
        soundEngine.startRaceMusic(false);
      }
    }
    if (raceoff.phase === 'OUTRO') {
      soundEngine.stopRaceMusic();
      soundEngine.stopRaceEngine();
    }
  }, [raceoff.phase]);

  useEffect(() => {
    return () => {
      soundEngine.stopRaceMusic();
      soundEngine.stopRaceEngine();
    };
  }, []);

  // Countdown beep tracking
  const lastCountdownBeepRef = useRef<number>(-1);
  const lastGearRef = useRef<number>(1);
  const lastPoseBroadcastRef = useRef<number>(0);
  const lastHudEmitRef = useRef<number>(0);
  const timeoutTriggeredRef = useRef<boolean>(false);
  const finishedReportedSetRef = useRef<Set<string>>(new Set());

  // Intro & Outro cinematic refs
  const introFracRef = useRef<number>(0);
  const introSkyRiftSoundRef = useRef<boolean>(false);
  const introCamRiftSoundRef = useRef<boolean>(false);
  const introCamRiftPosRef = useRef<[number, number, number]>([0, 10, 0]);
  const introCamRiftOpenRef = useRef<number>(0);
  const introCamWarpOriginRef = useRef<THREE.Vector3 | null>(null);
  const skyRevealRef = useRef<number>(0);

  const outroFracRef = useRef<number>(0);
  const outroCamStartRef = useRef<THREE.Vector3 | null>(null);
  const outroRiftPosRef = useRef<[number, number, number]>([0, 6, 0]);
  const outroRiftOpenRef = useRef<number>(0);
  const skyRiftOpenRef = useRef<number>(0.02);

  const smoothCamPosRef = useRef(new THREE.Vector3(0, 14, -22));
  const smoothCamLookRef = useRef(new THREE.Vector3(0, 2, 10));
  const raceWorldGroupRef = useRef<THREE.Group>(null);

  const startSample = world.samples[0];

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const now = Date.now();
    const simMap = simMapRef.current;

    // 1. Phase-driven Sky Rift, World Reveal & Countdown Beeps
    if (raceoff.phase === 'LOADING') {
      introFracRef.current = 0;
      skyRevealRef.current = 0;
      skyRiftOpenRef.current = 0.04 + Math.sin(clock.elapsedTime * 3) * 0.02;
      introCamRiftOpenRef.current = 0;
      if (raceWorldGroupRef.current) {
        raceWorldGroupRef.current.scale.setScalar(0.001);
        raceWorldGroupRef.current.visible = false;
      }
    } else if (raceoff.phase === 'INTRO') {
      const iStart = raceoff.introStartedAt ?? now;
      const iFrac = THREE.MathUtils.clamp((now - iStart) / RACEOFF_INTRO_MS, 0, 1);
      introFracRef.current = iFrac;

      // Stage 1 (0.00 -> 0.48): Giant Background Rift rips wide open -> floods sky blue -> world rises into view!
      if (!introSkyRiftSoundRef.current && iFrac > 0.02) {
        introSkyRiftSoundRef.current = true;
        soundEngine.playStandoffRift(false);
      }
      skyRiftOpenRef.current =
        iFrac < 0.36
          ? THREE.MathUtils.smoothstep(iFrac, 0.0, 0.24)
          : Math.max(0, 1 - THREE.MathUtils.smoothstep(iFrac, 0.36, 0.56));
      skyRevealRef.current = THREE.MathUtils.smoothstep(iFrac, 0.06, 0.36);

      if (raceWorldGroupRef.current) {
        raceWorldGroupRef.current.visible = true;
        const worldReveal = THREE.MathUtils.smoothstep(iFrac, 0.08, 0.44);
        raceWorldGroupRef.current.scale.setScalar(Math.max(0.001, worldReveal));
        raceWorldGroupRef.current.position.y = (1 - worldReveal) * -14;
      }
    } else if (raceoff.phase === 'COUNTDOWN') {
      skyRevealRef.current = 1;
      skyRiftOpenRef.current = Math.max(0, skyRiftOpenRef.current - dt * 2.2);
      introCamRiftOpenRef.current = Math.max(0, introCamRiftOpenRef.current - dt * 2.8);
      if (raceWorldGroupRef.current) {
        raceWorldGroupRef.current.visible = true;
        raceWorldGroupRef.current.scale.setScalar(1);
        raceWorldGroupRef.current.position.y = 0;
      }
      const cdStart = raceoff.countdownStartedAt ?? now;
      const leftMs = Math.max(0, cdStart + RACEOFF_COUNTDOWN_MS - now);
      const sec = Math.ceil(leftMs / 1000);
      if (sec !== lastCountdownBeepRef.current && sec >= 0 && sec <= 3) {
        lastCountdownBeepRef.current = sec;
        soundEngine.playRaceCountdownBeep(sec === 0);
      }
    } else if (raceoff.phase === 'RACING') {
      skyRevealRef.current = 1;
      skyRiftOpenRef.current = 0;
      introCamRiftOpenRef.current = 0;
      if (raceWorldGroupRef.current) {
        raceWorldGroupRef.current.visible = true;
        raceWorldGroupRef.current.scale.setScalar(1);
        raceWorldGroupRef.current.position.y = 0;
      }
      if (lastCountdownBeepRef.current !== 0) {
        lastCountdownBeepRef.current = 0;
        soundEngine.playRaceCountdownBeep(true);
      }
    }

    // 2. Step Physics for Local Player & AI Bots during RACING
    const halfRoad = world.roadWidth * 0.5 - 1.15;
    const nSamples = world.samples.length;

    if (raceoff.phase === 'RACING') {
      const raceElapsedMs = Math.max(0, now - (raceoff.raceStartedAt ?? now));
      if (
        isAuthority &&
        !timeoutTriggeredRef.current &&
        raceElapsedMs >= RACEOFF_MAX_DURATION_MS
      ) {
        timeoutTriggeredRef.current = true;
        onRaceTimeout();
      }

      simMap.forEach((car) => {
        const isMyCar = Boolean(myPlayerId && car.playerId === myPlayerId && !car.isBot);
        const shouldSimLocally = isMyCar || (car.isBot && isAuthority);

        if (!shouldSimLocally) {
          // Smoothly interpolate remote online player pose
          const remote = remotePosesRef.current.get(car.playerId);
          if (remote) {
            const blend = Math.min(1, dt * 14);
            car.x = THREE.MathUtils.lerp(car.x, remote.position[0], blend);
            car.y = THREE.MathUtils.lerp(car.y, remote.position[1], blend);
            car.z = THREE.MathUtils.lerp(car.z, remote.position[2], blend);
            // Shortest angle yaw lerp
            const dyaw = Math.atan2(Math.sin(remote.yaw - car.yaw), Math.cos(remote.yaw - car.yaw));
            car.yaw += dyaw * blend;
            car.pitch = THREE.MathUtils.lerp(car.pitch, remote.pitch, blend);
            car.roll = THREE.MathUtils.lerp(car.roll, remote.roll, blend);
            car.speed = remote.speed;
            car.steer = remote.steer;
            car.lap = remote.lap;
            car.progress = remote.progress;
            car.drifting = remote.drifting;
            car.braking = remote.braking;
            car.finished = remote.finished;
            car.wheelSpin += car.speed * dt * 2.2;
          }
          return;
        }

        let throttle = 0;
        let brake = 0;
        let steerInput = 0;
        let driftHeld = false;

        if (isMyCar && !car.finished) {
          const k = keysRef.current;
          if (k.has('KeyW') || k.has('ArrowUp')) throttle = 1;
          if (k.has('KeyS') || k.has('ArrowDown')) brake = 1;
          if (k.has('KeyA') || k.has('ArrowLeft')) steerInput += 1;
          if (k.has('KeyD') || k.has('ArrowRight')) steerInput -= 1;
          driftHeld = k.has('Space') || k.has('ShiftLeft') || k.has('ShiftRight');

          // Press R to gently snap back to track centerline if stuck
          if (k.has('KeyR')) {
            const s = world.samples[car.sampleIdx];
            car.x = s.pos.x;
            car.y = s.pos.y + 0.1;
            car.z = s.pos.z;
            car.yaw = s.yaw;
            car.speed *= 0.35;
          }
        } else {
          // Smart Spline-Following Racing AI (also smoothly autopilots finished cars for cool victory lap!)
          const lookAhead = 7;
          const targetSample = world.samples[(car.sampleIdx + lookAhead) % nSamples];
          const tx = targetSample.pos.x + targetSample.right.x * car.aiLaneOffset;
          const tz = targetSample.pos.z + targetSample.right.z * car.aiLaneOffset;
          const desiredYaw = Math.atan2(tx - car.x, tz - car.z);
          const yawErr = Math.atan2(Math.sin(desiredYaw - car.yaw), Math.cos(desiredYaw - car.yaw));
          steerInput = THREE.MathUtils.clamp(yawErr * 2.6, -1, 1);
          const sharpCorner = Math.abs(yawErr) > 0.32;
          throttle = car.finished ? 0.45 : sharpCorner ? 0.68 : 1.0;
          driftHeld = sharpCorner && car.speed > 24;
        }

        // Top speed tuned to ~36.8 u/s (~44 seconds per lap on ~1,620u track!)
        const topSpeed =
          (car.isBot ? 36.8 * car.aiTopSpeedMult : 37.5) * (car.boostTimer > 0 ? 1.2 : 1.0);
        if (car.boostTimer > 0) car.boostTimer = Math.max(0, car.boostTimer - dt);

        if (throttle > 0) {
          car.speed += (24.5 * throttle) * dt;
        } else if (brake > 0) {
          car.speed -= (32 * brake) * dt;
        } else {
          // Natural aerodynamic + rolling drag
          car.speed *= Math.max(0, 1 - dt * 0.85);
        }
        car.speed = THREE.MathUtils.clamp(car.speed, -10, topSpeed);
        car.braking = brake > 0.1 && car.speed > 1;

        // Drift charge & Mario Kart Mini-Turbo Boost on release!
        const wasDrifting = car.drifting;
        car.drifting = driftHeld && Math.abs(steerInput) > 0.25 && car.speed > 16;
        if (car.drifting) {
          car.driftCharge = Math.min(1, car.driftCharge + dt * 0.72);
        } else {
          if (wasDrifting && car.driftCharge > 0.55) {
            car.boostTimer = 1.15;
            if (isMyCar) soundEngine.playRaceGearShift();
          }
          car.driftCharge = Math.max(0, car.driftCharge - dt * 1.8);
        }

        car.steer = THREE.MathUtils.lerp(car.steer, steerInput, Math.min(1, dt * 11));
        const speedFactor = THREE.MathUtils.clamp(Math.abs(car.speed) / 14, 0.15, 1.0);
        const turnRate = (car.drifting ? 2.45 : 1.95) * speedFactor * (car.speed >= 0 ? 1 : -1);
        car.yaw += car.steer * turnRate * dt;

        // Integrate position
        car.x += Math.sin(car.yaw) * car.speed * dt;
        car.z += Math.cos(car.yaw) * car.speed * dt;
        car.wheelSpin += car.speed * dt * 2.25;

        // Project onto spline road surface & enforce smooth guardrail containment
        const proj = projectOntoTrack(world, car.x, car.z, car.sampleIdx);
        car.sampleIdx = proj.sampleIdx;
        const s = proj.sample;

        if (Math.abs(proj.lateral) > halfRoad) {
          const clampedLat = Math.sign(proj.lateral) * halfRoad;
          car.x = s.pos.x + s.right.x * clampedLat;
          car.z = s.pos.z + s.right.z * clampedLat;
          car.speed *= 0.92; // Gentle guardrail scrub
        }
        car.y = THREE.MathUtils.lerp(car.y, s.pos.y + 0.48, Math.min(1, dt * 18));
        car.pitch = THREE.MathUtils.lerp(car.pitch, s.pitch, Math.min(1, dt * 10));
        car.roll = THREE.MathUtils.lerp(
          car.roll,
          s.bank - car.steer * (car.drifting ? 0.14 : 0.06),
          Math.min(1, dt * 10)
        );

        // Wrong-way check
        const fwdDot = Math.sin(car.yaw) * s.tangent.x + Math.cos(car.yaw) * s.tangent.z;
        car.wrongWay = fwdDot < -0.35 && car.speed > 4;

        // Anti-shortcut 4-sector lap progression (0 -> 1 -> 2 -> 3 -> 0 = +1 lap!)
        const sector = Math.min(3, Math.floor(s.t * 4));
        if (sector === car.maxSectorPassed + 1) {
          car.maxSectorPassed = sector;
        } else if (sector === 0 && car.maxSectorPassed === 3) {
          // Crossed Start/Finish Line cleanly!
          car.maxSectorPassed = 0;
          car.lap += 1;
          if (isMyCar) {
            if (car.lap === RACEOFF_TOTAL_LAPS) {
              soundEngine.setRaceMusicFinalLap(true);
            } else if (car.lap <= RACEOFF_TOTAL_LAPS) {
              soundEngine.playRaceLapChime(false);
            }
          }
          if (car.lap > RACEOFF_TOTAL_LAPS && !car.finished) {
            car.finished = true;
            car.finishMs = raceElapsedMs;
            if (!finishedReportedSetRef.current.has(car.playerId)) {
              finishedReportedSetRef.current.add(car.playerId);
              const standings = Array.from(simMap.values()).sort((a, b) => b.progress - a.progress);
              const lastPlace =
                standings.filter((r) => r.playerId !== car.playerId).slice(-1)[0] ?? null;
              onReportFinish({
                raceoffId: raceoff.id,
                playerId: car.playerId,
                playerName: car.name,
                loserId: lastPlace?.playerId ?? null,
                loserName: lastPlace?.name ?? null,
                finishMs: raceElapsedMs,
                laps: RACEOFF_TOTAL_LAPS,
                ts: now,
              });
            }
          }
        }
        car.progress = (car.lap - 1) + s.t;

        // Online pose broadcast at ~18 Hz
        if (mode === 'ONLINE' && now - lastPoseBroadcastRef.current >= 55) {
          if (isMyCar || (car.isBot && isAuthority)) {
            onBroadcastPose({
              raceoffId: raceoff.id,
              playerId: car.playerId,
              position: [car.x, car.y, car.z],
              yaw: car.yaw,
              pitch: car.pitch,
              roll: car.roll,
              speed: car.speed,
              steer: car.steer,
              lap: car.lap,
              progress: car.progress,
              drifting: car.drifting,
              braking: car.braking,
              finished: car.finished,
              ts: now,
            });
          }
        }
      });

      if (mode === 'ONLINE' && now - lastPoseBroadcastRef.current >= 55) {
        lastPoseBroadcastRef.current = now;
      }

      // Soft car-to-car bump avoidance
      const carsArr = Array.from(simMap.values());
      for (let i = 0; i < carsArr.length; i++) {
        for (let j = i + 1; j < carsArr.length; j++) {
          const a = carsArr[i];
          const b = carsArr[j];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.01 && dist < 2.6) {
            const push = (2.6 - dist) * 0.35;
            const nx = dx / dist;
            const nz = dz / dist;
            a.x -= nx * push;
            a.z -= nz * push;
            b.x += nx * push;
            b.z += nz * push;
          }
        }
      }
    }

    // 3. Determine Camera Focus & Update Realistic Engine Sound
    const sortedRacers = Array.from(simMap.values()).sort((a, b) => b.progress - a.progress);
    const myCar = myPlayerId ? simMap.get(myPlayerId) ?? null : null;
    const isDriving = Boolean(isParticipant && myCar && !myCar.finished);

    const activeSpecTarget =
      (spectatorTargetId ? simMap.get(spectatorTargetId) : null) ?? sortedRacers[0] ?? null;
    const focusCar = isDriving ? myCar : activeSpecTarget;

    // Realistic 6-speed gearbox & engine RPM audio
    let displaySpeedKmh = 0;
    let displayGear = 1;
    let displayRpm = 0.15;
    if (focusCar && (raceoff.phase === 'COUNTDOWN' || raceoff.phase === 'RACING')) {
      const speedNorm = Math.max(0, Math.min(1.15, Math.abs(focusCar.speed) / 37.5));
      displaySpeedKmh = Math.round(Math.abs(focusCar.speed) * 6.4);
      displayGear = Math.min(6, Math.max(1, Math.floor(speedNorm * 5.6) + 1));
      const gearSpan = 1 / 6;
      const withinGear = Math.max(0, (speedNorm - (displayGear - 1) * gearSpan) / gearSpan);
      displayRpm = raceoff.phase === 'COUNTDOWN'
        ? 0.28 + Math.sin(clock.elapsedTime * 14) * 0.06
        : THREE.MathUtils.clamp(0.32 + withinGear * 0.68, 0.15, 1.05);

      if (displayGear > lastGearRef.current && raceoff.phase === 'RACING') {
        soundEngine.playRaceGearShift();
      }
      lastGearRef.current = displayGear;
      soundEngine.updateRaceEngine(
        displayRpm,
        focusCar.speed > 2 ? 0.85 : 0.2,
        focusCar.drifting,
        focusCar.boostTimer > 0
      );
    }

    // 4. Camera Rig: Loading Orbit / 3rd-Person Chase / Bird's-Eye Spectator / Outro Soft Pull to Exit Rift!
    let riftFlashOpacity = 0;

    if (raceoff.phase === 'OUTRO') {
      const outroStart = raceoff.outroStartedAt ?? now;
      const outroFrac = THREE.MathUtils.clamp((now - outroStart) / RACEOFF_OUTRO_MS, 0, 1);
      outroFracRef.current = outroFrac;

      if (!outroCamStartRef.current) {
        outroCamStartRef.current = camera.position.clone();
        const fwd = new THREE.Vector3();
        camera.getWorldDirection(fwd);
        const rp = camera.position.clone().addScaledVector(fwd, 13.5);
        outroRiftPosRef.current = [rp.x, rp.y, rp.z];
      }

      // Rift rips open in front of camera (0..0.38), softly pulls camera into rift (0.25..0.88), closes cleanly!
      outroRiftOpenRef.current =
        outroFrac < 0.72
          ? THREE.MathUtils.smoothstep(outroFrac, 0, 0.35)
          : Math.max(0, 1 - (outroFrac - 0.72) / 0.28);

      const pullU = THREE.MathUtils.smoothstep(outroFrac, 0.22, 0.88);
      const startP = outroCamStartRef.current;
      const riftP = new THREE.Vector3(...outroRiftPosRef.current);
      camera.position.lerpVectors(startP, riftP, pullU * 0.86);
      camera.lookAt(riftP);

      // Gentle purple galaxy warp flash as camera passes through the exit rift
      if (outroFrac > 0.68 && outroFrac < 0.96) {
        riftFlashOpacity = Math.sin(((outroFrac - 0.68) / 0.28) * Math.PI) * 0.88;
      }

      // Smoothly shrink/dissolve race world assets as we return to the Jenga tower!
      skyRevealRef.current = Math.max(0, 1 - THREE.MathUtils.smoothstep(outroFrac, 0.52, 0.95));
      if (raceWorldGroupRef.current) {
        const dissolve = Math.max(0.001, 1 - THREE.MathUtils.smoothstep(outroFrac, 0.45, 0.92));
        raceWorldGroupRef.current.scale.setScalar(dissolve);
      }
    } else if (raceoff.phase === 'LOADING') {
      // Hold near Jenga tower view while waiting for every connected player to finish loading
      camera.position.set(12.5, 11.2, 12.5);
      camera.lookAt(0, 4.5, 0);
      riftFlashOpacity = 0;
    } else if (raceoff.phase === 'INTRO') {
      const iFrac = introFracRef.current;
      // Target chase pose behind the player's car on the starting grid
      const targetCar = focusCar;
      const chasePos = targetCar
        ? new THREE.Vector3(
            targetCar.x - Math.sin(targetCar.yaw) * 9.2,
            targetCar.y + 4.1,
            targetCar.z - Math.cos(targetCar.yaw) * 9.2
          )
        : new THREE.Vector3(0, 6, -12);
      const chaseLook = targetCar
        ? new THREE.Vector3(
            targetCar.x + Math.sin(targetCar.yaw) * 10,
            targetCar.y + 1.45,
            targetCar.z + Math.cos(targetCar.yaw) * 10
          )
        : new THREE.Vector3(0, 2, 10);

      if (iFrac < 0.48) {
        // STAGE 1: Sweeping panorama watching the Giant Sky Rift rip open & the 5-biome world appear!
        const u = THREE.MathUtils.smoothstep(iFrac, 0, 0.48);
        const radius = THREE.MathUtils.lerp(16, 46, u);
        const height = THREE.MathUtils.lerp(11.5, 24, u);
        const ang = THREE.MathUtils.lerp(0.75, 1.45, u);
        camera.position.set(Math.cos(ang) * radius, height, Math.sin(ang) * radius);
        camera.lookAt(0, THREE.MathUtils.lerp(4.5, 6.0, u), 0);
        introCamWarpOriginRef.current = camera.position.clone();
        introCamRiftOpenRef.current = 0;
      } else if (iFrac < 0.80) {
        // STAGE 2: Personal Rift rips open right in front of the camera -> Camera flies INTO the rift!
        if (!introCamRiftSoundRef.current) {
          introCamRiftSoundRef.current = true;
          soundEngine.playStandoffRift(true);
          const origin = introCamWarpOriginRef.current ?? camera.position.clone();
          const fwd = new THREE.Vector3(0, 5.5, 0).sub(origin).normalize();
          const rp = origin.clone().addScaledVector(fwd, 13.5);
          introCamRiftPosRef.current = [rp.x, rp.y, rp.z];
        }
        const stageU = (iFrac - 0.48) / 0.32;
        introCamRiftOpenRef.current = THREE.MathUtils.smoothstep(stageU, 0, 0.38);
        const flyU = THREE.MathUtils.smoothstep(stageU, 0.24, 1.0);
        const origin = introCamWarpOriginRef.current ?? new THREE.Vector3(10, 24, 44);
        const riftP = new THREE.Vector3(...introCamRiftPosRef.current);
        camera.position.lerpVectors(origin, riftP, flyU * 0.96);
        camera.lookAt(riftP);
        // Bright purple-white warp flash right as the camera plunges through the rift!
        if (stageU > 0.72) {
          riftFlashOpacity = THREE.MathUtils.smoothstep(stageU, 0.72, 1.0) * 0.95;
        }
      } else {
        // STAGE 3: Camera bursts out of a rift right behind the player's car & settles into 3rd-person!
        const stageU = (iFrac - 0.80) / 0.20;
        const emergeStart = chasePos.clone().add(
          new THREE.Vector3(
            targetCar ? -Math.sin(targetCar.yaw) * 14 : 0,
            6.5,
            targetCar ? -Math.cos(targetCar.yaw) * 14 : -14
          )
        );
        const settleU = THREE.MathUtils.smoothstep(stageU, 0, 1);
        camera.position.lerpVectors(emergeStart, chasePos, settleU);
        camera.lookAt(chaseLook);
        smoothCamPosRef.current.copy(camera.position);
        smoothCamLookRef.current.copy(chaseLook);
        // Show closing exit rift behind the camera + smooth warp flash fade-out
        introCamRiftPosRef.current = [emergeStart.x, emergeStart.y, emergeStart.z];
        introCamRiftOpenRef.current = Math.max(0, 1 - stageU * 1.4);
        riftFlashOpacity = Math.max(0, (1 - stageU * 2.2) * 0.95);
      }
    } else if (!isDriving && spectatorMode === 'BIRDS_EYE' && focusCar) {
      // High sweeping Bird's-Eye Aerial Overview following the race leaders!
      const targetPos = new THREE.Vector3(focusCar.x - 18, focusCar.y + 68, focusCar.z - 28);
      const targetLook = new THREE.Vector3(focusCar.x, focusCar.y + 1, focusCar.z);
      smoothCamPosRef.current.lerp(targetPos, Math.min(1, dt * 4.5));
      smoothCamLookRef.current.lerp(targetLook, Math.min(1, dt * 6));
      camera.position.copy(smoothCamPosRef.current);
      camera.lookAt(smoothCamLookRef.current);
    } else if (focusCar) {
      // Crisp 3rd-Person Chase Camera with speed FOV boost & corner anticipation
      const chaseDist = 9.2 + (focusCar.boostTimer > 0 ? 1.4 : 0);
      const chaseHeight = 4.1;
      const desiredPos = new THREE.Vector3(
        focusCar.x - Math.sin(focusCar.yaw) * chaseDist,
        focusCar.y + chaseHeight,
        focusCar.z - Math.cos(focusCar.yaw) * chaseDist
      );
      const desiredLook = new THREE.Vector3(
        focusCar.x + Math.sin(focusCar.yaw) * 10,
        focusCar.y + 1.45,
        focusCar.z + Math.cos(focusCar.yaw) * 10
      );
      smoothCamPosRef.current.lerp(desiredPos, Math.min(1, dt * 8.5));
      smoothCamLookRef.current.lerp(desiredLook, Math.min(1, dt * 11));
      camera.position.copy(smoothCamPosRef.current);
      camera.lookAt(smoothCamLookRef.current);

      if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
        const pCam = camera as THREE.PerspectiveCamera;
        const targetFov = 54 + Math.min(14, (Math.abs(focusCar.speed) / 37.5) * 11) + (focusCar.boostTimer > 0 ? 6 : 0);
        pCam.fov = THREE.MathUtils.lerp(pCam.fov, targetFov, Math.min(1, dt * 6));
        pCam.updateProjectionMatrix();
      }
    }

    // 5. Emit HUD Snapshot at ~15 Hz
    if (now - lastHudEmitRef.current >= 66) {
      lastHudEmitRef.current = now;
      const { minX, maxX, minZ, maxZ } = world.bounds;
      const span = Math.max(1, maxX - minX, maxZ - minZ);
      const padX = (span - (maxX - minX)) * 0.5;
      const padZ = (span - (maxZ - minZ)) * 0.5;

      const racersHud: RaceoffRacerHudInfo[] = sortedRacers.map((c, idx) => ({
        playerId: c.playerId,
        name: c.name,
        color: c.color,
        isBot: c.isBot,
        positionRank: idx + 1,
        lap: Math.min(RACEOFF_TOTAL_LAPS, c.lap),
        progress: c.progress,
        speedKmh: Math.round(Math.abs(c.speed) * 6.4),
        finished: c.finished,
        mapX: (c.x - minX + padX) / span,
        mapZ: (c.z - minZ + padZ) / span,
      }));

      const myRankIdx = myPlayerId ? racersHud.findIndex((r) => r.playerId === myPlayerId) : -1;
      const cdSec =
        raceoff.phase === 'COUNTDOWN'
          ? Math.max(0, Math.ceil(((raceoff.countdownStartedAt ?? now) + RACEOFF_COUNTDOWN_MS - now) / 1000))
          : 0;
      const remSec =
        raceoff.phase === 'RACING'
          ? Math.max(0, Math.ceil(((raceoff.raceStartedAt ?? now) + RACEOFF_MAX_DURATION_MS - now) / 1000))
          : Math.ceil(RACEOFF_MAX_DURATION_MS / 1000);

      onHudUpdate({
        raceoffId: raceoff.id,
        phase: raceoff.phase,
        isParticipant: isDriving,
        myPlayerId,
        myRank: myRankIdx >= 0 ? myRankIdx + 1 : 1,
        myLap: Math.min(RACEOFF_TOTAL_LAPS, focusCar?.lap ?? 1),
        totalLaps: RACEOFF_TOTAL_LAPS,
        speedKmh: displaySpeedKmh,
        gear: displayGear,
        rpmNorm: displayRpm,
        driftCharge: focusCar?.driftCharge ?? 0,
        wrongWay: Boolean(focusCar?.wrongWay),
        countdownSec: cdSec,
        raceRemainingSec: remSec,
        readyPlayerIds: raceoff.readyPlayerIds,
        racers: racersHud,
        winnerName: raceoff.winnerName,
        reason: raceoff.reason,
        spectatorMode,
        spectatorTargetId: activeSpecTarget?.playerId ?? null,
        riftFlashOpacity,
        trackPreviewPts: world.minimapPoints,
      });
    }
  });

  // Start/Finish Gantry Lights Color based on Countdown
  const nowCheck = Date.now();
  const cdSecVisual =
    raceoff.phase === 'COUNTDOWN'
      ? Math.max(0, Math.ceil(((raceoff.countdownStartedAt ?? nowCheck) + RACEOFF_COUNTDOWN_MS - nowCheck) / 1000))
      : raceoff.phase === 'RACING'
        ? 0
        : 3;

  return (
    <>
      {/* Scene Background & Atmospheric Fog (must be direct children of Scene, NOT inside a Group!) */}
      <color attach="background" args={['#56b2f5']} />
      <fog attach="fog" args={['#9fd5fa', 190, 720]} />

      {/* Full 3D Sunlit Sky Dome with Sun Disc, Drifting Clouds & Rift Reveal */}
      <RaceSkyDome3D skyRevealRef={skyRevealRef} />

      {/* Bright Sun Directional Light with Shadow Mapping */}
      <ambientLight intensity={0.7} color="#fff7ed" />
      <hemisphereLight args={['#a5d8ff', '#44553c', 0.72]} />
      <directionalLight
        position={[110, 145, 85]}
        intensity={2.2}
        color="#fff6e0"
        castShadow
        shadow-mapSize={[gfx.shadowMapSize, gfx.shadowMapSize]}
        shadow-camera-near={10}
        shadow-camera-far={520}
        shadow-camera-left={-190}
        shadow-camera-right={190}
        shadow-camera-top={190}
        shadow-camera-bottom={-190}
        shadow-bias={-0.0005}
      />

      {/* Giant Sky Rift ripping open the background behind the Jenga tower during Intro! */}
      <CosmicPortalRift3D
        position={[-18, 28, -55]}
        scale={13.5}
        openProgressRef={skyRiftOpenRef}
        lookAtCamera={true}
      />

      {/* Personal Camera Portal Rift during Intro (fly into rift -> emerge behind car!) */}
      {(raceoff.phase === 'INTRO' || raceoff.phase === 'COUNTDOWN') && (
        <CosmicPortalRift3D
          positionRef={introCamRiftPosRef}
          scale={2.1}
          openProgressRef={introCamRiftOpenRef}
          lookAtCamera={true}
        />
      )}

      {/* Personal Exit Rift that opens right in front of the camera during Outro! */}
      {raceoff.phase === 'OUTRO' && (
        <CosmicPortalRift3D
          positionRef={outroRiftPosRef}
          scale={1.9}
          openProgressRef={outroRiftOpenRef}
          lookAtCamera={true}
        />
      )}

      {/* Saved Jenga Tower Blocks Morphing Directly Into the Start/Finish Jenga Track Deck & Back! */}
      <TransformingTowerBlocks
        savedBlocks={raceoff.savedBlocks}
        deckTargets={world.jengaDeckBlocks}
        phase={raceoff.phase}
        introFracRef={introFracRef}
        outroFracRef={outroFracRef}
      />

      {/* Entire Procedural Jenga Block Track + Walls + Dynamic Raised Terrain + 5 Biomes + Cars */}
      <group ref={raceWorldGroupRef}>
        {/* Distant Horizon Base Skirt */}
        <mesh position={[0, -6.5, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[920, 48]} />
          <meshStandardMaterial color="#2f5d32" roughness={0.96} />
        </mesh>

        {/* Dynamic Continuous Raised Terrain Heightfield (hugs every track hill so ZERO decorations float!) */}
        <mesh geometry={world.terrainGeometry} receiveShadow>
          <meshPhysicalMaterial
            vertexColors
            normalMap={textures.asphaltNormalMap}
            normalScale={new THREE.Vector2(0.45, 0.45)}
            roughness={0.86}
            metalness={0.02}
          />
        </mesh>

        {/* Solid Timber Roadbed Backing & Embankment Deck Under the Jenga Blocks */}
        <mesh geometry={world.roadGeometry} position={[0, -0.14, 0]} receiveShadow>
          <meshStandardMaterial color="#573922" roughness={0.85} side={THREE.DoubleSide} />
        </mesh>
        <mesh geometry={world.roadBedGeometry} castShadow receiveShadow>
          <meshStandardMaterial color="#4a311e" roughness={0.88} side={THREE.DoubleSide} />
        </mesh>

        {/* Spawned Extra 3D Jenga Block Deck (Covering the Whole Track) + 2-Tier Jenga Track Walls! */}
        <JengaTrackInstances
          deckBlocks={world.jengaDeckBlocks.slice(raceoff.savedBlocks.length)}
          wallBlocks={world.jengaWallBlocks}
        />

        {/* Emissive HDR Corner Guide Chevrons mounted atop outer Jenga Track Walls */}
        {world.cornerChevrons.map((ch: CornerChevronProp, idx: number) => (
          <group key={`chev-${idx}`} position={ch.position} quaternion={ch.quaternion}>
            <mesh castShadow>
              <boxGeometry args={[0.35, 1.35, 2.4]} />
              <meshPhysicalMaterial color="#18181b" roughness={0.28} metalness={0.65} clearcoat={0.8} />
            </mesh>
            <mesh position={[0, 0, 0]}>
              <boxGeometry args={[0.42, 0.55, 1.75]} />
              <meshBasicMaterial color={ch.color} toneMapped={false} />
            </mesh>
          </group>
        ))}

        {/* Volumetric Golden Sun God-Rays & Ambient Biome GPU Particles */}
        <VolumetricSunShafts3D world={world} />
        <RaceAmbientGpuParticles world={world} />

        {/* Checkered Start / Finish Line, Mirror-Lacquer Podium Strip & HDR Gantry Arch */}
        <group
          position={[startSample.pos.x, startSample.pos.y + 0.51, startSample.pos.z]}
          rotation={[0, startSample.yaw, 0]}
        >
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[world.roadWidth - 0.2, 4.6]} />
            <meshPhysicalMaterial
              map={textures.checkeredMap}
              roughness={0.24}
              clearcoat={0.92}
              clearcoatRoughness={0.12}
            />
          </mesh>
          {/* Planar-Reflective Championship Start Grid Lacquer Strip */}
          {gfx.planarReflections && (
            <mesh position={[0, -0.01, -9.5]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[world.roadWidth - 1.2, 13.5]} />
              <MeshReflectorMaterial
                mirror={0.34}
                blur={[0, 0]}
                resolution={256}
                mixBlur={0}
                mixStrength={0.42}
                depthScale={0}
                color="#b88954"
                roughness={0.16}
                metalness={0.18}
              />
            </mesh>
          )}
          {/* Left & Right Gantry Towers */}
          <mesh position={[-world.roadWidth * 0.5 - 1.1, 4.8, 0]} castShadow>
            <boxGeometry args={[1.1, 9.6, 1.4]} />
            <meshPhysicalMaterial color="#1f2937" metalness={0.75} roughness={0.25} clearcoat={0.8} />
          </mesh>
          <mesh position={[world.roadWidth * 0.5 + 1.1, 4.8, 0]} castShadow>
            <boxGeometry args={[1.1, 9.6, 1.4]} />
            <meshPhysicalMaterial color="#1f2937" metalness={0.75} roughness={0.25} clearcoat={0.8} />
          </mesh>
          {/* Overhead Banner Beam */}
          <mesh position={[0, 9.1, 0]} castShadow>
            <boxGeometry args={[world.roadWidth + 3.4, 1.65, 1.5]} />
            <meshPhysicalMaterial color="#111827" metalness={0.65} roughness={0.22} clearcoat={0.9} />
          </mesh>
          {/* Glowing Neon Trim Strip */}
          <mesh position={[0, 9.96, 0]}>
            <boxGeometry args={[world.roadWidth + 3.5, 0.22, 1.58]} />
            <meshBasicMaterial color={[2.5, 0.85, 3.0]} toneMapped={false} />
          </mesh>
          {/* 3 Mario Kart Style Countdown Signal Lamps */}
          {[-3.2, 0, 3.2].map((lx, idx) => {
            const isGo = raceoff.phase === 'RACING';
            const isLitRed = raceoff.phase === 'COUNTDOWN' && cdSecVisual <= 3 - idx && cdSecVisual > 0;
            return (
              <mesh key={idx} position={[lx, 8.95, 0.8]}>
                <sphereGeometry args={[0.52, 14, 12]} />
                <meshBasicMaterial
                  color={isGo ? [0.4, 3.2, 0.8] : isLitRed ? [3.4, 0.35, 0.3] : '#27272a'}
                  toneMapped={false}
                />
              </mesh>
            );
          })}
        </group>

        {/* 5 Biome Terrain Islands */}
        {world.biomePatches.map((patch, idx) => (
          <mesh key={`patch-${idx}`} position={patch.center} receiveShadow>
            <cylinderGeometry args={[patch.radius * 0.82, patch.radius, patch.height, 14]} />
            <meshStandardMaterial color={patch.color} roughness={0.92} />
          </mesh>
        ))}

        {/* Beach Biome Planar-Reflective Turquoise Ocean Cove */}
        <mesh position={world.beachWaterCenter} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[world.beachWaterRadius, 36]} />
          {gfx.planarReflections ? (
            <MeshReflectorMaterial
              mirror={0.52}
              blur={[0, 0]}
              resolution={256}
              mixBlur={0}
              mixStrength={0.65}
              depthScale={0}
              color="#0ea5e9"
              roughness={0.08}
              metalness={0.35}
            />
          ) : (
            <meshPhysicalMaterial
              color="#0284c7"
              roughness={0.08}
              metalness={0.28}
              clearcoat={1.0}
              envMapIntensity={1.6}
            />
          )}
        </mesh>

        {/* City Biome Planar-Reflective Neon Plaza */}
        <mesh
          position={world.cityPlazaCenter}
          rotation={[-Math.PI / 2, 0, world.cityPlazaYaw]}
          receiveShadow
        >
          <planeGeometry args={[42, 68]} />
          {gfx.planarReflections ? (
            <MeshReflectorMaterial
              mirror={0.48}
              blur={[0, 0]}
              resolution={256}
              mixBlur={0}
              mixStrength={0.7}
              depthScale={0}
              color="#1e293b"
              roughness={0.14}
              metalness={0.42}
            />
          ) : (
            <meshPhysicalMaterial color="#1e293b" roughness={0.15} clearcoat={0.9} />
          )}
        </mesh>

        {/* Forest, Taiga, Savannah & Beach Palm Trees */}
        {world.trees.map((tree, idx) => (
          <BiomeTreeMesh key={`tree-${idx}`} tree={tree} textures={textures} />
        ))}

        {/* City Skyscrapers with Neon Lights & Signs */}
        {world.buildings.map((b, idx) => (
          <CitySkyscraperMesh key={`bldg-${idx}`} b={b} textures={textures} />
        ))}

        {/* Biome Boulders & Rocks */}
        {world.rocks.map((rk, idx) => (
          <mesh
            key={`rock-${idx}`}
            position={rk.position}
            rotation={[0, rk.rotationY, 0]}
            scale={rk.scale}
            castShadow
            receiveShadow
          >
            <dodecahedronGeometry args={[1, 0]} />
            <meshStandardMaterial color={rk.color} roughness={0.92} />
          </mesh>
        ))}

        {/* 3D PBR Race Cars for All Players */}
        {raceoff.racers.map((racer) => (
          <RaceCarMesh
            key={racer.playerId}
            racer={racer}
            simMapRef={simMapRef}
            isLocalDriver={Boolean(myPlayerId && racer.playerId === myPlayerId && !racer.isBot)}
          />
        ))}
      </group>
    </>
  );
}
