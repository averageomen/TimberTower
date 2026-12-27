import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/**
 * Volumetric Light Shaft (God-Rays) descending from the overhead studio lamp onto the Jenga tower.
 * Uses a custom GLSL Fresnel + depth-fade + subtle noise-shimmer volumetric shader.
 */
export function VolumetricLightBeam({ enabled = true }: { enabled?: boolean }) {
  const matRef = useRef<THREE.ShaderMaterial | null>(null);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#ffdfaa') },
      uIntensity: { value: 0.14 },
    }),
    []
  );

  useFrame(({ clock }) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = clock.elapsedTime;
    }
  });

  if (!enabled) return null;

  return (
    <group position={[0, 0, 0]}>
      {/* Overhead HDR Emissive Studio Lamp Filament (blooms softly in HDR) */}
      <mesh position={[0, 26.8, 0]}>
        <sphereGeometry args={[0.95, 20, 16]} />
        <meshBasicMaterial color={[2.4, 1.95, 1.35]} toneMapped={false} />
      </mesh>
      <mesh position={[0, 27.4, 0]}>
        <coneGeometry args={[2.3, 1.25, 28, 1, true]} />
        <meshStandardMaterial
          color="#231812"
          roughness={0.4}
          metalness={0.7}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Soft Volumetric Light Shaft Cone */}
      <mesh position={[0, 13.5, 0]} renderOrder={2}>
        <cylinderGeometry args={[1.6, 12.2, 26.5, 40, 1, true]} />
        <shaderMaterial
          ref={matRef}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          vertexShader={`
            varying vec2 vUv;
            varying vec3 vNormalWorld;
            varying vec3 vViewDir;
            void main() {
              vUv = uv;
              vec4 worldPos = modelMatrix * vec4(position, 1.0);
              vNormalWorld = normalize(mat3(modelMatrix) * normal);
              vViewDir = normalize(cameraPosition - worldPos.xyz);
              gl_Position = projectionMatrix * viewMatrix * worldPos;
            }
          `}
          fragmentShader={`
            uniform float uTime;
            uniform vec3 uColor;
            uniform float uIntensity;
            varying vec2 vUv;
            varying vec3 vNormalWorld;
            varying vec3 vViewDir;
            void main() {
              // Soft Fresnel edge fade so cone silhouette never looks hard
              float ndotv = abs(dot(normalize(vNormalWorld), normalize(vViewDir)));
              float edgeFade = pow(ndotv, 2.1);

              // Smooth vertical fade: bright near lamp, softly dissipating toward table
              float topFade = smoothstep(1.0, 0.84, vUv.y);
              float bottomFade = smoothstep(0.0, 0.32, vUv.y);
              float heightAtten = mix(0.28, 1.0, vUv.y) * topFade * bottomFade;

              // Subtle volumetric ray streaks rotating very slowly
              float streak = 0.82 + 0.18 * sin(vUv.x * 37.699 + uTime * 0.25) * cos(vUv.y * 6.0 - uTime * 0.18);

              float alpha = edgeFade * heightAtten * streak * uIntensity;
              gl_FragColor = vec4(uColor * alpha * 1.35, alpha);
            }
          `}
        />
      </mesh>
    </group>
  );
}

/**
 * 100% GPU-driven ambient dust motes & warm sunlit sparkles floating through the volumetric beam.
 * All animation, buoyancy wrap, and twinkle run in the vertex/fragment shaders (zero CPU loop).
 */
