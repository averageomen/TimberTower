import { Component, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { OrbitControls, RoundedBox } from '@react-three/drei';
import { ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import {
  CollisionEnterPayload,
  CuboidCollider,
  Physics,
  RapierRigidBody,
  RigidBody,
  useRapier,
} from '@react-three/rapier';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { BlockSoundMaterial, soundEngine } from '../audio/soundEngine';
import {
  BABY_OIL_TOWER_INNER_HALF,
  BabyOilLocalRect,
  BabyOilPuddleState,
  BLOCK_HEIGHT,
  BLOCK_LENGTH,
  BLOCK_WIDTH,
  BLOCKS_PER_LAYER,
  BlockState,
  BotDifficulty,
  clipBabyOilZonesByCoveringBlocks,
  CompactBlockTuple,
  CoopPlaceRequestPayload,
  DivineAscensionEffect,
  getBaseBabyOilLocalRect,
  getHighestOccupiedLayer,
  getSelectableRowCallLayers,
  getValidTopPlacements,
  getZoneCallLayerRange,
  GroupEffortState,
  isBlockSelectable,
  KARATE_SMASH_FLIGHT_MS,
  KARATE_SMASH_IMPACT_MS,
  KarateSmashState,
  LawAndOrderState,
  MirageBlockState,
  MirageHellMistState,
  PigeonLandingState,
  PlacementSlot,
  PowerUpType,
  Quat,
  RAPTURE_RISE_DURATION_MS,
  RaptureState,
  RemoteCoopDragPayload,
  RoomStatus,
  ShimWedgeState,
  SmiteEffectState,
  StandoffElimPayload,
  StandoffHitPayload,
  StandoffHudSnapshot,
  StandoffPosePayload,
  StandoffShotPayload,
  StandoffState,
  ThisAintMineState,
  Vec3,
  ZoneCallTarget,
} from '../types';
import { getBlockTintColor, getBlockWoodMaps, getSmokeCloudMaps } from '../utils/woodTexture';
import { GpuAbilityParticles, VolumetricFogShroud } from './GraphicsEffects3D';
import {
  BabyOilEffect3D,
  DivineAscension3D,
  DivineProtectionAura3D,
  EagleLandingMesh,
  KarateSmashEffect3D,
  LawAndOrderEffect3D,
  MirageHellMist3D,
  PlumpPigeonMesh,
  RaptureBeam3D,
  RowCallHighlight3D,
  ShimWedgeMesh,
  SmiteLightning3D,
} from './AbilityProps3D';
import { JengaBlock } from './JengaBlock';
import { EnvironmentScene } from './EnvironmentScene';
import { StandoffArena3D } from './StandoffArena3D';
import { getBotProfile, rankBotPullCandidates } from '../ai/botBrain';
import {
  BotArchetype,
  getActiveBotModel,
  recordPendingPlacementMetrics,
} from '../ai/botLearning';
import {
  getAdaptiveCounterProfile,
  recordAdaptiveBlockLooseness,
  updateAdaptiveTowerLean,
} from '../ai/adaptiveSession';
import type { LiveReplayBlockTransform } from '../replay/replayRecorder';
import type { ReplayStandoffSnap } from '../replay/replayTypes';

/** Local error boundary around StandoffArena3D so any unexpected GPU/runtime hiccup never crashes the whole app. */
class StandoffErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  componentDidCatch(err: unknown) {
    console.error('[StandoffArena3D] Caught render error:', err);
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

interface JengaTowerProps {
  blocks: BlockState[];
  status: RoomStatus;
  isMyTurn: boolean;
  isGroupEffort?: boolean;
  isPhysicsHost?: boolean;
  myPlayerId?: string | null;
  groupEffort?: GroupEffortState | null;
  wheelSpinActive?: boolean;
  activeBlockId: number | null;
  pieceOnHandBlockId?: number | null;
  powerUpTargeting: PowerUpType | null;
  selectedIceBlockIds?: readonly number[];
  burningBlockId: number | null;
  easyExtractActive: boolean;
  blinkPlaceArmed: boolean;
  smokeScreenActive: boolean;
  activeZoneCall?: ZoneCallTarget | null;
  activeRowCall?: number | number[] | null;
  loosestPingBlockId?: number | null;
  shimWedges?: readonly ShimWedgeState[];
  pigeonLanding?: PigeonLandingState | null;
  mirageHellMist?: MirageHellMistState | null;
  discoFeverActive?: boolean;
  babyOilPuddle?: BabyOilPuddleState | null;
  isSettlingPaused?: boolean;
  raptureState?: RaptureState | null;
  divineInterventionArmed?: boolean;
  divineProtectionActive?: boolean;
  divineAscension?: DivineAscensionEffect | null;
  smiteEffect?: SmiteEffectState | null;
  karateSmash?: KarateSmashState | null;
  lawAndOrder?: LawAndOrderState | null;
  thisAintMine?: ThisAintMineState | null;
  standoff?: StandoffState | null;
  standoffSensitivity?: number;
  isLocalMode?: boolean;
  isBotTurn?: boolean;
  isBotSettling?: boolean;
  botFighterIds?: readonly string[];
  botDifficulty?: BotDifficulty | null;
  botArchetype?: BotArchetype;
  botRiskAppetite?: number;
  botReadyToMove?: boolean;
  botWantsMysteryPowerUp?: boolean;
  botSpeedMultiplier?: number;
  speedrunUrgent?: boolean;
  onBotHoverBlock?: (blockId: number | null) => void;
  onBotClearedTower?: (blockId: number) => void;
  onBotStuckCommitted?: (blockId: number, stuckMs: number) => void;
  standoffPosesRef?: React.MutableRefObject<Map<string, StandoffPosePayload>>;
  standoffShotsRef?: React.MutableRefObject<StandoffShotPayload[]>;
  standoffHitsRef?: React.MutableRefObject<StandoffHitPayload[]>;
  standoffElimsRef?: React.MutableRefObject<StandoffElimPayload[]>;
  onSendStandoffPose?: (pose: StandoffPosePayload) => void;
  onSendStandoffShot?: (shot: StandoffShotPayload) => void;
  onSendStandoffHit?: (hit: StandoffHitPayload) => void;
  onSendStandoffElim?: (elim: StandoffElimPayload) => void;
  onStandoffHudUpdate?: (snapshot: StandoffHudSnapshot) => void;
  onStandoffResolve?: (
    winnerId: string | null,
    loserId: string | null,
    reason: 'ELIMINATED' | 'FELL_OFF' | 'TIMEOUT'
  ) => void;
  onStandoffOutroDone?: () => void;
  replayTransformsRef?: React.MutableRefObject<Map<number, LiveReplayBlockTransform>>;
  replayStandoffRef?: React.MutableRefObject<ReplayStandoffSnap | null>;
  mirageBlocks: MirageBlockState[];
  remoteHoveredBlockId: number | null;
  remoteGrabbedBlockId: number | null;
  remotePhysicsFrames: React.MutableRefObject<Map<number, { pos: THREE.Vector3; quat: THREE.Quaternion }>>;
  remoteCoopDragsRef?: React.MutableRefObject<Map<string, RemoteCoopDragPayload>>;
  pendingCoopReleasesRef?: React.MutableRefObject<CoopPlaceRequestPayload[]>;
  matchResetVersion: number;
  cameraResetTrigger: number;
  onHoverBlock: (blockId: number | null) => void;
  onGrabBlock: (blockId: number, committed: boolean) => void;
  onGrabMirageBlock: () => void;
  onBlockClearedTower: () => void;
  onApplyPowerUp: (
    blockId: number,
    options?: {
      karateSmash?: {
        origin: Vec3;
        quaternion: Quat;
        launchDir: Vec3;
        blastPos: Vec3;
      };
    }
  ) => void;
  onApplyShim?: (blockId: number, wedge: Omit<ShimWedgeState, 'id'>) => void;
  onPigeonPoopBlock?: (blockId: number) => void;
  onEagleGrabBlock?: (blockId: number) => void;
  onHeavenlyDisallow?: (blockId: number) => void;
  onInfernoDisallow?: (blockId: number) => void;
  onDivineInterventionTrigger?: (
    blockId: number,
    transform: { position: Vec3; quaternion: Quat }
  ) => void;
  onFloatingBlockChange?: (blockId: number | null) => void;
  onBlinkPlaceFallback: (blockId: number) => void;
  onKarateFlickComplete: (blockId: number) => void;
  onLawAndOrderComplete?: () => void;
  onCoopDragStream?: (payload: RemoteCoopDragPayload) => void;
  onCoopPlaceRequest?: (payload: CoopPlaceRequestPayload) => void;
  onCoopPlayerPlaced?: (
    playerId: string,
    blockId: number,
    finalTransform: { position: Vec3; quaternion: Quat },
    targetLayer: number,
    targetSlot: number,
    supportBlockIds: number[]
  ) => void;
  onPlaceBlock: (
    blockId: number,
    finalTransform: { position: Vec3; quaternion: Quat },
    targetLayer: number,
    targetSlot: number,
    supportBlockIds: number[]
  ) => void;
  onPhysicsSync: (compactBlocks: CompactBlockTuple[]) => void;
  onSettlingStabilityChange?: (isStill: boolean) => void;
  onCollapse: () => void;
}

type DragPhase = 'IDLE' | 'PULLING' | 'PLACING';

interface DragSession {
  blockId: number;
  phase: DragPhase;
  startBlockPos: THREE.Vector3;
  startHitPoint: THREE.Vector3;
  pullAxis: THREE.Vector3;
  dragPlane: THREE.Plane;
  committed: boolean;
  targetPlacement: PlacementSlot | null;
  alignedWithSlot: boolean;
  hasClearedTop: boolean;
  smoothedTargetPos: THREE.Vector3 | null;
  stagePoint: THREE.Vector3 | null;
  freePlacePos: Vec3 | null;
  yawSteps: number;
  isOnSide: boolean;
  hasCustomRotation: boolean;
  targetQuat: THREE.Quaternion;
}

const _rotMatrix = new THREE.Matrix4();
const _oilInvQuat = new THREE.Quaternion();
const _oilContactLocal = new THREE.Vector3();
const _oilAxisX = new THREE.Vector3();
const _oilAxisY = new THREE.Vector3();
const _oilAxisZ = new THREE.Vector3();
const _oilNormalA = new THREE.Vector3();
const _oilNormalB = new THREE.Vector3();

function getUpwardSurfaceNormalAndHalfThick(
  quat: THREE.Quaternion,
  outNormal: THREE.Vector3
): number {
  _oilAxisX.set(1, 0, 0).applyQuaternion(quat);
  _oilAxisY.set(0, 1, 0).applyQuaternion(quat);
  _oilAxisZ.set(0, 0, 1).applyQuaternion(quat);
  const ay = Math.abs(_oilAxisY.y);
  const ax = Math.abs(_oilAxisX.y);
  const az = Math.abs(_oilAxisZ.y);
  if (ay >= ax && ay >= az) {
    outNormal.copy(_oilAxisY);
    if (outNormal.y < 0) outNormal.negate();
    return BLOCK_HEIGHT / 2;
  }
  if (ax >= az) {
    outNormal.copy(_oilAxisX);
    if (outNormal.y < 0) outNormal.negate();
    return BLOCK_WIDTH / 2;
  }
  outNormal.copy(_oilAxisZ);
  if (outNormal.y < 0) outNormal.negate();
  return BLOCK_LENGTH / 2;
}

function getBlockSoundMaterial(block?: BlockState): BlockSoundMaterial {
  if (!block) return 'WOOD';
  if (block.isTungsten || block.isHeavy) return 'METAL';
  if (block.isGlued) return 'GLUE';
  if (block.effect === 'ICE') return 'ICE';
  return 'WOOD';
}

function getWorldHalfExtents(quat: THREE.Quaternion): {
  hx: number;
  hy: number;
  hz: number;
} {
  _rotMatrix.makeRotationFromQuaternion(quat);
  const e = _rotMatrix.elements;
  const hw = BLOCK_WIDTH / 2;
  const hh = BLOCK_HEIGHT / 2;
  const hl = BLOCK_LENGTH / 2;
  return {
    hx: Math.abs(e[0]) * hw + Math.abs(e[4]) * hh + Math.abs(e[8]) * hl,
    hy: Math.abs(e[1]) * hw + Math.abs(e[5]) * hh + Math.abs(e[9]) * hl,
    hz: Math.abs(e[2]) * hw + Math.abs(e[6]) * hh + Math.abs(e[10]) * hl,
  };
}

function buildPlacementQuaternion(
  yawSteps: number,
  isOnSide: boolean
): THREE.Quaternion {
  const euler = new THREE.Euler(
    0,
    yawSteps * (Math.PI / 2),
    isOnSide ? Math.PI / 2 : 0,
    'YXZ'
  );
  return new THREE.Quaternion().setFromEuler(euler);
}

interface TopBlockBox {
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
}

function driveBodyTowardPose(
  body: RapierRigidBody,
  targetX: number,
  targetY: number,
  targetZ: number,
  targetQuat: THREE.Quaternion,
  maxLinearSpeed = 14
): void {
  const cur = body.translation();
  const vx = THREE.MathUtils.clamp((targetX - cur.x) * 14, -maxLinearSpeed, maxLinearSpeed);
  const vy = THREE.MathUtils.clamp((targetY - cur.y) * 14, -12, 12);
  const vz = THREE.MathUtils.clamp((targetZ - cur.z) * 14, -maxLinearSpeed, maxLinearSpeed);
  body.setLinvel({ x: vx, y: vy, z: vz }, true);

  const curRot = body.rotation();
  const curQuat = new THREE.Quaternion(curRot.x, curRot.y, curRot.z, curRot.w);
  const dq = targetQuat.clone().multiply(curQuat.invert());
  if (dq.w < 0) {
    dq.set(-dq.x, -dq.y, -dq.z, -dq.w);
  }
  const angle = 2 * Math.acos(THREE.MathUtils.clamp(dq.w, -1, 1));
  if (angle > 0.002) {
    const sinHalf = Math.sqrt(Math.max(1e-8, 1 - dq.w * dq.w));
    const speed = Math.min(12, angle * 12);
    body.setAngvel(
      {
        x: (dq.x / sinHalf) * speed,
        y: (dq.y / sinHalf) * speed,
        z: (dq.z / sinHalf) * speed,
      },
      true
    );
  } else {
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
}

function resolveNonOverlappingPlacement(
  desiredX: number,
  desiredZ: number,
  placedQuat: THREE.Quaternion,
  baseSlotY: number,
  nearbyBlocks: TopBlockBox[],
  allowNudge: boolean
): { x: number; y: number; z: number } {
  const { hx, hy, hz } = getWorldHalfExtents(placedQuat);
  const gap = 0.06;
  const maxOffset = 2.25;
  let x = THREE.MathUtils.clamp(desiredX, -maxOffset, maxOffset);
  let z = THREE.MathUtils.clamp(desiredZ, -maxOffset, maxOffset);

  const sameLayerBlocks = nearbyBlocks.filter(
    (b) => b.y > baseSlotY - BLOCK_HEIGHT * 0.4
  );

  const hasHorizontalOverlap = (cx: number, cz: number): boolean => {
    for (const other of sameLayerBlocks) {
      const reqX = hx + other.hx + gap;
      const reqZ = hz + other.hz + gap;
      if (Math.abs(cx - other.x) < reqX && Math.abs(cz - other.z) < reqZ) {
        return true;
      }
    }
    return false;
  };

  // Find closest non-overlapping (x, z) on the current layer without iterative ping-pong
  if (allowNudge && sameLayerBlocks.length > 0 && hasHorizontalOverlap(x, z)) {
    const candidates: Array<{ x: number; z: number }> = [];

    for (const other of sameLayerBlocks) {
      const reqX = hx + other.hx + gap;
      const reqZ = hz + other.hz + gap;
      candidates.push(
        { x: other.x + reqX, z },
        { x: other.x - reqX, z },
        { x, z: other.z + reqZ },
        { x, z: other.z - reqZ }
      );
    }

    const xVals = [x, -1.5, 0, 1.5];
    const zVals = [z, -1.5, 0, 1.5];
    for (const other of sameLayerBlocks) {
      const reqX = hx + other.hx + gap;
      const reqZ = hz + other.hz + gap;
      xVals.push(other.x + reqX, other.x - reqX);
      zVals.push(other.z + reqZ, other.z - reqZ);
    }
    for (const cx of xVals) {
      for (const cz of zVals) {
        candidates.push({ x: cx, z: cz });
      }
    }

    for (let gx = -2.1; gx <= 2.11; gx += 0.525) {
      for (let gz = -2.1; gz <= 2.11; gz += 0.525) {
        candidates.push({ x: gx, z: gz });
      }
    }

    let bestDistSq = Infinity;
    let bestX = x;
    let bestZ = z;
    let found = false;

    for (const c of candidates) {
      if (Math.abs(c.x) > maxOffset || Math.abs(c.z) > maxOffset) continue;
      if (hasHorizontalOverlap(c.x, c.z)) continue;
      const distSq = (c.x - x) * (c.x - x) + (c.z - z) * (c.z - z);
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestX = c.x;
        bestZ = c.z;
        found = true;
      }
    }

    if (found) {
      x = bestX;
      z = bestZ;
    }
  }

  // Compute exact support surface Y beneath (x, z); ignore minor settling jitter on the layer below
  let supportSurfaceY = Math.max(0, baseSlotY - BLOCK_HEIGHT / 2);
  for (const other of nearbyBlocks) {
    const topY = other.y + other.hy;
    if (topY <= baseSlotY - BLOCK_HEIGHT * 0.25) continue;
    const ox = hx + other.hx - Math.abs(x - other.x);
    const oz = hz + other.hz - Math.abs(z - other.z);
    if (ox > 0.04 && oz > 0.04 && topY > supportSurfaceY) {
      supportSurfaceY = topY;
    }
  }

  return {
    x,
    y: supportSurfaceY + hy + 0.04,
    z,
  };
}

function SmokeScreenCloud({ towerTopY }: { towerTopY: number }) {
  const puffsGroupRef = useRef<THREE.Group>(null);
  const cloudHeight = Math.max(5.6, towerTopY * 0.58);
  const cloudMaps = useMemo(() => getSmokeCloudMaps(), []);

  const puffs = useMemo(() => {
    const items: Array<{
      angle: number;
      radius: number;
      yNorm: number;
      scale: number;
      speed: number;
      rotSpeed: number;
      color: string;
    }> = [];
    // Thick, moody charcoal-slate smoke bank (dark & dense so blocks cannot be seen through it!)
    const palette = ['#1b242b', '#232e37', '#2b3842', '#171f26', '#33414d'];
    const total = 84;
    for (let i = 0; i < total; i++) {
      // Reserve top 14 puffs to form a thick billowing smoke crown sealing the top view seamlessly
      const isCrown = i >= total - 14;
      const ring = i % 4;
      const radius = isCrown
        ? 1.55 + ((i * 13) % 10) * 0.22
        : ring === 0
          ? 1.45
          : ring === 1
            ? 2.45
            : ring === 2
              ? 3.35
              : 4.15;
      items.push({
        angle: (i * 2.39996) % (Math.PI * 2),
        radius: radius + ((i * 17) % 10) * 0.05,
        yNorm: isCrown ? 0.88 + ((i % 4) * 0.04) : (i + 0.5) / (total - 14),
        scale: isCrown ? 5.2 : ring === 0 ? 5.8 : ring === 1 ? 5.6 : ring === 2 ? 5.2 : 4.5,
        speed: (i % 2 === 0 ? 1 : -1) * (0.14 + (i % 5) * 0.03),
        rotSpeed: (i % 2 === 0 ? 1 : -1) * (0.18 + (i % 4) * 0.07),
        color: palette[i % palette.length],
      });
    }
    return items;
  }, []);

  useFrame(({ clock }) => {
    if (!puffsGroupRef.current) return;
    const t = clock.getElapsedTime();
    puffsGroupRef.current.children.forEach((child, idx) => {
      const p = puffs[idx];
      if (!p) return;
      const a = p.angle + t * p.speed;
      child.position.set(
        Math.cos(a) * p.radius,
        0.5 + p.yNorm * cloudHeight + Math.sin(t * 0.9 + idx) * 0.22,
        Math.sin(a) * p.radius
      );
      const breathe = p.scale * (0.95 + Math.sin(t * 1.1 + idx * 0.7) * 0.08);
      child.scale.set(breathe * 1.15, breathe * 0.94, 1);
      const sp = child as THREE.Sprite;
      if (sp.material) {
        (sp.material as THREE.SpriteMaterial).rotation = idx * 0.9 + t * p.rotSpeed;
      }
    });
  });

  return (
    <group>
      {/* Dense Volumetric GLSL Smoke Shroud (100% opaque core over tower, soft wispy outer edges) */}
      <VolumetricFogShroud
        topRadius={3.45}
        bottomRadius={4.05}
        height={cloudHeight + 0.6}
        position={[0, cloudHeight * 0.5 + 0.15, 0]}
        colorDeep="#11181f"
        colorLit="#2d3a46"
        colorRim="#64748b"
        opacity={1.0}
        speed={0.42}
        emissiveBoost={0.02}
      />

      {/* Thick Overlapping Alpha-Mapped Billowing Smoke Clouds (zero peek-through from any angle) */}
      <group ref={puffsGroupRef}>
        {puffs.map((p, idx) => (
          <sprite key={idx} raycast={() => null}>
            <spriteMaterial
              map={cloudMaps.map}
              alphaMap={cloudMaps.alphaMap}
              color={p.color}
              transparent
              opacity={0.96}
              depthWrite={false}
            />
          </sprite>
        ))}
      </group>

      {/* Subtle Rising GPU Smoke Wisps */}
      <GpuAbilityParticles
        count={64}
        bounds={[8.6, cloudHeight + 2.4, 8.6]}
        position={[0, cloudHeight * 0.58 + 0.4, 0]}
        colorA="#94a3b8"
        colorB="#334155"
        speed={0.52}
        size={34}
        hdrBoost={0.72}
        mode="RISE"
        seedOffset={404}
      />
    </group>
  );
}

function MirageBlockMesh({
  mirage,
  isDynamic,
  yankStartedAt,
  canGrab,
  onGrab,
}: {
  mirage: MirageBlockState;
  isDynamic: boolean;
  yankStartedAt: number | null;
  canGrab: boolean;
  onGrab: () => void;
}) {
  const { gl } = useThree();
  const bodyRef = useRef<RapierRigidBody | null>(null);
  const yankedAppliedRef = useRef(false);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    return () => {
      if (gl.domElement.style.cursor === 'grab') {
        gl.domElement.style.cursor = 'auto';
      }
    };
  }, [gl.domElement]);

  // Match real JengaBlock wood maps & apply only a very subtle tint shift so it blends in seamlessly
  const woodMaps = useMemo(() => getBlockWoodMaps(mirage.id % 6), [mirage.id]);
  const subtleTint = useMemo(() => {
    const base = new THREE.Color(getBlockTintColor(mirage.id));
    base.lerp(new THREE.Color('#cfc6ba'), 0.12);
    return `#${base.getHexString()}`;
  }, [mirage.id]);

  // Trigger upward physics yank on the mirage rigid body when grabbed
  useEffect(() => {
    if (yankStartedAt !== null && !yankedAppliedRef.current) {
      yankedAppliedRef.current = true;
      const body = bodyRef.current;
      if (body) {
        body.wakeUp();
        body.setLinvel({ x: 0, y: 22, z: 0 }, true);
        body.setAngvel({ x: 11, y: 5, z: 9 }, true);
      }
    } else if (yankStartedAt === null) {
      yankedAppliedRef.current = false;
    }
  }, [yankStartedAt]);

  return (
    <RigidBody
      ref={bodyRef}
      name="mirage-block"
      type={isDynamic || yankStartedAt !== null ? 'dynamic' : 'kinematicPosition'}
      position={mirage.position}
      quaternion={mirage.quaternion}
      colliders={false}
      mass={0.35}
      friction={0.62}
      restitution={0.01}
      linearDamping={1.1}
      angularDamping={1.4}
      canSleep={true}
      ccd={true}
    >
      {/* Slightly inset collider so spawning inside an empty gap never pushes or breaks neighboring blocks */}
      <CuboidCollider
        args={[
          BLOCK_WIDTH / 2 - 0.035,
          BLOCK_HEIGHT / 2 - 0.014,
          BLOCK_LENGTH / 2 - 0.035,
        ]}
        friction={0.62}
        restitution={0.01}
      />

      <RoundedBox
        args={[BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_LENGTH]}
        radius={0.04}
        smoothness={3}
        castShadow
        receiveShadow
        onPointerOver={(e) => {
          e.stopPropagation();
          if (!canGrab) return;
          setHovered(true);
          gl.domElement.style.cursor = 'grab';
          soundEngine.playHover(true, 'WOOD');
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered(false);
          gl.domElement.style.cursor = 'auto';
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.button !== 0 || !canGrab || yankStartedAt !== null) return;
          onGrab();
        }}
      >
        <meshStandardMaterial
          map={woodMaps.map}
          bumpMap={woodMaps.bumpMap}
          bumpScale={0.012}
          roughnessMap={woodMaps.roughnessMap}
          roughness={0.62}
          metalness={0.03}
          color={hovered && canGrab ? '#fef08a' : subtleTint}
          emissive={hovered && canGrab ? '#f59e0b' : '#000000'}
          emissiveIntensity={hovered && canGrab ? 0.28 : 0}
        />
      </RoundedBox>
    </RigidBody>
  );
}

