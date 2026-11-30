import type { ReactNode } from 'react'
import type { Furniture } from '../design/layout'
import type { StylePalette } from '../design/styles'
import { fabricTexture, rugTexture, woodGrainTexture } from './textures'

const M = 0.01

interface PartProps {
  /** Centre position in cm, local to the item (x: width, y: up, z: depth, +z is the front). */
  at: [number, number, number]
  size: [number, number, number]
  color: string
  roughness?: number
  emissive?: string
  /** Surface detail texture. */
  mat?: 'fabric' | 'wood' | 'rug'
}

const textureFor = (mat: PartProps['mat']) =>
  mat === 'fabric' ? fabricTexture() : mat === 'wood' ? woodGrainTexture() : mat === 'rug' ? rugTexture() : null

/** A box sized in cm. */
function Part({ at, size, color, roughness = 0.8, emissive, mat }: PartProps) {
  return (
    <mesh position={[at[0] * M, at[1] * M, at[2] * M]} castShadow receiveShadow>
      <boxGeometry args={[size[0] * M, size[1] * M, size[2] * M]} />
      <meshStandardMaterial
        color={color}
        map={textureFor(mat)}
        roughness={mat === 'fabric' || mat === 'rug' ? 0.95 : roughness}
        emissive={emissive ?? '#000000'}
        emissiveIntensity={emissive ? 0.8 : 0}
      />
    </mesh>
  )
}

/** A vertical cylinder sized in cm, `at` is its centre. */
function Cyl({ at, r, h, color, rTop, emissive }: { at: [number, number, number]; r: number; h: number; color: string; rTop?: number; emissive?: string }) {
  return (
    <mesh position={[at[0] * M, at[1] * M, at[2] * M]} castShadow receiveShadow>
      <cylinderGeometry args={[(rTop ?? r) * M, r * M, h * M, 20]} />
      <meshStandardMaterial color={color} roughness={0.7} emissive={emissive ?? '#000000'} emissiveIntensity={emissive ? 0.9 : 0} />
    </mesh>
  )
}

function Ball({ at, r, color }: { at: [number, number, number]; r: number; color: string }) {
  return (
    <mesh position={[at[0] * M, at[1] * M, at[2] * M]} castShadow>
      <sphereGeometry args={[r * M, 16, 12]} />
      <meshStandardMaterial color={color} roughness={0.9} />
    </mesh>
  )
}

const legs = (w: number, d: number, h: number, color: string, inset = 5, t = 4) =>
  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].map(([sx, sz], i) => (
    <Part key={`leg${i}`} at={[sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset)]} size={[t, h, t]} color={color} />
  ))

const WHITE = '#f4f2ee'
const SCREEN = '#1c1c1e'
const LIGHT = '#ffe2a8'

