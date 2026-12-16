import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Html, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  ArrowLeft,
  Camera,
  Crosshair,
  Eye,
  FastForward,
  Pause,
  Play,
  Rewind,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  ReplayBlockSnap,
  ReplayFile,
  ReplayFrame,
  ReplayStandoffFighterSnap,
} from '../replay/replayTypes';
import { BLOCK_HEIGHT, BLOCK_LENGTH, BLOCK_WIDTH } from '../types';

type CameraMode = 'ORBIT' | 'FOLLOW' | `POV:${string}`;

interface ReplayViewerProps {
  replay: ReplayFile;
  onExit: () => void;
}

const SPEED_OPTIONS = [0.25, 0.5, 1, 2, 4] as const;

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function findFramePair(
  frames: ReplayFrame[],
  timeMs: number
): { a: ReplayFrame; b: ReplayFrame; alpha: number } {
  if (frames.length === 0) {
    throw new Error('Replay has no frames');
  }
  if (frames.length === 1 || timeMs <= frames[0].t) {
    return { a: frames[0], b: frames[0], alpha: 0 };
  }
  const last = frames[frames.length - 1];
  if (timeMs >= last.t) {
    return { a: last, b: last, alpha: 0 };
  }
  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= timeMs) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const span = Math.max(1, b.t - a.t);
  return { a, b, alpha: THREE.MathUtils.clamp((timeMs - a.t) / span, 0, 1) };
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function getBlockBaseColor(b: ReplayBlockSnap): string {
  if (b.inf) return '#ef4444';
  if (b.e === 'BURN') return '#f97316';
  if (b.e === 'ICE') return '#7dd3fc';
  if (b.tg) return '#334155';
  if (b.h) return '#64748b';
  if (b.bo) return '#e879f9';
  if (b.oil) return '#facc15';
  if (b.g) return '#a3e635';
  if (b.m) return '#d97706';
  const palette = ['#d8b282', '#cca26e', '#dfbc8e', '#c79b66'];
  return palette[b.id % palette.length];
}

