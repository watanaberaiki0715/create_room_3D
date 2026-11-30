import * as THREE from 'three'
import { mulberry32 } from '../design/layout'

/**
 * Procedural textures drawn on a canvas, so the app needs no image assets or network.
 * Textures are greyscale-ish detail multiplied with the material colour, and cached.
 */

import type { FloorType } from '../design/styles'

const cache = new Map<string, THREE.CanvasTexture>()

const make = (key: string, size: number, metres: number, draw: (g: CanvasRenderingContext2D, px: number) => void) => {
  const hit = cache.get(key)
  if (hit) return hit
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')!
  draw(g, size / metres)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  // Floor UVs are in metres, so one texture tile covers `metres` x `metres`.
  tex.repeat.set(1 / metres, 1 / metres)
  cache.set(key, tex)
  return tex
}

const shade = (v: number) => {
  const c = Math.max(0, Math.min(255, Math.round(v)))
  return `rgb(${c},${c},${c})`
}

const noise = (g: CanvasRenderingContext2D, size: number, amount: number, seed: number, dot = 1) => {
  const rand = mulberry32(seed)
  for (let i = 0; i < (size * size) / (dot * dot * 2); i++) {
    g.fillStyle = `rgba(${rand() > 0.5 ? '255,255,255' : '0,0,0'},${rand() * amount})`
    g.fillRect(rand() * size, rand() * size, dot, dot)
  }
}

/** Plank flooring: 15 cm x 120 cm boards, staggered, with grain. */
const wood = () =>
  make('wood', 1024, 2.4, (g, px) => {
    const rand = mulberry32(11)
    const plankW = 0.15 * px
    const plankL = 1.2 * px
    g.fillStyle = shade(225)
    g.fillRect(0, 0, 1024, 1024)
    for (let row = 0; row * plankW < 1024; row++) {
      const offset = (rand() * plankL) | 0
      for (let x = -offset; x < 1024; x += plankL) {
        const tone = 220 + rand() * 25
        g.fillStyle = shade(tone)
        g.fillRect(x, row * plankW, plankL, plankW)
        // Grain lines
        for (let k = 0; k < 7; k++) {
          g.strokeStyle = `rgba(0,0,0,${0.03 + rand() * 0.05})`
          g.lineWidth = 1 + rand() * 1.5
          const y = row * plankW + rand() * plankW
          g.beginPath()
          g.moveTo(x, y)
          g.bezierCurveTo(x + plankL / 3, y + (rand() - 0.5) * 6, x + (2 * plankL) / 3, y + (rand() - 0.5) * 6, x + plankL, y)
          g.stroke()
        }
        g.strokeStyle = 'rgba(0,0,0,0.25)'
        g.lineWidth = 1.5
        g.strokeRect(x, row * plankW, plankL, plankW)
      }
    }
  })

/** 60 cm porcelain tiles with thin grout lines. */
const tile = () =>
  make('tile', 1024, 2.4, (g, px) => {
    const rand = mulberry32(5)
    const t = 0.6 * px
    for (let y = 0; y < 1024; y += t)
      for (let x = 0; x < 1024; x += t) {
        g.fillStyle = shade(228 + rand() * 18)
        g.fillRect(x, y, t, t)
      }
    noise(g, 1024, 0.05, 6, 2)
    g.strokeStyle = 'rgba(0,0,0,0.22)'
    g.lineWidth = 2
    for (let i = 0; i <= 1024; i += t) {
      g.beginPath()
      g.moveTo(i, 0)
      g.lineTo(i, 1024)
      g.moveTo(0, i)
      g.lineTo(1024, i)
      g.stroke()
    }
  })

export const floorTexture = (type: FloorType): THREE.CanvasTexture => {
  if (type === 'wood') return wood()
  if (type === 'tile') return tile()
  return concreteTexture()
}

/** Mottled polished concrete. */
const concreteTexture = () =>
  make('concrete2', 1024, 3, (g) => {
    const rand = mulberry32(9)
    g.fillStyle = shade(225)
    g.fillRect(0, 0, 1024, 1024)
    // Soft blotches
    for (let i = 0; i < 160; i++) {
      const x = rand() * 1024
      const y = rand() * 1024
      const r = 30 + rand() * 120
      const grad = g.createRadialGradient(x, y, 0, x, y, r)
      const dark = rand() > 0.5
      grad.addColorStop(0, `rgba(${dark ? '0,0,0' : '255,255,255'},${0.05 + rand() * 0.06})`)
      grad.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = grad
      g.fillRect(x - r, y - r, r * 2, r * 2)
    }
    noise(g, 1024, 0.12, 10, 2)
  })

/** Fine woven fabric for sofas, beds and cushions (UVs are 0-1 per box face). */
export const fabricTexture = (): THREE.CanvasTexture => {
  const tex = make('fabric', 256, 1, (g) => {
    g.fillStyle = shade(236)
    g.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 256; i += 4) {
      g.fillStyle = 'rgba(0,0,0,0.06)'
      g.fillRect(i, 0, 2, 256)
      g.fillStyle = 'rgba(0,0,0,0.04)'
      g.fillRect(0, i, 256, 2)
    }
    noise(g, 256, 0.08, 3)
  })
  tex.repeat.set(3, 3)
  return tex
}

/** Rug with a border and a soft pile. */
export const rugTexture = (): THREE.CanvasTexture => {
  const tex = make('rug', 512, 1, (g) => {
    g.fillStyle = shade(240)
    g.fillRect(0, 0, 512, 512)
    g.strokeStyle = 'rgba(0,0,0,0.18)'
    g.lineWidth = 10
    g.strokeRect(28, 28, 456, 456)
    g.lineWidth = 3
    g.strokeRect(52, 52, 408, 408)
    noise(g, 512, 0.1, 4, 2)
  })
  tex.repeat.set(1, 1)
  return tex
}

/** Subtle grain for wooden furniture. */
export const woodGrainTexture = (): THREE.CanvasTexture => {
  const tex = make('woodgrain', 256, 1, (g) => {
    const rand = mulberry32(21)
    g.fillStyle = shade(238)
    g.fillRect(0, 0, 256, 256)
    for (let k = 0; k < 40; k++) {
      g.strokeStyle = `rgba(0,0,0,${0.03 + rand() * 0.06})`
      g.lineWidth = 1 + rand() * 2
      const y = rand() * 256
      g.beginPath()
      g.moveTo(0, y)
      g.bezierCurveTo(85, y + (rand() - 0.5) * 10, 170, y + (rand() - 0.5) * 10, 256, y)
      g.stroke()
    }
  })
  tex.repeat.set(1, 1)
  return tex
}
