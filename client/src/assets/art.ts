// Every piece of game artwork in one place. Pages import from here, never from file paths.
// Source: Figma "Riptide Escape" › section "07 · Provisional art direction / source assets" (node 18:494).
// The artwork is PROVISIONAL in Figma: replace the files with final licensed art before release.
import logoTitle from './images/logo-title.svg'; // RIVERBOUND wordmark only (Welcome title)
import logoWide from './images/logo-wide.svg'; // emblem + RIVERBOUND wordmark (17 Nov 2026)
import emblem from './images/emblem.svg'; // Riverbound emblem (17 Nov 2026), sharp at any size
import equipmentSprites from './images/items/equipment-sprites.webp';
import rewardChestOpen from './images/items/reward-chest-open.webp';
import alex from './images/portraits/alex.webp';
import finn from './images/portraits/finn.webp';
import jonah from './images/portraits/jonah.webp';
import mira from './images/portraits/mira.webp';
import tess from './images/portraits/tess.webp';
import campHub from './images/scenes/camp-hub.webp';
import crossingGorge from './images/scenes/crossing-gorge.webp';
import expeditionMap from './images/scenes/expedition-map.webp';
import finalEscape from './images/scenes/final-escape.webp';
import fishPen from './images/scenes/fish-pen.webp';
import fishingRiverbank from './images/scenes/fishing-riverbank.webp';
import mapHandover from './images/scenes/map-handover.webp';
import merchantStall from './images/scenes/merchant-stall.webp';
import reedMarsh from './images/scenes/reed-marsh.webp';
import riverAccident from './images/scenes/river-accident.webp';
import scoutRescue from './images/scenes/scout-rescue.webp';
import welcomeRiver from './images/scenes/welcome-river.webp';
import swimAlex from './images/swim/alex-swim.webp';
import swimFinn from './images/swim/finn-swim.webp';
import jumpAlex from './images/swim/alex-jump.webp';
import jumpFinn from './images/swim/finn-jump.webp';
import diveAlex from './images/swim/alex-dive.webp';
import diveFinn from './images/swim/finn-dive.webp';
import boatAlex from './images/swim/alex-boat.webp';
import boatFinn from './images/swim/finn-boat.webp';
import swimRock from './images/swim/rock.webp';
import swimLog from './images/swim/log.webp';
import swimBranch from './images/swim/branch.webp';
import waterShallow from './images/river/water-shallow.webp';
import groundShallow from './images/river/ground-shallow.webp';
import wallShallowL from './images/river/wall-shallow-l.webp';
import wallShallowR from './images/river/wall-shallow-r.webp';
import waterMarsh from './images/river/water-marsh.webp';
import groundMarsh from './images/river/ground-marsh.webp';
import wallMarshL from './images/river/wall-marsh-l.webp';
import wallMarshR from './images/river/wall-marsh-r.webp';
import waterGorge from './images/river/water-gorge.webp';
import groundGorge from './images/river/ground-gorge.webp';
import wallGorgeL from './images/river/wall-gorge-l.webp';
import wallGorgeR from './images/river/wall-gorge-r.webp';
import waterFinal from './images/river/water-final.webp';
import groundFinal from './images/river/ground-final.webp';
import wallFinalL from './images/river/wall-final-l.webp';
import wallFinalR from './images/river/wall-final-r.webp';
import alexWalk from './images/walkers/alex-walk.webp';
import finnWalk from './images/walkers/finn-walk.webp';

/** Full-screen backgrounds, 1440 x 900. */
export const scenes = {
  welcomeRiver, // Splash, Welcome, Register, Sign in
  riverAccident, // Story intro panel 1
  mapHandover, // Story intro panel 3 (the trader)
  campHub, // Camp dashboard
  fishingRiverbank, // Fishing area
  fishPen, // Fish pen + feeding maths
  merchantStall, // Inventory / sell + shop
  expeditionMap, // River map
  crossingGorge, // Rapid Gorge crossings
  reedMarsh, // Reed Marsh crossings
  scoutRescue, // Teammate rescue
  finalEscape, // Escape summary
} as const;

/** Character portraits, 512 x 512. Keys match CharacterId ('female' = Alex, 'male' = Finn) and CompanionId. */
export const portraits = {
  female: alex,
  male: finn,
  mira,
  jonah,
  tess,
} as const;

/**
 * Walking sprites for the camp walk (17 Nov 2026): two painted frames side by side (each 238 x 360,
 * transparent), facing right. Made from the character-selection portraits.
 */
export const walkers = {
  female: alexWalk,
  male: finnWalk,
} as const;

/**
 * River swim sprites (1 Dec 2026), transparent: swim strokes (2 frames), jump, dive, the crew's boat
 * (Alex's boat has 2 rowing frames) and three obstacles. Layouts are in game/swim/sprites.ts.
 */
export const swimArt = {
  alexSwim: swimAlex,
  finnSwim: swimFinn,
  alexJump: jumpAlex,
  finnJump: jumpFinn,
  alexDive: diveAlex,
  finnDive: diveFinn,
  alexBoat: boatAlex,
  finnBoat: boatFinn,
  rock: swimRock,
  log: swimLog,
  branch: swimBranch,
} as const;

/**
 * River swim textures (1 Dec 2026), cut from each region's painting: seamless water (512 x 256),
 * bank ground and two jungle walls with soft edges.
 */
export const riverArt = {
  shallow_bend: { water: waterShallow, ground: groundShallow, wallLeft: wallShallowL, wallRight: wallShallowR },
  reed_marsh: { water: waterMarsh, ground: groundMarsh, wallLeft: wallMarshL, wallRight: wallMarshR },
  rapid_gorge: { water: waterGorge, ground: groundGorge, wallLeft: wallGorgeL, wallRight: wallGorgeR },
  final_crossing: { water: waterFinal, ground: groundFinal, wallLeft: wallFinalL, wallRight: wallFinalR },
} as const;

export const items = {
  equipmentSprites, // 1536 x 1536 sprite sheet with transparent background
  rewardChestOpen, // 768 x 768, feeding reward
} as const;

export { emblem, logoTitle, logoWide };