const ReplayStudioEnvironment: React.FC = () => (
  <>
    <color attach="background" args={['#1d1510']} />
    <fog attach="fog" args={['#1d1510', 26, 65]} />
    <ambientLight intensity={0.62} color="#fff2df" />
    <hemisphereLight args={['#ffecd2', '#3a2618', 0.55]} />
    <directionalLight
      position={[11, 20, 12]}
      intensity={1.55}
      color="#fff5e6"
      castShadow
      shadow-mapSize-width={2048}
      shadow-mapSize-height={2048}
      shadow-camera-near={1}
      shadow-camera-far={55}
      shadow-camera-left={-14}
      shadow-camera-right={14}
      shadow-camera-top={24}
      shadow-camera-bottom={-6}
      shadow-bias={-0.0005}
    />
    <directionalLight position={[-10, 12, -10]} intensity={0.45} color="#ffd8a8" />

    {/* Round Warm Wooden Jenga Table (matches live game table at Y = 0) */}
    <mesh position={[0, -0.35, 0]} receiveShadow>
      <cylinderGeometry args={[12.5, 12.8, 0.7, 64]} />
      <meshStandardMaterial color="#5c3820" roughness={0.62} metalness={0.04} />
    </mesh>
    {/* Table brass rim */}
    <mesh position={[0, -0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[12.5, 0.08, 12, 64]} />
      <meshStandardMaterial color="#b48a4e" roughness={0.35} metalness={0.7} />
    </mesh>
    {/* Center placement mat */}
    <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <circleGeometry args={[4.4, 48]} />
      <meshStandardMaterial color="#2b1e16" roughness={0.92} />
    </mesh>
    {/* Floor underneath */}
    <mesh position={[0, -8, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[120, 120]} />
      <meshStandardMaterial color="#140e0a" roughness={0.95} />
    </mesh>
  </>
);

const ReplaySoldierMesh: React.FC<{
  fighter: ReplayStandoffFighterSnap;
  nextFighter?: ReplayStandoffFighterSnap;
  alpha: number;
  hidden?: boolean;
}> = ({ fighter, nextFighter, alpha, hidden = false }) => {
  if (hidden || fighter.eliminated) return null;

  const px = nextFighter
    ? THREE.MathUtils.lerp(fighter.pos[0], nextFighter.pos[0], alpha)
    : fighter.pos[0];
  const py = nextFighter
    ? THREE.MathUtils.lerp(fighter.pos[1], nextFighter.pos[1], alpha)
    : fighter.pos[1];
  const pz = nextFighter
    ? THREE.MathUtils.lerp(fighter.pos[2], nextFighter.pos[2], alpha)
    : fighter.pos[2];
  const yaw = nextFighter
    ? lerpAngle(fighter.yaw, nextFighter.yaw, alpha)
    : fighter.yaw;
  const crouchScale = fighter.crouching ? 0.72 : 1.0;

  return (
    <group position={[px, py, pz]} rotation={[0, yaw, 0]}>
      {/* Torso */}
      <mesh position={[0, 0.24 * crouchScale, 0]} castShadow>
        <boxGeometry args={[0.24, 0.28 * crouchScale, 0.16]} />
        <meshStandardMaterial color={fighter.color} roughness={0.5} />
      </mesh>
      {/* Head / Helmet */}
      <mesh position={[0, 0.45 * crouchScale, 0]} castShadow>
        <sphereGeometry args={[0.11, 14, 14]} />
        <meshStandardMaterial color="#f5d0a9" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.49 * crouchScale, 0]}>
        <sphereGeometry args={[0.12, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
        <meshStandardMaterial color={fighter.color} roughness={0.4} metalness={0.2} />
      </mesh>
      {/* Revolver barrel */}
      <mesh position={[0.14, 0.3 * crouchScale, -0.18]} castShadow>
        <boxGeometry args={[0.05, 0.06, 0.26]} />
        <meshStandardMaterial color="#1f2937" metalness={0.7} roughness={0.3} />
      </mesh>
      {/* Spectator overhead label */}
      <Html position={[0, 0.72 * crouchScale, 0]} center distanceFactor={14}>
        <div className="pointer-events-none select-none px-1.5 py-0.5 rounded bg-black/75 border border-white/20 text-[10px] font-bold text-white whitespace-nowrap shadow">
          <span style={{ color: fighter.color }}>●</span> {fighter.name} ({fighter.hp})
        </div>
      </Html>
    </group>
  );
};

interface ReplaySceneProps {
  frames: ReplayFrame[];
  timeRef: React.MutableRefObject<number>;
  playing: boolean;
  speed: number;
  durationMs: number;
  cameraMode: CameraMode;
  onTimeTick: (t: number, frame: ReplayFrame) => void;
  onReachedEnd: () => void;
}

const ReplayScene3D: React.FC<ReplaySceneProps> = ({
  frames,
  timeRef,
  playing,
  speed,
  durationMs,
  cameraMode,
  onTimeTick,
  onReachedEnd,
}) => {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const blockMeshRefs = useRef<Map<number, THREE.Group>>(new Map());
  const lastUiSyncRef = useRef(0);
  const [renderState, setRenderState] = useState<{
    a: ReplayFrame;
    b: ReplayFrame;
    alpha: number;
  }>(() => findFramePair(frames, 0));

  const tempPosA = useMemo(() => new THREE.Vector3(), []);
  const tempPosB = useMemo(() => new THREE.Vector3(), []);
  const tempQuatA = useMemo(() => new THREE.Quaternion(), []);
  const tempQuatB = useMemo(() => new THREE.Quaternion(), []);
  const tempTarget = useMemo(() => new THREE.Vector3(), []);
  const tempCamPos = useMemo(() => new THREE.Vector3(), []);
  const tempEuler = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (playing) {
      const next = timeRef.current + dt * 1000 * speed;
      if (next >= durationMs) {
        timeRef.current = durationMs;
        onReachedEnd();
      } else {
        timeRef.current = next;
      }
    }

    const pair = findFramePair(frames, timeRef.current);
    const { a, b, alpha } = pair;

    // Build quick lookup for frame B blocks
    const bMap = new Map<number, ReplayBlockSnap>();
    for (const blk of b.blocks) bMap.set(blk.id, blk);

    // Smoothly interpolate every block mesh transform
    for (const blkA of a.blocks) {
      const grp = blockMeshRefs.current.get(blkA.id);
      if (!grp) continue;
      if (blkA.r) {
        grp.visible = false;
        continue;
      }
      grp.visible = true;
      const blkB = bMap.get(blkA.id);
      if (blkB && !blkB.r) {
        tempPosA.set(blkA.p[0], blkA.p[1], blkA.p[2]);
        tempPosB.set(blkB.p[0], blkB.p[1], blkB.p[2]);
        grp.position.lerpVectors(tempPosA, tempPosB, alpha);

        tempQuatA.set(blkA.q[0], blkA.q[1], blkA.q[2], blkA.q[3]);
        tempQuatB.set(blkB.q[0], blkB.q[1], blkB.q[2], blkB.q[3]);
        grp.quaternion.slerpQuaternions(tempQuatA, tempQuatB, alpha);
      } else {
        grp.position.set(blkA.p[0], blkA.p[1], blkA.p[2]);
        grp.quaternion.set(blkA.q[0], blkA.q[1], blkA.q[2], blkA.q[3]);
      }
    }

    // Camera modes
    if (cameraMode.startsWith('POV:') && a.standoff) {
      const targetId = cameraMode.slice(4);
      const fA = a.standoff.fighters.find((f) => f.playerId === targetId);
      const fB = b.standoff?.fighters.find((f) => f.playerId === targetId);
      if (fA && !fA.eliminated) {
        const px = fB ? THREE.MathUtils.lerp(fA.pos[0], fB.pos[0], alpha) : fA.pos[0];
        const py = fB ? THREE.MathUtils.lerp(fA.pos[1], fB.pos[1], alpha) : fA.pos[1];
        const pz = fB ? THREE.MathUtils.lerp(fA.pos[2], fB.pos[2], alpha) : fA.pos[2];
        const yaw = fB ? lerpAngle(fA.yaw, fB.yaw, alpha) : fA.yaw;
        const pitch = fB ? THREE.MathUtils.lerp(fA.pitch, fB.pitch, alpha) : fA.pitch;
        const eyeH = fA.crouching ? 0.34 : 0.52;
        camera.position.set(px, py + eyeH, pz);
        tempEuler.set(pitch, yaw, 0, 'YXZ');
        camera.quaternion.setFromEuler(tempEuler);
      }
    } else if (cameraMode === 'FOLLOW') {
      const focusId = a.activeBlockId ?? a.hoveredBlockId;
      const focusBlk = focusId !== null ? a.blocks.find((x) => x.id === focusId) : null;
      if (focusBlk && !focusBlk.r) {
        tempTarget.set(focusBlk.p[0], focusBlk.p[1], focusBlk.p[2]);
      } else {
        tempTarget.set(0, Math.max(4, a.layers * BLOCK_HEIGHT * 0.55), 0);
      }
      if (controlsRef.current) {
        controlsRef.current.target.lerp(tempTarget, 0.08);
        const desiredDist = a.standoff ? 9.5 : 14.5;
        const dir = tempCamPos
          .copy(camera.position)
          .sub(controlsRef.current.target);
        if (dir.lengthSq() > 0.01) {
          dir.normalize().multiplyScalar(desiredDist);
          camera.position.lerp(
            tempCamPos.copy(controlsRef.current.target).add(dir),
            0.04
          );
        }
        controlsRef.current.update();
      }
    } else if (controlsRef.current) {
      controlsRef.current.update();
    }

    // Throttle React HUD updates to ~20fps for crisp scrubber & banners
    const nowPerf = performance.now();
    if (nowPerf - lastUiSyncRef.current >= 50 || !playing) {
      lastUiSyncRef.current = nowPerf;
      setRenderState(pair);
      onTimeTick(timeRef.current, a);
    }
  });

  const frameA = renderState.a;
  const frameB = renderState.b;
  const alpha = renderState.alpha;
  const isPov = cameraMode.startsWith('POV:') && Boolean(frameA.standoff);
  const povPlayerId = isPov ? cameraMode.slice(4) : null;

  return (
    <>
      <ReplayStudioEnvironment />

      {!isPov && (
        <OrbitControls
          ref={controlsRef}
          makeDefault
          enableDamping
          dampingFactor={0.08}
          target={[0, Math.max(4, frameA.layers * BLOCK_HEIGHT * 0.5), 0]}
          minDistance={5}
          maxDistance={34}
          maxPolarAngle={Math.PI * 0.49}
        />
      )}

      {/* Jenga Tower Blocks */}
      {frameA.blocks.map((blk) => {
        const isTargeted = frameA.hoveredBlockId === blk.id;
        const isPulled = frameA.activeBlockId === blk.id;
        const isPinged = frameA.loosestPingBlockId === blk.id;
        const baseColor = getBlockBaseColor(blk);
        const emissive = isPulled
          ? '#10b981'
          : isTargeted
            ? '#38bdf8'
            : isPinged
              ? '#22c55e'
              : blk.m
                ? '#b45309'
                : '#000000';
        const emissiveIntensity = isPulled
          ? 0.55
          : isTargeted
            ? 0.45
            : isPinged
              ? 0.5
              : blk.m
                ? 0.2
                : 0;

        return (
          <group
            key={blk.id}
            ref={(el) => {
              if (el) blockMeshRefs.current.set(blk.id, el);
              else blockMeshRefs.current.delete(blk.id);
            }}
            position={blk.p}
            quaternion={blk.q}
            visible={!blk.r}
          >
            <mesh castShadow receiveShadow>
              <boxGeometry args={[BLOCK_WIDTH, BLOCK_HEIGHT, BLOCK_LENGTH]} />
              <meshStandardMaterial
                color={baseColor}
                roughness={blk.oil || blk.e === 'ICE' ? 0.15 : blk.tg || blk.h ? 0.35 : 0.72}
                metalness={blk.tg || blk.h ? 0.65 : 0.05}
                emissive={emissive}
                emissiveIntensity={emissiveIntensity}
              />
            </mesh>

            {/* Target / Pulling visual outline & floating tag */}
            {(isPulled || isTargeted) && !blk.r && (
              <>
                <mesh>
                  <boxGeometry
                    args={[BLOCK_WIDTH + 0.06, BLOCK_HEIGHT + 0.06, BLOCK_LENGTH + 0.06]}
                  />
                  <meshBasicMaterial
                    color={isPulled ? '#34d399' : '#38bdf8'}
                    wireframe
                    transparent
                    opacity={0.85}
                  />
                </mesh>
                <Html position={[0, BLOCK_HEIGHT * 0.9, 0]} center distanceFactor={16}>
                  <div
                    className={`pointer-events-none select-none px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shadow-lg border ${
                      isPulled
                        ? 'bg-emerald-950/90 text-emerald-200 border-emerald-400/70'
                        : 'bg-sky-950/90 text-sky-200 border-sky-400/70'
                    }`}
                  >
                    {isPulled ? `✋ ${frameA.turnName} Pulling` : `🎯 ${frameA.turnName} Targeting`}
                  </div>
                </Html>
              </>
            )}
          </group>
        );
      })}

      {/* Standoff Soldiers & Bullet Tracers */}
      {frameA.standoff && (
        <group>
          {frameA.standoff.fighters.map((f) => {
            const nextF = frameB.standoff?.fighters.find(
              (nf) => nf.playerId === f.playerId
            );
            return (
              <ReplaySoldierMesh
                key={f.playerId}
                fighter={f}
                nextFighter={nextF}
                alpha={alpha}
                hidden={povPlayerId === f.playerId}
              />
            );
          })}

          {frameA.standoff.tracers.map((tr, idx) => {
            const start = new THREE.Vector3(...tr.origin);
            const end = new THREE.Vector3(...tr.endPoint);
            const mid = start.clone().add(end).multiplyScalar(0.5);
            const len = start.distanceTo(end);
            const dir = end.clone().sub(start).normalize();
            const quat = new THREE.Quaternion().setFromUnitVectors(
              new THREE.Vector3(0, 1, 0),
              dir
            );
            return (
              <mesh key={idx} position={mid} quaternion={quat}>
                <cylinderGeometry args={[0.015, 0.015, Math.max(0.05, len), 6]} />
                <meshBasicMaterial
                  color={tr.isHeadshot ? '#f43f5e' : '#fde047'}
                  transparent
                  opacity={0.9}
                />
              </mesh>
            );
          })}
        </group>
      )}
    </>
  );
};

