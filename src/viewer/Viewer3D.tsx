import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { EffectComposer, N8AO, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { buildBoxes, clipBoxes, WALL_HEIGHT } from '../plan/build3d'
import type { Box } from '../plan/build3d'
import { planBounds } from '../plan/geometry'
import { detectRooms } from '../plan/rooms'
import type { Plan, Point } from '../plan/types'
import type { Furniture } from '../design/layout'
import type { FloorType, Style } from '../design/styles'
import { FurnitureMesh } from './Furniture3D'
import { eyeShots } from './shots'
import type { Shot } from './shots'
import { floorTexture } from './textures'

const M = 0.01
const OVERVIEW_FOV = 45
const EYE_FOV = 62
/** Default viewing direction: from the front-right, ~55° down (to see the floor over 2.4 m walls). */
const VIEW_DIR = new THREE.Vector3(0.45, 1.3, 0.85).normalize()
/** Wall height (cm) in the cutaway view. */
const CUTAWAY_HEIGHT = 100
/** Pixel ratio used when saving an image. */
const EXPORT_DPR = 2.5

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

type ShotChoice = 'overview' | number

export function Viewer3D({ plan, fitSignal, design, compact = false }: Props) {
  const [cutaway, setCutaway] = useState(Boolean(design))
  const [shotChoice, setShotChoice] = useState<ShotChoice>('overview')
  const [exporting, setExporting] = useState(false)

  const rooms = useMemo(() => detectRooms(plan), [plan])
  const shots = useMemo(() => eyeShots(plan, design?.furniture), [plan, design])
  const eye: Shot | null = shotChoice === 'overview' ? null : (shots[shotChoice % Math.max(shots.length, 1)] ?? null)
  const lowWalls = cutaway && !eye

  const colors = design ? { ...COLORS, wall: design.style.palette.wall, floor: design.style.palette.floor } : COLORS
  const boxes = useMemo(() => {
    const all = buildBoxes(plan)
    return lowWalls ? clipBoxes(all, CUTAWAY_HEIGHT) : all
  }, [plan, lowWalls])
  const bounds = planBounds(plan)

  // Overview framing is computed when the viewer mounts or the user asks to refit.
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

  const download = (url: string) => {
    const a = document.createElement('a')
    a.href = url
    a.download = `${design ? `room-${design.style.id}` : 'room'}${eye ? '-eye' : ''}.png`
    a.click()
    setExporting(false)
  }

  const nextEyeShot = () => setShotChoice((s) => (s === 'overview' ? 0 : s + 1))

  return (
    <div className="viewer3d">
      <Canvas
        key={fitSignal}
        shadows="soft"
        // Keep the last frame so it can be saved as an image.
        gl={{ preserveDrawingBuffer: !compact }}
        frameloop={compact ? 'demand' : 'always'}
        dpr={compact ? 1 : exporting ? EXPORT_DPR : [1, 2]}
        camera={{ position: [view.target[0] + 5, 8, view.target[2] + 8], fov: OVERVIEW_FOV, near: 0.05, far: 300 }}
      >
        <CameraRig target={view.target} radius={view.radius} eye={eye} />
        <RoomEnv intensity={0.55} />
        <color attach="background" args={['#f7f5f1']} />
        <hemisphereLight args={['#ffffff', '#d9cbb8', 0.7]} />
        <directionalLight
          position={[view.target[0] + view.size, view.size * 1.5, view.target[2] + view.size * 0.6]}
          intensity={1.7}
          color="#fff6ea"
          castShadow
          shadow-mapSize={compact ? [1024, 1024] : [2048, 2048]}
          shadow-camera-left={-view.size}
          shadow-camera-right={view.size}
          shadow-camera-top={view.size}
          shadow-camera-bottom={-view.size}
          shadow-bias={-0.0005}
          shadow-normalBias={0.02}
        />
        <Ground center={view.target} size={view.size} />
        {rooms.map((r, i) => (
          <Floor key={i} polygon={r} color={colors.floor} type={design?.style.floorType} />
        ))}
        {eye && rooms.map((r, i) => <Ceiling key={i} polygon={r} color={colors.wall} />)}
        {boxes.map((b, i) => (
          <BoxMesh key={i} box={b} colors={colors} />
        ))}
        {design?.furniture.map((f) => (
          <FurnitureMesh key={f.id} item={f} palette={design.style.palette} lights={!compact} />
        ))}
        <OrbitControls
          target={view.target}
          maxPolarAngle={eye ? Math.PI - 0.2 : Math.PI / 2 - 0.05}
          minDistance={eye ? 0.1 : 1}
          maxDistance={60}
          makeDefault
        />
        {!compact && (
          <EffectComposer multisampling={4}>
            <N8AO aoRadius={0.5} intensity={2.2} distanceFalloff={0.8} quality="medium" />
            <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          </EffectComposer>
        )}
        {exporting && <Exporter onCapture={download} />}
      </Canvas>
      {!compact && (
        <div className="viewer-controls">
          <button className={!eye ? 'active' : ''} onClick={() => setShotChoice('overview')} title="上から部屋全体を見ます">
            俯瞰
          </button>
          <button
            className={eye ? 'active' : ''}
            onClick={nextEyeShot}
            disabled={shots.length === 0}
            title="部屋の中から目線の高さで見ます。押すたびに別の角度になります"
          >
            {eye ? '別の角度' : '室内から'}
          </button>
          {!eye && (
            <button className={cutaway ? 'active' : ''} onClick={() => setCutaway((c) => !c)} title="壁を低くして室内を見やすくします">
              壁を低く
            </button>
          )}
          <button onClick={() => setExporting(true)} disabled={exporting} title="今の見た目を高解像度のPNG画像で保存します">
            {exporting ? '保存中…' : '画像を保存'}
          </button>
        </div>
      )}
      {!compact && rooms.length === 0 && plan.walls.length > 0 && (
        <p className="viewer-note">壁で囲まれた部屋ができると床が表示されます（壁の端点同士をつなげてください）。</p>
      )}
    </div>
  )
}

/** Overview: frame the whole plan for the canvas aspect. Eye shot: stand inside the room. */
function CameraRig({ target, radius, eye }: { target: [number, number, number]; radius: number; eye: Shot | null }) {
  // R3F objects are mutable by design; read them through get() inside the effect.
  const get = useThree((st) => st.get)
  const controls = useThree((st) => st.controls)
  const width = useThree((st) => st.size.width)
  const height = useThree((st) => st.size.height)
  const ready = width > 0 && height > 0

  useLayoutEffect(() => {
    if (!ready) return
    const camera = get().camera as THREE.PerspectiveCamera
    const orbit = get().controls as unknown as { target: THREE.Vector3; update: () => void } | null
    let look: [number, number, number]
    if (eye) {
      camera.fov = EYE_FOV
      camera.position.set(...eye.position)
      look = eye.target
    } else {
      camera.fov = OVERVIEW_FOV
      const v = (OVERVIEW_FOV * Math.PI) / 180
      const h = 2 * Math.atan(Math.tan(v / 2) * (width / height))
      // The bounding sphere is loose for a flat floor plan seen from above, so frame a bit tighter.
      const dist = (radius * 0.8) / Math.tan(Math.min(v, h) / 2)
      camera.position.set(target[0] + VIEW_DIR.x * dist, target[1] + VIEW_DIR.y * dist, target[2] + VIEW_DIR.z * dist)
      look = target
    }
    camera.updateProjectionMatrix()
    camera.lookAt(...look)
    if (orbit) {
      orbit.target.set(...look)
      orbit.update()
    }
    // Re-frame only when the shot changes or the canvas first gets a size, not on every resize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, eye, controls])
  return null
}

/** Soft, neutral image-based lighting generated in code (no HDR download needed). */
function RoomEnv({ intensity }: { intensity: number }) {
  const get = useThree((st) => st.get)
  useEffect(() => {
    const { gl, scene } = get()
    const pmrem = new THREE.PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    scene.environmentIntensity = intensity
    return () => {
      scene.environment = null
      env.dispose()
      pmrem.dispose()
    }
  }, [get, intensity])
  return null
}

/** Waits a few frames at the export pixel ratio, then hands back the canvas as a PNG data URL. */
function Exporter({ onCapture }: { onCapture: (url: string) => void }) {
  const gl = useThree((st) => st.gl)
  const frames = useRef(0)
  const done = useRef(false)
  useFrame(() => {
    if (done.current) return
    frames.current += 1
    if (frames.current < 4) return
    done.current = true
    onCapture(gl.domElement.toDataURL('image/png'))
  })
  return null
}

function BoxMesh({ box, colors }: { box: Box; colors: typeof COLORS }) {
  return (
    <mesh position={box.position} rotation={[0, box.rotationY, 0]} castShadow={box.kind !== 'glass'} receiveShadow>
      <boxGeometry args={box.size} />
      {box.kind === 'glass' ? (
        <meshPhysicalMaterial color={colors.glass} transparent opacity={0.3} roughness={0.05} metalness={0.1} />
      ) : (
        <meshStandardMaterial color={colors[box.kind]} roughness={box.kind === 'door' ? 0.55 : 0.92} />
      )}
    </mesh>
  )
}

const shapeGeometry = (polygon: Point[]) => {
  // Shape lives in XY; after rotating -90° about X, shape (x, -y) lands on plan (x, y).
  // UVs equal the shape coordinates, i.e. metres, which the floor textures rely on.
  const shape = new THREE.Shape(polygon.map((p) => new THREE.Vector2(p.x * M, -p.y * M)))
  return new THREE.ShapeGeometry(shape)
}

const FLOOR_ROUGHNESS: Record<FloorType, number> = { wood: 0.55, tile: 0.3, concrete: 0.65 }

function Floor({ polygon, color, type }: { polygon: Point[]; color: string; type?: FloorType }) {
  const geometry = useMemo(() => shapeGeometry(polygon), [polygon])
  const map = useMemo(() => (type ? floorTexture(type) : null), [type])
  return (
    <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow>
      <meshStandardMaterial color={color} map={map} roughness={type ? FLOOR_ROUGHNESS[type] : 0.7} side={THREE.DoubleSide} />
    </mesh>
  )
}

function Ceiling({ polygon, color }: { polygon: Point[]; color: string }) {
  const geometry = useMemo(() => shapeGeometry(polygon), [polygon])
  return (
    <mesh geometry={geometry} rotation={[Math.PI / 2, 0, 0]} position={[0, WALL_HEIGHT * M, 0]} scale={[1, -1, 1]} receiveShadow>
      <meshStandardMaterial color={color} roughness={0.95} side={THREE.DoubleSide} />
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
