import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { SiteOverview } from '@/store/useGridStore';

interface DigitalTwinCanvasProps {
  overview: SiteOverview;
  selectedId: string | null;
  onSelect: (id: string) => void;
  showPowerLayer: boolean;
  showChargersLayer: boolean;
  showRenewablesLayer: boolean;
  showLabels: boolean;
  reducedMotion: boolean;
  onFpsDrop: () => void;
}

function FlowParticles({
  start,
  end,
  powerKw,
  color,
  paused,
}: {
  start: [number, number, number];
  end: [number, number, number];
  powerKw: number;
  color: string;
  paused: boolean;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const count = 6;
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const sVec = useMemo(() => new THREE.Vector3(...start), [start]);
  const eVec = useMemo(() => new THREE.Vector3(...end), [end]);
  const progressRef = useRef(0);

  useFrame((_, delta) => {
    if (!meshRef.current) return;
    if (!paused && powerKw > 0.2) {
      const speed = Math.min(2.4, 0.25 + powerKw / 250);
      progressRef.current = (progressRef.current + delta * speed) % 1;
    }
    for (let i = 0; i < count; i++) {
      const t = (progressRef.current + i / count) % 1;
      dummy.position.lerpVectors(sVec, eVec, t);
      const scale = powerKw > 0.2 ? 0.14 : 0.001;
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
      <sphereGeometry args={[1, 8, 8]} />
      <meshBasicMaterial color={color} />
    </instancedMesh>
  );
}

function InstancedChargers({
  overview,
  selectedId,
  onSelect,
}: {
  overview: SiteOverview;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const chargers = overview.chargers;
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    if (!meshRef.current) return;
    chargers.forEach((ch, idx) => {
      dummy.position.set(ch.position[0], 0.75, ch.position[2]);
      dummy.scale.set(1, ch.charger_type === 'DC' ? 1.4 : 1.0, 1);
      dummy.updateMatrix();
      meshRef.current!.setMatrixAt(idx, dummy.matrix);

      if (ch.id === selectedId) {
        color.set('#ffffff');
      } else if (ch.status === 'faulted' || ch.status === 'offline') {
        color.set('#ef4444');
      } else if (ch.status === 'charging') {
        color.set('#10b981');
      } else {
        color.set('#334155');
      }
      meshRef.current!.setColorAt(idx, color);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) {
      meshRef.current.instanceColor.needsUpdate = true;
    }
  }, [chargers, color, dummy, selectedId]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, chargers.length]}
      onClick={(e) => {
        e.stopPropagation();
        if (typeof e.instanceId === 'number' && chargers[e.instanceId]) {
          onSelect(chargers[e.instanceId].id);
        }
      }}
    >
      <boxGeometry args={[0.65, 1.5, 0.45]} />
      <meshStandardMaterial roughness={0.4} metalness={0.5} />
    </instancedMesh>
  );
}

function FpsMonitor({ onFpsDrop }: { onFpsDrop: () => void }) {
  const frames = useRef(0);
  const lowStreakSec = useRef(0);
  const lastCheck = useRef(performance.now());
  const fired = useRef(false);

  useFrame(() => {
    if (fired.current) return;
    frames.current += 1;
    const now = performance.now();
    const elapsed = (now - lastCheck.current) / 1000;
    if (elapsed >= 1.0) {
      const fps = frames.current / elapsed;
      frames.current = 0;
      lastCheck.current = now;
      if (fps < 30) {
        lowStreakSec.current += elapsed;
        if (lowStreakSec.current >= 3.0) {
          fired.current = true;
          onFpsDrop();
        }
      } else {
        lowStreakSec.current = 0;
      }
    }
  });
  return null;
}

export function DigitalTwinCanvas({
  overview,
  selectedId,
  onSelect,
  showPowerLayer,
  showChargersLayer,
  showRenewablesLayer,
  showLabels,
  reducedMotion,
  onFpsDrop,
}: DigitalTwinCanvasProps) {
  const txColor =
    overview.transformer.status === 'crit'
      ? '#ef4444'
      : overview.transformer.status === 'warn'
        ? '#f59e0b'
        : '#10b981';

  const paused = reducedMotion || !overview.sim_running;

  return (
    <div className="h-[440px] sm:h-[520px] w-full rounded-md border border-line bg-bg-0 overflow-hidden relative">
      <Canvas
        style={{ width: '100%', height: '100%', background: '#070b12' }}
        camera={{ position: [0, 15, 22], fov: 45 }}
        dpr={[1, 1.5]}
        gl={{ antialias: true, alpha: true }}
        onCreated={({ gl }) => {
          gl.setClearColor('#070b12', 1);
          gl.domElement.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            onFpsDrop();
          });
        }}
        frameloop={paused ? 'demand' : 'always'}
      >
        <color attach="background" args={['#070b12']} />
        <hemisphereLight args={['#67e8f9', '#0f172a', 0.85]} />
        <directionalLight position={[12, 20, 10]} intensity={1.3} color="#f8fafc" />
        <directionalLight position={[-12, 8, -10]} intensity={0.5} color="#22d3ee" />

        <gridHelper args={[48, 24, '#1f2b3e', '#111927']} position={[0, 0, 0]} />
        <FpsMonitor onFpsDrop={onFpsDrop} />

        {/* Utility Substation */}
        <group position={[-12, 0, -10]} onClick={() => onSelect('GRID')}>
          <mesh position={[0, 1.6, 0]}>
            <cylinderGeometry args={[0.7, 0.9, 3.2, 8]} />
            <meshStandardMaterial
              color={overview.grid_outage ? '#ef4444' : '#22d3ee'}
              metalness={0.6}
              roughness={0.3}
            />
          </mesh>
          {showLabels && (
            <Html position={[0, 3.7, 0]} center>
              <div className="rounded-xs border border-line bg-bg-1/90 px-2 py-0.5 font-mono text-[10px] text-text-0 whitespace-nowrap">
                GRID {overview.grid_outage ? 'OUTAGE' : `${overview.grid_import_kw} kW`}
              </div>
            </Html>
          )}
        </group>

        {/* Main Transformer + Utilization Ring */}
        <group position={[0, 0, -10]} onClick={() => onSelect(overview.transformer.id)}>
          <mesh position={[0, 1.4, 0]}>
            <boxGeometry args={[3.2, 2.8, 2.4]} />
            <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.2, 2.6, 32]} />
            <meshBasicMaterial color={txColor} />
          </mesh>
          {showLabels && (
            <Html position={[0, 3.5, 0]} center>
              <div className="rounded-xs border border-line bg-bg-1/90 px-2 py-0.5 font-mono text-[10px] text-text-0 whitespace-nowrap">
                TX {overview.transformer.rating_kva} kVA ({overview.transformer_utilization_pct}%)
              </div>
            </Html>
          )}
        </group>

        {/* Building Base */}
        <group position={[-11, 0, 2]} onClick={() => onSelect('BUILDING')}>
          <mesh position={[0, 2.0, 0]}>
            <boxGeometry args={[4.5, 4.0, 6.0]} />
            <meshStandardMaterial color="#141d2e" metalness={0.4} roughness={0.6} />
          </mesh>
          {showLabels && (
            <Html position={[0, 4.5, 0]} center>
              <div className="rounded-xs border border-line bg-bg-1/90 px-2 py-0.5 font-mono text-[10px] text-text-1 whitespace-nowrap">
                BLDG {overview.building_load_kw} kW
              </div>
            </Html>
          )}
        </group>

        {/* Solar + Battery */}
        {showRenewablesLayer && (
          <>
            <group position={[12, 0, -4]} onClick={() => onSelect('SOLAR')}>
              <mesh position={[0, 1.8, 0]} rotation={[-0.25, 0, 0]}>
                <boxGeometry args={[5.5, 0.15, 3.5]} />
                <meshStandardMaterial color="#0f766e" metalness={0.7} roughness={0.2} />
              </mesh>
              {showLabels && (
                <Html position={[0, 2.9, 0]} center>
                  <div className="rounded-xs border border-ok/40 bg-bg-1/90 px-2 py-0.5 font-mono text-[10px] text-ok whitespace-nowrap">
                    PV +{overview.solar_generation_kw} kW
                  </div>
                </Html>
              )}
            </group>

            <group position={[12, 0, 3]} onClick={() => onSelect('BATTERY')}>
              <mesh position={[0, 1.1, 0]}>
                <boxGeometry args={[4.0, 2.2, 2.0]} />
                <meshStandardMaterial color="#065f46" metalness={0.5} roughness={0.4} />
              </mesh>
              {showLabels && (
                <Html position={[0, 2.8, 0]} center>
                  <div className="rounded-xs border border-ok/40 bg-bg-1/90 px-2 py-0.5 font-mono text-[10px] text-text-0 whitespace-nowrap">
                    BESS {Math.round(overview.battery.current_soc * 100)}%
                  </div>
                </Html>
              )}
            </group>
          </>
        )}

        {/* Power Lines & Flow Particles */}
        {showPowerLayer && (
          <>
            <Line
              points={[
                [-12, 0.3, -10],
                [0, 0.3, -10],
              ]}
              color={overview.grid_outage ? '#ef4444' : '#22d3ee'}
              lineWidth={2}
            />
            <FlowParticles
              start={[-12, 0.3, -10]}
              end={[0, 0.3, -10]}
              powerKw={overview.grid_outage ? 0 : Math.max(0, overview.grid_import_kw)}
              color="#22d3ee"
              paused={paused}
            />
            <Line
              points={[
                [0, 0.3, -10],
                [0, 0.3, 0],
              ]}
              color="#22d3ee"
              lineWidth={2}
            />
            <FlowParticles
              start={[0, 0.3, -10]}
              end={[0, 0.3, 0]}
              powerKw={overview.ev_load_kw}
              color="#10b981"
              paused={paused}
            />
            <Line
              points={[
                [0, 0.3, -10],
                [-11, 0.3, 2],
              ]}
              color="#94a3b8"
              lineWidth={1.5}
            />
            {showRenewablesLayer && (
              <Line
                points={[
                  [12, 0.3, -4],
                  [0, 0.3, -10],
                ]}
                color="#10b981"
                lineWidth={1.5}
              />
            )}
          </>
        )}

        {/* Instanced Chargers */}
        {showChargersLayer && (
          <InstancedChargers overview={overview} selectedId={selectedId} onSelect={onSelect} />
        )}

        <OrbitControls
          enableDamping
          dampingFactor={0.08}
          maxPolarAngle={Math.PI / 2.15}
          minDistance={8}
          maxDistance={45}
        />
      </Canvas>
    </div>
  );
}
