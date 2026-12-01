// Painted sprites for the river swim (1 Dec 2026), made from the game's character art.
// Each entry says how the sheet is laid out: number of frames side by side, one frame's size in pixels,
// and the anchor point (ax, ay) that sits on the water line (for the jump: under the boots).
// The pictures themselves come from art.ts. Crocodile and wreck are still drawn in code.
import type { CharacterId, RegionId } from '@riverbound/shared';
import { riverArt, riverPlates, swimArt } from '../../assets/art.ts';
import type { RiverPlate, RiverTextures, Sprite, SwimSprites } from './draw.ts';

type Layout = Omit<Sprite, 'img'>;

const LAYOUT = {
  alexSwim: { frames: 2, w: 389, h: 420, ax: 0.489, ay: 0.688 },
  finnSwim: { frames: 2, w: 385, h: 420, ax: 0.477, ay: 0.729 },
  alexJump: { frames: 1, w: 331, h: 520, ax: 0.495, ay: 1.0 },
  finnJump: { frames: 1, w: 375, h: 520, ax: 0.483, ay: 1.0 },
  alexDive: { frames: 1, w: 253, h: 300, ax: 0.489, ay: 0.657 },
  finnDive: { frames: 1, w: 389, h: 300, ax: 0.471, ay: 0.51 },
  alexBoat: { frames: 2, w: 584, h: 560, ax: 0.488, ay: 0.84 },
  finnBoat: { frames: 1, w: 547, h: 560, ax: 0.496, ay: 0.84 },
  rock: { frames: 1, w: 560, h: 296, ax: 0.5, ay: 0.784 },
  log: { frames: 1, w: 640, h: 163, ax: 0.5, ay: 0.798 },
  branch: { frames: 1, w: 640, h: 242, ax: 0.5, ay: 0.97 },
  whirlpool: { frames: 1, w: 640, h: 308, ax: 0.5, ay: 0.5 },
} as const satisfies Record<keyof typeof swimArt, Layout>;

function load(key: keyof typeof swimArt): Sprite {
  const img = new Image();
  img.decoding = 'async';
  img.src = swimArt[key];
  return { img, ...LAYOUT[key] };
}

function image(src: string): HTMLImageElement {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  return img;
}

/** Painted water, bank and jungle-wall textures for a region (cut from that region's painting). */
export function loadRiverTextures(regionId: RegionId): RiverTextures {
  const t = riverArt[regionId];
  return { water: image(t.water), ground: image(t.ground), wallLeft: image(t.wallLeft), wallRight: image(t.wallRight) };
}

/** The background plate and water from the region's gameplay video (2 Dec 2026). */
export function loadRiverPlate(regionId: RegionId): RiverPlate {
  const p = riverPlates[regionId];
  return { img: image(p.plate), water: image(p.water), horizon: p.horizon, flow: p.flow };
}

/** Starts loading the sprites for this explorer. Until a picture has loaded, the code drawing is used. */
export function loadSwimSprites(character: CharacterId): SwimSprites {
  const alex = character === 'female';
  return {
    swim: load(alex ? 'alexSwim' : 'finnSwim'),
    jump: load(alex ? 'alexJump' : 'finnJump'),
    dive: load(alex ? 'alexDive' : 'finnDive'),
    boat: load(alex ? 'alexBoat' : 'finnBoat'),
    rock: load('rock'),
    log: load('log'),
    branch: load('branch'),
    whirlpool: load('whirlpool'),
  };
}
