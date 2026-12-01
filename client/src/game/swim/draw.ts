// River swim drawing (1 Dec 2026): paints the swim on a <canvas> every frame.
// A simple 3D-looking view: the camera sits just behind and above the explorer, the river runs to the
// horizon, and everything is placed with a perspective projection (further away = smaller and higher).
// The region's painting fills the sky; the river, banks, obstacles and the explorer are drawn in the
// game's painted palette. Looks only: nothing here changes the game.
import type { Obstacle, SwimConfig, SwimState } from './engine.ts';
import { VIEW_AHEAD } from './engine.ts';

/**
 * A painted sprite sheet: frames side by side, each w x h pixels. (ax, ay) is the point that sits on
 * the water (or the feet for the jump), as a fraction of one frame.
 */
export type Sprite = { img: HTMLImageElement; frames: number; w: number; h: number; ax: number; ay: number };
export type SwimSprites = Partial<Record<'swim' | 'jump' | 'dive' | 'boat' | 'rock' | 'log' | 'branch' | 'whirlpool', Sprite>>;

export type RiverTextures = { water: HTMLImageElement; ground: HTMLImageElement; wallLeft: HTMLImageElement; wallRight: HTMLImageElement };

/**
 * "Video look" (2 Dec 2026): a painted background plate cut from the region's gameplay video (sky, banks,
 * cliffs or the rescue dock, fading out into the water at the bottom) and a seamless water texture cut
 * from the same video. horizon = where the water meets the land, as a fraction of the plate's height.
 * flow = how fast the water texture streams past (1 = normal; the gorge rushes).
 */
export type RiverPlate = { img: HTMLImageElement; water: HTMLImageElement; horizon: number; flow: number };

export type SwimLook = {
  /** Painted sprites (1 Dec 2026). Anything missing or not loaded yet is drawn in code instead. */
  sprites?: SwimSprites;
  /** Painted textures cut from the region's painting: water, bank ground and two jungle walls. */
  textures?: RiverTextures;
  /** Background plate and water from the region's gameplay video (preferred when loaded). */
  plate?: RiverPlate;
  backdrop: HTMLImageElement | null;
  /** Water colours, far and near. */
  waterFar: string;
  waterNear: string;
  bank: string;
  bankDark: string;
  /** What lines the banks. */
  banks: 'jungle' | 'reeds' | 'rocks';
  fog: number; // 0-1
  rain: 'none' | 'rain' | 'storm';
  /** Swimmer details. */
  hair: 'long' | 'short';
  lifeJacket: boolean;
  /** Final crossing: the whole crew in the boat instead of swimming. */
  boat: boolean;
  /** Where the sun sits across the screen (0-1), for the glitter on the water; null = no sun (fog). */
  sunX?: number | null;
  /** The region's light: a soft colour wash over the scene. */
  grade?: string;
  /** Landmarks along this stretch of river, matching the region's story. */
  landmarks?: 'jetty' | 'lanterns' | 'bridge' | 'dock';
};

const LANE_WIDTH = 2.4; // metres
const RIVER_HALF = 5.6;
const CAM_BACK = 6;
const CAM_HEIGHT = 3.1;

type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string };

export type SwimRenderer = {
  draw: (state: SwimState, config: SwimConfig) => void;
  splash: (big: boolean) => void;
  resize: () => void;
};

