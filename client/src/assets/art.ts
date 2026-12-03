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
import fishingAlex from './images/scenes/fishing-alex.webp'; // Fishing area with Alex holding the net (2 Dec 2026)
import fishingFinn from './images/scenes/fishing-finn.webp'; // Fishing area with Finn holding the net (2 Dec 2026)
import alexCast from './video/fishing/alex-cast.mp4';
import alexLift from './video/fishing/alex-lift.mp4';
import alexLiftEmpty from './video/fishing/alex-lift-empty.mp4';
import finnCast from './video/fishing/finn-cast.mp4';
import guideCrossing from './video/guides/crossing.mp4';
import fishPenLoop from './video/scenes/fish-pen-loop.mp4';
import guideFeeding from './video/guides/feeding.mp4';
import guideSwim from './video/guides/swim.mp4';
import finnLift from './video/fishing/finn-lift.mp4';
import finnLiftEmpty from './video/fishing/finn-lift-empty.mp4';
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
import swimWhirlpool from './images/swim/whirlpool.webp';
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
import plateShallow from './images/river-video/plate-shallow.webp';
import plateMarsh from './images/river-video/plate-marsh.webp';
import plateGorge from './images/river-video/plate-gorge.webp';
import plateFinal from './images/river-video/plate-final.webp';
import videoWaterShallow from './images/river-video/water-shallow.webp';
import videoWaterMarsh from './images/river-video/water-marsh.webp';
import videoWaterGorge from './images/river-video/water-gorge.webp';
import videoWaterFinal from './images/river-video/water-final.webp';
import alexWalk from './images/walkers/alex-walk.webp';
import finnWalk from './images/walkers/finn-walk.webp';

/** Full-screen backgrounds, 1440 x 900. */
export const scenes = {
  welcomeRiver, // Splash, Welcome, Register, Sign in
  riverAccident, // Story intro panel 1
  mapHandover, // Story intro panel 3 (the trader)
  campHub, // Camp dashboard
  fishingRiverbank, // Fishing area (older painting; kept for screens without the explorer's own version)
  fishingAlex, // Fishing area, Alex with the net
  fishingFinn, // Fishing area, Finn with the net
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
 * (Alex's boat has 2 rowing frames) and four obstacles (rock, log, branch, whirlpool). Layouts are in game/swim/sprites.ts.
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
  whirlpool: swimWhirlpool,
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

/**
 * River swim "video look" (2 Dec 2026), cut from the gameplay videos made for each stage: a background
 * plate (1280 wide, the top of a 1280 x 720 frame, fading out into the water) and seamless water
 * (512 x 256). horizon = where the water starts in the full frame; flow = how fast the water streams.
 */
export const riverPlates = {
  shallow_bend: { plate: plateShallow, water: videoWaterShallow, horizon: 0.4, flow: 1 },
  reed_marsh: { plate: plateMarsh, water: videoWaterMarsh, horizon: 0.45, flow: 0.8 },
  rapid_gorge: { plate: plateGorge, water: videoWaterGorge, horizon: 0.47, flow: 2.2 },
  final_crossing: { plate: plateFinal, water: videoWaterFinal, horizon: 0.415, flow: 1 },
} as const;

export const items = {
  equipmentSprites, // 1536 x 1536 sprite sheet with transparent background
  rewardChestOpen, // 768 x 768, feeding reward
} as const;

export { emblem, logoTitle, logoWide };

/**
 * Fishing videos (2 Dec 2026), 1440 x 900 like the fishing paintings. Keys match CharacterId
 * ('female' = Alex, 'male' = Finn). cast: net into the water; lift: net comes up with fish;
 * liftEmpty: net comes up empty. Each starts and ends on the pose in the matching painting.
 */
export const fishingClips = {
  female: { cast: alexCast, lift: alexLift, liftEmpty: alexLiftEmpty },
  male: { cast: finnCast, lift: finnLift, liftEmpty: finnLiftEmpty },
} as const;

/**
 * Sample videos for the "How to play" guides (3 Dec 2026): short looping clips, 1280 x 720, no sound.
 * undefined = no clip (the guide still shows its steps).
 */
export const guideVideos: Record<'feeding' | 'crossing' | 'swim', string | undefined> = {
  feeding: guideFeeding,
  crossing: guideCrossing,
  swim: guideSwim,
};

/** Looping background clips (4 Dec 2026): silent, 9 s, the same painting as the page's scene. */
export const sceneVideos = {
  fishPen: fishPenLoop,
} as const;