export const ReplayViewer: React.FC<ReplayViewerProps> = ({ replay, onExit }) => {
  const frames = replay.frames;
  const durationMs = Math.max(1, replay.meta.durationMs || frames[frames.length - 1]?.t || 1);
  const timeRef = useRef(0);

  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [activeFrame, setActiveFrame] = useState<ReplayFrame>(frames[0]);
  const [cameraMode, setCameraMode] = useState<CameraMode>('ORBIT');

  // If standoff ends while in a fighter POV, gracefully return to Orbit camera
  useEffect(() => {
    if (cameraMode.startsWith('POV:') && !activeFrame.standoff) {
      setCameraMode('ORBIT');
    }
  }, [cameraMode, activeFrame.standoff]);

  const seekTo = useCallback(
    (ms: number) => {
      const clamped = THREE.MathUtils.clamp(ms, 0, durationMs);
      timeRef.current = clamped;
      setCurrentTimeMs(clamped);
      const pair = findFramePair(frames, clamped);
      setActiveFrame(pair.a);
    },
    [durationMs, frames]
  );

  // Keyboard shortcuts: Space = Play/Pause, Left/Right = -5s/+5s, Escape = Exit
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => {
          if (!p && timeRef.current >= durationMs - 20) {
            seekTo(0);
          }
          return !p;
        });
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        seekTo(timeRef.current - 5000);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        seekTo(timeRef.current + 5000);
      } else if (e.code === 'Escape') {
        onExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [durationMs, onExit, seekTo]);

  const handleTimeTick = useCallback((t: number, frame: ReplayFrame) => {
    setCurrentTimeMs(t);
    setActiveFrame(frame);
  }, []);

  const handleReachedEnd = useCallback(() => {
    setPlaying(false);
  }, []);

  const isPov = cameraMode.startsWith('POV:') && Boolean(activeFrame.standoff);
  const povFighter = isPov
    ? activeFrame.standoff?.fighters.find((f) => f.playerId === cameraMode.slice(4)) ?? null
    : null;

  return (
    <div className="fixed inset-0 z-40 bg-[#120d0a] select-none overflow-hidden">
      {/* 3D Replay Canvas */}
      <Canvas
        shadows
        camera={{ position: [10.5, 11.5, 12.5], fov: 46, near: 0.08, far: 180 }}
      >
        <ReplayScene3D
          frames={frames}
          timeRef={timeRef}
          playing={playing}
          speed={speed}
          durationMs={durationMs}
          cameraMode={cameraMode}
          onTimeTick={handleTimeTick}
          onReachedEnd={handleReachedEnd}
        />
      </Canvas>

      {/* 1st-Person Standoff POV Crosshair & Fighter HUD */}
      {isPov && povFighter && (
        <>
          <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
            <div className="relative w-6 h-6">
              <span className="absolute left-1/2 top-0 -translate-x-1/2 w-0.5 h-2 bg-white/90 shadow" />
              <span className="absolute left-1/2 bottom-0 -translate-x-1/2 w-0.5 h-2 bg-white/90 shadow" />
              <span className="absolute top-1/2 left-0 -translate-y-1/2 h-0.5 w-2 bg-white/90 shadow" />
              <span className="absolute top-1/2 right-0 -translate-y-1/2 h-0.5 w-2 bg-white/90 shadow" />
              <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1 h-1 rounded-full bg-rose-400" />
            </div>
          </div>
          <div className="pointer-events-none fixed bottom-28 left-1/2 -translate-x-1/2 flex items-center gap-4 px-4 py-2 rounded-2xl bg-black/75 border border-rose-400/40 backdrop-blur-md text-white shadow-xl">
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: povFighter.color }}
              />
              <span className="text-xs font-bold">{povFighter.name} POV</span>
            </div>
            <div className="w-28 h-2.5 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-rose-500 to-emerald-400 transition-all"
                style={{
                  width: `${Math.max(0, Math.min(100, (povFighter.hp / Math.max(1, povFighter.maxHp)) * 100))}%`,
                }}
              />
            </div>
            <span className="font-mono text-xs font-bold">
              {povFighter.hp}/{povFighter.maxHp} HP
            </span>
            <span className="font-mono text-xs text-amber-300">
              {povFighter.reloading ? 'RELOADING...' : `🔫 ${povFighter.ammo}/6`}
            </span>
          </div>
        </>
      )}

      {/* TOP HUD */}
      <div className="fixed top-4 inset-x-4 flex items-start justify-between gap-3 pointer-events-none">
        {/* Left: Exit + Replay Info */}
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onExit}
            className="px-3.5 py-2 rounded-xl bg-black/70 hover:bg-black/85 border border-white/15 text-amber-100 text-xs font-bold flex items-center gap-1.5 backdrop-blur-md cursor-pointer shadow-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Exit Replay</span>
          </button>
          <div className="px-3 py-1.5 rounded-xl bg-black/65 border border-amber-400/30 backdrop-blur-md">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
              <span className="text-xs font-bold text-amber-100 max-w-[220px] truncate">
                {replay.meta.name}
              </span>
            </div>
            <div className="text-[10px] text-amber-200/65 font-mono">
              Moves: {activeFrame.moveCount} · Layers: {activeFrame.layers} · v{replay.meta.appVersion}
            </div>
          </div>
        </div>

        {/* Center: Whose Turn & Active Target / Ability */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="px-4 py-2 rounded-2xl bg-black/75 border border-amber-400/35 backdrop-blur-md shadow-xl flex items-center gap-3">
            <span
              className="w-3 h-3 rounded-full ring-2 ring-white/40"
              style={{ backgroundColor: activeFrame.turnColor }}
            />
            <span className="text-sm font-bold text-amber-50">
              {activeFrame.winnerName
                ? `🏆 Winner: ${activeFrame.winnerName}`
                : activeFrame.standoff
                  ? '🔫 STANDOFF SHOWDOWN'
                  : `${activeFrame.turnIsBot ? '🤖 ' : ''}${activeFrame.turnName}'s Turn`}
            </span>
            {activeFrame.turnTimeLeft !== null && !activeFrame.winnerName && (
              <span className="px-2 py-0.5 rounded-lg bg-white/10 font-mono text-xs font-bold text-amber-300">
                {Math.ceil(activeFrame.turnTimeLeft)}s
              </span>
            )}
          </div>

          {(activeFrame.activeBlockId !== null || activeFrame.hoveredBlockId !== null) &&
            !activeFrame.standoff && (
              <div className="px-3 py-1 rounded-full bg-black/70 border border-sky-400/40 text-[11px] font-semibold text-sky-200 backdrop-blur-md">
                {activeFrame.activeBlockId !== null
                  ? `✋ Pulling Block #${activeFrame.activeBlockId + 1}`
                  : `🎯 Targeting Block #${(activeFrame.hoveredBlockId ?? 0) + 1}`}
              </div>
            )}

          {activeFrame.abilityBanner && (
            <div className="px-3.5 py-1 rounded-full bg-purple-950/85 border border-purple-400/45 text-xs font-semibold text-purple-100 shadow-lg backdrop-blur-md">
              ✨ {activeFrame.abilityBanner}
            </div>
          )}

          {activeFrame.rowCall !== null && activeFrame.rowCall !== undefined && (
            <div className="px-3 py-0.5 rounded-full bg-amber-950/85 border border-amber-400/50 text-[11px] font-bold text-amber-200">
              Row Call: Row {activeFrame.rowCall + 1}
            </div>
          )}
        </div>

        {/* Right: Standoff Spectator HP Cards (clickable for 1st-Person POV!) */}
        <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
          {activeFrame.standoff && (
            <div className="p-2.5 rounded-2xl bg-black/75 border border-rose-400/35 backdrop-blur-md space-y-1.5 min-w-[200px] shadow-xl">
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300 flex items-center justify-between">
                <span>🔫 Standoff Fighters</span>
                <span className="text-amber-200/70">Click for POV</span>
              </div>
              {activeFrame.standoff.fighters.map((f) => {
                const selectedPov = cameraMode === `POV:${f.playerId}`;
                return (
                  <button
                    key={f.playerId}
                    type="button"
                    disabled={f.eliminated}
                    onClick={() => setCameraMode(`POV:${f.playerId}`)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer ${
                      f.eliminated
                        ? 'bg-white/5 border-white/10 opacity-45 cursor-not-allowed'
                        : selectedPov
                          ? 'bg-rose-500/25 border-rose-400 shadow'
                          : 'bg-white/5 hover:bg-white/10 border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-white">
                      <span className="flex items-center gap-1.5 truncate">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: f.color }}
                        />
                        {f.name}
                      </span>
                      <span className="font-mono text-[11px]">
                        {f.eliminated ? 'ELIM' : `${f.hp} HP`}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-white/15 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-rose-500 to-emerald-400"
                        style={{
                          width: `${Math.max(0, Math.min(100, (f.hp / Math.max(1, f.maxHp)) * 100))}%`,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {replay.meta.winnerName && (
            <div className="px-3 py-1 rounded-xl bg-black/60 border border-amber-400/25 text-[11px] text-amber-200/90 flex items-center gap-1.5 backdrop-blur-md">
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              <span>Winner: {replay.meta.winnerName}</span>
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM THEATER CONTROLS BAR */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 w-[min(920px,calc(100vw-2rem))] rounded-2xl bg-[#16100c]/90 border border-amber-500/30 backdrop-blur-xl shadow-2xl px-4 py-3 space-y-2.5 text-amber-50">
        {/* Timeline Scrubber with Event Markers */}
        <div className="space-y-1">
          <div className="relative flex items-center">
            <input
              type="range"
              min={0}
              max={durationMs}
              step={20}
              value={currentTimeMs}
              onChange={(e) => seekTo(Number(e.target.value))}
              className="w-full accent-amber-400 cursor-pointer relative z-10"
            />
            {/* Event marker pips along timeline */}
            <div className="pointer-events-none absolute inset-x-1.5 top-1/2 -translate-y-1/2 h-3">
              {replay.events.map((ev, i) => {
                if (ev.kind === 'TURN') return null;
                const pct = Math.max(0, Math.min(100, (ev.t / durationMs) * 100));
                const color =
                  ev.kind === 'STANDOFF'
                    ? 'bg-rose-400'
                    : ev.kind === 'COLLAPSE'
                      ? 'bg-amber-400'
                      : 'bg-purple-400';
                return (
                  <span
                    key={i}
                    style={{ left: `${pct}%` }}
                    className={`absolute top-0 -translate-x-1/2 w-1.5 h-3 rounded-full ${color} opacity-80`}
                  />
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono text-amber-200/70">
            <span>{formatClock(currentTimeMs)}</span>
            <span className="text-[10px] text-amber-200/50">
              Space: Play/Pause · ←/→: ±5s · Drag to orbit
            </span>
            <span>{formatClock(durationMs)}</span>
          </div>
        </div>

        {/* Playback & Camera Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Transport buttons */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => seekTo(0)}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-amber-100 cursor-pointer"
              title="Restart Replay"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => seekTo(timeRef.current - 5000)}
              className="px-2.5 py-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-amber-100 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              title="Rewind 5 seconds"
            >
              <Rewind className="w-4 h-4" />
              <span>-5s</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!playing && timeRef.current >= durationMs - 20) {
                  seekTo(0);
                }
                setPlaying((p) => !p);
              }}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow"
            >
              {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
              <span>{playing ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={() => seekTo(timeRef.current + 5000)}
              className="px-2.5 py-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-amber-100 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              title="Fast-forward 5 seconds"
            >
              <span>+5s</span>
              <FastForward className="w-4 h-4" />
            </button>
          </div>

          {/* Speed selector */}
          <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10">
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setSpeed(opt)}
                className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold cursor-pointer transition-colors ${
                  speed === opt
                    ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                    : 'text-amber-100/55 hover:text-amber-100'
                }`}
              >
                {opt}×
              </button>
            ))}
          </div>

          {/* Camera / Perspective Switcher */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCameraMode('ORBIT')}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border cursor-pointer ${
                cameraMode === 'ORBIT'
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                  : 'bg-white/5 hover:bg-white/10 text-amber-100/75 border-white/10'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Free Orbit</span>
            </button>
            <button
              type="button"
              onClick={() => setCameraMode('FOLLOW')}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border cursor-pointer ${
                cameraMode === 'FOLLOW'
                  ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                  : 'bg-white/5 hover:bg-white/10 text-amber-100/75 border-white/10'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Follow Action</span>
            </button>

            {activeFrame.standoff?.fighters.map((f) => {
              if (f.eliminated) return null;
              const active = cameraMode === `POV:${f.playerId}`;
              return (
                <button
                  key={f.playerId}
                  type="button"
                  onClick={() => setCameraMode(`POV:${f.playerId}`)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border cursor-pointer ${
                    active
                      ? 'bg-rose-500/25 text-rose-200 border-rose-400/60'
                      : 'bg-white/5 hover:bg-white/10 text-rose-200/80 border-rose-400/25'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>{f.name} POV</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
