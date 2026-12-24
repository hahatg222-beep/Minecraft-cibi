import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BLOCK_DEFS, ITEM_DEFS, MOB_NAMES, RECIPES, SMELT_RECIPES, createVillagerTrades } from './data';
import { MUSIC_DISCS, getNextMusicDiscIndex, getPrevMusicDiscIndex } from './audio';
import {
  addItemToInventory,
  advanceSeasonAndWeather,
  ANIMAL_BEHAVIOR_CONFIG,
  assessSmartMobNavigation,
  BIOME_LABELS,
  CACTUS_DAMAGE,
  canHarvestDrop,
  canTameMobWithItem,
  clampTouchButtonPos,
  getMobDisplayName,
  getPackAlertMobIds,
  computeHeadPitch,
  computeIncomingDamage,
  computeLightStunParams,
  computeMobObstacleAction,
  computeMobSwimAction,
  computeSpatialAudio,
  computeTamedFollowVx,
  consumeItem,
  countItem,
  craftRecipe,
  executeTrade,
  getArmorDefense,
  getBlockSoundMaterial,
  getEffectiveTouchButtonPositions,
  getHungerDrainRate,
  getMiningDuration,
  getSeasonForDay,
  hasCustomButtonPositions,
  isBedClaimedByOther,
  isClearOutsideSpot,
  isDeepPitVignetteActive,
  isEntityTouchingCactus,
  isPassablePortalObsidian,
  isPlayerInCave,
  isSimpleMonster,
  isSmartFriendlyMob,
  isTameableAnimal,
  isVillagerGoHomeTime,
  isWithinPlacementReach,
  MAX_PLACE_REACH,
  MAX_REACH,
  MAX_THIRST,
  pickBiomeAnimal,
  pickGolemTarget,
  pickVillagerDialogue,
  planVillagerDoorAction,
  resolveMobRetaliationTarget,
  rollWeatherForSeason,
  SEASON_DURATION_SEC,
  shouldVillagerSleep,
  stepCreeperFuse,
  stepFluidWindow,
  stepFurnace,
  stepOxygenState,
  stepSleepTransition,
  stepThirstState,
  canStandUpFromCrawl,
  checkWeatherShelter,
  doesBlockWeather,
  findNearestBedRespawn,
  getWeatherWindVector,
  isPointExposedToWeather,
  PLAYER_CRAWL_HEIGHT,
  PLAYER_STAND_HEIGHT,
  stepWeatherDropSubsteps,
  TAME_CONFIG,
  tryIgniteNetherPortal,
  MAX_OXYGEN,
  WATER_SPEED_MULT,
  WEATHER_DURATION_SEC,
  VILLAGE_FARM_EXTRA_WIDTH,
  canEnterLoveMode,
  findBreedingPartner,
  createBabyMobFromParents,
  findNearbyGrassToClear,
  findDamagedVillageTile,
  isMinerMineableBlock,
  collectMinerOre,
  stepMinerVillagerCraft,
  resolveNextFurnitureState,
} from './rules';
import {
  BiomeType,
  BlockId,
  DAY_LENGTH_SEC,
  DAY_PHASE_DURATION_SEC,
  DEFAULT_CONTROL_SETTINGS,
  FurnaceState,
  ItemStack,
  normalizeCharacterAppearance,
  WallId,
  WORLD_H,
  WORLD_W,
} from './types';
import { decodeRle, encodeRle, expandWorldEdge, generateNetherWorld, generateWorld, tileIndex } from './worldGen';

test('world generation creates all ores, village, villagers, iron golem, and safe spawn', () => {
  const { world, initialMobs } = generateWorld(12345);
  const seenBlocks = new Set<BlockId>();
  for (let i = 0; i < world.tiles.length; i++) {
    seenBlocks.add(world.tiles[i] as BlockId);
  }
  const requiredOres = [
    BlockId.COAL_ORE,
    BlockId.COPPER_ORE,
    BlockId.IRON_ORE,
    BlockId.GOLD_ORE,
    BlockId.REDSTONE_ORE,
    BlockId.LAPIS_ORE,
    BlockId.EMERALD_ORE,
    BlockId.DIAMOND_ORE,
    BlockId.OBSIDIAN,
    BlockId.LAVA,
    BlockId.WATER,
  ];
  for (const ore of requiredOres) {
    assert.equal(seenBlocks.has(ore), true, `Expected world to contain block id ${ore}`);
  }

  // Spawn must stand on solid ground with clear air above
  const sx = Math.floor(world.spawnX);
  const sy = Math.floor(world.spawnY);
  assert.notEqual(world.tiles[tileIndex(sx, sy)], BlockId.AIR);
  assert.equal(world.tiles[tileIndex(sx, sy - 1)], BlockId.AIR);
  assert.equal(world.tiles[tileIndex(sx, sy - 2)], BlockId.AIR);

  // Village must have >= 4 villagers and an iron golem
  const villagers = initialMobs.filter((m) => m.kind === 'villager');
  const golems = initialMobs.filter((m) => m.kind === 'iron_golem');
  assert.ok(villagers.length >= 4, 'Expected at least 4 villagers');
  assert.ok(golems.length >= 1, 'Expected at least 1 iron golem');
  assert.ok(Object.keys(world.chests).length >= 2, 'Expected village chests with loot');
});

test('RLE encode/decode round-trips world tile arrays faithfully', () => {
  const src = new Uint8Array([0, 0, 0, 1, 1, 3, 2, 2, 2, 2, 2, 24, 5, 5]);
  const encoded = encodeRle(src);
  const decoded = decodeRle(encoded, src.length);
  assert.deepEqual(Array.from(decoded), Array.from(src));
});

test('inventory stacking, crafting planks & table tools', () => {
  const inv: (ItemStack | null)[] = new Array(10).fill(null);
  addItemToInventory(inv, 'oak_log', 2);
  assert.equal(countItem(inv, 'oak_log'), 2);

  const planksRecipe = RECIPES.find((r) => r.id === 'planks')!;
  assert.equal(craftRecipe(inv, planksRecipe, false), true);
  assert.equal(countItem(inv, 'oak_log'), 1);
  assert.equal(countItem(inv, 'oak_planks'), 4);

  const tableRecipe = RECIPES.find((r) => r.id === 'crafting_table')!;
  assert.equal(craftRecipe(inv, tableRecipe, false), true);
  assert.equal(countItem(inv, 'crafting_table'), 1);

  // Pickaxe requires crafting table
  const stonePick = RECIPES.find((r) => r.id === 'stone_pickaxe')!;
  addItemToInventory(inv, 'cobblestone', 3);
  addItemToInventory(inv, 'stick', 2);
  assert.equal(craftRecipe(inv, stonePick, false), false);
  assert.equal(craftRecipe(inv, stonePick, true), true);
  assert.equal(countItem(inv, 'stone_pickaxe'), 1);
});

test('mining speed & harvest tier enforcement', () => {
  assert.equal(canHarvestDrop(BlockId.DIAMOND_ORE, 'hand'), false);
  assert.equal(canHarvestDrop(BlockId.DIAMOND_ORE, 'wood_pickaxe'), false);
  assert.equal(canHarvestDrop(BlockId.DIAMOND_ORE, 'iron_pickaxe'), true);
  assert.equal(canHarvestDrop(BlockId.OBSIDIAN, 'iron_pickaxe'), false);
  assert.equal(canHarvestDrop(BlockId.OBSIDIAN, 'diamond_pickaxe'), true);

  const handStone = getMiningDuration(BlockId.STONE, null);
  const ironStone = getMiningDuration(BlockId.STONE, 'iron_pickaxe');
  assert.ok(ironStone < handStone * 0.25);
});

test('furnace smelting consumes fuel and produces ingot', () => {
  const furnace: FurnaceState = {
    key: '10,40',
    input: { id: 'raw_iron', count: 1 },
    fuel: { id: 'coal', count: 1 },
    output: null,
    burnTime: 0,
    maxBurnTime: 1,
    cookProgress: 0,
    cookTime: 4,
  };
  for (let i = 0; i < 45; i++) {
    stepFurnace(furnace, 0.1);
  }
  assert.equal(furnace.input, null);
  assert.deepEqual(furnace.output, { id: 'iron_ingot', count: 1 });
  assert.ok(furnace.burnTime > 0);
});

test('armor defense reduces incoming damage & villager trading exchanges items', () => {
  const fullDiamondDefense = getArmorDefense({
    helmet: { id: 'diamond_helmet', count: 1 },
    chestplate: { id: 'diamond_chestplate', count: 1 },
    leggings: { id: 'diamond_leggings', count: 1 },
    boots: { id: 'diamond_boots', count: 1 },
  });
  assert.equal(fullDiamondDefense, 20);
  const dmg = computeIncomingDamage(10, fullDiamondDefense);
  assert.ok(dmg < 5 && dmg >= 1);

  const inv: (ItemStack | null)[] = new Array(8).fill(null);
  addItemToInventory(inv, 'wheat', 6);
  const farmerTrades = createVillagerTrades('farmer');
  const sellWheat = farmerTrades[0];
  assert.equal(executeTrade(inv, sellWheat), true);
  assert.equal(countItem(inv, 'wheat'), 0);
  assert.equal(countItem(inv, 'emerald'), 1);
  assert.equal(sellWheat.uses, 1);
  assert.equal(consumeItem(inv, 'emerald', 1), true);
});

test('four seasons cycle every 3 days and seasonal weather probabilities reflect each season', () => {
  assert.equal(getSeasonForDay(1), 'spring');
  assert.equal(getSeasonForDay(3), 'spring');
  assert.equal(getSeasonForDay(4), 'summer');
  assert.equal(getSeasonForDay(7), 'autumn');
  assert.equal(getSeasonForDay(10), 'winter');
  assert.equal(getSeasonForDay(13), 'spring');

  assert.equal(rollWeatherForSeason('winter', 0.2), 'clear');
  assert.equal(rollWeatherForSeason('winter', 0.4), 'snow');
  assert.equal(rollWeatherForSeason('winter', 0.99), 'snow');

  assert.equal(rollWeatherForSeason('summer', 0.55), 'clear');
  assert.equal(rollWeatherForSeason('summer', 0.95), 'thunder');

  assert.equal(rollWeatherForSeason('spring', 0.55), 'rain');
  assert.equal(rollWeatherForSeason('autumn', 0.45), 'rain');
});

test('all basic crafting table recipes reference valid items and pack/unpack mineral blocks', () => {
  assert.ok(RECIPES.length >= 65, `Expected comprehensive recipe list, got ${RECIPES.length}`);
  for (const r of RECIPES) {
    assert.ok(ITEM_DEFS[r.output.id], `Missing output ItemDef for recipe ${r.id}: ${r.output.id}`);
    for (const ing of r.ingredients) {
      assert.ok(ITEM_DEFS[ing.id], `Missing ingredient ItemDef for recipe ${r.id}: ${ing.id}`);
    }
  }
  const inv: (ItemStack | null)[] = new Array(12).fill(null);
  addItemToInventory(inv, 'iron_ingot', 9);
  const ironBlock = RECIPES.find((r) => r.id === 'iron_block')!;
  const ironUnpack = RECIPES.find((r) => r.id === 'iron_unpack')!;
  assert.equal(craftRecipe(inv, ironBlock, true), true);
  assert.equal(countItem(inv, 'iron_block'), 1);
  assert.equal(countItem(inv, 'iron_ingot'), 0);
  assert.equal(craftRecipe(inv, ironUnpack, false), true);
  assert.equal(countItem(inv, 'iron_ingot'), 9);

  addItemToInventory(inv, 'bone', 1);
  const boneMeal = RECIPES.find((r) => r.id === 'bone_meal')!;
  assert.equal(craftRecipe(inv, boneMeal, false), true);
  assert.equal(countItem(inv, 'bone_meal'), 3);
});

