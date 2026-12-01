import { MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';

const PULSE_SEGMENTS: Array<{
  start: [number, number, number];
  end: [number, number, number];
  color: string;
  speed: number;
}> = [
  { start: [-6.0, 0.25, -2.2], end: [-1.8, 0.25, -2.2], color: '#22d3ee', speed: 0.55 },
  { start: [-6.0, 0.25, -2.2], end: [-1.8, 0.25, -2.2], color: '#22d3ee', speed: 0.55 },
  { start: [-6.0, 0.25, -2.2], end: [-1.8, 0.25, -2.2], color: '#22d3ee', speed: 0.55 },
  { start: [-1.8, 0.25, -2.2], end: [4.2, 0.25, -2.2], color: '#38bdf8', speed: 0.48 },
  { start: [-1.8, 0.25, -2.2], end: [4.2, 0.25, -2.2], color: '#38bdf8', speed: 0.48 },
  { start: [4.2, 0.25, 0.2], end: [-1.8, 0.25, -2.2], color: '#10b981', speed: 0.5 },
  { start: [4.2, 0.25, 0.2], end: [-1.8, 0.25, -2.2], color: '#10b981', speed: 0.5 },
  { start: [-1.8, 0.25, -2.2], end: [-1.8, 0.25, 2.3], color: '#10b981', speed: 0.62 },
  { start: [-1.8, 0.25, -2.2], end: [-1.8, 0.25, 2.3], color: '#10b981', speed: 0.62 },
  { start: [-1.8, 0.25, 2.3], end: [-5.2, 0.25, 2.3], color: '#22d3ee', speed: 0.65 },
  { start: [-1.8, 0.25, 2.3], end: [3.2, 0.25, 2.3], color: '#22d3ee', speed: 0.65 },
  { start: [-1.8, 0.25, 2.3], end: [3.2, 0.25, 2.3], color: '#22d3ee', speed: 0.65 },
];

function FlyInCamera({
  scrollRef,
  pointerRef,
  reducedMotion,
}: {
  scrollRef?: MutableRefObject<number>;
  pointerRef?: MutableRefObject<{ sx: number; sy: number }>;
  reducedMotion: boolean;
}) {
  const lookTarget = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock, camera }) => {
    const sp = scrollRef ? scrollRef.current : 0;
    const sx = pointerRef ? pointerRef.current.sx : 0;
    const sy = pointerRef ? pointerRef.current.sy : 0;
    // Fly-in progress maps sp [0.04..0.72] -> [0..1]
    const fly = reducedMotion ? 0 : Math.min(1, Math.max(0, (sp - 0.04) / 0.68));
    const easeFly = fly < 0.5 ? 4 * fly * fly * fly : 1 - Math.pow(-2 * fly + 2, 3) / 2;
    const idleT = reducedMotion ? 0 : clock.getElapsedTime() * 0.16;

    // Start: wide aerial hero shot; End: eye-level facing transformer & sensor mast
    const camX = THREE.MathUtils.lerp(0.6, -1.6, easeFly) + Math.sin(idleT) * 0.45 - sx * 1.4;
    const camY = THREE.MathUtils.lerp(7.6, 2.35, easeFly) + Math.cos(idleT * 0.7) * 0.18 - sy * 0.7;
    const camZ = THREE.MathUtils.lerp(13.6, 6.4, easeFly);

    camera.position.set(camX, camY, camZ);
    lookTarget.set(
      THREE.MathUtils.lerp(-0.3, -1.2, easeFly),
      THREE.MathUtils.lerp(0.9, 1.15, easeFly),
      THREE.MathUtils.lerp(0.0, -0.6, easeFly)
    );
    camera.lookAt(lookTarget);
  });
  return null;
}

