import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { buildBoxes, clipBoxes } from '../plan/build3d'
import type { Box } from '../plan/build3d'
import { planBounds } from '../plan/geometry'
import { detectRooms } from '../plan/rooms'
import type { Plan, Point } from '../plan/types'
import type { Furniture } from '../design/layout'
import type { Style } from '../design/styles'
import { FurnitureMesh } from './Furniture3D'

const M = 0.01
const FOV = 45
/** Default viewing direction: from the front-right, ~55° down (to see the floor over 2.4 m walls). */
const VIEW_DIR = new THREE.Vector3(0.45, 1.3, 0.85).normalize()
/** Wall height (cm) in the cutaway view. */
const CUTAWAY_HEIGHT = 100

const COLORS = {
  wall: '#f3efe8',
  floor: '#c9a47e',
  ground: '#e9e5dd',
  door: '#8a6a4e',
  glass: '#bcd8ec',
}

export interface Design {
  style: Style
  furniture: Furniture[]
}

interface Props {
  plan: Plan
  /** Increment to reset the camera. */
  fitSignal: number
  /** Furnished proposal to show (colours and furniture). */
  design?: Design
  /** Small thumbnail: no controls overlay, cheaper rendering. */
  compact?: boolean
}

export function Viewer3D({ plan, fitSignal, design, compact = false }: Props) {
  const [cutaway, setCutaway] = useState(Boolean(design))
  const containerRef = useRef<HTMLDivElement>(null)

  const saveImage = () => {
    const canvas = containerRef.current?.querySelector('canvas')
    if (!canvas) return
    const a = document.createElement('a')
    a.href = canvas.toDataURL('image/png')
    a.download = design ? `room-${design.style.id}.png` : 'room.png'
    a.click()
  }
  const colors = design ? { ...COLORS, wall: design.style.palette.wall, floor: design.style.palette.floor } : COLORS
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
    // Radius of a sphere around the whole plan, used to frame the camera.
    const radius = (Math.hypot(b.maxX - b.minX, b.maxY - b.minY) / 2) * M + 0.6
    return { target: [cx, 0.6, cz] as [number, number, number], size, radius }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitSignal])

  return (
    <div className="viewer3d" ref={containerRef}>
      <Canvas
        key={fitSignal}
        shadows="soft"
        // Keep the last frame so it can be saved as an image.
        gl={{ preserveDrawingBuffer: !compact }}
        frameloop={compact ? 'demand' : 'always'}
        dpr={compact ? 1 : [1, 2]}
        camera={{ position: [view.target[0] + 5, 8, view.target[2] + 8], fov: FOV, near: 0.1, far: 300 }}
      >
        <CameraRig target={view.target} radius={view.radius} />
        <color attach="background" args={['#f7f5f1']} />
        <hemisphereLight args={['#ffffff', '#d9cbb8', 1.4]} />
        <ambientLight intensity={0.35} />
        <directionalLight
          position={[view.target[0] + view.size, view.size * 1.5, view.target[2] + view.size * 0.6]}
          intensity={1.3}
          castShadow
          shadow-mapSize={compact ? [1024, 1024] : [2048, 2048]}
          shadow-camera-left={-view.size}
          shadow-camera-right={view.size}
          shadow-camera-top={view.size}
          shadow-camera-bottom={-view.size}
          shadow-bias={-0.0005}
        />
        <Ground center={view.target} size={view.size} />
        {rooms.map((r, i) => (
          <Floor key={i} polygon={r} color={colors.floor} />
        ))}
        {boxes.map((b, i) => (
          <BoxMesh key={i} box={b} colors={colors} />
        ))}
        {design?.furniture.map((f) => (
          <FurnitureMesh key={f.id} item={f} palette={design.style.palette} />
        ))}
        <OrbitControls target={view.target} maxPolarAngle={Math.PI / 2 - 0.05} minDistance={1} maxDistance={60} makeDefault />
      </Canvas>
      {!compact && (
      <div className="viewer-controls">
        <button onClick={saveImage} title="今の見た目をPNG画像で保存します">
          画像を保存
        </button>
        <button className={cutaway ? 'active' : ''} onClick={() => setCutaway((c) => !c)} title="壁を低くして室内を見やすくします">
          壁を低く
        </button>
      </div>
      )}
      {!compact && rooms.length === 0 && plan.walls.length > 0 && (
        <p className="viewer-note">壁で囲まれた部屋ができると床が表示されます（壁の端点同士をつなげてください）。</p>
      )}
    </div>
  )
}

/** Place the camera so the plan fills the canvas, whatever its aspect ratio. Runs once per mount. */
function CameraRig({ target, radius }: { target: [number, number, number]; radius: number }) {
  const camera = useThree((st) => st.camera)
  const width = useThree((st) => st.size.width)
  const height = useThree((st) => st.size.height)
  const ready = width > 0 && height > 0
  useLayoutEffect(() => {
    if (!ready) return
    const v = (FOV * Math.PI) / 180
    const h = 2 * Math.atan(Math.tan(v / 2) * (width / height))
    // The bounding sphere is loose for a flat floor plan seen from above, so frame a bit tighter.
    const dist = (radius * 0.8) / Math.tan(Math.min(v, h) / 2)
    camera.position.set(target[0] + VIEW_DIR.x * dist, target[1] + VIEW_DIR.y * dist, target[2] + VIEW_DIR.z * dist)
    camera.lookAt(...target)
    // Only on mount (the canvas remounts when the user asks to refit).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])
  return null
}

function BoxMesh({ box, colors }: { box: Box; colors: typeof COLORS }) {
  return (
    <mesh position={box.position} rotation={[0, box.rotationY, 0]} castShadow={box.kind !== 'glass'} receiveShadow>
      <boxGeometry args={box.size} />
      {box.kind === 'glass' ? (
        <meshPhysicalMaterial color={colors.glass} transparent opacity={0.35} roughness={0.05} />
      ) : (
        <meshStandardMaterial color={colors[box.kind]} roughness={box.kind === 'door' ? 0.6 : 0.9} />
      )}
    </mesh>
  )
}

function Floor({ polygon, color }: { polygon: Point[]; color: string }) {
  const geometry = useMemo(() => {
    // Shape lives in XY; after rotating -90° about X, shape (x, -y) lands on plan (x, y).
    const shape = new THREE.Shape(polygon.map((p) => new THREE.Vector2(p.x * M, -p.y * M)))
    return new THREE.ShapeGeometry(shape)
  }, [polygon])
  return (
    <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow>
      <meshStandardMaterial color={color} roughness={0.7} side={THREE.DoubleSide} />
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