test('expanded 1024x192 world is deterministic per seed, has multiple biomes/villages/golems, and places iron ore near blacksmith', () => {
  const a1 = generateWorld('VietNam2026');
  const a2 = generateWorld('VietNam2026');
  const b = generateWorld('KimCuong999');

  assert.equal(a1.world.width, 1080);
  assert.equal(a1.world.height, 1080);
  assert.equal(a1.world.seed, a2.world.seed);
  assert.equal(a1.world.villageX, a2.world.villageX);
  assert.deepEqual(Array.from(a1.world.tiles.slice(0, 5000)), Array.from(a2.world.tiles.slice(0, 5000)));

  assert.notEqual(a1.world.seed, b.world.seed);
  let diffTiles = 0;
  for (let i = 0; i < a1.world.tiles.length; i += 37) {
    if (a1.world.tiles[i] !== b.world.tiles[i]) diffTiles++;
  }
  assert.ok(diffTiles > 50, `Expected distinct seeds to produce different terrain, got ${diffTiles} diffs`);

  const uniqueBiomes = new Set(a1.world.biomes);
  assert.ok(uniqueBiomes.size >= 3, `Expected >= 3 distinct random biomes across 1024 map, got ${uniqueBiomes.size}`);

  const villagers = a1.initialMobs.filter((m) => m.kind === 'villager');
  const golems = a1.initialMobs.filter((m) => m.kind === 'iron_golem');
  assert.ok(villagers.length >= 10, `Expected >= 10 villagers across main + 4 outpost villages, got ${villagers.length}`);
  assert.ok(golems.length >= 5, `Expected >= 5 Iron Golems defending villages, got ${golems.length}`);

  const smith = a1.initialMobs.find((m) => m.kind === 'villager' && m.profession === 'blacksmith');
  assert.ok(smith, 'Expected a blacksmith villager');
  let foundIronNearSmith = false;
  for (let dx = -20; dx <= 20 && !foundIronNearSmith; dx++) {
    for (let dy = -6; dy <= 6 && !foundIronNearSmith; dy++) {
      const tx = Math.floor(smith.x) + dx;
      const ty = Math.floor(smith.y) + dy;
      if (tx >= 0 && tx < a1.world.width && ty >= 0 && ty < a1.world.height) {
        if (a1.world.tiles[tileIndex(tx, ty)] === BlockId.IRON_ORE) {
          foundIronNearSmith = true;
        }
      }
    }
  }
  assert.equal(foundIronNearSmith, true, 'Expected exposed IRON_ORE near blacksmith so he can mine iron ore');
});

test('day/night transitions take 5 min each direction (600s cycle) and seasons rotate every 15 min (900s)', () => {
  assert.equal(DAY_LENGTH_SEC, 600);
  assert.equal(DAY_PHASE_DURATION_SEC, 300);
  assert.equal(SEASON_DURATION_SEC, 900);
  assert.equal(WEATHER_DURATION_SEC, 180);

  let state: import('./rules').CycleState = {
    season: 'spring',
    weather: 'clear',
    seasonTimer: SEASON_DURATION_SEC,
    weatherTimer: WEATHER_DURATION_SEC,
  };

  // After 179s: still spring and clear
  let r = advanceSeasonAndWeather(state, 179, () => 0.7);
  assert.equal(r.seasonChanged, false);
  assert.equal(r.weatherChanged, false);
  state = r.next;

  // +1s -> 180s: seasonal random weather rolls!
  r = advanceSeasonAndWeather(state, 1, () => 0.7);
  assert.equal(r.seasonChanged, false);
  assert.equal(r.weatherChanged, true);
  assert.equal(r.next.weather, 'rain');
  state = r.next;

  // Advance remaining 720s -> hits 900s: automatically rotates to Summer!
  r = advanceSeasonAndWeather(state, 720, () => 0.2);
  assert.equal(r.seasonChanged, true);
  assert.equal(r.next.season, 'summer');
  assert.equal(r.next.weather, 'clear');
});

test('mobs, villagers, and animals jump when blocked on ground and flip direction if stuck against tall wall', () => {
  const jumpRes = computeMobObstacleAction({
    desiredVx: 2.0,
    blockedX: true,
    onGround: true,
    inWater: false,
    sleeping: false,
    stuckTimer: 0,
    dt: 0.05,
    canTurnAround: true,
  });
  assert.equal(jumpRes.shouldJump, true);
  assert.equal(jumpRes.flipDir, false);

  const sleepingRes = computeMobObstacleAction({
    desiredVx: 2.0,
    blockedX: true,
    onGround: true,
    inWater: false,
    sleeping: true,
    stuckTimer: 0,
    dt: 0.05,
    canTurnAround: true,
  });
  assert.equal(sleepingRes.shouldJump, false);

  const swimRes = computeMobObstacleAction({
    desiredVx: 1.5,
    blockedX: true,
    onGround: false,
    inWater: true,
    stuckTimer: 0,
    dt: 0.05,
    canTurnAround: true,
  });
  assert.equal(swimRes.shouldSwimUp, true);

  const turnRes = computeMobObstacleAction({
    desiredVx: 1.5,
    blockedX: true,
    onGround: true,
    inWater: false,
    stuckTimer: 1.32,
    dt: 0.1,
    canTurnAround: true,
  });
  assert.equal(turnRes.flipDir, true);
});

test('water and lava obey gravity, spread on solid floor, cool into obsidian/cobble, and drain when source removed', () => {
  const W = 12;
  const H = 8;
  const tiles = new Uint8Array(W * H);
  const levels = new Uint8Array(W * H);
  // Solid floor at y = 5
  for (let x = 0; x < W; x++) tiles[5 * W + x] = BlockId.STONE;

  // Water source at (5, 2) hanging in mid-air
  tiles[2 * W + 5] = BlockId.WATER;
  levels[2 * W + 5] = 0;

  // Step 1 -> falls straight down to (5, 3), NOT sideways!
  stepFluidWindow(tiles, levels, W, H, 0, W - 1, 0, H - 1, 'water');
  assert.equal(tiles[3 * W + 5], BlockId.WATER);
  assert.equal(tiles[2 * W + 4], BlockId.AIR);
  assert.equal(tiles[2 * W + 6], BlockId.AIR);

  // Step 2 -> falls straight down onto floor at (5, 4)
  stepFluidWindow(tiles, levels, W, H, 0, W - 1, 0, H - 1, 'water');
  assert.equal(tiles[4 * W + 5], BlockId.WATER);

  // Step 3 -> resting on stone floor at y=5, spreads horizontally to x=4 and x=6!
  stepFluidWindow(tiles, levels, W, H, 0, W - 1, 0, H - 1, 'water');
  assert.equal(tiles[4 * W + 4], BlockId.WATER);
  assert.equal(tiles[4 * W + 6], BlockId.WATER);

  // Place lava source at (3, 4) so flowing water meets it -> forms OBSIDIAN!
  tiles[4 * W + 3] = BlockId.LAVA;
  levels[4 * W + 3] = 0;
  const meet = stepFluidWindow(tiles, levels, W, H, 0, W - 1, 0, H - 1, 'water');
  assert.equal(tiles[4 * W + 3], BlockId.OBSIDIAN);
  assert.ok(meet.obsidianEvents.length >= 1);

  // Remove water source -> flowing cell below drains back to AIR
  tiles[2 * W + 5] = BlockId.AIR;
  stepFluidWindow(tiles, levels, W, H, 0, W - 1, 0, H - 1, 'water');
  assert.equal(tiles[3 * W + 5], BlockId.AIR);
});

test('block sound materials map wood, dirt, grass, sand, snow, wool, metal, leaves, glass, and stone accurately', () => {
  assert.equal(getBlockSoundMaterial(BlockId.OAK_LOG), 'wood');
  assert.equal(getBlockSoundMaterial(BlockId.DIRT), 'dirt');
  assert.equal(getBlockSoundMaterial(BlockId.GRASS), 'grass');
  assert.equal(getBlockSoundMaterial(BlockId.SNOW_GRASS), 'snow');
  assert.equal(getBlockSoundMaterial(BlockId.WOOL), 'wool');
  assert.equal(getBlockSoundMaterial(BlockId.IRON_BLOCK), 'metal');
  assert.equal(getBlockSoundMaterial(BlockId.SAND), 'sand');
  assert.equal(getBlockSoundMaterial(BlockId.OAK_LEAVES), 'leaves');
  assert.equal(getBlockSoundMaterial(BlockId.GLASS), 'glass');
  assert.equal(getBlockSoundMaterial(BlockId.DIAMOND_ORE), 'stone');
});

test('computeSpatialAudio attenuates volume by distance and pans left/right accurately', () => {
  const center = computeSpatialAudio(0, 0, 20);
  assert.equal(center.volume, 1);
  assert.equal(center.pan, 0);

  const left = computeSpatialAudio(-8, 0, 20);
  assert.ok(left.pan < -0.5, `Expected negative pan for left sound, got ${left.pan}`);
  assert.ok(left.volume > 0.2 && left.volume < 0.8);

  const right = computeSpatialAudio(8, 0, 20);
  assert.ok(right.pan > 0.5, `Expected positive pan for right sound, got ${right.pan}`);
  assert.equal(Math.abs(right.volume - left.volume) < 0.001, true);

  const far = computeSpatialAudio(25, 0, 20);
  assert.equal(far.volume, 0);
});

test('underwater speed slows entities and oxygen drains/drowns/recovers like Minecraft', () => {
  assert.ok(WATER_SPEED_MULT > 0 && WATER_SPEED_MULT < 0.5);

  let ox = MAX_OXYGEN;
  let timer = 0;
  // Drain for 9.5 seconds underwater -> still alive, no drown damage yet
  let r = stepOxygenState({ oxygen: ox, maxOxygen: MAX_OXYGEN, headInWater: true, drownTimer: timer, dt: 9.5 });
  assert.equal(r.shouldDrownDamage, false);
  assert.ok(r.nextOxygen > 0 && r.nextOxygen < 1);
  ox = r.nextOxygen;
  timer = r.nextDrownTimer;

  // Next 1 second runs oxygen out to 0
  r = stepOxygenState({ oxygen: ox, maxOxygen: MAX_OXYGEN, headInWater: true, drownTimer: timer, dt: 1.0 });
  assert.equal(r.nextOxygen, 0);
  ox = r.nextOxygen;
  timer = r.nextDrownTimer;

  // Staying submerged for 1.0s at 0 oxygen triggers drowning damage!
  r = stepOxygenState({ oxygen: ox, maxOxygen: MAX_OXYGEN, headInWater: true, drownTimer: timer, dt: 1.0 });
  assert.equal(r.shouldDrownDamage, true);

  // Surfacing refills oxygen rapidly and resets drown timer
  r = stepOxygenState({ oxygen: 0, maxOxygen: MAX_OXYGEN, headInWater: false, drownTimer: 0.8, dt: 1.5 });
  assert.equal(r.shouldDrownDamage, false);
  assert.equal(r.nextDrownTimer, 0);
  assert.ok(r.nextOxygen > 4);
});

test('stepSleepTransition glides smoothly across midnight into morning daybreak', () => {
  const start = { active: true, progress: 0, startTimeOfDay: 0.72, targetTimeOfDay: 0.08 };
  const mid = stepSleepTransition(start, 1.9, 3.8);
  assert.equal(mid.active, true);
  assert.equal(mid.finished, false);
  assert.ok(Math.abs(mid.progress - 0.5) < 0.01);
  // Midpoint between 0.72 -> 0.08 forward (+0.36) is 0.90!
  assert.ok(Math.abs(mid.currentTimeOfDay - 0.9) < 0.02, `Expected ~0.90 midnight-to-dawn, got ${mid.currentTimeOfDay}`);

  const end = stepSleepTransition(
    { active: true, progress: mid.progress, startTimeOfDay: 0.72, targetTimeOfDay: 0.08 },
    2.0,
    3.8
  );
  assert.equal(end.finished, true);
  assert.equal(end.active, false);
  assert.equal(end.currentTimeOfDay, 0.08);
});

