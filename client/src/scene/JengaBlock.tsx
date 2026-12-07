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
import { BLOCK_HEIGHT, BLOCK_LENGTH, BLOCK_WIDTH, BlockState } from '../types';
import { getBlockTintColor, getBlockWoodMaps } from '../utils/woodTexture';

interface JengaBlockProps {
  block: BlockState;
  isDynamic: boolean;
  isAnchoredByEasyExtract?: boolean;
  isLockedOutByZone?: boolean;
  lockedOutTooltip?: string | null;
  isLoosestPinged?: boolean;
  isPieceOnHandWaiting?: boolean;
  isThisAintMineWaiting?: boolean;
  isRaptureRising?: boolean;
  isRaptureReady?: boolean;
  iceSelectIndex?: number;
  isHovered: boolean;
  isRemoteHovered: boolean;
  isIllegalHover: boolean;
  isActiveCommitted: boolean;
  isBeingDragged: boolean;
  isBurningActive: boolean;
  isTargetingPowerUp: boolean;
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
  lockedOutTooltip = null,
  isLoosestPinged = false,
  isPieceOnHandWaiting = false,
  isThisAintMineWaiting = false,
  isRaptureRising = false,
  isRaptureReady = false,
  iceSelectIndex = 0,
  isHovered,
  isRemoteHovered,
  isIllegalHover,
  isActiveCommitted,
  isBeingDragged,
  isBurningActive,
  isTargetingPowerUp,
  registerBody,
  onPointerOverBlock,
  onPointerOutBlock,
  onPointerDownBlock,
  onBlockCollision,
}: JengaBlockProps) {
  const maps = useMemo(() => getBlockWoodMaps(block.id % 6), [block.id]);
  const baseTint = useMemo(() => getBlockTintColor(block.id), [block.id]);
  const materialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const localBodyRef = useRef<RapierRigidBody | null>(null);

  const isIceBlock = block.effect === 'ICE';
  const isBurnBlock = block.effect === 'BURN' || isBurningActive;
  const isMystery = Boolean(block.hasMysteryPowerUp);
  const isHeavy = Boolean(block.isHeavy);
  const isGlued = Boolean(block.isGlued);
  const isBouncy = Boolean(block.isBouncy);
  const isPooped = Boolean(block.isPooped);
  const babyOilTurns = block.babyOilTurnsRemaining ?? 0;
  const isBabyOiled = babyOilTurns > 0;
  const heavenlyTurns = block.heavenlyTurnsRemaining ?? 0;
  const isHeavenly = heavenlyTurns > 0;

  // Compute Baby Oil coating patch strictly clipped away from BOTH the far ends of the block
  // AND the outer edges of the tower top (so ends & tower edges remain dry wood with full grip).
  const babyOilPatch = useMemo(() => {
    if (!isBabyOiled) return null;
    const invQuat = new THREE.Quaternion(
      block.quaternion[0],
      block.quaternion[1],
      block.quaternion[2],
      block.quaternion[3]
    ).invert();
    const toCenterLocal = new THREE.Vector3(-block.position[0], 0, -block.position[2]).applyQuaternion(
      invQuat
    );
    const halfW = BLOCK_WIDTH / 2;
    const halfL = BLOCK_LENGTH / 2;
    const towerInnerHalf = 1.35; // Outer ~0.9u rim of the 4.5x4.5 tower top stays completely dry
    const blockEndDryMargin = 1.05; // Far ~1.05u ends of every block stay completely dry

    const minX = Math.max(-halfW + 0.05, toCenterLocal.x - towerInnerHalf);
    const maxX = Math.min(halfW - 0.05, toCenterLocal.x + towerInnerHalf);
    const minZ = Math.max(-halfL + blockEndDryMargin, toCenterLocal.z - towerInnerHalf);
    const maxZ = Math.min(halfL - blockEndDryMargin, toCenterLocal.z + towerInnerHalf);
    const width = maxX - minX;
    const length = maxZ - minZ;
    if (width <= 0.12 || length <= 0.18) return null;
    return {
      width,
      length,
      centerX: (minX + maxX) / 2,
      centerZ: (minZ + maxZ) / 2,
    };
  }, [isBabyOiled, block.position, block.quaternion]);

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
      body.setAdditionalMass(isHeavy ? 2 : 0, true);
    } catch {
      // Ignore if body is being disposed
    }
  }, [isHeavy, block.isRemoved]);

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
  } else if (isBurnBlock) {
    tintColor = '#fb923c';
    emissive = '#ea580c';
    emissiveIntensity = 0.55;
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
  }

  useFrame(({ clock }) => {
    const mat = materialRef.current;
    if (!mat) return;
    if (isBurningActive || isThisAintMineWaiting) {
      const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * Math.PI * (isThisAintMineWaiting ? 4.5 : 2));
      mat.color.set(isThisAintMineWaiting ? '#fdba74' : '#ff4520');
      mat.emissive.set(isThisAintMineWaiting ? '#ea580c' : '#ff0000');
      mat.emissiveIntensity = 0.4 + 0.85 * pulse;
    } else if (isLoosestPinged) {
      const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * Math.PI * 5);
      mat.color.set('#6ee7b7');
      mat.emissive.set('#10b981');
      mat.emissiveIntensity = 0.45 + 0.75 * pulse;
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

  if (block.isRemoved) {
    return null;
  }

  return (
    <RigidBody
      ref={handleBodyRef}
      name={`jenga-block-${block.id}`}
      type={isDynamic && !isRaptureRising ? 'dynamic' : 'kinematicPosition'}
      position={block.position}
      quaternion={block.quaternion}
      colliders={false}
      mass={1}
      friction={isIceBlock ? 0.09 : isPooped ? 0.2 : isBabyOiled ? 0.54 : isGlued ? 1.4 : 0.65}
      restitution={isBouncy ? 0.92 : 0.05}
      linearDamping={isIceBlock ? 0.16 : isPooped ? 0.28 : isBabyOiled ? 0.4 : 0.45}
      angularDamping={isIceBlock ? 0.25 : isPooped ? 0.4 : isBabyOiled ? 0.58 : 0.65}
      canSleep={!isIceBlock && !isRaptureRising}
      ccd={true}
      onCollisionEnter={(payload) => onBlockCollision(block.id, payload)}
    >
      <CuboidCollider
        args={[BLOCK_WIDTH / 2, BLOCK_HEIGHT / 2, BLOCK_LENGTH / 2]}
        sensor={isRaptureRising}
        friction={isIceBlock ? 0.09 : isPooped ? 0.2 : isBabyOiled ? 0.54 : isGlued ? 1.4 : 0.65}
        restitution={isBouncy ? 0.92 : 0.05}
      />

      <RoundedBox
        args={[BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_LENGTH]}
        radius={0.04}
        smoothness={3}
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
        <meshStandardMaterial
          ref={materialRef}
          map={maps.map}
          bumpMap={maps.bumpMap}
          bumpScale={0.012}
          roughnessMap={maps.roughnessMap}
          roughness={
            isLockedOutByZone
              ? 0.88
              : isIceBlock
                ? 0.08
                : isHeavy
                  ? 0.28
                  : isGlued
                    ? 0.22
                    : 0.62
          }
          metalness={isIceBlock ? 0.35 : isHeavy ? 0.78 : 0.03}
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
        <Sparkles
          count={12}
          scale={[1.8, 0.8, 4.8]}
          size={2.2}
          speed={0.3}
          color="#bae6fd"
        />
      )}

      {isBurnBlock && (
        <Sparkles
          count={14}
          scale={[1.8, 0.9, 4.8]}
          size={2.6}
          speed={0.8}
          color="#f97316"
        />
      )}

      {isHeavy && (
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
        <Sparkles
          count={10}
          scale={[1.7, 0.5, 4.6]}
          size={2.0}
          speed={0.2}
          color="#bef264"
        />
      )}

      {isPooped && (
        <group position={[0, BLOCK_HEIGHT / 2 + 0.008, 0]}>
          {/* Glossy off-white main pigeon splat puddle */}
          <mesh rotation={[-Math.PI / 2, 0, 0.35]} scale={[1.15, 0.85, 1]}>
            <circleGeometry args={[0.46, 20]} />
            <meshStandardMaterial
              color="#f5f5f0"
              roughness={0.08}
              metalness={0.12}
              emissive="#d9f99d"
              emissiveIntensity={0.08}
            />
          </mesh>
          {/* Splat droplets */}
          <mesh position={[0.38, 0.002, 0.34]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.14, 14]} />
            <meshStandardMaterial color="#f5f5f0" roughness={0.08} metalness={0.1} />
          </mesh>
          <mesh position={[-0.36, 0.002, -0.42]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.17, 14]} />
            <meshStandardMaterial color="#ecece2" roughness={0.1} metalness={0.1} />
          </mesh>
          <mesh position={[0.22, 0.002, -0.58]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.11, 12]} />
            <meshStandardMaterial color="#f5f5f0" roughness={0.08} />
          </mesh>
          {/* Olive-grey center blob */}
          <mesh position={[0.04, 0.015, -0.02]} scale={[1.1, 0.35, 0.95]}>
            <sphereGeometry args={[0.19, 14, 10]} />
            <meshStandardMaterial color="#5c6348" roughness={0.14} metalness={0.08} />
          </mesh>
          <Sparkles
            count={8}
            scale={[1.2, 0.6, 1.8]}
            position={[0, 0.28, 0]}
            size={1.8}
            speed={0.45}
            color="#bef264"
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

      {babyOilPatch && (
        <group position={[babyOilPatch.centerX, BLOCK_HEIGHT / 2 + 0.008, babyOilPatch.centerZ]}>
          {/* Glossy Baby Oil sheen strictly in the inner center area (leaving far ends & tower edges dry) */}
          <RoundedBox
            args={[babyOilPatch.width, 0.016, babyOilPatch.length]}
            radius={0.007}
            smoothness={2}
            raycast={() => null}
          >
            <meshStandardMaterial
              color="#fbcfe8"
              emissive="#f472b6"
              emissiveIntensity={0.34}
              roughness={0.04}
              metalness={0.36}
              transparent
              opacity={0.78}
              depthWrite={false}
            />
          </RoundedBox>
          {/* Specular wet oil highlight strip */}
          <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <planeGeometry args={[babyOilPatch.width * 0.62, babyOilPatch.length * 0.76]} />
            <meshBasicMaterial
              color="#fef9c3"
              transparent
              opacity={0.36}
              depthWrite={false}
            />
          </mesh>
          {!isBeingDragged && (
            <>
              <Sparkles
                count={10}
                scale={[babyOilPatch.width, 0.35, babyOilPatch.length]}
                position={[0, 0.14, 0]}
                size={2.1}
                speed={0.45}
                color="#fbcfe8"
              />
              <Html position={[0, 0.24, 0]} center distanceFactor={14} zIndexRange={[10, 0]}>
                <div className="pointer-events-none rounded-full border border-pink-300/85 bg-pink-950/90 px-1.5 py-0.5 text-[10px] font-black text-pink-100 shadow-md">
                  🛢️
                </div>
              </Html>
            </>
          )}
        </group>
      )}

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
            <torusGeometry args={[0.72, 0.045, 10, 28]} />
            <meshBasicMaterial color="#fde047" transparent opacity={0.85} depthWrite={false} />
          </mesh>
          <Sparkles
            count={14}
            scale={[1.9, 0.9, 4.9]}
            size={2.5}
            speed={0.45}
            color="#fef08a"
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
    </RigidBody>
  );
}