/** Pseudo-random but stable number for a whole number (used to scatter ripples and plants). */
function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function createSwimRenderer(canvas: HTMLCanvasElement, look: SwimLook): SwimRenderer {
  const ctxOrNull = canvas.getContext('2d');
  if (!ctxOrNull) throw new Error('Canvas is not available');
  const ctx: CanvasRenderingContext2D = ctxOrNull;
  let W = 0;
  let H = 0;
  let horizon = 0;
  let focal = 0;
  let particles: Particle[] = [];
  let shake = 0;
  let lastTime = 0;
  let flash = 0;
  /** True while the video plate is drawn: the water is open from edge to edge (no channel banks). */
  let openWater = false;

  const resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    W = Math.max(1, rect.width);
    H = Math.max(1, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    horizon = H * 0.36;
    focal = Math.min(H * 0.86, W * 0.95);
  };
  resize();

  /** World (x across, y up, z ahead of the explorer, metres) to screen. */
  const project = (x: number, y: number, z: number) => {
    const depth = Math.max(0.3, z + CAM_BACK);
    const s = focal / depth;
    return { x: W / 2 + x * s, y: horizon + (CAM_HEIGHT - y) * s, s };
  };

  const laneX = (lane: number) => (lane - 1) * LANE_WIDTH;

  const ready = (sp: Sprite | undefined): sp is Sprite => !!sp && sp.img.complete && sp.img.naturalWidth > 0;
  const loaded = (img: HTMLImageElement | undefined): img is HTMLImageElement => !!img && img.complete && img.naturalWidth > 0;

  // Textures are copied 2 x 2 onto a small canvas once, so a row can be read across the seam.
  const tiles = new Map<HTMLImageElement, HTMLCanvasElement>();
  function tiled(img: HTMLImageElement): HTMLCanvasElement {
    const have = tiles.get(img);
    if (have) return have;
    const c = document.createElement('canvas');
    c.width = img.naturalWidth * 2;
    c.height = img.naturalHeight * 2;
    const t = c.getContext('2d');
    if (t) for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) t.drawImage(img, x * img.naturalWidth, y * img.naturalHeight);
    tiles.set(img, c);
    return c;
  }
  const mod = (a: number, n: number) => ((a % n) + n) % n;

  /**
   * Water and banks drawn row by row in perspective ("Mode 7"): each screen row is one slice of the
   * ground at its distance, cut from a painted texture, so the river and banks really rush towards you.
   */
  function drawTexturedGround(state: SwimState, tex: RiverTextures): boolean {
    if (!loaded(tex.water) || !loaded(tex.ground)) return false;
    const water = tiled(tex.water);
    const ground = tiled(tex.ground);
    const wW = tex.water.naturalWidth;
    const wH = tex.water.naturalHeight;
    const gW = tex.ground.naturalWidth;
    const gH = tex.ground.naturalHeight;
    const waterPpm = wW / 12; // the water picture covers 12 m across
    const groundPpm = gW / 14;
    const flow = state.time * 1.4; // the current: the water moves a little faster than you swim
    const step = 2;
    for (let y = Math.ceil(horizon) + 1; y < H + step; y += step) {
      const dy = y - horizon;
      const depth = (CAM_HEIGHT * focal) / dy;
      const z = depth - CAM_BACK;
      if (z > VIEW_AHEAD + 40) continue;
      const s = focal / depth;
      const zw = z + state.distance;
      const xl = riverEdge(-1, zw);
      const xr = riverEdge(1, zw);
      const sxL = W / 2 + xl * s;
      const sxR = W / 2 + xr * s;
      // how many metres of river this row covers (near rows cover less), so the texture does not shimmer
      const metres = (step * CAM_HEIGHT * focal) / (dy * dy);
      const wv = mod((zw + flow) * waterPpm, wH);
      const wh = Math.min(wH, Math.max(1, metres * waterPpm));
      ctx.drawImage(water, mod(xl * waterPpm, wW), wv, Math.min(wW * 2 - 1, (xr - xl) * waterPpm), wh, sxL, y, sxR - sxL, step + 0.6);
      const gv = mod(zw * groundPpm, gH);
      const gh = Math.min(gH, Math.max(1, metres * groundPpm));
      if (sxL > 0) {
        const span = Math.min(gW * 2 - 1, (sxL / s) * groundPpm);
        ctx.drawImage(ground, mod((xl - sxL / s) * groundPpm, gW), gv, span, gh, 0, y, sxL + 0.5, step + 0.6);
      }
      if (sxR < W) {
        const span = Math.min(gW * 2 - 1, ((W - sxR) / s) * groundPpm);
        ctx.drawImage(ground, mod(xr * groundPpm, gW), gv, span, gh, sxR - 0.5, y, W - sxR + 0.5, step + 0.6);
      }
    }
    return true;
  }

  /** Walls of painted jungle (cut from the region's painting) standing along both banks. */
  function drawJungleWalls(state: SwimState, tex: RiverTextures) {
    if (!loaded(tex.wallLeft) || !loaded(tex.wallRight)) return;
    const spacing = 4.2;
    const far = VIEW_AHEAD + 30;
    const first = Math.floor(state.distance / spacing);
    for (let row = first + Math.ceil(far / spacing); row >= first - 1; row--) {
      const zw = row * spacing;
      const z = zw - state.distance;
      if (z < -1.5) continue;
      const fade = Math.min(1, (z + 1.5) / 3, (far - z) / 12);
      if (fade <= 0) continue;
      for (const side of [-1, 1] as const) {
        const img = side < 0 ? tex.wallLeft : tex.wallRight;
        const r = hash(row * 2 + (side > 0 ? 1 : 0));
        const heightM = 7 + r * 3;
        const widthM = (heightM * img.naturalWidth) / img.naturalHeight;
        const edge = riverEdge(side, zw) + side * (0.3 + r * 0.8);
        const inner = project(edge, 0, z);
        const outerX = W / 2 + (edge + side * widthM) * inner.s;
        const top = inner.y - heightM * inner.s;
        ctx.globalAlpha = fade;
        if (side < 0) ctx.drawImage(img, outerX, top, inner.x - outerX, inner.y - top);
        else ctx.drawImage(img, inner.x, top, outerX - inner.x, inner.y - top);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** The river's outline at the current moment, for clipping reflections to the water. */
  function riverPath(state: SwimState) {
    const far = VIEW_AHEAD + 30;
    const steps = 36;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const z = far - (far + CAM_BACK - 0.5) * (i / steps);
      const p = project(riverEdge(-1, z + state.distance), 0, z);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let i = steps; i >= 0; i--) {
      const z = far - (far + CAM_BACK - 0.5) * (i / steps);
      const p = project(riverEdge(1, z + state.distance), 0, z);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
  }

  /** The jungle walls mirrored in the water near the banks, gently wobbling. */
  function drawReflections(state: SwimState, tex: RiverTextures) {
    if (!loaded(tex.wallLeft) || !loaded(tex.wallRight)) return;
    ctx.save();
    riverPath(state);
    ctx.clip();
    const spacing = 4.2;
    const far = VIEW_AHEAD + 30;
    const first = Math.floor(state.distance / spacing);
    for (let row = first + Math.ceil(far / spacing); row >= first - 1; row--) {
      const zw = row * spacing;
      const z = zw - state.distance;
      if (z < -1.5) continue;
      const fade = Math.min(1, (z + 1.5) / 3, (far - z) / 12);
      if (fade <= 0) continue;
      for (const side of [-1, 1] as const) {
        const img = side < 0 ? tex.wallLeft : tex.wallRight;
        const r = hash(row * 2 + (side > 0 ? 1 : 0));
        const heightM = 7 + r * 3;
        const widthM = (heightM * img.naturalWidth) / img.naturalHeight;
        const edge = riverEdge(side, zw) + side * (0.3 + r * 0.8);
        const inner = project(edge, 0, z);
        const outerX = W / 2 + (edge + side * widthM) * inner.s;
        const h = heightM * inner.s;
        const wobble = Math.sin(state.time * 2 + row) * inner.s * 0.06;
        ctx.globalAlpha = fade * 0.28;
        ctx.save();
        ctx.translate(wobble, inner.y);
        ctx.scale(1, -0.55); // upside down and squashed, like a reflection on moving water
        if (side < 0) ctx.drawImage(img, outerX, -h, inner.x - outerX, h);
        else ctx.drawImage(img, inner.x, -h, outerX - inner.x, h);
        ctx.restore();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /** Sparkles of sunlight on the water, in a column under the sun. */
  function drawGlitter(state: SwimState) {
    if (look.sunX === null || look.sunX === undefined) return;
    const cx = look.sunX * W;
    ctx.fillStyle = 'rgb(255 248 220)';
    for (let i = 0; i < 70; i++) {
      const row = Math.floor(state.distance / 1.5) + i;
      const z = row * 1.5 - state.distance;
      if (z < 0.5) continue;
      const depth = z + CAM_BACK;
      const y = horizon + (CAM_HEIGHT * focal) / depth;
      if (y > H) continue;
      const spread = (y - horizon) * 0.9 + 10;
      const x = cx + (hash(row) - 0.5) * spread;
      const edgeL = openWater ? 0 : W / 2 + riverEdge(-1, row * 1.5) * (focal / depth);
      const edgeR = openWater ? W : W / 2 + riverEdge(1, row * 1.5) * (focal / depth);
      if (x < edgeL || x > edgeR) continue;
      const twinkle = Math.max(0, Math.sin(state.time * 6 + row * 1.7));
      const size = (1 + (y - horizon) / H * 4) * twinkle;
      if (size < 0.4) continue;
      ctx.globalAlpha = 0.35 + 0.5 * twinkle;
      ctx.fillRect(x - size * 2, y - 0.5, size * 4, 1.2);
      ctx.fillRect(x - 0.6, y - size, 1.2, size * 2);
    }
    ctx.globalAlpha = 1;
  }

  /** Landmarks along the river, matching each region's painting and story. */
  function drawLandmarks(state: SwimState, config: SwimConfig) {
    const kind = look.landmarks;
    if (!kind) return;
    const far = VIEW_AHEAD + 30;
    if (kind === 'lanterns') {
      // Reed Marsh: lantern posts on alternating banks, glowing through the fog.
      const spacing = 26;
      const first = Math.floor(state.distance / spacing);
      for (let row = first + Math.ceil(far / spacing); row >= first; row--) {
        const zw = row * spacing + 10;
        const z = zw - state.distance;
        if (z < -1 || z > far) continue;
        const side = row % 2 === 0 ? -1 : 1;
        const base = project(riverEdge(side, zw) + side * 0.6, 0, z);
        const top = project(riverEdge(side, zw) + side * 0.6, 3.4, z);
        const arm = project(riverEdge(side, zw) - side * 0.4, 3.2, z);
        const s = base.s;
        const fade = Math.min(1, (far - z) / 15, (z + 1) / 3);
        ctx.globalAlpha = fade;
        ctx.strokeStyle = '#3b2b1c';
        ctx.lineWidth = Math.max(1.5, s * 0.16);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.lineTo(top.x, top.y);
        ctx.lineTo(arm.x, arm.y);
        ctx.stroke();
        const flicker = 0.85 + Math.sin(state.time * 9 + row) * 0.08 + Math.sin(state.time * 23 + row) * 0.05;
        const glow = ctx.createRadialGradient(arm.x, arm.y + s * 0.35, 0, arm.x, arm.y + s * 0.35, s * 1.6);
        glow.addColorStop(0, `rgb(255 214 120 / ${0.75 * flicker})`);
        glow.addColorStop(1, 'rgb(255 190 90 / 0%)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(arm.x, arm.y + s * 0.35, s * 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffd98a';
        ctx.fillRect(arm.x - s * 0.12, arm.y + s * 0.15, s * 0.24, s * 0.36);
        // its light on the water
        const pool = ctx.createRadialGradient(arm.x, base.y, 0, arm.x, base.y, s * 1.4);
        pool.addColorStop(0, `rgb(255 214 120 / ${0.35 * flicker})`);
        pool.addColorStop(1, 'rgb(255 214 120 / 0%)');
        ctx.fillStyle = pool;
        ctx.beginPath();
        ctx.ellipse(arm.x, base.y, s * 1.4, s * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === 'jetty') {
      // Shallow Bend: old jetty posts and a broken plank at the river's edge.
      const spacing = 32;
      const first = Math.floor(state.distance / spacing);
      for (let row = first + Math.ceil(far / spacing); row >= first; row--) {
        const zw = row * spacing + 14;
        const z = zw - state.distance;
        if (z < -1 || z > far) continue;
        const side = row % 2 === 0 ? -1 : 1;
        const fade = Math.min(1, (far - z) / 15, (z + 1) / 3);
        ctx.globalAlpha = fade;
        for (let k = 0; k < 3; k++) {
          const x = riverEdge(side, zw) - side * (0.2 + k * 0.9);
          const b = project(x, 0, z + k * 0.4);
          const t = project(x, 1.1 - k * 0.15, z + k * 0.4);
          ctx.fillStyle = '#5a3f28';
          ctx.fillRect(b.x - b.s * 0.14, t.y, b.s * 0.28, b.y - t.y);
          ctx.fillStyle = 'rgb(255 255 255 / 15%)';
          ctx.fillRect(b.x - b.s * 0.14, t.y, b.s * 0.07, b.y - t.y);
          ctx.strokeStyle = 'rgb(240 250 246 / 60%)';
          ctx.lineWidth = Math.max(1, b.s * 0.04);
          ctx.beginPath();
          ctx.ellipse(b.x, b.y, b.s * 0.3, b.s * 0.08, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        const a = project(riverEdge(side, zw) - side * 0.1, 0.9, z);
        const c = project(riverEdge(side, zw) - side * 1.9, 0.6, z + 0.8);
        ctx.strokeStyle = '#7a5a3a';
        ctx.lineWidth = Math.max(2, a.s * 0.18);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(c.x, c.y);
        ctx.stroke();
      }
    } else if (kind === 'bridge') {
      // Rapid Gorge: the rope bridge hanging high over the river, twice on the way.
      for (const at of [0.42, 0.74]) {
        const zw = config.length * at;
        const z = zw - state.distance;
        if (z < -2 || z > far) continue;
        const fade = Math.min(1, (far - z) / 15, (z + 2) / 3);
        ctx.globalAlpha = fade;
        const l = riverEdge(-1, zw) - 1.2;
        const r = riverEdge(1, zw) + 1.2;
        const sag = (t: number) => 6.2 - Math.sin(Math.PI * t) * 1.2;
        ctx.strokeStyle = '#4a3a28';
        ctx.lineWidth = Math.max(1, project(0, 6, z).s * 0.05);
        for (const dz of [0, 1.2]) {
          ctx.beginPath();
          for (let i = 0; i <= 20; i++) {
            const t = i / 20;
            const p = project(l + (r - l) * t, sag(t) + 0.9, z + dz);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.stroke();
        }
        // planks
        for (let i = 0; i <= 26; i++) {
          const t = i / 26;
          const a = project(l + (r - l) * t, sag(t), z);
          const b = project(l + (r - l) * t, sag(t), z + 1.2);
          ctx.strokeStyle = i % 5 === 3 ? '#3a2a1c' : '#8a6a44';
          ctx.lineWidth = Math.max(1.5, a.s * 0.16);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        // posts on each cliff
        for (const x of [l, r]) {
          const b = project(x, 4.6, z);
          const t = project(x, 7.6, z);
          ctx.strokeStyle = '#3a2a1c';
          ctx.lineWidth = Math.max(2, b.s * 0.25);
          ctx.beginPath();
          ctx.moveTo(b.x, b.y);
          ctx.lineTo(t.x, t.y);
          ctx.stroke();
        }
      }
    } else if (kind === 'dock') {
      // Final crossing: the rescue dock and its lighthouse waiting at the river mouth.
      const z = Math.min(far + 20, config.length - state.distance + 30);
      const base = project(1.2, 0, z);
      const s = base.s;
      ctx.globalAlpha = Math.min(1, 0.6 + state.distance / config.length);
      ctx.fillStyle = '#5a4030';
      ctx.fillRect(base.x - s * 4, base.y - s * 0.6, s * 8, s * 0.3);
      for (let i = 0; i < 6; i++) ctx.fillRect(base.x - s * 3.8 + i * s * 1.5, base.y - s * 0.4, s * 0.2, s * 0.5);
      // lighthouse
      const lx = base.x + s * 3;
      ctx.fillStyle = '#efe6d2';
      ctx.beginPath();
      ctx.moveTo(lx - s * 0.6, base.y - s * 0.6);
      ctx.lineTo(lx - s * 0.35, base.y - s * 4.6);
      ctx.lineTo(lx + s * 0.35, base.y - s * 4.6);
      ctx.lineTo(lx + s * 0.6, base.y - s * 0.6);
      ctx.fill();
      ctx.fillStyle = '#c4553f';
      ctx.fillRect(lx - s * 0.5, base.y - s * 2.2, s * 1.0, s * 0.5);
      const beam = 0.6 + 0.4 * Math.sin(state.time * 2);
      const glow = ctx.createRadialGradient(lx, base.y - s * 4.9, 0, lx, base.y - s * 4.9, s * 2.5);
      glow.addColorStop(0, `rgb(255 236 170 / ${beam})`);
      glow.addColorStop(1, 'rgb(255 236 170 / 0%)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lx, base.y - s * 4.9, s * 2.5, 0, Math.PI * 2);
      ctx.fill();
      // flag on the dock
      const fx = base.x - s * 3.4;
      ctx.strokeStyle = '#3a2a1c';
      ctx.lineWidth = Math.max(1, s * 0.08);
      ctx.beginPath();
      ctx.moveTo(fx, base.y - s * 0.6);
      ctx.lineTo(fx, base.y - s * 2.8);
      ctx.stroke();
      ctx.fillStyle = '#f2bd52';
      ctx.beginPath();
      ctx.moveTo(fx, base.y - s * 2.8);
      for (let i = 0; i <= 6; i++) ctx.lineTo(fx + (i / 6) * s * 1.2, base.y - s * 2.7 + Math.sin(state.time * 5 + i) * s * 0.08);
      ctx.lineTo(fx, base.y - s * 2.2);
      ctx.fill();
      // birds over the sea
      ctx.strokeStyle = 'rgb(60 50 40 / 70%)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 5; i++) {
        const bx = ((hash(i) * W + state.time * (18 + i * 4)) % (W + 60)) - 30;
        const by = horizon * (0.25 + hash(i + 9) * 0.4) + Math.sin(state.time * 2 + i) * 6;
        const wing = 6 + Math.sin(state.time * 8 + i) * 3;
        ctx.beginPath();
        ctx.moveTo(bx - 8, by - wing * 0.4);
        ctx.quadraticCurveTo(bx - 3, by - wing, bx, by);
        ctx.quadraticCurveTo(bx + 3, by - wing, bx + 8, by - wing * 0.4);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Open water from the video, drawn row by row in perspective from edge to edge of the screen, so it
   * streams towards the camera like the river in the gameplay video.
   */
  function drawPlateWater(state: SwimState, plate: RiverPlate) {
    const water = tiled(plate.water);
    const wW = plate.water.naturalWidth;
    const wH = plate.water.naturalHeight;
    const ppm = wW / 16; // the water picture covers 16 m across
    const flow = state.time * 1.4 * plate.flow;
    const step = 2;
    for (let y = Math.ceil(horizon); y < H + step; y += step) {
      const dy = Math.max(0.5, y - horizon);
      const depth = (CAM_HEIGHT * focal) / dy;
      const s = focal / depth;
      const zw = depth - CAM_BACK + state.distance;
      const metres = (step * CAM_HEIGHT * focal) / (dy * dy);
      const v = mod((zw + flow) * ppm, wH);
      const vh = Math.min(wH, Math.max(1, metres * ppm));
      // Across the whole screen: repeat the texture as many times as this row needs.
      const leftM = -(W / 2 + 40) / s;
      const rightM = (W / 2 + 40) / s;
      let m = leftM;
      while (m < rightM) {
        const u = mod(m * ppm, wW);
        const spanM = Math.min(rightM - m, (wW - u) / ppm);
        const x0 = W / 2 + m * s;
        const x1 = W / 2 + (m + spanM) * s;
        ctx.drawImage(water, u, v, Math.max(1, spanM * ppm), vh, x0, y, x1 - x0 + 0.6, step + 0.6);
        m += spanM;
      }
    }
  }

  /** The background plate, placed so its horizon sits on the game's horizon and it covers the width. */
  function drawPlate(plate: RiverPlate) {
    const img = plate.img;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    // the plate image is cut just below its horizon; its horizon row is at plate.horizon of the FULL frame
    const fullH = iw * (9 / 16);
    const horizonRow = plate.horizon * fullH;
    const sc = Math.max(W / iw, (horizon + 2) / horizonRow);
    const x = (W - iw * sc) / 2;
    const y = horizon - horizonRow * sc;
    ctx.drawImage(img, x, y, iw * sc, ih * sc);
  }

  /** Region light and a soft vignette, so each stretch has its own mood and the edges fall away. */
  function drawGrade() {
    if (look.grade) {
      ctx.fillStyle = look.grade;
      ctx.fillRect(0, 0, W, H);
    }
    const v = ctx.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.35, W / 2, H * 0.55, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgb(0 0 0 / 0%)');
    v.addColorStop(1, 'rgb(5 20 22 / 45%)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }

  /** Haze over the far river and banks, so distance looks like distance. */
  function drawDepthHaze() {
    // Soft on both sides of the horizon, so there is never a hard line.
    const top = horizon - H * 0.12;
    const g = ctx.createLinearGradient(0, top, 0, horizon + H * 0.3);
    g.addColorStop(0, 'rgb(214 235 225 / 0%)');
    g.addColorStop(0.28, `rgb(214 235 225 / ${0.35 + look.fog * 0.3})`);
    g.addColorStop(0.5, `rgb(214 235 225 / ${0.12 + look.fog * 0.2})`);
    g.addColorStop(1, 'rgb(214 235 225 / 0%)');
    ctx.fillStyle = g;
    ctx.fillRect(0, top, W, horizon + H * 0.3 - top);
  }

  /** Draws one frame of a sprite so its anchor lands on (x, y), heightPx tall. */
  function drawSprite(sp: Sprite, frame: number, x: number, y: number, heightPx: number, squash = 1) {
    const scale = heightPx / sp.h;
    const w = sp.w * scale;
    const h = sp.h * scale * squash;
    const f = ((frame % sp.frames) + sp.frames) % sp.frames;
    const srcW = sp.img.naturalWidth / sp.frames;
    const srcH = sp.img.naturalHeight;
    ctx.drawImage(sp.img, f * srcW, 0, srcW, srcH, x - sp.ax * w, y - sp.ay * h, w, h);
  }

  // ------------------------------------------------------------------ scene

  function drawSky() {
    const sky = horizon + H * 0.16; // runs under the banks, which fade in over it
    const img = look.backdrop;
    if (img && img.complete && img.naturalWidth > 0) {
      // Cover-crop the top part of the region's painting (the jungle and the light) into the sky.
      const srcH = img.naturalHeight * 0.5;
      const scale = Math.max(W / img.naturalWidth, sky / srcH);
      const sw = W / scale;
      const sh = sky / scale;
      const sx = (img.naturalWidth - sw) / 2;
      ctx.drawImage(img, sx, 0, sw, sh, 0, 0, W, sky);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, sky);
      g.addColorStop(0, '#0d3532');
      g.addColorStop(1, '#3d7a5a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, sky);
    }
    // Soft haze where the river meets the jungle (no hard edge).
    const haze = ctx.createLinearGradient(0, horizon - H * 0.14, 0, horizon + H * 0.1);
    haze.addColorStop(0, 'rgb(214 235 225 / 0%)');
    haze.addColorStop(0.55, `rgb(214 235 225 / ${0.18 + look.fog * 0.4})`);
    haze.addColorStop(1, 'rgb(214 235 225 / 0%)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, horizon - H * 0.14, W, H * 0.24);
  }

  function riverEdge(side: -1 | 1, z: number) {
    // The banks wiggle gently, so the river looks natural.
    return side * (RIVER_HALF + Math.sin(z * 0.09) * 0.5);
  }

  function drawBanksAndWater(state: SwimState) {
    const far = VIEW_AHEAD + 10;
    // Banks (whole lower area), then the river on top.
    const bankG = ctx.createLinearGradient(0, horizon, 0, H);
    bankG.addColorStop(0, `${look.bankDark}00`);
    bankG.addColorStop(0.18, look.bankDark);
    bankG.addColorStop(1, look.bank);
    ctx.fillStyle = bankG;
    ctx.fillRect(0, horizon, W, H - horizon);

    ctx.beginPath();
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const z = far - (far + CAM_BACK - 0.5) * (i / steps);
      const p = project(riverEdge(-1, z + state.distance), 0, z);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let i = steps; i >= 0; i--) {
      const z = far - (far + CAM_BACK - 0.5) * (i / steps);
      const p = project(riverEdge(1, z + state.distance), 0, z);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    const water = ctx.createLinearGradient(0, horizon, 0, H);
    water.addColorStop(0, look.waterFar);
    water.addColorStop(1, look.waterNear);
    ctx.fillStyle = water;
    ctx.fill();

    drawRiverLines(state, 1);
  }

  /** Foam along the banks, light ripples and the faint lane guides. strength 0-1. */
  function drawRiverLines(state: SwimState, strength: number) {
    const far = VIEW_AHEAD + 10;
    const steps = 40;
    // Foam along the banks (not on open water).
    for (const side of [-1, 1] as const) {
      if (openWater) break;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const z = far - (far + CAM_BACK - 0.5) * (i / steps);
        const p = project(riverEdge(side, z + state.distance) - side * 0.15, 0, z);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = 'rgb(230 245 238 / 55%)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Ripples: short curved light lines fixed to the river, so they rush past as you swim.
    const spacing = 2.2;
    const first = Math.floor(state.distance / spacing);
    for (let row = first + Math.ceil(far / spacing); row >= first - 3; row--) {
      const z = row * spacing - state.distance;
      if (z < -CAM_BACK + 0.8) continue;
      for (let k = 0; k < 3; k++) {
        const r = hash(row * 3 + k);
        const x = (r * 2 - 1) * (RIVER_HALF - 0.8);
        const p = project(x, 0, z);
        const len = (0.5 + hash(row * 7 + k) * 0.9) * p.s;
        const alpha = Math.min(0.55, 0.12 + (1 - z / far) * 0.45) * strength;
        ctx.strokeStyle = `rgb(235 250 245 / ${alpha})`;
        ctx.lineWidth = Math.max(1, p.s * 0.05);
        ctx.beginPath();
        ctx.moveTo(p.x - len / 2, p.y);
        ctx.quadraticCurveTo(p.x, p.y - p.s * 0.08, p.x + len / 2, p.y);
        ctx.stroke();
      }
    }

    // Lane guides: faint dashed foam between the lanes.
    for (const x of [-LANE_WIDTH / 2, LANE_WIDTH / 2]) {
      for (let row = first + Math.ceil(far / 3); row >= first - 2; row--) {
        const z0 = row * 3 - state.distance;
        if (z0 < -CAM_BACK + 1) continue;
        const a = project(x, 0, z0);
        const b = project(x, 0, z0 + 1.1);
        ctx.strokeStyle = `rgb(240 250 246 / ${Math.min(0.3, 0.06 + (1 - z0 / far) * 0.25) * Math.max(0.6, strength)})`;
        ctx.lineWidth = Math.max(1, a.s * 0.04);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  }

  function drawBankDetails(state: SwimState) {
    const far = VIEW_AHEAD + 10;
    const spacing = look.banks === 'reeds' ? 1.6 : 3.2;
    const first = Math.floor(state.distance / spacing);
    for (let row = first + Math.ceil(far / spacing); row >= first - 3; row--) {
      const z = row * spacing - state.distance;
      if (z < -CAM_BACK + 0.6) continue;
      for (const side of [-1, 1] as const) {
        const r = hash(row * 2 + (side > 0 ? 1 : 0));
        const x = riverEdge(side, row * spacing) + side * (0.6 + r * 2.2);
        const p = project(x, 0, z);
        const fade = Math.min(1, (far - z) / 20);
        ctx.globalAlpha = fade;
        if (look.banks === 'jungle') drawBush(p.x, p.y, p.s, r);
        else if (look.banks === 'reeds') drawReeds(p.x, p.y, p.s, r, state.time);
        else drawBankRock(p.x, p.y, p.s, r);
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawBush(x: number, y: number, s: number, r: number) {
    const greens = ['#1f4d2e', '#2c6a3a', '#3f7f3e', '#255a35'];
    const size = (0.9 + r * 1.3) * s;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = greens[(i + Math.floor(r * 4)) % 4] ?? '#2c6a3a';
      ctx.beginPath();
      ctx.ellipse(x + (i - 1.5) * size * 0.35, y - size * (0.35 + (i % 2) * 0.25), size * 0.45, size * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (r > 0.6) {
      // a palm or tree trunk now and then
      ctx.strokeStyle = '#4a3423';
      ctx.lineWidth = Math.max(1, s * 0.18);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + s * 0.3, y - s * 3.2);
      ctx.stroke();
      ctx.fillStyle = '#2f6b3a';
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(x + s * 0.3 + Math.cos(a) * s * 0.7, y - s * 3.2 + Math.sin(a) * s * 0.25, s * 0.8, s * 0.22, a, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawReeds(x: number, y: number, s: number, r: number, t: number) {
    ctx.strokeStyle = r > 0.5 ? '#6f8f4a' : '#58783c';
    ctx.lineWidth = Math.max(1, s * 0.06);
    for (let i = 0; i < 5; i++) {
      const dx = (i - 2) * s * 0.18;
      const h = (1.2 + hash(r * 100 + i) * 1.4) * s;
      const sway = Math.sin(t * 1.6 + r * 10 + i) * s * 0.12;
      ctx.beginPath();
      ctx.moveTo(x + dx, y);
      ctx.quadraticCurveTo(x + dx + sway * 0.5, y - h * 0.5, x + dx + sway, y - h);
      ctx.stroke();
      if (i % 2 === 0) {
        ctx.fillStyle = '#7a5a36';
        ctx.beginPath();
        ctx.ellipse(x + dx + sway, y - h, s * 0.05, s * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawBankRock(x: number, y: number, s: number, r: number) {
    const size = (0.8 + r * 1.6) * s;
    ctx.fillStyle = r > 0.5 ? '#5d5a52' : '#4b4943';
    ctx.beginPath();
    ctx.moveTo(x - size, y);
    ctx.lineTo(x - size * 0.6, y - size * 1.4);
    ctx.lineTo(x + size * 0.2, y - size * 1.9);
    ctx.lineTo(x + size, y - size * 0.9);
    ctx.lineTo(x + size * 0.9, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgb(255 255 255 / 10%)';
    ctx.beginPath();
    ctx.moveTo(x - size * 0.6, y - size * 1.4);
    ctx.lineTo(x + size * 0.2, y - size * 1.9);
    ctx.lineTo(x, y - size * 0.9);
    ctx.closePath();
    ctx.fill();
  }

  // ------------------------------------------------------------------ obstacles

  function foamRing(x: number, y: number, w: number, s: number) {
    ctx.strokeStyle = 'rgb(240 250 246 / 70%)';
    ctx.lineWidth = Math.max(1, s * 0.06);
    ctx.beginPath();
    ctx.ellipse(x, y, w, w * 0.22, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawObstacle(o: Obstacle, state: SwimState) {
    const z = o.at - state.distance;
    const x = laneX(o.lane);
    const p = project(x, 0, z);
    const s = p.s;
    // Fade in at the horizon, and out as it passes the explorer (so it never fills the screen).
    const fade = Math.min(1, (VIEW_AHEAD + 5 - z) / 15, Math.max(0, (z + 2.5) / 3.5));
    if (fade <= 0) return;
    ctx.globalAlpha = fade * (o.hit ? 0.6 : 1);
    const bob = Math.sin(state.time * 2.4 + o.id) * s * 0.04;
    const sprite = look.sprites?.[o.kind === 'rock' || o.kind === 'log' || o.kind === 'branch' ? o.kind : 'swim'];
    if ((o.kind === 'rock' || o.kind === 'log' || o.kind === 'branch') && ready(sprite)) {
      // Painted sprite: width in metres, height from the picture's shape.
      const widthM = o.kind === 'rock' ? 2.0 : o.kind === 'log' ? 2.4 : 2.6;
      const heightPx = (widthM * s * sprite.h) / sprite.w;
      drawSprite(sprite, 0, p.x, p.y + (o.kind === 'log' ? bob : 0), heightPx);
      ctx.globalAlpha = 1;
      return;
    }
    const pool = look.sprites?.whirlpool;
    if (o.kind === 'whirlpool' && ready(pool)) {
      // Painted whirlpool (2 Dec 2026), spinning: turned in "flat" space, so it keeps its oval shape on the water.
      const widthPx = 2.3 * s;
      const heightPx = (widthPx * pool.h) / pool.w;
      const squash = pool.h / pool.w;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1, squash);
      ctx.rotate(-state.time * 1.6);
      ctx.scale(1, 1 / squash);
      ctx.drawImage(pool.img, -widthPx / 2, -heightPx / 2, widthPx, heightPx);
      ctx.restore();
      ctx.globalAlpha = 1;
      return;
    }
    switch (o.kind) {
      case 'rock': {
        foamRing(p.x, p.y, s * 1.05, s);
        ctx.fillStyle = '#6d6a5f';
        ctx.beginPath();
        ctx.moveTo(p.x - s * 0.95, p.y);
        ctx.bezierCurveTo(p.x - s, p.y - s * 0.9, p.x + s * 0.8, p.y - s * 1.2, p.x + s * 0.95, p.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#5f7f3b';
        ctx.beginPath();
        ctx.ellipse(p.x - s * 0.1, p.y - s * 0.72, s * 0.5, s * 0.16, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#3d3a33';
        ctx.lineWidth = Math.max(1, s * 0.05);
        ctx.beginPath();
        ctx.moveTo(p.x - s * 0.95, p.y);
        ctx.bezierCurveTo(p.x - s, p.y - s * 0.9, p.x + s * 0.8, p.y - s * 1.2, p.x + s * 0.95, p.y);
        ctx.stroke();
        break;
      }
      case 'log': {
        const y = p.y - s * 0.12 + bob;
        foamRing(p.x, p.y, s * 1.2, s);
        ctx.fillStyle = '#6b4a2f';
        ctx.strokeStyle = '#3a2717';
        ctx.lineWidth = Math.max(1, s * 0.05);
        ctx.beginPath();
        ctx.roundRect(p.x - s * 1.1, y - s * 0.4, s * 2.2, s * 0.42, s * 0.2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgb(40 25 15 / 45%)';
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(p.x - s * 0.8 + i * s * 0.5, y - s * 0.32);
          ctx.lineTo(p.x - s * 0.5 + i * s * 0.5, y - s * 0.32);
          ctx.stroke();
        }
        ctx.fillStyle = '#a07a4e';
        ctx.beginPath();
        ctx.ellipse(p.x + s * 1.08, y - s * 0.19, s * 0.09, s * 0.19, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'branch': {
        // A low branch hanging over the lane, with leaves; its shadow on the water.
        const top = project(x, 1.45, z);
        ctx.fillStyle = 'rgb(10 40 35 / 35%)';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, s * 1.2, s * 0.18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#4a3423';
        ctx.lineWidth = Math.max(2, s * 0.2);
        ctx.beginPath();
        ctx.moveTo(top.x - s * 1.6, top.y - s * 0.25);
        ctx.quadraticCurveTo(top.x, top.y + s * 0.12, top.x + s * 1.6, top.y - s * 0.3);
        ctx.stroke();
        for (let i = 0; i < 7; i++) {
          const lx = top.x - s * 1.3 + i * s * 0.43;
          const sway = Math.sin(state.time * 2 + i + o.id) * s * 0.05;
          ctx.fillStyle = i % 2 ? '#2f6b3a' : '#3f8442';
          ctx.beginPath();
          ctx.ellipse(lx + sway, top.y + s * 0.25, s * 0.13, s * 0.3, 0.2 * (i - 3), 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'croc': {
        const y = p.y + bob;
        foamRing(p.x, p.y, s * 0.9, s);
        ctx.fillStyle = '#3e5a2c';
        ctx.beginPath();
        ctx.ellipse(p.x, y - s * 0.1, s * 0.55, s * 0.22, 0, Math.PI, 0);
        ctx.fill();
        // snout towards the explorer
        ctx.fillStyle = '#4a6a33';
        ctx.beginPath();
        ctx.ellipse(p.x, y - s * 0.02, s * 0.3, s * 0.12, 0, Math.PI, 0);
        ctx.fill();
        // ridges
        ctx.fillStyle = '#2d4320';
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(p.x + i * s * 0.16 - s * 0.05, y - s * 0.26);
          ctx.lineTo(p.x + i * s * 0.16, y - s * 0.36);
          ctx.lineTo(p.x + i * s * 0.16 + s * 0.05, y - s * 0.26);
          ctx.fill();
        }
        // eyes
        for (const dx of [-0.2, 0.2]) {
          ctx.fillStyle = '#e8c547';
          ctx.beginPath();
          ctx.ellipse(p.x + dx * s, y - s * 0.3, s * 0.08, s * 0.07, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#111';
          ctx.fillRect(p.x + dx * s - s * 0.01, y - s * 0.36, s * 0.02, s * 0.12);
        }
        break;
      }
      case 'whirlpool': {
        const spin = state.time * 3;
        for (let i = 0; i < 4; i++) {
          ctx.strokeStyle = `rgb(${i % 2 ? '15 60 70' : '225 245 240'} / ${0.65 - i * 0.12})`;
          ctx.lineWidth = Math.max(1, s * 0.08);
          ctx.beginPath();
          const rr = s * (0.25 + i * 0.25);
          ctx.ellipse(p.x, p.y, rr, rr * 0.3, 0, spin + i, spin + i + Math.PI * 1.4);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgb(8 40 48 / 55%)';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, s * 0.22, s * 0.07, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawWreck(state: SwimState, config: SwimConfig) {
    const z = config.length - state.distance + 4;
    if (z > VIEW_AHEAD + 8) return;
    const p = project(0, 0, z);
    const s = p.s;
    const fade = Math.min(1, (VIEW_AHEAD + 8 - z) / 12);
    ctx.globalAlpha = fade;
    foamRing(p.x, p.y, s * 2.2, s);
    // tilted hull poking out of the water
    ctx.fillStyle = '#4b3322';
    ctx.strokeStyle = '#2a1a10';
    ctx.lineWidth = Math.max(1, s * 0.06);
    ctx.beginPath();
    ctx.moveTo(p.x - s * 2, p.y);
    ctx.lineTo(p.x - s * 1.6, p.y - s * 0.9);
    ctx.lineTo(p.x + s * 1.4, p.y - s * 0.4);
    ctx.lineTo(p.x + s * 1.9, p.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // planks
    ctx.strokeStyle = 'rgb(20 10 5 / 40%)';
    for (let i = 1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(p.x - s * 1.9 + i * s * 0.1, p.y - i * s * 0.28);
      ctx.lineTo(p.x + s * 1.6, p.y - i * s * 0.12);
      ctx.stroke();
    }
    // broken mast with a torn sail
    ctx.strokeStyle = '#3a2717';
    ctx.lineWidth = Math.max(2, s * 0.12);
    ctx.beginPath();
    ctx.moveTo(p.x - s * 0.3, p.y - s * 0.7);
    ctx.lineTo(p.x + s * 0.5, p.y - s * 3.1);
    ctx.stroke();
    ctx.fillStyle = 'rgb(232 220 190 / 85%)';
    ctx.beginPath();
    ctx.moveTo(p.x + s * 0.45, p.y - s * 2.9);
    ctx.lineTo(p.x + s * 1.5, p.y - s * 2.3);
    ctx.lineTo(p.x + s * 1.1, p.y - s * 1.8);
    ctx.lineTo(p.x + s * 1.3, p.y - s * 1.4);
    ctx.lineTo(p.x + s * 0.15, p.y - s * 1.7);
    ctx.closePath();
    ctx.fill();
    // a gold glint: treasure inside
    const glow = 0.5 + 0.5 * Math.sin(state.time * 4);
    const g = ctx.createRadialGradient(p.x + s * 0.8, p.y - s * 0.55, 0, p.x + s * 0.8, p.y - s * 0.55, s * 0.9);
    g.addColorStop(0, `rgb(242 189 82 / ${0.55 + glow * 0.35})`);
    g.addColorStop(1, 'rgb(242 189 82 / 0%)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x + s * 0.8, p.y - s * 0.55, s * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ explorer

  function drawSwimmer(state: SwimState) {
    const x = (state.laneX - 1) * LANE_WIDTH;
    const jumpT = state.move === 'jump' ? 1 - (state.moveUntil - state.time) / 0.75 : 0;
    const lift = state.move === 'jump' ? Math.sin(Math.PI * Math.min(1, Math.max(0, jumpT))) * 1.15 : 0;
    const water = project(x, 0, 0);
    const p = project(x, lift, 0);
    const s = water.s * 1.2; // a little larger than life, so the explorer reads clearly
    const blink = state.time < state.invulnerableUntil && Math.floor(state.time * 12) % 2 === 0;

    // wake behind (towards the camera), soft so it sits in the painted water
    ctx.strokeStyle = 'rgb(240 250 246 / 30%)';
    ctx.lineWidth = Math.max(1, s * 0.05);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(water.x + side * s * 0.3, water.y + s * 0.05);
      ctx.quadraticCurveTo(water.x + side * s * 0.7, water.y + s * 0.4, water.x + side * s * 1.2, water.y + s * 0.9);
      ctx.stroke();
    }

    const sp = look.sprites;
    if (look.boat && ready(sp?.boat)) {
      if (blink) ctx.globalAlpha = 0.5;
      const rowFrame = Math.floor(state.time / 0.6);
      const duck = state.move === 'dive' ? 0.9 : 1;
      drawSprite(sp.boat, rowFrame, p.x, p.y + Math.sin(state.time * 2) * s * 0.04, s * 2.6, duck);
      if (Math.random() < 0.3) addDrop(p.x + (Math.random() > 0.5 ? 1 : -1) * s * 1.2, p.y);
      ctx.globalAlpha = 1;
      return;
    }
    if (look.boat) {
      drawBoat(p.x, p.y, s, state, blink, lift);
      return;
    }
    if (!look.boat && ready(sp?.swim)) {
      if (blink) ctx.globalAlpha = 0.45;
      if (state.move === 'dive' && ready(sp.dive)) {
        drawSprite(sp.dive, 0, water.x, water.y, s * 1.2);
      } else if (lift > 0.12 && ready(sp.jump)) {
        ctx.fillStyle = 'rgb(5 30 35 / 30%)';
        ctx.beginPath();
        ctx.ellipse(water.x, water.y, s * 0.5, s * 0.12, 0, 0, Math.PI * 2);
        ctx.fill();
        // A lower hop than the drawn version, so the painted explorer stays close to the river.
        const hop = project(x, lift * 0.55, 0);
        drawSprite(sp.jump, 0, hop.x, hop.y, s * 1.6);
      } else {
        // Two stroke pictures, swapped every half a second, with a gentle bob.
        const stroke = Math.floor(state.time / 0.45);
        const bobY = Math.sin(state.time * 7) * s * 0.03;
        drawSprite(sp.swim, stroke, water.x, water.y + bobY, s * 1.55);
        if (Math.random() < 0.35) addDrop(water.x + (Math.random() - 0.5) * s * 0.9, water.y);
      }
      ctx.globalAlpha = 1;
      return;
    }

    if (state.move === 'dive') {
      // Under the water: a dark shape and bubbles.
      ctx.fillStyle = 'rgb(10 45 50 / 45%)';
      ctx.beginPath();
      ctx.ellipse(water.x, water.y + s * 0.12, s * 0.45, s * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 5; i++) {
        const a = (state.time * 3 + i * 1.3) % 1;
        ctx.strokeStyle = `rgb(240 250 246 / ${0.8 - a * 0.7})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(water.x + (hash(i) - 0.5) * s * 0.7, water.y - a * s * 0.5, s * (0.04 + i * 0.01), 0, Math.PI * 2);
        ctx.stroke();
      }
      return;
    }
    if (blink) ctx.globalAlpha = 0.45;

    if (lift > 0.05) {
      // shadow on the water while jumping
      ctx.fillStyle = 'rgb(5 30 35 / 30%)';
      ctx.beginPath();
      ctx.ellipse(water.x, water.y, s * 0.45, s * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const stroke = state.time * 2.4 * Math.PI;
    const base = p.y;
    // body, mostly under water (more of it shows during a jump)
    const bodyH = s * (0.35 + lift * 0.45);
    ctx.fillStyle = '#1f6f73';
    ctx.beginPath();
    ctx.ellipse(p.x, base - bodyH * 0.3, s * 0.36, bodyH * 0.6, 0, Math.PI, 0);
    ctx.fill();
    if (lift > 0.05) {
      // legs kicking in the air
      ctx.strokeStyle = '#4f4130';
      ctx.lineWidth = Math.max(2, s * 0.12);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(p.x + side * s * 0.12, base);
        ctx.lineTo(p.x + side * s * 0.2, base + s * 0.35 + Math.sin(stroke * 2 + side) * s * 0.05);
        ctx.stroke();
      }
    }
    if (look.lifeJacket) {
      ctx.fillStyle = '#e8772e';
      ctx.beginPath();
      ctx.ellipse(p.x, base - bodyH * 0.55, s * 0.4, s * 0.16, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#f4e8cc';
      ctx.fillRect(p.x - s * 0.36, base - bodyH * 0.55 - s * 0.05, s * 0.72, s * 0.03);
    }

    // arms: front crawl, one up and over while the other pulls under water
    for (const side of [-1, 1]) {
      const phase = stroke + (side > 0 ? Math.PI : 0);
      const up = Math.max(0, Math.sin(phase));
      const sx = p.x + side * s * 0.32;
      const sy = base - bodyH * 0.55;
      const hx = sx + side * s * (0.15 + 0.1 * Math.cos(phase));
      const hy = sy - up * s * 0.62;
      ctx.strokeStyle = '#22797d';
      ctx.lineWidth = Math.max(2, s * 0.13);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      if (up > 0.05) {
        ctx.fillStyle = '#b8774f';
        ctx.beginPath();
        ctx.arc(hx, hy, s * 0.07, 0, Math.PI * 2);
        ctx.fill();
        // drips from the rising hand
        if (up > 0.7) addDrop(hx, hy);
      }
    }

    // head from behind
    const headY = base - bodyH * 0.65 - s * 0.2;
    ctx.fillStyle = '#1b1d24';
    ctx.beginPath();
    ctx.arc(p.x, headY, s * 0.2, 0, Math.PI * 2);
    ctx.fill();
    if (look.hair === 'long') {
      // long hair floating out on the water
      ctx.beginPath();
      ctx.moveTo(p.x - s * 0.2, headY);
      ctx.quadraticCurveTo(p.x - s * 0.3, headY + s * 0.35, p.x - s * 0.1, headY + s * 0.42);
      ctx.lineTo(p.x + s * 0.1, headY + s * 0.42);
      ctx.quadraticCurveTo(p.x + s * 0.3, headY + s * 0.35, p.x + s * 0.2, headY);
      ctx.fill();
    } else {
      ctx.fillStyle = '#2a2724';
      ctx.beginPath();
      ctx.arc(p.x - s * 0.06, headY - s * 0.08, s * 0.08, 0, Math.PI * 2);
      ctx.arc(p.x + s * 0.08, headY - s * 0.1, s * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
    // ears
    ctx.fillStyle = '#a96a46';
    ctx.beginPath();
    ctx.arc(p.x - s * 0.2, headY + s * 0.02, s * 0.045, 0, Math.PI * 2);
    ctx.arc(p.x + s * 0.2, headY + s * 0.02, s * 0.045, 0, Math.PI * 2);
    ctx.fill();

    // little kick splashes
    if (lift < 0.05 && Math.random() < 0.5) addDrop(p.x + (Math.random() - 0.5) * s * 0.5, base + s * 0.05);
    ctx.globalAlpha = 1;
  }

  function drawBoat(x: number, y: number, s: number, state: SwimState, blink: boolean, lift: number) {
    if (blink) ctx.globalAlpha = 0.5;
    const duck = state.move === 'dive' ? s * 0.18 : 0;
    // hull from behind
    ctx.fillStyle = '#6b4a2f';
    ctx.strokeStyle = '#3a2717';
    ctx.lineWidth = Math.max(1, s * 0.05);
    ctx.beginPath();
    ctx.moveTo(x - s * 0.95, y - s * 0.45);
    ctx.lineTo(x + s * 0.95, y - s * 0.45);
    ctx.lineTo(x + s * 0.7, y + s * 0.05);
    ctx.lineTo(x - s * 0.7, y + s * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgb(30 18 10 / 50%)';
    ctx.beginPath();
    ctx.moveTo(x - s * 0.85, y - s * 0.25);
    ctx.lineTo(x + s * 0.85, y - s * 0.25);
    ctx.stroke();
    // the crew: explorer at the back, then Mira, Jonah and Tess
    const crew = [
      { dx: 0, dy: 0.05, hair: '#1b1d24', jacket: '#1f6f73', size: 0.2 },
      { dx: -0.45, dy: -0.35, hair: '#7a3b20', jacket: '#8a5a2b', size: 0.15 },
      { dx: 0.45, dy: -0.35, hair: '#2a1f18', jacket: '#3f6b8a', size: 0.15 },
      { dx: 0, dy: -0.6, hair: '#c9a15a', jacket: '#7a3f5a', size: 0.13 },
    ];
    for (const m of [...crew].reverse()) {
      const hy = y - s * 0.5 + m.dy * s + duck;
      ctx.fillStyle = m.jacket;
      ctx.beginPath();
      ctx.ellipse(x + m.dx * s, hy + s * 0.05, m.size * s * 1.6, m.size * s, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = m.hair;
      ctx.beginPath();
      ctx.arc(x + m.dx * s, hy - m.size * s * 0.6, m.size * s, 0, Math.PI * 2);
      ctx.fill();
    }
    // oars
    const row = Math.sin(state.time * 4);
    ctx.strokeStyle = '#8a6a44';
    ctx.lineWidth = Math.max(2, s * 0.06);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x + side * s * 0.8, y - s * 0.4);
      ctx.lineTo(x + side * s * (1.5 + row * 0.15), y + s * 0.1 - lift * s * 0.2);
      ctx.stroke();
    }
    if (Math.random() < 0.4) addDrop(x + (Math.random() > 0.5 ? 1 : -1) * s * 1.5, y + s * 0.1);
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ effects

  function addDrop(x: number, y: number) {
    particles.push({ x, y, vx: (Math.random() - 0.5) * 60, vy: -60 - Math.random() * 80, life: 0, max: 0.45, size: 1.5 + Math.random() * 2, color: '240 250 246' });
  }

  const splash = (big: boolean) => {
    const water = project(0, 0, 0);
    const n = big ? 34 : 14;
    for (let i = 0; i < n; i++) {
      particles.push({
        x: W / 2 + (Math.random() - 0.5) * water.s * 0.4,
        y: water.y - water.s * 0.2,
        vx: (Math.random() - 0.5) * (big ? 420 : 220),
        vy: -120 - Math.random() * (big ? 320 : 180),
        life: 0,
        max: 0.6 + Math.random() * 0.4,
        size: 2 + Math.random() * (big ? 5 : 3),
        color: '240 250 246',
      });
    }
    if (big) shake = 0.35;
  };

  function drawParticles(dt: number, followX: number) {
    const next: Particle[] = [];
    for (const p of particles) {
      p.life += dt;
      if (p.life > p.max) continue;
      p.vy += 700 * dt;
      p.x += (p.vx + followX * 0) * dt;
      p.y += p.vy * dt;
      ctx.fillStyle = `rgb(${p.color} / ${1 - p.life / p.max})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      next.push(p);
    }
    particles = next.length > 300 ? next.slice(-300) : next;
  }

  function drawRain(t: number, dt: number) {
    if (look.rain === 'none') return;
    const n = look.rain === 'storm' ? 140 : 70;
    ctx.strokeStyle = 'rgb(220 235 240 / 35%)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = (hash(i) * W + t * 120) % W;
      const y = (hash(i + 99) * H + t * (700 + hash(i + 7) * 300)) % H;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 6, y + 18);
    }
    ctx.stroke();
    if (look.rain === 'storm') {
      flash = Math.max(0, flash - dt);
      if (flash === 0 && Math.random() < 0.003) flash = 0.18;
      if (flash > 0) {
        ctx.fillStyle = `rgb(240 245 255 / ${flash * 1.6})`;
        ctx.fillRect(0, 0, W, H);
      }
    }
  }

  function drawFog() {
    if (look.fog <= 0) return;
    const g = ctx.createLinearGradient(0, horizon - H * 0.05, 0, horizon + H * 0.35);
    g.addColorStop(0, `rgb(225 235 228 / ${look.fog * 0.7})`);
    g.addColorStop(1, 'rgb(225 235 228 / 0%)');
    ctx.fillStyle = g;
    ctx.fillRect(0, horizon - H * 0.05, W, H * 0.4);
  }

  const draw = (state: SwimState, config: SwimConfig) => {
    const now = state.time;
    const dt = lastTime === 0 ? 1 / 60 : Math.min(0.1, Math.max(0, now - lastTime));
    lastTime = now;
    shake = Math.max(0, shake - dt);
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake * 30, (Math.random() - 0.5) * shake * 20);
    // Camera: leans into a lane change and bobs gently with the strokes (zoomed a touch so edges never show).
    const lean = (state.laneX - state.lane) * 0.035;
    const bobCam = Math.sin(state.time * 3.4) * 2.2;
    ctx.translate(W / 2, H);
    ctx.rotate(lean);
    ctx.scale(1.04, 1.04);
    ctx.translate(-W / 2, -H + bobCam);
    ctx.clearRect(-50, -50, W + 100, H + 100);
    const plate = look.plate;
    openWater = !!plate && loaded(plate.img) && loaded(plate.water);
    if (plate && openWater) {
      // Video look: open water streaming in, the region's painted horizon on top (it fades into the water).
      horizon = H * plate.horizon;
      drawPlateWater(state, plate);
      drawGlitter(state);
      drawRiverLines(state, plate.flow > 1.2 ? 0.7 : 0.35);
      drawPlate(plate);
      if (look.fog > 0.3) drawDepthHaze();
    }
    if (!openWater) horizon = H * 0.36;
    if (!openWater) drawSky();
    const tex = look.textures;
    const painted = !openWater && tex ? drawTexturedGround(state, tex) : false;
    if (openWater) {
      // nothing more: the plate already has the banks
    } else if (painted && tex) {
      drawReflections(state, tex);
      drawGlitter(state);
      drawJungleWalls(state, tex);
      drawDepthHaze();
      drawRiverLines(state, 0.45);
    } else {
      drawBanksAndWater(state);
      drawFog();
    }
    if (!openWater) drawLandmarks(state, config);
    drawWreck(state, config);
    const ahead = state.obstacles.filter((o) => o.at - state.distance >= -0.2).sort((a, b) => b.at - a.at);
    const behind = state.obstacles.filter((o) => o.at - state.distance < -0.2).sort((a, b) => b.at - a.at);
    if (!painted && !openWater) drawBankDetails(state);
    for (const o of ahead) drawObstacle(o, state);
    drawSwimmer(state);
    for (const o of behind) drawObstacle(o, state);
    drawParticles(dt, 0);
    drawRain(now, dt);
    ctx.restore();
    drawGrade();
  };

  return { draw, splash, resize };
}
