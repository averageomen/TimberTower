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
  iceSelectIndex?: number;
  isOiledTopLayer?: boolean;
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
  iceSelectIndex = 0,
  isOiledTopLayer = false,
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
  } else if (isPieceOnHandWaiting) {
    tintColor = '#fde68a';
    emissive = '#f59e0b';
    emissiveIntensity = 0.58;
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
    if (isBurningActive) {
      const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * Math.PI * 2);
      mat.color.set('#ff4520');
      mat.emissive.set('#ff0000');
      mat.emissiveIntensity = 0.35 + 0.85 * pulse;
    } else if (isLoosestPinged) {
      const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * Math.PI * 5);
      mat.color.set('#6ee7b7');
      mat.emissive.set('#10b981');
      mat.emissiveIntensity = 0.45 + 0.75 * pulse;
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
      type={isDynamic ? 'dynamic' : 'kinematicPosition'}
      position={block.position}
      quaternion={block.quaternion}
      colliders={false}
      mass={1}
      friction={isOiledTopLayer ? 0.045 : isPooped ? 0.06 : isIceBlock ? 0.09 : isGlued ? 1.4 : 0.65}
      restitution={isBouncy ? 0.78 : 0.05}
      linearDamping={isOiledTopLayer ? 0.11 : isPooped ? 0.13 : isIceBlock ? 0.16 : 0.45}
      angularDamping={isOiledTopLayer ? 0.18 : isPooped ? 0.22 : isIceBlock ? 0.25 : 0.65}
      canSleep={!isIceBlock && !isPooped && !isOiledTopLayer}
      ccd={true}
      onCollisionEnter={(payload) => onBlockCollision(block.id, payload)}
    >
      <CuboidCollider
        args={[BLOCK_WIDTH / 2, BLOCK_HEIGHT / 2, BLOCK_LENGTH / 2]}
        friction={isOiledTopLayer ? 0.045 : isPooped ? 0.06 : isIceBlock ? 0.09 : isGlued ? 1.4 : 0.65}
        restitution={isBouncy ? 0.78 : 0.05}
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

      {isPieceOnHandWaiting && (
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
              🖐️ CLICK &amp; PLACE!
            </div>
          </Html>
        </>
      )}

      {isIllegalHover && !isTargetingPowerUp && (
        <Html position={[0, 0.75, 0]} center distanceFactor={14} zIndexRange={[20, 0]}>
          <div className="pointer-events-none whitespace-nowrap rounded-lg border border-red-400/60 bg-red-950/95 px-2.5 py-1 text-xs font-semibold text-red-100 shadow-lg backdrop-blur">
            {isGlued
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
