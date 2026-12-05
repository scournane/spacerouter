// Where each visual sits on screen, and which visuals each section shows. Nothing moves with
// scroll: objects keep their place and only crossfade between sections. Shared by the 3D layer
// (Scene.tsx) and the Earth link overlay, so the SVG path starts at the 3D ship.

// x, y: centre as a fraction of the viewport. s: size as a fraction of the viewport height on
// wide screens, of its width on narrow ones.
export type Place = { x: number; y: number; s: number }
export type Item = 'mars' | 'craft' | 'smallMars' | 'smallCraft' | 'earth'

export const NARROW = 900

export const PLACES: Record<'wide' | 'narrow', Record<Item, Place>> = {
  wide: {
    mars: { x: 0.71, y: 0.52, s: 0.84 },
    craft: { x: 0.72, y: 0.5, s: 0.66 },
    smallMars: { x: 0.45, y: 0.74, s: 0.2 },
    smallCraft: { x: 0.51, y: 0.56, s: 0.13 },
    earth: { x: 0.87, y: 0.27, s: 0.17 },
  },
  narrow: {
    mars: { x: 0.5, y: 0.27, s: 0.95 },
    craft: { x: 0.5, y: 0.25, s: 0.9 },
    smallMars: { x: 0.16, y: 0.52, s: 0.26 },
    smallCraft: { x: 0.24, y: 0.4, s: 0.22 },
    earth: { x: 0.8, y: 0.12, s: 0.22 },
  },
}

export const placeFor = (item: Item, vw: number, vh: number) => {
  const narrow = vw < NARROW
  const p = PLACES[narrow ? 'narrow' : 'wide'][item]
  return { x: p.x * vw, y: p.y * vh, size: p.s * (narrow ? vw : vh) }
}

// Opacity of each 3D visual per section ([data-scene] on the section).
export type Mix = { mars: number; craft: number; small: number; stars: number }
export const SCENES: Record<string, Mix> = {
  hero: { mars: 1, craft: 0, small: 0, stars: 1 },
  how: { mars: 0, craft: 1, small: 0, stars: 0 },
  earth: { mars: 0, craft: 0, small: 1, stars: 0.7 },
  routing: { mars: 0, craft: 0, small: 0, stars: 0 },
  footage: { mars: 0, craft: 0, small: 0, stars: 0 },
  closing: { mars: 0, craft: 0, small: 0, stars: 0 },
}
