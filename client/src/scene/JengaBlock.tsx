import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Html, RoundedBox, Sparkles } from '@react-three/drei';
import { ThreeEvent, useFrame } from '@react-three/fiber';
import {
  CollisionEnterPayload,
  CuboidCollider,
  RapierRigidBody,
  RigidBody,
} from '@react-three/rapier';
import * as THREE from 'three';
import {
  BabyOilLocalRect,
  BLOCK_HEIGHT,
  BLOCK_LENGTH,
  BLOCK_WIDTH,
  BlockState,
  getBaseBabyOilLocalRect,
} from '../types';
import {
  getBlockTintColor,
  getBlockWoodMaps,
  getBouncyRubberMaps,
  getCharredWoodMaps,
  getFlameAlphaMap,
  getHologramGridAlphaMap,
  getIceBlockMaps,
  getMetalBlockMaps,
  getOrganicSplatAlphaMap,
} from '../utils/woodTexture';
import { GpuAbilityParticles, InfernoFlames3D, LiquidDripPhysics3D } from './GraphicsEffects3D';

interface JengaBlockProps {
  block: BlockState;
  isDynamic: boolean;
  isAnchoredByEasyExtract?: boolean;
  isLockedOutByZone?: boolean;
  isRowCallTarget?: boolean;
  lockedOutTooltip?: string | null;
  isLoosestPinged?: boolean;
  isPieceOnHandWaiting?: boolean;
  isThisAintMineWaiting?: boolean;
  isRaptureRising?: boolean;
  isRaptureReady?: boolean;
  isKarateImpactFrozen?: boolean;
  isKarateLaunched?: boolean;
  isLawAndOrderAligning?: boolean;
  isLawAndOrderSuper?: boolean;
  isDiddyPartyOiled?: boolean;
  suppressOilSparkles?: boolean;
  iceSelectIndex?: number;
  isHovered: boolean;
  isRemoteHovered: boolean;
  isIllegalHover: boolean;
  isActiveCommitted: boolean;
  isBeingDragged: boolean;
  isBurningActive: boolean;
  isTargetingPowerUp: boolean;
  babyOilVisiblePatches?: readonly BabyOilLocalRect[];
  showBabyOilBadge?: boolean;
  registerBody: (blockId: number, body: RapierRigidBody | null) => void;
  onPointerOverBlock: (blockId: number, event: ThreeEvent<PointerEvent>) => void;
  onPointerOutBlock: (blockId: number) => void;
  onPointerDownBlock: (blockId: number, event: ThreeEvent<PointerEvent>) => void;
  onBlockCollision: (blockId: number, payload: CollisionEnterPayload) => void;
}