export function GpuAmbientParticles({
  enabled = true,
  count = 480,
}: {
  enabled?: boolean;
  count?: number;
}) {
  const matRef = useRef<THREE.ShaderMaterial | null>(null);

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4); // [phase, speed, size, warmTint]

    let s = 133791;
    const rng = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      // Distribute inside a wide cylinder around the tower & volumetric cone
      const angle = rng() * Math.PI * 2;
      const radius = 1.6 + Math.pow(rng(), 0.72) * 14.5;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = 0.4 + rng() * 21.0;
      positions[i * 3 + 2] = Math.sin(angle) * radius;

      seeds[i * 4] = rng() * Math.PI * 2; // phase
      seeds[i * 4 + 1] = 0.12 + rng() * 0.35; // vertical drift speed
      seeds[i * 4 + 2] = 0.55 + rng() * 1.45; // size multiplier
      seeds[i * 4 + 3] = rng(); // color warmth mix
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    return geo;
  }, [count]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio, 2) : 1 },
    }),
    []
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useFrame(({ clock }) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = clock.elapsedTime;
    }
  });

  if (!enabled) return null;

  return (
    <points geometry={geometry} frustumCulled={false} renderOrder={3}>
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        vertexShader={`
          attribute vec4 aSeed;
          uniform float uTime;
          uniform float uPixelRatio;
          varying float vAlpha;
          varying float vWarmth;
          void main() {
            vec3 pos = position;
            float phase = aSeed.x;
            float speed = aSeed.y;
            float sizeMul = aSeed.z;
            vWarmth = aSeed.w;

            // GPU buoyancy + gentle swirling thermal currents
            pos.y = mod(pos.y + uTime * speed, 21.5) + 0.35;
            pos.x += sin(uTime * 0.42 + phase + pos.y * 0.25) * 0.45;
            pos.z += cos(uTime * 0.36 + phase * 1.3 + pos.y * 0.22) * 0.45;

            // Brighter inside the central volumetric light shaft
            float radialDist = length(pos.xz);
            float beamBoost = smoothstep(15.0, 2.2, radialDist);
            float twinkle = 0.55 + 0.45 * sin(uTime * (1.4 + speed * 2.0) + phase);
            float edgeY = smoothstep(0.35, 2.2, pos.y) * smoothstep(21.8, 18.0, pos.y);
            vAlpha = (0.18 + 0.55 * beamBoost) * twinkle * edgeY;

            vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
            gl_PointSize = clamp((24.0 * sizeMul * uPixelRatio) / max(1.0, -mvPosition.z), 1.5, 11.0);
            gl_Position = projectionMatrix * mvPosition;
          }
        `}
        fragmentShader={`
          varying float vAlpha;
          varying float vWarmth;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            if (d > 0.5) discard;
            // Soft alpha-mapped radial bokeh sprite
            float sprite = smoothstep(0.5, 0.06, d);
            vec3 col = mix(vec3(1.0, 0.92, 0.76), vec3(1.0, 0.72, 0.35), vWarmth);
            float a = sprite * sprite * vAlpha * 0.65;
            gl_FragColor = vec4(col * (1.0 + vWarmth * 0.35), a);
          }
        `}
      />
    </points>
  );
}

const CameraMotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uVelocity: { value: new THREE.Vector2(0, 0) },
    uStrength: { value: 0.75 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uVelocity;
    uniform float uStrength;
    varying vec2 vUv;

    void main() {
      vec2 vel = uVelocity * uStrength;
      float speed = length(vel);
      if (speed < 0.0004) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }
      // Clamp max blur streak so UI & blocks stay readable even on rapid flicks
      vec2 clampedVel = vel * min(1.0, 0.022 / speed);
      vec4 sum = texture2D(tDiffuse, vUv) * 0.28;
      sum += texture2D(tDiffuse, clamp(vUv + clampedVel * 0.25, 0.001, 0.999)) * 0.20;
      sum += texture2D(tDiffuse, clamp(vUv - clampedVel * 0.25, 0.001, 0.999)) * 0.20;
      sum += texture2D(tDiffuse, clamp(vUv + clampedVel * 0.60, 0.001, 0.999)) * 0.11;
      sum += texture2D(tDiffuse, clamp(vUv - clampedVel * 0.60, 0.001, 0.999)) * 0.11;
      sum += texture2D(tDiffuse, clamp(vUv + clampedVel * 1.00, 0.001, 0.999)) * 0.05;
      sum += texture2D(tDiffuse, clamp(vUv - clampedVel * 1.00, 0.001, 0.999)) * 0.05;
      gl_FragColor = sum;
    }
  `,
};

/**
 * Full HDR Post-Processing Pipeline:
 * - HalfFloat HDR render target (with stencilBuffer: true so Standoff X-ray stencil works intact!)
 * - UnrealBloomPass (true HDR Bloom on emissive highlights > 0.92)
 * - Camera-velocity directional Motion Blur ShaderPass
 * - OutputPass (ACES Filmic tone mapping + sRGB conversion)
 */
export function PostProcessingPipeline({
  hdrBloom,
  motionBlur,
}: {
  hdrBloom: boolean;
  motionBlur: boolean;
}) {
  const { gl, scene, camera, size } = useThree();
  const enabled = hdrBloom || motionBlur;

  const composerBundle = useMemo(() => {
    if (!enabled) return null;
    const width = Math.max(1, size.width);
    const height = Math.max(1, size.height);
    const dpr = gl.getPixelRatio();

    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(width * dpr)),
      Math.max(1, Math.floor(height * dpr)),
      {
        type: THREE.HalfFloatType,
        stencilBuffer: true,
        depthBuffer: true,
        samples: 0,
      }
    );

    const composer = new EffectComposer(gl, rt);
    composer.setPixelRatio(dpr);
    composer.setSize(width, height);

    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    let bloomPass: UnrealBloomPass | null = null;
    if (hdrBloom) {
      // Half-res bloom target gives identical soft HDR glow at 4x lower fill cost on Windows ANGLE
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
        0.36,
        0.52,
        0.92
      );
      composer.addPass(bloomPass);
    }

    let motionBlurPass: ShaderPass | null = null;
    if (motionBlur) {
      motionBlurPass = new ShaderPass(CameraMotionBlurShader);
      composer.addPass(motionBlurPass);
    }

    const outputPass = new OutputPass();
    composer.addPass(outputPass);

    return { composer, rt, renderPass, bloomPass, motionBlurPass };
  }, [enabled, hdrBloom, motionBlur, gl, scene, camera]);

  useEffect(() => {
    if (!composerBundle) return;
    const width = Math.max(1, size.width);
    const height = Math.max(1, size.height);
    composerBundle.composer.setPixelRatio(gl.getPixelRatio());
    composerBundle.composer.setSize(width, height);
    if (composerBundle.bloomPass) {
      composerBundle.bloomPass.resolution.set(
        Math.max(1, Math.floor(width * 0.5)),
        Math.max(1, Math.floor(height * 0.5))
      );
    }
  }, [composerBundle, size.width, size.height, gl]);

  useEffect(() => {
    return () => {
      if (composerBundle) {
        composerBundle.composer.dispose();
        composerBundle.rt.dispose();
      }
    };
  }, [composerBundle]);

  const prevDirRef = useRef(new THREE.Vector3(0, 0, -1));
  const prevPosRef = useRef(new THREE.Vector3());
  const smoothVelRef = useRef(new THREE.Vector2(0, 0));
  const curDir = useMemo(() => new THREE.Vector3(), []);
  const camRight = useMemo(() => new THREE.Vector3(), []);
  const camUp = useMemo(() => new THREE.Vector3(), []);
  const deltaDir = useMemo(() => new THREE.Vector3(), []);
  const initializedRef = useRef(false);

  // Priority 1 takes over rendering cleanly when post-processing is active
  useFrame((_, rawDelta) => {
    if (!composerBundle) return;
    const dt = Math.max(0.004, Math.min(rawDelta, 0.05));

    if (composerBundle.motionBlurPass) {
      camera.getWorldDirection(curDir);
      camRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
      camUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();

      if (!initializedRef.current) {
        prevDirRef.current.copy(curDir);
        prevPosRef.current.copy(camera.position);
        initializedRef.current = true;
      }

      deltaDir.copy(curDir).sub(prevDirRef.current);
      const posDelta = camera.position.clone().sub(prevPosRef.current);
      const vx =
        (deltaDir.dot(camRight) * 1.15 + posDelta.dot(camRight) * 0.045) / (dt * 60);
      const vy =
        (deltaDir.dot(camUp) * 1.15 + posDelta.dot(camUp) * 0.045) / (dt * 60);

      smoothVelRef.current.lerp(new THREE.Vector2(vx, vy), 0.42);
      composerBundle.motionBlurPass.uniforms.uVelocity.value.copy(smoothVelRef.current);

      prevDirRef.current.copy(curDir);
      prevPosRef.current.copy(camera.position);
    }

    composerBundle.renderPass.camera = camera;
    composerBundle.composer.render(dt);
  }, enabled ? 1 : 0);

  return null;
}

/**
 * Reusable 100% GPU GLSL Particle Emitter for Abilities (embers, frost shards, divine motes,
 * arcane mist, oil glints, lightning sparks). Outputs HDR colors so UnrealBloomPass blooms them!
 */
export function GpuAbilityParticles({
  count = 48,
  bounds = [2.2, 1.4, 5.2] as [number, number, number],
  position = [0, 0, 0] as [number, number, number],
  colorA = '#fde047',
  colorB = '#f97316',
  speed = 1.0,
  size = 22,
  hdrBoost = 1.65,
  mode = 'RISE' as 'RISE' | 'SWIRL' | 'RAIN',
  seedOffset = 1,
}: {
  count?: number;
  bounds?: [number, number, number];
  position?: [number, number, number];
  colorA?: string;
  colorB?: string;
  speed?: number;
  size?: number;
  hdrBoost?: number;
  mode?: 'RISE' | 'SWIRL' | 'RAIN';
  seedOffset?: number;
}) {
  const matRef = useRef<THREE.ShaderMaterial | null>(null);
  const bx = bounds[0];
  const by = bounds[1];
  const bz = bounds[2];

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);
    let s = (7919 * seedOffset + 104729) >>> 0;
    const rng = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rng() - 0.5) * bx;
      positions[i * 3 + 1] = (rng() - 0.5) * by;
      positions[i * 3 + 2] = (rng() - 0.5) * bz;
      seeds[i * 4] = rng() * Math.PI * 2;
      seeds[i * 4 + 1] = 0.45 + rng() * 0.95;
      seeds[i * 4 + 2] = 0.55 + rng() * 1.15;
      seeds[i * 4 + 3] = rng();
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    return geo;
  }, [count, bx, by, bz, seedOffset]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uSpeed: { value: speed },
      uSize: { value: size },
      uHdrBoost: { value: hdrBoost },
      uHeight: { value: Math.max(0.5, by) },
      uMode: { value: mode === 'SWIRL' ? 1 : mode === 'RAIN' ? 2 : 0 },
      uPixelRatio: { value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio, 2) : 1 },
    }),
    [colorA, colorB, speed, size, hdrBoost, by, mode]
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useFrame(({ clock }) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = clock.elapsedTime;
    }
  });

  return (
    <points geometry={geometry} position={position} frustumCulled={false} raycast={() => null}>
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
        vertexShader={`
          attribute vec4 aSeed;
          uniform float uTime;
          uniform float uSpeed;
          uniform float uSize;
          uniform float uHeight;
          uniform float uMode;
          uniform float uPixelRatio;
          varying float vAlpha;
          varying float vMix;
          void main() {
            vec3 pos = position;
            float phase = aSeed.x;
            float spd = aSeed.y * uSpeed;
            float sz = aSeed.z;
            vMix = aSeed.w;
            float halfH = uHeight * 0.5;

            if (uMode < 0.5) {
              // RISE (embers, divine motes, frost mist)
              float frac = fract((pos.y + halfH) / uHeight + uTime * spd * 0.42);
              pos.y = frac * uHeight - halfH;
              pos.x += sin(uTime * 2.1 + phase + frac * 5.0) * 0.14;
              pos.z += cos(uTime * 1.9 + phase * 1.3 + frac * 5.0) * 0.14;
              vAlpha = sin(frac * 3.14159265);
            } else if (uMode < 1.5) {
              // SWIRL (arcane vortex, divine shield, holograms)
              float a = uTime * spd * 1.15 + phase;
              float r = length(pos.xz);
              pos.x = cos(a) * r;
              pos.z = sin(a) * r;
              pos.y += sin(uTime * 1.6 + phase) * 0.22;
              vAlpha = 0.55 + 0.45 * sin(uTime * 3.2 + phase);
            } else {
              // RAIN (falling oil droplets / celestial sparks)
              float frac = fract(1.0 - ((pos.y + halfH) / uHeight) + uTime * spd * 0.48);
              pos.y = (1.0 - frac) * uHeight - halfH;
              vAlpha = sin(frac * 3.14159265);
            }

            vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
            gl_PointSize = clamp((uSize * sz * uPixelRatio) / max(1.0, -mvPosition.z), 2.0, 14.0);
            gl_Position = projectionMatrix * mvPosition;
          }
        `}
        fragmentShader={`
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          uniform float uHdrBoost;
          varying float vAlpha;
          varying float vMix;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            if (d > 0.5) discard;
            float core = smoothstep(0.5, 0.04, d);
            vec3 col = mix(uColorA, uColorB, vMix) * uHdrBoost;
            gl_FragColor = vec4(col, core * core * vAlpha * 0.92);
          }
        `}
      />
    </points>
  );
}

/**
 * Reusable GLSL Volumetric Light Shaft / Energy Column for Abilities
 * (The Rapture, Divine Ascension, Divine Protection, Karate Blast-Zone KO, Mirage Hell).
 */
export function VolumetricAbilityShaft({
  topRadius = 1.2,
  bottomRadius = 2.4,
  height = 18,
  color = '#fef08a',
  intensity = 0.42,
  hdrBoost = 1.85,
  position = [0, 0, 0] as [number, number, number],
  streakCount = 10,
  speed = 0.7,
}: {
  topRadius?: number;
  bottomRadius?: number;
  height?: number;
  color?: string;
  intensity?: number;
  hdrBoost?: number;
  position?: [number, number, number];
  streakCount?: number;
  speed?: number;
}) {
  const matRef = useRef<THREE.ShaderMaterial | null>(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uIntensity: { value: intensity },
      uHdrBoost: { value: hdrBoost },
      uStreaks: { value: streakCount * Math.PI * 2 },
      uSpeed: { value: speed },
    }),
    [color, intensity, hdrBoost, streakCount, speed]
  );

  useFrame(({ clock }) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = clock.elapsedTime;
    }
  });

  return (
    <mesh position={position} raycast={() => null}>
      <cylinderGeometry args={[topRadius, bottomRadius, height, 32, 1, true]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        side={THREE.DoubleSide}
        toneMapped={false}
        vertexShader={`
          varying vec2 vUv;
          varying vec3 vNormalWorld;
          varying vec3 vViewDir;
          void main() {
            vUv = uv;
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vNormalWorld = normalize(mat3(modelMatrix) * normal);
            vViewDir = normalize(cameraPosition - worldPos.xyz);
            gl_Position = projectionMatrix * viewMatrix * worldPos;
          }
        `}
        fragmentShader={`
          uniform float uTime;
          uniform vec3 uColor;
          uniform float uIntensity;
          uniform float uHdrBoost;
          uniform float uStreaks;
          uniform float uSpeed;
          varying vec2 vUv;
          varying vec3 vNormalWorld;
          varying vec3 vViewDir;
          void main() {
            float ndotv = abs(dot(normalize(vNormalWorld), normalize(vViewDir)));
            float fresnel = pow(ndotv, 1.65);
            float vFade = smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
            float rays = 0.72 + 0.28 * sin(vUv.x * uStreaks + uTime * uSpeed) * cos(vUv.y * 8.0 - uTime * uSpeed * 1.4);
            float a = fresnel * vFade * rays * uIntensity;
            gl_FragColor = vec4(uColor * uHdrBoost * a, a);
          }
        `}
      />
    </mesh>
  );
}

/**
 * Dense Volumetric Fog Shroud with animated swirling fBM-style noise & soft Fresnel edges.
 * Conceals the tower completely in the core while fading softly at silhouette & top/bottom edges
 * (no hard cylinder or clay-sphere look!). Used by Smoke Screen & Mirage Hell.
 */
export function VolumetricFogShroud({
  topRadius = 3.6,
  bottomRadius = 4.2,
  height = 8,
  position = [0, 4, 0] as [number, number, number],
  colorDeep = '#1f2930',
  colorLit = '#64748b',
  colorRim = '#94a3b8',
  opacity = 0.96,
  speed = 0.45,
  emissiveBoost = 0.15,
}: {
  topRadius?: number;
  bottomRadius?: number;
  height?: number;
  position?: [number, number, number];
  colorDeep?: string;
  colorLit?: string;
  colorRim?: string;
  opacity?: number;
  speed?: number;
  emissiveBoost?: number;
}) {
  const matRef = useRef<THREE.ShaderMaterial | null>(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uColorDeep: { value: new THREE.Color(colorDeep) },
      uColorLit: { value: new THREE.Color(colorLit) },
      uColorRim: { value: new THREE.Color(colorRim) },
      uOpacity: { value: opacity },
      uSpeed: { value: speed },
      uEmissiveBoost: { value: emissiveBoost },
    }),
    [colorDeep, colorLit, colorRim, opacity, speed, emissiveBoost]
  );

  useFrame(({ clock }) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = clock.elapsedTime;
      matRef.current.uniforms.uOpacity.value = opacity;
    }
  });

  return (
    <mesh position={position} raycast={() => null}>
      {/* openEnded=true so there is never a hard flat circular disc lid cutting across the tower */}
      <cylinderGeometry args={[topRadius, bottomRadius, height, 36, 12, true]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        side={THREE.FrontSide}
        vertexShader={`
          uniform float uTime;
          uniform float uSpeed;
          varying vec2 vUv;
          varying vec3 vNormalWorld;
          varying vec3 vViewDir;
          void main() {
            vUv = uv;
            vec3 pos = position;
            // Gentle billowing surface displacement so silhouette undulates like real clouds
            float billow =
              sin(pos.y * 1.45 - uTime * uSpeed * 1.6 + pos.x * 0.9) * 0.24 +
              cos(pos.z * 1.15 + uTime * uSpeed * 1.2 - pos.y * 0.8) * 0.18;
            pos.xz += normalize(pos.xz + vec2(0.0001)) * billow;
            vec4 worldPos = modelMatrix * vec4(pos, 1.0);
            vNormalWorld = normalize(mat3(modelMatrix) * normal);
            vViewDir = normalize(cameraPosition - worldPos.xyz);
            gl_Position = projectionMatrix * viewMatrix * worldPos;
          }
        `}
        fragmentShader={`
          uniform float uTime;
          uniform vec3 uColorDeep;
          uniform vec3 uColorLit;
          uniform vec3 uColorRim;
          uniform float uOpacity;
          uniform float uSpeed;
          uniform float uEmissiveBoost;
          varying vec2 vUv;
          varying vec3 vNormalWorld;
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
              p *= 2.04;
              a *= 0.5;
            }
            return v;
          }

          void main() {
            vec2 uv1 = vec2(vUv.x * 5.0 + uTime * uSpeed * 0.22, vUv.y * 3.0 - uTime * uSpeed * 0.35);
            vec2 uv2 = vec2(vUv.x * 7.0 - uTime * uSpeed * 0.16, vUv.y * 4.0 - uTime * uSpeed * 0.22);
            float n = fbm(uv1) * 0.65 + fbm(uv2) * 0.35;

            // Solid opaque core concealing the tower completely, with soft wispy silhouette & top fade
            float ndotv = abs(dot(normalize(vNormalWorld), normalize(vViewDir)));
            float edgeSoft = smoothstep(0.03, 0.26, ndotv);
            float topSoft = smoothstep(1.0, 0.78, vUv.y + (n - 0.5) * 0.18);
            float bottomSoft = smoothstep(0.0, 0.06, vUv.y);

            // Overhead directional lighting + subtle rim scattering
            float topLit = clamp(vNormalWorld.y * 0.45 + 0.5, 0.0, 1.0);
            vec3 col = mix(uColorDeep, uColorLit, clamp(n * 0.78 + topLit * 0.3, 0.0, 1.0));
            float rim = pow(1.0 - ndotv, 2.4);
            col = mix(col, uColorRim, rim * 0.32);
            col += uColorRim * uEmissiveBoost * n;

            float alpha = clamp((0.92 + n * 0.32) * edgeSoft * topSoft * bottomSoft * uOpacity, 0.0, 1.0);
            gl_FragColor = vec4(col, alpha);
          }
        `}
      />
    </mesh>
  );
}

/**
 * Realistic Animated Inferno Flames with:
 * - Alpha-mapped sculpted billowing GLSL fire plumes (inner white-gold core + hellfire orange/magenta outer flame)
 * - Real dynamic flickering pointLight (with shadow mapping on hero blocks!) casting firelight & shadows onto the tower
 * - Rising HDR GPU embers
 */
export function InfernoFlames3D({
  blockId,
  heightOffset,
  castFireShadow = false,
  alphaMap,
}: {
  blockId: number;
  heightOffset: number;
  castFireShadow?: boolean;
  alphaMap: THREE.CanvasTexture | null;
}) {
  const lightRef = useRef<THREE.PointLight | null>(null);
  const flameMatRef = useRef<THREE.ShaderMaterial | null>(null);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSeed: { value: blockId * 1.37 },
      uAlphaMap: { value: alphaMap },
    }),
    [blockId, alphaMap]
  );

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (flameMatRef.current) {
      flameMatRef.current.uniforms.uTime.value = t;
    }
    if (lightRef.current) {
      const flicker =
        1.0 +
        Math.sin(t * 17.3 + blockId * 2.1) * 0.22 +
        Math.cos(t * 29.7 + blockId * 1.3) * 0.14;
      lightRef.current.intensity = (castFireShadow ? 11.5 : 5.5) * flicker;
    }
  });

  const plumeOffsets = useMemo(
    () => [
      { z: -1.65, x: 0.08, s: 0.95, rot: 0.2 },
      { z: -0.62, x: -0.1, s: 1.15, rot: 0.8 },
      { z: 0.55, x: 0.09, s: 1.12, rot: -0.4 },
      { z: 1.62, x: -0.06, s: 0.92, rot: 0.5 },
    ],
    []
  );

  return (
    <group position={[0, heightOffset, 0]}>
      {/* Dynamic Flickering Fire Light (casts real-time shadows onto nearby blocks & table!) */}
      <pointLight
        ref={lightRef}
        position={[0, 0.72, 0]}
        color="#ff7a29"
        intensity={castFireShadow ? 11.5 : 5.5}
        distance={9.5}
        decay={1.85}
        castShadow={castFireShadow}
        shadow-mapSize={[512, 512]}
        shadow-bias={-0.0025}
      />

      {/* Crossed Animated GLSL Alpha-Mapped Fire Plumes */}
      {plumeOffsets.map((p, idx) => (
        <group
          key={idx}
          position={[p.x, 0.42 * p.s, p.z]}
          rotation={[0, p.rot, 0]}
          scale={[0.82 * p.s, 1.05 * p.s, 0.82 * p.s]}
        >
          {[0, Math.PI / 3, (2 * Math.PI) / 3].map((angle, cardIdx) => (
            <mesh
              key={cardIdx}
              rotation={[0, angle, 0]}
              castShadow={castFireShadow && cardIdx === 0 && idx % 2 === 0}
              raycast={() => null}
            >
              <planeGeometry args={[1.05, 1.25, 4, 8]} />
              <shaderMaterial
                ref={idx === 0 && cardIdx === 0 ? flameMatRef : undefined}
                uniforms={uniforms}
                transparent
                depthWrite={false}
                side={THREE.DoubleSide}
                blending={THREE.AdditiveBlending}
                toneMapped={false}
                vertexShader={`
                  uniform float uTime;
                  uniform float uSeed;
                  varying vec2 vUv;
                  void main() {
                    vUv = uv;
                    vec3 pos = position;
                    // Animated licking fire sway stronger near the flame tip
                    float tip = smoothstep(0.0, 1.0, uv.y);
                    pos.x += sin(uTime * 11.5 + uv.y * 5.2 + uSeed) * 0.14 * tip;
                    pos.z += cos(uTime * 9.8 + uv.y * 4.5 + uSeed * 1.4) * 0.11 * tip;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
                  }
                `}
                fragmentShader={`
                  uniform float uTime;
                  uniform float uSeed;
                  uniform sampler2D uAlphaMap;
                  varying vec2 vUv;
                  void main() {
                    // Distort UVs with rising flame turbulence
                    vec2 uv = vUv;
                    float wave = sin(uv.y * 10.0 - uTime * 13.0 + uSeed) * 0.06 * uv.y;
                    uv.x = clamp(uv.x + wave, 0.01, 0.99);

                    float mask = texture2D(uAlphaMap, uv).r;
                    float flicker = 0.78 + 0.22 * sin(uTime * 18.0 - uv.y * 9.0 + uSeed);
                    float alpha = smoothstep(0.12, 0.85, mask * flicker) * smoothstep(1.0, 0.72, vUv.y);
                    if (alpha < 0.02) discard;

                    // White-yellow hot core -> blazing orange -> cursed Inferno royal fuchsia tips
                    vec3 coreCol = vec3(3.2, 2.5, 1.1);
                    vec3 midCol = vec3(2.8, 0.95, 0.25);
                    vec3 tipCol = vec3(2.1, 0.35, 2.5);
                    vec3 col = mix(coreCol, midCol, smoothstep(0.15, 0.55, vUv.y));
                    col = mix(col, tipCol, smoothstep(0.48, 0.92, vUv.y));

                    gl_FragColor = vec4(col, alpha * 0.92);
                  }
                `}
              />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/**
 * Real 3-Phase Liquid Dripping Physics for Superglue (viscous sticky strands) & Baby Oil / Diddy Party (glossy fast drips):
 *  - Phase 1: Surface-tension bead swells on the block edge & stretches a clinging liquid neck downward.
 *  - Phase 2: Teardrop detaches and accelerates under real gravity (y = -0.5 * g * t^2) with velocity stretch.
 *  - Phase 3: Splashes into an expanding glossy puddle ripple & micro-beads on impact below.
 */
export function LiquidDripPhysics3D({
  kind,
  blockId,
  width,
  height,
  length,
  dropCount = 6,
  fallDistance = 1.65,
}: {
  kind: 'SUPERGLUE' | 'BABY_OIL' | 'DIDDY_PARTY';
  blockId: number;
  width: number;
  height: number;
  length: number;
  dropCount?: number;
  fallDistance?: number;
}) {
  const dropsGroupRef = useRef<THREE.Group | null>(null);
  const necksGroupRef = useRef<THREE.Group | null>(null);
  const splashesGroupRef = useRef<THREE.Group | null>(null);

  const isGlue = kind === 'SUPERGLUE';
  const isDiddy = kind === 'DIDDY_PARTY';

  // Physical material parameters per liquid viscosity
  const liquidProps = useMemo(() => {
    if (isGlue) {
      return {
        color: '#bef264',
        emissive: '#65a30d',
        emissiveIntensity: 0.34,
        ior: 1.52,
        opacity: 0.88,
        gravity: 5.4,
        cycleMin: 2.8,
        cycleSpan: 1.8,
        hangFrac: 0.56, // High viscosity: long sticky hang & stretch before snapping
        neckMaxLen: 0.52,
        baseRadius: 0.068,
      };
    }
    if (isDiddy) {
      return {
        color: '#f0abfc',
        emissive: '#a855f7',
        emissiveIntensity: 0.72,
        ior: 1.47,
        opacity: 0.86,
        gravity: 9.8,
        cycleMin: 1.45,
        cycleSpan: 1.15,
        hangFrac: 0.34, // Low viscosity: slick fast-forming oil drops
        neckMaxLen: 0.24,
        baseRadius: 0.062,
      };
    }
    return {
      color: '#fbcfe8',
      emissive: '#f472b6',
      emissiveIntensity: 0.42,
      ior: 1.47,
      opacity: 0.84,
      gravity: 9.6,
      cycleMin: 1.6,
      cycleSpan: 1.2,
      hangFrac: 0.36,
      neckMaxLen: 0.24,
      baseRadius: 0.058,
    };
  }, [isGlue, isDiddy]);

  const seeds = useMemo(() => {
    let s = (blockId * 2654435761 + (isGlue ? 101 : isDiddy ? 303 : 202)) >>> 0;
    const rng = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const halfW = width * 0.5;
    const halfL = length * 0.5;
    return Array.from({ length: dropCount }, (_, i) => {
      const side = i % 2 === 0 ? 1 : -1;
      const alongEnd = i % 5 === 0;
      const x = alongEnd ? (rng() - 0.5) * width * 0.75 : side * (halfW - 0.02);
      const z = alongEnd ? side * (halfL - 0.03) : (rng() - 0.5) * length * 0.86;
      const cycleDur = liquidProps.cycleMin + rng() * liquidProps.cycleSpan;
      const phase = rng() * cycleDur;
      const sizeMul = 0.78 + rng() * 0.48;
      const dropDist = fallDistance * (0.72 + rng() * 0.55);
      return { x, z, cycleDur, phase, sizeMul, dropDist };
    });
  }, [blockId, width, length, dropCount, fallDistance, isGlue, isDiddy, liquidProps]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const edgeY = -height * 0.46;
    const { hangFrac, gravity, neckMaxLen, baseRadius } = liquidProps;
    const splashFracStart = 0.84;

    if (!dropsGroupRef.current || !necksGroupRef.current || !splashesGroupRef.current) return;

    for (let i = 0; i < seeds.length; i++) {
      const seed = seeds[i];
      const dropMesh = dropsGroupRef.current.children[i];
      const neckMesh = necksGroupRef.current.children[i];
      const splashMesh = splashesGroupRef.current.children[i];
      if (!dropMesh || !neckMesh || !splashMesh) continue;

      const u = ((t + seed.phase) % seed.cycleDur) / seed.cycleDur;
      const r = baseRadius * seed.sizeMul;

      if (u < hangFrac) {
        // Phase 1: Surface-tension bead swells & viscous liquid neck stretches downward
        const hu = u / hangFrac;
        const swell = Math.pow(Math.min(1, hu * 1.35), 0.75);
        const sag = Math.pow(hu, 2.2) * neckMaxLen;

        dropMesh.visible = swell > 0.05;
        dropMesh.position.set(seed.x, edgeY - sag - r * 0.5, seed.z);
        // Teardrop elongates vertically right before snapping
        const stretchY = 1.0 + Math.pow(hu, 2.4) * (isGlue ? 1.45 : 0.85);
        const pinchXZ = 1.0 / Math.sqrt(stretchY);
        dropMesh.scale.set(r * swell * pinchXZ, r * swell * stretchY, r * swell * pinchXZ);

        // Viscous clinging liquid strand connecting block edge to swelling drop
        const showNeck = hu > 0.22;
        neckMesh.visible = showNeck;
        if (showNeck) {
          const neckLen = Math.max(0.02, sag + r * 0.4);
          const neckThick = r * (isGlue ? 0.46 : 0.28) * (1.15 - hu * 0.65);
          neckMesh.position.set(seed.x, edgeY - neckLen * 0.5, seed.z);
          neckMesh.scale.set(neckThick, neckLen, neckThick);
        }

        splashMesh.visible = false;
      } else if (u < splashFracStart) {
        // Phase 2: Detached droplet falls under real gravity acceleration (y = y0 - 0.5 * g * dt^2)
        const fallWindow = splashFracStart - hangFrac;
        const fu = (u - hangFrac) / fallWindow;
        // Scale time so drop covers seed.dropDist cleanly with genuine quadratic gravity curve
        const fallSecTotal = Math.sqrt((2 * seed.dropDist) / gravity);
        const fallSec = fu * fallSecTotal;
        const distFallen = 0.5 * gravity * fallSec * fallSec;
        const vel = gravity * fallSec;

        dropMesh.visible = true;
        dropMesh.position.set(seed.x, edgeY - neckMaxLen - distFallen, seed.z);
        const velStretch = 1.15 + Math.min(1.65, vel * (isGlue ? 0.16 : 0.22));
        const narrow = 1.0 / Math.sqrt(velStretch);
        dropMesh.scale.set(r * narrow, r * velStretch, r * narrow);

        // Snap-back elastic recoil of the liquid strand right after detachment
        const snapU = fu * 5.0;
        if (snapU < 1.0) {
          neckMesh.visible = true;
          const recoilLen = neckMaxLen * (1.0 - snapU) * 0.65;
          const recoilThick = r * (isGlue ? 0.34 : 0.18) * (1.0 - snapU);
          neckMesh.position.set(seed.x, edgeY - recoilLen * 0.5, seed.z);
          neckMesh.scale.set(recoilThick, Math.max(0.01, recoilLen), recoilThick);
        } else {
          neckMesh.visible = false;
        }

        splashMesh.visible = false;
      } else {
        // Phase 3: Impact splash ripple on the surface below
        const su = (u - splashFracStart) / (1.0 - splashFracStart);
        dropMesh.visible = false;
        neckMesh.visible = false;
        splashMesh.visible = true;
        splashMesh.position.set(seed.x, edgeY - neckMaxLen - seed.dropDist + 0.02, seed.z);
        const ringScale = r * (1.2 + su * (isGlue ? 2.6 : 4.2));
        splashMesh.scale.set(ringScale, ringScale, 1);
        const smat = (splashMesh as THREE.Mesh).material as THREE.MeshBasicMaterial;
        smat.opacity = (1.0 - su) * 0.72;
      }
    }
  });

  return (
    <group>
      {/* Falling & hanging clearcoat liquid droplets */}
      <group ref={dropsGroupRef}>
        {seeds.map((_, idx) => (
          <mesh key={`drop-${idx}`} raycast={() => null}>
            <sphereGeometry args={[1, 10, 10]} />
            <meshPhysicalMaterial
              color={liquidProps.color}
              emissive={liquidProps.emissive}
              emissiveIntensity={liquidProps.emissiveIntensity}
              roughness={0.03}
              metalness={isDiddy ? 0.3 : 0.08}
              clearcoat={1.0}
              clearcoatRoughness={0.02}
              ior={liquidProps.ior}
              reflectivity={1.0}
              envMapIntensity={1.85}
              transparent
              opacity={liquidProps.opacity}
            />
          </mesh>
        ))}
      </group>

      {/* Viscous liquid strands stretching before snap */}
      <group ref={necksGroupRef}>
        {seeds.map((_, idx) => (
          <mesh key={`neck-${idx}`} visible={false} raycast={() => null}>
            <cylinderGeometry args={[0.85, 0.45, 1, 8]} />
            <meshPhysicalMaterial
              color={liquidProps.color}
              emissive={liquidProps.emissive}
              emissiveIntensity={liquidProps.emissiveIntensity * 0.85}
              roughness={0.04}
              clearcoat={1.0}
              ior={liquidProps.ior}
              transparent
              opacity={liquidProps.opacity * 0.82}
            />
          </mesh>
        ))}
      </group>

      {/* Impact splash ripples */}
      <group ref={splashesGroupRef}>
        {seeds.map((_, idx) => (
          <mesh key={`splash-${idx}`} rotation={[-Math.PI / 2, 0, 0]} visible={false} raycast={() => null}>
            <ringGeometry args={[0.55, 1.0, 18]} />
            <meshBasicMaterial
              color={liquidProps.color}
              transparent
              opacity={0.7}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}