function InstancedEnergyPulses({ reducedMotion }: { reducedMotion: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpVec = useMemo(() => new THREE.Vector3(), []);
  const color = useMemo(() => new THREE.Color(), []);

  const precomputed = useMemo(
    () =>
      PULSE_SEGMENTS.map((seg, i) => ({
        s: new THREE.Vector3(...seg.start),
        e: new THREE.Vector3(...seg.end),
        speed: seg.speed,
        offset: (i * 0.31) % 1,
        color: seg.color,
      })),
    []
  );

  useEffect(() => {
    if (!ref.current) return;
    precomputed.forEach((p, i) => {
      color.set(p.color);
      ref.current!.setColorAt(i, color);
    });
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  }, [color, precomputed]);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const elapsed = reducedMotion ? 0.5 : clock.getElapsedTime();
    for (let i = 0; i < precomputed.length; i++) {
      const p = precomputed[i];
      const t = reducedMotion ? 0.5 : (elapsed * p.speed + p.offset) % 1;
      tmpVec.lerpVectors(p.s, p.e, t);
      dummy.position.copy(tmpVec);
      dummy.scale.setScalar(0.11);
      dummy.updateMatrix();
      ref.current.setMatrixAt(i, dummy.matrix);
    }
    ref.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, precomputed.length]}>
      <sphereGeometry args={[1, 8, 8]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

function InstancedChargerBays({ mode }: { mode: 'residential' | 'it_park' }) {
  const count = mode === 'residential' ? 8 : 12;
  const pedestalRef = useRef<THREE.InstancedMesh>(null);
  const capRef = useRef<THREE.InstancedMesh>(null);
  const evRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    if (!pedestalRef.current || !capRef.current || !evRef.current) return;
    const span = mode === 'residential' ? 8.0 : 9.2;
    const startX = -5.0;
    const step = span / Math.max(1, count - 1);

    for (let i = 0; i < count; i++) {
      const x = startX + i * step;
      const isActive = i % 3 !== 2;
      const isDc = mode === 'it_park' && i >= count - 2;

      dummy.position.set(x, isDc ? 0.65 : 0.48, 2.5);
      dummy.scale.set(isDc ? 0.36 : 0.26, isDc ? 1.3 : 0.96, 0.24);
      dummy.updateMatrix();
      pedestalRef.current.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, isDc ? 1.33 : 0.99, 2.5);
      dummy.scale.set(isDc ? 0.38 : 0.28, 0.08, 0.26);
      dummy.updateMatrix();
      capRef.current.setMatrixAt(i, dummy.matrix);
      color.set(isActive ? (isDc ? '#22d3ee' : '#10b981') : '#475569');
      capRef.current.setColorAt(i, color);

      if (isActive) {
        dummy.position.set(x, 0.24, 3.55);
        dummy.scale.set(0.62, 0.34, 1.18);
      } else {
        dummy.position.set(x, -5, 3.55);
        dummy.scale.set(0.001, 0.001, 0.001);
      }
      dummy.updateMatrix();
      evRef.current.setMatrixAt(i, dummy.matrix);
    }

    pedestalRef.current.instanceMatrix.needsUpdate = true;
    capRef.current.instanceMatrix.needsUpdate = true;
    evRef.current.instanceMatrix.needsUpdate = true;
    if (capRef.current.instanceColor) capRef.current.instanceColor.needsUpdate = true;
  }, [color, count, dummy, mode]);

  return (
    <>
      <instancedMesh ref={pedestalRef} args={[undefined, undefined, count]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#334155" metalness={0.55} roughness={0.35} />
      </instancedMesh>
      <instancedMesh ref={capRef} args={[undefined, undefined, count]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial />
      </instancedMesh>
      <instancedMesh ref={evRef} args={[undefined, undefined, count]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#1e293b" metalness={0.65} roughness={0.3} />
      </instancedMesh>
    </>
  );
}

export function LandingScene3D({
  mode,
  reducedMotion,
  scrollRef,
  pointerRef,
  onContextLost,
}: {
  mode: 'residential' | 'it_park';
  reducedMotion: boolean;
  scrollRef?: MutableRefObject<number>;
  pointerRef?: MutableRefObject<{ sx: number; sy: number }>;
  onContextLost?: () => void;
}) {
  return (
    <Canvas
      style={{ width: '100%', height: '100%', background: '#060a13' }}
      camera={{ position: [0.6, 7.6, 13.6], fov: 40 }}
      dpr={[1, 1.5]}
      gl={{ antialias: true, alpha: true }}
      onCreated={({ gl }) => {
        gl.setClearColor('#060a13', 1);
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          onContextLost?.();
        });
      }}
      frameloop={reducedMotion ? 'demand' : 'always'}
    >
      <color attach="background" args={['#060a13']} />
      <fog attach="fog" args={['#060a13', 13, 34]} />
      <hemisphereLight args={['#67e8f9', '#0f172a', 0.9]} />
      <directionalLight position={[8, 14, 10]} intensity={1.35} color="#f8fafc" />
      <directionalLight position={[-10, 6, -6]} intensity={0.6} color="#22d3ee" />
      <FlyInCamera scrollRef={scrollRef} pointerRef={pointerRef} reducedMotion={reducedMotion} />

      <gridHelper args={[32, 24, '#1f2b3e', '#0e1624']} position={[0, 0, 0]} />

      {/* Utility Grid Substation Pylon */}
      <group position={[-6.0, 0, -2.2]}>
        <mesh position={[0, 0.12, 0]}>
          <boxGeometry args={[1.4, 0.24, 1.4]} />
          <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.4} />
        </mesh>
        <mesh position={[0, 1.45, 0]}>
          <cylinderGeometry args={[0.24, 0.55, 2.5, 6]} />
          <meshStandardMaterial color="#38bdf8" metalness={0.65} roughness={0.28} />
        </mesh>
        <mesh position={[0, 2.35, 0]}>
          <boxGeometry args={[1.5, 0.12, 0.18]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.25} />
        </mesh>
        <mesh position={[-0.6, 2.15, 0]}>
          <cylinderGeometry args={[0.09, 0.09, 0.35, 8]} />
          <meshBasicMaterial color="#22d3ee" />
        </mesh>
        <mesh position={[0.6, 2.15, 0]}>
          <cylinderGeometry args={[0.09, 0.09, 0.35, 8]} />
          <meshBasicMaterial color="#22d3ee" />
        </mesh>
      </group>

      {/* Main Step-Down Transformer + Sensor Telemetry Mast */}
      <group position={[-1.8, 0, -2.2]}>
        <mesh position={[0, 0.1, 0]}>
          <boxGeometry args={[2.5, 0.2, 2.1]} />
          <meshStandardMaterial color="#1e293b" metalness={0.4} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.38, 1.56, 36]} />
          <meshBasicMaterial color="#10b981" />
        </mesh>
        <mesh position={[0, 0.95, 0]}>
          <boxGeometry args={[1.8, 1.5, 1.4]} />
          <meshStandardMaterial color="#1f2d42" metalness={0.55} roughness={0.35} />
        </mesh>
        {[-0.6, -0.2, 0.2, 0.6].map((offset) => (
          <mesh key={offset} position={[offset, 0.95, 0.74]}>
            <boxGeometry args={[0.08, 1.2, 0.16]} />
            <meshStandardMaterial color="#10b981" metalness={0.6} roughness={0.3} />
          </mesh>
        ))}
        {[-0.45, 0, 0.45].map((offset) => (
          <mesh key={offset} position={[offset, 1.9, 0]}>
            <cylinderGeometry args={[0.07, 0.09, 0.45, 8]} />
            <meshStandardMaterial color="#22d3ee" metalness={0.7} roughness={0.2} />
          </mesh>
        ))}
        {/* Slim Metering Sensor Mast */}
        <mesh position={[-1.3, 1.65, 0.9]}>
          <cylinderGeometry args={[0.05, 0.07, 3.3, 8]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.25} />
        </mesh>
        <mesh position={[-1.3, 2.9, 0.9]}>
          <boxGeometry args={[0.28, 0.36, 0.28]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.3} />
        </mesh>
        <mesh position={[-1.3, 3.35, 0.9]}>
          <sphereGeometry args={[0.08, 8, 8]} />
          <meshBasicMaterial color="#22d3ee" />
        </mesh>
      </group>

      {/* Architectural Building + Rooftop Solar */}
      <group position={[4.2, 0, -2.2]}>
        <mesh position={[0, 1.35, 0]}>
          <boxGeometry args={[3.1, 2.7, 2.4]} />
          <meshStandardMaterial color="#243247" metalness={0.45} roughness={0.45} />
        </mesh>
        {[0.65, 1.35, 2.05].map((y) => (
          <mesh key={y} position={[0, y, 1.21]}>
            <boxGeometry args={[2.6, 0.14, 0.04]} />
            <meshBasicMaterial color="#38bdf8" />
          </mesh>
        ))}
        <mesh position={[0, 2.85, 0]} rotation={[0.18, 0, 0]}>
          <boxGeometry args={[2.6, 0.08, 1.7]} />
          <meshStandardMaterial color="#0d9488" metalness={0.75} roughness={0.2} />
        </mesh>
      </group>

      {/* BESS Battery Cabinet */}
      <group position={[4.2, 0, 0.2]}>
        <mesh position={[0, 0.55, 0]}>
          <boxGeometry args={[2.2, 1.1, 1.0]} />
          <meshStandardMaterial color="#1b3a34" metalness={0.5} roughness={0.38} />
        </mesh>
        <mesh position={[0, 0.6, 0.51]}>
          <boxGeometry args={[1.6, 0.16, 0.03]} />
          <meshBasicMaterial color="#10b981" />
        </mesh>
      </group>

      {/* EV Charging Bays Pad & Instanced Pedestals */}
      <mesh position={[-1.0, 0.02, 2.95]}>
        <boxGeometry args={[10.8, 0.04, 2.8]} />
        <meshStandardMaterial color="#0f172a" roughness={0.85} />
      </mesh>
      <InstancedChargerBays mode={mode} />

      {/* Conduits & Flow Pulses */}
      <Line
        points={[
          [-6.0, 0.25, -2.2],
          [-1.8, 0.25, -2.2],
          [4.2, 0.25, -2.2],
        ]}
        color="#22d3ee"
        lineWidth={2}
      />
      <Line
        points={[
          [4.2, 0.25, 0.2],
          [-1.8, 0.25, -2.2],
        ]}
        color="#10b981"
        lineWidth={1.5}
      />
      <Line
        points={[
          [-1.8, 0.25, -2.2],
          [-1.8, 0.25, 2.3],
        ]}
        color="#10b981"
        lineWidth={2}
      />
      <Line
        points={[
          [-5.2, 0.25, 2.3],
          [3.2, 0.25, 2.3],
        ]}
        color="#22d3ee"
        lineWidth={2}
      />
      <InstancedEnergyPulses reducedMotion={reducedMotion} />
    </Canvas>
  );
}