export function JengaBlock({
  block,
  isDynamic,
  isAnchoredByEasyExtract = false,
  isLockedOutByZone = false,
  isRowCallTarget = false,
  lockedOutTooltip = null,
  isLoosestPinged = false,
  isPieceOnHandWaiting = false,
  isThisAintMineWaiting = false,
  isRaptureRising = false,
  isRaptureReady = false,
  isKarateImpactFrozen = false,
  isKarateLaunched = false,
  isLawAndOrderAligning = false,
  isLawAndOrderSuper = false,
  isDiddyPartyOiled = false,
  suppressOilSparkles = false,
  iceSelectIndex = 0,
  isHovered,
  isRemoteHovered,
  isIllegalHover,
  isActiveCommitted,
  isBeingDragged,
  isBurningActive,
  isTargetingPowerUp,
  babyOilVisiblePatches,
  showBabyOilBadge = true,
  registerBody,
  onPointerOverBlock,
  onPointerOutBlock,
  onPointerDownBlock,
  onBlockCollision,
}: JengaBlockProps) {
  const woodMaps = useMemo(() => getBlockWoodMaps(block.id % 6), [block.id]);
  const baseTint = useMemo(() => getBlockTintColor(block.id), [block.id]);
  const materialRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const normalScaleVec = useMemo(() => new THREE.Vector2(0.58, 0.58), []);
  const strongNormalScaleVec = useMemo(() => new THREE.Vector2(0.92, 0.92), []);
  const visualGroupRef = useRef<THREE.Group | null>(null);
  const localBodyRef = useRef<RapierRigidBody | null>(null);
  // Freeze initial mount transform so @react-three/rapier's useUpdateRigidBodyOptions never
  // teleports an already-live dynamic block back to stale React state between turns;
  // full tower restores remount JengaBlock via matchResetVersion.
  const initialPosRef = useRef<[number, number, number]>([
    block.position[0],
    block.position[1],
    block.position[2],
  ]);
  const initialQuatRef = useRef<[number, number, number, number]>([
    block.quaternion[0],
    block.quaternion[1],
    block.quaternion[2],
    block.quaternion[3],
  ]);

  const isIceBlock = block.effect === 'ICE';
  const isBurnBlock = block.effect === 'BURN' || isBurningActive;
  const isMystery = Boolean(block.hasMysteryPowerUp);
  const isHeavy = Boolean(block.isHeavy);
  const isTungsten = Boolean(block.isTungsten);
  const isGlued = Boolean(block.isGlued);
  const isBouncy = Boolean(block.isBouncy);
  const isPooped = Boolean(block.isPooped);
  const babyOilTurns = block.babyOilTurnsRemaining ?? 0;
  const isBabyOiled = babyOilTurns > 0;
  const hasPartialBabyOilZones = Boolean(block.babyOilZones && block.babyOilZones.length > 0);
  const useLowerOilFriction = isBabyOiled && !hasPartialBabyOilZones;
  const heavenlyTurns = block.heavenlyTurnsRemaining ?? 0;
  const isHeavenly = heavenlyTurns > 0;
  const infernoTurns = block.infernoTurnsRemaining ?? 0;
  const isInferno = infernoTurns > 0;

  // Dynamically pick specialty PBR + Normal + Roughness texture set for each block ability state
  const maps = useMemo(() => {
    if (isTungsten) return getMetalBlockMaps('TUNGSTEN');
    if (isHeavy) return getMetalBlockMaps('LEAD');
    if (isIceBlock) return getIceBlockMaps();
    if (isInferno || isBurnBlock) return getCharredWoodMaps();
    if (isBouncy) return getBouncyRubberMaps();
    return woodMaps;
  }, [isTungsten, isHeavy, isIceBlock, isInferno, isBurnBlock, isBouncy, woodMaps]);

  const splatAlphaMap = useMemo(
    () => (isPooped || isBabyOiled || isGlued ? getOrganicSplatAlphaMap() : null),
    [isPooped, isBabyOiled, isGlued]
  );
  const hologramAlphaMap = useMemo(
    () => (isLawAndOrderAligning ? getHologramGridAlphaMap() : null),
    [isLawAndOrderAligning]
  );
  const flameAlphaMap = useMemo(
    () => (isInferno || isBurnBlock ? getFlameAlphaMap() : null),
    [isInferno, isBurnBlock]
  );

  // Compute visible Baby Oil coating patches across the wide central 3.6 x 3.6 top zone,
  // including exposed sticking-out sections on the layer immediately below an incomplete top layer.
  const babyOilPatches = useMemo(() => {
    if (!isBabyOiled) return [];
    const rects: readonly BabyOilLocalRect[] =
      babyOilVisiblePatches !== undefined
        ? babyOilVisiblePatches
        : block.babyOilZones && block.babyOilZones.length > 0
          ? block.babyOilZones
          : (() => {
              const base = getBaseBabyOilLocalRect(block);
              return base ? [base] : [];
            })();
    return rects
      .map(([minX, maxX, minZ, maxZ]) => {
        const width = maxX - minX;
        const length = maxZ - minZ;
        if (width <= 0.12 || length <= 0.16) return null;
        return {
          width,
          length,
          centerX: (minX + maxX) / 2,
          centerZ: (minZ + maxZ) / 2,
        };
      })
      .filter(
        (p): p is { width: number; length: number; centerX: number; centerZ: number } => p !== null
      );
  }, [isBabyOiled, babyOilVisiblePatches, block]);

  const largestBabyOilPatchIndex = useMemo(() => {
    let bestIdx = -1;
    let bestArea = 0;
    for (let i = 0; i < babyOilPatches.length; i++) {
      const area = babyOilPatches[i].width * babyOilPatches[i].length;
      if (area > bestArea) {
        bestArea = area;
        bestIdx = i;
      }
    }
    return bestIdx;
  }, [babyOilPatches]);

  const handleBodyRef = useCallback(
    (body: RapierRigidBody | null) => {
      localBodyRef.current = body;
      registerBody(block.id, body);
    },
    [block.id, registerBody]
  );

  // Clean up body registry entry immediately when unmounted or removed from play
  useEffect(() => {
    if (block.isRemoved) {
      localBodyRef.current = null;
      registerBody(block.id, null);
    }
    return () => {
      localBodyRef.current = null;
      registerBody(block.id, null);
    };
  }, [block.id, block.isRemoved, registerBody]);

  // Dynamically update Rapier mass when a block turns into a 3x-mass Lead Block mid-turn
  useEffect(() => {
    const body = localBodyRef.current;
    if (!body || block.isRemoved) return;
    try {
      if (typeof body.isValid === 'function' && !body.isValid()) return;
      body.setAdditionalMass(isTungsten ? 9 : isHeavy ? 2 : 0, true);
    } catch {
      // Ignore if body is being disposed
    }
  }, [isTungsten, isHeavy, block.isRemoved]);

  let tintColor = baseTint;
  let emissive = '#000000';
  let emissiveIntensity = 0;

  if (isIllegalHover && !isTargetingPowerUp) {
    tintColor = '#fca5a5';
    emissive = '#dc2626';
    emissiveIntensity = 0.45;
  } else if (iceSelectIndex > 0) {
    tintColor = '#a5f3fc';
    emissive = '#06b6d4';
    emissiveIntensity = 0.72;
  } else if (isTargetingPowerUp && isHovered) {
    tintColor = '#ddd6fe';
    emissive = '#8b5cf6';
    emissiveIntensity = 0.6;
  } else if (isLockedOutByZone) {
    tintColor = '#3a3029';
    emissive = '#0a0705';
    emissiveIntensity = 0;
  } else if (isThisAintMineWaiting) {
    tintColor = '#fed7aa';
    emissive = '#ea580c';
    emissiveIntensity = 0.85;
  } else if (isPieceOnHandWaiting || isRaptureReady || isRaptureRising) {
    tintColor = '#fef9c3';
    emissive = '#facc15';
    emissiveIntensity = 0.72;
  } else if (isHeavenly) {
    tintColor = '#fef9c3';
    emissive = '#eab308';
    emissiveIntensity = 0.48;
  } else if (isLoosestPinged) {
    tintColor = '#6ee7b7';
    emissive = '#10b981';
    emissiveIntensity = 0.85;
  } else if (isBouncy) {
    tintColor = '#f472b6';
    emissive = '#db2777';
    emissiveIntensity = isHovered || isBeingDragged ? 0.65 : 0.4;
  } else if (isIceBlock) {
    tintColor = '#67e8f9';
    emissive = '#0284c7';
    emissiveIntensity = isHovered || isBeingDragged ? 0.65 : 0.4;
  } else if (isInferno) {
    tintColor = '#2e0845';
    emissive = '#d946ef';
    emissiveIntensity = 0.85;
  } else if (isBurnBlock) {
    tintColor = '#fb923c';
    emissive = '#ea580c';
    emissiveIntensity = 0.55;
  } else if (isTungsten) {
    tintColor = '#251a45';
    emissive = '#a855f7';
    emissiveIntensity = isHovered || isBeingDragged ? 0.82 : 0.56;
  } else if (isHeavy) {
    tintColor = '#64748b';
    emissive = '#4338ca';
    emissiveIntensity = isHovered || isBeingDragged ? 0.45 : 0.25;
  } else if (isGlued) {
    tintColor = '#d9f99d';
    emissive = '#65a30d';
    emissiveIntensity = 0.28;
  } else if (isAnchoredByEasyExtract) {
    tintColor = '#bfdbfe';
    emissive = '#2563eb';
    emissiveIntensity = 0.2;
  } else if (isRowCallTarget && !isMystery) {
    tintColor = '#e9d5ff';
    emissive = '#a855f7';
    emissiveIntensity = isHovered || isBeingDragged ? 0.65 : 0.34;
  } else if (isMystery) {
    tintColor = '#fde047';
    emissive = '#f59e0b';
    emissiveIntensity = isHovered || isBeingDragged ? 0.65 : 0.42;
  } else if (isBeingDragged) {
    tintColor = '#fde68a';
    emissive = '#f59e0b';
    emissiveIntensity = 0.35;
  } else if (isHovered) {
    tintColor = '#fef08a';
    emissive = '#f59e0b';
    emissiveIntensity = 0.28;
  } else if (isActiveCommitted) {
    tintColor = '#fde68a';
    emissive = '#d97706';
    emissiveIntensity = 0.22;
  } else if (isRemoteHovered) {
    tintColor = '#fed7aa';
    emissive = '#fb923c';
    emissiveIntensity = 0.2;
  } else if (isDiddyPartyOiled) {
    tintColor = '#f5d0fe';
    emissive = '#a855f7';
    emissiveIntensity = 0.24;
  }

  useFrame(({ clock }) => {
    const vGroup = visualGroupRef.current;
    if (vGroup) {
      if (isKarateImpactFrozen) {
        const t = clock.elapsedTime;
        // High-frequency Smash Bros Ultimate hitstop tremble!
        vGroup.position.set(
          Math.sin(t * 145) * 0.085,
          Math.cos(t * 168) * 0.055,
          Math.sin(t * 191 + 1.1) * 0.085
        );
        vGroup.rotation.set(
          Math.sin(t * 130) * 0.035,
          Math.cos(t * 115) * 0.035,
          Math.sin(t * 155) * 0.04
        );
      } else if (
        vGroup.position.x !== 0 ||
        vGroup.position.y !== 0 ||
        vGroup.position.z !== 0
      ) {
        vGroup.position.set(0, 0, 0);
        vGroup.rotation.set(0, 0, 0);
      }
    }

    const mat = materialRef.current;
    if (!mat) return;
    if (isKarateImpactFrozen) {
      const flash = Math.sin(clock.elapsedTime * 52) > 0;
      mat.color.set(flash ? '#ffffff' : '#ff2244');
      mat.emissive.set(flash ? '#ff1e42' : '#dc2626');
      mat.emissiveIntensity = flash ? 1.85 : 1.15;
    } else if (isLawAndOrderAligning) {
      const scanWave = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 10 + block.layer * 0.65);
      mat.color.set(isLawAndOrderSuper ? '#f5d0fe' : '#a5f3fc');
      mat.emissive.set(isLawAndOrderSuper ? '#a855f7' : '#06b6d4');
      mat.emissiveIntensity = (isLawAndOrderSuper ? 0.52 : 0.42) + 0.55 * scanWave;
    } else if (isBurningActive || isThisAintMineWaiting) {
      const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * Math.PI * (isThisAintMineWaiting ? 4.5 : 2));
      mat.color.set(isThisAintMineWaiting ? '#fdba74' : '#ff4520');
      mat.emissive.set(isThisAintMineWaiting ? '#ea580c' : '#ff0000');
      mat.emissiveIntensity = 0.4 + 0.85 * pulse;
    } else if (isLoosestPinged) {
      const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * Math.PI * 5);
      mat.color.set('#6ee7b7');
      mat.emissive.set('#10b981');
      mat.emissiveIntensity = 0.45 + 0.75 * pulse;
    } else if (isInferno) {
      const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 8.5 + block.id);
      mat.color.set(pulse > 0.55 ? '#581c87' : '#2e0845');
      mat.emissive.set(pulse > 0.6 ? '#f97316' : '#d946ef');
      mat.emissiveIntensity = 0.62 + 0.68 * pulse;
    } else if (isTungsten) {
      const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 4.2);
      mat.color.set('#251a45');
      mat.emissive.set('#a855f7');
      mat.emissiveIntensity = (isHovered || isBeingDragged ? 0.65 : 0.42) + 0.35 * pulse;
    } else if (isHeavenly || isRaptureRising || isRaptureReady) {
      const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * Math.PI * 2.2);
      mat.color.set('#fef9c3');
      mat.emissive.set('#facc15');
      mat.emissiveIntensity = (isRaptureRising || isRaptureReady ? 0.55 : 0.35) + 0.32 * pulse;
    } else {
      mat.color.set(tintColor);
      mat.emissive.set(emissive);
      mat.emissiveIntensity = emissiveIntensity;
    }
  });

  if (block.isRemoved || isKarateLaunched) {
    return null;
  }

  return (
    <RigidBody
      ref={handleBodyRef}
      name={`jenga-block-${block.id}`}
      type={
        isDynamic &&
        !isRaptureRising &&
        !isKarateImpactFrozen &&
        !isKarateLaunched &&
        !isLawAndOrderAligning
          ? 'dynamic'
          : 'kinematicPosition'
      }
      position={initialPosRef.current}
      quaternion={initialQuatRef.current}
      colliders={false}
      mass={1}
      friction={
        isIceBlock ? 0.09 : isPooped ? 0.2 : useLowerOilFriction ? 0.28 : isGlued ? 1.4 : 0.65
      }
      restitution={isBouncy ? 0.92 : 0.05}
      linearDamping={isIceBlock ? 0.16 : isPooped ? 0.28 : useLowerOilFriction ? 0.3 : 0.45}
      angularDamping={isIceBlock ? 0.25 : isPooped ? 0.4 : useLowerOilFriction ? 0.48 : 0.65}
      canSleep={
        !isIceBlock &&
        !isRaptureRising &&
        !isKarateImpactFrozen &&
        !isKarateLaunched &&
        !isLawAndOrderAligning
      }
      ccd={true}
      onCollisionEnter={(payload) => onBlockCollision(block.id, payload)}
    >
      <CuboidCollider
        args={[BLOCK_WIDTH / 2, BLOCK_HEIGHT / 2, BLOCK_LENGTH / 2]}
        sensor={isRaptureRising || isKarateLaunched}
        friction={
          isIceBlock ? 0.09 : isPooped ? 0.2 : useLowerOilFriction ? 0.28 : isGlued ? 1.4 : 0.65
        }
        restitution={isBouncy ? 0.92 : 0.05}
      />

      <group ref={visualGroupRef} visible={!isKarateLaunched}>
      <RoundedBox
        args={[BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_LENGTH]}
        radius={0.04}
        smoothness={2}
        castShadow
        receiveShadow
        onPointerOver={(e) => {
          e.stopPropagation();
          onPointerOverBlock(block.id, e);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          onPointerOutBlock(block.id);
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          onPointerDownBlock(block.id, e);
        }}
      >
        <meshPhysicalMaterial
          ref={materialRef}
          map={maps.map}
          normalMap={maps.normalMap}
          normalScale={
            isIceBlock || isInferno || isBurnBlock || isBouncy || isTungsten || isHeavy
              ? strongNormalScaleVec
              : normalScaleVec
          }
          roughnessMap={maps.roughnessMap}
          roughness={
            isLockedOutByZone
              ? 0.88
              : isIceBlock
                ? 0.05
                : isDiddyPartyOiled
                  ? 0.04
                  : isTungsten
                    ? 0.14
                    : isHeavy
                      ? 0.24
                      : isBouncy
                        ? 0.12
                        : isGlued
                          ? 0.18
                          : 0.54
          }
          metalness={
            isIceBlock
              ? 0.22
              : isTungsten
                ? 0.96
                : isHeavy
                  ? 0.88
                  : isDiddyPartyOiled
                    ? 0.24
                    : 0.05
          }
          clearcoat={
            isLockedOutByZone
              ? 0.05
              : isDiddyPartyOiled || isIceBlock || isBouncy
                ? 1.0
                : isTungsten || isGlued || isHeavenly
                  ? 0.86
                  : isHeavy
                    ? 0.58
                    : 0.38
          }
          clearcoatRoughness={
            isDiddyPartyOiled
              ? 0.03
              : isIceBlock || isBouncy
                ? 0.06
                : isTungsten || isGlued
                  ? 0.12
                  : 0.24
          }
          ior={isIceBlock ? 1.31 : isDiddyPartyOiled ? 1.47 : 1.5}
          reflectivity={isDiddyPartyOiled || isIceBlock || isBouncy ? 0.95 : 0.6}
          envMapIntensity={
            isTungsten || isHeavy
              ? 1.85
              : isDiddyPartyOiled || isIceBlock || isBouncy
                ? 1.6
                : 1.15
          }
          color={tintColor}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
        />
      </RoundedBox>

      {isMystery && !isBeingDragged && (
        <>
          <Sparkles
            count={16}
            scale={[1.8, 0.8, 4.8]}
            size={2.8}
            speed={0.6}
            color="#fde047"
          />
          <Html position={[0, 0.36, 0]} center distanceFactor={14} zIndexRange={[10, 0]}>
            <div className="pointer-events-none flex h-6 w-6 items-center justify-center rounded-full border border-amber-300/90 bg-amber-950/90 text-xs font-black text-amber-200 shadow-md">
              ?
            </div>
          </Html>
        </>
      )}

      {isIceBlock && (
        <GpuAbilityParticles
          count={26}
          bounds={[1.9, 1.0, 4.9]}
          position={[0, 0.15, 0]}
          colorA="#e0f2fe"
          colorB="#38bdf8"
          speed={0.45}
          size={18}
          hdrBoost={1.7}
          mode="RISE"
          seedOffset={block.id + 11}
        />
      )}

      {isBurnBlock && !isInferno && (
        <GpuAbilityParticles
          count={32}
          bounds={[1.9, 1.3, 4.9]}
          position={[0, 0.32, 0]}
          colorA="#fde047"
          colorB="#ea580c"
          speed={1.35}
          size={22}
          hdrBoost={2.1}
          mode="RISE"
          seedOffset={block.id + 23}
        />
      )}

      {isInferno && (
        <>
          {/* Realistic Animated Alpha-Mapped Inferno Flames with Dynamic Firelight & Shadows */}
          <InfernoFlames3D
            blockId={block.id}
            heightOffset={BLOCK_HEIGHT / 2 + 0.02}
            castFireShadow={block.id % 3 === 0}
            alphaMap={flameAlphaMap}
          />
          <GpuAbilityParticles
            count={46}
            bounds={[2.1, 1.65, 5.1]}
            position={[0, 0.55, 0]}
            colorA="#fde047"
            colorB="#f0abfc"
            speed={1.65}
            size={24}
            hdrBoost={2.4}
            mode="RISE"
            seedOffset={block.id + 37}
          />
          {!isBeingDragged && (
            <Html position={[0, 0.62, 0]} center distanceFactor={14} zIndexRange={[11, 0]}>
              <div className="pointer-events-none whitespace-nowrap rounded-full border border-fuchsia-300/95 bg-gradient-to-r from-purple-950/95 via-fuchsia-950/95 to-orange-950/95 px-2 py-0.5 text-[10px] font-black text-fuchsia-100 shadow-lg shadow-fuchsia-500/55">
                ★ 🔥 {infernoTurns}T
              </div>
            </Html>
          )}
        </>
      )}

      {isTungsten && (
        <>
          {/* Forged HDR-blooming violet-fuchsia metallic bands wrapping the 10× Tungsten ingot */}
          <mesh position={[0, 0, -1.45]} castShadow raycast={() => null}>
            <boxGeometry args={[BLOCK_WIDTH + 0.04, BLOCK_HEIGHT + 0.04, 0.22]} />
            <meshPhysicalMaterial
              color="#c084fc"
              emissive="#d946ef"
              emissiveIntensity={2.1}
              metalness={0.94}
              roughness={0.12}
              clearcoat={1.0}
              clearcoatRoughness={0.08}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0, 0, 1.45]} castShadow raycast={() => null}>
            <boxGeometry args={[BLOCK_WIDTH + 0.04, BLOCK_HEIGHT + 0.04, 0.22]} />
            <meshPhysicalMaterial
              color="#c084fc"
              emissive="#d946ef"
              emissiveIntensity={2.1}
              metalness={0.94}
              roughness={0.12}
              clearcoat={1.0}
              clearcoatRoughness={0.08}
              toneMapped={false}
            />
          </mesh>
          <GpuAbilityParticles
            count={28}
            bounds={[2.0, 1.0, 5.0]}
            position={[0, 0.1, 0]}
            colorA="#f0abfc"
            colorB="#a855f7"
            speed={0.65}
            size={20}
            hdrBoost={2.0}
            mode="SWIRL"
            seedOffset={block.id + 51}
          />
          {!isBeingDragged && (
            <Html position={[0, 0.48, 0]} center distanceFactor={14} zIndexRange={[11, 0]}>
              <div className="pointer-events-none whitespace-nowrap rounded-full border border-fuchsia-300/95 bg-gradient-to-r from-purple-950/95 via-fuchsia-950/95 to-indigo-950/95 px-2 py-0.5 text-[10px] font-black text-purple-100 shadow-lg shadow-purple-500/60">
                ★ 🪨 10×
              </div>
            </Html>
          )}
        </>
      )}

      {isHeavy && !isTungsten && (
        <>
          <Sparkles
            count={10}
            scale={[1.8, 0.8, 4.8]}
            size={2.1}
            speed={0.25}
            color="#a5b4fc"
          />
          {!isBeingDragged && (
            <Html position={[0, 0.36, 0]} center distanceFactor={14} zIndexRange={[10, 0]}>
              <div className="pointer-events-none rounded-full border border-indigo-300/80 bg-slate-900/90 px-1.5 py-0.5 text-[10px] font-black text-indigo-200 shadow-md">
                3×
              </div>
            </Html>
          )}
        </>
      )}

      {isGlued && (
        <>
          {/* Glossy translucent Superglue seam beads hugging the top & side edges */}
          <mesh position={[0, BLOCK_HEIGHT / 2 + 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <planeGeometry args={[BLOCK_WIDTH * 0.96, BLOCK_LENGTH * 0.94]} />
            <meshPhysicalMaterial
              color="#d9f99d"
              emissive="#65a30d"
              emissiveIntensity={0.28}
              alphaMap={splatAlphaMap}
              roughness={0.04}
              clearcoat={1.0}
              clearcoatRoughness={0.02}
              ior={1.52}
              envMapIntensity={1.8}
              transparent
              opacity={0.72}
              depthWrite={false}
            />
          </mesh>
          <LiquidDripPhysics3D
            kind="SUPERGLUE"
            blockId={block.id}
            width={BLOCK_WIDTH}
            height={BLOCK_HEIGHT}
            length={BLOCK_LENGTH}
            dropCount={6}
            fallDistance={1.55}
          />
          <GpuAbilityParticles
            count={16}
            bounds={[1.8, 0.7, 4.7]}
            colorA="#d9f99d"
            colorB="#84cc16"
            speed={0.35}
            size={16}
            hdrBoost={1.35}
            mode="RISE"
            seedOffset={block.id + 61}
          />
        </>
      )}

      {isPooped && (
        <group position={[0, BLOCK_HEIGHT / 2 + 0.008, 0]}>
          {/* Glossy wet-clearcoat organic alpha-mapped pigeon/eagle splat puddle */}
          <mesh rotation={[-Math.PI / 2, 0, 0.35]} scale={[1.25, 0.95, 1]} receiveShadow>
            <planeGeometry args={[1.15, 1.15]} />
            <meshPhysicalMaterial
              color="#f5f5f0"
              alphaMap={splatAlphaMap}
              roughness={0.05}
              metalness={0.08}
              clearcoat={1.0}
              clearcoatRoughness={0.04}
              envMapIntensity={1.55}
              emissive="#d9f99d"
              emissiveIntensity={0.08}
              transparent
              depthWrite={false}
            />
          </mesh>
          {/* Splat droplets */}
          <mesh position={[0.38, 0.003, 0.34]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.34, 0.34]} />
            <meshPhysicalMaterial
              color="#f5f5f0"
              alphaMap={splatAlphaMap}
              roughness={0.05}
              clearcoat={1.0}
              transparent
              depthWrite={false}
            />
          </mesh>
          <mesh position={[-0.36, 0.003, -0.42]} rotation={[-Math.PI / 2, 0, 1.1]}>
            <planeGeometry args={[0.4, 0.4]} />
            <meshPhysicalMaterial
              color="#ecece2"
              alphaMap={splatAlphaMap}
              roughness={0.06}
              clearcoat={1.0}
              transparent
              depthWrite={false}
            />
          </mesh>
          {/* Olive-grey glossy center blob */}
          <mesh position={[0.04, 0.015, -0.02]} scale={[1.1, 0.35, 0.95]} castShadow>
            <sphereGeometry args={[0.19, 16, 12]} />
            <meshPhysicalMaterial
              color="#5c6348"
              roughness={0.08}
              metalness={0.06}
              clearcoat={1.0}
              clearcoatRoughness={0.05}
            />
          </mesh>
          <GpuAbilityParticles
            count={16}
            bounds={[1.3, 0.7, 1.9]}
            position={[0, 0.32, 0]}
            colorA="#bef264"
            colorB="#84cc16"
            speed={0.55}
            size={16}
            hdrBoost={1.35}
            mode="RISE"
            seedOffset={block.id + 67}
          />
          {!isBeingDragged && (
            <Html position={[0, 0.38, 0]} center distanceFactor={14} zIndexRange={[10, 0]}>
              <div className="pointer-events-none rounded-full border border-lime-300/70 bg-stone-950/90 px-1.5 py-0.5 text-[10px] font-bold text-lime-200 shadow-md">
                💩
              </div>
            </Html>
          )}
        </group>
      )}

      {/* Liquid dripping physics for Baby Oil & Diddy Party coated blocks (gated on Diddy Party so 54 blocks stay 60fps!) */}
      {isBabyOiled && (!isDiddyPartyOiled || block.id % 3 === 0) && (
        <LiquidDripPhysics3D
          kind={isDiddyPartyOiled ? 'DIDDY_PARTY' : 'BABY_OIL'}
          blockId={block.id}
          width={BLOCK_WIDTH}
          height={BLOCK_HEIGHT}
          length={BLOCK_LENGTH}
          dropCount={isDiddyPartyOiled ? 4 : 6}
          fallDistance={1.85}
        />
      )}

      {babyOilPatches.map((patch, idx) => {
        const sparkleCount = Math.max(
          8,
          Math.round(20 * Math.min(1, (patch.width * patch.length) / 3.5))
        );
        return (
          <group
            key={idx}
            position={[patch.centerX, BLOCK_HEIGHT / 2 + 0.009, patch.centerZ]}
          >
            {/* Mirror-gloss clearcoat Baby Oil puddle with organic alpha-mapped wet rim */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={() => null} receiveShadow>
              <planeGeometry args={[patch.width * 1.08, patch.length * 1.08]} />
              <meshPhysicalMaterial
                color={isDiddyPartyOiled ? '#f0abfc' : '#fbcfe8'}
                emissive={isDiddyPartyOiled ? '#a855f7' : '#f472b6'}
                emissiveIntensity={isDiddyPartyOiled ? 0.68 : 0.38}
                alphaMap={splatAlphaMap}
                roughness={0.02}
                metalness={isDiddyPartyOiled ? 0.45 : 0.25}
                clearcoat={1.0}
                clearcoatRoughness={0.02}
                ior={1.47}
                reflectivity={1.0}
                envMapIntensity={1.95}
                transparent
                opacity={0.86}
                depthWrite={false}
              />
            </mesh>
            {/* Specular wet oil highlight sheen */}
            <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
              <planeGeometry args={[patch.width * 0.68, patch.length * 0.78]} />
              <meshBasicMaterial
                color={isDiddyPartyOiled ? [1.7, 1.5, 0.6] : [1.45, 1.38, 1.1]}
                alphaMap={splatAlphaMap}
                transparent
                opacity={0.36}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
            {!isBeingDragged && (
              <>
                {!suppressOilSparkles && (
                  <GpuAbilityParticles
                    count={sparkleCount}
                    bounds={[patch.width, 0.45, patch.length]}
                    position={[0, 0.16, 0]}
                    colorA={isDiddyPartyOiled ? '#f0abfc' : '#fbcfe8'}
                    colorB={isDiddyPartyOiled ? '#fde047' : '#ffffff'}
                    speed={0.55}
                    size={16}
                    hdrBoost={1.65}
                    mode="RISE"
                    seedOffset={block.id * 7 + idx + 83}
                  />
                )}
                {showBabyOilBadge && idx === largestBabyOilPatchIndex && (
                  <Html position={[0, 0.24, 0]} center distanceFactor={14} zIndexRange={[10, 0]}>
                    <div
                      className={`pointer-events-none rounded-full border px-1.5 py-0.5 text-[10px] font-black shadow-md ${
                        isDiddyPartyOiled
                          ? 'border-purple-300/90 bg-purple-950/95 text-purple-100'
                          : 'border-pink-300/85 bg-pink-950/90 text-pink-100'
                      }`}
                    >
                      {isDiddyPartyOiled ? '🪩' : '🛢️'}
                    </div>
                  </Html>
                )}
              </>
            )}
          </group>
        );
      })}

      {isBouncy && (
        <>
          <Sparkles
            count={14}
            scale={[1.8, 0.85, 4.8]}
            size={2.5}
            speed={0.55}
            color="#f9a8d4"
          />
          {!isBeingDragged && (
            <Html position={[0, 0.38, 0]} center distanceFactor={14} zIndexRange={[10, 0]}>
              <div className="pointer-events-none rounded-full border border-pink-300/85 bg-pink-950/90 px-1.5 py-0.5 text-[10px] font-black text-pink-200 shadow-md">
                🏰
              </div>
            </Html>
          )}
        </>
      )}

      {isLoosestPinged && !isBeingDragged && (
        <>
          <Sparkles
            count={22}
            scale={[2.0, 1.0, 5.0]}
            size={3.2}
            speed={0.9}
            color="#6ee7b7"
          />
          <Html position={[0, 0.55, 0]} center distanceFactor={14} zIndexRange={[18, 0]}>
            <div className="pointer-events-none animate-bounce whitespace-nowrap rounded-full border border-emerald-300 bg-emerald-950/95 px-2.5 py-0.5 text-[10px] font-black tracking-wide text-emerald-200 shadow-lg">
              📡 SAFEST BLOCK!
            </div>
          </Html>
        </>
      )}

      {iceSelectIndex > 0 && (
        <>
          <Sparkles
            count={16}
            scale={[1.9, 0.9, 4.9]}
            size={2.8}
            speed={0.65}
            color="#67e8f9"
          />
          <Html position={[0, 0.56, 0]} center distanceFactor={14} zIndexRange={[18, 0]}>
            <div className="pointer-events-none whitespace-nowrap rounded-full border border-cyan-300 bg-cyan-950/95 px-2 py-0.5 text-[10px] font-black tracking-wide text-cyan-200 shadow-lg">
              ❄️ {iceSelectIndex}/3
            </div>
          </Html>
        </>
      )}

      {isThisAintMineWaiting && (
        <>
          <Sparkles
            count={24}
            scale={[2.2, 1.2, 5.2]}
            size={3.4}
            speed={1.2}
            color="#fb923c"
          />
          <Html position={[0, 0.72, 0]} center distanceFactor={14} zIndexRange={[20, 0]}>
            <div className="pointer-events-none animate-bounce whitespace-nowrap rounded-full border border-orange-300 bg-orange-950/95 px-2.5 py-0.5 text-[10px] font-black tracking-wide text-orange-100 shadow-lg">
              🥔 THIS AIN&apos;T MINE! CLICK &amp; PLACE!
            </div>
          </Html>
        </>
      )}

      {isHeavenly && !isRaptureRising && !isRaptureReady && !isBeingDragged && (
        <>
          <mesh position={[0, 0.56, 0]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
            <torusGeometry args={[0.72, 0.048, 12, 32]} />
            <meshBasicMaterial
              color={[2.4, 2.0, 0.65]}
              transparent
              opacity={0.92}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          <GpuAbilityParticles
            count={24}
            bounds={[1.9, 1.1, 4.9]}
            position={[0, 0.25, 0]}
            colorA="#fef08a"
            colorB="#fbbf24"
            speed={0.55}
            size={20}
            hdrBoost={1.9}
            mode="RISE"
            seedOffset={block.id + 99}
          />
          <Html position={[0, 0.46, 0]} center distanceFactor={14} zIndexRange={[10, 0]}>
            <div className="pointer-events-none whitespace-nowrap rounded-full border border-yellow-300/90 bg-amber-950/90 px-1.5 py-0.5 text-[10px] font-black text-yellow-200 shadow-md">
              😇 {heavenlyTurns}
            </div>
          </Html>
        </>
      )}

      {(isPieceOnHandWaiting || isRaptureReady) && (
        <>
          <Sparkles
            count={18}
            scale={[2.0, 0.95, 5.0]}
            size={3.0}
            speed={0.75}
            color="#fde047"
          />
          <Html position={[0, 0.58, 0]} center distanceFactor={14} zIndexRange={[18, 0]}>
            <div className="pointer-events-none animate-bounce whitespace-nowrap rounded-full border border-amber-300 bg-amber-950/95 px-2.5 py-0.5 text-[10px] font-black tracking-wide text-amber-200 shadow-lg">
              {isRaptureReady ? '✨ CLICK & PLACE!' : '🖐️ CLICK & PLACE!'}
            </div>
          </Html>
        </>
      )}

      {/* HDR alpha-mapped holographic blueprint shell during Law & Order tower realignment */}
      {isLawAndOrderAligning && (
        <mesh raycast={() => null}>
          <boxGeometry args={[BLOCK_WIDTH + 0.04, BLOCK_HEIGHT + 0.04, BLOCK_LENGTH + 0.04]} />
          <meshBasicMaterial
            color={isLawAndOrderSuper ? [2.1, 0.9, 2.6] : [0.75, 2.2, 2.5]}
            alphaMap={hologramAlphaMap}
            transparent
            opacity={0.78}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}

      {isIllegalHover && !isTargetingPowerUp && (
        <Html position={[0, 0.75, 0]} center distanceFactor={14} zIndexRange={[20, 0]}>
          <div className="pointer-events-none whitespace-nowrap rounded-lg border border-red-400/60 bg-red-950/95 px-2.5 py-1 text-xs font-semibold text-red-100 shadow-lg backdrop-blur">
            {isHeavenly
              ? '😇 Protected by the Heavens!'
              : isGlued
                ? 'Superglued in place'
                : lockedOutTooltip
                  ? lockedOutTooltip
                  : 'Cannot pull from top layer'}
          </div>
        </Html>
      )}
      </group>
    </RigidBody>
  );
}
