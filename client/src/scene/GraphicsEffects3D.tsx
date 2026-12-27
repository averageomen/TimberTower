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
        samples: 2,
      }
    );

    const composer = new EffectComposer(gl, rt);
    composer.setPixelRatio(dpr);
    composer.setSize(width, height);

    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    let bloomPass: UnrealBloomPass | null = null;
    if (hdrBloom) {
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.36, 0.52, 0.92);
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
      composerBundle.bloomPass.resolution.set(width, height);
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