test('computeHeadPitch aims upward for overhead blocks, downward underfoot, and clamps extremes', () => {
  const up = computeHeadPitch(10, 38, 11, 35);
  const ahead = computeHeadPitch(10, 38, 12, 38);
  const down = computeHeadPitch(10, 38, 10.5, 42);
  assert.ok(up < -0.5, `Expected upward pitch < -0.5, got ${up}`);
  assert.equal(Math.abs(ahead) < 0.01, true);
  assert.ok(down > 0.5, `Expected downward pitch > 0.5, got ${down}`);
  assert.ok(Math.abs(computeHeadPitch(10, 38, 10, 0)) <= 0.85);
});

test('stepCreeperFuse only ignites when very close, defuses on retreat, and explodes only if player stays close', () => {
  // Too far away: stays calm
  let r = stepCreeperFuse({ distToPlayer: 3.1, telegraphTimer: 0, dt: 0.1 });
  assert.equal(r.shouldHiss, false);
  assert.equal(r.fusing, false);
  assert.equal(r.nextTimer, 0);

  // Player walks very close (< 2.2 blocks): starts fuse + hisses
  r = stepCreeperFuse({ distToPlayer: 1.8, telegraphTimer: 0, dt: 0.05 });
  assert.equal(r.shouldHiss, true);
  assert.equal(r.fusing, true);
  assert.equal(r.shouldExplode, false);
  assert.ok(r.nextTimer > 1.0);

  // Player retreats past cancel radius (> 4.2 blocks): cancels/defuses smoothly
  r = stepCreeperFuse({ distToPlayer: 4.5, telegraphTimer: r.nextTimer, dt: 0.1 });
  assert.equal(r.stopped, true);
  assert.equal(r.fusing, false);
  assert.equal(r.shouldExplode, false);
  assert.equal(r.nextTimer, 0);

  // Player stays close until fuse finishes: explodes!
  r = stepCreeperFuse({ distToPlayer: 1.5, telegraphTimer: 0.2, dt: 0.25 });
  assert.equal(r.shouldExplode, true);
  assert.equal(r.nextTimer, 0);
});

test('isEntityTouchingCactus detects walking beside cactus and deals half a heart (1 HP)', () => {
  assert.equal(CACTUS_DAMAGE, 1);
  const grid = (tx: number, ty: number) => (tx === 10 && (ty === 38 || ty === 39) ? BlockId.CACTUS : BlockId.AIR);
  // Brushing right beside tile 10
  const hit = isEntityTouchingCactus(9.6, 40, 0.72, 1.8, grid);
  assert.equal(hit, 10.5);
  // Clear space away from cactus
  const miss = isEntityTouchingCactus(8.2, 40, 0.72, 1.8, grid);
  assert.equal(miss, null);
});

test('pickGolemTarget prioritizes hostile monster closest to villagers and ignores passive mobs', () => {
  const golem = { x: 100, y: 40, homeX: 100 };
  const mobs = [
    { id: 1, x: 104, y: 40, kind: 'cow', hostile: false, deadTimer: 0 },
    { id: 2, x: 105, y: 40, kind: 'zombie', hostile: true, deadTimer: 0 },
    { id: 3, x: 112, y: 40, kind: 'villager', hostile: false, deadTimer: 0 },
    { id: 4, x: 113, y: 40, kind: 'skeleton', hostile: true, deadTimer: 0 },
  ];
  const target = pickGolemTarget(golem, mobs);
  assert.ok(target, 'Expected golem to pick a hostile target');
  assert.equal(target.id, 4, 'Golem must prioritize skeleton threatening the villager over closer stray zombie');
});

test('distinct seeds randomize village house positions and layouts rather than one fixed template', () => {
  const w1 = generateWorld('SeedAlpha');
  const w2 = generateWorld('SeedBeta');
  const layoutSig = (w: ReturnType<typeof generateWorld>) => {
    const startX = Math.floor(w.world.villageX - 28);
    const villagers = w.initialMobs
      .filter((m) => m.kind === 'villager' && Math.abs(m.x - w.world.villageX) < 35)
      .map((m) => `${m.profession}:${Math.round(m.x - startX)}`)
      .sort()
      .join(',');
    return villagers;
  };
  assert.notEqual(layoutSig(w1), layoutSig(w2), 'Expected different seeds to shuffle village building & villager layouts');
});

test('shouldVillagerSleep keeps villagers awake without a bed and only sleeps when reaching a real bed at night', () => {
  assert.equal(
    shouldVillagerSleep({ isNight: true, wakeTimer: 0, hasValidBed: false, distX: 0, distY: 0 }),
    'awake'
  );
  assert.equal(
    shouldVillagerSleep({ isNight: true, wakeTimer: 0, hasValidBed: true, distX: 4, distY: 0 }),
    'walk_to_bed'
  );
  assert.equal(
    shouldVillagerSleep({ isNight: true, wakeTimer: 0, hasValidBed: true, distX: 0.2, distY: 0.1 }),
    'sleep'
  );
  assert.equal(
    shouldVillagerSleep({ isNight: false, wakeTimer: 0, hasValidBed: true, distX: 0, distY: 0 }),
    'awake'
  );
});

test('planVillagerDoorAction opens closed doors ahead and closes them behind when doorway is clear', () => {
  let door: BlockId = BlockId.DOOR_CLOSED;
  const getBlock = (tx: number, ty: number) => (tx === 10 && ty === 39 ? door : BlockId.AIR);

  const openStep = planVillagerDoorAction({
    x: 9.4,
    y: 40,
    vx: 1.6,
    facing: 1,
    sleeping: false,
    getBlock,
    isDoorwayOccupied: () => false,
  });
  assert.deepEqual(openStep.openTile, { x: 10, y: 39 });
  assert.deepEqual(openStep.nextLastDoor, { x: 10, y: 39 });
  assert.equal(openStep.closeTile, null);
  door = BlockId.DOOR_OPEN;

  const insideStep = planVillagerDoorAction({
    x: 10.6,
    y: 40,
    vx: 1.6,
    facing: 1,
    sleeping: false,
    lastDoorX: 10,
    lastDoorY: 39,
    getBlock,
    isDoorwayOccupied: () => false,
  });
  assert.equal(insideStep.closeTile, null);
  assert.deepEqual(insideStep.nextLastDoor, { x: 10, y: 39 });

  const blockedStep = planVillagerDoorAction({
    x: 12.2,
    y: 40,
    vx: 1.6,
    facing: 1,
    sleeping: false,
    lastDoorX: 10,
    lastDoorY: 39,
    getBlock,
    isDoorwayOccupied: () => true,
  });
  assert.equal(blockedStep.closeTile, null);
  assert.deepEqual(blockedStep.nextLastDoor, { x: 10, y: 39 });

  const closeStep = planVillagerDoorAction({
    x: 12.2,
    y: 40,
    vx: 1.6,
    facing: 1,
    sleeping: false,
    lastDoorX: 10,
    lastDoorY: 39,
    getBlock,
    isDoorwayOccupied: () => false,
  });
  assert.deepEqual(closeStep.closeTile, { x: 10, y: 39 });
  assert.equal(closeStep.nextLastDoor, null);
});

test('all 24 Minecraft Overworld biomes are labeled and generated across the world', () => {
  const allBiomes = Object.keys(BIOME_LABELS) as BiomeType[];
  assert.equal(allBiomes.length, 24);
  const { world } = generateWorld(12345);
  const seen = new Set(world.biomes);
  for (const b of allBiomes) {
    assert.ok(seen.has(b), `Missing biome ${b} in generated world`);
  }
});

test('Nether Portal and all iconic Minecraft structures are generated and recorded', () => {
  const { world } = generateWorld(12345);
  assert.ok(Array.isArray(world.structures) && world.structures.length >= 20);
  const kinds = new Set(world.structures!.map((s) => s.kind));
  const required = [
    'village',
    'nether_portal',
    'ruined_portal',
    'desert_pyramid',
    'desert_well',
    'jungle_temple',
    'igloo',
    'witch_hut',
    'pillager_outpost',
    'woodland_mansion',
    'ocean_monument',
    'ocean_ruin',
    'shipwreck',
    'trail_ruins',
    'stronghold',
    'ancient_city',
    'nether_fortress',
    'bastion_remnant',
    'mineshaft',
    'dungeon',
    'amethyst_geode',
  ];
  for (const k of required) {
    assert.ok(kinds.has(k as any), `Missing structure kind: ${k}`);
  }
  const seenBlocks = new Set<BlockId>();
  for (let i = 0; i < world.tiles.length; i++) seenBlocks.add(world.tiles[i] as BlockId);
  assert.ok(seenBlocks.has(BlockId.NETHER_PORTAL), 'World must contain lit NETHER_PORTAL tiles');
  assert.ok(seenBlocks.has(BlockId.END_PORTAL), 'World must contain END_PORTAL tiles inside stronghold');
  assert.ok(seenBlocks.has(BlockId.END_PORTAL_FRAME), 'World must contain END_PORTAL_FRAME tiles');
  assert.ok(seenBlocks.has(BlockId.SCULK), 'World must contain SCULK tiles inside ancient city');
  assert.ok(seenBlocks.has(BlockId.AMETHYST_BLOCK), 'World must contain AMETHYST_BLOCK tiles inside geode');
});

test('melon_seeds is craftable and maps to plantable MELON_STEM block', () => {
  assert.equal(ITEM_DEFS.melon_seeds?.blockId, BlockId.MELON_STEM);
  assert.ok(RECIPES.some((r) => r.id === 'melon_seeds_from_slice'));
  assert.equal(BLOCK_DEFS[BlockId.MELON_STEM]?.solid, false);
});

test('isPlayerInCave detects underground caverns and rock caves while excluding villager wooden/cobble houses', () => {
  // Deep cave below y=54
  assert.equal(
    isPlayerInCave({
      playerX: 50,
      playerY: 85,
      getTile: () => ({ tile: BlockId.AIR, wall: WallId.STONE }),
    }),
    true
  );
  // Mountain rock tunnel near surface (y=35) with stone roof & wall
  assert.equal(
    isPlayerInCave({
      playerX: 50,
      playerY: 35,
      getTile: (_tx, ty) => ({
        tile: ty <= 31 ? BlockId.STONE : BlockId.AIR,
        wall: WallId.STONE,
      }),
    }),
    true
  );
  // Inside a built village house (planks wall) -> NOT a cave
  assert.equal(
    isPlayerInCave({
      playerX: 50,
      playerY: 39,
      getTile: () => ({ tile: BlockId.AIR, wall: WallId.PLANKS }),
    }),
    false
  );
  // Open sky surface
  assert.equal(
    isPlayerInCave({
      playerX: 50,
      playerY: 39,
      getTile: () => ({ tile: BlockId.AIR, wall: WallId.NONE }),
    }),
    false
  );
});

