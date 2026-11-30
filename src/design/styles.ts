export type FloorType = 'wood' | 'tile' | 'concrete'

export type StyleId = 'nordic' | 'modern' | 'japandi' | 'industrial'

export interface StylePalette {
  wall: string
  floor: string
  /** Main upholstery (sofa, bed cover). */
  fabric: string
  /** Secondary fabric: cushions, rug. */
  accent: string
  rug: string
  /** Furniture wood or body colour. */
  wood: string
  /** Legs, frames, lamp stems. */
  metal: string
  plant: string
}

export interface Style {
  id: StyleId
  name: string
  description: string
  palette: StylePalette
  floorType: FloorType
  /** Furniture tweaks: low Japanese-style furniture, chunky frames... */
  lowFurniture: boolean
  /** How many plants to try to place per room. */
  plants: number
}

export const STYLES: Style[] = [
  {
    id: 'nordic',
    name: '北欧ナチュラル',
    description: '明るい木と白、やわらかいグレーのファブリック',
    palette: {
      wall: '#f6f3ee',
      floor: '#d9b98f',
      fabric: '#b9bcbf',
      accent: '#e3c26f',
      rug: '#ece6da',
      wood: '#d8b384',
      metal: '#2f2f2f',
      plant: '#5f8a55',
    },
    floorType: 'wood',
    lowFurniture: false,
    plants: 2,
  },
  {
    id: 'modern',
    name: 'モダン',
    description: 'モノトーンにネイビーの差し色、シャープな印象',
    palette: {
      wall: '#f1f1f0',
      floor: '#b3aea7',
      fabric: '#3c4250',
      accent: '#2b4c7e',
      rug: '#d4d4d2',
      wood: '#2d2b2a',
      metal: '#c9c9c9',
      plant: '#47704a',
    },
    floorType: 'tile',
    lowFurniture: false,
    plants: 1,
  },
  {
    id: 'japandi',
    name: '和モダン',
    description: '低い家具と生成り、落ち着いた木の色',
    palette: {
      wall: '#efe8dc',
      floor: '#b89a74',
      fabric: '#d8cdb8',
      accent: '#7c8a62',
      rug: '#cbbd9c',
      wood: '#7a5a3e',
      metal: '#3a3430',
      plant: '#55734a',
    },
    floorType: 'wood',
    lowFurniture: true,
    plants: 1,
  },
  {
    id: 'industrial',
    name: 'インダストリアル',
    description: 'コンクリート調の床、ブラウンレザーと黒いアイアン',
    palette: {
      wall: '#e4e0da',
      floor: '#7c7975',
      fabric: '#7b4a2d',
      accent: '#c08b46',
      rug: '#5b5e63',
      wood: '#6b4b33',
      metal: '#1f1f1f',
      plant: '#4f7244',
    },
    floorType: 'concrete',
    lowFurniture: false,
    plants: 2,
  },
]

export const styleById = (id: StyleId): Style => STYLES.find((s) => s.id === id)!