function Model({ f, p, lights }: { f: Furniture; p: StylePalette; lights: boolean }): ReactNode {
  const { w, d, h } = f
  switch (f.type) {
    case 'sofa':
    case 'armchair': {
      const seatH = h * 0.5
      const arm = Math.min(14, w * 0.12)
      return (
        <>
          <Part at={[0, 6, 0]} size={[w - 4, 4, d - 8]} color={p.metal} />
          <Part at={[0, (seatH + 8) / 2, 4]} size={[w, seatH - 8, d - 8]} color={p.fabric} mat="fabric" />
          <Part at={[0, h / 2 + 4, -d / 2 + 10]} size={[w, h - 8, 20]} color={p.fabric} mat="fabric" />
          <Part at={[-w / 2 + arm / 2, seatH + 6, 0]} size={[arm, 22, d]} color={p.fabric} mat="fabric" />
          <Part at={[w / 2 - arm / 2, seatH + 6, 0]} size={[arm, 22, d]} color={p.fabric} mat="fabric" />
          {f.type === 'sofa' && (
            <>
              <Part at={[-w / 4, seatH + 18, -d / 2 + 26]} size={[40, 36, 12]} color={p.accent} />
              <Part at={[w / 4, seatH + 18, -d / 2 + 26]} size={[40, 36, 12]} color={WHITE} />
            </>
          )}
        </>
      )
    }
    case 'coffeeTable':
    case 'diningTable':
    case 'desk':
      return (
        <>
          <Part at={[0, h - 2, 0]} size={[w, 4, d]} color={p.wood} mat="wood" roughness={0.6} />
          {legs(w, d, h - 4, h < 45 ? p.wood : p.metal)}
          {f.type === 'desk' && <Part at={[0, h + 1, 0]} size={[34, 2, 24]} color={SCREEN} roughness={0.3} />}
          {f.type === 'coffeeTable' && <Ball at={[w / 4, h + 6, 0]} r={6} color={p.accent} />}
        </>
      )
    case 'rug':
      return <Part at={[0, 0.6, 0]} size={[w, 1.2, d]} color={p.rug} mat="rug" />
    case 'tvBoard':
      return (
        <>
          <Part at={[0, h / 2, 0]} size={[w, h - 4, d]} color={p.wood} mat="wood" roughness={0.6} />
          <Part at={[0, h + 5, -d / 4]} size={[30, 3, 12]} color={SCREEN} />
          <Part at={[0, h + 42, -d / 4]} size={[w * 0.75, w * 0.42, 4]} color={SCREEN} roughness={0.2} />
        </>
      )
    case 'shelf':
      return (
        <>
          <Part at={[-w / 2 + 1.5, h / 2, 0]} size={[3, h, d]} color={p.wood} mat="wood" />
          <Part at={[w / 2 - 1.5, h / 2, 0]} size={[3, h, d]} color={p.wood} mat="wood" />
          {Array.from({ length: Math.max(2, Math.round(h / 40)) + 1 }, (_, i) => {
            const levels = Math.max(2, Math.round(h / 40))
            const y = 2 + (i * (h - 4)) / levels
            return <Part key={i} at={[0, y, 0]} size={[w - 6, 3, d]} color={p.wood} mat="wood" />
          })}
          {Array.from({ length: Math.max(1, Math.round(h / 40)) }, (_, i) => (
            <Part key={`b${i}`} at={[(i % 2 ? 1 : -1) * w * 0.15, 2 + (i + 0.5) * 40, 0]} size={[w * 0.4, 24, d * 0.7]} color={i % 2 ? p.accent : WHITE} />
          ))}
        </>
      )
    case 'floorLamp':
      return (
        <>
          <Cyl at={[0, 1.5, 0]} r={14} h={3} color={p.metal} />
          <Cyl at={[0, h / 2, 0]} r={1.5} h={h} color={p.metal} />
          <Cyl at={[0, h - 12, 0]} r={20} rTop={14} h={28} color={WHITE} emissive={LIGHT} />
          {lights && <pointLight position={[0, (h - 20) * M, 0]} color={LIGHT} intensity={2.2} distance={4} decay={2} />}
        </>
      )
    case 'plant':
      return (
        <>
          <Cyl at={[0, 17, 0]} r={16} rTop={20} h={34} color={p.wood} />
          <Ball at={[0, h * 0.62, 0]} r={w * 0.48} color={p.plant} />
          <Ball at={[8, h * 0.8, 4]} r={w * 0.34} color={p.plant} />
          <Ball at={[-9, h * 0.75, -5]} r={w * 0.3} color={p.plant} />
        </>
      )
    case 'chair':
      return h < 30 ? (
        <Part at={[0, 4, 0]} size={[w, 8, d]} color={p.accent} />
      ) : (
        <>
          <Part at={[0, 45, 0]} size={[w, 4, d]} color={p.wood} mat="wood" />
          {legs(w, d, 43, p.metal, 3, 3)}
          <Part at={[0, 64, -d / 2 + 2]} size={[w, 36, 4]} color={p.wood} mat="wood" />
        </>
      )
    case 'bed': {
      const base = Math.max(h - 22, 10)
      return (
        <>
          <Part at={[0, base / 2, 0]} size={[w + 4, base, d + 4]} color={p.wood} mat="wood" />
          <Part at={[0, base + 10, 0]} size={[w, 20, d]} color={WHITE} roughness={1} />
          <Part at={[0, base + 21, d * 0.12]} size={[w + 2, 4, d * 0.72]} color={p.fabric} mat="fabric" />
          <Part at={[-w / 4, base + 26, -d / 2 + 22]} size={[w / 2 - 12, 10, 34]} color={WHITE} />
          <Part at={[w / 4, base + 26, -d / 2 + 22]} size={[w / 2 - 12, 10, 34]} color={WHITE} />
          <Part at={[0, base + 40, -d / 2 - 1]} size={[w + 6, 80, 5]} color={p.wood} mat="wood" />
        </>
      )
    }
    case 'nightstand':
      return (
        <>
          <Part at={[0, h / 2, 0]} size={[w, h, d]} color={p.wood} mat="wood" />
          <Cyl at={[0, h + 14, 0]} r={9} rTop={7} h={18} color={WHITE} emissive={LIGHT} />
          {lights && <pointLight position={[0, (h + 14) * M, 0]} color={LIGHT} intensity={0.8} distance={2.5} decay={2} />}
        </>
      )
    case 'wardrobe':
      return (
        <>
          <Part at={[0, h / 2, 0]} size={[w, h, d]} color={p.wood} mat="wood" roughness={0.6} />
          <Part at={[0, h / 2, d / 2 + 0.5]} size={[1, h - 10, 1]} color={p.metal} />
        </>
      )
  }
}

export function FurnitureMesh({ item, palette, lights = true }: { item: Furniture; palette: StylePalette; lights?: boolean }) {
  const fx = Math.cos(item.rotation)
  const fy = Math.sin(item.rotation)
  return (
    <group position={[item.x * M, 0, item.y * M]} rotation={[0, Math.atan2(fx, fy), 0]}>
      <Model f={item} p={palette} lights={lights} />
    </group>
  )
}