test('isVillagerGoHomeTime and isBedClaimedByOther enforce dusk return and unique bed ownership', () => {
  assert.equal(isVillagerGoHomeTime(0.25), false); // noon
  assert.equal(isVillagerGoHomeTime(0.49), true); // dusk -> walk home
  assert.equal(isVillagerGoHomeTime(0.75), true); // midnight
  assert.equal(isVillagerGoHomeTime(0.02), true); // pre-dawn

  const mobs = [
    { id: 1, kind: 'villager', deadTimer: 0, bedX: 100, bedY: 39 },
    { id: 2, kind: 'villager', deadTimer: 0.2, bedX: 110, bedY: 39 },
  ];
  assert.equal(isBedClaimedByOther(100, 39, 99, mobs), true);
  assert.equal(isBedClaimedByOther(100, 39, 1, mobs), false);
  assert.equal(isBedClaimedByOther(110, 39, 99, mobs), false);
});

test('every villager generated in a world owns a dedicated house bed tile and obeys Minecraft ore placement rules', () => {
  const { world, initialMobs } = generateWorld('MinecraftOreAndVillage');
  const villagers = initialMobs.filter((m) => m.kind === 'villager');
  assert.ok(villagers.length >= 6);

  const bedKeys = new Set<string>();
  for (const v of villagers) {
    assert.ok(v.bedX !== undefined && v.bedY !== undefined, `Villager ${v.villagerName} must have bed coords`);
    assert.equal(
      world.tiles[tileIndex(v.bedX!, v.bedY!)],
      BlockId.BED,
      `Villager ${v.villagerName} bed must point to real BlockId.BED`
    );
    const key = `${v.bedX},${v.bedY}`;
    assert.equal(bedKeys.has(key), false, `Bed ${key} must belong to only one villager`);
    bedKeys.add(key);
  }

  let emeraldCount = 0;
  let diamondCount = 0;
  let mountainSurfaceIronCoal = 0;
  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      const b = world.tiles[tileIndex(x, y)] as BlockId;
      if (b === BlockId.EMERALD_ORE) {
        emeraldCount++;
        assert.equal(world.biomes[x], 'mountains', 'Emerald ore must only generate in mountains biome');
      }
      if (b === BlockId.DIAMOND_ORE) {
        diamondCount++;
        assert.ok(y >= Math.floor(WORLD_H * 0.75), `Diamond ore must only generate deep underground (got y=${y})`);
      }
      if (world.biomes[x] === 'mountains' && y < 48 && (b === BlockId.IRON_ORE || b === BlockId.COAL_ORE)) {
        mountainSurfaceIronCoal++;
      }
    }
  }
  assert.ok(emeraldCount >= 1, 'Expected at least 1 mountain emerald ore');
  assert.ok(diamondCount >= 4, 'Expected deep underground diamond ore');
  assert.ok(mountainSurfaceIronCoal >= 4, 'Expected coal/iron ore exposed in mountain peaks');
});

test('world generates all 8 biomes, distinct tree logs/leaves, and wild harvestable foods', () => {
  const { world } = generateWorld('EightBiomes2026');
  const seenBiomes = new Set<BiomeType>(world.biomes);
  const expectedBiomes: BiomeType[] = [
    'plains',
    'forest',
    'birch_forest',
    'taiga',
    'jungle',
    'savanna',
    'desert',
    'mountains',
  ];
  for (const b of expectedBiomes) {
    assert.equal(seenBiomes.has(b), true, `Expected world to include biome ${b}`);
  }

  const seenBlocks = new Set<BlockId>();
  for (let i = 0; i < world.tiles.length; i++) {
    seenBlocks.add(world.tiles[i] as BlockId);
  }
  assert.equal(seenBlocks.has(BlockId.BIRCH_LOG), true, 'Expected BIRCH_LOG trees');
  assert.equal(seenBlocks.has(BlockId.SPRUCE_LOG), true, 'Expected SPRUCE_LOG trees');
  assert.equal(seenBlocks.has(BlockId.ACACIA_LOG), true, 'Expected ACACIA_LOG trees');
  assert.equal(seenBlocks.has(BlockId.BERRY_BUSH), true, 'Expected wild BERRY_BUSH');
  assert.equal(seenBlocks.has(BlockId.CARROT_CROP), true, 'Expected CARROT_CROP');
  assert.equal(seenBlocks.has(BlockId.POTATO_CROP), true, 'Expected POTATO_CROP');
  assert.equal(seenBlocks.has(BlockId.MELON_BLOCK), true, 'Expected MELON_BLOCK');
});

test('cactus is non-solid so entities can walk through while still taking 1 HP prick damage', () => {
  assert.equal(BLOCK_DEFS[BlockId.CACTUS].solid, false);
  const grid = (tx: number, ty: number) => (tx === 12 && ty === 39 ? BlockId.CACTUS : BlockId.AIR);
  // Walking right through tile 12 center
  const hitThrough = isEntityTouchingCactus(12.5, 40, 0.72, 1.8, grid);
  assert.equal(hitThrough, 12.5);
  assert.equal(CACTUS_DAMAGE, 1);
});

test('passive animals and villagers swim upward in water while Iron Golems sink', () => {
  const friendlyKinds = ['cow', 'pig', 'sheep', 'chicken', 'villager'] as const;
  for (const kind of friendlyKinds) {
    const submerge = computeMobSwimAction({
      kind,
      headInWater: true,
      inWater: true,
      blockedX: false,
      currentVy: 2.0,
      aiDir: 0,
    });
    assert.ok(
      submerge.targetVy !== null && submerge.targetVy < 0,
      `Expected ${kind} to swim upward when head is submerged`
    );
    assert.ok(submerge.steerDir !== null, `Expected idle ${kind} in water to steer toward shore`);

    const bankHop = computeMobSwimAction({
      kind,
      headInWater: false,
      inWater: true,
      blockedX: true,
      currentVy: 0,
      aiDir: 1,
    });
    assert.equal(bankHop.hopOut, true, `Expected ${kind} to hop onto riverbank when blocked horizontally`);
  }

  // Iron Golem cannot swim and sinks steadily
  const golemSink = computeMobSwimAction({
    kind: 'iron_golem',
    headInWater: true,
    inWater: true,
    blockedX: true,
    currentVy: 0.5,
    aiDir: 1,
  });
  assert.ok(golemSink.targetVy !== null && golemSink.targetVy >= 2.2, 'Iron Golem should sink in water');
  assert.equal(golemSink.hopOut, false, 'Iron Golem should not hop swim');
  assert.equal(golemSink.steerDir, null);
});

test('villager dialogue produces player greetings and peer-to-peer chat pairs in Vietnamese', () => {
  const playerGreeting = pickVillagerDialogue({
    audience: 'player',
    profession: 'farmer',
    isNight: false,
    weather: 'clear',
    seedIndex: 1,
  });
  assert.ok(playerGreeting.text.length > 5);

  const peerPair = pickVillagerDialogue({
    audience: 'villager',
    seedIndex: 2,
  });
  assert.ok(peerPair.text.length > 5);
  assert.ok(peerPair.reply && peerPair.reply.length > 5);
});

test('harvestable foods, potato smelting, and new wood plank crafting recipes are valid', () => {
  for (const foodId of ['sweet_berries', 'carrot', 'potato', 'baked_potato', 'melon_slice']) {
    assert.ok(ITEM_DEFS[foodId]?.hunger && ITEM_DEFS[foodId].hunger! > 0, `Expected edible food ${foodId}`);
  }
  assert.equal(
    SMELT_RECIPES.some((r) => r.input === 'potato' && r.output === 'baked_potato'),
    true
  );

  const inv: (ItemStack | null)[] = new Array(8).fill(null);
  addItemToInventory(inv, 'birch_log', 1);
  const birchRecipe = RECIPES.find((r) => r.id === 'planks_birch')!;
  assert.equal(craftRecipe(inv, birchRecipe, false), true);
  assert.equal(countItem(inv, 'oak_planks'), 4);
});

test('isBedClaimedByOther forbids villagers from sharing a bed with each other or with a sleeping player', () => {
  const mobs = [{ id: 1, kind: 'villager', deadTimer: 0, bedX: 100, bedY: 39 }];
  assert.equal(isBedClaimedByOther(100, 39, 2, mobs), true);
  // Sleeping player occupying tile (120, 39) (player x=120.5, y=40 -> bed tile (120, 39))
  assert.equal(
    isBedClaimedByOther(120, 39, 2, mobs, { x: 120.5, y: 40, sleeping: true }),
    true
  );
  // Standing player near bed does NOT block sleeping villager unless player is actually sleeping there
  assert.equal(
    isBedClaimedByOther(120, 39, 2, mobs, { x: 120.5, y: 40, sleeping: false }),
    false
  );
});

test('every village house has doors on BOTH left and right walls and all Iron Golems spawn outdoors', () => {
  for (const seed of ['DualDoorSeedA', 'DualDoorSeedB']) {
    const { world, initialMobs } = generateWorld(seed);
    const villagers = initialMobs.filter((m) => m.kind === 'villager');
    const beds: { x: number; y: number }[] = [];
    for (const v of villagers) {
      if (v.bedX !== undefined && v.bedY !== undefined) {
        beds.push({ x: v.bedX, y: v.bedY });
      }
    }
    assert.ok(beds.length >= 6, `Expected at least 6 village beds, got ${beds.length}`);
    // Each village house containing a villager bed must have a DOOR_CLOSED to the left and a DOOR_CLOSED to the right!
    for (const bed of beds) {
      let leftDoor = false;
      let rightDoor = false;
      for (let dx = 1; dx <= 8; dx++) {
        if (bed.x - dx >= 0 && world.tiles[tileIndex(bed.x - dx, bed.y)] === BlockId.DOOR_CLOSED) {
          leftDoor = true;
          break;
        }
      }
      for (let dx = 1; dx <= 8; dx++) {
        if (bed.x + dx < WORLD_W && world.tiles[tileIndex(bed.x + dx, bed.y)] === BlockId.DOOR_CLOSED) {
          rightDoor = true;
          break;
        }
      }
      assert.equal(leftDoor, true, `Expected left door on house at bed (${bed.x}, ${bed.y})`);
      assert.equal(rightDoor, true, `Expected right door on house at bed (${bed.x}, ${bed.y})`);
    }

    const golems = initialMobs.filter((m) => m.kind === 'iron_golem');
    assert.ok(golems.length >= 5);
    const getTileWall = (tx: number, ty: number) => ({
      tile: world.tiles[tileIndex(tx, ty)] as BlockId,
      wall: world.walls[tileIndex(tx, ty)] as WallId,
    });
    for (const g of golems) {
      const gx = Math.floor(g.x);
      const gy = Math.floor(g.y);
      assert.equal(
        isClearOutsideSpot(gx, gy, WORLD_W, WORLD_H, getTileWall),
        true,
        `Expected Iron Golem #${g.id} at (${gx}, ${gy}) to spawn outside houses on clear ground`
      );
    }
  }
});

test('sprinting accelerates hunger drain and thirst decays/dehydrates faster in desert & sprinting', () => {
  const idleDrain = getHungerDrainRate({ moving: false, sprinting: false, isCreativeOrPeaceful: false });
  const walkDrain = getHungerDrainRate({ moving: true, sprinting: false, isCreativeOrPeaceful: false });
  const sprintDrain = getHungerDrainRate({ moving: true, sprinting: true, isCreativeOrPeaceful: false });
  assert.ok(sprintDrain > walkDrain * 3, 'Expected sprinting to drain hunger significantly faster than walking');
  assert.ok(walkDrain > idleDrain);
  assert.equal(getHungerDrainRate({ moving: true, sprinting: true, isCreativeOrPeaceful: true }), 0);

  const plainsWalk = stepThirstState({
    thirst: MAX_THIRST,
    maxThirst: MAX_THIRST,
    dehydrationTimer: 0,
    moving: true,
    sprinting: false,
    biome: 'plains',
    mode: 'survival',
    peaceful: false,
    dt: 10,
  });
  const desertSprint = stepThirstState({
    thirst: MAX_THIRST,
    maxThirst: MAX_THIRST,
    dehydrationTimer: 0,
    moving: true,
    sprinting: true,
    biome: 'desert',
    mode: 'survival',
    peaceful: false,
    dt: 10,
  });
  assert.ok(desertSprint.nextThirst < plainsWalk.nextThirst, 'Expected desert sprinting to dehydrate faster');

  const dmgTick = stepThirstState({
    thirst: 0,
    maxThirst: MAX_THIRST,
    dehydrationTimer: 3.4,
    moving: false,
    sprinting: false,
    biome: 'plains',
    mode: 'survival',
    peaceful: false,
    dt: 0.2,
  });
  assert.equal(dmgTick.shouldDehydrateDamage, true);
});

