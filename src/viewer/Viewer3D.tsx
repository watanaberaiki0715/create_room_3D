import { useMemo, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { buildBoxes, clipBoxes } from '../plan/build3d'
import type { Box } from '../plan/build3d'
import { planBounds } from '../plan/geometry'
import { detectRooms } from '../plan/rooms'
import type { Plan, Point } from '../plan/types'

const M = 0.01
/** Wall height (cm) in the cutaway view. */
const CUTAWAY_HEIGHT = 100

const COLORS = {
  wall: '#f3efe8',
  floor: '#c9a47e',
  ground: '#e9e5dd',
  door: '#8a6a4e',
  glass: '#bcd8ec',
}

interface Props {
  plan: Plan
  /** Increment to reset the camera. */
  fitSignal: number
}

export function Viewer3D({ plan, fitSignal }: Props) {
  const [cutaway, setCutaway] = useState(false)
  const boxes = useMemo(() => {
    const all = buildBoxes(plan)
    return cutaway ? clipBoxes(all, CUTAWAY_HEIGHT) : all
  }, [plan, cutaway])
  const rooms = useMemo(() => detectRooms(plan), [plan])
  const bounds = planBounds(plan)

  // Camera framing is computed when the viewer mounts or the user asks to refit.
  const view = useMemo(() => {
    const b = bounds ?? { minX: -200, minY: -200, maxX: 200, maxY: 200 }
    const cx = ((b.minX + b.maxX) / 2) * M
    const cz = ((b.minY + b.maxY) / 2) * M
    const size = Math.max(b.maxX - b.minX, b.maxY - b.minY, 300) * M
    // Look down at ~55° from the front-right (steep enough to see the floor over 2.4 m walls), far enough to fit the plan in a narrow pane.
    const dist = size * 1.7 + 3
    const dir = new THREE.Vector3(0.45, 1.3, 0.85).normalize()
    return {
      target: [cx, 0.6, cz] as [number, number, number],
      camera: [cx + dir.x * dist, 0.6 + dir.y * dist, cz + dir.z * dist] as [number, number, number],
      size,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitSignal])

  return (
    <div className="viewer3d">
      <Canvas key={fitSignal} shadows camera={{ position: view.camera, fov: 45, near: 0.1, far: 300 }}>
        <color attach="background" args={['#f7f5f1']} />
        <hemisphereLight args={['#ffffff', '#d9cbb8', 1.4]} />
        <ambientLight intensity={0.35} />
        <directionalLight
          position={[view.target[0] + view.size, view.size * 1.5, view.target[2] + view.size * 0.6]}
          intensity={1.3}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-view.size}
          shadow-camera-right={view.size}
          shadow-camera-top={view.size}
          shadow-camera-bottom={-view.size}
          shadow-bias={-0.0005}
        />
        <Ground center={view.target} size={view.size} />
        {rooms.map((r, i) => (
          <Floor key={i} polygon={r} />
        ))}
        {boxes.map((b, i) => (
          <BoxMesh key={i} box={b} />
        ))}
        <OrbitControls target={view.target} maxPolarAngle={Math.PI / 2 - 0.05} minDistance={1} maxDistance={60} makeDefault />
      </Canvas>
      <div className="viewer-controls">
        <button className={cutaway ? 'active' : ''} onClick={() => setCutaway((c) => !c)} title="壁を低くして室内を見やすくします">
          壁を低く
        </button>
      </div>
      {rooms.length === 0 && plan.walls.length > 0 && (
        <p className="viewer-note">壁で囲まれた部屋ができると床が表示されます（壁の端点同士をつなげてください）。</p>
      )}
    </div>
  )
}

function BoxMesh({ box }: { box: Box }) {
  return (
    <mesh position={box.position} rotation={[0, box.rotationY, 0]} castShadow={box.kind !== 'glass'} receiveShadow>
      <boxGeometry args={box.size} />
      {box.kind === 'glass' ? (
        <meshPhysicalMaterial color={COLORS.glass} transparent opacity={0.35} roughness={0.05} />
      ) : (
        <meshStandardMaterial color={COLORS[box.kind]} roughness={box.kind === 'door' ? 0.6 : 0.9} />
      )}
    </mesh>
  )
}

function Floor({ polygon }: { polygon: Point[] }) {
  const geometry = useMemo(() => {
    // Shape lives in XY; after rotating -90° about X, shape (x, -y) lands on plan (x, y).
    const shape = new THREE.Shape(polygon.map((p) => new THREE.Vector2(p.x * M, -p.y * M)))
    return new THREE.ShapeGeometry(shape)
  }, [polygon])
  return (
    <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow>
      <meshStandardMaterial color={COLORS.floor} roughness={0.7} side={THREE.DoubleSide} />
    </mesh>
  )
}

function Ground({ center, size }: { center: [number, number, number]; size: number }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[center[0], 0, center[2]]} receiveShadow>
      <planeGeometry args={[size * 6, size * 6]} />
      <meshStandardMaterial color={COLORS.ground} roughness={1} />
    </mesh>
  )
}