function TowerPhysicsContent({
  blocks,
  status,
  isMyTurn,
  isGroupEffort = false,
  isPhysicsHost = true,
  myPlayerId = null,
  groupEffort = null,
  wheelSpinActive = false,
  activeBlockId,
  pieceOnHandBlockId = null,
  powerUpTargeting,
  selectedIceBlockIds = [],
  burningBlockId,
  easyExtractActive,
  blinkPlaceArmed,
  smokeScreenActive,
  activeZoneCall = null,
  activeRowCall = null,
  loosestPingBlockId = null,
  shimWedges = [],
  pigeonLanding = null,
  mirageHellMist = null,
  discoFeverActive = false,
  babyOilPuddle = null,
  isSettlingPaused = false,
  raptureState = null,
  divineInterventionArmed = false,
  divineProtectionActive = false,
  divineAscension = null,
  smiteEffect = null,
  karateSmash = null,
  lawAndOrder = null,
  thisAintMine = null,
  standoff = null,
  standoffSensitivity = 1.0,
  isLocalMode = false,
  isBotTurn = false,
  isBotSettling = false,
  botFighterIds,
  botDifficulty = null,
  botArchetype = 'SNIPER',
  botRiskAppetite = 0.45,
  botReadyToMove = false,
  botWantsMysteryPowerUp = false,
  botSpeedMultiplier = 1,
  speedrunUrgent = false,
  onBotHoverBlock,
  onBotClearedTower,
  onBotStuckCommitted,
  standoffPosesRef,
  standoffShotsRef,
  standoffHitsRef,
  standoffElimsRef,
  onSendStandoffPose,
  onSendStandoffShot,
  onSendStandoffHit,
  onSendStandoffElim,
  onStandoffHudUpdate,
  onStandoffResolve,
  onStandoffOutroDone,
  replayTransformsRef,
  replayStandoffRef,
  mirageBlocks,
  remoteHoveredBlockId,
  remoteGrabbedBlockId,
  remotePhysicsFrames,
  remoteCoopDragsRef,
  pendingCoopReleasesRef,
  matchResetVersion,
  cameraResetTrigger,
  onHoverBlock,
  onGrabBlock,
  onGrabMirageBlock,
  onBlockClearedTower,
  onApplyPowerUp,
  onApplyShim,
  onPigeonPoopBlock,
  onEagleGrabBlock,
  onHeavenlyDisallow,
  onInfernoDisallow,
  onDivineInterventionTrigger,
  onFloatingBlockChange,
  onBlinkPlaceFallback,
  onKarateFlickComplete,
  onLawAndOrderComplete,
  onCoopDragStream,
  onCoopPlaceRequest,
  onCoopPlayerPlaced,
  onPlaceBlock,
  onPhysicsSync,
  onSettlingStabilityChange,
  onCollapse,
}: JengaTowerProps) {
  const { camera, pointer, gl } = useThree();
  const isStandoffActive = Boolean(standoff && status === 'PLAYING');
  const [standoffSpectating, setStandoffSpectating] = useState(false);
  const isStandoffParticipant = Boolean(
    isStandoffActive &&
      standoff &&
      myPlayerId &&
      !standoffSpectating &&
      (myPlayerId === standoff.challengerId ||
        myPlayerId === standoff.opponentId ||
        Boolean(standoff.fighters?.some((f) => f.playerId === myPlayerId)))
  );
  const fallbackStandoffPosesRef = useRef<Map<string, StandoffPosePayload>>(new Map());
  const fallbackStandoffShotsRef = useRef<StandoffShotPayload[]>([]);
  const fallbackStandoffHitsRef = useRef<StandoffHitPayload[]>([]);
  const fallbackStandoffElimsRef = useRef<StandoffElimPayload[]>([]);

  useEffect(() => {
    if (!isStandoffActive) {
      setStandoffSpectating(false);
      if (replayStandoffRef) replayStandoffRef.current = null;
    } else {
      setHoveredBlockId(null);
      onHoverBlock(null);
    }
  }, [isStandoffActive, standoff?.id, onHoverBlock, replayStandoffRef]);
  const { world, rapier } = useRapier();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const bodyRefs = useRef<Map<number, RapierRigidBody>>(new Map());
  const glueJointsRef = useRef<Map<string, ReturnType<typeof world.createImpulseJoint>>>(
    new Map()
  );
  const prevEasyExtractRef = useRef<boolean>(false);
  const [easyExtractClearedLocally, setEasyExtractClearedLocally] = useState(false);
  const [mirageYankStartedAt, setMirageYankStartedAt] = useState<number | null>(null);
  const [blinkFlashPos, setBlinkFlashPos] = useState<Vec3 | null>(null);
  const blinkFlashTimeoutRef = useRef<number | null>(null);
  const mirageCollapseTimeoutRef = useRef<number | null>(null);

  const [orbitEnabled, setOrbitEnabled] = useState(true);
  const [hoveredBlockId, setHoveredBlockId] = useState<number | null>(null);
  const [dragBlockId, setDragBlockId] = useState<number | null>(null);
  const [stashedBlockId, setStashedBlockId] = useState<number | null>(null);
  const [raptureReadyId, setRaptureReadyId] = useState<number | null>(null);
  const raptureStartPerfRef = useRef<number>(0);
  const prevRaptureIdRef = useRef<number | null>(null);

  const lastReplaySyncPerfRef = useRef(0);
  useFrame(() => {
    if (!replayTransformsRef) return;
    const nowPerf = performance.now();
    if (nowPerf - lastReplaySyncPerfRef.current < 80) return;
    lastReplaySyncPerfRef.current = nowPerf;
    const map = replayTransformsRef.current;
    map.clear();
    for (const [id, rb] of bodyRefs.current.entries()) {
      try {
        const t = rb.translation();
        const r = rb.rotation();
        map.set(id, {
          id,
          p: [t.x, t.y, t.z],
          q: [r.x, r.y, r.z, r.w],
        });
      } catch {
        // Ignore stale body
      }
    }
  });

  const dragSessionRef = useRef<DragSession | null>(null);
  const botSessionRef = useRef<{
    blockId: number;
    phase: 'INSPECTING' | 'PULLING' | 'PLACING';
    inspectUntilMs: number;
    pullStartedMs: number;
    placeStartedMs: number;
    alignedSinceMs: number | null;
    startBlockPos: THREE.Vector3;
    pullAxis: THREE.Vector3;
    pullSign: 1 | -1;
    pullDistTarget: number;
    committed: boolean;
    hasClearedTop: boolean;
    alignedOverSlot?: boolean;
    returnReceiptSent?: boolean;
    stagePoint: THREE.Vector3;
    chosenPlace: {
      layer: number;
      slot: number;
      pos: Vec3;
      quat: THREE.Quaternion;
      supportArea?: number;
      supportCount?: number;
      balanceErr?: number;
      isFlippedOnSide?: boolean;
    } | null;
    probeBaseline: Array<{ id: number; x: number; z: number; isDirect?: boolean }>;
  } | null>(null);
  const botTriedIdsRef = useRef<Set<number>>(new Set());
  const botProbesUsedRef = useRef<number>(0);
  const botCalmWaitUntilRef = useRef<number>(0);
  const raycasterRef = useRef(new THREE.Raycaster());
  const collapseReportedRef = useRef(false);
  const divineInterventionArmedRef = useRef(divineInterventionArmed);
  divineInterventionArmedRef.current = divineInterventionArmed;
  const onDivineInterventionTriggerRef = useRef(onDivineInterventionTrigger);
  onDivineInterventionTriggerRef.current = onDivineInterventionTrigger;
  const spawnProtectionUntilRef = useRef(performance.now() + 900);
  const lastSyncSentAtRef = useRef(0);
  const prevDynamicRef = useRef(false);
  const pendingPlacementRef = useRef<{
    blockId: number;
    layer: number;
    slot: number;
    dropPos: Vec3;
    finalQuat: THREE.Quaternion;
    releasedAt: number;
    stillSince: number | null;
    isBlink?: boolean;
    blinkAttempt?: number;
    blinkCandidates?: Array<{
      layer: number;
      slot: number;
      pos: Vec3;
      quat: THREE.Quaternion;
    }>;
  } | null>(null);
  const [karateLaunchedSmashId, setKarateLaunchedSmashId] = useState<number | null>(null);
  const [karateCameraLocked, setKarateCameraLocked] = useState(false);
  const karateCamRef = useRef<{
    smashId: number;
    startedPerf: number;
    savedCamPos: THREE.Vector3;
    savedTarget: THREE.Vector3;
    zoomCamPos: THREE.Vector3;
    zoomTarget: THREE.Vector3;
    releasedCollision: boolean;
    cameraReleased: boolean;
    koPlayed: boolean;
    completed: boolean;
  } | null>(null);
  const karateFlickRemovedIdsRef = useRef<Set<number>>(new Set());
  const eaglePoopedIdsRef = useRef<{ eagleId: number; ids: Set<number> }>({
    eagleId: -1,
    ids: new Set(),
  });
  const lawAndOrderAnimRef = useRef<{
    id: number;
    startedPerf: number;
    completed: boolean;
    moves: LawAndOrderState['moves'];
  } | null>(null);
  const lastCoopDragSentAtRef = useRef<number>(0);
  const bouncyBounceCooldownRef = useRef<Map<number, { lastAt: number; hops: number }>>(new Map());
  const settlingEnteredAtRef = useRef<number>(0);
  const settlingPausedRef = useRef<boolean>(false);
  const settlingMovingSinceRef = useRef<number | null>(null);
  const settlingStillSinceRef = useRef<number | null>(null);
  const settlingLastToggleAtRef = useRef<number>(0);
  const settlingSampleAtRef = useRef<number>(0);
  const settlingSamplePosRef = useRef<Map<number, { x: number; y: number; z: number }>>(new Map());
  const settlingNoDispSinceRef = useRef<number | null>(null);
  const placementWatchdogRef = useRef<number | null>(null);
  const hostCoopClearanceRef = useRef<
    Map<
      string,
      {
        blockId: number;
        clearedOutward: boolean;
        clearedTop: boolean;
        outwardDir: THREE.Vector2;
        startY: number;
      }
    >
  >(new Map());
  const pendingCoopPlacementsRef = useRef<
    Map<
      string,
      {
        playerId: string;
        blockId: number;
        layer: number;
        slot: number;
        dropPos: Vec3;
        finalQuat: THREE.Quaternion;
        releasedAt: number;
        stillSince: number | null;
        isBlink?: boolean;
        blinkAttempt?: number;
        blinkCandidates?: Array<{
          layer: number;
          slot: number;
          pos: Vec3;
          quat: THREE.Quaternion;
        }>;
      }
    >
  >(new Map());
  const stashedOrientationRef = useRef<{
    blockId: number;
    yawSteps: number;
    isOnSide: boolean;
    hasCustomRotation: boolean;
    holdPos: THREE.Vector3;
    holdQuat: THREE.Quaternion;
  } | null>(null);

  const tempVecA = useMemo(() => new THREE.Vector3(), []);
  const tempVecB = useMemo(() => new THREE.Vector3(), []);
  const tempCamForward = useMemo(() => new THREE.Vector3(), []);
  const tempCamRight = useMemo(() => new THREE.Vector3(), []);
  const tempQuatA = useMemo(() => new THREE.Quaternion(), []);
  const tempQuatB = useMemo(() => new THREE.Quaternion(), []);
  const keysPressedRef = useRef<Set<string>>(new Set());
  const defaultTarget = useMemo<[number, number, number]>(() => [0, 4.5, 0], []);

  const isLocalSimulator = isGroupEffort
    ? Boolean(isPhysicsHost) && (status === 'PLAYING' || status === 'SETTLING')
    : (isMyTurn || Boolean(isBotTurn) || Boolean(isBotSettling) || Boolean(isLocalMode)) &&
      (status === 'PLAYING' || status === 'SETTLING');

  const canActLocally = isMyTurn && status === 'PLAYING' && !wheelSpinActive;

  const groupEffortLockedByOthers = useMemo(() => {
    const set = new Set<number>();
    if (!isGroupEffort || !groupEffort) return set;
    for (const ps of Object.values(groupEffort.playerStates)) {
      if (ps.playerId !== myPlayerId && !ps.completedRound && ps.activeBlockId !== null) {
        set.add(ps.activeBlockId);
      }
    }
    return set;
  }, [isGroupEffort, groupEffort, myPlayerId]);

  const groupEffortBurningIds = useMemo(() => {
    const set = new Set<number>();
    if (!isGroupEffort || !groupEffort) return set;
    for (const ps of Object.values(groupEffort.playerStates)) {
      if (!ps.completedRound && ps.burningBlock) {
        set.add(ps.burningBlock.blockId);
      }
    }
    return set;
  }, [isGroupEffort, groupEffort]);

  const groupEffortPieceOnHandIds = useMemo(() => {
    const set = new Set<number>();
    if (!isGroupEffort || !groupEffort) return set;
    for (const ps of Object.values(groupEffort.playerStates)) {
      if (!ps.completedRound && ps.pieceOnHandBlockId !== null && ps.pieceOnHandBlockId !== undefined) {
        set.add(ps.pieceOnHandBlockId);
      }
    }
    return set;
  }, [isGroupEffort, groupEffort]);

  const validTopSlots = useMemo(
    () =>
      getValidTopPlacements(
        blocks,
        dragBlockId ?? stashedBlockId ?? activeBlockId
      ),
    [blocks, dragBlockId, stashedBlockId, activeBlockId]
  );

  const towerTopY = useMemo(() => {
    let maxLayer = 17;
    for (const b of blocks) {
      if (
        !b.isRemoved &&
        b.id !== pieceOnHandBlockId &&
        b.id !== raptureState?.blockId &&
        b.id !== thisAintMine?.blockId &&
        !groupEffortPieceOnHandIds.has(b.id) &&
        b.layer > maxLayer
      ) {
        maxLayer = b.layer;
      }
    }
    return (maxLayer + 1) * BLOCK_HEIGHT;
  }, [blocks, pieceOnHandBlockId, raptureState?.blockId, thisAintMine?.blockId, groupEffortPieceOnHandIds]);

  useEffect(() => {
    collapseReportedRef.current = false;
    spawnProtectionUntilRef.current = performance.now() + 1100;
    prevDynamicRef.current = isLocalSimulator;
    dragSessionRef.current = null;
    stashedOrientationRef.current = null;
    pendingPlacementRef.current = null;
    if (placementWatchdogRef.current !== null) {
      window.clearTimeout(placementWatchdogRef.current);
      placementWatchdogRef.current = null;
    }
    pendingCoopPlacementsRef.current.clear();
    hostCoopClearanceRef.current.clear();
    remoteCoopDragsRef?.current.clear();
    if (pendingCoopReleasesRef) pendingCoopReleasesRef.current.length = 0;
    karateCamRef.current = null;
    karateFlickRemovedIdsRef.current.clear();
    lawAndOrderAnimRef.current = null;
    setKarateLaunchedSmashId(null);
    setKarateCameraLocked(false);
    setDragBlockId(null);
    setStashedBlockId(null);
    setRaptureReadyId(null);
    prevRaptureIdRef.current = null;
    setOrbitEnabled(true);
    setEasyExtractClearedLocally(false);
    setMirageYankStartedAt(null);
    setBlinkFlashPos(null);
    if (blinkFlashTimeoutRef.current !== null) {
      window.clearTimeout(blinkFlashTimeoutRef.current);
      blinkFlashTimeoutRef.current = null;
    }
    if (mirageCollapseTimeoutRef.current !== null) {
      window.clearTimeout(mirageCollapseTimeoutRef.current);
      mirageCollapseTimeoutRef.current = null;
    }
    soundEngine.stopSlide();

    for (const joint of glueJointsRef.current.values()) {
      try {
        world.removeImpulseJoint(joint, true);
      } catch {
        // Ignore disposed joints on physics remount
      }
    }
    glueJointsRef.current.clear();

    for (const block of blocks) {
      if (block.isRemoved) continue;
      const body = bodyRefs.current.get(block.id);
      if (!body) continue;
      try {
        if (typeof body.isValid === 'function' && !body.isValid()) continue;
        body.setTranslation(
          { x: block.position[0], y: block.position[1], z: block.position[2] },
          true
        );
        body.setRotation(
          {
            x: block.quaternion[0],
            y: block.quaternion[1],
            z: block.quaternion[2],
            w: block.quaternion[3],
          },
          true
        );
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      } catch {
        bodyRefs.current.delete(block.id);
      }
    }
  }, [matchResetVersion]);

  useEffect(() => {
    if (cameraResetTrigger === 0 || !controlsRef.current) return;
    const midY = Math.max(4.5, towerTopY * 0.55);
    const radial = Math.max(11.5, towerTopY * 0.85 + 3.8);
    camera.position.set(radial, midY + radial * 0.52, radial);
    controlsRef.current.target.set(0, midY, 0);
    controlsRef.current.update();
  }, [camera, cameraResetTrigger, towerTopY]);

  // Sync rigid bodies when switching turn ownership into local dynamic simulation
  useEffect(() => {
    if (isLocalSimulator && !prevDynamicRef.current) {
      for (const block of blocks) {
        if (block.isRemoved) continue;
        const body = bodyRefs.current.get(block.id);
        if (!body) continue;
        try {
          if (typeof body.isValid === 'function' && !body.isValid()) continue;
          const useAuthoritativeHold =
            block.id === thisAintMine?.blockId || block.id === pieceOnHandBlockId;
          const remote = useAuthoritativeHold
            ? undefined
            : remotePhysicsFrames.current.get(block.id);
          const pos = remote
            ? { x: remote.pos.x, y: remote.pos.y, z: remote.pos.z }
            : { x: block.position[0], y: block.position[1], z: block.position[2] };
          const quat = remote
            ? { x: remote.quat.x, y: remote.quat.y, z: remote.quat.z, w: remote.quat.w }
            : {
                x: block.quaternion[0],
                y: block.quaternion[1],
                z: block.quaternion[2],
                w: block.quaternion[3],
              };
          body.setTranslation(pos, true);
          body.setRotation(quat, true);
          body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        } catch {
          bodyRefs.current.delete(block.id);
        }
      }
      spawnProtectionUntilRef.current = performance.now() + 450;
    }
    prevDynamicRef.current = isLocalSimulator;
  }, [isLocalSimulator, blocks, remotePhysicsFrames]);

  // Reset local Easy Extract latch whenever Easy Extract is re-armed
  useEffect(() => {
    if (easyExtractActive) {
      setEasyExtractClearedLocally(false);
    }
  }, [easyExtractActive]);

  const isEasyExtractAnchoring =
    isLocalSimulator &&
    status === 'PLAYING' &&
    easyExtractActive &&
    !easyExtractClearedLocally;

  // When Easy Extract unanchors the tower (block cleared tower), zero out residual velocities cleanly
  useEffect(() => {
    if (prevEasyExtractRef.current && !isEasyExtractAnchoring && isLocalSimulator) {
      for (const block of blocks) {
        if (block.id === dragBlockId || block.id === activeBlockId || block.isRemoved) {
          continue;
        }
        const body = bodyRefs.current.get(block.id);
        if (!body) continue;
        try {
          if (typeof body.isValid === 'function' && !body.isValid()) {
            bodyRefs.current.delete(block.id);
            continue;
          }
          body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          body.setAngvel({ x: 0, y: 0, z: 0 }, true);
          body.wakeUp();
        } catch {
          bodyRefs.current.delete(block.id);
        }
      }
    }
    prevEasyExtractRef.current = isEasyExtractAnchoring;
  }, [isEasyExtractAnchoring, isLocalSimulator, blocks, dragBlockId, activeBlockId]);

  // Notify parent whenever a pulled-out block is floating in mid-air (used by "This ain't mine")
  useEffect(() => {
    onFloatingBlockChange?.(stashedBlockId);
  }, [stashedBlockId, onFloatingBlockChange]);

  // Reset bot probe memory whenever a new bot turn starts or status changes
  useEffect(() => {
    botTriedIdsRef.current.clear();
    botProbesUsedRef.current = 0;
    if (!isBotTurn || status !== 'PLAYING') {
      if (botSessionRef.current) {
        botSessionRef.current = null;
        soundEngine.stopSlide();
        onBotHoverBlock?.(null);
        if (!dragSessionRef.current) {
          setDragBlockId(null);
        }
      }
    }
  }, [isBotTurn, status, matchResetVersion]);

  // Auto-stash a newly received "This ain't mine" hot-potato block for the targeted player (and release it from the previous player)
  const prevThisAintMineIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!thisAintMine || status !== 'PLAYING') {
      prevThisAintMineIdRef.current = null;
      return;
    }
    const changedHotPotato = prevThisAintMineIdRef.current !== thisAintMine.id;
    prevThisAintMineIdRef.current = thisAintMine.id;
    if (changedHotPotato) {
      if (dragSessionRef.current) {
        dragSessionRef.current = null;
        setOrbitEnabled(true);
        soundEngine.stopSlide();
      }
      if (botSessionRef.current) {
        botSessionRef.current = null;
        soundEngine.stopSlide();
        onBotHoverBlock?.(null);
      }
      setDragBlockId(null);
    }
    if (!isMyTurn && !isBotTurn) {
      if (stashedBlockId !== null || dragSessionRef.current) {
        dragSessionRef.current = null;
        stashedOrientationRef.current = null;
        setDragBlockId(null);
        setStashedBlockId(null);
        setOrbitEnabled(true);
        soundEngine.stopSlide();
      }
      return;
    }
    const hotId = thisAintMine.blockId;
    if (
      dragSessionRef.current?.blockId === hotId ||
      pendingPlacementRef.current?.blockId === hotId ||
      stashedBlockId === hotId
    ) {
      return;
    }
    const targetBlock = blocks.find((b) => b.id === hotId && !b.isRemoved);
    if (!targetBlock) return;
    const topSlot = validTopSlots[0];
    const holdPos = new THREE.Vector3(
      targetBlock.position[0],
      Math.max(targetBlock.position[1], (topSlot?.position[1] ?? 9) + 0.85),
      targetBlock.position[2]
    );
    const holdQuat = new THREE.Quaternion(
      targetBlock.quaternion[0],
      targetBlock.quaternion[1],
      targetBlock.quaternion[2],
      targetBlock.quaternion[3]
    );
    spawnProtectionUntilRef.current = Math.max(
      spawnProtectionUntilRef.current,
      performance.now() + 450
    );
    const body = bodyRefs.current.get(hotId);
    if (body) {
      try {
        if (typeof body.isValid !== 'function' || body.isValid()) {
          body.setTranslation({ x: holdPos.x, y: holdPos.y, z: holdPos.z }, true);
          body.setRotation(
            { x: holdQuat.x, y: holdQuat.y, z: holdQuat.z, w: holdQuat.w },
            true
          );
          body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
      } catch {
        // Ignore disposed body
      }
    }
    stashedOrientationRef.current = {
      blockId: hotId,
      yawSteps: topSlot ? topSlot.layer % 2 : targetBlock.layer % 2,
      isOnSide: false,
      hasCustomRotation: false,
      holdPos,
      holdQuat,
    };
    setStashedBlockId(hotId);
  }, [thisAintMine, status, isMyTurn, isBotTurn, blocks, stashedBlockId, validTopSlots]);

  // Auto-stash a newly conjured "Piece on Hand" extra piece in mid-air ready to drag & place immediately
  useEffect(() => {
    if (pieceOnHandBlockId === null || status !== 'PLAYING' || (!isMyTurn && !isBotTurn)) return;
    if (
      dragSessionRef.current?.blockId === pieceOnHandBlockId ||
      pendingPlacementRef.current?.blockId === pieceOnHandBlockId ||
      stashedBlockId === pieceOnHandBlockId
    ) {
      return;
    }
    const spawned = blocks.find((b) => b.id === pieceOnHandBlockId && !b.isRemoved);
    if (!spawned) return;
    spawnProtectionUntilRef.current = Math.max(
      spawnProtectionUntilRef.current,
      performance.now() + 300
    );
    stashedOrientationRef.current = {
      blockId: pieceOnHandBlockId,
      yawSteps: spawned.layer % 2,
      isOnSide: false,
      hasCustomRotation: false,
      holdPos: new THREE.Vector3(
        spawned.position[0],
        spawned.position[1],
        spawned.position[2]
      ),
      holdQuat: new THREE.Quaternion(
        spawned.quaternion[0],
        spawned.quaternion[1],
        spawned.quaternion[2],
        spawned.quaternion[3]
      ),
    };
    setStashedBlockId(pieceOnHandBlockId);
  }, [pieceOnHandBlockId, status, isMyTurn, isBotTurn, blocks, stashedBlockId]);

  // Track newly triggered "The Rapture" levitation start so the block rises smoothly through the solid wood
  useEffect(() => {
    if (!raptureState) {
      prevRaptureIdRef.current = null;
      setRaptureReadyId(null);
      return;
    }
    if (raptureState.id !== prevRaptureIdRef.current) {
      prevRaptureIdRef.current = raptureState.id;
      raptureStartPerfRef.current = performance.now();
      setRaptureReadyId(null);
      spawnProtectionUntilRef.current = Math.max(
        spawnProtectionUntilRef.current,
        performance.now() + RAPTURE_RISE_DURATION_MS + 450
      );
    }
  }, [raptureState]);

  // Track settling phase entry/exit for movement-triggered settling pause & resume
  useEffect(() => {
    if (status === 'SETTLING') {
      settlingEnteredAtRef.current = performance.now();
      settlingPausedRef.current = false;
      settlingMovingSinceRef.current = null;
      settlingStillSinceRef.current = null;
      settlingLastToggleAtRef.current = 0;
      settlingSampleAtRef.current = 0;
      settlingSamplePosRef.current.clear();
      settlingNoDispSinceRef.current = null;
    } else {
      settlingPausedRef.current = false;
      settlingMovingSinceRef.current = null;
      settlingStillSinceRef.current = null;
      settlingSampleAtRef.current = 0;
      settlingSamplePosRef.current.clear();
      settlingNoDispSinceRef.current = null;
    }
  }, [status, matchResetVersion]);

  // Ensure stashed block state clears cleanly whenever turn resets / times out / transitions out of PLAYING
  useEffect(() => {
    if (status !== 'PLAYING' || activeBlockId === null) {
      if (stashedBlockId !== null) {
        stashedOrientationRef.current = null;
        setStashedBlockId(null);
      }
    }
  }, [status, activeBlockId, stashedBlockId]);

  useEffect(() => {
    if (mirageBlocks.length === 0) {
      setMirageYankStartedAt(null);
    }
  }, [mirageBlocks.length]);

  useEffect(() => {
    return () => {
      if (blinkFlashTimeoutRef.current !== null) {
        window.clearTimeout(blinkFlashTimeoutRef.current);
      }
      if (mirageCollapseTimeoutRef.current !== null) {
        window.clearTimeout(mirageCollapseTimeoutRef.current);
      }
      if (placementWatchdogRef.current !== null) {
        window.clearTimeout(placementWatchdogRef.current);
      }
    };
  }, []);

  // Maintain Rapier fixed impulse joints for permanently Superglued blocks
  useEffect(() => {
    if (!isLocalSimulator) {
      for (const joint of glueJointsRef.current.values()) {
        try {
          world.removeImpulseJoint(joint, true);
        } catch {
          // Ignore cleanup errors
        }
      }
      glueJointsRef.current.clear();
      return;
    }

    const activeKeys = new Set<string>();
    const p1 = new THREE.Vector3();
    const p2 = new THREE.Vector3();
    const q1 = new THREE.Quaternion();
    const q2 = new THREE.Quaternion();
    const invQ2 = new THREE.Quaternion();
    const anchor2 = new THREE.Vector3();
    const frame2 = new THREE.Quaternion();

    for (const block of blocks) {
      if (block.isRemoved || !block.isGlued || !block.gluedToBlockIds?.length) continue;
      const bodyA = bodyRefs.current.get(block.id);
      if (!bodyA) continue;

      for (const supportId of block.gluedToBlockIds) {
        if (supportId === block.id) continue;
        const supportBlock = blocks.find((b) => b.id === supportId);
        if (!supportBlock || supportBlock.isRemoved) continue;
        const bodyB = bodyRefs.current.get(supportId);
        if (!bodyB) continue;

        const key = `${block.id}-${supportId}`;
        activeKeys.add(key);
        if (glueJointsRef.current.has(key)) continue;

        try {
          if (
            (typeof bodyA.isValid === 'function' && !bodyA.isValid()) ||
            (typeof bodyB.isValid === 'function' && !bodyB.isValid())
          ) {
            continue;
          }
          const t1 = bodyA.translation();
          const r1 = bodyA.rotation();
          const t2 = bodyB.translation();
          const r2 = bodyB.rotation();
          p1.set(t1.x, t1.y, t1.z);
          p2.set(t2.x, t2.y, t2.z);
          q1.set(r1.x, r1.y, r1.z, r1.w);
          q2.set(r2.x, r2.y, r2.z, r2.w);
          invQ2.copy(q2).invert();
          anchor2.copy(p1).sub(p2).applyQuaternion(invQ2);
          frame2.copy(invQ2).multiply(q1);

          const jointData = rapier.JointData.fixed(
            { x: 0, y: 0, z: 0 },
            { x: 0, y: 0, z: 0, w: 1 },
            { x: anchor2.x, y: anchor2.y, z: anchor2.z },
            { x: frame2.x, y: frame2.y, z: frame2.z, w: frame2.w }
          );
          const joint = world.createImpulseJoint(jointData, bodyA, bodyB, true);
          glueJointsRef.current.set(key, joint);
        } catch {
          // Ignore if bodies are mid-transition or disposed
        }
      }
    }

    for (const [key, joint] of glueJointsRef.current.entries()) {
      if (!activeKeys.has(key)) {
        try {
          world.removeImpulseJoint(joint, true);
        } catch {
          // Ignore
        }
        glueJointsRef.current.delete(key);
      }
    }
  }, [blocks, isLocalSimulator, matchResetVersion, world, rapier]);

  const registerBody = useCallback((blockId: number, body: RapierRigidBody | null) => {
    if (body) {
      bodyRefs.current.set(blockId, body);
    } else {
      bodyRefs.current.delete(blockId);
    }
  }, []);

  const getLiveBody = useCallback((blockId: number): RapierRigidBody | null => {
    const body = bodyRefs.current.get(blockId);
    if (!body) return null;
    try {
      if (typeof body.isValid === 'function' && !body.isValid()) {
        bodyRefs.current.delete(blockId);
        return null;
      }
      return body;
    } catch {
      bodyRefs.current.delete(blockId);
      return null;
    }
  }, []);

  // Immediately purge bodyRefs & Superglue joints for any block marked isRemoved (e.g. Karate Flick / Smite)
  useEffect(() => {
    for (const block of blocks) {
      if (block.isRemoved) {
        for (const [key, joint] of glueJointsRef.current.entries()) {
          const [aStr, bStr] = key.split('-');
          if (Number(aStr) === block.id || Number(bStr) === block.id) {
            try {
              world.removeImpulseJoint(joint, true);
            } catch {
              // Ignore
            }
            glueJointsRef.current.delete(key);
          }
        }
        bodyRefs.current.delete(block.id);
      }
    }
  }, [blocks, world]);

  const canInteractBlock = useCallback(
    (blockId: number) => {
      if (!canActLocally) return false;
      if (lawAndOrder || isStandoffActive) return false;
      if (pendingPlacementRef.current !== null) return false;
      if (groupEffortLockedByOthers.has(blockId)) return false;
      if (activeBlockId !== null && activeBlockId !== blockId) return false;
      return isBlockSelectable(blocks, blockId, activeZoneCall, activeRowCall);
    },
    [
      canActLocally,
      lawAndOrder,
      isStandoffActive,
      groupEffortLockedByOthers,
      activeBlockId,
      blocks,
      activeZoneCall,
      activeRowCall,
    ]
  );

  const triggerCollapseOnce = useCallback(() => {
    if (collapseReportedRef.current) return;
    if (status !== 'PLAYING' && status !== 'SETTLING') return;
    collapseReportedRef.current = true;
    pendingPlacementRef.current = null;
    if (placementWatchdogRef.current !== null) {
      window.clearTimeout(placementWatchdogRef.current);
      placementWatchdogRef.current = null;
    }
    soundEngine.playCollapse();
    onCollapse();
  }, [status, onCollapse]);

  const triggerCollapseOrDivine = useCallback(
    (fallenBlockId?: number) => {
      if (collapseReportedRef.current) return;
      if (status !== 'PLAYING' && status !== 'SETTLING') return;
      if (
        divineInterventionArmedRef.current &&
        onDivineInterventionTriggerRef.current
      ) {
        collapseReportedRef.current = true;
        if (!divineProtectionActive) {
          divineInterventionArmedRef.current = false;
        }
        pendingPlacementRef.current = null;
        if (placementWatchdogRef.current !== null) {
          window.clearTimeout(placementWatchdogRef.current);
          placementWatchdogRef.current = null;
        }
        dragSessionRef.current = null;
        stashedOrientationRef.current = null;
        setDragBlockId(null);
        setStashedBlockId(null);
        setOrbitEnabled(true);
        soundEngine.stopSlide();
        const resolvedId =
          typeof fallenBlockId === 'number'
            ? fallenBlockId
            : activeBlockId ?? blocks.find((b) => !b.isRemoved)?.id ?? 0;
        const body = getLiveBody(resolvedId);
        const fallback = blocks.find((b) => b.id === resolvedId);
        let pos: Vec3 = fallback ? [...fallback.position] : [0, 0.5, 0];
        let quat: Quat = fallback ? [...fallback.quaternion] : [0, 0, 0, 1];
        if (body) {
          try {
            const t = body.translation();
            const r = body.rotation();
            pos = [t.x, Math.max(0.25, t.y), t.z];
            quat = [r.x, r.y, r.z, r.w];
          } catch {
            // Use fallback
          }
        }
        onDivineInterventionTriggerRef.current(resolvedId, { position: pos, quaternion: quat });
        return;
      }
      triggerCollapseOnce();
    },
    [
      status,
      activeBlockId,
      getLiveBody,
      blocks,
      divineProtectionActive,
      triggerCollapseOnce,
    ]
  );

  const buildBlinkCandidates = useCallback(
    (blockId: number) => {
      // Collect live rigid-body boxes for all other tower blocks
      const liveBoxes: Array<{
        x: number;
        y: number;
        z: number;
        hx: number;
        hy: number;
        hz: number;
      }> = [];
      let maxTopSurfaceY = 0;

      for (const b of blocks) {
        if (b.id === blockId || b.isRemoved) continue;
        const ob = getLiveBody(b.id);
        if (!ob) continue;
        try {
          const ot = ob.translation();
          const orot = ob.rotation();
          const oq = new THREE.Quaternion(orot.x, orot.y, orot.z, orot.w);
          const ext = getWorldHalfExtents(oq);
          const topY = ot.y + ext.hy;
          if (topY > maxTopSurfaceY) maxTopSurfaceY = topY;
          liveBoxes.push({ x: ot.x, y: ot.y, z: ot.z, hx: ext.hx, hy: ext.hy, hz: ext.hz });
        } catch {
          bodyRefs.current.delete(b.id);
        }
      }

      const rawCandidates: Array<{
        layer: number;
        slot: number;
        x: number;
        z: number;
        baseY: number;
        quat: THREE.Quaternion;
        layerPenalty: number;
      }> = [];

      // 1. Scan the top several layers (up to 3 layers below the highest occupied block)
      //    so if 1-2 blocks were stacked early onto a partial layer, we STILL find all open,
      //    sky-visible space on the lower incomplete layer(s) instead of stacking only on the highest block!
      const orderedSlots = [...validTopSlots].sort(
        (a, b) => Math.abs(a.slot - 1) - Math.abs(b.slot - 1)
      );
      const topOccupiedLayer = Math.max(
        0,
        Math.round(maxTopSurfaceY / BLOCK_HEIGHT) - 1
      );
      const baseLayer = orderedSlots[0]?.layer ?? topOccupiedLayer + 1;
      const scanMinLayer = Math.max(0, topOccupiedLayer - 3);
      const scanMaxLayer = Math.max(baseLayer + 1, topOccupiedLayer + 1);

      for (const s of orderedSlots) {
        const q = new THREE.Quaternion(
          s.quaternion[0],
          s.quaternion[1],
          s.quaternion[2],
          s.quaternion[3]
        );
        rawCandidates.push({
          layer: s.layer,
          slot: s.slot,
          x: s.position[0],
          z: s.position[2],
          baseY: s.position[1],
          quat: q,
          layerPenalty: 0,
        });
      }

      for (let L = scanMinLayer; L <= scanMaxLayer; L++) {
        const layerY = BLOCK_HEIGHT / 2 + L * BLOCK_HEIGHT;
        const stdQ = buildPlacementQuaternion(L % 2, false);
        const isOdd = L % 2 === 1;
        for (const slot of [1, 0, 2]) {
          const offset = (slot - 1) * (BLOCK_WIDTH + 0.02);
          rawCandidates.push({
            layer: L,
            slot,
            x: isOdd ? 0 : offset,
            z: isOdd ? offset : 0,
            baseY: layerY,
            quat: stdQ,
            layerPenalty: 0,
          });
        }
        // Also probe perpendicular orientation on partial layers in case a crooked/off-grid brick left room
        if (L <= topOccupiedLayer) {
          const altQ = buildPlacementQuaternion((L + 1) % 2, false);
          const altOdd = (L + 1) % 2 === 1;
          for (const slot of [1, 0, 2]) {
            const offset = (slot - 1) * (BLOCK_WIDTH + 0.02);
            rawCandidates.push({
              layer: L,
              slot,
              x: altOdd ? 0 : offset,
              z: altOdd ? offset : 0,
              baseY: layerY,
              quat: altQ,
              layerPenalty: 0.85,
            });
          }
        }
      }

      // 2. Fallback: live-centroid spot on the highest supporting surface (only used if no lower open space exists)
      const nextLayer = topOccupiedLayer + 1;
      const nextQ = buildPlacementQuaternion(nextLayer % 2, false);
      const topSupportBoxes = liveBoxes.filter(
        (b) => b.y + b.hy >= maxTopSurfaceY - BLOCK_HEIGHT * 1.15
      );
      if (topSupportBoxes.length > 0) {
        const avgX =
          topSupportBoxes.reduce((acc, b) => acc + b.x, 0) / topSupportBoxes.length;
        const avgZ =
          topSupportBoxes.reduce((acc, b) => acc + b.z, 0) / topSupportBoxes.length;
        rawCandidates.push({
          layer: nextLayer,
          slot: 1,
          x: THREE.MathUtils.clamp(avgX, -2.1, 2.1),
          z: THREE.MathUtils.clamp(avgZ, -2.1, 2.1),
          baseY: maxTopSurfaceY + BLOCK_HEIGHT / 2,
          quat: nextQ,
          layerPenalty: 2.5,
        });
        rawCandidates.push({
          layer: nextLayer,
          slot: 1,
          x: THREE.MathUtils.clamp(avgX, -2.1, 2.1),
          z: THREE.MathUtils.clamp(avgZ, -2.1, 2.1),
          baseY: maxTopSurfaceY + BLOCK_HEIGHT / 2,
          quat: buildPlacementQuaternion((nextLayer + 1) % 2, false),
          layerPenalty: 3.1,
        });
      }

      const scored: Array<{
        layer: number;
        slot: number;
        pos: Vec3;
        quat: THREE.Quaternion;
        score: number;
        supportArea: number;
        supportCount: number;
        balanceErr: number;
      }> = [];
      const fallbackCantilevered: typeof scored = [];
      const placeWeights = getActiveBotModel().placementWeights;

      // Detect any lower 1-block bottleneck pillars so we don't stack overhanging the unsupported side!
      const layerMap = new Map<number, Array<{ x: number; z: number }>>();
      for (const b of blocks) {
        if (b.id === blockId || b.isRemoved || b.layer >= baseLayer) continue;
        const ob = getLiveBody(b.id);
        let bx = b.position[0];
        let bz = b.position[2];
        if (ob) {
          try {
            const ot = ob.translation();
            bx = ot.x;
            bz = ot.z;
          } catch {
            // fallback
          }
        }
        const arr = layerMap.get(b.layer) ?? [];
        arr.push({ x: bx, z: bz });
        layerMap.set(b.layer, arr);
      }
      const singlePillars: Array<{ x: number; z: number }> = [];
      for (const arr of layerMap.values()) {
        if (arr.length === 1) singlePillars.push(arr[0]);
      }

      for (const cand of rawCandidates) {
        const nearby = liveBoxes.filter((b) => b.y >= cand.baseY - BLOCK_HEIGHT * 2.2);
        const resolved = resolveNonOverlappingPlacement(
          cand.x,
          cand.z,
          cand.quat,
          cand.baseY,
          nearby,
          true
        );
        const ext = getWorldHalfExtents(cand.quat);
        const bottomY = resolved.y - ext.hy;

        // Compute true physical support area and support centroid directly underneath resolved pose
        let supportArea = 0;
        let weightedX = 0;
        let weightedZ = 0;
        let supportCount = 0;
        for (const b of liveBoxes) {
          const bTop = b.y + b.hy;
          if (Math.abs(bTop - bottomY) > 0.24) continue;
          const ox = Math.min(resolved.x + ext.hx, b.x + b.hx) - Math.max(resolved.x - ext.hx, b.x - b.hx);
          const oz = Math.min(resolved.z + ext.hz, b.z + b.hz) - Math.max(resolved.z - ext.hz, b.z - b.hz);
          if (ox > 0.05 && oz > 0.05) {
            const area = ox * oz;
            const cx = (Math.min(resolved.x + ext.hx, b.x + b.hx) + Math.max(resolved.x - ext.hx, b.x - b.hx)) / 2;
            const cz = (Math.min(resolved.z + ext.hz, b.z + b.hz) + Math.max(resolved.z - ext.hz, b.z - b.hz)) / 2;
            supportArea += area;
            weightedX += cx * area;
            weightedZ += cz * area;
            supportCount++;
          }
        }

        if (supportArea < 0.75) continue;

        // Ensure zero same-layer collision overlap AND open sky above (no overhanging block blocking vertical drop)
        let collidesSameLayer = false;
        let blockedFromAbove = false;
        for (const b of liveBoxes) {
          const ox = ext.hx + b.hx - Math.abs(resolved.x - b.x);
          const oz = ext.hz + b.hz - Math.abs(resolved.z - b.z);
          if (Math.abs(b.y - resolved.y) <= BLOCK_HEIGHT * 0.55) {
            if (ox > 0.02 && oz > 0.02) {
              collidesSameLayer = true;
              break;
            }
          } else if (b.y > resolved.y + BLOCK_HEIGHT * 0.45) {
            if (ox > -0.06 && oz > -0.06) {
              blockedFromAbove = true;
              break;
            }
          }
        }
        if (collidesSameLayer || blockedFromAbove) continue;

        const supCx = weightedX / supportArea;
        const supCz = weightedZ / supportArea;
        const balanceErr = Math.hypot(resolved.x - supCx, resolved.z - supCz);
        let bottleneckPenalty = 0;
        for (const sp of singlePillars) {
          bottleneckPenalty += Math.hypot(resolved.x - sp.x, resolved.z - sp.z) * 2.4;
        }
        // Prevent parallel-on-1-block stacking (e.g. supportArea=6.75 on 1 brick) from outscoring 2-3 brick support
        const effectiveSupportArea =
          supportCount <= 1 ? Math.min(supportArea, 2.4) : supportArea;
        const singleSupportPenalty = supportCount <= 1 ? 26 : 0;
        const score =
          effectiveSupportArea * placeWeights.supportAreaGain +
          supportCount * placeWeights.supportCountGain -
          balanceErr * placeWeights.balanceErrorPenalty -
          bottleneckPenalty -
          singleSupportPenalty -
          cand.layerPenalty;

        const resolvedLayer = Math.max(
          0,
          Math.round((resolved.y - BLOCK_HEIGHT / 2) / BLOCK_HEIGHT)
        );
        const entry = {
          layer: resolvedLayer,
          slot: cand.slot,
          pos: [resolved.x, resolved.y - 0.02, resolved.z] as Vec3,
          quat: cand.quat,
          score,
          supportArea,
          supportCount,
          balanceErr,
        };
        // Reject cantilevered overhang > 0.40 units (telemetry shows balanceErr >= 0.45 has a 75% collapse rate!)
        if (balanceErr <= 0.4) {
          scored.push(entry);
        } else {
          fallbackCantilevered.push(entry);
        }
      }

      if (scored.length === 0 && fallbackCantilevered.length > 0) {
        fallbackCantilevered.sort((a, b) => a.balanceErr - b.balanceErr);
        scored.push(fallbackCantilevered[0]);
      }

      // Strongly prefer filling open, well-supported space on the LOWEST open top layer
      // rather than stacking even higher onto a single protruding pinnacle block!
      if (scored.length > 1) {
        const solidScored = scored.filter((e) => e.supportArea >= 1.8);
        const refPool = solidScored.length > 0 ? solidScored : scored;
        const lowestOpenLayer = Math.min(...refPool.map((e) => e.layer));
        for (const e of scored) {
          if (e.layer > lowestOpenLayer) {
            e.score -= (e.layer - lowestOpenLayer) * 14.0;
          }
        }
      }

      scored.sort((a, b) => b.score - a.score);

      // Deduplicate nearly identical spots so each of the 5 blink retries tries a meaningfully different pose
      const unique: Array<{
        layer: number;
        slot: number;
        pos: Vec3;
        quat: THREE.Quaternion;
        supportArea?: number;
        supportCount?: number;
        balanceErr?: number;
      }> = [];
      for (const item of scored) {
        const dup = unique.some(
          (u) =>
            Math.hypot(u.pos[0] - item.pos[0], u.pos[2] - item.pos[2]) < 0.25 &&
            Math.abs(u.pos[1] - item.pos[1]) < 0.2 &&
            Math.abs(u.quat.dot(item.quat)) > 0.98
        );
        if (!dup) {
          unique.push({
            layer: item.layer,
            slot: item.slot,
            pos: item.pos,
            quat: item.quat,
            supportArea: item.supportArea,
            supportCount: item.supportCount,
            balanceErr: item.balanceErr,
          });
        }
      }

      if (unique.length === 0 && orderedSlots[0]) {
        const fallback = orderedSlots[0];
        unique.push({
          layer: fallback.layer,
          slot: fallback.slot,
          pos: [fallback.position[0], fallback.position[1] + 0.03, fallback.position[2]],
          quat: new THREE.Quaternion(
            fallback.quaternion[0],
            fallback.quaternion[1],
            fallback.quaternion[2],
            fallback.quaternion[3]
          ),
        });
      }

      return unique;
    },
    [blocks, validTopSlots]
  );

  const commitPendingPlacementNow = useCallback(
    (
      pend: NonNullable<typeof pendingPlacementRef.current>,
      commitFn: (
        blockId: number,
        finalTransform: { position: Vec3; quaternion: Quat },
        targetLayer: number,
        targetSlot: number,
        supportBlockIds: number[]
      ) => void
    ) => {
      const placedBody = getLiveBody(pend.blockId);
      let pos: Vec3 = pend.dropPos;
      let quat: Quat = [
        pend.finalQuat.x,
        pend.finalQuat.y,
        pend.finalQuat.z,
        pend.finalQuat.w,
      ];
      const supportBlockIds: number[] = [];

      if (placedBody) {
        try {
          const t = placedBody.translation();
          const r = placedBody.rotation();
          pos = [t.x, t.y, t.z];
          quat = [r.x, r.y, r.z, r.w];
          tempQuatA.set(r.x, r.y, r.z, r.w);
          const placedExt = getWorldHalfExtents(tempQuatA);
          const placedBottomY = t.y - placedExt.hy;
          for (const other of blocks) {
            if (other.id === pend.blockId || other.isRemoved) continue;
            const otherBody = getLiveBody(other.id);
            if (!otherBody) continue;
            try {
              const ot = otherBody.translation();
              const orot = otherBody.rotation();
              tempQuatB.set(orot.x, orot.y, orot.z, orot.w);
              const otherExt = getWorldHalfExtents(tempQuatB);
              const otherTopY = ot.y + otherExt.hy;
              if (Math.abs(otherTopY - placedBottomY) > 0.35) continue;
              const ox = placedExt.hx + otherExt.hx - Math.abs(t.x - ot.x);
              const oz = placedExt.hz + otherExt.hz - Math.abs(t.z - ot.z);
              if (ox > 0.02 && oz > 0.02) {
                supportBlockIds.push(other.id);
              }
            } catch {
              bodyRefs.current.delete(other.id);
            }
          }
        } catch {
          bodyRefs.current.delete(pend.blockId);
        }
      }

      commitFn(
        pend.blockId,
        { position: pos, quaternion: quat },
        pend.layer,
        pend.slot,
        supportBlockIds
      );
    },
    [blocks, getLiveBody, tempQuatA, tempQuatB]
  );

  // Background-safe watchdog so dropped blocks STILL register even if requestAnimationFrame is throttled while unfocused
  const schedulePlacementWatchdog = useCallback(
    (delayMs: number) => {
      if (placementWatchdogRef.current !== null) {
        window.clearTimeout(placementWatchdogRef.current);
      }
      placementWatchdogRef.current = window.setTimeout(() => {
        placementWatchdogRef.current = null;
        const pend = pendingPlacementRef.current;
        if (!pend || status !== 'PLAYING' || !isLocalSimulator || collapseReportedRef.current) {
          return;
        }
        pendingPlacementRef.current = null;
        commitPendingPlacementNow(pend, onPlaceBlock);
      }, delayMs);
    },
    [status, isLocalSimulator, commitPendingPlacementNow, onPlaceBlock]
  );

  // Host watchdog for remote Group Effort teammates' dropped blocks when Host window is unfocused
  useEffect(() => {
    if (!isLocalSimulator || !isGroupEffort || status !== 'PLAYING') return;
    const interval = window.setInterval(() => {
      const nowMs = performance.now();
      for (const [remotePlayerId, pend] of pendingCoopPlacementsRef.current.entries()) {
        if (nowMs - pend.releasedAt >= 1500) {
          pendingCoopPlacementsRef.current.delete(remotePlayerId);
          commitPendingPlacementNow(pend, (bid, transform, layer, slot, supports) => {
            onCoopPlayerPlaced?.(remotePlayerId, bid, transform, layer, slot, supports);
          });
        }
      }
    }, 450);
    return () => window.clearInterval(interval);
  }, [isLocalSimulator, isGroupEffort, status, commitPendingPlacementNow, onCoopPlayerPlaced]);

  const performBlinkPlace = useCallback(
    (
      blockId: number,
      attemptNumber = 1,
      existingCandidates?: Array<{
        layer: number;
        slot: number;
        pos: Vec3;
        quat: THREE.Quaternion;
      }>
    ) => {
      // Non-host player in online Group Effort delegates authoritative Blink Place to Host
      if (isGroupEffort && !isLocalSimulator && myPlayerId && onCoopPlaceRequest) {
        dragSessionRef.current = null;
        stashedOrientationRef.current = null;
        setDragBlockId(null);
        setStashedBlockId(null);
        setOrbitEnabled(true);
        soundEngine.stopSlide();
        soundEngine.playBlinkTeleport(true);
        gl.domElement.style.cursor = 'auto';
        onCoopPlaceRequest({
          playerId: myPlayerId,
          blockId,
          dropPos: [0, 0, 0],
          quaternion: [0, 0, 0, 1],
          layer: 0,
          slot: 1,
          isBlink: true,
        });
        return;
      }

      const body = getLiveBody(blockId);
      if (!body) return;

      const candidates =
        existingCandidates && existingCandidates.length > 0
          ? existingCandidates
          : buildBlinkCandidates(blockId);
      const chosen = candidates[(attemptNumber - 1) % candidates.length];
      if (!chosen) {
        pendingPlacementRef.current = null;
        onBlinkPlaceFallback(blockId);
        return;
      }

      const dropPos: Vec3 = [chosen.pos[0], chosen.pos[1] + 0.015, chosen.pos[2]];
      const finalQuat = chosen.quat.clone();

      body.setTranslation({ x: dropPos[0], y: dropPos[1], z: dropPos[2] }, true);
      body.setRotation(
        { x: finalQuat.x, y: finalQuat.y, z: finalQuat.z, w: finalQuat.w },
        true
      );
      body.setLinvel({ x: 0, y: -0.05, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      body.wakeUp();

      dragSessionRef.current = null;
      stashedOrientationRef.current = null;
      setDragBlockId(null);
      setStashedBlockId(null);
      setOrbitEnabled(true);
      soundEngine.stopSlide();
      soundEngine.playBlinkTeleport(true);
      gl.domElement.style.cursor = 'auto';

      setBlinkFlashPos(dropPos);
      if (blinkFlashTimeoutRef.current !== null) {
        window.clearTimeout(blinkFlashTimeoutRef.current);
      }
      blinkFlashTimeoutRef.current = window.setTimeout(() => {
        setBlinkFlashPos(null);
        blinkFlashTimeoutRef.current = null;
      }, 480);

      pendingPlacementRef.current = {
        blockId,
        layer: chosen.layer,
        slot: chosen.slot,
        dropPos,
        finalQuat,
        releasedAt: performance.now(),
        stillSince: null,
        isBlink: true,
        blinkAttempt: attemptNumber,
        blinkCandidates: candidates,
      };
      schedulePlacementWatchdog(2400);
    },
    [
      buildBlinkCandidates,
      getLiveBody,
      gl.domElement,
      isGroupEffort,
      isLocalSimulator,
      myPlayerId,
      onBlinkPlaceFallback,
      onCoopPlaceRequest,
      schedulePlacementWatchdog,
    ]
  );

  // If Blink Place is activated while an extracted block is already stashed or in PLACING phase, teleport immediately
  useEffect(() => {
    if (!blinkPlaceArmed || (!isLocalSimulator && !(isGroupEffort && isMyTurn)) || status !== 'PLAYING') {
      return;
    }
    if (pendingPlacementRef.current !== null) return;
    const session = dragSessionRef.current;
    if (session && session.phase === 'PLACING') {
      performBlinkPlace(session.blockId);
      return;
    }
    if (botSessionRef.current && botSessionRef.current.phase === 'PLACING') {
      const bid = botSessionRef.current.blockId;
      botSessionRef.current = null;
      performBlinkPlace(bid);
      return;
    }
    if (stashedBlockId !== null) {
      performBlinkPlace(stashedBlockId);
    }
  }, [blinkPlaceArmed, isLocalSimulator, isGroupEffort, isMyTurn, status, stashedBlockId, performBlinkPlace]);

  const handleMirageTrapGrab = useCallback(() => {
    if (!canActLocally || mirageBlocks.length === 0) return;
    soundEngine.unlock();
    soundEngine.stopSlide();
    soundEngine.playMirageTrap(true);
    setMirageYankStartedAt(performance.now());
    dragSessionRef.current = null;
    setDragBlockId(null);
    setStashedBlockId(null);
    setRaptureReadyId(null);
    prevRaptureIdRef.current = null;
    setOrbitEnabled(true);
    gl.domElement.style.cursor = 'auto';

    // Yank the entire tower violently upward so it explodes and collapses
    for (const block of blocks) {
      if (block.isRemoved) continue;
      const body = getLiveBody(block.id);
      if (!body) continue;
      try {
        body.wakeUp();
        const angle = Math.random() * Math.PI * 2;
        const spread = 2.6 + Math.random() * 4.5;
        body.setLinvel(
          {
            x: Math.cos(angle) * spread,
            y: 9.5 + Math.random() * 6.5,
            z: Math.sin(angle) * spread,
          },
          true
        );
        body.setAngvel(
          {
            x: (Math.random() - 0.5) * 14,
            y: (Math.random() - 0.5) * 14,
            z: (Math.random() - 0.5) * 14,
          },
          true
        );
      } catch {
        bodyRefs.current.delete(block.id);
      }
    }

    onGrabMirageBlock();
    if (mirageCollapseTimeoutRef.current !== null) {
      window.clearTimeout(mirageCollapseTimeoutRef.current);
    }
    mirageCollapseTimeoutRef.current = window.setTimeout(() => {
      mirageCollapseTimeoutRef.current = null;
      triggerCollapseOrDivine();
    }, 680);
  }, [canActLocally, mirageBlocks.length, blocks, gl.domElement, onGrabMirageBlock, triggerCollapseOrDivine]);

  const finishRelease = useCallback(() => {
    const session = dragSessionRef.current;
    if (!session) return;

    const body = bodyRefs.current.get(session.blockId);
    dragSessionRef.current = null;
    setOrbitEnabled(true);
    soundEngine.stopSlide();
    gl.domElement.style.cursor = 'auto';

    if (session.phase === 'PLACING' && body) {
      const cur = body.translation();
      const radial = Math.hypot(cur.x, cur.z);
      const canPlaceNow =
        session.alignedWithSlot || (session.hasClearedTop && radial < 4.3);
      const slot = session.targetPlacement ?? validTopSlots[0] ?? null;

      if (canPlaceNow && slot) {
        const finalQuat = session.targetQuat.clone();
        const dropPos: Vec3 = session.freePlacePos ?? [
          slot.position[0],
          slot.position[1] + getWorldHalfExtents(finalQuat).hy - BLOCK_HEIGHT / 2 + 0.05,
          slot.position[2],
        ];

        const resolvedLayer = Math.max(
          slot.layer,
          Math.round((dropPos[1] - BLOCK_HEIGHT / 2) / BLOCK_HEIGHT)
        );

        // Non-host in online Group Effort sends authoritative drop request to Host
        if (isGroupEffort && !isLocalSimulator && myPlayerId && onCoopPlaceRequest) {
          const placedBlock = blocks.find((b) => b.id === session.blockId);
          soundEngine.playPlace(true, getBlockSoundMaterial(placedBlock));
          stashedOrientationRef.current = null;
          setDragBlockId(null);
          setStashedBlockId(null);
          onCoopPlaceRequest({
            playerId: myPlayerId,
            blockId: session.blockId,
            dropPos,
            quaternion: [finalQuat.x, finalQuat.y, finalQuat.z, finalQuat.w],
            layer: resolvedLayer,
            slot: slot.slot,
          });
          return;
        }

        // Settle straight onto the resolved non-overlapping pose on the top layer
        body.setTranslation(
          {
            x: dropPos[0],
            y: THREE.MathUtils.clamp(cur.y, dropPos[1] + 0.02, dropPos[1] + 0.12),
            z: dropPos[2],
          },
          true
        );
        body.setRotation(
          { x: finalQuat.x, y: finalQuat.y, z: finalQuat.z, w: finalQuat.w },
          true
        );
        body.setLinvel({ x: 0, y: -0.45, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        body.wakeUp();

        const placedBlock = blocks.find((b) => b.id === session.blockId);
        soundEngine.playPlace(true, getBlockSoundMaterial(placedBlock));
        stashedOrientationRef.current = null;
        setDragBlockId(null);
        setStashedBlockId(null);

        // Compute & record human placement support/balance metrics for AI imitation learning!
        {
          const placedExt = getWorldHalfExtents(finalQuat);
          const bottomY = dropPos[1] - placedExt.hy;
          let supArea = 0;
          let wX = 0;
          let wZ = 0;
          let supCnt = 0;
          for (const other of blocks) {
            if (other.id === session.blockId || other.isRemoved) continue;
            const ob = getLiveBody(other.id);
            if (!ob) continue;
            try {
              const ot = ob.translation();
              const orot = ob.rotation();
              tempQuatB.set(orot.x, orot.y, orot.z, orot.w);
              const oExt = getWorldHalfExtents(tempQuatB);
              if (Math.abs(ot.y + oExt.hy - bottomY) > 0.3) continue;
              const ox =
                Math.min(dropPos[0] + placedExt.hx, ot.x + oExt.hx) -
                Math.max(dropPos[0] - placedExt.hx, ot.x - oExt.hx);
              const oz =
                Math.min(dropPos[2] + placedExt.hz, ot.z + oExt.hz) -
                Math.max(dropPos[2] - placedExt.hz, ot.z - oExt.hz);
              if (ox > 0.04 && oz > 0.04) {
                const area = ox * oz;
                const cx =
                  (Math.min(dropPos[0] + placedExt.hx, ot.x + oExt.hx) +
                    Math.max(dropPos[0] - placedExt.hx, ot.x - oExt.hx)) /
                  2;
                const cz =
                  (Math.min(dropPos[2] + placedExt.hz, ot.z + oExt.hz) +
                    Math.max(dropPos[2] - placedExt.hz, ot.z - oExt.hz)) /
                  2;
                supArea += area;
                wX += cx * area;
                wZ += cz * area;
                supCnt++;
              }
            } catch {
              // ignore
            }
          }
          if (supArea > 0.05) {
            const balErr = Math.hypot(dropPos[0] - wX / supArea, dropPos[2] - wZ / supArea);
            recordPendingPlacementMetrics(supArea, supCnt, balErr);
          }
        }

        // Wait until the placed block stops moving before starting the 3s SETTLING timer
        pendingPlacementRef.current = {
          blockId: session.blockId,
          layer: resolvedLayer,
          slot: slot.slot,
          dropPos,
          finalQuat,
          releasedAt: performance.now(),
          stillSince: null,
        };
        schedulePlacementWatchdog(1400);
        return;
      }
    }

    if (session.phase === 'PLACING') {
      // Released outside the top slot: hold safely in mid-air outside the tower via solid dynamic spring
      const topY = (validTopSlots[0]?.position[1] ?? 9.25) + 0.85;
      const cur = body?.translation();
      const curX = cur?.x ?? session.stagePoint?.x ?? 6.2;
      const curY = cur?.y ?? topY;
      const curZ = cur?.z ?? session.stagePoint?.z ?? 0;
      const radial = Math.hypot(curX, curZ);
      const safeX = radial < 5.2 && session.stagePoint ? session.stagePoint.x : curX;
      const safeZ = radial < 5.2 && session.stagePoint ? session.stagePoint.z : curZ;
      const safeY = Math.max(curY, topY);

      stashedOrientationRef.current = {
        blockId: session.blockId,
        yawSteps: session.yawSteps,
        isOnSide: session.isOnSide,
        hasCustomRotation: session.hasCustomRotation,
        holdPos: new THREE.Vector3(safeX, safeY, safeZ),
        holdQuat: session.targetQuat.clone(),
      };
      setStashedBlockId(session.blockId);
      setDragBlockId(null);
      return;
    }

    // Released during PULLING phase
    if (body && isLocalSimulator) {
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    setDragBlockId(null);
  }, [
    blocks,
    gl.domElement,
    isGroupEffort,
    isLocalSimulator,
    myPlayerId,
    onCoopPlaceRequest,
    onPlaceBlock,
    schedulePlacementWatchdog,
    validTopSlots,
  ]);

  useEffect(() => {
    const onWindowPointerUp = (e: PointerEvent) => {
      if (e.button === 0 && dragSessionRef.current) {
        finishRelease();
      }
    };

    const rotateActiveSession = (mode: 'YAW' | 'SIDE') => {
      const session = dragSessionRef.current;
      if (!session || session.phase !== 'PLACING') return;
      if (mode === 'YAW') {
        session.yawSteps = (session.yawSteps + 1) % 4;
      } else {
        session.isOnSide = !session.isOnSide;
      }
      session.hasCustomRotation = true;
      session.targetQuat.copy(
        buildPlacementQuaternion(session.yawSteps, session.isOnSide)
      );
      const rotBlock = blocks.find((b) => b.id === session.blockId);
      soundEngine.playHover(true, getBlockSoundMaterial(rotBlock));
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const lower = e.key.toLowerCase();
      if (
        lower === 'w' ||
        lower === 'a' ||
        lower === 's' ||
        lower === 'd' ||
        lower === 'q' ||
        lower === 'e' ||
        lower === 'arrowup' ||
        lower === 'arrowdown'
      ) {
        keysPressedRef.current.add(lower);
      } else if (lower === 'r') {
        rotateActiveSession('YAW');
      } else if (lower === 'f') {
        rotateActiveSession('SIDE');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.key.toLowerCase());
    };

    const onWindowBlur = () => {
      keysPressedRef.current.clear();
      if (dragSessionRef.current) {
        finishRelease();
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      if (dragSessionRef.current?.phase === 'PLACING') {
        rotateActiveSession('YAW');
      }
    };

    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    gl.domElement.addEventListener('contextmenu', onContextMenu);
    return () => {
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      gl.domElement.removeEventListener('contextmenu', onContextMenu);
    };
  }, [blocks, finishRelease, gl.domElement]);

  const handlePointerOver = useCallback(
    (blockId: number, _e: ThreeEvent<PointerEvent>) => {
      if (dragSessionRef.current || isStandoffActive) return;
      const isOffTurnSmite =
        (powerUpTargeting === 'SMITE' || powerUpTargeting === 'SUPER_SMITE') &&
        status === 'PLAYING';
      if ((!isMyTurn && !isOffTurnSmite) || status !== 'PLAYING') return;

      setHoveredBlockId(blockId);
      const hoveredBlock = blocks.find((b) => b.id === blockId);
      const hoverMaterial = getBlockSoundMaterial(hoveredBlock);
      if (powerUpTargeting) {
        if (powerUpTargeting === 'ROW_CALL') {
          const validRows = getSelectableRowCallLayers(blocks);
          const isRowValid = Boolean(hoveredBlock && validRows.includes(hoveredBlock.layer));
          gl.domElement.style.cursor = isRowValid ? 'crosshair' : 'not-allowed';
          soundEngine.playHover(isRowValid, hoverMaterial);
          if (isMyTurn) onHoverBlock(isRowValid ? blockId : null);
          return;
        }
        gl.domElement.style.cursor = 'crosshair';
        soundEngine.playHover(true, hoverMaterial);
        if (isMyTurn) onHoverBlock(blockId);
        return;
      }

      const legal = canInteractBlock(blockId) || stashedBlockId === blockId;
      gl.domElement.style.cursor = legal ? 'grab' : 'not-allowed';
      soundEngine.playHover(legal, hoverMaterial);
      onHoverBlock(legal ? blockId : null);
    },
    [blocks, isMyTurn, isStandoffActive, status, powerUpTargeting, canInteractBlock, stashedBlockId, gl.domElement, onHoverBlock]
  );

  const handlePointerOut = useCallback(
    (blockId: number) => {
      if (dragSessionRef.current || isStandoffActive) return;
      setHoveredBlockId((prev) => (prev === blockId ? null : prev));
      gl.domElement.style.cursor = 'auto';
      onHoverBlock(null);
    },
    [gl.domElement, isStandoffActive, onHoverBlock]
  );

  const isGameOverForKarate = status === 'GAME_OVER';
  useEffect(() => {
    if (!karateSmash || isGameOverForKarate) {
      if (karateCamRef.current && !karateCamRef.current.cameraReleased && controlsRef.current) {
        camera.position.copy(karateCamRef.current.savedCamPos);
        controlsRef.current.target.copy(karateCamRef.current.savedTarget);
        controlsRef.current.update();
      }
      karateCamRef.current = null;
      setKarateLaunchedSmashId(null);
      setKarateCameraLocked(false);
      return;
    }
    setKarateLaunchedSmashId(null);
    setKarateCameraLocked(true);
  }, [karateSmash?.id, isGameOverForKarate, camera]);

  const handlePointerDown = useCallback(
    (blockId: number, e: ThreeEvent<PointerEvent>) => {
      if (e.button !== 0) return;
      if (lawAndOrder || isStandoffActive) return;
      const isOffTurnSmite =
        (powerUpTargeting === 'SMITE' || powerUpTargeting === 'SUPER_SMITE') &&
        status === 'PLAYING';
      if (!canActLocally && !isOffTurnSmite) return;

      const clickedBlock = blocks.find((b) => b.id === blockId);
      const clickedMaterial = getBlockSoundMaterial(clickedBlock);
      const isProtectedHeavenly =
        (clickedBlock?.heavenlyTurnsRemaining ?? 0) > 0 &&
        raptureState?.blockId !== blockId;

      if (powerUpTargeting) {
        if (powerUpTargeting === 'ROW_CALL') {
          if (!clickedBlock || clickedBlock.isRemoved) return;
          const validRows = getSelectableRowCallLayers(blocks);
          if (!validRows.includes(clickedBlock.layer)) {
            soundEngine.playHover(false, clickedMaterial);
            return;
          }
          soundEngine.unlock();
          gl.domElement.style.cursor = 'auto';
          onApplyPowerUp(blockId);
          return;
        }
        if (isProtectedHeavenly) {
          soundEngine.unlock();
          onHeavenlyDisallow?.(blockId);
          return;
        }
        if (powerUpTargeting === 'SMITE' || powerUpTargeting === 'SUPER_SMITE') {
          if (!clickedBlock || clickedBlock.isRemoved) return;
          soundEngine.unlock();
          gl.domElement.style.cursor = 'auto';
          // Safely detach Superglue joints & body handle before React unmounts the vaporized block
          for (const [key, joint] of glueJointsRef.current.entries()) {
            const [aStr, bStr] = key.split('-');
            if (Number(aStr) === blockId || Number(bStr) === blockId) {
              try {
                world.removeImpulseJoint(joint, true);
              } catch {
                // Ignore
              }
              glueJointsRef.current.delete(key);
            }
          }
          bodyRefs.current.delete(blockId);
          onApplyPowerUp(blockId);
          return;
        }
        if (powerUpTargeting === 'SHIM') {
          if (activeBlockId !== null || !clickedBlock || clickedBlock.isRemoved) {
            soundEngine.playHover(false, clickedMaterial);
            return;
          }
          const targetBody = getLiveBody(blockId);
          if (!targetBody) return;
          soundEngine.unlock();
          gl.domElement.style.cursor = 'auto';

          // Place a stabilizing wooden wedge right under the leaning edge of the clicked block
          const bt = targetBody.translation();
          const br = targetBody.rotation();
          const bQuat = new THREE.Quaternion(br.x, br.y, br.z, br.w);
          const upVec = new THREE.Vector3(0, 1, 0).applyQuaternion(bQuat);
          // Lean direction points along the tilted side (or outward from tower center if nearly level)
          const leanDir = new THREE.Vector3(upVec.x, 0, upVec.z);
          if (leanDir.lengthSq() < 1e-4) {
            leanDir.set(bt.x, 0, bt.z);
          }
          if (leanDir.lengthSq() < 1e-4) {
            leanDir.set(1, 0, 0);
          }
          leanDir.normalize();

          const wedgePos: Vec3 = [
            bt.x + leanDir.x * 0.82,
            Math.max(0.09, bt.y - BLOCK_HEIGHT * 0.44),
            bt.z + leanDir.z * 0.82,
          ];
          const yaw = Math.atan2(leanDir.z, leanDir.x);
          const wedgeQuat = new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(0, 1, 0),
            -yaw
          );

          // Damp residual tower sway cleanly when the wedge is tucked in
          if (isLocalSimulator) {
            for (const other of blocks) {
              if (other.isRemoved) continue;
              const ob = getLiveBody(other.id);
              if (!ob) continue;
              try {
                const ov = ob.linvel();
                const ow = ob.angvel();
                ob.setLinvel({ x: ov.x * 0.2, y: ov.y * 0.3, z: ov.z * 0.2 }, true);
                ob.setAngvel({ x: ow.x * 0.15, y: ow.y * 0.15, z: ow.z * 0.15 }, true);
              } catch {
                // Ignore
              }
            }
          }

          onApplyShim?.(blockId, {
            blockId,
            layer: clickedBlock.layer,
            position: wedgePos,
            quaternion: [wedgeQuat.x, wedgeQuat.y, wedgeQuat.z, wedgeQuat.w],
          });
          return;
        }

        if (powerUpTargeting === 'KARATE_FLICK') {
          if (
            activeBlockId !== null ||
            !isBlockSelectable(blocks, blockId, activeZoneCall, activeRowCall)
          ) {
            soundEngine.playHover(false, clickedMaterial);
            return;
          }
          const flickBody = getLiveBody(blockId);
          if (!flickBody) return;

          soundEngine.unlock();
          soundEngine.stopSlide();
          gl.domElement.style.cursor = 'auto';

          // Compute origin + diagonal upward-outward launch vector & visible blast-zone KO position
          const ft = flickBody.translation();
          const fr = flickBody.rotation();
          const origin: Vec3 = [ft.x, ft.y, ft.z];
          const quaternion: Quat = [fr.x, fr.y, fr.z, fr.w];

          const camAway = new THREE.Vector3(ft.x - camera.position.x, 0, ft.z - camera.position.z);
          if (camAway.lengthSq() < 1e-4) camAway.set(0, 0, -1);
          camAway.normalize();
          const camRight = new THREE.Vector3(-camAway.z, 0, camAway.x).normalize();
          const sideSign = ft.x * camRight.x + ft.z * camRight.z >= 0 ? 1 : -1;
          const launchVec = new THREE.Vector3(
            camRight.x * (0.86 * sideSign) + camAway.x * 0.51,
            0.62,
            camRight.z * (0.86 * sideSign) + camAway.z * 0.51
          ).normalize();

          // Keep blastPos high beside/behind the upper tower so the giant Smash KO explosion is
          // dramatically visible whenever any player is looking at the Jenga tower!
          const horizDist = 14.5;
          const horizLen = Math.hypot(launchVec.x, launchVec.z) || 1;
          const blastPos: Vec3 = [
            ft.x + (launchVec.x / horizLen) * horizDist,
            Math.max(ft.y + 6.8, towerTopY + 2.4),
            ft.z + (launchVec.z / horizLen) * horizDist,
          ];

          dragSessionRef.current = null;
          stashedOrientationRef.current = null;
          setDragBlockId(null);
          setStashedBlockId(null);
          setOrbitEnabled(true);
          karateFlickRemovedIdsRef.current.add(blockId);
          onApplyPowerUp(blockId, {
            karateSmash: {
              origin,
              quaternion,
              launchDir: [launchVec.x, launchVec.y, launchVec.z],
              blastPos,
            },
          });
          return;
        }

        soundEngine.unlock();
        onApplyPowerUp(blockId);
        gl.domElement.style.cursor = 'auto';
        return;
      }

      if (isProtectedHeavenly) {
        soundEngine.unlock();
        onHeavenlyDisallow?.(blockId);
        return;
      }

      if ((clickedBlock?.infernoTurnsRemaining ?? 0) > 0) {
        soundEngine.unlock();
        onInfernoDisallow?.(blockId);
        return;
      }

      const isResumingStashed = stashedBlockId === blockId;
      if (!isResumingStashed && !canInteractBlock(blockId)) {
        soundEngine.playHover(false, clickedMaterial);
        return;
      }

      const body = bodyRefs.current.get(blockId);
      if (!body) return;

      soundEngine.unlock();
      soundEngine.playSelect(true, clickedMaterial);
      setOrbitEnabled(false);
      gl.domElement.style.cursor = 'grabbing';

      const t = body.translation();
      const r = body.rotation();
      const blockPos = new THREE.Vector3(t.x, t.y, t.z);
      const blockQuat = new THREE.Quaternion(r.x, r.y, r.z, r.w);

      // Longitudinal axis in world space (block length runs along local Z)
      const pullAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(blockQuat).normalize();
      const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -e.point.y);

      const initialPhase: DragPhase = isResumingStashed ? 'PLACING' : 'PULLING';
      const initialSlot = validTopSlots[0] ?? null;
      const savedOrient =
        isResumingStashed && stashedOrientationRef.current?.blockId === blockId
          ? stashedOrientationRef.current
          : null;
      const defaultYaw = initialSlot ? initialSlot.layer % 2 : 0;
      const yawSteps = savedOrient ? savedOrient.yawSteps : defaultYaw;
      const isOnSide = savedOrient ? savedOrient.isOnSide : false;
      const hasCustomRotation = savedOrient ? savedOrient.hasCustomRotation : false;

      const stageRadial = Math.hypot(blockPos.x, blockPos.z);
      const initialStagePoint = isResumingStashed
        ? new THREE.Vector3(
            stageRadial >= 5.2 ? blockPos.x : pullAxis.x * 6.2,
            blockPos.y,
            stageRadial >= 5.2 ? blockPos.z : pullAxis.z * 6.2
          )
        : null;

      dragSessionRef.current = {
        blockId,
        phase: initialPhase,
        startBlockPos: blockPos.clone(),
        startHitPoint: e.point.clone(),
        pullAxis,
        dragPlane,
        committed: activeBlockId === blockId || isResumingStashed,
        targetPlacement: initialSlot,
        alignedWithSlot: false,
        hasClearedTop: isResumingStashed,
        smoothedTargetPos: null,
        stagePoint: initialStagePoint,
        freePlacePos: null,
        yawSteps,
        isOnSide,
        hasCustomRotation,
        targetQuat: buildPlacementQuaternion(yawSteps, isOnSide),
      };

      setDragBlockId(blockId);
      onGrabBlock(blockId, activeBlockId === blockId || isResumingStashed);
    },
    [
      blocks,
      canActLocally,
      isMyTurn,
      status,
      powerUpTargeting,
      stashedBlockId,
      canInteractBlock,
      gl.domElement,
      validTopSlots,
      activeBlockId,
      activeZoneCall,
      activeRowCall,
      raptureState?.blockId,
      world,
      camera,
      onGrabBlock,
      onApplyPowerUp,
      onHeavenlyDisallow,
      onInfernoDisallow,
    ]
  );

  const handleBlockCollision = useCallback(
    (blockId: number, payload: CollisionEnterPayload) => {
      const otherName = payload.other.rigidBodyObject?.name ?? '';

      const collidedBlock = blocks.find((b) => b.id === blockId);

      // Play material-aware clack/clang based on velocity magnitude
      const targetBody = payload.target.rigidBody;
      if (targetBody && performance.now() > spawnProtectionUntilRef.current) {
        try {
          if (typeof targetBody.isValid !== 'function' || targetBody.isValid()) {
            const v = targetBody.linvel();
            const speed = Math.hypot(v.x, v.y, v.z);
            if (speed > 0.45) {
              soundEngine.playImpact(
                Math.min(1, speed / 7.5),
                true,
                getBlockSoundMaterial(collidedBlock)
              );
            }
          }
        } catch {
          // Ignore disposed body collisions
        }
      }

      // Bouncy Castle mini-trampoline: lively up-to-7-hop bounce that decays cleanly so the block can still settle
      if (isLocalSimulator && otherName.startsWith('jenga-block-') && targetBody) {
        const otherId = Number(otherName.slice('jenga-block-'.length));
        const otherBlock = blocks.find((b) => b.id === otherId);
        if (otherBlock?.isBouncy) {
          const nowMs = performance.now();
          const prevBounce = bouncyBounceCooldownRef.current.get(blockId);
          const staleSequence = !prevBounce || nowMs - prevBounce.lastAt > 3200;
          const hops = staleSequence ? 0 : prevBounce.hops;
          const cooledDown = !prevBounce || nowMs - prevBounce.lastAt > 140;
          if (cooledDown && hops < 7) {
            try {
              if (typeof targetBody.isValid !== 'function' || targetBody.isValid()) {
                const tv = targetBody.linvel();
                const tt = targetBody.translation();
                const otherBody = getLiveBody(otherId);
                const otherY = otherBody ? otherBody.translation().y : otherBlock.position[1];
                // Bounce blocks landing on top of the bouncy block
                if (tt.y > otherY + BLOCK_HEIGHT * 0.42 && (tv.y < -0.1 || Math.abs(tv.y) > 0.14)) {
                  const nextHop = hops + 1;
                  bouncyBounceCooldownRef.current.set(blockId, { lastAt: nowMs, hops: nextHop });
                  targetBody.wakeUp();
                  const hopVelocities = [0, 3.65, 3.05, 2.55, 2.1, 1.65, 1.25, 0.88];
                  const baseVy = hopVelocities[nextHop] ?? 0.88;
                  const bounceVy =
                    nextHop === 1
                      ? Math.min(4.2, Math.max(baseVy, Math.abs(tv.y) * 1.55))
                      : baseVy;
                  const lateralScale = nextHop === 1 ? 0.94 : nextHop <= 3 ? 0.8 : 0.68;
                  targetBody.setLinvel(
                    { x: tv.x * lateralScale, y: bounceVy, z: tv.z * lateralScale },
                    true
                  );
                  if (nextHop <= 2) {
                    const aw = targetBody.angvel();
                    const wobble = nextHop === 1 ? 0.55 : 0.25;
                    targetBody.setAngvel(
                      {
                        x: aw.x + (Math.random() - 0.5) * wobble,
                        y: aw.y + (Math.random() - 0.5) * (wobble * 0.65),
                        z: aw.z + (Math.random() - 0.5) * wobble,
                      },
                      true
                    );
                  }
                  // Extend placement watchdog while the block is actively hopping so it finishes bouncing before settling
                  if (pendingPlacementRef.current?.blockId === blockId) {
                    pendingPlacementRef.current.stillSince = null;
                    schedulePlacementWatchdog(2600);
                  }
                  soundEngine.playBouncyBounce(true);
                }
              }
            } catch {
              // Ignore disposed body
            }
          }
        }
      }

      if (!isLocalSimulator) return;
      if (performance.now() < spawnProtectionUntilRef.current) return;
      if (isGroupEffort) {
        if (remoteCoopDragsRef) {
          for (const drag of remoteCoopDragsRef.current.values()) {
            if (drag.blockId === blockId) return;
          }
        }
        for (const pend of pendingCoopPlacementsRef.current.values()) {
          if (pend.isBlink && pend.blockId === blockId) return;
        }
      }
      if (
        dragSessionRef.current?.blockId === blockId ||
        dragBlockId === blockId ||
        stashedBlockId === blockId ||
        pieceOnHandBlockId === blockId ||
        raptureState?.blockId === blockId ||
        thisAintMine?.blockId === blockId ||
        groupEffortPieceOnHandIds.has(blockId) ||
        Boolean(lawAndOrder) ||
        karateSmash?.blockId === blockId ||
        karateFlickRemovedIdsRef.current.has(blockId) ||
        (pendingPlacementRef.current?.isBlink &&
          pendingPlacementRef.current.blockId === blockId)
      ) {
        return;
      }

      const block = blocks.find((b) => b.id === blockId);
      if (!block) return;

      const hitFloor = otherName === 'floor-catcher';
      const hitTable = otherName === 'table-surface';

      if (hitFloor || (hitTable && block.layer > 0)) {
        triggerCollapseOrDivine(blockId);
      }
    },
    [
      isLocalSimulator,
      dragBlockId,
      stashedBlockId,
      pieceOnHandBlockId,
      raptureState?.blockId,
      thisAintMine?.blockId,
      groupEffortPieceOnHandIds,
      blocks,
      schedulePlacementWatchdog,
      triggerCollapseOrDivine,
    ]
  );

  useFrame((state, delta) => {
    // 0. The Rapture: smoothly levitate the chosen block straight up through the solid wood until level with the top layer
    if (
      raptureState &&
      status === 'PLAYING' &&
      raptureReadyId !== raptureState.id
    ) {
      const rapBody = getLiveBody(raptureState.blockId);
      const elapsed = performance.now() - raptureStartPerfRef.current;
      const frac = Math.min(1, Math.max(0, elapsed / RAPTURE_RISE_DURATION_MS));
      const ease = frac < 0.5 ? 2 * frac * frac : 1 - Math.pow(-2 * frac + 2, 2) / 2;
      const px = THREE.MathUtils.lerp(
        raptureState.originPos[0],
        raptureState.targetHoldPos[0],
        ease
      );
      const py = THREE.MathUtils.lerp(
        raptureState.originPos[1],
        raptureState.targetHoldPos[1],
        ease
      );
      const pz = THREE.MathUtils.lerp(
        raptureState.originPos[2],
        raptureState.targetHoldPos[2],
        ease
      );
      tempQuatA.set(
        raptureState.targetQuat[0],
        raptureState.targetQuat[1],
        raptureState.targetQuat[2],
        raptureState.targetQuat[3]
      );
      if (rapBody) {
        try {
          rapBody.setNextKinematicTranslation({ x: px, y: py, z: pz });
          rapBody.setNextKinematicRotation({
            x: tempQuatA.x,
            y: tempQuatA.y,
            z: tempQuatA.z,
            w: tempQuatA.w,
          });
        } catch {
          // Ignore disposed handle
        }
      }
      if (frac >= 1) {
        setRaptureReadyId(raptureState.id);
        if (isMyTurn || isBotTurn) {
          const topSlot = validTopSlots[0];
          stashedOrientationRef.current = {
            blockId: raptureState.blockId,
            yawSteps: topSlot ? topSlot.layer % 2 : 0,
            isOnSide: false,
            hasCustomRotation: false,
            holdPos: new THREE.Vector3(
              raptureState.targetHoldPos[0],
              raptureState.targetHoldPos[1],
              raptureState.targetHoldPos[2]
            ),
            holdQuat: tempQuatA.clone(),
          };
          setStashedBlockId(raptureState.blockId);
        }
      }
    }

    // 1. Handle active player drag & kinematic/dynamic spring projection
    const session = dragSessionRef.current;
    const canDragNow = isLocalSimulator || (isGroupEffort && canActLocally);
    if (session && canDragNow) {
      const body = getLiveBody(session.blockId);
      if (body) {
        if (isLocalSimulator) {
          body.wakeUp();
        }
        raycasterRef.current.setFromCamera(pointer, camera);

        const elapsed = state.clock.elapsedTime;

        // Organic human hand-tremor physics (multi-frequency physiological shake)
        const tremorX =
          Math.sin(elapsed * 29.3 + 0.4) * 0.02 +
          Math.sin(elapsed * 47.1 + 1.7) * 0.013 +
          Math.sin(elapsed * 11.7) * 0.016;
        const tremorY =
          Math.sin(elapsed * 34.7 + 2.1) * 0.014 +
          Math.cos(elapsed * 53.3 + 0.8) * 0.009;
        const tremorZ =
          Math.cos(elapsed * 31.1 + 1.3) * 0.02 +
          Math.sin(elapsed * 43.9 + 2.9) * 0.013 +
          Math.cos(elapsed * 13.1 + 0.5) * 0.016;

        if (session.phase === 'PULLING') {
          const hitPoint = tempVecA;
          const intersected = raycasterRef.current.ray.intersectPlane(
            session.dragPlane,
            hitPoint
          );

          if (intersected) {
            const deltaPointer = tempVecB.copy(hitPoint).sub(session.startHitPoint);
            const axisOffset = deltaPointer.dot(session.pullAxis);
            const targetPos = session.startBlockPos
              .clone()
              .addScaledVector(session.pullAxis, axisOffset);

            const cur = body.translation();
            const curVec = new THREE.Vector3(cur.x, cur.y, cur.z);
            const posErr = targetPos.clone().sub(curVec);

            // Spring-damped velocity along the block's longitudinal axis so neighbors react with real friction
            const axisVel = THREE.MathUtils.clamp(
              posErr.dot(session.pullAxis) * 14,
              -9.5,
              9.5
            );
            const lateralErr = posErr
              .clone()
              .addScaledVector(session.pullAxis, -posErr.dot(session.pullAxis));

            if (isLocalSimulator) {
              const vx = session.pullAxis.x * axisVel + lateralErr.x * 6.5 + tremorX * 7.5;
              const vz = session.pullAxis.z * axisVel + lateralErr.z * 6.5 + tremorZ * 7.5;
              const curVel = body.linvel();
              const vy = THREE.MathUtils.clamp(
                (session.startBlockPos.y - cur.y) * 9 + curVel.y * 0.25 + tremorY * 4.5,
                -3.5,
                3.5
              );

              body.setLinvel({ x: vx, y: vy, z: vz }, true);
              const ang = body.angvel();
              const angTremorX = Math.sin(elapsed * 27.1) * 0.12;
              const angTremorZ = Math.cos(elapsed * 23.7) * 0.12;
              body.setAngvel(
                {
                  x: ang.x * 0.35 + angTremorX,
                  y: ang.y * 0.35,
                  z: ang.z * 0.35 + angTremorZ,
                },
                true
              );
            } else {
              // Non-host kinematic local preview + 30Hz stream to Host physics simulator.
              // Clamp preview lead against Host's actual physics body so non-host feels real friction
              // and never prematurely transitions to PLACING while the real block is still inside the tower!
              const hostFrame = remotePhysicsFrames.current.get(session.blockId);
              const clampedTarget = targetPos.clone();
              if (hostFrame) {
                const hostAxisDist =
                  hostFrame.pos.x * session.pullAxis.x + hostFrame.pos.z * session.pullAxis.z;
                const desiredAxisDist =
                  clampedTarget.x * session.pullAxis.x + clampedTarget.z * session.pullAxis.z;
                const deltaAxis = desiredAxisDist - hostAxisDist;
                const maxLead = 1.15;
                if (Math.abs(deltaAxis) > maxLead) {
                  const limitedAxis = hostAxisDist + Math.sign(deltaAxis) * maxLead;
                  clampedTarget.addScaledVector(
                    session.pullAxis,
                    limitedAxis - desiredAxisDist
                  );
                }
              }

              const stepAlpha = 1 - Math.exp(-16 * Math.min(delta, 0.05));
              const nextX = THREE.MathUtils.lerp(cur.x, clampedTarget.x + tremorX * 0.4, stepAlpha);
              const nextY = THREE.MathUtils.lerp(cur.y, session.startBlockPos.y + tremorY * 0.25, stepAlpha);
              const nextZ = THREE.MathUtils.lerp(cur.z, clampedTarget.z + tremorZ * 0.4, stepAlpha);
              body.setNextKinematicTranslation({ x: nextX, y: nextY, z: nextZ });
              const curR = body.rotation();
              const nowMs = performance.now();
              if (
                myPlayerId &&
                onCoopDragStream &&
                nowMs - lastCoopDragSentAtRef.current >= 33
              ) {
                lastCoopDragSentAtRef.current = nowMs;
                onCoopDragStream({
                  playerId: myPlayerId,
                  blockId: session.blockId,
                  position: [targetPos.x + tremorX * 0.4, session.startBlockPos.y, targetPos.z + tremorZ * 0.4],
                  quaternion: [curR.x, curR.y, curR.z, curR.w],
                  phase: 'PULLING',
                  hasClearedTop: false,
                  updatedAt: nowMs,
                });
              }
            }

            const draggedBlock = blocks.find((b) => b.id === session.blockId);
            soundEngine.updateSlide(
              Math.abs(axisVel),
              true,
              getBlockSoundMaterial(draggedBlock)
            );

            // Commit single-block lock once slid >= 0.35 units from slot
            const pulledDist = curVec.distanceTo(session.startBlockPos);
            if (!session.committed && pulledDist >= 0.35) {
              session.committed = true;
              onGrabBlock(session.blockId, true);
            }

            // Transition to PLACING (or instant Blink Place) once the 4.5-unit brick is pulled clear of the tower
            // For non-host Group Effort, also verify the Host's actual physics body has cleared the tower!
            const hostFrameForClear = !isLocalSimulator
              ? remotePhysicsFrames.current.get(session.blockId)
              : null;
            const effectiveAxisDist = hostFrameForClear
              ? hostFrameForClear.pos.x * session.pullAxis.x +
                hostFrameForClear.pos.z * session.pullAxis.z
              : cur.x * session.pullAxis.x + cur.z * session.pullAxis.z;
            if (Math.abs(effectiveAxisDist) > 5.35) {
              const axisDist = effectiveAxisDist;
              soundEngine.stopSlide();
              if (easyExtractActive) {
                setEasyExtractClearedLocally(true);
                onBlockClearedTower();
              }
              onGrabBlock(session.blockId, true);

              if (blinkPlaceArmed) {
                performBlinkPlace(session.blockId);
              } else {
                const dirSign = axisDist >= 0 ? 1 : -1;
                const lateralOffset = session.startBlockPos
                  .clone()
                  .addScaledVector(
                    session.pullAxis,
                    -session.startBlockPos.dot(session.pullAxis)
                  );
                session.stagePoint = lateralOffset.addScaledVector(
                  session.pullAxis,
                  dirSign * 6.2
                );
                const targetSlot = validTopSlots[0] ?? null;
                session.phase = 'PLACING';
                session.committed = true;
                session.targetPlacement = targetSlot;
                session.yawSteps = targetSlot ? targetSlot.layer % 2 : 0;
                session.isOnSide = false;
                session.hasCustomRotation = false;
                session.hasClearedTop = false;
                session.smoothedTargetPos = null;
                session.targetQuat.copy(
                  buildPlacementQuaternion(session.yawSteps, session.isOnSide)
                );
              }
            }
          }
        } else if (session.phase === 'PLACING') {
          const topSlot = validTopSlots[0] ?? session.targetPlacement;
          const baseSlotY = topSlot?.position[1] ?? 9.25;
          const topY = baseSlotY + 0.65;
          const placePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -topY);
          const hitPoint = tempVecA;
          const intersected = raycasterRef.current.ray.intersectPlane(placePlane, hitPoint);

          if (intersected) {
            // Find closest open slot on top layer
            let chosenSlot = topSlot;
            let bestDist = Infinity;
            for (const candidate of validTopSlots) {
              const d = Math.hypot(
                hitPoint.x - candidate.position[0],
                hitPoint.z - candidate.position[2]
              );
              if (d < bestDist) {
                bestDist = d;
                chosenSlot = candidate;
              }
            }

            if (chosenSlot) {
              session.targetPlacement = chosenSlot;
              if (!session.hasCustomRotation) {
                session.yawSteps = chosenSlot.layer % 2;
                session.targetQuat.copy(
                  buildPlacementQuaternion(session.yawSteps, session.isOnSide)
                );
              }
            }

            const cur = body.translation();
            const radialFromCenter = Math.hypot(hitPoint.x, hitPoint.z);

            // ONLY latch top clearance once the block has genuinely risen above the top layer!
            // Never allow moving horizontally inward while still below the tower top.
            if (!session.hasClearedTop && cur.y >= baseSlotY - 0.15) {
              session.hasClearedTop = true;
            }

            const aligned =
              session.hasClearedTop && Boolean(chosenSlot && radialFromCenter < 4.2);

            session.alignedWithSlot = aligned;

            let targetX: number;
            let targetZ: number;
            let targetY: number;

            if (!session.hasClearedTop) {
              // Lift straight up outside the tower in open air before moving inward over the top
              if (!session.stagePoint) {
                const safeDirX = Math.hypot(cur.x, cur.z) > 0.2 ? cur.x : 1;
                const safeDirZ = Math.hypot(cur.x, cur.z) > 0.2 ? cur.z : 0;
                const len = Math.hypot(safeDirX, safeDirZ);
                session.stagePoint = new THREE.Vector3(
                  (safeDirX / len) * 6.0,
                  cur.y,
                  (safeDirZ / len) * 6.0
                );
              }
              targetX = session.stagePoint.x;
              targetZ = session.stagePoint.z;
              targetY = topY + 0.65;
              session.freePlacePos = null;
            } else if (aligned && chosenSlot) {
              // Gather live boxes of existing upper-layer blocks to avoid any overlap
              const nearbyBoxes: TopBlockBox[] = [];
              for (const b of blocks) {
                if (b.id === session.blockId || b.isRemoved) continue;
                const otherBody = getLiveBody(b.id);
                if (!otherBody) continue;
                try {
                  const ot = otherBody.translation();
                  if (ot.y < baseSlotY - BLOCK_HEIGHT * 1.6) continue;
                  const orot = otherBody.rotation();
                  tempQuatB.set(orot.x, orot.y, orot.z, orot.w);
                  const ext = getWorldHalfExtents(tempQuatB);
                  nearbyBoxes.push({
                    x: ot.x,
                    y: ot.y,
                    z: ot.z,
                    hx: ext.hx,
                    hy: ext.hy,
                    hz: ext.hz,
                  });
                } catch {
                  bodyRefs.current.delete(b.id);
                }
              }

              const desiredX = THREE.MathUtils.clamp(hitPoint.x, -2.25, 2.25);
              const desiredZ = THREE.MathUtils.clamp(hitPoint.z, -2.25, 2.25);

              const resolved = resolveNonOverlappingPlacement(
                desiredX,
                desiredZ,
                session.targetQuat,
                chosenSlot.position[1],
                nearbyBoxes,
                true
              );

              targetX = resolved.x;
              targetZ = resolved.z;
              targetY = resolved.y + 0.36;
              session.freePlacePos = [resolved.x, resolved.y, resolved.z];
            } else {
              targetX = THREE.MathUtils.clamp(hitPoint.x, -9, 9);
              targetZ = THREE.MathUtils.clamp(hitPoint.z, -9, 9);
              targetY = topY + 0.65;
              session.freePlacePos = null;
            }

            if (!session.smoothedTargetPos) {
              session.smoothedTargetPos = new THREE.Vector3(targetX, targetY, targetZ);
            } else {
              const smoothAlpha = 1 - Math.exp(-26 * Math.min(delta, 0.05));
              session.smoothedTargetPos.lerp(
                tempVecB.set(targetX, targetY, targetZ),
                smoothAlpha
              );
            }

            // Subtle realistic hand tremor while holding/hovering block in place
            const placeQuat = tempQuatA
              .setFromEuler(
                new THREE.Euler(
                  Math.sin(elapsed * 21.3) * 0.018,
                  Math.cos(elapsed * 17.9) * 0.012,
                  Math.sin(elapsed * 25.1 + 1.1) * 0.018
                )
              )
              .premultiply(session.targetQuat);

            const targetPoseX = session.smoothedTargetPos.x + tremorX * 1.45;
            const targetPoseY = session.smoothedTargetPos.y + tremorY * 1.05;
            const targetPoseZ = session.smoothedTargetPos.z + tremorZ * 1.45;

            if (isLocalSimulator) {
              driveBodyTowardPose(
                body,
                targetPoseX,
                targetPoseY,
                targetPoseZ,
                placeQuat,
                14
              );
            } else {
              body.setNextKinematicTranslation({
                x: targetPoseX,
                y: targetPoseY,
                z: targetPoseZ,
              });
              body.setNextKinematicRotation({
                x: placeQuat.x,
                y: placeQuat.y,
                z: placeQuat.z,
                w: placeQuat.w,
              });
              const nowMs = performance.now();
              if (
                myPlayerId &&
                onCoopDragStream &&
                nowMs - lastCoopDragSentAtRef.current >= 33
              ) {
                lastCoopDragSentAtRef.current = nowMs;
                onCoopDragStream({
                  playerId: myPlayerId,
                  blockId: session.blockId,
                  position: [targetPoseX, targetPoseY, targetPoseZ],
                  quaternion: [placeQuat.x, placeQuat.y, placeQuat.z, placeQuat.w],
                  phase: 'PLACING',
                  hasClearedTop: session.hasClearedTop,
                  updatedAt: nowMs,
                });
              }
            }
          }
        }
      }
    } else if (
      stashedBlockId !== null &&
      canDragNow &&
      stashedOrientationRef.current?.blockId === stashedBlockId
    ) {
      // Keep stashed solid brick suspended safely outside the tower while orbiting
      const stashedBody = getLiveBody(stashedBlockId);
      if (stashedBody) {
        const hold = stashedOrientationRef.current;
        if (isLocalSimulator) {
          stashedBody.wakeUp();
          driveBodyTowardPose(
            stashedBody,
            hold.holdPos.x,
            hold.holdPos.y,
            hold.holdPos.z,
            hold.holdQuat,
            10
          );
        } else {
          stashedBody.setNextKinematicTranslation({
            x: hold.holdPos.x,
            y: hold.holdPos.y,
            z: hold.holdPos.z,
          });
          stashedBody.setNextKinematicRotation({
            x: hold.holdQuat.x,
            y: hold.holdQuat.y,
            z: hold.holdQuat.z,
            w: hold.holdQuat.w,
          });
          const nowMs = performance.now();
          if (myPlayerId && onCoopDragStream && nowMs - lastCoopDragSentAtRef.current >= 60) {
            lastCoopDragSentAtRef.current = nowMs;
            onCoopDragStream({
              playerId: myPlayerId,
              blockId: stashedBlockId,
              position: [hold.holdPos.x, hold.holdPos.y, hold.holdPos.z],
              quaternion: [hold.holdQuat.x, hold.holdQuat.y, hold.holdQuat.z, hold.holdQuat.w],
              phase: 'PLACING',
              hasClearedTop: true,
              updatedAt: nowMs,
            });
          }
        }
      }
    }

    // 1-bot. Physical AI Bot Auto-Pilot (probes, slides out with real Rapier friction, lifts clear, aligns & drops onto top)
    if (isBotTurn && isLocalSimulator && status === 'PLAYING') {
      const nowMs = performance.now();
      const blockedByCinematic =
        isStandoffActive ||
        Boolean(lawAndOrder) ||
        Boolean(karateSmash) ||
        pendingPlacementRef.current !== null ||
        Boolean(raptureState && raptureReadyId !== raptureState.id);

      if (blockedByCinematic) {
        if (botSessionRef.current) {
          botSessionRef.current = null;
          soundEngine.stopSlide();
          onBotHoverBlock?.(null);
          if (!dragSessionRef.current) setDragBlockId(null);
        }
      } else if (botReadyToMove || Boolean(thisAintMine)) {
        const profile = getBotProfile(botDifficulty);
        const dt = Math.min(delta, 0.05);
        const speedMult = Math.max(1, Math.min(3.5, botSpeedMultiplier));
        const isUrgent = Boolean(
          thisAintMine || burningBlockId !== null || speedrunUrgent || speedMult >= 2
        );

        // Live physics consequence evaluator: predicts whether placing a block at (pos, quat)
        // would collide with another block or push the tower's Center of Mass past its tipping point!
        const evaluatePlacementConsequence = (
          bid: number,
          candPos: Vec3,
          candQuat: THREE.Quaternion,
          isFlipped: boolean
        ): { safe: boolean; collides: boolean; tipRisk: number } => {
          const movingBlock = blocks.find((b) => b.id === bid);
          const candMass =
            movingBlock?.isTungsten ? 10 : movingBlock?.isHeavy ? 3 : 1;

          // Candidate world-space half-extents
          const hxLocal = BLOCK_WIDTH / 2;
          const hyLocal = BLOCK_HEIGHT / 2;
          const hzLocal = BLOCK_LENGTH / 2;
          const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(candQuat);
          const ay = new THREE.Vector3(0, 1, 0).applyQuaternion(candQuat);
          const az = new THREE.Vector3(0, 0, 1).applyQuaternion(candQuat);
          const candHx =
            Math.abs(ax.x) * hxLocal + Math.abs(ay.x) * hyLocal + Math.abs(az.x) * hzLocal;
          const candHy =
            Math.abs(ax.y) * hxLocal + Math.abs(ay.y) * hyLocal + Math.abs(az.y) * hzLocal;
          const candHz =
            Math.abs(ax.z) * hxLocal + Math.abs(ay.z) * hyLocal + Math.abs(az.z) * hzLocal;

          let collides = false;
          let sumMass = 0;
          let sumMx = 0;
          let sumMz = 0;
          let maxLayer = 0;
          const layerBounds = new Map<
            number,
            { count: number; minX: number; maxX: number; minZ: number; maxZ: number }
          >();

          for (const b of blocks) {
            if (b.isRemoved || b.id === bid) continue;
            if (b.layer > maxLayer) maxLayer = b.layer;
            const bBody = getLiveBody(b.id);
            const bt = bBody ? bBody.translation() : null;
            const br = bBody ? bBody.rotation() : null;
            const bx = bt ? bt.x : b.position[0];
            const by = bt ? bt.y : b.position[1];
            const bz = bt ? bt.z : b.position[2];
            const bq = br
              ? new THREE.Quaternion(br.x, br.y, br.z, br.w)
              : new THREE.Quaternion(...b.quaternion);

            const bax = new THREE.Vector3(1, 0, 0).applyQuaternion(bq);
            const bay = new THREE.Vector3(0, 1, 0).applyQuaternion(bq);
            const baz = new THREE.Vector3(0, 0, 1).applyQuaternion(bq);
            const bhx =
              Math.abs(bax.x) * hxLocal + Math.abs(bay.x) * hyLocal + Math.abs(baz.x) * hzLocal;
            const bhy =
              Math.abs(bax.y) * hxLocal + Math.abs(bay.y) * hyLocal + Math.abs(baz.y) * hzLocal;
            const bhz =
              Math.abs(bax.z) * hxLocal + Math.abs(bay.z) * hyLocal + Math.abs(baz.z) * hzLocal;

            // Check 3D AABB overlap (ignoring vertical contact with the supporting layer below)
            const overlapX = Math.abs(candPos[0] - bx) < candHx + bhx - 0.06;
            const overlapY = Math.abs(candPos[1] - by) < candHy + bhy - 0.07;
            const overlapZ = Math.abs(candPos[2] - bz) < candHz + bhz - 0.06;
            if (overlapX && overlapY && overlapZ) {
              collides = true;
            }

            const m = b.isTungsten ? 10 : b.isHeavy ? 3 : 1;
            sumMass += m;
            sumMx += bx * m;
            sumMz += bz * m;

            const curB = layerBounds.get(b.layer) ?? {
              count: 0,
              minX: Infinity,
              maxX: -Infinity,
              minZ: Infinity,
              maxZ: -Infinity,
            };
            curB.count += 1;
            curB.minX = Math.min(curB.minX, bx - bhx);
            curB.maxX = Math.max(curB.maxX, bx + bhx);
            curB.minZ = Math.min(curB.minZ, bz - bhz);
            curB.maxZ = Math.max(curB.maxZ, bz + bhz);
            layerBounds.set(b.layer, curB);
          }

          // Update live tower lean angle & tilt vector for Adaptive AI awareness!
          if (sumMass > 0) {
            const comX = sumMx / sumMass;
            const comZ = sumMz / sumMass;
            const towerH = Math.max(4, (maxLayer + 1) * BLOCK_HEIGHT * 0.5);
            const leanRad = Math.atan2(Math.hypot(comX, comZ), towerH);
            const leanDeg = (leanRad * 180) / Math.PI;
            const tiltLen = Math.hypot(comX, comZ) || 1;
            updateAdaptiveTowerLean(leanDeg, comX / tiltLen, comZ / tiltLen);
          }

          // Predict new tower Center of Mass after placing this block
          const predX = (sumMx + candPos[0] * candMass) / Math.max(1, sumMass + candMass);
          const predZ = (sumMz + candPos[2] * candMass) / Math.max(1, sumMass + candMass);

          // Check predicted CoM against the weakest (narrowest) lower support layer!
          let worstTipRisk = Math.hypot(predX, predZ) / 2.2;
          for (const [layer, bnd] of layerBounds.entries()) {
            if (layer >= maxLayer - 1 || bnd.count >= 3) continue;
            const cx = (bnd.minX + bnd.maxX) * 0.5;
            const cz = (bnd.minZ + bnd.maxZ) * 0.5;
            const halfW = Math.max(0.45, (bnd.maxX - bnd.minX) * 0.5);
            const halfD = Math.max(0.45, (bnd.maxZ - bnd.minZ) * 0.5);
            const rx = Math.abs(predX - cx) / halfW;
            const rz = Math.abs(predZ - cz) / halfD;
            const riskHere = Math.max(rx, rz);
            if (riskHere > worstTipRisk) worstTipRisk = riskHere;
          }

          // Side-flipped bricks have a narrower base -> require calmer tower CoM
          const tipLimit = isFlipped ? 0.58 : 0.78;
          return {
            safe: !collides && worstTipRisk < tipLimit,
            collides,
            tipRisk: worstTipRisk,
          };
        };

        // Pick a top-layer placement pose using live Rapier support + consequence analysis,
        // then add human-like variety (crooked angles, overhangs, side-flips) ONLY when safe!
        const pickBotPlacementPose = (bid: number) => {
          const cands = buildBlinkCandidates(bid);
          if (cands.length === 0) return null;

          // Re-rank top candidates preserving buildBlinkCandidates' rank order (lowest open layer & support)
          // while heavily penalizing suicidal 1-brick pinnacles (supCnt <= 1), skipping open lower space, and tipping CoM!
          const topSlice = cands.slice(0, 12);
          const minCandLayer = Math.min(...topSlice.map((c) => c.layer));
          const evaluated = topSlice.map((c, idx) => {
            const conseq = evaluatePlacementConsequence(bid, c.pos, c.quat, false);
            const supCnt = c.supportCount ?? 1;
            const pinnaclePenalty = supCnt <= 1 ? 34 : 0;
            const effSupportArea =
              supCnt <= 1 ? Math.min(c.supportArea ?? 2.4, 2.4) : (c.supportArea ?? 3);
            const heightSkipPenalty = Math.max(0, c.layer - minCandLayer) * 18;
            const rankPrior = (12 - idx) * 2.0;
            const balErr = c.balanceErr ?? 0;
            const overhangCliffPenalty = balErr > 0.35 ? (balErr - 0.35) * 48 : 0;
            return {
              cand: c,
              conseq,
              netScore:
                rankPrior +
                effSupportArea * 1.4 +
                supCnt * 3.5 -
                balErr * 10 -
                overhangCliffPenalty -
                pinnaclePenalty -
                heightSkipPenalty -
                conseq.tipRisk * 18 -
                (conseq.collides ? 140 : 0),
            };
          });
          evaluated.sort((a, b) => b.netScore - a.netScore);

          const safeEvaluated = evaluated.filter((e) => !e.conseq.collides);
          const basePool = safeEvaluated.length > 0 ? safeEvaluated : evaluated;
          // Keep random spread on the same lowest open layer so the bot never randomly jumps up onto a pinnacle
          const bestLayer = basePool[0]?.cand.layer ?? minCandLayer;
          const sameLayerPool = basePool.filter((e) => e.cand.layer <= bestLayer);
          const pool = sameLayerPool.length > 0 ? sameLayerPool : basePool;
          const spread = Math.min(profile.placeChoiceSpread, pool.length);
          const pickedEntry = pool[Math.floor(Math.random() * spread)] ?? pool[0];
          const base = pickedEntry.cand;
          if (!base) return null;

          // Clone so we never mutate cached candidate objects
          let pos: Vec3 = [base.pos[0], base.pos[1], base.pos[2]];
          let quat = base.quat.clone();
          let isFlippedOnSide = false;

          // Tiny organic hand tremor even on clean placements (kept tight under urgency/tall towers)
          const smallJitter = isUrgent ? 0.02 : botDifficulty === 'EASY' ? 0.08 : 0.035;
          pos[0] += (Math.random() - 0.5) * smallJitter * 2;
          pos[2] += (Math.random() - 0.5) * smallJitter * 2;
          const smallYawRad =
            ((Math.random() - 0.5) * (isUrgent ? 2 : botDifficulty === 'EASY' ? 8 : 3.5) * Math.PI) /
            180;
          quat = new THREE.Quaternion()
            .setFromAxisAngle(new THREE.Vector3(0, 1, 0), smallYawRad)
            .multiply(quat);

          // Check if any top-layer brick is already side-flipped -> never stack another flipped brick on top!
          const topLayerHasFlipped = blocks.some((b) => {
            if (b.isRemoved || b.id === bid || b.layer < base.layer - 1) return false;
            const bBody = getLiveBody(b.id);
            const r = bBody ? bBody.rotation() : null;
            const bq = r
              ? new THREE.Quaternion(r.x, r.y, r.z, r.w)
              : new THREE.Quaternion(...b.quaternion);
            const upY = new THREE.Vector3(0, 1, 0).applyQuaternion(bq).y;
            return Math.abs(upY) < 0.7;
          });

          // Creative / weird human-like placements ONLY when NOT urgent, on multi-brick footing (supCnt >= 2),
          // calm tower CoM, and not stacking on top of an already side-flipped brick!
          const hasSolidFooting =
            !isUrgent &&
            !topLayerHasFlipped &&
            (base.supportCount ?? 1) >= 2 &&
            (base.supportArea ?? 3) >= 2.8 &&
            (base.balanceErr ?? 0) <= 0.22 &&
            pickedEntry.conseq.tipRisk < 0.48;
          const adaptChaos =
            botDifficulty === 'ADAPTIVE' ? getAdaptiveCounterProfile().chaosMirrorLevel : 0;
          const quirkChance =
            botDifficulty === 'ADAPTIVE'
              ? Math.min(0.68, 0.22 + adaptChaos * 0.45)
              : botArchetype === 'TRICKSTER'
                ? 0.42
                : botArchetype === 'GAMBLER'
                  ? 0.36
                  : botArchetype === 'SNIPER'
                    ? 0.22
                    : 0.12;

          if (hasSolidFooting && Math.random() < quirkChance) {
            const tryPos: Vec3 = [base.pos[0], base.pos[1], base.pos[2]];
            let tryQuat = base.quat.clone();
            let tryFlipped = false;
            const roll = Math.random();
            if (roll < 0.28) {
              // Style A: Flip the brick onto its narrow side (just like pressing F!)
              tryFlipped = true;
              const baseYawSteps = base.layer % 2 === 1 ? 1 : 0;
              const flippedBase = buildPlacementQuaternion(baseYawSteps, true);
              const flipYawJitter = ((Math.random() - 0.5) * 14 * Math.PI) / 180;
              tryQuat = new THREE.Quaternion()
                .setFromAxisAngle(new THREE.Vector3(0, 1, 0), flipYawJitter)
                .multiply(flippedBase);
              tryPos[1] += (BLOCK_WIDTH - BLOCK_HEIGHT) * 0.5;
              tryPos[0] *= 0.82;
              tryPos[2] *= 0.82;
            } else if (roll < 0.7) {
              // Style B: Crooked / diagonal rotation (14°..34° twist like a chaotic human player!)
              const sign = Math.random() < 0.5 ? -1 : 1;
              const twistDeg = 14 + Math.random() * 20;
              const twistRad = (sign * twistDeg * Math.PI) / 180;
              tryQuat = new THREE.Quaternion()
                .setFromAxisAngle(new THREE.Vector3(0, 1, 0), twistRad)
                .multiply(base.quat.clone());
              tryPos[0] *= 0.86;
              tryPos[2] *= 0.86;
            } else {
              // Style C: Quirky overhang — slide brick slightly out over the edge along its long axis (kept safe <= 0.32)!
              const longAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(base.quat).normalize();
              const overhang = (Math.random() < 0.5 ? -1 : 1) * (0.18 + Math.random() * 0.14);
              tryPos[0] += longAxis.x * overhang;
              tryPos[2] += longAxis.z * overhang;
              const slightSkewRad = ((Math.random() - 0.5) * 10 * Math.PI) / 180;
              tryQuat = new THREE.Quaternion()
                .setFromAxisAngle(new THREE.Vector3(0, 1, 0), slightSkewRad)
                .multiply(base.quat.clone());
            }

            // Consequence check: ONLY use the weird placement if it won't collide or tip the tower!
            const quirkConseq = evaluatePlacementConsequence(bid, tryPos, tryQuat, tryFlipped);
            if (quirkConseq.safe) {
              pos = tryPos;
              quat = tryQuat;
              isFlippedOnSide = tryFlipped;
            }
          }

          return {
            ...base,
            pos,
            quat,
            isFlippedOnSide,
          };
        };

        // Start a new bot session if idle
        if (!botSessionRef.current) {
          if (stashedBlockId !== null) {
            const bid = stashedBlockId;
            if (blinkPlaceArmed) {
              performBlinkPlace(bid);
            } else {
              const sBody = getLiveBody(bid);
              if (sBody) {
                const cur = sBody.translation();
                const chosenPlace = pickBotPlacementPose(bid);
                setStashedBlockId(null);
                setDragBlockId(bid);
                onGrabBlock(bid, true);
                botSessionRef.current = {
                  blockId: bid,
                  phase: 'PLACING',
                  inspectUntilMs: nowMs,
                  pullStartedMs: nowMs,
                  placeStartedMs: nowMs,
                  alignedSinceMs: null,
                  startBlockPos: new THREE.Vector3(cur.x, cur.y, cur.z),
                  pullAxis: new THREE.Vector3(1, 0, 0),
                  pullSign: 1,
                  pullDistTarget: 0,
                  committed: true,
                  hasClearedTop: true,
                  stagePoint: new THREE.Vector3(cur.x, cur.y, cur.z),
                  chosenPlace,
                  probeBaseline: [],
                };
              }
            }
          } else {
            // Human-like composure: if the tower is still visibly rocking/swaying (e.g. from a
            // previous aborted probe or a wobbly single-block fulcrum), pause briefly until it
            // calms down instead of rapid-fire poking and pumping resonant sway!
            if (!isUrgent && botProbesUsedRef.current > 0) {
              let maxCrownSpeed = 0;
              for (const ob of blocks) {
                if (ob.isRemoved) continue;
                const obBody = getLiveBody(ob.id);
                if (!obBody) continue;
                try {
                  const v = obBody.linvel();
                  const sp = Math.hypot(v.x, v.y, v.z);
                  if (sp > maxCrownSpeed) maxCrownSpeed = sp;
                } catch {
                  // Ignore
                }
              }
              if (maxCrownSpeed > 0.16 && botCalmWaitUntilRef.current === 0) {
                botCalmWaitUntilRef.current = nowMs + 1300;
              }
              if (maxCrownSpeed > 0.14 && nowMs < botCalmWaitUntilRef.current) {
                return;
              }
              botCalmWaitUntilRef.current = 0;
            }

            // Pull-path consequence check: verify whether pulling a block in +1 or -1 would
            // smash into another block in the extraction lane OR clip an overhanging block above!
            const evaluatePullExitClearance = (
              candId: number,
              bPos: THREE.Vector3,
              pAxis: THREE.Vector3,
              sign: 1 | -1
            ): { corridorBlocked: boolean; neededStageDist: number } => {
              const lateralAxis = new THREE.Vector3(-pAxis.z, 0, pAxis.x);
              let corridorBlocked = false;
              let maxUpperExtent = 4.6;
              for (const ob of blocks) {
                if (ob.isRemoved || ob.id === candId) continue;
                const obBody = getLiveBody(ob.id);
                const ot = obBody ? obBody.translation() : null;
                const ox = ot ? ot.x : ob.position[0];
                const oy = ot ? ot.y : ob.position[1];
                const oz = ot ? ot.z : ob.position[2];

                const relX = ox - bPos.x;
                const relZ = oz - bPos.z;
                const along = (relX * pAxis.x + relZ * pAxis.z) * sign;
                const across = Math.abs(relX * lateralAxis.x + relZ * lateralAxis.z);

                // 1. Same-height obstacle directly in the horizontal extraction corridor
                if (
                  Math.abs(oy - bPos.y) < BLOCK_HEIGHT * 0.85 &&
                  along > BLOCK_LENGTH * 0.35 &&
                  along < 6.4 &&
                  across < BLOCK_WIDTH * 0.92
                ) {
                  corridorBlocked = true;
                }
                // 2. Overhanging upper block sticking out along our exit side -> widen stageDist so vertical lift clears it!
                if (oy > bPos.y + BLOCK_HEIGHT * 0.6 && along > 0) {
                  const farEdge = along + BLOCK_LENGTH * 0.52;
                  if (farEdge > maxUpperExtent) maxUpperExtent = farEdge;
                }
              }
              return {
                corridorBlocked,
                neededStageDist: THREE.MathUtils.clamp(maxUpperExtent + 1.55, 6.2, 8.6),
              };
            };

            const ranked = rankBotPullCandidates(
              blocks,
              activeZoneCall ?? null,
              activeRowCall ?? null,
              botDifficulty ?? 'NORMAL',
              botTriedIdsRef.current,
              loosestPingBlockId,
              botWantsMysteryPowerUp,
              botArchetype,
              botRiskAppetite
            );
            let candidateOrder = activeBlockId !== null ? [activeBlockId] : ranked;
            if (candidateOrder.length === 0 && botTriedIdsRef.current.size > 0) {
              botTriedIdsRef.current.clear();
              candidateOrder = rankBotPullCandidates(
                blocks,
                activeZoneCall ?? null,
                activeRowCall ?? null,
                botDifficulty ?? 'NORMAL',
                undefined,
                loosestPingBlockId,
                botWantsMysteryPowerUp,
                botArchetype,
                botRiskAppetite
              );
            }

            // Pull-stability consequence check: verify whether removing `candId` would leave the
            // Center of Mass of everything ABOVE this layer outside (or right on the edge of) the
            // remaining support footprint on this layer, causing the whole top part to tilt and fall!
            const evaluatePullStabilityConsequence = (
              candId: number,
              bPos: THREE.Vector3
            ): { wouldTip: boolean; tipRisk: number } => {
              let remMinX = Infinity;
              let remMaxX = -Infinity;
              let remMinZ = Infinity;
              let remMaxZ = -Infinity;
              let remCount = 0;

              let upperMass = 0;
              let upperSumX = 0;
              let upperSumZ = 0;
              const directUpper: Array<{ x: number; z: number; hx: number; hz: number }> = [];
              const remainingSameLayer: Array<{ x: number; z: number; hx: number; hz: number }> = [];

              for (const ob of blocks) {
                if (ob.isRemoved || ob.id === candId) continue;
                const obBody = getLiveBody(ob.id);
                const ot = obBody ? obBody.translation() : null;
                const or = obBody ? obBody.rotation() : null;
                const ox = ot ? ot.x : ob.position[0];
                const oy = ot ? ot.y : ob.position[1];
                const oz = ot ? ot.z : ob.position[2];
                const oq = or
                  ? new THREE.Quaternion(or.x, or.y, or.z, or.w)
                  : new THREE.Quaternion(...ob.quaternion);
                const ext = getWorldHalfExtents(oq);

                if (Math.abs(oy - bPos.y) <= BLOCK_HEIGHT * 0.55) {
                  remCount++;
                  remainingSameLayer.push({ x: ox, z: oz, hx: ext.hx, hz: ext.hz });
                  if (ox - ext.hx < remMinX) remMinX = ox - ext.hx;
                  if (ox + ext.hx > remMaxX) remMaxX = ox + ext.hx;
                  if (oz - ext.hz < remMinZ) remMinZ = oz - ext.hz;
                  if (oz + ext.hz > remMaxZ) remMaxZ = oz + ext.hz;
                } else if (oy > bPos.y + BLOCK_HEIGHT * 0.45) {
                  const m = ob.isTungsten ? 10 : ob.isHeavy ? 3 : 1;
                  upperMass += m;
                  upperSumX += ox * m;
                  upperSumZ += oz * m;
                  if (oy <= bPos.y + BLOCK_HEIGHT * 1.65) {
                    directUpper.push({ x: ox, z: oz, hx: ext.hx, hz: ext.hz });
                  }
                }
              }

              if (upperMass <= 0) return { wouldTip: false, tipRisk: 0 };
              if (remCount === 0) return { wouldTip: true, tipRisk: 2.0 };

              const upperComX = upperSumX / upperMass;
              const upperComZ = upperSumZ / upperMass;
              const remCx = (remMinX + remMaxX) * 0.5;
              const remCz = (remMinZ + remMaxZ) * 0.5;
              const remHalfW = Math.max(0.2, (remMaxX - remMinX) * 0.5);
              const remHalfD = Math.max(0.2, (remMaxZ - remMinZ) * 0.5);
              const rx = Math.abs(upperComX - remCx) / remHalfW;
              const rz = Math.abs(upperComZ - remCz) / remHalfD;
              let tipRisk = Math.max(rx, rz);

              // Also check if any brick directly resting on this layer would lose all/most support
              // and cantilever off the edge once `candId` is pulled out, OR if loose uncompressed
              // top bricks are sitting directly on `candId` (which get dragged/flung off by friction!).
              const candBodySelf = getLiveBody(candId);
              const candRotSelf = candBodySelf ? candBodySelf.rotation() : null;
              const candQuatSelf = candRotSelf
                ? new THREE.Quaternion(candRotSelf.x, candRotSelf.y, candRotSelf.z, candRotSelf.w)
                : new THREE.Quaternion();
              const candExtSelf = getWorldHalfExtents(candQuatSelf);
              let looseTopTouchingCount = 0;

              for (const ub of directUpper) {
                let remSupArea = 0;
                for (const rb of remainingSameLayer) {
                  const ox = Math.min(ub.x + ub.hx, rb.x + rb.hx) - Math.max(ub.x - ub.hx, rb.x - rb.hx);
                  const oz = Math.min(ub.z + ub.hz, rb.z + rb.hz) - Math.max(ub.z - ub.hz, rb.z - rb.hz);
                  if (ox > 0.04 && oz > 0.04) remSupArea += ox * oz;
                }
                const ubOutsideRemX = ub.x < remMinX + 0.12 || ub.x > remMaxX - 0.12;
                const ubOutsideRemZ = ub.z < remMinZ + 0.12 || ub.z > remMaxZ - 0.12;
                if (remSupArea < 0.95 || (ubOutsideRemX && ubOutsideRemZ)) {
                  tipRisk = Math.max(tipRisk, 1.35);
                }

                // Check if this direct-upper brick rests on `candId` with very little weight above it
                const touchX =
                  Math.min(ub.x + ub.hx, bPos.x + candExtSelf.hx) -
                  Math.max(ub.x - ub.hx, bPos.x - candExtSelf.hx);
                const touchZ =
                  Math.min(ub.z + ub.hz, bPos.z + candExtSelf.hz) -
                  Math.max(ub.z - ub.hz, bPos.z - candExtSelf.hz);
                if (touchX > 0.08 && touchZ > 0.08) {
                  looseTopTouchingCount++;
                }
              }

              // Lightly-loaded top bricks (<= 6 total brick-masses above this layer) resting on `candId`
              // have almost no downward compression and get flung away when `candId` slides out!
              if (looseTopTouchingCount > 0 && upperMass <= 6) {
                tipRisk = Math.max(tipRisk, 1.15);
              }

              // Lower-fulcrum lean check: if the tower is already leaning significantly, pulling an
              // edge block on the crushed/leaning side drags the whole upper stack past lower pivots!
              if (towerLeanMag > 0.32) {
                const leanDot =
                  (bPos.x * towerLeanX + bPos.z * towerLeanZ) / Math.max(0.01, towerLeanMag);
                if (leanDot > 0.45) {
                  tipRisk += 0.38;
                }
              }

              const tipLimit = botDifficulty === 'EASY' ? 0.96 : 0.78;
              return { wouldTip: tipRisk >= tipLimit, tipRisk };
            };

            // Compute live global tower instability vector combining:
            //   1. Top-crown lean (top 4 layers CoM minus base 4 layers CoM — undiluted by mid-tower)
            //   2. Worst hollow/unsupported cliff across all layers (e.g. missing edge blocks on L0/L2/L8
            //      shifting support center away from tower CoM -> pulling toward that hollow side topples it!)
            let towerLeanX = 0;
            let towerLeanZ = 0;
            let towerLeanMag = 0;
            let cliffDangerX = 0;
            let cliffDangerZ = 0;
            {
              let loX = 0, loZ = 0, loN = 0;
              let hiX = 0, hiZ = 0, hiN = 0;
              let allX = 0, allZ = 0, allM = 0;
              const layerBounds = new Map<
                number,
                { minX: number; maxX: number; minZ: number; maxZ: number }
              >();
              const maxLayerY = Math.max(2.0, towerTopY);
              const baseCutY = Math.min(2.2, maxLayerY * 0.25);
              const crownCutY = Math.max(baseCutY + 1.0, maxLayerY - BLOCK_HEIGHT * 4.5);
              for (const ob of blocks) {
                if (ob.isRemoved) continue;
                const obBody = getLiveBody(ob.id);
                const ot = obBody ? obBody.translation() : null;
                const or = obBody ? obBody.rotation() : null;
                const ox = ot ? ot.x : ob.position[0];
                const oy = ot ? ot.y : ob.position[1];
                const oz = ot ? ot.z : ob.position[2];
                const oq = or
                  ? new THREE.Quaternion(or.x, or.y, or.z, or.w)
                  : new THREE.Quaternion(...ob.quaternion);
                const ext = getWorldHalfExtents(oq);
                const m = ob.isTungsten ? 10 : ob.isHeavy ? 3 : 1;
                allX += ox * m;
                allZ += oz * m;
                allM += m;
                if (oy <= baseCutY) {
                  loX += ox; loZ += oz; loN++;
                }
                if (oy >= crownCutY) {
                  hiX += ox; hiZ += oz; hiN++;
                }
                const bnd = layerBounds.get(ob.layer) ?? {
                  minX: Infinity,
                  maxX: -Infinity,
                  minZ: Infinity,
                  maxZ: -Infinity,
                };
                if (ox - ext.hx < bnd.minX) bnd.minX = ox - ext.hx;
                if (ox + ext.hx > bnd.maxX) bnd.maxX = ox + ext.hx;
                if (oz - ext.hz < bnd.minZ) bnd.minZ = oz - ext.hz;
                if (oz + ext.hz > bnd.maxZ) bnd.maxZ = oz + ext.hz;
                layerBounds.set(ob.layer, bnd);
              }
              if (loN > 0 && hiN > 0) {
                towerLeanX = hiX / hiN - loX / loN;
                towerLeanZ = hiZ / hiN - loZ / loN;
                towerLeanMag = Math.hypot(towerLeanX, towerLeanZ);
              }
              if (allM > 0) {
                const comX = allX / allM;
                const comZ = allZ / allM;
                let worstRatio = 0;
                for (const bnd of layerBounds.values()) {
                  const cx = (bnd.minX + bnd.maxX) * 0.5;
                  const cz = (bnd.minZ + bnd.maxZ) * 0.5;
                  const hw = Math.max(0.45, (bnd.maxX - bnd.minX) * 0.5);
                  const hd = Math.max(0.45, (bnd.maxZ - bnd.minZ) * 0.5);
                  const dx = comX - cx;
                  const dz = comZ - cz;
                  const ratio = Math.max(Math.abs(dx) / hw, Math.abs(dz) / hd);
                  if (ratio > worstRatio) {
                    worstRatio = ratio;
                    cliffDangerX = dx;
                    cliffDangerZ = dz;
                  }
                }
              }
            }

            // Pick the highest-ranked block that has at least one unobstructed exit corridor
            // AND won't tip the upper tower's Center of Mass off the remaining support!
            let chosenPull: {
              targetId: number;
              targetBlock: BlockState;
              body: RapierRigidBody;
              blockPos: THREE.Vector3;
              pullAxis: THREE.Vector3;
              pullSign: 1 | -1;
              stageDist: number;
              tipRisk: number;
              corridorBlocked: boolean;
            } | null = null;

            for (const candId of candidateOrder.slice(0, 14)) {
              const candBlock = blocks.find((b) => b.id === candId && !b.isRemoved);
              const candBody = getLiveBody(candId);
              if (!candBlock || !candBody) continue;
              const t = candBody.translation();
              const r = candBody.rotation();
              const bPos = new THREE.Vector3(t.x, t.y, t.z);
              const bQuat = new THREE.Quaternion(r.x, r.y, r.z, r.w);
              const pAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(bQuat).setY(0);
              if (pAxis.lengthSq() < 1e-4) pAxis.set(1, 0, 0);
              else pAxis.normalize();

              const axisDot = t.x * pAxis.x + t.z * pAxis.z;
              const dangerAlongAxis =
                (towerLeanX + cliffDangerX) * pAxis.x + (towerLeanZ + cliffDangerZ) * pAxis.z;
              // Always pull OPPOSITE to the combined top-crown lean + hollow-support cliff vector so
              // friction pulls the tower AWAY from the unsupported cliff and back toward solid support!
              const prefSign: 1 | -1 =
                Math.abs(dangerAlongAxis) > 0.1
                  ? dangerAlongAxis >= 0
                    ? -1
                    : 1
                  : Math.abs(axisDot) > 0.08
                    ? axisDot >= 0
                      ? 1
                      : -1
                    : Math.random() < 0.5
                      ? 1
                      : -1;
              const altSign: 1 | -1 = prefSign === 1 ? -1 : 1;

              const prefCheck = evaluatePullExitClearance(candId, bPos, pAxis, prefSign);
              const altCheck = evaluatePullExitClearance(candId, bPos, pAxis, altSign);
              const stabCheck =
                activeBlockId === candId
                  ? { wouldTip: false, tipRisk: 0 }
                  : evaluatePullStabilityConsequence(candId, bPos);

              const clearSign = !prefCheck.corridorBlocked
                ? prefSign
                : !altCheck.corridorBlocked
                  ? altSign
                  : prefSign;
              const clearCheck = !prefCheck.corridorBlocked
                ? prefCheck
                : !altCheck.corridorBlocked
                  ? altCheck
                  : prefCheck;
              const isBlocked = prefCheck.corridorBlocked && altCheck.corridorBlocked;

              if (!isBlocked && !stabCheck.wouldTip) {
                chosenPull = {
                  targetId: candId,
                  targetBlock: candBlock,
                  body: candBody,
                  blockPos: bPos,
                  pullAxis: pAxis,
                  pullSign: clearSign,
                  stageDist: clearCheck.neededStageDist,
                  tipRisk: stabCheck.tipRisk,
                  corridorBlocked: false,
                };
                break;
              }
              // Keep safest fallback (lowest tipRisk, preferring unobstructed corridor) if all candidates are risky
              if (
                !chosenPull ||
                stabCheck.tipRisk + (isBlocked ? 0.45 : 0) <
                  chosenPull.tipRisk + (chosenPull.corridorBlocked ? 0.45 : 0)
              ) {
                chosenPull = {
                  targetId: candId,
                  targetBlock: candBlock,
                  body: candBody,
                  blockPos: bPos,
                  pullAxis: pAxis,
                  pullSign: clearSign,
                  stageDist: clearCheck.neededStageDist,
                  tipRisk: stabCheck.tipRisk,
                  corridorBlocked: isBlocked,
                };
              }
            }

            if (chosenPull) {
              const { targetId, targetBlock, blockPos, pullAxis, pullSign, stageDist } = chosenPull;
              const probeBaseline: Array<{ id: number; x: number; z: number; isDirect: boolean }> = [];
              const maxTowerLayer = blocks.reduce(
                (acc, b) => (!b.isRemoved && b.layer > acc ? b.layer : acc),
                0
              );
              for (const ob of blocks) {
                if (ob.isRemoved || ob.id === targetId) continue;
                const isDirect =
                  ob.layer >= targetBlock.layer + 1 && ob.layer <= targetBlock.layer + 3;
                const isTopCrown = ob.layer >= Math.max(targetBlock.layer + 1, maxTowerLayer - 1);
                if (!isDirect && !isTopCrown) continue;
                const obBody = getLiveBody(ob.id);
                if (!obBody) continue;
                try {
                  const ot = obBody.translation();
                  probeBaseline.push({ id: ob.id, x: ot.x, z: ot.z, isDirect });
                } catch {
                  // Ignore
                }
              }

              const inspectDuration =
                activeBlockId === targetId ? 80 : isUrgent ? 140 : 420;
              onBotHoverBlock?.(targetId);
              soundEngine.playHover(true, getBlockSoundMaterial(targetBlock));

              botSessionRef.current = {
                blockId: targetId,
                phase: 'INSPECTING',
                inspectUntilMs: nowMs + inspectDuration,
                pullStartedMs: nowMs + inspectDuration,
                placeStartedMs: 0,
                alignedSinceMs: null,
                startBlockPos: blockPos,
                pullAxis,
                pullSign,
                pullDistTarget: 0,
                committed: activeBlockId === targetId,
                hasClearedTop: false,
                stagePoint: new THREE.Vector3(
                  pullAxis.x * pullSign * stageDist,
                  blockPos.y,
                  pullAxis.z * pullSign * stageDist
                ),
                chosenPlace: null,
                probeBaseline,
              };
            }
          }
        }

        // Step active bot session
        const bSession = botSessionRef.current;
        if (bSession) {
          const bBlock = blocks.find((b) => b.id === bSession.blockId && !b.isRemoved);
          const body = getLiveBody(bSession.blockId);
          if (!bBlock || !body) {
            botSessionRef.current = null;
            soundEngine.stopSlide();
            onBotHoverBlock?.(null);
            if (!dragSessionRef.current) setDragBlockId(null);
          } else if (bSession.phase === 'INSPECTING') {
            if (nowMs >= bSession.inspectUntilMs) {
              // Capture fresh probeBaseline at the exact moment PULLING begins (not 420ms earlier during
              // INSPECTING!) so residual sway from a previous poke never triggers false-positive aborts!
              const freshBaseline: Array<{ id: number; x: number; z: number; isDirect?: boolean }> = [];
              const maxTowerLayer = blocks.reduce(
                (acc, b) => (!b.isRemoved && b.layer > acc ? b.layer : acc),
                0
              );
              for (const ob of blocks) {
                if (ob.isRemoved || ob.id === bSession.blockId) continue;
                const isDirect = ob.layer >= bBlock.layer + 1 && ob.layer <= bBlock.layer + 3;
                const isTopCrown = ob.layer >= Math.max(bBlock.layer + 1, maxTowerLayer - 1);
                if (!isDirect && !isTopCrown) continue;
                const obBody = getLiveBody(ob.id);
                if (!obBody) continue;
                try {
                  const ot = obBody.translation();
                  freshBaseline.push({ id: ob.id, x: ot.x, z: ot.z, isDirect });
                } catch {
                  // Ignore
                }
              }
              bSession.probeBaseline = freshBaseline;
              soundEngine.playSelect(true, getBlockSoundMaterial(bBlock));
              onBotHoverBlock?.(null);
              setDragBlockId(bSession.blockId);
              onGrabBlock(bSession.blockId, bSession.committed);
              bSession.phase = 'PULLING';
              bSession.pullStartedMs = nowMs;
            }
          } else if (bSession.phase === 'PULLING') {
            body.wakeUp();
            const cur = body.translation();
            const curVec = new THREE.Vector3(cur.x, cur.y, cur.z);
            const pulledDistPre = curVec.distanceTo(bSession.startBlockPos);
            const pullElapsedMs = nowMs - bSession.pullStartedMs;
            const isBurningOrUrgent = Boolean(
              thisAintMine || burningBlockId !== null || speedrunUrgent
            );
            // Human-like gentle initial probe: feel for pinched resistance slowly (< 0.35u) before
            // committing so we NEVER bulldoze past the commit threshold on a load-bearing block!
            const speedBoost = isBurningOrUrgent
              ? 2.6 * Math.max(1, speedMult * 0.75)
              : !bSession.committed && pulledDistPre < 0.34
                ? 0.52
                : speedMult > 1
                  ? speedMult * 1.35
                  : pullElapsedMs > 3200
                    ? 1.35
                    : 1.0;
            const effectivePullSpeed = profile.pullSpeed * speedBoost;
            bSession.pullDistTarget = Math.min(
              6.6,
              bSession.pullDistTarget + effectivePullSpeed * dt
            );

            const targetPos = bSession.startBlockPos
              .clone()
              .addScaledVector(
                bSession.pullAxis,
                bSession.pullSign * bSession.pullDistTarget
              );
            const posErr = targetPos.clone().sub(curVec);

            // Check live upper-tower drag even after commit so we can feather speed & micro-wiggle free
            let liveDirectDrag = 0;
            let liveTopSway = 0;
            if (pulledDistPre > 0.04) {
              for (const base of bSession.probeBaseline) {
                const obBody = getLiveBody(base.id);
                if (!obBody) continue;
                try {
                  const ot = obBody.translation();
                  const ddx = ot.x - base.x;
                  const ddz = ot.z - base.z;
                  const shift = Math.hypot(ddx, ddz);
                  const dragAlong =
                    (ddx * bSession.pullAxis.x + ddz * bSession.pullAxis.z) * bSession.pullSign;
                  if (base.isDirect && dragAlong > liveDirectDrag) liveDirectDrag = dragAlong;
                  if (shift > liveTopSway) liveTopSway = shift;
                } catch {
                  // Ignore
                }
              }
            }

            const maxPullVel =
              !bSession.committed && !isBurningOrUrgent
                ? 1.55
                : bSession.committed && liveDirectDrag > 0.14 && !isBurningOrUrgent
                  ? 1.9 // Feather pull speed if upper bricks are dragging instead of bulldozing!
                  : pullElapsedMs > 3500
                    ? 4.6
                    : 3.8;
            const axisVel = THREE.MathUtils.clamp(
              posErr.dot(bSession.pullAxis) * 10,
              -maxPullVel,
              maxPullVel
            );
            const lateralErr = posErr
              .clone()
              .addScaledVector(bSession.pullAxis, -posErr.dot(bSession.pullAxis));

            const elapsed = state.clock.elapsedTime;
            // Subtle human micro-wiggle perpendicular to pull axis when easing a tight committed brick free
            const wiggleAmp =
              bSession.committed && liveDirectDrag > 0.1 ? 0.028 : 0.011;
            const trX = Math.sin(elapsed * 26.3) * wiggleAmp;
            const trY = Math.cos(elapsed * 31.7) * 0.006;
            const trZ = Math.cos(elapsed * 24.1) * wiggleAmp;

            const vx = bSession.pullAxis.x * axisVel + lateralErr.x * 6.5 + trX * 5.0;
            const vz = bSession.pullAxis.z * axisVel + lateralErr.z * 6.5 + trZ * 5.0;
            const curVel = body.linvel();
            const vy = THREE.MathUtils.clamp(
              (bSession.startBlockPos.y - cur.y) * 9 + curVel.y * 0.25 + trY * 3.5,
              -3.5,
              3.5
            );
            body.setLinvel({ x: vx, y: vy, z: vz }, true);
            const ang = body.angvel();
            body.setAngvel(
              { x: ang.x * 0.32, y: ang.y * 0.32, z: ang.z * 0.32 },
              true
            );

            soundEngine.updateSlide(
              Math.abs(axisVel),
              true,
              getBlockSoundMaterial(bBlock)
            );

            const pulledDist = pulledDistPre;

            // Smart pre-commit load-bearing & friction probe (modeled directly on human technique!):
            // - Never stop checking for severe load-bearing drag (up to 6 probes!) so the bot NEVER
            //   blindly commits to a pinched block that drags 20+ upper blocks with it!
            // - Watches BOTH direct layers (L+1..L+3) AND top-crown lever-arm sway!
            const canNormalProbe = !isBurningOrUrgent && botProbesUsedRef.current < profile.maxProbes;
            const canEmergencyDragAbort =
              !isBurningOrUrgent && botProbesUsedRef.current < 6;
            if (!bSession.committed && pulledDist < 0.34 && canEmergencyDragAbort) {
              const maxUpperShift = liveTopSway;
              const maxDragAlongPull = liveDirectDrag;
              // Give '?' mystery blocks slightly higher micro-rub tolerance so the bot doesn't abort safe power-ups
              const effTolerance = bBlock.hasMysteryPowerUp
                ? profile.probeTolerance * 1.3
                : profile.probeTolerance;
              const tooTight = canNormalProbe && pullElapsedMs > 780 && pulledDist < 0.12;
              const upperShifted =
                canNormalProbe && effTolerance > 0 && maxUpperShift > effTolerance;
              const severeLoadDrag =
                maxDragAlongPull > 0.042 || maxUpperShift > 0.11;

              if (tooTight || upperShifted || severeLoadDrag) {
                // Nudge the aborted block gently back toward its resting slot so we don't leave the tower crooked
                body.setLinvel(
                  {
                    x: (bSession.startBlockPos.x - cur.x) * 3.5,
                    y: 0,
                    z: (bSession.startBlockPos.z - cur.z) * 3.5,
                  },
                  true
                );
                body.setAngvel({ x: 0, y: 0, z: 0 }, true);
                soundEngine.stopSlide();
                recordAdaptiveBlockLooseness(bSession.blockId, false);
                botTriedIdsRef.current.add(bSession.blockId);
                botProbesUsedRef.current += 1;
                setDragBlockId(null);
                botSessionRef.current = null;
              }
            }

            if (botSessionRef.current) {
              if (!bSession.committed && pulledDist >= 0.35) {
                bSession.committed = true;
                recordAdaptiveBlockLooseness(bSession.blockId, true);
                onGrabBlock(bSession.blockId, true);
              }

              if (bSession.committed && pullElapsedMs >= 2600 && !bSession.returnReceiptSent) {
                bSession.returnReceiptSent = true;
                onBotStuckCommitted?.(bSession.blockId, pullElapsedMs);
              }

              const axisDist = cur.x * bSession.pullAxis.x + cur.z * bSession.pullAxis.z;
              // Before lifting into PLACING, verify no upper block is still riding on top of our brick!
              let hasBlockRidingOnTop = false;
              if (Math.abs(axisDist) > 5.35 && Math.abs(axisDist) < 7.2) {
                for (const ob of blocks) {
                  if (ob.isRemoved || ob.id === bSession.blockId) continue;
                  const obBody = getLiveBody(ob.id);
                  if (!obBody) continue;
                  try {
                    const ot = obBody.translation();
                    if (
                      ot.y > cur.y + BLOCK_HEIGHT * 0.3 &&
                      ot.y < cur.y + BLOCK_HEIGHT * 2.2 &&
                      Math.hypot(ot.x - cur.x, ot.z - cur.z) < 2.2
                    ) {
                      hasBlockRidingOnTop = true;
                      break;
                    }
                  } catch {
                    // Ignore
                  }
                }
              }
              if (Math.abs(axisDist) > 5.35 && !hasBlockRidingOnTop) {
                soundEngine.stopSlide();
                if (easyExtractActive) {
                  setEasyExtractClearedLocally(true);
                  onBlockClearedTower();
                }
                onGrabBlock(bSession.blockId, true);
                onBotClearedTower?.(bSession.blockId);

                if (blinkPlaceArmed) {
                  const clearedId = bSession.blockId;
                  botSessionRef.current = null;
                  performBlinkPlace(clearedId);
                } else {
                  const dirSign = axisDist >= 0 ? 1 : -1;
                  const lateralOffset = bSession.startBlockPos
                    .clone()
                    .addScaledVector(
                      bSession.pullAxis,
                      -bSession.startBlockPos.dot(bSession.pullAxis)
                    );
                  bSession.stagePoint = lateralOffset.addScaledVector(
                    bSession.pullAxis,
                    dirSign * 6.2
                  );
                  bSession.chosenPlace = pickBotPlacementPose(bSession.blockId);
                  bSession.phase = 'PLACING';
                  bSession.placeStartedMs = nowMs;
                  bSession.alignedSinceMs = null;
                  bSession.committed = true;
                  bSession.hasClearedTop = false;
                  bSession.alignedOverSlot = false;
                }
              }
            }
          } else if (bSession.phase === 'PLACING') {
            if (blinkPlaceArmed) {
              const bid = bSession.blockId;
              botSessionRef.current = null;
              performBlinkPlace(bid);
            } else {
              body.wakeUp();
              const cur = body.translation();
              const topSlot = validTopSlots[0] ?? null;
              const baseSlotY =
                bSession.chosenPlace?.pos[1] ?? topSlot?.position[1] ?? 9.25;
              // Stage 1: Lift well ABOVE the tallest brick on the tower (not just baseSlotY!) so we never clip taller blocks when gliding to a lower open slot
              const liftClearY = Math.max(baseSlotY, towerTopY) + BLOCK_HEIGHT + 0.55;

              if (!bSession.hasClearedTop && cur.y >= liftClearY - 0.14) {
                bSession.hasClearedTop = true;
                bSession.alignedOverSlot = false;
                bSession.chosenPlace =
                  pickBotPlacementPose(bSession.blockId) ?? bSession.chosenPlace;
              }

              if (!bSession.hasClearedTop) {
                const liftQuat =
                  bSession.chosenPlace?.quat ??
                  buildPlacementQuaternion(topSlot ? topSlot.layer % 2 : 0, false);
                driveBodyTowardPose(
                  body,
                  bSession.stagePoint.x,
                  liftClearY,
                  bSession.stagePoint.z,
                  liftQuat,
                  isUrgent ? 18 : 14
                );
              } else {
                const chosen =
                  bSession.chosenPlace ??
                  pickBotPlacementPose(bSession.blockId) ?? {
                    layer: topSlot?.layer ?? 18,
                    slot: topSlot?.slot ?? 1,
                    pos: (topSlot?.position ?? [0, baseSlotY, 0]) as Vec3,
                    quat: buildPlacementQuaternion(topSlot ? topSlot.layer % 2 : 0, false),
                  };
                bSession.chosenPlace = chosen;

                const horizErr = Math.hypot(cur.x - chosen.pos[0], cur.z - chosen.pos[2]);
                const clearanceHalfH = chosen.isFlippedOnSide
                  ? BLOCK_WIDTH * 0.5 + 0.25
                  : BLOCK_HEIGHT;
                const glideRefY = Math.max(chosen.pos[1], towerTopY);
                const highGlideY = glideRefY + clearanceHalfH + 0.45;
                const lowerTargetY = chosen.pos[1] + 0.05;

                // Stage 2: Glide horizontally HIGH above existing top-layer bricks so we never sweep/bulldoze them!
                if (!bSession.alignedOverSlot) {
                  driveBodyTowardPose(
                    body,
                    chosen.pos[0],
                    highGlideY,
                    chosen.pos[2],
                    chosen.quat,
                    isUrgent ? 17 : 13
                  );
                  if (horizErr < 0.095 && cur.y >= glideRefY + clearanceHalfH + 0.15) {
                    bSession.alignedOverSlot = true;
                    bSession.alignedSinceMs = null;
                  }
                } else {
                  // Stage 3: Descend straight down vertically into the open slot & release gently
                  driveBodyTowardPose(
                    body,
                    chosen.pos[0],
                    lowerTargetY,
                    chosen.pos[2],
                    chosen.quat,
                    isUrgent ? 16 : 11.5
                  );
                }

                const vertErr = Math.abs(cur.y - lowerTargetY);
                const placeElapsed = nowMs - bSession.placeStartedMs;

                if (bSession.alignedOverSlot && horizErr < 0.085 && vertErr < 0.16) {
                  if (bSession.alignedSinceMs === null) {
                    bSession.alignedSinceMs = nowMs;
                  }
                } else if (!bSession.alignedOverSlot) {
                  bSession.alignedSinceMs = null;
                }

                const holdNeedMs = isUrgent ? 60 : 140;
                const readyToDrop =
                  (bSession.alignedOverSlot &&
                    bSession.alignedSinceMs !== null &&
                    nowMs - bSession.alignedSinceMs >= holdNeedMs) ||
                  placeElapsed >= 3200;

                if (readyToDrop) {
                  const dropPos: Vec3 = [
                    chosen.pos[0],
                    chosen.pos[1] + 0.02,
                    chosen.pos[2],
                  ];
                  const finalQuat = chosen.quat.clone();
                  body.setTranslation(
                    {
                      x: dropPos[0],
                      y: THREE.MathUtils.clamp(cur.y, dropPos[1] + 0.02, dropPos[1] + 0.1),
                      z: dropPos[2],
                    },
                    true
                  );
                  body.setRotation(
                    { x: finalQuat.x, y: finalQuat.y, z: finalQuat.z, w: finalQuat.w },
                    true
                  );
                  body.setLinvel({ x: 0, y: -0.38, z: 0 }, true);
                  body.setAngvel({ x: 0, y: 0, z: 0 }, true);
                  body.wakeUp();

                  soundEngine.playPlace(true, getBlockSoundMaterial(bBlock));
                  stashedOrientationRef.current = null;
                  setDragBlockId(null);
                  setStashedBlockId(null);
                  onBotHoverBlock?.(null);
                  botSessionRef.current = null;

                  pendingPlacementRef.current = {
                    blockId: bBlock.id,
                    layer: chosen.layer,
                    slot: chosen.slot,
                    dropPos,
                    finalQuat,
                    releasedAt: nowMs,
                    stillSince: null,
                  };
                  if (typeof chosen.supportArea === 'number') {
                    recordPendingPlacementMetrics(
                      chosen.supportArea,
                      chosen.supportCount ?? 1,
                      chosen.balanceErr ?? 0
                    );
                  }
                  schedulePlacementWatchdog(1400);
                }
              }
            }
          }
        }
      }
    }

    // 1-coop. Host applies remote teammates' simultaneous Group Effort drags & queued placements
    if (isLocalSimulator && isGroupEffort && status === 'PLAYING') {
      const nowMs = performance.now();
      if (remoteCoopDragsRef) {
        for (const [remotePlayerId, drag] of remoteCoopDragsRef.current.entries()) {
          if (nowMs - drag.updatedAt > 260) {
            // Remote player released mid-pull or stopped dragging
            const releasedBody = getLiveBody(drag.blockId);
            if (releasedBody && drag.phase === 'PULLING') {
              try {
                releasedBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
                releasedBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
              } catch {
                // Ignore
              }
            }
            remoteCoopDragsRef.current.delete(remotePlayerId);
            continue;
          }
          const remoteBody = getLiveBody(drag.blockId);
          if (!remoteBody) continue;
          try {
            remoteBody.wakeUp();
            const cur = remoteBody.translation();
            const curRadial = Math.hypot(cur.x, cur.z);
            let clearance = hostCoopClearanceRef.current.get(remotePlayerId);
            if (!clearance || clearance.blockId !== drag.blockId) {
              const isSpawnedInHand = groupEffortPieceOnHandIds.has(drag.blockId);
              const dirX = Math.hypot(drag.position[0], drag.position[2]) > 0.25 ? drag.position[0] : cur.x || 1;
              const dirZ = Math.hypot(drag.position[0], drag.position[2]) > 0.25 ? drag.position[2] : cur.z || 0;
              const dirLen = Math.hypot(dirX, dirZ) || 1;
              clearance = {
                blockId: drag.blockId,
                clearedOutward: isSpawnedInHand || curRadial >= 4.95,
                clearedTop: isSpawnedInHand || (curRadial >= 4.95 && cur.y >= towerTopY + 0.1),
                outwardDir: new THREE.Vector2(dirX / dirLen, dirZ / dirLen),
                startY: cur.y,
              };
              hostCoopClearanceRef.current.set(remotePlayerId, clearance);
            }

            if (curRadial >= 4.95) {
              clearance.clearedOutward = true;
              const len = Math.hypot(cur.x, cur.z) || 1;
              clearance.outwardDir.set(cur.x / len, cur.z / len);
            }
            if (clearance.clearedOutward && cur.y >= towerTopY + 0.1) {
              clearance.clearedTop = true;
            }

            let safeTargetX = drag.position[0];
            let safeTargetY = drag.position[1];
            let safeTargetZ = drag.position[2];

            if (drag.phase === 'PULLING' || !clearance.clearedOutward) {
              // Stage 1: NEVER lift upward while the real Host physics body is still inside the tower!
              safeTargetY = clearance.startY;
              if (drag.phase === 'PLACING' && !clearance.clearedOutward) {
                // Keep sliding strictly horizontally outward along the pull axis until clear of the tower
                safeTargetX = clearance.outwardDir.x * 5.8;
                safeTargetZ = clearance.outwardDir.y * 5.8;
              }
            } else if (!clearance.clearedTop) {
              // Stage 2: Lift straight UP outside the tower (radial >= 5.6) before allowing horizontal movement over the top!
              safeTargetX = clearance.outwardDir.x * 5.85;
              safeTargetZ = clearance.outwardDir.y * 5.85;
              safeTargetY = Math.max(drag.position[1], towerTopY + 0.75);
            }

            tempQuatA.set(
              drag.quaternion[0],
              drag.quaternion[1],
              drag.quaternion[2],
              drag.quaternion[3]
            );
            driveBodyTowardPose(
              remoteBody,
              safeTargetX,
              safeTargetY,
              safeTargetZ,
              tempQuatA,
              drag.phase === 'PULLING' || !clearance.clearedOutward ? 9 : 14
            );
          } catch {
            bodyRefs.current.delete(drag.blockId);
          }
        }
      }

      if (pendingCoopReleasesRef && pendingCoopReleasesRef.current.length > 0) {
        const queued = pendingCoopReleasesRef.current.splice(0, pendingCoopReleasesRef.current.length);
        for (const req of queued) {
          remoteCoopDragsRef?.current.delete(req.playerId);
          hostCoopClearanceRef.current.delete(req.playerId);
          const reqBody = getLiveBody(req.blockId);
          if (!reqBody) continue;
          try {
            if (req.isBlink) {
              const candidates = buildBlinkCandidates(req.blockId);
              const chosen = candidates[0];
              if (!chosen) continue;
              const dropPos: Vec3 = [chosen.pos[0], chosen.pos[1] + 0.015, chosen.pos[2]];
              const finalQuat = chosen.quat.clone();
              reqBody.setTranslation({ x: dropPos[0], y: dropPos[1], z: dropPos[2] }, true);
              reqBody.setRotation(
                { x: finalQuat.x, y: finalQuat.y, z: finalQuat.z, w: finalQuat.w },
                true
              );
              reqBody.setLinvel({ x: 0, y: -0.05, z: 0 }, true);
              reqBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
              reqBody.wakeUp();
              pendingCoopPlacementsRef.current.set(req.playerId, {
                playerId: req.playerId,
                blockId: req.blockId,
                layer: chosen.layer,
                slot: chosen.slot,
                dropPos,
                finalQuat,
                releasedAt: nowMs,
                stillSince: null,
                isBlink: true,
                blinkAttempt: 1,
                blinkCandidates: candidates,
              });
            } else {
              const finalQuat = new THREE.Quaternion(
                req.quaternion[0],
                req.quaternion[1],
                req.quaternion[2],
                req.quaternion[3]
              );
              reqBody.setTranslation(
                { x: req.dropPos[0], y: req.dropPos[1] + 0.04, z: req.dropPos[2] },
                true
              );
              reqBody.setRotation(
                { x: finalQuat.x, y: finalQuat.y, z: finalQuat.z, w: finalQuat.w },
                true
              );
              reqBody.setLinvel({ x: 0, y: -0.45, z: 0 }, true);
              reqBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
              reqBody.wakeUp();
              pendingCoopPlacementsRef.current.set(req.playerId, {
                playerId: req.playerId,
                blockId: req.blockId,
                layer: req.layer,
                slot: req.slot,
                dropPos: req.dropPos,
                finalQuat,
                releasedAt: nowMs,
                stillSince: null,
              });
            }
          } catch {
            bodyRefs.current.delete(req.blockId);
          }
        }
      }

      // Monitor stability of remote teammates' dropped / blinked blocks
      for (const [remotePlayerId, pend] of pendingCoopPlacementsRef.current.entries()) {
        const placedBody = getLiveBody(pend.blockId);
        if (!placedBody || nowMs - pend.releasedAt < 140) continue;
        try {
          const t = placedBody.translation();
          const r = placedBody.rotation();
          const v = placedBody.linvel();
          const w = placedBody.angvel();
          const linSpeed = Math.hypot(v.x, v.y, v.z);
          const angSpeed = Math.hypot(w.x, w.y, w.z);

          if (pend.isBlink) {
            tempQuatA.set(r.x, r.y, r.z, r.w);
            const localUp = tempVecA.set(0, 1, 0).applyQuaternion(tempQuatA);
            const lateralDrift = Math.hypot(t.x - pend.dropPos[0], t.z - pend.dropPos[2]);
            const fellOrTipped =
              t.y < pend.dropPos[1] - 0.42 ||
              localUp.y < 0.78 ||
              lateralDrift > 1.35 ||
              nowMs - pend.releasedAt > 1450;
            if (fellOrTipped) {
              const attempt = pend.blinkAttempt ?? 1;
              const candidates = pend.blinkCandidates ?? buildBlinkCandidates(pend.blockId);
              if (attempt < 5 && candidates.length > 0) {
                const nextCand = candidates[attempt % candidates.length];
                const nextDrop: Vec3 = [nextCand.pos[0], nextCand.pos[1] + 0.015, nextCand.pos[2]];
                placedBody.setTranslation(
                  { x: nextDrop[0], y: nextDrop[1], z: nextDrop[2] },
                  true
                );
                placedBody.setRotation(
                  {
                    x: nextCand.quat.x,
                    y: nextCand.quat.y,
                    z: nextCand.quat.z,
                    w: nextCand.quat.w,
                  },
                  true
                );
                placedBody.setLinvel({ x: 0, y: -0.05, z: 0 }, true);
                placedBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
                placedBody.wakeUp();
                pend.layer = nextCand.layer;
                pend.slot = nextCand.slot;
                pend.dropPos = nextDrop;
                pend.finalQuat = nextCand.quat.clone();
                pend.releasedAt = nowMs;
                pend.stillSince = null;
                pend.blinkAttempt = attempt + 1;
                pend.blinkCandidates = candidates;
              } else {
                pendingCoopPlacementsRef.current.delete(remotePlayerId);
              }
              continue;
            }
          }

          if (linSpeed < 0.08 && angSpeed < 0.14) {
            if (pend.stillSince === null) {
              pend.stillSince = nowMs;
            } else if (nowMs - pend.stillSince >= 160) {
              tempQuatA.set(r.x, r.y, r.z, r.w);
              const placedExt = getWorldHalfExtents(tempQuatA);
              const placedBottomY = t.y - placedExt.hy;
              const supportBlockIds: number[] = [];
              for (const other of blocks) {
                if (other.id === pend.blockId || other.isRemoved) continue;
                const otherBody = getLiveBody(other.id);
                if (!otherBody) continue;
                try {
                  const ot = otherBody.translation();
                  const orot = otherBody.rotation();
                  tempQuatB.set(orot.x, orot.y, orot.z, orot.w);
                  const otherExt = getWorldHalfExtents(tempQuatB);
                  const otherTopY = ot.y + otherExt.hy;
                  if (Math.abs(otherTopY - placedBottomY) > 0.35) continue;
                  const ox = placedExt.hx + otherExt.hx - Math.abs(t.x - ot.x);
                  const oz = placedExt.hz + otherExt.hz - Math.abs(t.z - ot.z);
                  if (ox > 0.02 && oz > 0.02) {
                    supportBlockIds.push(other.id);
                  }
                } catch {
                  bodyRefs.current.delete(other.id);
                }
              }
              pendingCoopPlacementsRef.current.delete(remotePlayerId);
              onCoopPlayerPlaced?.(
                remotePlayerId,
                pend.blockId,
                {
                  position: [t.x, t.y, t.z],
                  quaternion: [r.x, r.y, r.z, r.w],
                },
                pend.layer,
                pend.slot,
                supportBlockIds
              );
            }
          } else {
            pend.stillSince = null;
          }
        } catch {
          pendingCoopPlacementsRef.current.delete(remotePlayerId);
        }
      }
    }

    // 1a. Reworked Karate Flick (Super Smash Bros. Ultimate):
    // 0..1.5s: Zoom camera in on the struck block for ALL players + hitstop freeze!
    // 1.5s:    Block loses collision immediately, launches diagonally out, camera smoothly returns!
    // 2.15s:   Blast-Zone KO explosion + sound + brief KO camera rumble!
    // 2.47s:   Active simulator commits block removal & enters SETTLING (KO beam finishes fading out).
    if (karateSmash && status !== 'GAME_OVER') {
      const nowMs = performance.now();
      let camState = karateCamRef.current;
      if (!camState || camState.smashId !== karateSmash.id) {
        const originVec = new THREE.Vector3(
          karateSmash.origin[0],
          karateSmash.origin[1],
          karateSmash.origin[2]
        );
        const savedCamPos = camera.position.clone();
        const savedTarget = controlsRef.current
          ? controlsRef.current.target.clone()
          : new THREE.Vector3(0, Math.max(3, towerTopY * 0.5), 0);
        const viewDir = savedCamPos.clone().sub(originVec);
        if (viewDir.lengthSq() < 0.01) viewDir.set(0.6, 0.25, 0.8);
        viewDir.y *= 0.35;
        viewDir.normalize();
        const zoomCamPos = originVec
          .clone()
          .addScaledVector(viewDir, 5.2)
          .add(new THREE.Vector3(0, 0.35, 0));
        if (zoomCamPos.y < 1.1) zoomCamPos.y = 1.1;

        camState = {
          smashId: karateSmash.id,
          startedPerf: nowMs,
          savedCamPos,
          savedTarget,
          zoomCamPos,
          zoomTarget: originVec,
          releasedCollision: false,
          cameraReleased: false,
          koPlayed: false,
          completed: false,
        };
        karateCamRef.current = camState;
      }

      const elapsedMs = nowMs - camState.startedPerf;
      const impactMs = karateSmash.impactDurationMs || KARATE_SMASH_IMPACT_MS;
      const flightMs = karateSmash.flightDurationMs || KARATE_SMASH_FLIGHT_MS;
      const launchEndMs = impactMs + flightMs;
      const returnDurationMs = 540;

      if (elapsedMs < impactMs) {
        // Phase 1: Dramatic zoomed-in Smash Ultimate impact frame + hitstop micro-shake
        const zoomAlpha = 1 - Math.exp(-24 * delta);
        camera.position.lerp(camState.zoomCamPos, zoomAlpha);
        const shakeAmp = elapsedMs < 380 ? 0.14 : 0.042;
        const sx = Math.sin(nowMs * 0.095) * shakeAmp;
        const sy = Math.cos(nowMs * 0.123) * (shakeAmp * 0.7);
        const sz = Math.sin(nowMs * 0.111 + 1.4) * shakeAmp;
        camera.lookAt(
          camState.zoomTarget.x + sx,
          camState.zoomTarget.y + sy,
          camState.zoomTarget.z + sz
        );
      } else {
        // Phase 2: Release collision on the struck block immediately at 1.5s!
        if (!camState.releasedCollision) {
          camState.releasedCollision = true;
          setKarateLaunchedSmashId(karateSmash.id);
          karateFlickRemovedIdsRef.current.add(karateSmash.blockId);

          if (isLocalSimulator) {
            const flickedId = karateSmash.blockId;
            // Detach any Superglue impulse joints referencing the launched block
            for (const [key, joint] of glueJointsRef.current.entries()) {
              const [aStr, bStr] = key.split('-');
              if (Number(aStr) === flickedId || Number(bStr) === flickedId) {
                try {
                  world.removeImpulseJoint(joint, true);
                } catch {
                  // Ignore already-removed joints
                }
                glueJointsRef.current.delete(key);
              }
            }
            // Synchronously disable all colliders & body in Rapier WASM BEFORE the next physics step
            // (never sweep with setNextKinematicTranslation, which bulldozes blocks below!).
            const flickedBody = getLiveBody(flickedId);
            if (flickedBody) {
              try {
                const nCols = flickedBody.numColliders();
                for (let ci = 0; ci < nCols; ci++) {
                  const col = flickedBody.collider(ci);
                  col.setSensor(true);
                  col.setEnabled(false);
                }
                flickedBody.setLinvel({ x: 0, y: 0, z: 0 }, false);
                flickedBody.setAngvel({ x: 0, y: 0, z: 0 }, false);
                flickedBody.setEnabled(false);
              } catch {
                // Ignore already-disposed body
              }
            }
            bodyRefs.current.delete(flickedId);
            // Wake immediate neighbors so the tower reacts naturally to losing this block
            const flickedBlock = blocks.find((b) => b.id === flickedId);
            const flickLayer = flickedBlock?.layer ?? 0;
            for (const other of blocks) {
              if (other.id === flickedId || other.isRemoved) continue;
              if (Math.abs(other.layer - flickLayer) > 2) continue;
              const ob = getLiveBody(other.id);
              if (ob) {
                try {
                  ob.wakeUp();
                } catch {
                  bodyRefs.current.delete(other.id);
                }
              }
            }
          }
        }

        // Smooth camera pull-back to each player's saved tower view
        if (!camState.cameraReleased) {
          const retT = Math.min(1, (elapsedMs - impactMs) / returnDurationMs);
          const ease = 1 - Math.pow(1 - retT, 3);
          camera.position.lerpVectors(camState.zoomCamPos, camState.savedCamPos, ease);
          tempVecA.lerpVectors(camState.zoomTarget, camState.savedTarget, ease);
          camera.lookAt(tempVecA);
          if (retT >= 1) {
            camState.cameraReleased = true;
            camera.position.copy(camState.savedCamPos);
            if (controlsRef.current) {
              controlsRef.current.target.copy(camState.savedTarget);
              controlsRef.current.update();
            }
            setKarateCameraLocked(false);
          }
        }

        // Phase 3: Blast-Zone KO explosion SFX + juicy camera rumble
        if (!camState.koPlayed && elapsedMs >= launchEndMs) {
          camState.koPlayed = true;
          soundEngine.playSmashKo(false);
        }
        if (elapsedMs >= launchEndMs && elapsedMs < launchEndMs + 240 && controlsRef.current) {
          const koFade = 1 - (elapsedMs - launchEndMs) / 240;
          const rumble = 0.22 * koFade;
          camera.position.x = camState.savedCamPos.x + Math.sin(nowMs * 0.14) * rumble;
          camera.position.y = camState.savedCamPos.y + Math.cos(nowMs * 0.17) * rumble;
        } else if (
          camState.cameraReleased &&
          elapsedMs >= launchEndMs + 240 &&
          elapsedMs < launchEndMs + 300
        ) {
          camera.position.copy(camState.savedCamPos);
        }

        // Commit removal & enter SETTLING once the block is out and KO blast has erupted
        if (
          isLocalSimulator &&
          status === 'PLAYING' &&
          !camState.completed &&
          !collapseReportedRef.current &&
          elapsedMs >= launchEndMs + 320
        ) {
          camState.completed = true;
          const flickedId = karateSmash.blockId;
          bodyRefs.current.delete(flickedId);
          onKarateFlickComplete(flickedId);
        }
      }
    }

    // 1a-ii. Law & Order Holographic Tower Realignment:
    // Smoothly sweeps blocks from bottom to top into flush aligned layer slots on ALL clients.
    if (lawAndOrder && status === 'PLAYING') {
      const nowMs = performance.now();
      let anim = lawAndOrderAnimRef.current;
      if (!anim || anim.id !== lawAndOrder.id) {
        anim = {
          id: lawAndOrder.id,
          startedPerf: nowMs,
          completed: false,
          moves: lawAndOrder.moves,
        };
        lawAndOrderAnimRef.current = anim;
        // Detach any Superglue impulse joints during kinematic realignment so they rebuild cleanly
        if (isLocalSimulator) {
          for (const [key, joint] of glueJointsRef.current.entries()) {
            try {
              world.removeImpulseJoint(joint, true);
            } catch {
              // Ignore already-removed joints
            }
            glueJointsRef.current.delete(key);
          }
        }
      }

      const elapsedMs = nowMs - anim.startedPerf;
      const durationMs = lawAndOrder.durationMs || 2200;
      const u = Math.min(1, elapsedMs / Math.max(1, durationMs));
      let maxLayer = 1;
      for (const m of lawAndOrder.moves) {
        if (m.toLayer > maxLayer) maxLayer = m.toLayer;
      }

      for (const m of lawAndOrder.moves) {
        const body = getLiveBody(m.blockId);
        if (!body) continue;
        const layerFrac = m.toLayer / maxLayer;
        const startU = layerFrac * 0.42;
        const endU = Math.min(0.86, startU + 0.36);
        const localT = THREE.MathUtils.clamp((u - startU) / Math.max(0.01, endU - startU), 0, 1);
        const ease =
          localT < 0.5
            ? 4 * localT * localT * localT
            : 1 - Math.pow(-2 * localT + 2, 3) / 2;

        const px = m.fromPos[0] + (m.toPos[0] - m.fromPos[0]) * ease;
        const py = m.fromPos[1] + (m.toPos[1] - m.fromPos[1]) * ease;
        const pz = m.fromPos[2] + (m.toPos[2] - m.fromPos[2]) * ease;
        tempQuatA.set(m.fromQuat[0], m.fromQuat[1], m.fromQuat[2], m.fromQuat[3]);
        tempQuatB.set(m.toQuat[0], m.toQuat[1], m.toQuat[2], m.toQuat[3]);
        tempQuatA.slerp(tempQuatB, ease);

        try {
          body.setNextKinematicTranslation({ x: px, y: py, z: pz });
          body.setNextKinematicRotation({
            x: tempQuatA.x,
            y: tempQuatA.y,
            z: tempQuatA.z,
            w: tempQuatA.w,
          });
        } catch {
          bodyRefs.current.delete(m.blockId);
        }
      }

      if (u >= 1 && !anim.completed) {
        anim.completed = true;
        spawnProtectionUntilRef.current = performance.now() + 650;
        for (const m of lawAndOrder.moves) {
          const body = getLiveBody(m.blockId);
          if (!body) continue;
          try {
            body.setTranslation({ x: m.toPos[0], y: m.toPos[1], z: m.toPos[2] }, true);
            body.setRotation(
              { x: m.toQuat[0], y: m.toQuat[1], z: m.toQuat[2], w: m.toQuat[3] },
              true
            );
            body.setLinvel({ x: 0, y: 0, z: 0 }, false);
            body.setAngvel({ x: 0, y: 0, z: 0 }, false);
          } catch {
            bodyRefs.current.delete(m.blockId);
          }
        }
        if (isLocalSimulator) {
          onLawAndOrderComplete?.();
        }
      }
    } else if (lawAndOrderAnimRef.current) {
      // Law & Order / Perfect Alignment just cleared (e.g. remote client received completion state):
      // snap all moved bodies cleanly to their exact target slots with zero velocity so newly spawned blocks never collide!
      const prevAnim = lawAndOrderAnimRef.current;
      lawAndOrderAnimRef.current = null;
      if (!prevAnim.completed) {
        spawnProtectionUntilRef.current = performance.now() + 650;
        for (const m of prevAnim.moves) {
          const body = getLiveBody(m.blockId);
          if (!body) continue;
          try {
            body.setTranslation({ x: m.toPos[0], y: m.toPos[1], z: m.toPos[2] }, true);
            body.setRotation(
              { x: m.toQuat[0], y: m.toQuat[1], z: m.toQuat[2], w: m.toQuat[3] },
              true
            );
            body.setLinvel({ x: 0, y: 0, z: 0 }, false);
            body.setAngvel({ x: 0, y: 0, z: 0 }, false);
          } catch {
            bodyRefs.current.delete(m.blockId);
          }
        }
      }
    }

    // 1b. Start settling timer only once placed block is standing still or nearly standing still
    const pending = pendingPlacementRef.current;
    if (isLocalSimulator && status === 'PLAYING' && pending) {
      const placedBody = bodyRefs.current.get(pending.blockId);
      const nowMs = performance.now();
      if (placedBody && nowMs - pending.releasedAt >= 140) {
        const t = placedBody.translation();
        const r = placedBody.rotation();
        const v = placedBody.linvel();
        const w = placedBody.angvel();
        const linSpeed = Math.hypot(v.x, v.y, v.z);
        const angSpeed = Math.hypot(w.x, w.y, w.z);

        // Smart Blink Place stability watchdog: retry up to 5 times if the block falls/slips/tips
        if (pending.isBlink) {
          tempQuatA.set(r.x, r.y, r.z, r.w);
          const localUp = tempVecA.set(0, 1, 0).applyQuaternion(tempQuatA);
          const lateralDrift = Math.hypot(
            t.x - pending.dropPos[0],
            t.z - pending.dropPos[2]
          );
          const fellOrTipped =
            t.y < pending.dropPos[1] - 0.42 ||
            localUp.y < 0.78 ||
            lateralDrift > 1.35 ||
            nowMs - pending.releasedAt > 1450;

          if (fellOrTipped) {
            const attempt = pending.blinkAttempt ?? 1;
            if (attempt < 5) {
              performBlinkPlace(pending.blockId, attempt + 1, pending.blinkCandidates);
            } else {
              pendingPlacementRef.current = null;
              onBlinkPlaceFallback(pending.blockId);
            }
            return;
          }
        }

        if (linSpeed < 0.08 && angSpeed < 0.14) {
          if (pending.stillSince === null) {
            pending.stillSince = nowMs;
          } else if (nowMs - pending.stillSince >= 160) {
            tempQuatA.set(r.x, r.y, r.z, r.w);
            const placedExt = getWorldHalfExtents(tempQuatA);
            const placedBottomY = t.y - placedExt.hy;

            // Detect supporting blocks directly beneath the newly placed block (for Superglue bonding)
            const supportBlockIds: number[] = [];
            for (const other of blocks) {
              if (other.id === pending.blockId || other.isRemoved) continue;
              const otherBody = getLiveBody(other.id);
              if (!otherBody) continue;
              try {
                const ot = otherBody.translation();
                const orot = otherBody.rotation();
                tempQuatB.set(orot.x, orot.y, orot.z, orot.w);
                const otherExt = getWorldHalfExtents(tempQuatB);
                const otherTopY = ot.y + otherExt.hy;
                if (Math.abs(otherTopY - placedBottomY) > 0.35) continue;
                const ox = placedExt.hx + otherExt.hx - Math.abs(t.x - ot.x);
                const oz = placedExt.hz + otherExt.hz - Math.abs(t.z - ot.z);
                if (ox > 0.02 && oz > 0.02) {
                  supportBlockIds.push(other.id);
                }
              } catch {
                bodyRefs.current.delete(other.id);
              }
            }

            pendingPlacementRef.current = null;
            if (placementWatchdogRef.current !== null) {
              window.clearTimeout(placementWatchdogRef.current);
              placementWatchdogRef.current = null;
            }
            onPlaceBlock(
              pending.blockId,
              {
                position: [t.x, t.y, t.z],
                quaternion: [r.x, r.y, r.z, r.w],
              },
              pending.layer,
              pending.slot,
              supportBlockIds
            );
          }
        } else {
          pending.stillSince = null;
        }
      }
    }

    // 1d. Disco Fever: keep blocks awake so the entire tower rides smoothly on the bouncing kinematic table + subtle groove shimmy
    if (
      discoFeverActive &&
      isLocalSimulator &&
      !isEasyExtractAnchoring &&
      !isStandoffActive &&
      (status === 'PLAYING' || status === 'SETTLING')
    ) {
      const dtDisco = Math.min(delta, 0.05);
      const grooveWave = Math.sin(state.clock.elapsedTime * Math.PI * 2);
      for (const block of blocks) {
        if (
          block.isRemoved ||
          block.id === dragBlockId ||
          block.id === stashedBlockId ||
          block.id === pieceOnHandBlockId ||
          block.id === thisAintMine?.blockId ||
          karateFlickRemovedIdsRef.current.has(block.id)
        ) {
          continue;
        }
        const b = getLiveBody(block.id);
        if (!b) continue;
        try {
          b.wakeUp();
          if (block.layer > 0) {
            b.applyImpulse(
              {
                x: grooveWave * 0.14 * dtDisco,
                y: 0,
                z: Math.cos(state.clock.elapsedTime * Math.PI * 2) * 0.14 * dtDisco,
              },
              true
            );
          }
        } catch {
          bodyRefs.current.delete(block.id);
        }
      }
    }

    // 2. Wake sleeping blocks slightly when tower is disturbed & check fall collapse
    if (
      isLocalSimulator &&
      !lawAndOrder &&
      !isStandoffActive &&
      performance.now() > spawnProtectionUntilRef.current
    ) {
      // Amplify horizontal slip for blocks resting on an Ice Block, Baby-Oiled block, or Pigeon Poop splat
      const oilContactsByOther = new Map<
        number,
        {
          body: RapierRigidBody;
          otherX: number;
          otherZ: number;
          count: number;
          sumNx: number;
          sumNz: number;
          sumSupX: number;
          sumSupZ: number;
          hasPartialZone: boolean;
        }
      >();

      for (const iceBlock of blocks) {
        const isBabyOiledSurface = (iceBlock.babyOilTurnsRemaining ?? 0) > 0;
        const isPoopSurface = Boolean(iceBlock.isPooped);
        if (
          iceBlock.isRemoved ||
          (iceBlock.effect !== 'ICE' && !isPoopSurface && !isBabyOiledSurface)
        ) {
          continue;
        }
        const iceBody = getLiveBody(iceBlock.id);
        if (!iceBody) continue;
        let iceT: { x: number; y: number; z: number };
        let iceR: { x: number; y: number; z: number; w: number };
        try {
          iceT = iceBody.translation();
          iceR = iceBody.rotation();
        } catch {
          bodyRefs.current.delete(iceBlock.id);
          continue;
        }
        tempQuatA.set(iceR.x, iceR.y, iceR.z, iceR.w);
        const iceExt = getWorldHalfExtents(tempQuatA);
        const iceHalfThick = getUpwardSurfaceNormalAndHalfThick(tempQuatA, _oilNormalA);

        for (const other of blocks) {
          if (
            other.id === iceBlock.id ||
            other.isRemoved ||
            dragSessionRef.current?.blockId === other.id ||
            other.id === dragBlockId ||
            other.id === stashedBlockId ||
            other.id === pieceOnHandBlockId ||
            other.id === thisAintMine?.blockId ||
            karateFlickRemovedIdsRef.current.has(other.id)
          ) {
            continue;
          }
          const otherBody = getLiveBody(other.id);
          if (!otherBody) continue;
          try {
            const otherT = otherBody.translation();
            const otherR = otherBody.rotation();
            tempQuatB.set(otherR.x, otherR.y, otherR.z, otherR.w);
            const otherExt = getWorldHalfExtents(tempQuatB);
            const otherHalfThick = getUpwardSurfaceNormalAndHalfThick(tempQuatB, _oilNormalB);

            // Measure resting contact along the support block's true upward surface normal so tilted
            // blocks (whose world AABB `hy` inflates significantly) are still detected accurately.
            const normalDist =
              (otherT.x - iceT.x) * _oilNormalA.x +
              (otherT.y - iceT.y) * _oilNormalA.y +
              (otherT.z - iceT.z) * _oilNormalA.z;
            if (
              otherT.y <= iceT.y + 0.14 ||
              Math.abs(normalDist - (iceHalfThick + otherHalfThick)) >= 0.28
            ) {
              continue;
            }
            const ox = iceExt.hx + otherExt.hx - Math.abs(otherT.x - iceT.x);
            const oz = iceExt.hz + otherExt.hz - Math.abs(otherT.z - iceT.z);
            if (ox > 0 && oz > 0) {
              if (isBabyOiledSurface) {
                // Wide central Baby Oil zone (3.6 x 3.6) leaving a ~0.45u dry wood safety rim on the outer edges
                // so a single Baby Oil won't slide a well-placed flat block completely off the tower.
                let insideTowerOiledZone =
                  Math.abs(otherT.x) < BABY_OIL_TOWER_INNER_HALF &&
                  Math.abs(otherT.z) < BABY_OIL_TOWER_INNER_HALF;

                const partialZones = iceBlock.babyOilZones;
                const hasPartialZones = Boolean(partialZones && partialZones.length > 0);
                if (insideTowerOiledZone && hasPartialZones && partialZones) {
                  // Underlayer blocks caught by Baby Oil only slip blocks contacting their exposed oiled zones,
                  // never disturbing blocks that were already resting on the dry covered side.
                  const overlapCenterX =
                    (Math.max(iceT.x - iceExt.hx, otherT.x - otherExt.hx) +
                      Math.min(iceT.x + iceExt.hx, otherT.x + otherExt.hx)) /
                    2;
                  const overlapCenterZ =
                    (Math.max(iceT.z - iceExt.hz, otherT.z - otherExt.hz) +
                      Math.min(iceT.z + iceExt.hz, otherT.z + otherExt.hz)) /
                    2;
                  _oilInvQuat.copy(tempQuatA).invert();
                  _oilContactLocal
                    .set(overlapCenterX - iceT.x, 0, overlapCenterZ - iceT.z)
                    .applyQuaternion(_oilInvQuat);
                  const tol = 0.08;
                  insideTowerOiledZone = partialZones.some(
                    ([minX, maxX, minZ, maxZ]) =>
                      _oilContactLocal.x >= minX - tol &&
                      _oilContactLocal.x <= maxX + tol &&
                      _oilContactLocal.z >= minZ - tol &&
                      _oilContactLocal.z <= maxZ + tol
                  );
                }

                if (insideTowerOiledZone) {
                  const existing = oilContactsByOther.get(other.id);
                  if (existing) {
                    existing.count += 1;
                    existing.sumNx += _oilNormalA.x;
                    existing.sumNz += _oilNormalA.z;
                    existing.sumSupX += iceT.x;
                    existing.sumSupZ += iceT.z;
                    if (hasPartialZones) existing.hasPartialZone = true;
                  } else {
                    oilContactsByOther.set(other.id, {
                      body: otherBody,
                      otherX: otherT.x,
                      otherZ: otherT.z,
                      count: 1,
                      sumNx: _oilNormalA.x,
                      sumNz: _oilNormalA.z,
                      sumSupX: iceT.x,
                      sumSupZ: iceT.z,
                      hasPartialZone: hasPartialZones,
                    });
                  }
                }
              } else {
                const ov = otherBody.linvel();
                const speed = Math.hypot(ov.x, ov.z);
                if (isPoopSurface) {
                  // Mildly slippery pigeon poop splat: blocks placed sloppily or far off-center glide gently
                  if (speed > 0.2 && speed < 0.68) {
                    otherBody.wakeUp();
                    otherBody.setLinvel({ x: ov.x * 1.003, y: ov.y, z: ov.z * 1.003 }, true);
                  } else if (speed <= 0.12) {
                    const dx = otherT.x - iceT.x;
                    const dz = otherT.z - iceT.z;
                    const offsetDist = Math.hypot(dx, dz);
                    if (offsetDist > 0.72) {
                      otherBody.wakeUp();
                      const push = 0.005;
                      otherBody.setLinvel(
                        {
                          x: ov.x + (dx / offsetDist) * push,
                          y: ov.y,
                          z: ov.z + (dz / offsetDist) * push,
                        },
                        true
                      );
                    }
                  }
                } else if (speed > 0.14 && speed < 1.1) {
                  // Gentle low-friction icy glide assist (capped so slight tilts stay slippery without flinging blocks)
                  otherBody.wakeUp();
                  otherBody.setLinvel({ x: ov.x * 1.008, y: ov.y, z: ov.z * 1.008 }, true);
                }
              }
            }
          } catch {
            bodyRefs.current.delete(other.id);
          }
        }
      }

      // Apply aggregated per-block Baby Oil slip: real downhill sliding on tilted oiled blocks
      // and viscous kinetic oil glide. During extended SETTLING (>2.2s), smoothly taper artificial
      // energy injection to 0 so Baby Oil can never drive an infinite back-and-forth tower swing!
      if (oilContactsByOther.size > 0) {
        const oilDt = Math.min(delta, 1 / 30);
        const settlingOilElapsed =
          status === 'SETTLING' ? Math.max(0, performance.now() - settlingEnteredAtRef.current) : 0;
        const oilEnergyScale =
          status === 'SETTLING'
            ? THREE.MathUtils.clamp(1 - Math.max(0, settlingOilElapsed - 2200) / 2500, 0, 1)
            : 1;

        for (const [otherId, contact] of oilContactsByOther) {
          try {
            if (oilEnergyScale <= 0.01) continue;
            const ov = contact.body.linvel();
            let nvx = ov.x;
            let nvz = ov.z;
            const speed = Math.hypot(ov.x, ov.z);
            const avgNx = contact.sumNx / contact.count;
            const avgNz = contact.sumNz / contact.count;
            const slopeMag = Math.hypot(avgNx, avgNz);
            // Combined wood-on-oil Rapier friction (0.28 oil vs 0.65 wood = 0.465; underlayer = 0.65)
            const muRapier = contact.hasPartialZone ? 0.65 : 0.465;
            let changed = false;

            // 1. Real downhill gravity slide whenever the oiled surface underneath is visibly tilted (> ~2.75°)
            if (slopeMag > 0.048) {
              const dirX = avgNx / slopeMag;
              const dirZ = avgNz / slopeMag;
              const ramp = THREE.MathUtils.clamp((slopeMag - 0.048) / 0.035, 0, 1);
              const downhillDv =
                (muRapier * 9.81 * 0.78 * ramp + 9.81 * slopeMag * 1.1) * oilDt * oilEnergyScale;
              nvx += dirX * downhillDv;
              nvz += dirZ * downhillDv;
              changed = true;
            }

            // 2. Viscous kinetic oil glide: counteract ~52% of wood-on-oil friction while moving so blocks
            // glide noticeably farther than dry wood, yet still have real oil friction to slow down & stop.
            if (speed > 0.14 && speed < 2.0) {
              const glideDv =
                Math.min(speed * 0.25, muRapier * 9.81 * 0.5 * oilDt) * oilEnergyScale;
              nvx += (ov.x / speed) * glideDv;
              nvz += (ov.z / speed) * glideDv;
              changed = true;
            }

            if (changed) {
              const newSpeed = Math.hypot(nvx, nvz);
              const maxOilSpeed = 2.0;
              if (newSpeed > maxOilSpeed) {
                const scale = maxOilSpeed / newSpeed;
                nvx *= scale;
                nvz *= scale;
              }
              contact.body.wakeUp();
              contact.body.setLinvel({ x: nvx, y: ov.y, z: nvz }, true);
            }
          } catch {
            bodyRefs.current.delete(otherId);
          }
        }
      }

      for (const block of blocks) {
        let heldByRemoteCoop = false;
        if (isGroupEffort) {
          if (remoteCoopDragsRef) {
            for (const drag of remoteCoopDragsRef.current.values()) {
              if (drag.blockId === block.id) {
                heldByRemoteCoop = true;
                break;
              }
            }
          }
          if (!heldByRemoteCoop) {
            for (const pend of pendingCoopPlacementsRef.current.values()) {
              if (pend.isBlink && pend.blockId === block.id) {
                heldByRemoteCoop = true;
                break;
              }
            }
          }
        }
        if (
          block.isRemoved ||
          dragSessionRef.current?.blockId === block.id ||
          block.id === dragBlockId ||
          block.id === stashedBlockId ||
          block.id === pieceOnHandBlockId ||
          block.id === raptureState?.blockId ||
          block.id === thisAintMine?.blockId ||
          groupEffortPieceOnHandIds.has(block.id) ||
          heldByRemoteCoop ||
          karateSmash?.blockId === block.id ||
          karateFlickRemovedIdsRef.current.has(block.id) ||
          (pendingPlacementRef.current?.isBlink &&
            pendingPlacementRef.current.blockId === block.id)
        ) {
          continue;
        }
        const body = bodyRefs.current.get(block.id);
        if (!body) continue;
        let t: { x: number; y: number; z: number };
        try {
          if (typeof body.isValid === 'function' && !body.isValid()) {
            bodyRefs.current.delete(block.id);
            continue;
          }
          t = body.translation();
        } catch {
          bodyRefs.current.delete(block.id);
          continue;
        }
        const nominalY = BLOCK_HEIGHT / 2 + block.layer * BLOCK_HEIGHT;
        const radial = Math.hypot(t.x, t.z);
        if (
          t.y < -0.25 ||
          (block.layer > 0 && t.y < BLOCK_HEIGHT * 0.68) ||
          (radial > 2.8 && t.y < nominalY - 1.6)
        ) {
          triggerCollapseOrDivine(block.id);
          break;
        }
      }
    }

    // 2b. Monitor tower stability during SETTLING (runs AFTER fall-collapse detection so a falling
    // block triggers collapse first and never sends a settling pause after the game has already ended).
    if (
      isLocalSimulator &&
      status === 'SETTLING' &&
      !collapseReportedRef.current &&
      onSettlingStabilityChange
    ) {
      const nowMs = performance.now();
      const settlingElapsedMs = nowMs - settlingEnteredAtRef.current;
      if (settlingElapsedMs >= 220) {
        let maxLin = 0;
        let maxAng = 0;
        let anyFallingFast = false;
        const shouldSampleDisp =
          settlingSampleAtRef.current === 0 || nowMs - settlingSampleAtRef.current >= 180;
        let maxDisp = 0;

        // Progressive anti-oscillation damping after 4.2s of SETTLING so a slightly rocking/oiled
        // tower smoothly comes to rest instead of swinging back and forth infinitely!
        const applySwingDamping = settlingElapsedMs >= 4200;
        const swingDampFactor = settlingElapsedMs >= 6500 ? 0.86 : 0.93;

        for (const block of blocks) {
          if (block.isRemoved || karateFlickRemovedIdsRef.current.has(block.id)) continue;
          const b = getLiveBody(block.id);
          if (!b) continue;
          try {
            let v = b.linvel();
            let w = b.angvel();
            const linRaw = Math.hypot(v.x, v.y, v.z);
            const angRaw = Math.hypot(w.x, w.y, w.z);
            if (v.y < -1.4 || linRaw > 1.8) {
              anyFallingFast = true;
            } else if (applySwingDamping && linRaw < 1.3 && angRaw < 1.6 && linRaw + angRaw > 0.02) {
              b.setLinvel(
                { x: v.x * swingDampFactor, y: v.y * swingDampFactor, z: v.z * swingDampFactor },
                true
              );
              b.setAngvel(
                { x: w.x * swingDampFactor, y: w.y * swingDampFactor, z: w.z * swingDampFactor },
                true
              );
              v = { x: v.x * swingDampFactor, y: v.y * swingDampFactor, z: v.z * swingDampFactor };
              w = { x: w.x * swingDampFactor, y: w.y * swingDampFactor, z: w.z * swingDampFactor };
            }
            const lin = discoFeverActive
              ? Math.hypot(v.x, v.z)
              : Math.hypot(v.x, v.y, v.z);
            const ang = Math.hypot(w.x, w.y, w.z);
            if (lin > maxLin) maxLin = lin;
            if (ang > maxAng) maxAng = ang;

            if (shouldSampleDisp) {
              const t = b.translation();
              const prevPos = settlingSamplePosRef.current.get(block.id);
              if (prevPos) {
                const disp = discoFeverActive
                  ? Math.hypot(t.x - prevPos.x, t.z - prevPos.z)
                  : Math.hypot(t.x - prevPos.x, t.y - prevPos.y, t.z - prevPos.z);
                if (disp > maxDisp) maxDisp = disp;
              }
              settlingSamplePosRef.current.set(block.id, { x: t.x, y: t.y, z: t.z });
            }
          } catch {
            bodyRefs.current.delete(block.id);
          }
        }

        if (shouldSampleDisp) {
          const hadPrevSample = settlingSampleAtRef.current > 0;
          settlingSampleAtRef.current = nowMs;
          if (hadPrevSample) {
            if (maxDisp < 0.025) {
              if (settlingNoDispSinceRef.current === null) {
                settlingNoDispSinceRef.current = nowMs;
              }
            } else {
              settlingNoDispSinceRef.current = null;
            }
          }
        }

        const moveLinThresh = discoFeverActive ? 0.36 : 0.24;
        const moveAngThresh = discoFeverActive ? 0.44 : 0.34;
        const stillLinThresh = discoFeverActive ? 0.24 : 0.15;
        const stillAngThresh = discoFeverActive ? 0.32 : 0.22;

        const isMovingNow = maxLin > moveLinThresh || maxAng > moveAngThresh;
        const isBigMotion = maxLin > 0.5 || maxAng > 0.65;
        const isVelocityStill = maxLin < stillLinThresh && maxAng < stillAngThresh;
        const isDisplacementStill =
          settlingNoDispSinceRef.current !== null &&
          nowMs - settlingNoDispSinceRef.current >= 420;

        // Reconcile against actual UI/DB pause state so a raced pause can never stay stuck!
        const currentlyPausedInState = settlingPausedRef.current || isSettlingPaused;

        if (!currentlyPausedInState) {
          if (isMovingNow) {
            if (settlingMovingSinceRef.current === null) {
              settlingMovingSinceRef.current = nowMs;
            }
            if (
              (isBigMotion || nowMs - settlingMovingSinceRef.current >= 110) &&
              nowMs - settlingLastToggleAtRef.current >= 320
            ) {
              settlingPausedRef.current = true;
              settlingMovingSinceRef.current = null;
              settlingStillSinceRef.current = null;
              settlingNoDispSinceRef.current = null;
              settlingLastToggleAtRef.current = nowMs;
              onSettlingStabilityChange(false);
            }
          } else {
            settlingMovingSinceRef.current = null;
          }
        } else {
          settlingMovingSinceRef.current = null;
          if (isVelocityStill) {
            if (settlingStillSinceRef.current === null) {
              settlingStillSinceRef.current = nowMs;
            }
          } else {
            settlingStillSinceRef.current = null;
          }

          const readyByVelocity =
            settlingStillSinceRef.current !== null &&
            nowMs - settlingStillSinceRef.current >= 220;
          const forceSettleAfterLongSway =
            settlingElapsedMs >= 7800 && !anyFallingFast && maxLin < 0.75;
          const minToggleWait = settlingPausedRef.current ? 260 : 450;

          if (
            (readyByVelocity || isDisplacementStill || forceSettleAfterLongSway) &&
            nowMs - settlingLastToggleAtRef.current >= minToggleWait
          ) {
            settlingPausedRef.current = false;
            settlingStillSinceRef.current = null;
            settlingNoDispSinceRef.current = null;
            settlingLastToggleAtRef.current = nowMs;
            onSettlingStabilityChange(true);
          }
        }
      }
    }

    // 3. Stream physics transforms at ~25 Hz when active player in online match
    if (isLocalSimulator) {
      const now = state.clock.elapsedTime * 1000;
      if (now - lastSyncSentAtRef.current >= 40) {
        lastSyncSentAtRef.current = now;
        const compact: CompactBlockTuple[] = [];
        for (const block of blocks) {
          if (block.isRemoved || karateFlickRemovedIdsRef.current.has(block.id)) continue;
          const body = bodyRefs.current.get(block.id);
          if (!body) continue;
          try {
            if (typeof body.isValid === 'function' && !body.isValid()) {
              bodyRefs.current.delete(block.id);
              continue;
            }
            const t = body.translation();
            const r = body.rotation();
            compact.push([
              block.id,
              Number(t.x.toFixed(4)),
              Number(t.y.toFixed(4)),
              Number(t.z.toFixed(4)),
              Number(r.x.toFixed(4)),
              Number(r.y.toFixed(4)),
              Number(r.z.toFixed(4)),
              Number(r.w.toFixed(4)),
            ]);
          } catch {
            bodyRefs.current.delete(block.id);
          }
        }
        if (compact.length > 0) {
          onPhysicsSync(compact);
        }
      }
    } else if (!lawAndOrder && !isStandoffActive) {
      // 4. Spectator / opponent smooth kinematic interpolation
      const interpAlpha = 1 - Math.exp(-18 * delta);
      for (const block of blocks) {
        if (block.isRemoved) continue;
        // In Group Effort, non-host skips remote interpolation on the block they are actively holding
        if (
          isGroupEffort &&
          (dragSessionRef.current?.blockId === block.id ||
            block.id === dragBlockId ||
            block.id === stashedBlockId)
        ) {
          continue;
        }
        const body = bodyRefs.current.get(block.id);
        const target = remotePhysicsFrames.current.get(block.id);
        if (!body || !target) continue;

        try {
          if (typeof body.isValid === 'function' && !body.isValid()) {
            bodyRefs.current.delete(block.id);
            continue;
          }
          const curT = body.translation();
          const curR = body.rotation();
          tempVecA.set(curT.x, curT.y, curT.z).lerp(target.pos, interpAlpha);
          tempQuatA.set(curR.x, curR.y, curR.z, curR.w).slerp(target.quat, interpAlpha);

          body.setNextKinematicTranslation({
            x: tempVecA.x,
            y: tempVecA.y,
            z: tempVecA.z,
          });
          body.setNextKinematicRotation({
            x: tempQuatA.x,
            y: tempQuatA.y,
            z: tempQuatA.z,
            w: tempQuatA.w,
          });
        } catch {
          bodyRefs.current.delete(block.id);
        }
      }
    }

    // 5. WASD + Q/E (Up/Down) camera movement, gentle tall-tower auto-follow, and open-ceiling room bounds
    const controls = controlsRef.current;
    if (controls && !karateCameraLocked && !isStandoffParticipant) {
      const dt = Math.min(delta, 0.05);
      const maxTargetY = Math.max(70, towerTopY + 12);
      const maxCamY = Math.max(105, towerTopY + 60);
      const keys = keysPressedRef.current;
      const forwardInput = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0);
      const strafeInput = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
      const verticalInput =
        (keys.has('e') || keys.has('arrowup') ? 1 : 0) -
        (keys.has('q') || keys.has('arrowdown') ? 1 : 0);

      if (forwardInput !== 0 || strafeInput !== 0) {
        camera.getWorldDirection(tempCamForward);
        tempCamForward.y = 0;
        if (tempCamForward.lengthSq() > 1e-6) {
          tempCamForward.normalize();
        } else {
          tempCamForward.set(0, 0, -1);
        }
        tempCamRight.set(-tempCamForward.z, 0, tempCamForward.x);

        const dx = tempCamForward.x * forwardInput + tempCamRight.x * strafeInput;
        const dz = tempCamForward.z * forwardInput + tempCamRight.z * strafeInput;
        const len = Math.hypot(dx, dz);

        if (len > 1e-6) {
          const step = 14 * dt;
          const moveX = (dx / len) * step;
          const moveZ = (dz / len) * step;

          const minMoveX = Math.max(-43 - camera.position.x, -24 - controls.target.x);
          const maxMoveX = Math.min(43 - camera.position.x, 24 - controls.target.x);
          const clampedMoveX =
            minMoveX <= maxMoveX
              ? THREE.MathUtils.clamp(moveX, minMoveX, maxMoveX)
              : 0;

          const minMoveZ = Math.max(-43 - camera.position.z, -24 - controls.target.z);
          const maxMoveZ = Math.min(43 - camera.position.z, 24 - controls.target.z);
          const clampedMoveZ =
            minMoveZ <= maxMoveZ
              ? THREE.MathUtils.clamp(moveZ, minMoveZ, maxMoveZ)
              : 0;

          camera.position.x += clampedMoveX;
          camera.position.z += clampedMoveZ;
          controls.target.x += clampedMoveX;
          controls.target.z += clampedMoveZ;
        }
      }

      if (verticalInput !== 0) {
        const moveY = verticalInput * 12 * dt;
        const minMoveY = Math.max(0.6 - camera.position.y, 0.5 - controls.target.y);
        const maxMoveY = Math.min(maxCamY - camera.position.y, maxTargetY - controls.target.y);
        const clampedMoveY =
          minMoveY <= maxMoveY ? THREE.MathUtils.clamp(moveY, minMoveY, maxMoveY) : 0;
        camera.position.y += clampedMoveY;
        controls.target.y += clampedMoveY;
      }

      // Gently glide camera up when lifting a block onto a very tall tower top
      if (dragSessionRef.current?.phase === 'PLACING') {
        const desiredMinTargetY = Math.max(4.5, towerTopY - 3.5);
        if (controls.target.y < desiredMinTargetY) {
          const lift = (desiredMinTargetY - controls.target.y) * Math.min(1, 3.5 * dt);
          controls.target.y += lift;
          camera.position.y += lift;
        }
      }

      controls.target.x = THREE.MathUtils.clamp(controls.target.x, -24, 24);
      controls.target.y = THREE.MathUtils.clamp(controls.target.y, 0.5, maxTargetY);
      controls.target.z = THREE.MathUtils.clamp(controls.target.z, -24, 24);

      camera.position.x = THREE.MathUtils.clamp(camera.position.x, -43, 43);
      camera.position.y = THREE.MathUtils.clamp(camera.position.y, 0.6, maxCamY);
      camera.position.z = THREE.MathUtils.clamp(camera.position.z, -43, 43);
    }
  });

  return (
    <>
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enabled={orbitEnabled && !karateCameraLocked && !isStandoffParticipant}
        enablePan={true}
        screenSpacePanning={true}
        mouseButtons={{
          LEFT: THREE.MOUSE.ROTATE,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: THREE.MOUSE.PAN,
        }}
        enableDamping
        dampingFactor={0.07}
        target={defaultTarget}
        minDistance={6.5}
        maxDistance={Math.max(54, towerTopY * 2.2 + 24)}
        maxPolarAngle={Math.PI * 0.485}
        minPolarAngle={0.05}
      />

      <EnvironmentScene towerTopY={towerTopY} discoActive={discoFeverActive} />

      {shimWedges.map((wedge) => (
        <ShimWedgeMesh key={`${matchResetVersion}-shim-${wedge.id}`} wedge={wedge} />
      ))}

      {!wheelSpinActive && pigeonLanding && (status === 'PLAYING' || status === 'SETTLING') && (
        pigeonLanding.isEagle ? (
          <EagleLandingMesh
            key={`${matchResetVersion}-eagle-${pigeonLanding.id}`}
            eagle={pigeonLanding}
            towerTopY={towerTopY}
            isLocalSimulator={isLocalSimulator}
            onEaglePoop={(px, pz) => {
              if (!onPigeonPoopBlock) return;
              if (eaglePoopedIdsRef.current.eagleId !== pigeonLanding.id) {
                eaglePoopedIdsRef.current = { eagleId: pigeonLanding.id, ids: new Set() };
              }
              const { highestLayer } = getHighestOccupiedLayer(blocks);
              const topCandidates = blocks.filter(
                (b) =>
                  !b.isRemoved &&
                  b.layer >= Math.max(0, highestLayer - 1) &&
                  !b.isPooped &&
                  !eaglePoopedIdsRef.current.ids.has(b.id) &&
                  !(b.heavenlyTurnsRemaining && b.heavenlyTurnsRemaining > 0)
              );
              let bestId: number | null = null;
              let bestDist = Infinity;
              for (const b of topCandidates) {
                const body = getLiveBody(b.id);
                const bx = body ? body.translation().x : b.position[0];
                const bz = body ? body.translation().z : b.position[2];
                const layerBias = b.layer === highestLayer ? 0 : 1.5;
                const d = Math.hypot(bx - px, bz - pz) + layerBias;
                if (d < bestDist) {
                  bestDist = d;
                  bestId = b.id;
                }
              }
              if (bestId !== null) {
                eaglePoopedIdsRef.current.ids.add(bestId);
                onPigeonPoopBlock(bestId);
              }
            }}
            onEagleGrabTopBlock={() => {
              if (!onEagleGrabBlock) return false;
              if (eaglePoopedIdsRef.current.eagleId !== pigeonLanding.id) {
                eaglePoopedIdsRef.current = { eagleId: pigeonLanding.id, ids: new Set() };
              }
              const { highestLayer } = getHighestOccupiedLayer(blocks);
              const unpoopedTop = blocks.filter(
                (b) =>
                  !b.isRemoved &&
                  b.layer === highestLayer &&
                  !b.isPooped &&
                  !eaglePoopedIdsRef.current.ids.has(b.id) &&
                  !(b.heavenlyTurnsRemaining && b.heavenlyTurnsRemaining > 0)
              );
              const pool =
                unpoopedTop.length > 0
                  ? unpoopedTop
                  : blocks.filter(
                      (b) =>
                        !b.isRemoved &&
                        b.layer === Math.max(0, highestLayer - 1) &&
                        !b.isPooped &&
                        !eaglePoopedIdsRef.current.ids.has(b.id) &&
                        !(b.heavenlyTurnsRemaining && b.heavenlyTurnsRemaining > 0)
                    );
              if (pool.length === 0) return false;
              const target = pool[Math.floor(Math.random() * pool.length)];
              // Cleanly disable Rapier body/colliders & glue joints before removing
              for (const [key, joint] of glueJointsRef.current.entries()) {
                const [aStr, bStr] = key.split('-');
                if (Number(aStr) === target.id || Number(bStr) === target.id) {
                  try {
                    world.removeImpulseJoint(joint, true);
                  } catch {
                    // Ignore
                  }
                  glueJointsRef.current.delete(key);
                }
              }
              const body = getLiveBody(target.id);
              if (body) {
                try {
                  const nCols = body.numColliders();
                  for (let ci = 0; ci < nCols; ci++) {
                    const col = body.collider(ci);
                    col.setSensor(true);
                    col.setEnabled(false);
                  }
                  body.setEnabled(false);
                } catch {
                  // Ignore
                }
              }
              bodyRefs.current.delete(target.id);
              onEagleGrabBlock(target.id);
              return true;
            }}
          />
        ) : (
          <PlumpPigeonMesh
            key={`${matchResetVersion}-pigeon-${pigeonLanding.id}`}
            pigeon={pigeonLanding}
            towerTopY={towerTopY}
            isDynamic={isLocalSimulator && !isEasyExtractAnchoring}
            onPigeonPoop={(px, pz) => {
              if (!onPigeonPoopBlock) return;
              const { highestLayer } = getHighestOccupiedLayer(blocks);
              const topCandidates = blocks.filter(
                (b) =>
                  !b.isRemoved &&
                  b.layer >= Math.max(0, highestLayer - 1) &&
                  !b.isPooped &&
                  !(b.heavenlyTurnsRemaining && b.heavenlyTurnsRemaining > 0)
              );
              let bestId: number | null = null;
              let bestDist = Infinity;
              for (const b of topCandidates) {
                const body = getLiveBody(b.id);
                const bx = body ? body.translation().x : b.position[0];
                const bz = body ? body.translation().z : b.position[2];
                const layerBias = b.layer === highestLayer ? 0 : 1.5;
                const d = Math.hypot(bx - px, bz - pz) + layerBias;
                if (d < bestDist) {
                  bestDist = d;
                  bestId = b.id;
                }
              }
              if (bestId !== null) {
                onPigeonPoopBlock(bestId);
              }
            }}
          />
        )
      )}

      {mirageHellMist && (status === 'PLAYING' || status === 'SETTLING') && (
        <MirageHellMist3D
          key={`mirage-hell-mist-${mirageHellMist.id}`}
          mist={mirageHellMist}
          towerTopY={towerTopY}
        />
      )}

      {!wheelSpinActive && babyOilPuddle && (status === 'PLAYING' || status === 'SETTLING') && (
        <BabyOilEffect3D
          key={`${matchResetVersion}-babyoil-${babyOilPuddle.id}`}
          puddle={babyOilPuddle}
          towerTopY={towerTopY}
        />
      )}

      {raptureState && status === 'PLAYING' && (
        <RaptureBeam3D
          key={`${matchResetVersion}-rapture-${raptureState.id}`}
          rapture={raptureState}
          towerTopY={towerTopY}
        />
      )}

      {divineProtectionActive && (status === 'PLAYING' || status === 'SETTLING') && (
        <DivineProtectionAura3D towerTopY={towerTopY} />
      )}

      {status === 'PLAYING' &&
        (Array.isArray(activeRowCall)
          ? activeRowCall.map((r) => <RowCallHighlight3D key={`rc-${r}`} layer={r} />)
          : typeof activeRowCall === 'number' && <RowCallHighlight3D layer={activeRowCall} />)}

      {powerUpTargeting === 'ROW_CALL' &&
        status === 'PLAYING' &&
        isMyTurn &&
        hoveredBlockId !== null &&
        (() => {
          const hoveredBlk = blocks.find((b) => b.id === hoveredBlockId && !b.isRemoved);
          if (!hoveredBlk) return null;
          const validRows = getSelectableRowCallLayers(blocks);
          if (!validRows.includes(hoveredBlk.layer)) return null;
          return <RowCallHighlight3D layer={hoveredBlk.layer} isPreview />;
        })()}

      {divineAscension && (status === 'PLAYING' || status === 'SETTLING') && (
        <DivineAscension3D
          key={`ascend-${divineAscension.id}`}
          ascension={divineAscension}
        />
      )}

      {smiteEffect && (status === 'PLAYING' || status === 'SETTLING') && (
        <SmiteLightning3D
          key={`smite-${smiteEffect.id}`}
          smite={smiteEffect}
          towerTopY={towerTopY}
        />
      )}

      {karateSmash && (status === 'PLAYING' || status === 'SETTLING') && (
        <KarateSmashEffect3D
          key={`karate-smash-${karateSmash.id}`}
          smash={karateSmash}
        />
      )}

      {lawAndOrder && status === 'PLAYING' && (
        <LawAndOrderEffect3D
          key={`law-and-order-${lawAndOrder.id}`}
          lawAndOrder={lawAndOrder}
          towerTopY={towerTopY}
        />
      )}

      {standoff && status === 'PLAYING' && (
        <StandoffErrorBoundary key={`standoff-eb-${standoff.id}`}>
          <StandoffArena3D
            key={`standoff-${standoff.id}`}
            standoff={standoff}
            blocks={blocks}
            liveBlockBodiesRef={bodyRefs}
            myPlayerId={myPlayerId}
            isLocalMode={isLocalMode}
            isBotHost={Boolean(isLocalMode || isPhysicsHost)}
            botFighterIds={botFighterIds}
            botDifficulty={botDifficulty}
            mouseSensitivity={standoffSensitivity}
            controlsRef={controlsRef}
            incomingPoseRef={standoffPosesRef ?? fallbackStandoffPosesRef}
            incomingShotsRef={standoffShotsRef ?? fallbackStandoffShotsRef}
            incomingHitsRef={standoffHitsRef ?? fallbackStandoffHitsRef}
            incomingElimsRef={standoffElimsRef ?? fallbackStandoffElimsRef}
            onSendPose={onSendStandoffPose ?? (() => {})}
            onSendShot={onSendStandoffShot ?? (() => {})}
            onSendHit={onSendStandoffHit ?? (() => {})}
            onSendElim={onSendStandoffElim ?? (() => {})}
            onLocalSpectateChange={setStandoffSpectating}
            onHudUpdate={onStandoffHudUpdate ?? (() => {})}
            onStandoffResolve={onStandoffResolve ?? (() => {})}
            onStandoffOutroDone={onStandoffOutroDone ?? (() => {})}
            replayStandoffRef={replayStandoffRef}
          />
        </StandoffErrorBoundary>
      )}

      {smokeScreenActive && (status === 'PLAYING' || status === 'SETTLING') && (
        <SmokeScreenCloud towerTopY={towerTopY} />
      )}

      {(status === 'PLAYING' || status === 'SETTLING') &&
        mirageBlocks.map((mirage) => (
          <MirageBlockMesh
            key={`${matchResetVersion}-mirage-${mirage.layer}-${mirage.slot}-${mirage.id}`}
            mirage={mirage}
            isDynamic={isLocalSimulator && !isEasyExtractAnchoring}
            yankStartedAt={mirageYankStartedAt}
            canGrab={canActLocally && !powerUpTargeting && activeBlockId === null}
            onGrab={handleMirageTrapGrab}
          />
        ))}

      {blinkFlashPos && (
        <group position={blinkFlashPos}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <ringGeometry args={[1.4, 2.75, 36]} />
            <meshBasicMaterial
              color="#38bdf8"
              transparent
              opacity={0.78}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <pointLight color="#67e8f9" intensity={18} distance={9} />
        </group>
      )}

      {(() => {
        const isTargeting = Boolean(
          powerUpTargeting &&
            status === 'PLAYING' &&
            (isMyTurn ||
              powerUpTargeting === 'SMITE' ||
              powerUpTargeting === 'SUPER_SMITE')
        );
        const { highestLayer, countInHighest } = getHighestOccupiedLayer(blocks);
        const maxLegalLayer =
          countInHighest < BLOCKS_PER_LAYER ? highestLayer - 2 : highestLayer - 1;
        const allowedRowCalls = Array.isArray(activeRowCall)
          ? activeRowCall.filter((r) => typeof r === 'number' && r >= 1 && r < highestLayer)
          : typeof activeRowCall === 'number' && activeRowCall >= 1 && activeRowCall < highestLayer
            ? [activeRowCall]
            : [];
        const hasSelectableInRowCall = Boolean(
          allowedRowCalls.length > 0 &&
            blocks.some(
              (b) =>
                !b.isRemoved &&
                !b.isGlued &&
                (b.heavenlyTurnsRemaining ?? 0) <= 0 &&
                (b.infernoTurnsRemaining ?? 0) <= 0 &&
                allowedRowCalls.includes(b.layer)
            )
        );
        const zoneRange =
          !hasSelectableInRowCall && activeZoneCall
            ? getZoneCallLayerRange(blocks, activeZoneCall)
            : null;
        const hasSelectableInZone = Boolean(
          zoneRange &&
            blocks.some(
              (b) =>
                !b.isRemoved &&
                !b.isGlued &&
                b.layer >= zoneRange.minLayer &&
                b.layer <= zoneRange.maxLayer &&
                b.layer <= maxLegalLayer
            )
        );
        const zoneLabel =
          activeZoneCall === 'BOTTOM'
            ? 'Bottom'
            : activeZoneCall === 'MIDDLE'
              ? 'Middle'
              : activeZoneCall === 'TOP'
                ? 'Top'
                : null;

        const selectableRowCallSet =
          powerUpTargeting === 'ROW_CALL' && status === 'PLAYING' && isMyTurn
            ? new Set(getSelectableRowCallLayers(blocks))
            : null;
        const hoveredRowCallLayer =
          selectableRowCallSet && hoveredBlockId !== null
            ? (() => {
                const hb = blocks.find((b) => b.id === hoveredBlockId && !b.isRemoved);
                return hb && selectableRowCallSet.has(hb.layer) ? hb.layer : null;
              })()
            : null;
        const activeBlocks = blocks.filter((block) => !block.isRemoved);
        const hasOiledTopLayerBlock = activeBlocks.some(
          (b) => b.layer >= highestLayer && (b.babyOilTurnsRemaining ?? 0) > 0
        );
        let assignedFallbackOilBadge = false;

        return activeBlocks.map((block) => {
          let babyOilVisiblePatches: BabyOilLocalRect[] | undefined;
          let showBabyOilBadge = true;
          if ((block.babyOilTurnsRemaining ?? 0) > 0) {
            const initialZones: BabyOilLocalRect[] =
              block.babyOilZones && block.babyOilZones.length > 0
                ? block.babyOilZones
                : (() => {
                    const base = getBaseBabyOilLocalRect(block);
                    return base ? [base] : [];
                  })();
            const coveringBlocksAbove = activeBlocks.filter(
              (other) =>
                other.id !== block.id &&
                other.layer > block.layer &&
                other.id !== dragBlockId &&
                other.id !== stashedBlockId &&
                other.id !== pieceOnHandBlockId &&
                other.id !== thisAintMine?.blockId
            );
            babyOilVisiblePatches = clipBabyOilZonesByCoveringBlocks(
              block,
              initialZones,
              coveringBlocksAbove
            );
            if (block.layer < highestLayer) {
              if (!hasOiledTopLayerBlock && !assignedFallbackOilBadge && babyOilVisiblePatches.length > 0) {
                showBabyOilBadge = true;
                assignedFallbackOilBadge = true;
              } else {
                showBabyOilBadge = false;
              }
            }
          }
          const isHovered =
            !isStandoffActive &&
            status === 'PLAYING' &&
            (isMyTurn ||
              powerUpTargeting === 'SMITE' ||
              powerUpTargeting === 'SUPER_SMITE') &&
            hoveredBlockId === block.id;
          const isIllegalHover =
            !isStandoffActive &&
            !isTargeting &&
            isHovered &&
            stashedBlockId !== block.id &&
            !canInteractBlock(block.id);
          const isLegalHover = isHovered && !isIllegalHover;

          const isAnchoredHere =
            isEasyExtractAnchoring &&
            block.id !== dragBlockId &&
            block.id !== activeBlockId &&
            !groupEffortLockedByOthers.has(block.id);

          const isLockedByRowCall =
            hasSelectableInRowCall &&
            status === 'PLAYING' &&
            !allowedRowCalls.includes(block.layer) &&
            block.id !== activeBlockId &&
            block.id !== dragBlockId &&
            block.id !== stashedBlockId;

          const isRowCallTargetHere =
            (hoveredRowCallLayer !== null && block.layer === hoveredRowCallLayer) ||
            (hasSelectableInRowCall &&
              status === 'PLAYING' &&
              allowedRowCalls.includes(block.layer) &&
              !block.isGlued &&
              (block.heavenlyTurnsRemaining ?? 0) <= 0 &&
              (block.infernoTurnsRemaining ?? 0) <= 0 &&
              block.id !== activeBlockId &&
              block.id !== dragBlockId &&
              block.id !== stashedBlockId);

          const isLockedByZone =
            isLockedByRowCall ||
            (Boolean(zoneRange) &&
              hasSelectableInZone &&
              status === 'PLAYING' &&
              (block.layer < zoneRange!.minLayer || block.layer > zoneRange!.maxLayer) &&
              block.id !== activeBlockId &&
              block.id !== dragBlockId &&
              block.id !== stashedBlockId);

          const lockedOutTooltip = isLockedByRowCall
            ? allowedRowCalls.length > 1
              ? `🏁 Raceoff Lock: Pull from Rows ${allowedRowCalls.map((r) => `#${r + 1}`).join(' or ')} only`
              : `🎯 Row Call: Pull from Row #${(allowedRowCalls[0] ?? 0) + 1} only`
            : isLockedByZone && zoneLabel
              ? `🎯 Zone Call: Pull from ${zoneLabel} third only`
              : null;

          const iceSelPos =
            powerUpTargeting === 'ICE_BLOCK' ? selectedIceBlockIds.indexOf(block.id) + 1 : 0;

          const isRaptureRisingHere = Boolean(
            raptureState &&
              raptureState.blockId === block.id &&
              raptureReadyId !== raptureState.id &&
              status === 'PLAYING'
          );
          const isRaptureReadyHere = Boolean(
            raptureState &&
              raptureState.blockId === block.id &&
              raptureReadyId === raptureState.id &&
              dragBlockId !== block.id &&
              status === 'PLAYING'
          );
          const isKarateImpactHere = Boolean(
            karateSmash &&
              karateSmash.blockId === block.id &&
              karateLaunchedSmashId !== karateSmash.id &&
              status === 'PLAYING'
          );
          const isKarateLaunchedHere = Boolean(
            karateSmash &&
              karateSmash.blockId === block.id &&
              karateLaunchedSmashId === karateSmash.id &&
              status === 'PLAYING'
          );

          return (
            <JengaBlock
              key={`${matchResetVersion}-${block.id}`}
              block={block}
              isDynamic={isLocalSimulator && !isAnchoredHere}
              isAnchoredByEasyExtract={isAnchoredHere}
              isLockedOutByZone={isLockedByZone}
              isRowCallTarget={isRowCallTargetHere}
              lockedOutTooltip={lockedOutTooltip}
              isLoosestPinged={loosestPingBlockId === block.id}
              isPieceOnHandWaiting={
                pieceOnHandBlockId === block.id &&
                dragBlockId !== block.id &&
                status === 'PLAYING'
              }
              isThisAintMineWaiting={Boolean(
                thisAintMine &&
                  thisAintMine.blockId === block.id &&
                  dragBlockId !== block.id &&
                  status === 'PLAYING'
              )}
              isRaptureRising={isRaptureRisingHere}
              isRaptureReady={isRaptureReadyHere}
              isKarateImpactFrozen={isKarateImpactHere}
              isKarateLaunched={isKarateLaunchedHere}
              isLawAndOrderAligning={Boolean(lawAndOrder && status === 'PLAYING')}
              isLawAndOrderSuper={Boolean(lawAndOrder?.isPerfectAlignment)}
              isDiddyPartyOiled={Boolean(
                babyOilPuddle?.isDiddyParty && (block.babyOilTurnsRemaining ?? 0) > 0
              )}
              suppressOilSparkles={Boolean(
                babyOilPuddle?.isDiddyParty && block.layer < highestLayer
              )}
              iceSelectIndex={iceSelPos}
              isHovered={isLegalHover}
              isRemoteHovered={!isStandoffActive && !isMyTurn && remoteHoveredBlockId === block.id}
              isIllegalHover={isIllegalHover}
              isActiveCommitted={
                activeBlockId === block.id ||
                groupEffortLockedByOthers.has(block.id) ||
                (!isMyTurn && remoteGrabbedBlockId === block.id)
              }
              isBeingDragged={dragBlockId === block.id || stashedBlockId === block.id}
              isBurningActive={
                burningBlockId === block.id || groupEffortBurningIds.has(block.id)
              }
              isTargetingPowerUp={isTargeting}
              babyOilVisiblePatches={babyOilVisiblePatches}
              showBabyOilBadge={showBabyOilBadge}
              registerBody={registerBody}
              onPointerOverBlock={handlePointerOver}
              onPointerOutBlock={handlePointerOut}
              onPointerDownBlock={handlePointerDown}
              onBlockCollision={handleBlockCollision}
            />
          );
        });
      })()}
    </>
  );
}

export function JengaTower(props: JengaTowerProps) {
  const isPhysicsPaused = Boolean(props.standoff && props.status === 'PLAYING');
  return (
    <Physics
      key={props.matchResetVersion}
      paused={isPhysicsPaused}
      gravity={[0, -9.81, 0]}
      timeStep={1 / 60}
      numSolverIterations={16}
      numInternalPgsIterations={8}
    >
      <TowerPhysicsContent {...props} />
    </Physics>
  );
}