test('deep pit vignette stays OFF at surface night and activates ONLY deep underground or in deep pits', () => {
  assert.equal(isDeepPitVignetteActive({ playerY: 39, surfaceY: 39 }), false);
  assert.equal(isDeepPitVignetteActive({ playerY: 45, surfaceY: 39 }), false);
  assert.equal(isDeepPitVignetteActive({ playerY: 50, surfaceY: 39 }), true);
  assert.equal(isDeepPitVignetteActive({ playerY: 52, surfaceY: 45 }), false);
  assert.equal(isDeepPitVignetteActive({ playerY: 56, surfaceY: 45 }), true);

  // Default HUD customization settings check
  assert.equal(DEFAULT_CONTROL_SETTINGS.actionSide, 'right');
  assert.equal(DEFAULT_CONTROL_SETTINGS.utilitySide, 'right');
  assert.equal(DEFAULT_CONTROL_SETTINGS.buttonBottomOffset, 0);
});

test('all game audio assets have been removed and intro artwork is present', () => {
  assert.equal(fs.existsSync(path.resolve(process.cwd(), 'public/assets/sfx')), false);
  const introPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/Minecraft__Holiday_Game_Drop_2025_OV-PMP_1280x720_7ddb6c72.jpg'
  );
  assert.equal(fs.existsSync(introPath), true, 'Intro background image must exist on disk');
  assert.ok(fs.statSync(introPath).size > 50000, 'Intro image must be non-empty artwork');
});

test('Android fullscreen immersive build assets, manifest, workflow, and sticky system-UI patcher are valid', async () => {
  const manifestPath = path.resolve(process.cwd(), 'public/manifest.webmanifest');
  assert.equal(fs.existsSync(manifestPath), true);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.display, 'fullscreen');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);
  for (const icon of manifest.icons) {
    const iconDisk = path.resolve(process.cwd(), 'public', String(icon.src).replace(/^\//, ''));
    assert.equal(fs.existsSync(iconDisk), true, `Missing icon ${iconDisk}`);
  }

  assert.equal(fs.existsSync(path.resolve(process.cwd(), 'capacitor.config.json')), true);
  const workflowPath = path.resolve(process.cwd(), '.github/workflows/build-android.yml');
  assert.equal(fs.existsSync(workflowPath), true);
  const workflowText = fs.readFileSync(workflowPath, 'utf8');
  assert.ok(workflowText.includes('setup-android-immersive.mjs'));
  assert.ok(workflowText.includes('assembleDebug'));

  // Test immersive patcher against a temporary mock Android directory
  const tmpAndroid = fs.mkdtempSync(path.join(os.tmpdir(), 'mc2d-android-test-'));
  try {
    const javaDir = path.join(tmpAndroid, 'app', 'src', 'main', 'java', 'com', 'khoithegioi', 'mc2d');
    fs.mkdirSync(javaDir, { recursive: true });
    fs.writeFileSync(path.join(javaDir, 'MainActivity.java'), 'package com.khoithegioi.mc2d;\npublic class MainActivity {}\n');
    fs.writeFileSync(
      path.join(tmpAndroid, 'app', 'src', 'main', 'AndroidManifest.xml'),
      '<manifest><application android:theme="@style/AppTheme"></application></manifest>'
    );

    const mod = await import(path.resolve(process.cwd(), 'scripts/setup-android-immersive.mjs'));
    const res = mod.applyAndroidImmersiveConfig(tmpAndroid);
    assert.equal(res.applied, true);
    assert.equal(res.patchedActivities, 1);

    const patchedAct = fs.readFileSync(path.join(javaDir, 'MainActivity.java'), 'utf8');
    assert.ok(patchedAct.includes('BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE'));
    assert.ok(patchedAct.includes('SYSTEM_UI_FLAG_IMMERSIVE_STICKY'));
    assert.ok(patchedAct.includes('LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES'));

    const styles = fs.readFileSync(path.join(tmpAndroid, 'app', 'src', 'main', 'res', 'values', 'styles.xml'), 'utf8');
    assert.ok(styles.includes('android:windowFullscreen">true'));
  } finally {
    fs.rmSync(tmpAndroid, { recursive: true, force: true });
  }
});

test('isWithinPlacementReach strictly enforces max 4-block reach for placing, mining and attacking', () => {
  assert.equal(MAX_PLACE_REACH, 4.0);
  assert.equal(MAX_REACH, 4.0);
  // Player center at (10, 39.1); tile center is (tx + 0.5, ty + 0.5)
  assert.equal(isWithinPlacementReach(10, 40, 12, 38), true);
  assert.equal(isWithinPlacementReach(10, 40, 13, 38), true);
  assert.equal(isWithinPlacementReach(10, 40, 10, 35), true);
  assert.equal(isWithinPlacementReach(10, 40, 6, 38), true);
  // Beyond 4 blocks should fail
  assert.equal(isWithinPlacementReach(10, 40, 14, 38), false);
  assert.equal(isWithinPlacementReach(10, 40, 5, 38), false);
  assert.equal(isWithinPlacementReach(10, 40, 10, 34), false);
  assert.equal(isWithinPlacementReach(10, 40, 10, 44), false);
});

test('resolveMobRetaliationTarget locks onto living attacker and ignores self, dead, far, or expired targets', () => {
  const victim = { id: 1, x: 50, y: 40, hp: 20, deadTimer: 0, targetMobId: 2, retaliateTimer: 10 };
  const mobs = [
    victim,
    { id: 2, x: 56, y: 40, hp: 20, deadTimer: 0 },
    { id: 3, x: 52, y: 40, hp: 0, deadTimer: 0.4 },
    { id: 4, x: 100, y: 40, hp: 20, deadTimer: 0 },
  ];

  // Valid attacker within range
  const target = resolveMobRetaliationTarget(victim, mobs, 26);
  assert.ok(target);
  assert.equal(target.id, 2);

  // Dead attacker -> null
  assert.equal(resolveMobRetaliationTarget({ ...victim, targetMobId: 3 }, mobs, 26), null);

  // Too far away -> null
  assert.equal(resolveMobRetaliationTarget({ ...victim, targetMobId: 4 }, mobs, 26), null);

  // Self-target -> null
  assert.equal(resolveMobRetaliationTarget({ ...victim, targetMobId: 1 }, mobs, 26), null);

  // Expired timer -> null
  assert.equal(resolveMobRetaliationTarget({ ...victim, retaliateTimer: 0 }, mobs, 26), null);
});

test('expandWorldEdge expands map infinitely east and west while preserving tiles and shifting coordinates', () => {
  const { world } = generateWorld(54321);
  const initialWidth = world.width;
  const origSpawnX = world.spawnX;
  const origVillageX = world.villageX;
  const origStructX = world.structures?.[0]?.x ?? null;
  const sampleTile = world.tiles[Math.floor(origSpawnX) + Math.floor(world.spawnY) * world.width];

  // Expand EAST
  const eastRes = expandWorldEdge(world, 'east', 128);
  assert.equal(eastRes.chunkStartX, initialWidth);
  assert.equal(eastRes.shiftX, 0);
  assert.equal(eastRes.surfaceYs.length, 128);
  assert.equal(world.width, initialWidth + 128);
  assert.equal(world.spawnX, origSpawnX);
  assert.equal(world.tiles[Math.floor(origSpawnX) + Math.floor(world.spawnY) * world.width], sampleTile);

  // Expand WEST
  const westRes = expandWorldEdge(world, 'west', 128);
  assert.equal(westRes.chunkStartX, 0);
  assert.equal(westRes.shiftX, 128);
  assert.equal(westRes.surfaceYs.length, 128);
  assert.equal(world.width, initialWidth + 256);
  assert.equal(world.spawnX, origSpawnX + 128);
  assert.equal(world.villageX, origVillageX + 128);
  if (origStructX !== null && world.structures?.[0]) {
    assert.equal(world.structures[0].x, origStructX + 128);
  }
  assert.equal(world.tiles[Math.floor(world.spawnX) + Math.floor(world.spawnY) * world.width], sampleTile);
  assert.equal(world.biomes.length, world.width);
  assert.equal(world.tiles.length, world.width * world.height);
});

test('computeLightStunParams returns gentle stun duration and moderate knockback', () => {
  const zombie = computeLightStunParams('zombie');
  assert.ok(zombie.stunDuration <= 0.2);
  assert.ok(zombie.kbSpeed > 0 && zombie.kbSpeed <= 5.5);
  assert.ok(zombie.vyPop < 0 && zombie.vyPop >= -3.5);

  const golem = computeLightStunParams('iron_golem');
  assert.ok(golem.kbSpeed < zombie.kbSpeed);
  assert.ok(golem.stunDuration <= 0.16);
});

test('biome animals cover all 8 tameable species and support food taming and follow behavior', () => {
  const expected = ['wolf', 'fox', 'ocelot', 'rabbit', 'panda', 'polar_bear', 'camel', 'frog'] as const;
  for (const kind of expected) {
    assert.ok(TAME_CONFIG[kind], `Missing TAME_CONFIG for ${kind}`);
    const fav = TAME_CONFIG[kind]!.items[0];
    assert.equal(canTameMobWithItem(kind, fav), true);
    assert.equal(canTameMobWithItem(kind, 'cobblestone'), false);
  }
  assert.equal(TAME_CONFIG.wolf?.protector, true);
  assert.equal(TAME_CONFIG.polar_bear?.protector, true);

  // Follow behavior: sit stops, close stops, mid follows, very far teleports
  assert.deepEqual(computeTamedFollowVx({ mobX: 10, playerX: 25, sitting: true }), {
    vx: 0,
    facing: null,
    shouldTeleport: false,
  });
  assert.equal(computeTamedFollowVx({ mobX: 10, playerX: 11.5 }).vx, 0);
  const chase = computeTamedFollowVx({ mobX: 10, playerX: 18, speed: 4.0 });
  assert.equal(chase.vx, 4.0);
  assert.equal(chase.facing, 1);
  assert.equal(chase.shouldTeleport, false);
  assert.equal(computeTamedFollowVx({ mobX: 10, playerX: 50 }).shouldTeleport, true);

  // Every tameable animal is returned by pickBiomeAnimal in its authentic biome
  const seen = new Set<string>();
  const sampleBiomes: BiomeType[] = [
    'taiga',
    'cherry_grove',
    'bamboo_jungle',
    'jungle',
    'desert',
    'snowy_plains',
    'swamp',
  ];
  for (const b of sampleBiomes) {
    for (let i = 0; i < 40; i++) {
      seen.add(pickBiomeAnimal(b, () => i / 40));
    }
  }
  for (const kind of expected) {
    assert.ok(seen.has(kind), `pickBiomeAnimal never spawned ${kind}`);
  }
});

test('textures.ts provides textures for birch, spruce, acacia logs and leaves used by trees and houses', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'src', 'game', 'textures.ts'), 'utf8');
  const required = [
    'BlockId.BIRCH_LOG',
    'BlockId.BIRCH_LEAVES',
    'BlockId.SPRUCE_LOG',
    'BlockId.SPRUCE_LEAVES',
    'BlockId.ACACIA_LOG',
    'BlockId.ACACIA_LEAVES',
    'BlockId.OAK_LOG',
    'BlockId.OAK_LEAVES',
    'BlockId.OAK_PLANKS',
    'BlockId.COBBLESTONE',
    'BlockId.SANDSTONE',
  ];
  for (const key of required) {
    assert.ok(src.includes(key), `Missing texture definition for ${key}`);
  }
});

test('audio.ts implements Minecraft movement, block dig/break/place, animal vocalizations, ambience, and 6 MP3 music discs', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'src', 'game', 'audio.ts'), 'utf8');
  for (const method of [
    'ambientRain',
    'ambientWind',
    'ambientCave',
    'thunder',
    'waterSplash',
    'footstep',
    'land',
    'jump',
    'mineHit',
    'blockBreak',
    'blockPlace',
    'mobVoice',
    'playerHurt',
  ]) {
    assert.ok(src.includes(method), `Missing audio method ${method}`);
  }
  // Footsteps, block mining/breaking/placing, and animal voices must be active implementations, not silent stubs
  assert.equal(/footstep\([^)]*\)\s*\{\s*\}/.test(src), false, 'footstep should play sound');
  assert.equal(/mineHit\([^)]*\)\s*\{\s*\}/.test(src), false, 'mineHit should play sound');
  assert.equal(/blockBreak\([^)]*\)\s*\{\s*\}/.test(src), false, 'blockBreak should play sound');
  assert.equal(/blockPlace\([^)]*\)\s*\{\s*\}/.test(src), false, 'blockPlace should play sound');
  assert.equal(/mobVoice\([^)]*\)\s*\{\s*\}/.test(src), false, 'mobVoice should synthesize animal calls');

  // All 8 music discs wrap cleanly: discs 1-6 point to uploaded MP3 assets on disk, discs 7-8 are Moog City 2 & My Love Music
  assert.equal(MUSIC_DISCS.length, 8);
  for (const disc of MUSIC_DISCS) {
    if (disc.url.startsWith('/assets/')) {
      const diskPath = path.join(process.cwd(), 'public', disc.url.replace(/^\//, ''));
      assert.equal(fs.existsSync(diskPath), true, `Missing music disc asset ${diskPath}`);
      assert.ok(fs.statSync(diskPath).size > 100000, `Music disc asset looks empty: ${diskPath}`);
    } else {
      assert.ok(disc.synthMode, `Non-asset disc ${disc.id} should configure synthMode`);
    }
  }
  assert.equal(MUSIC_DISCS[6].id, 'moog_city_2');
  assert.equal(MUSIC_DISCS[7].id, 'my_love_music');
  assert.equal(getNextMusicDiscIndex(0), 1);
  assert.equal(getNextMusicDiscIndex(6), 7);
  assert.equal(getNextMusicDiscIndex(7), 0);
  assert.equal(getPrevMusicDiscIndex(0), 7);
  assert.equal(getPrevMusicDiscIndex(3), 2);
});

test('crawl height and ceiling clearance check prevent standing up into low 1-block roofs', () => {
  assert.ok(PLAYER_CRAWL_HEIGHT < 1.0 && PLAYER_CRAWL_HEIGHT > 0.6);
  assert.equal(PLAYER_STAND_HEIGHT, 1.8);

  const roofWorld = (x: number, y: number): BlockId => {
    if (y === 10) return BlockId.OAK_PLANKS; // ground
    if (y === 8 && x === 5) return BlockId.STONE; // low ceiling 1 block above ground
    return BlockId.AIR;
  };

  // Under low ceiling at x=5, feet at y=10 (space y=9 is open, y=8 is blocked) -> cannot stand up
  assert.equal(canStandUpFromCrawl({ x: 5.5, y: 10, w: 0.62, getBlock: roofWorld }), false);
  // Open sky at x=2 -> can stand up safely
  assert.equal(canStandUpFromCrawl({ x: 2.5, y: 10, w: 0.62, getBlock: roofWorld }), true);
});

test('doesBlockWeather is strictly decoupled from solid physics flag', () => {
  // Leaves are non-solid for players to walk through, yet block rain/snow
  assert.equal(BLOCK_DEFS[BlockId.OAK_LEAVES].solid, false);
  assert.equal(doesBlockWeather(BlockId.OAK_LEAVES), true);
  assert.equal(doesBlockWeather(BlockId.BIRCH_LEAVES), true);
  assert.equal(doesBlockWeather(BlockId.SPRUCE_LEAVES), true);

  // Fences are solid for movement, yet open air passes weather through them
  assert.equal(BLOCK_DEFS[BlockId.FENCE].solid, true);
  assert.equal(doesBlockWeather(BlockId.FENCE), false);

  // Solid roofs, glass, and closed doors block weather; air, water, and open doors do not
  assert.equal(doesBlockWeather(BlockId.GLASS), true);
  assert.equal(doesBlockWeather(BlockId.OAK_PLANKS), true);
  assert.equal(doesBlockWeather(BlockId.DOOR_CLOSED), true);
  assert.equal(doesBlockWeather(BlockId.AIR), false);
  assert.equal(doesBlockWeather(BlockId.WATER), false);
  assert.equal(doesBlockWeather(BlockId.DOOR_OPEN), false);
});

test('reverse-wind shelter raycast detects diagonal roofs and leaves open air exposed', () => {
  const wind = getWeatherWindVector('rain', 0.5);
  assert.ok(wind.vy > 0);
  const stormWind = { vx: 12, vy: 12 }; // 45 deg diagonal storm blowing right & down

  // Roof positioned windward (upper-left) relative to player standing at (10, 10)
  const diagShelter = (x: number, y: number): BlockId => {
    if (y === 6 && x >= 5 && x <= 8) return BlockId.OAK_LEAVES;
    return BlockId.AIR;
  };
  assert.equal(
    checkWeatherShelter({ x: 10, y: 10, h: 1.8, windVx: stormWind.vx, windVy: stormWind.vy, getBlock: diagShelter }).sheltered,
    true
  );
  assert.equal(
    isPointExposedToWeather({ x: 10, y: 9.2, windVx: stormWind.vx, windVy: stormWind.vy, getBlock: diagShelter }).exposed,
    false
  );

  // In open air (or wind blowing opposite side without overhang) -> exposed
  assert.equal(
    checkWeatherShelter({ x: 10, y: 10, h: 1.8, windVx: -stormWind.vx, windVy: stormWind.vy, getBlock: diagShelter }).sheltered,
    false
  );
  assert.equal(
    isPointExposedToWeather({ x: 10, y: 9.2, windVx: -stormWind.vx, windVy: stormWind.vy, getBlock: diagShelter }).exposed,
    true
  );
});

test('stepWeatherDropSubsteps clamps dt and prevents high diagonal wind tunneling through thin roofs', () => {
  const thinRoof = (x: number, y: number): BlockId => {
    if (y === 5 && x >= 0 && x <= 20) return BlockId.OAK_PLANKS;
    return BlockId.AIR;
  };

  // Large dt (0.2s) + extreme wind (vx=40, vy=40) must clamp dt and stop cleanly on outer surface
  const res = stepWeatherDropSubsteps({ x: 4.5, y: 4.6, vx: 40, vy: 40, dt: 0.2, getBlock: thinRoof });
  assert.equal(res.hit, true);
  assert.ok(res.y <= 5.5, `Expected drop to stop at thin roof y=5 without tunneling, got y=${res.y}`);
  assert.ok(res.hitY <= 5.05, `Expected splash hitY on outer roof surface, got hitY=${res.hitY}`);
});

test('village houses use clean Minecraft plank, cobblestone, or sandstone walls instead of raw bark logs', () => {
  const { world, initialMobs } = generateWorld('VillageCleanRoof');
  const rawLogs = new Set<BlockId>([
    BlockId.OAK_LOG,
    BlockId.BIRCH_LOG,
    BlockId.SPRUCE_LOG,
    BlockId.ACACIA_LOG,
  ]);
  const villagers = initialMobs.filter((m) => m.kind === 'villager' && m.bedX !== undefined && m.bedY !== undefined);
  assert.ok(villagers.length >= 4);
  for (const v of villagers) {
    const bx = v.bedX!;
    const by = v.bedY!;
    // Check walls above doors (left & right) and roof row above head do NOT use raw bark log stripes
    for (let dx = -6; dx <= 6; dx++) {
      const tx = bx + dx;
      if (tx < 0 || tx >= world.width) continue;
      for (let dy = -6; dy <= -1; dy++) {
        const ty = by + dy;
        if (ty < 0 || ty >= world.height) continue;
        const blk = world.tiles[tileIndex(tx, ty)] as BlockId;
        if (world.walls[tileIndex(tx, ty)] !== WallId.NONE) {
          assert.equal(
            rawLogs.has(blk),
            false,
            `Unexpected raw log block (${blk}) inside/on house at (${tx}, ${ty})`
          );
        }
      }
    }
  }
});

test('12 new Minecraft animal species are registered, named, tameable where expected, and spawned across biomes', () => {
  const added = [
    'horse',
    'donkey',
    'llama',
    'goat',
    'cat',
    'mooshroom',
    'parrot',
    'bee',
    'turtle',
    'dolphin',
    'axolotl',
    'bat',
  ] as const;
  for (const kind of added) {
    assert.ok(MOB_NAMES[kind], `Missing MOB_NAMES entry for ${kind}`);
    assert.ok(getMobDisplayName(kind).length > 0, `Missing display name for ${kind}`);
  }
  assert.ok(TAME_CONFIG.horse && canTameMobWithItem('horse', 'apple'));
  assert.ok(TAME_CONFIG.cat && canTameMobWithItem('cat', 'raw_chicken'));
  assert.ok(TAME_CONFIG.parrot && canTameMobWithItem('parrot', 'wheat_seeds'));
  assert.ok(TAME_CONFIG.llama && canTameMobWithItem('llama', 'wheat'));
  assert.ok(TAME_CONFIG.axolotl && canTameMobWithItem('axolotl', 'sweet_berries'));

  const seen = new Set<string>();
  const sampleBiomes = [
    'plains',
    'meadow',
    'flower_forest',
    'jungle',
    'bamboo_jungle',
    'mountains',
    'savanna',
    'desert',
    'swamp',
    'mushroom_fields',
    'ocean',
    'warm_ocean',
    'stony_shore',
    'cherry_grove',
  ] as const;
  for (const b of sampleBiomes) {
    for (let i = 0; i < 20; i++) {
      seen.add(pickBiomeAnimal(b, () => i / 20));
    }
  }
  for (const kind of added) {
    if (kind === 'bat') continue; // bats spawn underground/mountains via required list
    assert.equal(seen.has(kind), true, `Expected biome spawning to include ${kind}`);
  }
});

test('App.tsx passes memoized onTouch callback so Hud effect cleanup never cancels active movement or jump', () => {
  const appSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8');
  assert.ok(appSrc.includes('const handleTouch = useCallback('), 'Expected memoized handleTouch');
  assert.ok(appSrc.includes('onTouch={handleTouch}'), 'Expected Hud to receive stable handleTouch');
  const hudSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'Hud.tsx'), 'utf8');
  assert.ok(hudSrc.includes('onTouchRef'), 'Expected Hud unmount-only cleanup via onTouchRef');
});

test('favorite-food taming applies to all animals and rejects wrong items, while excluding monsters and villagers', () => {
  const allAnimals = [
    'cow', 'pig', 'sheep', 'chicken',
    'wolf', 'fox', 'ocelot', 'rabbit', 'panda', 'polar_bear', 'camel', 'frog',
    'horse', 'donkey', 'llama', 'goat', 'cat', 'mooshroom', 'parrot', 'bee',
    'turtle', 'dolphin', 'axolotl', 'bat',
  ] as const;
  for (const kind of allAnimals) {
    assert.equal(isTameableAnimal(kind), true, `${kind} should be tameable`);
    const cfg = TAME_CONFIG[kind];
    assert.ok(cfg && cfg.items.length > 0, `Missing favorite foods in TAME_CONFIG for ${kind}`);
    assert.equal(canTameMobWithItem(kind, cfg.items[0]), true, `${kind} should accept ${cfg.items[0]}`);
    assert.equal(canTameMobWithItem(kind, 'cobblestone'), false, `${kind} must reject non-favorite item`);
    assert.equal(canTameMobWithItem(kind, null), false, `${kind} must reject empty hand`);
    assert.ok(ANIMAL_BEHAVIOR_CONFIG[kind], `Missing ANIMAL_BEHAVIOR_CONFIG for ${kind}`);
  }
  const excluded = ['zombie', 'skeleton', 'creeper', 'spider', 'enderman', 'villager', 'iron_golem'] as const;
  for (const kind of excluded) {
    assert.equal(isTameableAnimal(kind), false, `${kind} must NOT be tameable`);
  }
});

test('pack animals alert nearby untamed same-species mates while solitary retaliators fight alone and prey flee', () => {
  const mobs = [
    { id: 1, kind: 'wolf' as const, x: 10, y: 30, deadTimer: 0, hp: 10, tamed: false },
    { id: 2, kind: 'wolf' as const, x: 18, y: 30, deadTimer: 0, hp: 10, tamed: false }, // in pack radius
    { id: 3, kind: 'wolf' as const, x: 14, y: 30, deadTimer: 0, hp: 10, tamed: true },  // tamed -> skipped
    { id: 4, kind: 'wolf' as const, x: 40, y: 30, deadTimer: 0, hp: 10, tamed: false }, // too far -> skipped
    { id: 5, kind: 'wolf' as const, x: 12, y: 30, deadTimer: 0.2, hp: 0, tamed: false }, // dead -> skipped
    { id: 6, kind: 'fox' as const, x: 11, y: 30, deadTimer: 0, hp: 8, tamed: false },   // other species -> skipped
    { id: 7, kind: 'camel' as const, x: 50, y: 30, deadTimer: 0, hp: 20, tamed: false },
    { id: 8, kind: 'camel' as const, x: 52, y: 30, deadTimer: 0, hp: 20, tamed: false },
    { id: 9, kind: 'sheep' as const, x: 60, y: 30, deadTimer: 0, hp: 10, tamed: false },
  ];
  assert.deepEqual(getPackAlertMobIds(mobs[0], mobs), [1, 2]);
  assert.deepEqual(getPackAlertMobIds(mobs[6], mobs), [7]);
  assert.deepEqual(getPackAlertMobIds(mobs[8], mobs), []);
});

test('Nether Portal obsidian pillars are horizontally passable while floor, sill, and standalone obsidian stay solid', () => {
  const grid = new Map<string, BlockId>();
  const set = (x: number, y: number, b: BlockId) => grid.set(`${x},${y}`, b);
  const get = (x: number, y: number) => grid.get(`${x},${y}`) ?? BlockId.AIR;
  // 4x5 lit Nether Portal at x=10..13, y=20..24
  for (let x = 10; x <= 13; x++) {
    set(x, 20, BlockId.OBSIDIAN); // top bar
    set(x, 24, BlockId.OBSIDIAN); // bottom sill
  }
  for (let y = 20; y <= 24; y++) {
    set(10, y, y === 22 ? BlockId.CRYING_OBSIDIAN : BlockId.OBSIDIAN); // left pillar
    set(13, y, BlockId.OBSIDIAN); // right pillar
  }
  for (let y = 21; y <= 23; y++) {
    set(11, y, BlockId.NETHER_PORTAL);
    set(12, y, BlockId.NETHER_PORTAL);
  }
  // Standalone obsidian elsewhere
  set(30, 30, BlockId.OBSIDIAN);

  // Pillars next to NETHER_PORTAL are passable
  assert.equal(isPassablePortalObsidian(10, 22, get), true);
  assert.equal(isPassablePortalObsidian(10, 23, get), true);
  assert.equal(isPassablePortalObsidian(13, 21, get), true);
  // Sill, top bar, and standalone obsidian stay solid
  assert.equal(isPassablePortalObsidian(10, 24, get), false);
  assert.equal(isPassablePortalObsidian(11, 24, get), false);
  assert.equal(isPassablePortalObsidian(11, 20, get), false);
  assert.equal(isPassablePortalObsidian(30, 30, get), false);
});

test('Iron Golem no longer holds grudges against the player and Nether Fortress has a return portal', () => {
  const engineSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'game', 'engine.ts'), 'utf8');
  assert.equal(
    engineSrc.includes("if ((m.neutral || m.kind === 'iron_golem') && !m.tamed) m.angry = true;"),
    false,
    'Iron Golem must not turn angry when hit by the player'
  );
  assert.equal(
    engineSrc.includes('Bạn bị Người sắt hạ gục!'),
    false,
    'Iron Golem must not attack the player'
  );
  const { world: w } = generateWorld(777);
  const nf = w.structures?.find((s) => s.kind === 'nether_fortress');
  assert.ok(nf, 'World should have a nether_fortress');
  assert.equal(
    w.tiles[nf!.y * WORLD_W + nf!.x],
    BlockId.NETHER_PORTAL,
    'Nether Fortress should contain a lit return NETHER_PORTAL'
  );
});

test('touch controls are directly interactive in Hud.tsx and App.tsx never hijacks window pointerdown with fullscreen', () => {
  const hudSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'Hud.tsx'), 'utf8');
  assert.equal(hudSrc.includes("pointer-events-none select-none"), false, 'Left/Right touch buttons must not disable pointer events');
  assert.ok(hudSrc.includes('data-touch-btn="left"') && hudSrc.includes('data-touch-btn="jump"'));
  const appSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8');
  assert.equal(appSrc.includes("window.addEventListener('pointerdown'"), false, 'App must not steal touch HUD pointerdown events');
});

test('custom HUD button positions clamp cleanly, merge with defaults, and exist in SettingsModal drag editor', () => {
  assert.equal(hasCustomButtonPositions(DEFAULT_CONTROL_SETTINGS), false);
  const clamped = clampTouchButtonPos({ x: -20, y: 140 });
  assert.deepEqual(clamped, { x: 6, y: 93 });
  const customSettings = {
    ...DEFAULT_CONTROL_SETTINGS,
    buttonPositions: { jump: { x: 82, y: 65 } },
  };
  assert.equal(hasCustomButtonPositions(customSettings), true);
  const eff = getEffectiveTouchButtonPositions(customSettings);
  assert.deepEqual(eff.jump, { x: 82, y: 65 });
  assert.ok(eff.left.x < eff.right.x);

  const settingsSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'SettingsModal.tsx'), 'utf8');
  assert.ok(settingsSrc.includes('data-testid="button-position-editor"'));
  assert.ok(settingsSrc.includes('Kéo thả đổi vị trí nút bấm'));
});

test('smart animals & friendly mobs avoid lava, cliffs, and threats and jump 1-tile gaps while monsters stay simple', () => {
  assert.equal(isSmartFriendlyMob('cow'), true);
  assert.equal(isSmartFriendlyMob('wolf'), true);
  assert.equal(isSmartFriendlyMob('villager'), true);
  assert.equal(isSmartFriendlyMob('iron_golem'), true);
  assert.equal(isSimpleMonster('zombie'), true);
  assert.equal(isSimpleMonster('creeper'), true);
  assert.equal(isSmartFriendlyMob('zombie'), false);

  // 1. Lava directly ahead -> cow reverses away
  const lavaWorld = (tx: number, ty: number): BlockId => {
    if (ty === 20) return tx === 11 ? BlockId.LAVA : BlockId.GRASS;
    return BlockId.AIR;
  };
  const avoidLava = assessSmartMobNavigation({
    kind: 'cow',
    x: 10.2,
    y: 20,
    vx: 1.5,
    onGround: true,
    inWater: false,
    weather: 'clear',
    getBlock: lavaWorld,
  });
  assert.equal(avoidLava.avoidHazard, true);
  assert.equal(avoidLava.steerDir, -1);
  assert.equal(avoidLava.reason, 'hazard');

  // 2. Hostile monster walking toward the exact same lava stays simple (does not avoid hazard)
  const zombieStep = assessSmartMobNavigation({
    kind: 'zombie',
    x: 10.2,
    y: 20,
    vx: 2.5,
    onGround: true,
    inWater: false,
    weather: 'clear',
    getBlock: lavaWorld,
  });
  assert.equal(zombieStep.reason, 'none');
  assert.equal(zombieStep.avoidHazard, false);

  // 3. Clean 1-tile gap ahead with landing at x+2 -> smart animal jumps across
  const gapWorld = (tx: number, ty: number): BlockId => {
    if (ty === 20 && tx !== 11) return BlockId.GRASS;
    if (ty >= 25) return BlockId.STONE;
    return BlockId.AIR;
  };
  const jumpGap = assessSmartMobNavigation({
    kind: 'sheep',
    x: 10.2,
    y: 20,
    vx: 1.4,
    onGround: true,
    inWater: false,
    weather: 'clear',
    getBlock: gapWorld,
  });
  assert.equal(jumpGap.shouldJumpGap, true);
  assert.equal(jumpGap.reason, 'gap');

  // 4. Nearby hostile threat -> passive sheep flees in opposite direction
  const fleeThreat = assessSmartMobNavigation({
    kind: 'sheep',
    x: 15,
    y: 20,
    vx: 0,
    onGround: true,
    inWater: false,
    weather: 'clear',
    nearbyThreatX: 12,
    getBlock: (tx, ty) => (ty === 20 ? BlockId.GRASS : BlockId.AIR),
  });
  assert.equal(fleeThreat.steerDir, 1);
  assert.equal(fleeThreat.reason, 'threat');
});

test('crafting table, furnace, and chest are walkable (solid=false) while keeping interactive metadata', () => {
  for (const bid of [BlockId.CRAFTING_TABLE, BlockId.FURNACE, BlockId.CHEST]) {
    assert.equal(BLOCK_DEFS[bid].solid, false, `Block ${bid} must be walkable (solid: false)`);
    assert.ok(BLOCK_DEFS[bid].interactive, `Block ${bid} must remain interactive`);
  }
});

test('flint item and flint_and_steel hand-craft recipe exist and craft cleanly without a table', () => {
  assert.ok(ITEM_DEFS.flint, 'flint item must be defined');
  assert.ok(ITEM_DEFS.flint_and_steel, 'flint_and_steel item must be defined');
  const recipe = RECIPES.find((r) => r.output.id === 'flint_and_steel');
  assert.ok(recipe, 'flint_and_steel recipe must exist');
  assert.equal(recipe!.requiresTable, false);

  const inv: (ItemStack | null)[] = new Array(8).fill(null);
  addItemToInventory(inv, 'iron_ingot', 1);
  addItemToInventory(inv, 'flint', 1);
  assert.equal(craftRecipe(inv, recipe!, false), true);
  assert.equal(countItem(inv, 'flint_and_steel'), 1);
});

test('tryIgniteNetherPortal lights valid >=2x3 obsidian frames and rejects open or undersized frames', () => {
  const map = new Map<string, BlockId>();
  const get = (x: number, y: number) => map.get(`${x},${y}`) ?? BlockId.AIR;
  const set = (x: number, y: number, b: BlockId) => map.set(`${x},${y}`, b);

  // Build valid 4x5 Obsidian frame (2x3 interior at x=11..12, y=21..23)
  for (let x = 10; x <= 13; x++) {
    set(x, 20, BlockId.OBSIDIAN);
    set(x, 24, BlockId.OBSIDIAN);
  }
  for (let y = 20; y <= 24; y++) {
    set(10, y, y === 22 ? BlockId.CRYING_OBSIDIAN : BlockId.OBSIDIAN);
    set(13, y, BlockId.OBSIDIAN);
  }

  // Igniting inside the frame lights all 6 interior portal tiles
  const okRes = tryIgniteNetherPortal(11, 22, 40, 40, get, set);
  assert.equal(okRes.ignited, true);
  assert.equal(okRes.portalTiles.length, 6);
  assert.equal(get(11, 21), BlockId.NETHER_PORTAL);
  assert.equal(get(12, 23), BlockId.NETHER_PORTAL);

  // Undersized 1x3 obsidian frame must NOT ignite
  const smallMap = new Map<string, BlockId>();
  const sGet = (x: number, y: number) => smallMap.get(`${x},${y}`) ?? BlockId.AIR;
  const sSet = (x: number, y: number, b: BlockId) => smallMap.set(`${x},${y}`, b);
  for (let x = 20; x <= 22; x++) {
    sSet(x, 10, BlockId.OBSIDIAN);
    sSet(x, 14, BlockId.OBSIDIAN);
  }
  for (let y = 10; y <= 14; y++) {
    sSet(20, y, BlockId.OBSIDIAN);
    sSet(22, y, BlockId.OBSIDIAN);
  }
  assert.equal(tryIgniteNetherPortal(21, 12, 40, 40, sGet, sSet).ignited, false);
});

test('findNearestBedRespawn prefers saved bed, falls back to nearest Overworld bed, then world spawn', () => {
  const beds = new Map<string, BlockId>();
  const get = (x: number, y: number) => beds.get(`${x},${y}`) ?? BlockId.AIR;
  beds.set('20,30', BlockId.BED);
  beds.set('120,30', BlockId.BED);

  // Saved bed still valid at (120,30) -> returns saved bed
  const saved = findNearestBedRespawn(18, 30, 120.5, 30.99, 200, 60, get);
  assert.equal(saved.foundBed, true);
  assert.equal(Math.floor(saved.x), 120);

  // If saved bed was broken (missing at 180,30), pick closest bed to death pos (22, 30) -> (20, 30)
  const nearest = findNearestBedRespawn(22, 30, 180.5, 30.99, 200, 60, get);
  assert.equal(nearest.foundBed, true);
  assert.equal(Math.floor(nearest.x), 20);

  // No beds in world -> fallback to preferred coords with foundBed = false
  const none = findNearestBedRespawn(50, 30, 80.5, 28, 200, 60, () => BlockId.AIR);
  assert.equal(none.foundBed, false);
  assert.equal(none.x, 80.5);
});

test('generateNetherWorld creates Bedrock ceiling/floor, Netherrack/Lava, and a safe lit return portal', () => {
  const { world } = generateNetherWorld(98765, WORLD_W, 140);
  let hasPortal = false;
  let hasNetherrack = false;
  let hasLava = false;
  for (let i = 0; i < world.tiles.length; i++) {
    if (world.tiles[i] === BlockId.NETHER_PORTAL) hasPortal = true;
    if (world.tiles[i] === BlockId.NETHERRACK) hasNetherrack = true;
    if (world.tiles[i] === BlockId.LAVA) hasLava = true;
  }
  assert.equal(hasPortal, true, 'Nether dimension must contain a lit return portal');
  assert.equal(hasNetherrack, true, 'Nether dimension must contain Netherrack');
  assert.equal(hasLava, true, 'Nether dimension must contain Lava sea');
  assert.equal(world.tiles[0], BlockId.BEDROCK, 'Top border must be Bedrock');
  assert.equal(world.tiles[(WORLD_H - 1) * world.width], BlockId.BEDROCK, 'Bottom border must be Bedrock');
  const floorTile = world.tiles[Math.floor(world.spawnY) * world.width + Math.floor(world.spawnX)] as BlockId;
  const bodyTile = world.tiles[(Math.floor(world.spawnY) - 1) * world.width + Math.floor(world.spawnX)] as BlockId;
  const headTile = world.tiles[(Math.floor(world.spawnY) - 2) * world.width + Math.floor(world.spawnX)] as BlockId;
  assert.equal(BLOCK_DEFS[floorTile].solid, true, 'Nether spawn must stand on solid ground');
  assert.equal(BLOCK_DEFS[bodyTile].solid, false, 'Nether spawn body space must be passable');
  assert.equal(BLOCK_DEFS[headTile].solid, false, 'Nether spawn head space must be passable');
});

test('tamed animals stay brave and protect their owner instead of fleeing nearby monsters', () => {
  const petRes = assessSmartMobNavigation({
    kind: 'sheep',
    x: 15,
    y: 20,
    vx: 0,
    onGround: true,
    inWater: false,
    tamed: true,
    weather: 'clear',
    nearbyThreatX: 12,
    getBlock: (_tx, ty) => (ty === 20 ? BlockId.GRASS : BlockId.AIR),
  });
  assert.notEqual(petRes.reason, 'threat', 'Tamed pets must not flee threats');
});

test('character appearance normalization handles male/female defaults, hair, outfits, and accessories', () => {
  const fem = normalizeCharacterAppearance({ gender: 'female' });
  assert.equal(fem.gender, 'female');
  assert.equal(fem.hairStyle, 'long');
  assert.equal(fem.shirtColor, '#ec4899');

  const custom = normalizeCharacterAppearance({
    gender: 'male',
    hairStyle: 'spiky',
    outfitStyle: 'royal',
    accessory: 'crown',
    shirtColor: '#f59e0b',
    pantsColor: '#1e293b',
  });
  assert.equal(custom.hairStyle, 'spiky');
  assert.equal(custom.outfitStyle, 'royal');
  assert.equal(custom.accessory, 'crown');
});

test('tamed animal breeding requires tamed adults in love mode and produces scaled tamed baby', () => {
  const mom: import('./types').MobEntity = {
    id: 101,
    kind: 'wolf',
    x: 20,
    y: 40,
    vx: 0,
    vy: 0,
    w: 0.78,
    h: 0.72,
    hp: 16,
    maxHp: 16,
    facing: 1,
    onGround: true,
    hostile: false,
    aiTimer: 1,
    aiDir: 0,
    walkCycle: 0,
    hitFlash: 0,
    attackCooldown: 0,
    telegraphTimer: 0,
    deadTimer: 0,
    homeX: 20,
    tamed: true,
    isBaby: false,
    loveTimer: 18,
    squashX: 1,
    squashY: 1,
  };
  const dad = { ...mom, id: 102, x: 23 };
  const wrongSpecies = { ...mom, id: 103, kind: 'cat' as const, x: 21 };

  assert.equal(canEnterLoveMode({ ...mom, loveTimer: 0 }), true);
  assert.equal(canEnterLoveMode({ ...mom, isBaby: true, loveTimer: 0 }), false);
  assert.equal(canEnterLoveMode({ ...mom, tamed: false, loveTimer: 0 }), false);

  const partner = findBreedingPartner(mom, [mom, wrongSpecies, dad], 8);
  assert.ok(partner);
  assert.equal(partner!.id, 102);

  const baby = createBabyMobFromParents(mom, dad, 999);
  assert.equal(baby.id, 999);
  assert.equal(baby.kind, 'wolf');
  assert.equal(baby.isBaby, true);
  assert.equal(baby.tamed, true);
  assert.ok(baby.w < mom.w && baby.h < mom.h);
});

test('village farms expand by +6 blocks, spawn miner villager + villagePlan, and villagers clear grass & repair damaged houses', () => {
  assert.equal(VILLAGE_FARM_EXTRA_WIDTH, 6);
  const { world, initialMobs } = generateWorld('MinerAndRepairVillage');

  // Verify miner villager spawns in generated village
  const miners = initialMobs.filter((m) => m.kind === 'villager' && m.profession === 'miner');
  assert.ok(miners.length >= 1, 'Expected at least 1 miner villager');

  // Count farmland tiles in main village region (>= 10 tiles wide due to +6 expansion)
  let farmlandCount = 0;
  for (let x = Math.max(0, world.villageX - 40); x <= Math.min(world.width - 1, world.villageX + 40); x++) {
    for (let y = 10; y < 80; y++) {
      if (world.tiles[tileIndex(x, y)] === BlockId.FARMLAND) farmlandCount++;
    }
  }
  assert.ok(farmlandCount >= 10, `Expected widened farmland >= 10 tiles, got ${farmlandCount}`);
  assert.ok(Array.isArray(world.villagePlan) && world.villagePlan.length >= 20, 'Expected recorded villagePlan');

  // Tall grass clearing target detection
  const grassTarget = findNearbyGrassToClear(10, 20, 30, 30, (x, y) =>
    x === 13 && y === 19 ? BlockId.TALL_GRASS : BlockId.AIR
  );
  assert.deepEqual(grassTarget, { x: 13, y: 19 });

  // Damaged house block & wall detection
  const plan = [{ x: 15, y: 18, tile: BlockId.OAK_PLANKS, wall: WallId.PLANKS }];
  const damaged = findDamagedVillageTile(
    plan,
    12,
    19,
    () => BlockId.AIR,
    () => WallId.NONE
  );
  assert.deepEqual(damaged, plan[0]);

  // Miner mining + crafting trade offers dynamically
  assert.equal(isMinerMineableBlock(BlockId.IRON_ORE), true);
  assert.equal(isMinerMineableBlock(BlockId.OAK_PLANKS), false);
  let bag = collectMinerOre({}, BlockId.IRON_ORE);
  bag = collectMinerOre(bag, BlockId.IRON_ORE);
  bag = collectMinerOre(bag, BlockId.COAL_ORE);
  const trades = createVillagerTrades('miner');
  const craftRes = stepMinerVillagerCraft(bag, trades);
  assert.ok(craftRes.craftedItemId, 'Miner villager should craft tool/weapon from mined ores');
});

test('interactive decorative furniture blocks exist, craft cleanly, and cycle states', () => {
  const furnitureIds = [
    BlockId.CHAIR,
    BlockId.TABLE,
    BlockId.LANTERN,
    BlockId.FLOWER_POT,
    BlockId.PAINTING,
    BlockId.FIREPLACE,
    BlockId.BARREL,
    BlockId.JUKEBOX,
  ];
  for (const bid of furnitureIds) {
    assert.ok(BLOCK_DEFS[bid], `Missing BLOCK_DEFS for furniture ${bid}`);
    assert.ok(BLOCK_DEFS[bid].interactive, `Furniture block ${bid} must be interactive`);
  }
  assert.equal(resolveNextFurnitureState(BlockId.LANTERN, 0), 1);
  assert.equal(resolveNextFurnitureState(BlockId.LANTERN, 1), 0);
  assert.equal(resolveNextFurnitureState(BlockId.PAINTING, 2), 3);
  assert.equal(resolveNextFurnitureState(BlockId.PAINTING, 3), 0);
  assert.equal(resolveNextFurnitureState(BlockId.FLOWER_POT, 3), 0);
  assert.equal(resolveNextFurnitureState(BlockId.TABLE, 1), 2);
});

test('unlimited map saving removes the old 8-map cap and playerHurt sound plays on damagePlayer', () => {
  const engineSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'game', 'engine.ts'), 'utf8');
  assert.equal(engineSrc.includes('MAX_SAVED_MAPS'), false, 'MAX_SAVED_MAPS limit must be removed');
  assert.ok(engineSrc.includes('idbSaveMap('), 'engine.ts should persist maps via IndexedDB');
  assert.ok(engineSrc.includes('audio.playerHurt('), 'damagePlayer should trigger player hurt SFX');
});


