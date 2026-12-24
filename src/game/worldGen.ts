import { createVillagerTrades } from './data';
import { ANIMAL_BEHAVIOR_CONFIG, isClearOutsideSpot, pickBiomeAnimal } from './rules';
import {
  BiomeType,
  BlockId,
  ChestState,
  MobEntity,
  MobKind,
  VillagePlanTile,
  VillagerProfession,
  WallId,
  WORLD_H,
  WORLD_W,
  WorldData,
  WorldStructureRef,
} from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2d(x: number, y: number, seed: number): number {
  let h = x * 374761393 + y * 668265263 + seed * 1442695041;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function valueNoise1D(x: number, seed: number): number {
  const xi = Math.floor(x);
  const xf = x - xi;
  const u = xf * xf * (3 - 2 * xf);
  const a = hash2d(xi, 17, seed);
  const b = hash2d(xi + 1, 17, seed);
  return a + (b - a) * u;
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const aa = hash2d(xi, yi, seed);
  const ba = hash2d(xi + 1, yi, seed);
  const ab = hash2d(xi, yi + 1, seed);
  const bb = hash2d(xi + 1, yi + 1, seed);
  return (aa + (ba - aa) * u) + ((ab + (bb - ab) * u) - (aa + (ba - aa) * u)) * v;
}

let activeWorldW = WORLD_W;

export function setActiveWorldWidth(width: number): void {
  activeWorldW = Math.max(WORLD_W, Math.floor(width));
}

export function getActiveWorldWidth(): number {
  return activeWorldW;
}

export function tileIndex(x: number, y: number): number {
  return y * activeWorldW + x;
}

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && x < activeWorldW && y >= 0 && y < WORLD_H;
}

export interface GeneratedWorld {
  world: WorldData;
  initialMobs: MobEntity[];
}

export function parseSeedInput(raw?: string | number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.abs(Math.floor(raw)) % 9999999 + 1;
  }
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) {
    return Math.floor(Math.random() * 9999999) + 1;
  }
  if (/^-?\d+$/.test(s)) {
    return (Math.abs(parseInt(s, 10)) % 9999999) + 1;
  }
  // FNV-1a 32-bit string hash so any text seed reproduces identical terrain
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (Math.abs(h >>> 0) % 9999999) + 1;
}

export function generateWorld(seedInput?: number | string): GeneratedWorld {
  setActiveWorldWidth(WORLD_W);
  const seed = parseSeedInput(seedInput);
  const rand = mulberry32(seed);
  const tiles = new Uint8Array(WORLD_W * WORLD_H);
  const walls = new Uint8Array(WORLD_W * WORLD_H);
  const biomes: BiomeType[] = new Array(WORLD_W);
  const surfaceY: number[] = new Array(WORLD_W);
  const chests: Record<string, ChestState> = {};

  // Seed-shifted main village placement across the expansive 1024x192 Minecraft-style world
  const villageStart = Math.floor(WORLD_W * 0.46 + (rand() - 0.5) * 110);
  const villageWidth = 56;
  const villageEnd = villageStart + villageWidth;
  const villageCenter = Math.floor((villageStart + villageEnd) / 2);
  const spawnX = villageStart - 9;
  const flatVillageY = 44 + Math.floor((rand() - 0.5) * 6); // 41..47 depending on seed
  const baseElevation = flatVillageY + Math.floor((rand() - 0.5) * 4);
  const hillAmp = 12 + rand() * 11;
  const shuffleBiomes = (arr: BiomeType[]): BiomeType[] => {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const allBiomePool: BiomeType[] = [
    'plains',
    'sunflower_plains',
    'meadow',
    'forest',
    'flower_forest',
    'birch_forest',
    'dark_forest',
    'cherry_grove',
    'taiga',
    'old_growth_taiga',
    'jungle',
    'bamboo_jungle',
    'savanna',
    'desert',
    'badlands',
    'swamp',
    'mangrove_swamp',
    'mushroom_fields',
    'snowy_plains',
    'ice_spikes',
    'mountains',
    'stony_shore',
    'ocean',
    'warm_ocean',
  ];
  const biomeStripOrder = shuffleBiomes(allBiomePool);
  const structures: WorldStructureRef[] = [];
  const mainVillageThemePick: BiomeType[] = ['plains', 'forest', 'birch_forest', 'cherry_grove', 'savanna', 'desert', 'mountains'];
  const mainVillageTheme = mainVillageThemePick[Math.floor(rand() * mainVillageThemePick.length)];

  // Four satellite biome outpost villages across the wide 1024-block map
  const westVillageStart = 88 + Math.floor(rand() * 48);
  const westVillageEnd = westVillageStart + 24;
  const midWestVillageStart = Math.floor(WORLD_W * 0.27 + (rand() - 0.5) * 36);
  const midWestVillageEnd = midWestVillageStart + 24;
  const midEastVillageStart = Math.floor(WORLD_W * 0.70 + (rand() - 0.5) * 36);
  const midEastVillageEnd = midEastVillageStart + 24;
  const eastVillageStart = 875 + Math.floor(rand() * 70);
  const eastVillageEnd = eastVillageStart + 24;

  for (let x = 0; x < WORLD_W; x++) {
    // Deterministic 24-biome strip layout so EVERY Minecraft biome is guaranteed to exist on every seed
    const bandIdx = Math.min(biomeStripOrder.length - 1, Math.floor((x / WORLD_W) * biomeStripOrder.length));
    biomes[x] = biomeStripOrder[bandIdx];
  }
  // Keep main village area coherent without wiping out any biome band (each band is 45 cols wide)
  const mainVillageBandIdx = Math.min(
    biomeStripOrder.length - 1,
    Math.floor((villageCenter / WORLD_W) * biomeStripOrder.length)
  );
  const coherentTheme = biomeStripOrder[mainVillageBandIdx] === mainVillageTheme
    ? mainVillageTheme
    : mainVillageThemePick.includes(biomeStripOrder[mainVillageBandIdx])
      ? biomeStripOrder[mainVillageBandIdx]
      : biomeStripOrder[mainVillageBandIdx];
  void coherentTheme;

  for (let x = 0; x < WORLD_W; x++) {

    const n1 = valueNoise1D(x / 22, seed);
    const n2 = valueNoise1D(x / 8, seed + 101);
    let h = baseElevation + Math.round((n1 - 0.5) * hillAmp + (n2 - 0.5) * 3.8);

    const bx = biomes[x];
    if (bx === 'mountains') {
      // Sculpted layered alpine ridges rather than jagged spikes
      const ridgeBroad = valueNoise1D(x / 30, seed + 202);
      const ridgeMid = valueNoise1D(x / 14, seed + 505);
      const peakLift = Math.pow(ridgeBroad, 1.35) * 15 + ridgeMid * 4;
      h = baseElevation - 2 - Math.round(peakLift);
    } else if (bx === 'desert') {
      h = baseElevation + 2 + Math.round((n1 - 0.5) * 5);
    } else if (bx === 'badlands') {
      // Stepped terracotta mesa plateaus
      const mesa = Math.floor(valueNoise1D(x / 16, seed + 612) * 3) * 3;
      h = baseElevation - mesa + 1;
    } else if (bx === 'ocean' || bx === 'warm_ocean') {
      // Natural shallow coastal ocean basin filled with water later
      h = baseElevation + 6 + Math.round((n1 - 0.5) * 3);
    } else if (bx === 'stony_shore') {
      h = baseElevation + 3 + Math.round((n1 - 0.5) * 5);
    } else if (bx === 'swamp' || bx === 'mangrove_swamp') {
      h = baseElevation + 2 + Math.round((n1 - 0.5) * 3);
    } else if (bx === 'savanna' || bx === 'meadow') {
      h = baseElevation - 1 + Math.round((n1 - 0.5) * 6);
    } else if (bx === 'taiga' || bx === 'old_growth_taiga' || bx === 'cherry_grove') {
      h = baseElevation - 2 + Math.round((n1 - 0.5) * 7);
    } else if (bx === 'jungle' || bx === 'bamboo_jungle' || bx === 'dark_forest') {
      h = baseElevation - 1 + Math.round((n1 - 0.5) * 8);
    } else if (bx === 'snowy_plains' || bx === 'ice_spikes' || bx === 'mushroom_fields') {
      h = baseElevation + Math.round((n1 - 0.5) * 4);
    } else if (bx === 'forest' || bx === 'birch_forest' || bx === 'flower_forest' || bx === 'sunflower_plains') {
      h += Math.round((n1 - 0.5) * 4);
    }

    // Smoothly flatten the spawn + main village terrace so houses sit solidly
    if (x >= villageStart - 14 && x <= villageEnd + 8) {
      const dist =
        x < villageStart - 4
          ? villageStart - 4 - x
          : x > villageEnd
            ? x - villageEnd
            : 0;
      const t = Math.min(1, dist / 10);
      h = Math.round(flatVillageY * (1 - t) + h * t);
    }

    surfaceY[x] = Math.max(18, Math.min(54, h));
  }

  // Gentle slope-smoothing pass on mountain & biome transitions for clean, climbable alpine silhouettes
  for (let pass = 0; pass < 2; pass++) {
    const nextY = surfaceY.slice();
    for (let x = 2; x < WORLD_W - 2; x++) {
      if (x >= villageStart - 5 && x <= villageEnd + 1) continue;
      if (biomes[x] === 'mountains' || biomes[x - 1] === 'mountains' || biomes[x + 1] === 'mountains') {
        nextY[x] = Math.round((surfaceY[x - 2] + surfaceY[x - 1] * 2 + surfaceY[x] * 3 + surfaceY[x + 1] * 2 + surfaceY[x + 2]) / 9);
      }
    }
    for (let x = 2; x < WORLD_W - 2; x++) surfaceY[x] = nextY[x];
  }

  // Flatten terraces for all 4 satellite biome outpost villages
  const flattenOutpost = (start: number, end: number) => {
    const mid = Math.floor((start + end) / 2);
    const vy = surfaceY[mid];
    const theme = biomes[mid];
    for (let x = start - 6; x <= end + 6; x++) {
      if (x < 0 || x >= WORLD_W) continue;
      const dist = x < start ? start - x : x > end ? x - end : 0;
      const t = Math.min(1, dist / 6);
      surfaceY[x] = Math.round(vy * (1 - t) + surfaceY[x] * t);
    }
    return { y: vy, theme };
  };
  const westOut = flattenOutpost(westVillageStart, westVillageEnd);
  const midWestOut = flattenOutpost(midWestVillageStart, midWestVillageEnd);
  const midEastOut = flattenOutpost(midEastVillageStart, midEastVillageEnd);
  const eastOut = flattenOutpost(eastVillageStart, eastVillageEnd);
  const westVillageY = westOut.y;
  const westTheme = westOut.theme;
  const eastVillageY = eastOut.y;
  const eastTheme = eastOut.theme;

  // Fill terrain strata with layered snow caps & alpine cliff ledges in mountains
  for (let x = 0; x < WORLD_W; x++) {
    const sy = surfaceY[x];
    const biome = biomes[x];
    const isSteep = Math.abs(surfaceY[Math.max(0, x - 1)] - surfaceY[Math.min(WORLD_W - 1, x + 1)]) >= 2;
    for (let y = sy; y < WORLD_H; y++) {
      const idx = tileIndex(x, y);
      if (y >= WORLD_H - 3 - (hash2d(x, y, seed + 5) > 0.5 ? 1 : 0)) {
        tiles[idx] = BlockId.BEDROCK;
        walls[idx] = WallId.STONE;
      } else if (y === sy) {
        if (biome === 'desert') {
          tiles[idx] = BlockId.SAND;
          walls[idx] = WallId.SANDSTONE;
        } else if (biome === 'badlands') {
          tiles[idx] = BlockId.RED_SAND;
          walls[idx] = WallId.SANDSTONE;
        } else if (biome === 'mushroom_fields') {
          tiles[idx] = BlockId.MYCELIUM;
          walls[idx] = WallId.DIRT;
        } else if (biome === 'mangrove_swamp') {
          tiles[idx] = BlockId.MUD;
          walls[idx] = WallId.DIRT;
        } else if (biome === 'old_growth_taiga') {
          tiles[idx] = hash2d(x, y, seed + 9) > 0.35 ? BlockId.PODZOL : BlockId.GRASS;
          walls[idx] = WallId.DIRT;
        } else if (biome === 'snowy_plains' || biome === 'ice_spikes') {
          tiles[idx] = BlockId.SNOW_GRASS;
          walls[idx] = WallId.DIRT;
        } else if (biome === 'stony_shore') {
          tiles[idx] = hash2d(x, y, seed + 13) > 0.5 ? BlockId.GRAVEL : BlockId.STONE;
          walls[idx] = WallId.STONE;
        } else if (biome === 'ocean') {
          tiles[idx] = BlockId.GRAVEL;
          walls[idx] = WallId.STONE;
        } else if (biome === 'warm_ocean') {
          tiles[idx] = hash2d(x, y, seed + 29) > 0.7 ? BlockId.CORAL_BLOCK : BlockId.SAND;
          walls[idx] = WallId.SANDSTONE;
        } else if ((biome === 'mountains' && y <= 32) || (biome === 'taiga' && y <= 33)) {
          tiles[idx] = BlockId.SNOW_GRASS;
          walls[idx] = WallId.STONE;
        } else if (biome === 'mountains' && (y <= 36 || isSteep)) {
          tiles[idx] = hash2d(x, y, seed + 17) > 0.72 ? BlockId.COBBLESTONE : BlockId.STONE;
          walls[idx] = WallId.STONE;
        } else {
          tiles[idx] = BlockId.GRASS;
          walls[idx] = WallId.DIRT;
        }
      } else if (biome === 'badlands' && y < sy + 10) {
        const band = y % 5;
        tiles[idx] =
          band === 0 ? BlockId.RED_TERRACOTTA :
          band === 1 ? BlockId.ORANGE_TERRACOTTA :
          band === 2 ? BlockId.YELLOW_TERRACOTTA :
          band === 3 ? BlockId.TERRACOTTA : BlockId.BLUE_TERRACOTTA;
        walls[idx] = WallId.SANDSTONE;
      } else if (biome === 'mountains' && y < sy + 5 && sy <= 36) {
        tiles[idx] = BlockId.STONE;
        walls[idx] = WallId.STONE;
      } else if (y < sy + 4 + Math.floor(hash2d(x, 3, seed) * 2)) {
        tiles[idx] =
          biome === 'desert' || biome === 'warm_ocean' ? BlockId.SAND :
          biome === 'badlands' ? BlockId.RED_SAND :
          biome === 'mangrove_swamp' ? BlockId.MUD :
          BlockId.DIRT;
        walls[idx] = biome === 'desert' || biome === 'badlands' ? WallId.SANDSTONE : WallId.DIRT;
      } else {
        tiles[idx] =
          (biome === 'desert' || biome === 'warm_ocean') && y < sy + 9 ? BlockId.SANDSTONE :
          y >= Math.floor(WORLD_H * 0.78) ? BlockId.DEEPSLATE :
          BlockId.STONE;
        walls[idx] = biome === 'desert' && y < sy + 9 ? WallId.SANDSTONE : WallId.STONE;
      }
    }
    // Fill ocean water level cleanly above sea floor
    if (biome === 'ocean' || biome === 'warm_ocean') {
      const seaLevel = baseElevation + 2;
      for (let wy = seaLevel; wy < sy; wy++) {
        if (inBounds(x, wy)) tiles[tileIndex(x, wy)] = BlockId.WATER;
      }
      if (biome === 'warm_ocean' && sy > seaLevel + 2 && rand() < 0.25 && inBounds(x, sy - 1)) {
        tiles[tileIndex(x, sy - 1)] = BlockId.CORAL_BLOCK;
      }
    }
    // Ice spikes spires in ice_spikes biome
    if (biome === 'ice_spikes' && rand() < 0.08 && x > 6 && x < WORLD_W - 6) {
      const spireH = 4 + Math.floor(rand() * 6);
      for (let iy = 1; iy <= spireH; iy++) {
        if (inBounds(x, sy - iy)) tiles[tileIndex(x, sy - iy)] = BlockId.PACKED_ICE;
      }
      if (rand() < 0.5 && inBounds(x, sy - 1)) tiles[tileIndex(x, sy)] = BlockId.SNOW_BLOCK;
    }
  }

  // Carve underground cave network using 2D multi-octave noise
  for (let y = 44; y < WORLD_H - 5; y++) {
    for (let x = 3; x < WORLD_W - 3; x++) {
      if (x >= villageStart - 2 && x <= villageEnd + 2 && y < flatVillageY + 8) continue;

      const c1 = valueNoise2D(x / 12, y / 8, seed + 303);
      const c2 = valueNoise2D(x / 5.5, y / 4.5, seed + 404);
      const combined = c1 * 0.65 + c2 * 0.35;

      const depthFactor = y > WORLD_H - 36 ? 0.045 : 0;
      if (combined > 0.64 - depthFactor) {
        const idx = tileIndex(x, y);
        if (tiles[idx] !== BlockId.BEDROCK) {
          tiles[idx] = BlockId.AIR;
        }
      }
    }
  }

  // Carve an inviting natural cave entrance west of spawn
  for (let step = 0; step < 30; step++) {
    const cx = Math.round(spawnX - 11 - step * 0.45 + Math.sin(step * 0.4) * 2);
    const cy = Math.round(surfaceY[Math.max(4, Math.min(WORLD_W - 5, spawnX - 11))] + step * 0.9);
    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (inBounds(cx + dx, cy + dy) && cy + dy < WORLD_H - 6) {
          if (Math.abs(dx) + Math.abs(dy) <= 3) {
            tiles[tileIndex(cx + dx, cy + dy)] = BlockId.AIR;
          }
        }
      }
    }
  }

  // Carve seed-based surface ponds across the expanded 1024x192 map (outside villages)
  const pondCount = 16;
  for (let i = 0; i < pondCount; i++) {
    const px = 22 + Math.floor(((i + 0.5) / pondCount) * (WORLD_W - 44)) + Math.floor((rand() - 0.5) * 32);
    if (px >= spawnX - 6 && px <= villageEnd + 8) continue;
    if (px >= westVillageStart - 6 && px <= westVillageEnd + 6) continue;
    if (px >= midWestVillageStart - 6 && px <= midWestVillageEnd + 6) continue;
    if (px >= midEastVillageStart - 6 && px <= midEastVillageEnd + 6) continue;
    if (px >= eastVillageStart - 6 && px <= eastVillageEnd + 6) continue;
    const py = surfaceY[Math.max(0, Math.min(WORLD_W - 1, px))];
    const halfW = 3 + Math.floor(rand() * 4);
    for (let dx = -halfW; dx <= halfW; dx++) {
      const tx = px + dx;
      if (!inBounds(tx, py)) continue;
      const depth = 3 - Math.floor(Math.abs(dx) / 2);
      for (let dy = 0; dy < depth; dy++) {
        if (inBounds(tx, py + dy)) {
          tiles[tileIndex(tx, py + dy)] = BlockId.WATER;
        }
      }
    }
  }

  // Guaranteed deep lava caverns scaled to 1024x192 map
  const lavaChambers = 20;
  for (let i = 0; i < lavaChambers; i++) {
    const lx = 26 + Math.floor(((i + 0.5) / lavaChambers) * (WORLD_W - 52)) + Math.floor((rand() - 0.5) * 28);
    const ly = WORLD_H - 12;
    const rx = 5 + Math.floor(rand() * 6);
    for (let dx = -rx; dx <= rx; dx++) {
      for (let dy = -3; dy <= 2; dy++) {
        const tx = lx + dx;
        const ty = ly + dy;
        if (!inBounds(tx, ty) || ty >= WORLD_H - 4) continue;
        if ((dx * dx) / (rx * rx) + (dy * dy) / 9 <= 1.0) {
          const idx = tileIndex(tx, ty);
          if (tiles[idx] !== BlockId.BEDROCK) {
            tiles[idx] = dy >= 0 ? BlockId.LAVA : BlockId.AIR;
          }
        }
      }
      const floorX = lx + dx;
      const floorY = ly + 3;
      if (inBounds(floorX, floorY) && tiles[tileIndex(floorX, floorY)] === BlockId.STONE && rand() < 0.5) {
        tiles[tileIndex(floorX, floorY)] = BlockId.OBSIDIAN;
      }
    }
  }

  // Deep Lava pools + Obsidian borders in existing deep caves
  for (let y = WORLD_H - 14; y < WORLD_H - 4; y++) {
    for (let x = 8; x < WORLD_W - 8; x++) {
      const idx = tileIndex(x, y);
      if (tiles[idx] === BlockId.AIR && y >= WORLD_H - 10) {
        tiles[idx] = BlockId.LAVA;
        if (inBounds(x, y + 1) && tiles[tileIndex(x, y + 1)] === BlockId.STONE && rand() < 0.28) {
          tiles[tileIndex(x, y + 1)] = BlockId.OBSIDIAN;
        }
      }
    }
  }

  // Helper to place mineral veins inside stone with Minecraft-accurate biome/altitude rules
  const spawnOreVeins = (
    blockId: BlockId,
    minY: number,
    maxY: number,
    attempts: number,
    veinMin: number,
    veinMax: number,
    predicate?: (x: number, y: number, biome: BiomeType) => boolean
  ) => {
    for (let i = 0; i < attempts; i++) {
      const ox = 4 + Math.floor(rand() * (WORLD_W - 8));
      const oy = minY + Math.floor(rand() * Math.max(1, maxY - minY));
      const biome = biomes[ox];
      if (predicate && !predicate(ox, oy, biome)) continue;
      const size = veinMin + Math.floor(rand() * (veinMax - veinMin + 1));
      let vx = ox;
      let vy = oy;
      for (let j = 0; j < size; j++) {
        if (inBounds(vx, vy) && tiles[tileIndex(vx, vy)] === BlockId.STONE) {
          if (!predicate || predicate(vx, vy, biomes[vx])) {
            tiles[tileIndex(vx, vy)] = blockId;
          }
        }
        const dir = Math.floor(rand() * 4);
        if (dir === 0) vx++;
        else if (dir === 1) vx--;
        else if (dir === 2) vy++;
        else vy--;
      }
    }
  };

  // Authentic Minecraft ore altitude & biome distribution:
  // - Coal & Iron spawn both underground and high inside mountain peaks!
  // - Copper spawns in upper-mid stone/caves.
  // - Gold spawns deep underground, plus at higher altitudes in deserts!
  // - Lapis spawns mid-deep; Redstone & Diamond strictly deep near lava/bedrock.
  // - Emerald spawns exclusively inside Mountains biome!
  spawnOreVeins(BlockId.GRAVEL, 48, WORLD_H - 10, 680, 4, 8);
  spawnOreVeins(BlockId.COAL_ORE, 22, WORLD_H - 44, 1550, 4, 8, (x, y, b) =>
    y >= 46 ? true : b === 'mountains' && y >= surfaceY[x] + 2
  );
  spawnOreVeins(BlockId.COPPER_ORE, 30, WORLD_H - 58, 1080, 3, 6, (x, y) => y >= surfaceY[x] + 2);
  spawnOreVeins(BlockId.IRON_ORE, 22, WORLD_H - 18, 1420, 3, 6, (x, y, b) =>
    y >= 50 ? true : b === 'mountains' && y >= surfaceY[x] + 2
  );
  spawnOreVeins(BlockId.LAPIS_ORE, 94, WORLD_H - 16, 640, 2, 5, (_x, y) => y >= 94);
  spawnOreVeins(BlockId.GOLD_ORE, 48, WORLD_H - 14, 880, 2, 5, (x, y, b) =>
    y >= 92 || (b === 'desert' && y >= surfaceY[x] + 4)
  );
  spawnOreVeins(BlockId.REDSTONE_ORE, 116, WORLD_H - 10, 780, 3, 6, (_x, y) => y >= 116);
  spawnOreVeins(
    BlockId.EMERALD_ORE,
    24,
    WORLD_H - 18,
    1800,
    1,
    3,
    (x, y, b) => b === 'mountains' && y >= surfaceY[x] + 2
  );
  const diamondMinY = Math.floor(WORLD_H * 0.75);
  spawnOreVeins(BlockId.DIAMOND_ORE, diamondMinY, WORLD_H - 8, 600, 2, 4, (_x, y) => y >= diamondMinY);
  spawnOreVeins(BlockId.OBSIDIAN, Math.floor(WORLD_H * 0.85), WORLD_H - 6, 260, 2, 4, (_x, y) => y >= Math.floor(WORLD_H * 0.85));

  // Guarantee at least one emerald pocket inside mountain stone across all seeds
  let hasEmerald = false;
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] === BlockId.EMERALD_ORE) {
      hasEmerald = true;
      break;
    }
  }
  if (!hasEmerald) {
    for (let x = 20; x < WORLD_W - 20 && !hasEmerald; x++) {
      if (biomes[x] !== 'mountains') continue;
      for (let y = surfaceY[x] + 6; y < WORLD_H - 20; y++) {
        if (tiles[tileIndex(x, y)] === BlockId.STONE) {
          tiles[tileIndex(x, y)] = BlockId.EMERALD_ORE;
          hasEmerald = true;
          break;
        }
      }
    }
  }
  // Guarantee exposed coal & iron ore veins inside mountain peaks (y < 46)
  for (let x = 10; x < WORLD_W - 10; x++) {
    if (biomes[x] !== 'mountains') continue;
    const msy = surfaceY[x];
    if (msy + 3 < 46 && inBounds(x, msy + 3)) {
      if (x % 5 === 0) tiles[tileIndex(x, msy + 3)] = BlockId.COAL_ORE;
      if (x % 7 === 0 && inBounds(x, msy + 4)) tiles[tileIndex(x, msy + 4)] = BlockId.IRON_ORE;
    }
  }

  // Guaranteed visible starter Coal & Iron near the natural cave mouth
  const caveMouthX = spawnX - 11;
  const caveMouthY = surfaceY[caveMouthX];
  for (let i = 0; i < 4; i++) {
    if (inBounds(caveMouthX - 3 + i, caveMouthY + 5)) {
      tiles[tileIndex(caveMouthX - 3 + i, caveMouthY + 5)] = BlockId.COAL_ORE;
    }
    if (inBounds(caveMouthX + 1 + (i % 2), caveMouthY + 7 + Math.floor(i / 2))) {
      tiles[tileIndex(caveMouthX + 1 + (i % 2), caveMouthY + 7 + Math.floor(i / 2))] = BlockId.IRON_ORE;
    }
  }

  // Generate Biome Trees, Wild Edible Foods, Flowers, Tall Grass, Cacti, Bamboo, Giant Mushrooms
  const isAnyLog = (b: BlockId) =>
    b === BlockId.OAK_LOG ||
    b === BlockId.BIRCH_LOG ||
    b === BlockId.SPRUCE_LOG ||
    b === BlockId.ACACIA_LOG ||
    b === BlockId.CHERRY_LOG ||
    b === BlockId.DARK_OAK_LOG ||
    b === BlockId.MANGROVE_LOG ||
    b === BlockId.MUSHROOM_STEM;

  for (let x = 4; x < WORLD_W - 4; x++) {
    if (x >= spawnX - 3 && x <= villageEnd + 2) continue;
    if (x >= westVillageStart - 3 && x <= westVillageEnd + 2) continue;
    if (x >= midWestVillageStart - 3 && x <= midWestVillageEnd + 2) continue;
    if (x >= midEastVillageStart - 3 && x <= midEastVillageEnd + 2) continue;
    if (x >= eastVillageStart - 3 && x <= eastVillageEnd + 2) continue;
    const sy = surfaceY[x];
    const ground = tiles[tileIndex(x, sy)];
    const biome = biomes[x];

    if ((ground === BlockId.SAND || ground === BlockId.RED_SAND) && (biome === 'desert' || biome === 'badlands')) {
      if (rand() < 0.085) {
        const ch = 2 + Math.floor(rand() * 3);
        for (let i = 1; i <= ch; i++) {
          if (inBounds(x, sy - i)) tiles[tileIndex(x, sy - i)] = BlockId.CACTUS;
        }
      }
      continue;
    }

    if (ground === BlockId.MYCELIUM && biome === 'mushroom_fields') {
      const nearby =
        (inBounds(x - 1, sy - 1) && isAnyLog(tiles[tileIndex(x - 1, sy - 1)] as BlockId)) ||
        (inBounds(x - 2, sy - 1) && isAnyLog(tiles[tileIndex(x - 2, sy - 1)] as BlockId)) ||
        (inBounds(x - 3, sy - 1) && isAnyLog(tiles[tileIndex(x - 3, sy - 1)] as BlockId));
      if (!nearby && rand() < 0.16) {
        const cap = rand() < 0.55 ? BlockId.RED_MUSHROOM_BLOCK : BlockId.BROWN_MUSHROOM_BLOCK;
        const mh = 3 + Math.floor(rand() * 2);
        for (let i = 1; i <= mh; i++) {
          if (inBounds(x, sy - i)) tiles[tileIndex(x, sy - i)] = BlockId.MUSHROOM_STEM;
        }
        const top = sy - mh - 1;
        for (let dx = -2; dx <= 2; dx++) {
          if (inBounds(x + dx, top + 1)) tiles[tileIndex(x + dx, top + 1)] = cap;
        }
        for (let dx = -1; dx <= 1; dx++) {
          if (inBounds(x + dx, top)) tiles[tileIndex(x + dx, top)] = cap;
        }
      }
      continue;
    }

    if (ground === BlockId.GRASS || ground === BlockId.SNOW_GRASS || ground === BlockId.PODZOL || ground === BlockId.MUD) {
      if (biome === 'bamboo_jungle' && rand() < 0.34) {
        const bh = 4 + Math.floor(rand() * 6);
        for (let i = 1; i <= bh; i++) {
          if (inBounds(x, sy - i)) tiles[tileIndex(x, sy - i)] = BlockId.BAMBOO;
        }
        continue;
      }

      const treeChance =
        biome === 'jungle' || biome === 'dark_forest'
          ? 0.26
          : biome === 'cherry_grove' || biome === 'forest' || biome === 'birch_forest' || biome === 'taiga' || biome === 'old_growth_taiga' || biome === 'mangrove_swamp'
            ? 0.22
            : biome === 'savanna' || biome === 'swamp' || biome === 'flower_forest'
              ? 0.12
              : biome === 'plains' || biome === 'meadow' || biome === 'sunflower_plains'
                ? 0.06
                : 0.05;
      const nearbyLog =
        (inBounds(x - 1, sy - 1) && isAnyLog(tiles[tileIndex(x - 1, sy - 1)] as BlockId)) ||
        (inBounds(x - 2, sy - 1) && isAnyLog(tiles[tileIndex(x - 2, sy - 1)] as BlockId)) ||
        (inBounds(x - 3, sy - 1) && isAnyLog(tiles[tileIndex(x - 3, sy - 1)] as BlockId));
      if (!nearbyLog && rand() < treeChance && biome !== 'snowy_plains' && biome !== 'ice_spikes') {
        const treeStyle: TreeStyle =
          biome === 'cherry_grove' ? 'cherry' :
          biome === 'dark_forest' ? 'dark_oak' :
          biome === 'mangrove_swamp' || biome === 'swamp' ? 'mangrove' :
          biome === 'birch_forest' || biome === 'flower_forest' ? 'birch' :
          biome === 'taiga' || biome === 'old_growth_taiga' || biome === 'mountains' ? 'spruce' :
          biome === 'savanna' ? 'acacia' :
          biome === 'jungle' || biome === 'bamboo_jungle' ? 'jungle' :
          'oak';
        const treeHeight =
          treeStyle === 'jungle'
            ? 6 + Math.floor(rand() * 3)
            : treeStyle === 'spruce' || treeStyle === 'cherry' || treeStyle === 'dark_oak'
              ? 5 + Math.floor(rand() * 2)
              : 4 + Math.floor(rand() * 3);
        placeTree(tiles, x, sy - 1, treeHeight, treeStyle);
      } else {
        const r = rand();
        if ((biome === 'forest' || biome === 'birch_forest' || biome === 'taiga' || biome === 'old_growth_taiga') && r < 0.08) {
          tiles[tileIndex(x, sy - 1)] = BlockId.BERRY_BUSH;
        } else if ((biome === 'jungle' || biome === 'bamboo_jungle' || biome === 'savanna') && r < 0.065) {
          tiles[tileIndex(x, sy - 1)] = BlockId.MELON_BLOCK;
        } else if ((biome === 'plains' || biome === 'birch_forest' || biome === 'meadow') && r < 0.045) {
          tiles[tileIndex(x, sy - 1)] = rand() < 0.5 ? BlockId.CARROT_CROP : BlockId.POTATO_CROP;
        } else if (biome === 'sunflower_plains' && r < 0.36) {
          tiles[tileIndex(x, sy - 1)] = BlockId.FLOWER_YELLOW;
        } else if ((biome === 'flower_forest' || biome === 'meadow' || biome === 'cherry_grove') && r < 0.38) {
          tiles[tileIndex(x, sy - 1)] = rand() < 0.5 ? BlockId.FLOWER_RED : BlockId.FLOWER_YELLOW;
        } else if (r < 0.25) {
          tiles[tileIndex(x, sy - 1)] = BlockId.TALL_GRASS;
        } else if (r < 0.29) {
          tiles[tileIndex(x, sy - 1)] = BlockId.FLOWER_RED;
        } else if (r < 0.33) {
          tiles[tileIndex(x, sy - 1)] = BlockId.FLOWER_YELLOW;
        }
      }
    }
  }

  // Starter trees + wild berry bushes near spawn so players can immediately chop wood or pick fresh berries
  const starterStyle: TreeStyle =
    mainVillageTheme === 'birch_forest'
      ? 'birch'
      : mainVillageTheme === 'taiga' || mainVillageTheme === 'mountains'
        ? 'spruce'
        : mainVillageTheme === 'savanna'
          ? 'acacia'
          : 'oak';
  placeTree(tiles, spawnX - 4, surfaceY[spawnX - 4] - 1, 5, starterStyle);
  placeTree(tiles, spawnX + 3, surfaceY[spawnX + 3] - 1, 4, starterStyle);
  if (inBounds(spawnX - 2, surfaceY[spawnX - 2] - 1) && tiles[tileIndex(spawnX - 2, surfaceY[spawnX - 2] - 1)] === BlockId.AIR) {
    tiles[tileIndex(spawnX - 2, surfaceY[spawnX - 2] - 1)] = BlockId.BERRY_BUSH;
  }
  if (inBounds(spawnX + 5, surfaceY[spawnX + 5] - 1) && tiles[tileIndex(spawnX + 5, surfaceY[spawnX + 5] - 1)] === BlockId.AIR) {
    tiles[tileIndex(spawnX + 5, surfaceY[spawnX + 5] - 1)] = BlockId.MELON_BLOCK;
  }

  // Build Main Village with seed-shuffled house order, varied widths/heights, door sides, wells & farms!
  const shuffle = <T,>(arr: T[]): T[] => {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const placeLamppost = (px: number, gy: number, theme: BiomeType) => {
    const postBlock = theme === 'desert' ? BlockId.SANDSTONE : BlockId.OAK_LOG;
    const capBlock = theme === 'desert' ? BlockId.SANDSTONE : BlockId.OAK_PLANKS;
    if (!inBounds(px, gy - 5)) return;
    tiles[tileIndex(px, gy - 1)] = postBlock;
    tiles[tileIndex(px, gy - 2)] = postBlock;
    tiles[tileIndex(px, gy - 3)] = postBlock;
    tiles[tileIndex(px, gy - 4)] = capBlock;
    tiles[tileIndex(px, gy - 5)] = BlockId.TORCH;
    if (inBounds(px - 1, gy - 4)) tiles[tileIndex(px - 1, gy - 4)] = BlockId.TORCH;
    if (inBounds(px + 1, gy - 4)) tiles[tileIndex(px + 1, gy - 4)] = BlockId.TORCH;
  };
  const placeWell = (wx: number, gy: number, theme: BiomeType) => {
    const wallMat = theme === 'desert' ? BlockId.SANDSTONE : BlockId.COBBLESTONE;
    const postMat = theme === 'desert' ? BlockId.SANDSTONE : BlockId.FENCE;
    for (let dx = 0; dx < 4; dx++) {
      if (!inBounds(wx + dx, gy)) continue;
      if (dx === 1 || dx === 2) {
        tiles[tileIndex(wx + dx, gy)] = BlockId.WATER;
        if (inBounds(wx + dx, gy + 1)) tiles[tileIndex(wx + dx, gy + 1)] = BlockId.WATER;
        if (inBounds(wx + dx, gy + 2)) tiles[tileIndex(wx + dx, gy + 2)] = wallMat;
      } else {
        tiles[tileIndex(wx + dx, gy)] = wallMat;
        tiles[tileIndex(wx + dx, gy - 1)] = postMat;
        tiles[tileIndex(wx + dx, gy - 2)] = postMat;
      }
      tiles[tileIndex(wx + dx, gy - 3)] = wallMat;
    }
    tiles[tileIndex(wx + 1, gy - 4)] = BlockId.TORCH;
  };
  const placeFarmPlot = (fx0: number, width: number, gy: number) => {
    tiles[tileIndex(fx0, gy)] = BlockId.OAK_LOG;
    tiles[tileIndex(fx0 + width - 1, gy)] = BlockId.OAK_LOG;
    const waterA = fx0 + Math.floor(width / 2);
    tiles[tileIndex(waterA, gy)] = BlockId.WATER;
    if (width >= 7) tiles[tileIndex(waterA - 1, gy)] = BlockId.WATER;
    const cropPool = [BlockId.WHEAT_3, BlockId.CARROT_CROP, BlockId.POTATO_CROP];
    for (let fx = fx0 + 1; fx < fx0 + width - 1; fx++) {
      if (tiles[tileIndex(fx, gy)] === BlockId.WATER) continue;
      tiles[tileIndex(fx, gy)] = BlockId.FARMLAND;
      if (fx === fx0 + 1 && rand() < 0.55) {
        tiles[tileIndex(fx, gy - 1)] = BlockId.MELON_BLOCK;
      } else {
        const pick = cropPool[Math.floor(rand() * cropPool.length)];
        tiles[tileIndex(fx, gy - 1)] = pick === BlockId.WHEAT_3 && rand() < 0.35 ? BlockId.WHEAT_2 : pick;
      }
    }
  };

  const mainRoadBlock = mainVillageTheme === 'desert' ? BlockId.SANDSTONE : BlockId.COBBLESTONE;
  const mainClearEnd = villageStart + 92;
  for (let x = villageStart - 4; x <= mainClearEnd; x++) {
    if (!inBounds(x, flatVillageY)) continue;
    tiles[tileIndex(x, flatVillageY)] = mainRoadBlock;
    for (let y = flatVillageY - 12; y < flatVillageY; y++) {
      if (inBounds(x, y)) {
        tiles[tileIndex(x, y)] = BlockId.AIR;
        walls[tileIndex(x, y)] = WallId.NONE;
      }
    }
  }

  const villagePlan: VillagePlanTile[] = [];
  const initialMobs: MobEntity[] = [];
  let nextId = 1;
  const villagerSpecs: {
    prof: VillagerProfession;
    name: string;
    x: number;
    y: number;
    homeX: number;
    workX: number;
    bedX: number;
    bedY: number;
  }[] = [];

  type VillageSlot = 'blacksmith' | 'butcher' | 'librarian' | 'farmhouse' | 'miner' | 'farm' | 'well';
  const mainSlots: VillageSlot[] = shuffle(['blacksmith', 'butcher', 'librarian', 'farmhouse', 'miner', 'farm', 'well']);
  let cursorX = villageStart + (rand() < 0.5 ? 0 : 1);
  let lampCenter = cursorX + 4;
  let placedLamp = false;
  let mainFarmX: number | null = null;
  let mainFarmerPending: { homeX: number; bedX: number; bedY: number } | null = null;

  for (let si = 0; si < mainSlots.length; si++) {
    const slot = mainSlots[si];
    if (slot === 'blacksmith') {
      const w = 7 + Math.floor(rand() * 3); // 7..9
      const h = 4 + Math.floor(rand() * 2); // 4..5
      const doorSide = rand() < 0.5 ? 'left' : 'right';
      const twoStory = rand() < 0.35;
      const house = buildHouse(tiles, walls, cursorX, flatVillageY, w, h, 'blacksmith', chests, mainVillageTheme, doorSide, twoStory, villagePlan);
      // Exposed Iron Ore Quarry outcrop beside the Blacksmith so Ông Rèn actively mines iron ore!
      const oreX = cursorX + w + 1;
      if (inBounds(oreX, flatVillageY - 1)) {
        tiles[tileIndex(oreX, flatVillageY - 1)] = BlockId.IRON_ORE;
        tiles[tileIndex(oreX, flatVillageY)] = BlockId.IRON_ORE;
        if (inBounds(oreX + 1, flatVillageY - 1)) {
          tiles[tileIndex(oreX + 1, flatVillageY - 1)] = BlockId.COAL_ORE;
          tiles[tileIndex(oreX + 1, flatVillageY)] = BlockId.IRON_ORE;
        }
      }
      lampCenter = house.houseX;
      const workTileX = Math.min(WORLD_W - 6, oreX - 1);
      villagerSpecs.push({
        prof: 'blacksmith',
        name: 'Ông Rèn',
        x: workTileX,
        y: flatVillageY,
        homeX: house.houseX,
        workX: workTileX,
        bedX: house.bedX,
        bedY: house.bedY,
      });
      cursorX += w + 3 + Math.floor(rand() * 2);
    } else if (slot === 'miner') {
      const w = 7 + Math.floor(rand() * 2); // 7..8
      const h = 4 + Math.floor(rand() * 2); // 4..5
      const house = buildHouse(tiles, walls, cursorX, flatVillageY, w, h, 'blacksmith', chests, mainVillageTheme, rand() < 0.5 ? 'left' : 'right', false, villagePlan);
      const mineX = Math.min(WORLD_W - 8, cursorX + w + 1);
        // Village Quarry shaft with Coal, Copper, Iron & Gold ore nodes for Miner villager
      for (let mx = mineX; mx <= mineX + 3; mx++) {
        if (!inBounds(mx, flatVillageY)) continue;
        tiles[tileIndex(mx, flatVillageY - 1)] = mx === mineX ? BlockId.COAL_ORE : mx === mineX + 1 ? BlockId.IRON_ORE : mx === mineX + 2 ? BlockId.COPPER_ORE : BlockId.GOLD_ORE;
        tiles[tileIndex(mx, flatVillageY)] = mx === mineX + 2 ? BlockId.GOLD_ORE : BlockId.STONE;
      }
      if (inBounds(mineX, flatVillageY - 2)) tiles[tileIndex(mineX, flatVillageY - 2)] = BlockId.LANTERN;
      villagerSpecs.push({
        prof: 'miner',
        name: 'Thợ mỏ Bảo',
        x: mineX,
        y: flatVillageY,
        homeX: house.houseX,
        workX: mineX,
        bedX: house.bedX,
        bedY: house.bedY,
      });
      cursorX += w + 5;
    } else if (slot === 'butcher') {
      const w = 6 + Math.floor(rand() * 3); // 6..8
      const h = 4 + Math.floor(rand() * 2); // 4..5
      const doorSide = rand() < 0.5 ? 'left' : 'right';
      const twoStory = rand() < 0.45;
      const house = buildHouse(tiles, walls, cursorX, flatVillageY, w, h, 'farmer', chests, mainVillageTheme, doorSide, twoStory, villagePlan);
      villagerSpecs.push({
        prof: 'butcher',
        name: 'Chú Bếp',
        x: house.houseX,
        y: flatVillageY,
        homeX: house.houseX,
        workX: house.houseX,
        bedX: house.bedX,
        bedY: house.bedY,
      });
      cursorX += w + 2 + Math.floor(rand() * 2);
    } else if (slot === 'librarian') {
      const w = 6 + Math.floor(rand() * 3); // 6..8
      const h = 5 + Math.floor(rand() * 2); // 5..6
      const doorSide = rand() < 0.5 ? 'left' : 'right';
      const twoStory = rand() < 0.55;
      const house = buildHouse(tiles, walls, cursorX, flatVillageY, w, h, 'librarian', chests, mainVillageTheme, doorSide, twoStory, villagePlan);
      villagerSpecs.push({
        prof: 'librarian',
        name: 'Thầy Sách',
        x: house.houseX,
        y: flatVillageY,
        homeX: house.houseX,
        workX: house.houseX,
        bedX: house.bedX,
        bedY: house.bedY,
      });
      cursorX += w + 2 + Math.floor(rand() * 2);
    } else if (slot === 'farmhouse') {
      const w = 6 + Math.floor(rand() * 2); // 6..7
      const h = 4 + Math.floor(rand() * 2); // 4..5
      const doorSide = rand() < 0.5 ? 'left' : 'right';
      const house = buildHouse(tiles, walls, cursorX, flatVillageY, w, h, 'farmer', chests, mainVillageTheme, doorSide, false, villagePlan);
      mainFarmerPending = { homeX: house.houseX, bedX: house.bedX, bedY: house.bedY };
      cursorX += w + 2 + Math.floor(rand() * 2);
    } else if (slot === 'farm') {
      // Widened by +6 blocks (was 6..8 -> now 12..14)
      const fw = 12 + Math.floor(rand() * 3);
      placeFarmPlot(cursorX, fw, flatVillageY);
      mainFarmX = cursorX + Math.floor(fw / 2);
      cursorX += fw + 2 + Math.floor(rand() * 2);
    } else if (slot === 'well') {
      placeWell(cursorX, flatVillageY, mainVillageTheme);
      cursorX += 5 + Math.floor(rand() * 2);
    }
    if (!placedLamp && si === 1) {
      placeLamppost(cursorX - 1, flatVillageY, mainVillageTheme);
      placedLamp = true;
    }
  }
  if (!placedLamp) placeLamppost(lampCenter, flatVillageY, mainVillageTheme);
  if (mainFarmerPending) {
    const farmWorkX = mainFarmX ?? mainFarmerPending.homeX;
    villagerSpecs.push({
      prof: 'farmer',
      name: 'Bác Nông',
      x: farmWorkX,
      y: flatVillageY,
      homeX: mainFarmerPending.homeX,
      workX: farmWorkX,
      bedX: mainFarmerPending.bedX,
      bedY: mainFarmerPending.bedY,
    });
  }

  const getTileWall = (tx: number, ty: number) => {
    if (!inBounds(tx, ty)) return { tile: BlockId.AIR, wall: WallId.NONE };
    const idx = tileIndex(tx, ty);
    return { tile: tiles[idx] as BlockId, wall: walls[idx] as WallId };
  };

  const findOutsideGolemX = (preferredX: number, minX: number, maxX: number, gy: number): number => {
    const start = Math.round(preferredX);
    for (let offset = 0; offset <= Math.max(maxX - minX, 32); offset++) {
      for (const dir of offset === 0 ? [0] : [1, -1]) {
        const cx = start + offset * dir;
        if (cx < minX || cx > maxX) continue;
        if (isClearOutsideSpot(cx, gy, WORLD_W, WORLD_H, getTileWall)) {
          return cx + 0.5;
        }
      }
    }
    return Math.max(4, minX) + 0.5;
  };

  // Helper to build a uniquely shuffled biome-themed outpost village where EVERY villager owns a house & bed
  const buildOutpost = (startX: number, endX: number, gy: number, theme: BiomeType, labelPrefix: string) => {
    const road = theme === 'desert' ? BlockId.SANDSTONE : BlockId.COBBLESTONE;
    const clearEnd = Math.max(endX + 12, startX + 46);
    for (let x = startX - 2; x <= clearEnd; x++) {
      if (!inBounds(x, gy)) continue;
      tiles[tileIndex(x, gy)] = road;
      for (let y = gy - 11; y < gy; y++) {
        if (inBounds(x, y)) {
          tiles[tileIndex(x, y)] = BlockId.AIR;
          walls[tileIndex(x, y)] = WallId.NONE;
        }
      }
    }
    const order = shuffle<'miner' | 'farmer' | 'farm'>(['miner', 'farmer', 'farm']);
    let ox = startX + Math.floor(rand() * 2);
    let outpostFarmerHouse: { houseX: number; bedX: number; bedY: number } | null = null;
    let outpostFarmX: number | null = null;
    for (let oi = 0; oi < order.length; oi++) {
      const kind = order[oi];
      if (kind === 'miner') {
        const w = 7 + Math.floor(rand() * 2);
        const h = 4 + Math.floor(rand() * 2);
        const house = buildHouse(tiles, walls, ox, gy, w, h, 'blacksmith', chests, theme, rand() < 0.5 ? 'left' : 'right', rand() < 0.3, villagePlan);
        const oreX = Math.min(WORLD_W - 4, ox + w + 1);
        if (inBounds(oreX, gy - 1)) {
          tiles[tileIndex(oreX, gy - 1)] = BlockId.IRON_ORE;
          tiles[tileIndex(oreX, gy)] = BlockId.COAL_ORE;
        }
        villagerSpecs.push({
          prof: 'miner',
          name: `${labelPrefix} Thợ mỏ`,
          x: house.houseX,
          y: gy,
          homeX: house.houseX,
          workX: Math.min(WORLD_W - 5, oreX - 1),
          bedX: house.bedX,
          bedY: house.bedY,
        });
        ox += w + 3 + Math.floor(rand() * 2);
      } else if (kind === 'farmer') {
        const w = 6 + Math.floor(rand() * 3);
        const h = 4 + Math.floor(rand() * 2);
        outpostFarmerHouse = buildHouse(tiles, walls, ox, gy, w, h, 'farmer', chests, theme, rand() < 0.5 ? 'left' : 'right', rand() < 0.4, villagePlan);
        ox += w + 2 + Math.floor(rand() * 2);
      } else {
        // Widened by +6 blocks (was 5..7 -> now 11..13)
        const fw = 11 + Math.floor(rand() * 3);
        placeFarmPlot(ox, fw, gy);
        outpostFarmX = ox + Math.floor(fw / 2);
        ox += fw + 2 + Math.floor(rand() * 2);
      }
      if (oi === 0) {
        if (rand() < 0.5) placeWell(ox - 1, gy, theme), (ox += 4);
        else placeLamppost(ox - 1, gy, theme);
      }
    }
    if (outpostFarmerHouse) {
      const fWorkX = outpostFarmX ?? outpostFarmerHouse.houseX;
      villagerSpecs.push({
        prof: 'farmer',
        name: `${labelPrefix} Nông`,
        x: fWorkX,
        y: gy,
        homeX: outpostFarmerHouse.houseX,
        workX: fWorkX,
        bedX: outpostFarmerHouse.bedX,
        bedY: outpostFarmerHouse.bedY,
      });
    }
    const golemOutX = findOutsideGolemX(ox + 1, startX - 2, clearEnd, gy);
    initialMobs.push({
      id: nextId++,
      kind: 'iron_golem',
      x: golemOutX,
      y: gy,
      vx: 0,
      vy: 0,
      w: 1.05,
      h: 2.3,
      hp: 65,
      maxHp: 65,
      facing: -1,
      onGround: true,
      hostile: false,
      aiTimer: 2,
      aiDir: 1,
      walkCycle: 0,
      hitFlash: 0,
      attackCooldown: 0,
      telegraphTimer: 0,
      deadTimer: 0,
      homeX: golemOutX,
      squashX: 1,
      squashY: 1,
    });
  };

  buildOutpost(westVillageStart, westVillageEnd, westVillageY, westTheme, 'Tây');
  buildOutpost(midWestVillageStart, midWestVillageEnd, midWestOut.y, midWestOut.theme, 'Bắc');
  buildOutpost(midEastVillageStart, midEastVillageEnd, midEastOut.y, midEastOut.theme, 'Nam');
  buildOutpost(eastVillageStart, eastVillageEnd, eastVillageY, eastTheme, 'Đông');

  for (const spec of villagerSpecs) {
    initialMobs.push({
      id: nextId++,
      kind: 'villager',
      x: spec.x + 0.5,
      y: spec.y,
      vx: 0,
      vy: 0,
      w: 0.72,
      h: 1.85,
      hp: 20,
      maxHp: 20,
      facing: -1,
      onGround: true,
      hostile: false,
      aiTimer: 1 + rand() * 3,
      aiDir: 0,
      walkCycle: 0,
      hitFlash: 0,
      attackCooldown: 0,
      telegraphTimer: 0,
      deadTimer: 0,
      homeX: spec.homeX + 0.5,
      workX: spec.workX + 0.5,
      bedX: spec.bedX,
      bedY: spec.bedY,
      profession: spec.prof,
      villagerName: spec.name,
      trades: createVillagerTrades(spec.prof),
      squashX: 1,
      squashY: 1,
    });
  }

  // 2 Iron Golems patrolling clear outdoor ground around the main village (never inside houses)
  const preferredGolems = [villageStart - 2, cursorX + 1];
  for (const prefX of preferredGolems) {
    const gx = findOutsideGolemX(prefX, villageStart - 4, mainClearEnd, flatVillageY);
    initialMobs.push({
      id: nextId++,
      kind: 'iron_golem',
      x: gx,
      y: flatVillageY,
      vx: 0,
      vy: 0,
      w: 1.05,
      h: 2.3,
      hp: 65,
      maxHp: 65,
      facing: -1,
      onGround: true,
      hostile: false,
      aiTimer: 2,
      aiDir: 1,
      walkCycle: 0,
      hitFlash: 0,
      attackCooldown: 0,
      telegraphTimer: 0,
      deadTimer: 0,
      homeX: villageCenter,
      squashX: 1,
      squashY: 1,
    });
  }

  // Friendly & biome-specific tameable animals across the expanded world
  const nearAnimals: { kind: MobKind; x: number }[] = [
    { kind: 'cow', x: spawnX - 8 },
    { kind: 'sheep', x: spawnX + 5 },
    { kind: 'wolf', x: spawnX + 10 },
    { kind: 'wolf', x: spawnX + 12 },
    { kind: 'rabbit', x: spawnX - 4 },
    { kind: 'fox', x: spawnX - 12 },
    { kind: 'horse', x: spawnX - 16 },
    { kind: 'cat', x: villageStart + 7 },
    { kind: 'bee', x: spawnX + 3 },
    { kind: 'bee', x: spawnX + 4 },
    { kind: 'donkey', x: villageEnd + 9 },
    { kind: 'chicken', x: villageStart + 14 },
    { kind: 'pig', x: villageEnd + 4 },
  ];

  for (const a of nearAnimals) {
    if (inBounds(a.x, 0)) {
      const yOffset = a.kind === 'bee' || a.kind === 'parrot' ? -2.2 : 0;
      initialMobs.push(createAnimal(nextId++, a.kind, a.x + 0.5, surfaceY[a.x] + yOffset));
    }
  }

  for (let x = 14; x < WORLD_W - 14; x += 14) {
    if (x >= spawnX - 10 && x <= villageEnd + 6) continue;
    if (x >= westVillageStart - 4 && x <= westVillageEnd + 4) continue;
    if (x >= midWestVillageStart - 4 && x <= midWestVillageEnd + 4) continue;
    if (x >= midEastVillageStart - 4 && x <= midEastVillageEnd + 4) continue;
    if (x >= eastVillageStart - 4 && x <= eastVillageEnd + 4) continue;
    if (rand() < 0.85) {
      const biome = biomes[x];
      const kind = pickBiomeAnimal(biome, rand);
      const beh = ANIMAL_BEHAVIOR_CONFIG[kind];
      const minG = beh?.packSpawnMin ?? 1;
      const maxG = beh?.packSpawnMax ?? 1;
      const count = minG + Math.floor(rand() * (maxG - minG + 1));
      const flyOffset = kind === 'bee' || kind === 'parrot' ? -2.4 : kind === 'bat' ? 4 : 0;
      for (let k = 0; k < count; k++) {
        const sx = Math.max(6, Math.min(WORLD_W - 6, x + (k === 0 ? 0 : k * 2 - (count > 2 ? 2 : 0))));
        // Keep packmates strictly in the same terrain/biome so animals stay climate-adapted
        if (biomes[sx] !== biome && k > 0) continue;
        initialMobs.push(createAnimal(nextId++, kind, sx + 0.5, surfaceY[sx] + flyOffset));
      }
    }
  }

  // Guarantee at least one of every biome animal exists across the world
  const requiredBiomeAnimals: { kind: MobKind; prefBiomes: BiomeType[]; yOffset?: number }[] = [
    { kind: 'wolf', prefBiomes: ['taiga', 'old_growth_taiga', 'forest'] },
    { kind: 'fox', prefBiomes: ['cherry_grove', 'taiga', 'forest'] },
    { kind: 'ocelot', prefBiomes: ['jungle', 'bamboo_jungle'] },
    { kind: 'rabbit', prefBiomes: ['meadow', 'plains', 'desert'] },
    { kind: 'panda', prefBiomes: ['bamboo_jungle', 'jungle'] },
    { kind: 'polar_bear', prefBiomes: ['snowy_plains', 'ice_spikes'] },
    { kind: 'camel', prefBiomes: ['desert', 'badlands', 'savanna'] },
    { kind: 'frog', prefBiomes: ['swamp', 'mangrove_swamp'] },
    { kind: 'horse', prefBiomes: ['plains', 'sunflower_plains', 'meadow', 'savanna'] },
    { kind: 'donkey', prefBiomes: ['plains', 'savanna', 'meadow'] },
    { kind: 'llama', prefBiomes: ['mountains', 'savanna'] },
    { kind: 'goat', prefBiomes: ['mountains', 'snowy_plains', 'stony_shore'] },
    { kind: 'cat', prefBiomes: ['plains', 'forest'] },
    { kind: 'mooshroom', prefBiomes: ['mushroom_fields', 'flower_forest'] },
    { kind: 'parrot', prefBiomes: ['jungle', 'bamboo_jungle'], yOffset: -2.6 },
    { kind: 'bee', prefBiomes: ['flower_forest', 'cherry_grove', 'meadow', 'plains'], yOffset: -2.2 },
    { kind: 'turtle', prefBiomes: ['ocean', 'warm_ocean', 'stony_shore', 'swamp'] },
    { kind: 'dolphin', prefBiomes: ['ocean', 'warm_ocean'] },
    { kind: 'axolotl', prefBiomes: ['swamp', 'mangrove_swamp', 'warm_ocean'] },
    { kind: 'bat', prefBiomes: ['mountains', 'dark_forest', 'taiga'], yOffset: 5 },
  ];
  for (const req of requiredBiomeAnimals) {
    if (initialMobs.some((m) => m.kind === req.kind)) continue;
    const matchX = biomes.findIndex((b, idx) => idx > 20 && idx < WORLD_W - 20 && req.prefBiomes.includes(b));
    const sx = matchX >= 0 ? matchX : Math.floor(WORLD_W * 0.25);
    initialMobs.push(createAnimal(nextId++, req.kind, sx + 0.5, surfaceY[sx] + (req.yOffset ?? 0)));
  }

  // === ALL ICONIC MINECRAFT STRUCTURES ===
  const addLootChest = (cx: number, cy: number, items: { id: string; count: number }[]) => {
    if (!inBounds(cx, cy)) return;
    tiles[tileIndex(cx, cy)] = BlockId.CHEST;
    const key = `${cx},${cy}`;
    const arr: (ChestState['items'][number])[] = new Array(18).fill(null);
    items.forEach((it, idx) => {
      if (idx < 18) arr[idx] = { ...it };
    });
    chests[key] = { key, items: arr };
  };

  const safeSet = (tx: number, ty: number, b: BlockId, w?: WallId) => {
    if (!inBounds(tx, ty)) return;
    tiles[tileIndex(tx, ty)] = b;
    if (w !== undefined) walls[tileIndex(tx, ty)] = w;
  };

  const clearRect = (x0: number, y0: number, x1: number, y1: number, w?: WallId) => {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) safeSet(x, y, BlockId.AIR, w);
    }
  };

  const buildNetherPortal = (cx: number, groundY: number, lit: boolean, label: string, kind: 'nether_portal' | 'ruined_portal') => {
    // Platform base
    for (let dx = -3; dx <= 3; dx++) {
      safeSet(cx + dx, groundY, dx === -3 || dx === 3 ? BlockId.NETHERRACK : BlockId.OBSIDIAN);
      safeSet(cx + dx, groundY + 1, dx % 2 === 0 ? BlockId.NETHERRACK : BlockId.MAGMA_BLOCK);
      for (let dy = 1; dy <= 7; dy++) safeSet(cx + dx, groundY - dy, BlockId.AIR);
    }
    // 4x5 Obsidian frame (with optional crying obsidian for ruined portal)
    for (let x = cx - 2; x <= cx + 1; x++) {
      safeSet(x, groundY - 1, !lit && x === cx + 1 ? BlockId.CRYING_OBSIDIAN : BlockId.OBSIDIAN);
      if (lit || x !== cx + 1) {
        safeSet(x, groundY - 5, !lit && x === cx - 2 ? BlockId.CRYING_OBSIDIAN : BlockId.OBSIDIAN);
      }
    }
    for (let y = groundY - 5; y <= groundY - 1; y++) {
      safeSet(cx - 2, y, !lit && y === groundY - 3 ? BlockId.CRYING_OBSIDIAN : BlockId.OBSIDIAN);
      if (lit || y > groundY - 4) {
        safeSet(cx + 1, y, BlockId.OBSIDIAN);
      }
    }
    if (lit) {
      for (let y = groundY - 4; y <= groundY - 2; y++) {
        safeSet(cx - 1, y, BlockId.NETHER_PORTAL);
        safeSet(cx, y, BlockId.NETHER_PORTAL);
      }
      safeSet(cx - 3, groundY - 1, BlockId.GLOWSTONE);
      safeSet(cx + 2, groundY - 1, BlockId.GLOWSTONE);
    } else {
      safeSet(cx + 3, groundY - 1, BlockId.GOLD_BLOCK);
      addLootChest(cx - 3, groundY - 1, [
        { id: 'obsidian', count: 6 },
        { id: 'gold_ingot', count: 4 },
        { id: 'golden_apple', count: 1 },
        { id: 'iron_sword', count: 1 },
      ]);
    }
    structures.push({ kind, name: label, x: cx, y: groundY - 2 });
  };

  // Record villages
  structures.push({ kind: 'village', name: 'Làng chính', x: villageCenter, y: flatVillageY });
  structures.push({ kind: 'village', name: 'Làng Tây', x: Math.floor((westVillageStart + westVillageEnd) / 2), y: westVillageY });
  structures.push({ kind: 'village', name: 'Làng Đông', x: Math.floor((eastVillageStart + eastVillageEnd) / 2), y: eastVillageY });

  // 1. Lit Nether Portal right near spawn (immediately discoverable!)
  const mainPortalX = Math.max(20, spawnX - 18);
  buildNetherPortal(mainPortalX, surfaceY[mainPortalX], true, 'Cổng Địa ngục', 'nether_portal');

  // Helper to avoid all village ranges (checking full structure footprint [x - halfW, x + halfW])
  const usedRanges: [number, number][] = [
    [villageStart - 24, mainClearEnd + 10],
    [westVillageStart - 16, westVillageEnd + 16],
    [midWestVillageStart - 16, midWestVillageEnd + 16],
    [midEastVillageStart - 16, midEastVillageEnd + 16],
    [eastVillageStart - 16, eastVillageEnd + 16],
    [mainPortalX - 8, mainPortalX + 8],
  ];
  const avoidVillages = (prefX: number, halfW = 12): number => {
    let x = Math.max(halfW + 10, Math.min(WORLD_W - halfW - 10, prefX));
    for (let tries = 0; tries < 24; tries++) {
      let overlap = false;
      for (const [a, b] of usedRanges) {
        if (x + halfW >= a && x - halfW <= b) {
          x = b + halfW + 6;
          if (x + halfW >= WORLD_W - 8) x = Math.max(halfW + 10, a - halfW - 6);
          overlap = true;
          break;
        }
      }
      if (!overlap) break;
    }
    x = Math.max(halfW + 10, Math.min(WORLD_W - halfW - 10, x));
    usedRanges.push([x - halfW - 2, x + halfW + 2]);
    return x;
  };

  // 2. Ruined Portal
  const rpX = avoidVillages(Math.floor(WORLD_W * 0.14));
  buildNetherPortal(rpX, surfaceY[rpX], false, 'Cổng hoang tàn', 'ruined_portal');

  // 3. Desert Pyramid
  const dpX = avoidVillages(Math.floor(WORLD_W * 0.20));
  const dpY = surfaceY[dpX];
  for (let layer = 0; layer < 6; layer++) {
    const r = 6 - layer;
    for (let dx = -r; dx <= r; dx++) {
      safeSet(dpX + dx, dpY - layer, layer === 2 && Math.abs(dx) % 2 === 0 ? BlockId.ORANGE_TERRACOTTA : BlockId.SANDSTONE, WallId.SANDSTONE);
    }
  }
  clearRect(dpX - 2, dpY - 3, dpX + 2, dpY - 1, WallId.SANDSTONE);
  safeSet(dpX, dpY - 1, BlockId.BLUE_TERRACOTTA);
  addLootChest(dpX - 1, dpY - 1, [
    { id: 'gold_ingot', count: 8 },
    { id: 'diamond', count: 2 },
    { id: 'emerald', count: 5 },
    { id: 'golden_apple', count: 1 },
  ]);
  safeSet(dpX + 1, dpY - 1, BlockId.TNT);
  structures.push({ kind: 'desert_pyramid', name: 'Kim tự tháp sa mạc', x: dpX, y: dpY - 2 });

  // 4. Desert Well
  const dwX = avoidVillages(Math.floor(WORLD_W * 0.23));
  const dwY = surfaceY[dwX];
  for (let dx = -2; dx <= 2; dx++) safeSet(dwX + dx, dwY, BlockId.SANDSTONE);
  safeSet(dwX - 1, dwY, BlockId.WATER); safeSet(dwX, dwY, BlockId.WATER); safeSet(dwX + 1, dwY, BlockId.WATER);
  for (let dy = 1; dy <= 3; dy++) {
    safeSet(dwX - 2, dwY - dy, BlockId.SANDSTONE);
    safeSet(dwX + 2, dwY - dy, BlockId.SANDSTONE);
  }
  for (let dx = -2; dx <= 2; dx++) safeSet(dwX + dx, dwY - 4, BlockId.SANDSTONE);
  structures.push({ kind: 'desert_well', name: 'Giếng sa mạc', x: dwX, y: dwY - 1 });

  // 5. Jungle Temple
  const jtX = avoidVillages(Math.floor(WORLD_W * 0.33));
  const jtY = surfaceY[jtX];
  for (let dx = -5; dx <= 5; dx++) {
    safeSet(jtX + dx, jtY, BlockId.MOSSY_COBBLESTONE);
    for (let dy = 1; dy <= 5; dy++) safeSet(jtX + dx, jtY - dy, dy === 5 || Math.abs(dx) === 5 ? BlockId.MOSSY_COBBLESTONE : BlockId.AIR, WallId.COBBLESTONE);
  }
  for (let dx = -3; dx <= 3; dx++) safeSet(jtX + dx, jtY - 6, BlockId.MOSSY_COBBLESTONE);
  safeSet(jtX - 5, jtY - 1, BlockId.AIR); safeSet(jtX - 5, jtY - 2, BlockId.AIR);
  safeSet(jtX + 5, jtY - 1, BlockId.AIR); safeSet(jtX + 5, jtY - 2, BlockId.AIR);
  safeSet(jtX, jtY - 3, BlockId.TORCH);
  addLootChest(jtX + 2, jtY - 1, [{ id: 'emerald', count: 4 }, { id: 'gold_ingot', count: 5 }, { id: 'melon_seeds', count: 8 }]);
  structures.push({ kind: 'jungle_temple', name: 'Đền rừng rậm', x: jtX, y: jtY - 2 });

  // 6. Igloo (with secret basement)
  const igX = avoidVillages(Math.floor(WORLD_W * 0.37));
  const igY = surfaceY[igX];
  for (let dx = -4; dx <= 4; dx++) {
    safeSet(igX + dx, igY, BlockId.SNOW_BLOCK);
    const domeH = Math.max(0, 4 - Math.floor(Math.abs(dx) * 0.8));
    for (let dy = 1; dy <= domeH; dy++) {
      safeSet(igX + dx, igY - dy, dy === domeH || Math.abs(dx) === 4 ? BlockId.SNOW_BLOCK : BlockId.AIR, WallId.STONE);
    }
  }
  safeSet(igX - 4, igY - 1, BlockId.AIR); safeSet(igX - 4, igY - 2, BlockId.AIR);
  safeSet(igX, igY - 1, BlockId.BED);
  safeSet(igX + 2, igY - 1, BlockId.FURNACE);
  safeSet(igX - 2, igY - 1, BlockId.CRAFTING_TABLE);
  // Basement
  clearRect(igX - 2, igY + 4, igX + 2, igY + 6, WallId.STONE);
  for (let ly = igY + 1; ly <= igY + 6; ly++) safeSet(igX, ly, BlockId.LADDER);
  addLootChest(igX + 2, igY + 6, [{ id: 'golden_apple', count: 2 }, { id: 'emerald', count: 3 }, { id: 'bread', count: 4 }]);
  structures.push({ kind: 'igloo', name: 'Lều tuyết Igloo', x: igX, y: igY - 1 });

  // 7. Witch Hut (stilts over water + cauldron)
  const whX = avoidVillages(Math.floor(WORLD_W * 0.41));
  const whY = surfaceY[whX];
  for (let dx = -4; dx <= 4; dx++) safeSet(whX + dx, whY + 1, BlockId.WATER);
  for (let dx = -3; dx <= 3; dx++) {
    safeSet(whX + dx, whY - 2, BlockId.OAK_PLANKS);
    safeSet(whX + dx, whY - 6, BlockId.OAK_PLANKS);
  }
  for (let dy = -1; dy <= 1; dy++) {
    safeSet(whX - 3, whY + dy, BlockId.OAK_LOG);
    safeSet(whX + 3, whY + dy, BlockId.OAK_LOG);
  }
  clearRect(whX - 2, whY - 5, whX + 2, whY - 3, WallId.PLANKS);
  safeSet(whX - 3, whY - 5, BlockId.OAK_PLANKS); safeSet(whX + 3, whY - 5, BlockId.OAK_PLANKS);
  safeSet(whX - 3, whY - 4, BlockId.AIR); safeSet(whX - 3, whY - 3, BlockId.AIR);
  safeSet(whX + 1, whY - 3, BlockId.CAULDRON);
  safeSet(whX - 1, whY - 3, BlockId.CRAFTING_TABLE);
  safeSet(whX, whY - 4, BlockId.TORCH);
  structures.push({ kind: 'witch_hut', name: 'Nhà phù thủy', x: whX, y: whY - 3 });

  // 8. Pillager Outpost
  const poX = avoidVillages(Math.floor(WORLD_W * 0.58));
  const poY = surfaceY[poX];
  for (let floor = 0; floor < 3; floor++) {
    const fy = poY - floor * 4;
    for (let dx = -3; dx <= 3; dx++) {
      safeSet(poX + dx, fy, floor === 0 ? BlockId.COBBLESTONE : BlockId.DARK_OAK_LOG);
      for (let dy = 1; dy <= 3; dy++) {
        safeSet(poX + dx, fy - dy, Math.abs(dx) === 3 ? BlockId.DARK_OAK_LOG : BlockId.AIR, WallId.PLANKS);
      }
    }
    safeSet(poX - 2, fy - 1, BlockId.LADDER); safeSet(poX - 2, fy - 2, BlockId.LADDER); safeSet(poX - 2, fy - 3, BlockId.LADDER);
  }
  for (let dx = -4; dx <= 4; dx++) safeSet(poX + dx, poY - 12, BlockId.DARK_OAK_LOG);
  addLootChest(poX + 2, poY - 9, [{ id: 'arrow', count: 24 }, { id: 'bow', count: 1 }, { id: 'iron_ingot', count: 6 }]);
  structures.push({ kind: 'pillager_outpost', name: 'Tháp Pillager', x: poX, y: poY - 6 });

  // 9. Woodland Mansion
  const wmX = avoidVillages(Math.floor(WORLD_W * 0.63));
  const wmY = surfaceY[wmX];
  for (let dx = -9; dx <= 9; dx++) safeSet(wmX + dx, wmY, BlockId.COBBLESTONE);
  clearRect(wmX - 8, wmY - 8, wmX + 8, wmY - 1, WallId.PLANKS);
  for (let dy = 1; dy <= 8; dy++) {
    safeSet(wmX - 9, wmY - dy, BlockId.DARK_OAK_LOG);
    safeSet(wmX + 9, wmY - dy, BlockId.DARK_OAK_LOG);
  }
  for (let dx = -9; dx <= 9; dx++) {
    safeSet(wmX + dx, wmY - 5, BlockId.DARK_OAK_LOG);
    safeSet(wmX + dx, wmY - 9, BlockId.DARK_OAK_LOG);
  }
  safeSet(wmX - 9, wmY - 1, BlockId.DOOR_CLOSED); safeSet(wmX - 9, wmY - 2, BlockId.AIR);
  safeSet(wmX + 9, wmY - 1, BlockId.DOOR_CLOSED); safeSet(wmX + 9, wmY - 2, BlockId.AIR);
  safeSet(wmX - 5, wmY - 1, BlockId.BOOKSHELF); safeSet(wmX - 4, wmY - 1, BlockId.BOOKSHELF);
  safeSet(wmX + 4, wmY - 6, BlockId.BED); safeSet(wmX - 3, wmY - 3, BlockId.TORCH); safeSet(wmX + 3, wmY - 7, BlockId.TORCH);
  addLootChest(wmX, wmY - 1, [{ id: 'diamond', count: 3 }, { id: 'emerald', count: 6 }, { id: 'golden_apple', count: 2 }]);
  structures.push({ kind: 'woodland_mansion', name: 'Biệt thự Woodland', x: wmX, y: wmY - 3 });

  // 10. Ocean Monument
  const omX = avoidVillages(Math.floor(WORLD_W * 0.76));
  const omY = surfaceY[omX];
  for (let dx = -8; dx <= 8; dx++) {
    for (let dy = -1; dy <= 6; dy++) {
      if (omY - dy >= 0) safeSet(omX + dx, omY - dy, BlockId.WATER);
    }
  }
  for (let layer = 0; layer < 5; layer++) {
    const r = 7 - layer;
    for (let dx = -r; dx <= r; dx++) {
      safeSet(omX + dx, omY - layer, layer === 4 || Math.abs(dx) === r ? BlockId.PRISMARINE : BlockId.WATER);
    }
  }
  safeSet(omX, omY - 5, BlockId.SEA_LANTERN);
  safeSet(omX - 4, omY - 2, BlockId.SEA_LANTERN);
  safeSet(omX + 4, omY - 2, BlockId.SEA_LANTERN);
  safeSet(omX, omY - 1, BlockId.GOLD_BLOCK);
  safeSet(omX - 1, omY - 1, BlockId.GOLD_BLOCK);
  safeSet(omX + 1, omY - 1, BlockId.GOLD_BLOCK);
  structures.push({ kind: 'ocean_monument', name: 'Đền đại dương', x: omX, y: omY - 2 });

  // 11. Ocean Ruin
  const orX = avoidVillages(Math.floor(WORLD_W * 0.79));
  const orY = surfaceY[orX];
  for (let dx = -3; dx <= 3; dx++) safeSet(orX + dx, orY, BlockId.PRISMARINE);
  safeSet(orX - 3, orY - 1, BlockId.MOSSY_COBBLESTONE); safeSet(orX - 3, orY - 2, BlockId.PRISMARINE);
  safeSet(orX + 3, orY - 1, BlockId.MOSSY_COBBLESTONE); safeSet(orX + 3, orY - 2, BlockId.SEA_LANTERN);
  addLootChest(orX, orY - 1, [{ id: 'emerald', count: 3 }, { id: 'coal', count: 8 }, { id: 'wheat_seeds', count: 6 }]);
  structures.push({ kind: 'ocean_ruin', name: 'Di tích đại dương', x: orX, y: orY - 1 });

  // 12. Shipwreck
  const swX = avoidVillages(Math.floor(WORLD_W * 0.83));
  const swY = surfaceY[swX];
  for (let dx = -5; dx <= 5; dx++) safeSet(swX + dx, swY, BlockId.OAK_PLANKS);
  safeSet(swX - 5, swY - 1, BlockId.OAK_PLANKS); safeSet(swX + 5, swY - 1, BlockId.OAK_PLANKS);
  for (let dy = 1; dy <= 6; dy++) safeSet(swX, swY - dy, BlockId.OAK_LOG);
  for (let dx = -2; dx <= 2; dx++) safeSet(swX + dx, swY - 4, BlockId.WOOL);
  addLootChest(swX - 2, swY - 1, [{ id: 'iron_ingot', count: 8 }, { id: 'gold_ingot', count: 4 }, { id: 'diamond', count: 1 }]);
  structures.push({ kind: 'shipwreck', name: 'Xác tàu đắm', x: swX, y: swY - 2 });

  // 13. Trail Ruins
  const trX = avoidVillages(Math.floor(WORLD_W * 0.88));
  const trY = surfaceY[trX];
  for (let dx = -4; dx <= 4; dx++) {
    safeSet(trX + dx, trY, dx % 2 === 0 ? BlockId.TERRACOTTA : BlockId.GRAVEL);
    if (Math.abs(dx) === 3 || Math.abs(dx) === 1) {
      safeSet(trX + dx, trY - 1, BlockId.RED_TERRACOTTA);
      safeSet(trX + dx, trY - 2, BlockId.ORANGE_TERRACOTTA);
    }
  }
  addLootChest(trX, trY - 1, [{ id: 'emerald', count: 4 }, { id: 'melon_seeds', count: 6 }, { id: 'wheat_seeds', count: 10 }]);
  structures.push({ kind: 'trail_ruins', name: 'Di tích cổ đại', x: trX, y: trY - 1 });

  // 14. Underground Stronghold + End Portal Room
  const shX = Math.floor(WORLD_W * 0.54);
  const shY = 72;
  for (let x = shX - 9; x <= shX + 9; x++) {
    for (let y = shY - 5; y <= shY + 2; y++) {
      const edge = x === shX - 9 || x === shX + 9 || y === shY - 5 || y === shY + 2;
      safeSet(x, y, edge ? BlockId.STONE_BRICKS : BlockId.AIR, WallId.STONE);
    }
  }
  // End Portal Frame + glowing End Portal core
  for (let dx = -2; dx <= 2; dx++) {
    safeSet(shX + dx, shY + 1, Math.abs(dx) === 2 ? BlockId.END_PORTAL_FRAME : BlockId.END_PORTAL);
  }
  safeSet(shX - 7, shY + 1, BlockId.BOOKSHELF); safeSet(shX - 6, shY + 1, BlockId.BOOKSHELF);
  safeSet(shX + 7, shY - 2, BlockId.TORCH); safeSet(shX - 7, shY - 2, BlockId.TORCH);
  addLootChest(shX + 6, shY + 1, [{ id: 'diamond', count: 4 }, { id: 'ender_pearl', count: 6 }, { id: 'golden_apple', count: 2 }]);
  structures.push({ kind: 'stronghold', name: 'Pháo đài & Cổng End', x: shX, y: shY });

  // 15. Deep Ancient City
  const acX = Math.floor(WORLD_W * 0.42);
  const acY = 86;
  for (let x = acX - 10; x <= acX + 10; x++) {
    for (let y = acY - 6; y <= acY + 2; y++) {
      const edge = x === acX - 10 || x === acX + 10 || y === acY - 6 || y === acY + 2;
      safeSet(x, y, edge ? (y > acY ? BlockId.SCULK : BlockId.DEEPSLATE) : BlockId.AIR, WallId.STONE);
    }
  }
  for (let dx = -3; dx <= 3; dx++) {
    safeSet(acX + dx, acY - 4, BlockId.DEEPSLATE);
    safeSet(acX + dx, acY + 1, BlockId.SCULK);
  }
  safeSet(acX - 3, acY - 3, BlockId.DEEPSLATE); safeSet(acX - 3, acY - 2, BlockId.DEEPSLATE); safeSet(acX - 3, acY - 1, BlockId.DEEPSLATE);
  safeSet(acX + 3, acY - 3, BlockId.DEEPSLATE); safeSet(acX + 3, acY - 2, BlockId.DEEPSLATE); safeSet(acX + 3, acY - 1, BlockId.DEEPSLATE);
  safeSet(acX, acY - 2, BlockId.SEA_LANTERN);
  addLootChest(acX + 7, acY + 1, [{ id: 'diamond', count: 5 }, { id: 'diamond_sword', count: 1 }, { id: 'golden_apple', count: 3 }]);
  structures.push({ kind: 'ancient_city', name: 'Thành phố cổ', x: acX, y: acY });

  // 16. Nether Fortress Outpost (with linked return Nether Portal)
  const nfX = Math.floor(WORLD_W * 0.60);
  const nfY = 80;
  for (let x = nfX - 8; x <= nfX + 8; x++) {
    for (let y = nfY - 6; y <= nfY + 2; y++) {
      const edge = x === nfX - 8 || x === nfX + 8 || y === nfY - 6 || y === nfY + 2;
      safeSet(x, y, edge ? BlockId.NETHER_BRICK : BlockId.AIR, WallId.STONE);
    }
  }
  for (let dx = -2; dx <= 6; dx += 4) {
    safeSet(nfX + dx, nfY, BlockId.NETHER_BRICK);
    safeSet(nfX + dx, nfY + 1, BlockId.MAGMA_BLOCK);
  }
  // Lit return Nether Portal frame inside the fortress (left chamber)
  const netherReturnPortalX = nfX - 4;
  for (let x = netherReturnPortalX - 2; x <= netherReturnPortalX + 1; x++) {
    safeSet(x, nfY + 1, BlockId.OBSIDIAN);
    safeSet(x, nfY - 3, BlockId.OBSIDIAN);
  }
  for (let y = nfY - 3; y <= nfY + 1; y++) {
    safeSet(netherReturnPortalX - 2, y, BlockId.OBSIDIAN);
    safeSet(netherReturnPortalX + 1, y, BlockId.OBSIDIAN);
  }
  for (let y = nfY - 2; y <= nfY; y++) {
    safeSet(netherReturnPortalX - 1, y, BlockId.NETHER_PORTAL);
    safeSet(netherReturnPortalX, y, BlockId.NETHER_PORTAL);
  }
  safeSet(nfX + 2, nfY - 3, BlockId.GLOWSTONE);
  addLootChest(nfX + 5, nfY + 1, [{ id: 'gold_ingot', count: 10 }, { id: 'obsidian', count: 6 }, { id: 'diamond', count: 2 }]);
  structures.push({ kind: 'nether_fortress', name: 'Pháo đài Địa ngục', x: netherReturnPortalX, y: nfY });

  // 17. Bastion Remnant
  const brX = Math.floor(WORLD_W * 0.34);
  const brY = 78;
  for (let x = brX - 6; x <= brX + 6; x++) {
    for (let y = brY - 4; y <= brY + 2; y++) {
      const edge = x === brX - 6 || x === brX + 6 || y === brY - 4 || y === brY + 2;
      safeSet(x, y, edge ? (hash2d(x, y, seed + 77) > 0.72 ? BlockId.CRYING_OBSIDIAN : BlockId.OBSIDIAN) : BlockId.AIR, WallId.STONE);
    }
  }
  safeSet(brX, brY + 1, BlockId.GOLD_BLOCK); safeSet(brX - 1, brY + 1, BlockId.GOLD_BLOCK); safeSet(brX + 1, brY + 1, BlockId.GOLD_BLOCK);
  addLootChest(brX + 3, brY + 1, [{ id: 'gold_ingot', count: 14 }, { id: 'diamond', count: 3 }, { id: 'golden_apple', count: 2 }]);
  structures.push({ kind: 'bastion_remnant', name: 'Tàn tích Bastion', x: brX, y: brY });

  // 18. Abandoned Mineshaft
  const msX = Math.floor(WORLD_W * 0.49);
  const msY = 64;
  for (let x = msX - 12; x <= msX + 12; x++) {
    for (let y = msY - 3; y <= msY; y++) safeSet(x, y, BlockId.AIR, WallId.PLANKS);
    safeSet(x, msY + 1, BlockId.OAK_PLANKS);
    safeSet(x, msY, BlockId.RAIL);
    if (x % 5 === 0) {
      safeSet(x, msY - 1, BlockId.OAK_LOG);
      safeSet(x, msY - 2, BlockId.OAK_LOG);
      safeSet(x, msY - 3, BlockId.TORCH);
    }
  }
  addLootChest(msX + 2, msY, [{ id: 'iron_ingot', count: 8 }, { id: 'coal', count: 16 }, { id: 'bread', count: 4 }]);
  structures.push({ kind: 'mineshaft', name: 'Hầm mỏ bỏ hoang', x: msX, y: msY });

  // 19. Underground Dungeon
  const dgX = Math.floor(WORLD_W * 0.57);
  const dgY = 61;
  for (let x = dgX - 4; x <= dgX + 4; x++) {
    for (let y = dgY - 3; y <= dgY + 1; y++) {
      const edge = x === dgX - 4 || x === dgX + 4 || y === dgY - 3 || y === dgY + 1;
      safeSet(x, y, edge ? BlockId.MOSSY_COBBLESTONE : BlockId.AIR, WallId.COBBLESTONE);
    }
  }
  safeSet(dgX - 2, dgY, BlockId.TORCH);
  addLootChest(dgX + 2, dgY, [{ id: 'iron_sword', count: 1 }, { id: 'gold_ingot', count: 4 }, { id: 'melon_seeds', count: 6 }]);
  structures.push({ kind: 'dungeon', name: 'Hầm ngục quái vật', x: dgX, y: dgY });

  // 20. Amethyst Geode
  const agX = Math.floor(WORLD_W * 0.45);
  const agY = 68;
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const d = Math.hypot(dx, dy);
      if (d <= 2.3) safeSet(agX + dx, agY + dy, BlockId.AIR);
      else if (d <= 3.4) safeSet(agX + dx, agY + dy, BlockId.AMETHYST_BLOCK);
      else if (d <= 4.3) safeSet(agX + dx, agY + dy, BlockId.OBSIDIAN);
    }
  }
  structures.push({ kind: 'amethyst_geode', name: 'Hang thạch anh tím', x: agX, y: agY });

  // Guarantee core biome tree varieties (Acacia, Birch, Spruce) always spawn at least once
  const ensureTree = (targetLog: BlockId, style: TreeStyle, matchBiome: (b: BiomeType) => boolean) => {
    for (let i = 0; i < tiles.length; i++) {
      if (tiles[i] === targetLog) return;
    }
    for (let x = 8; x < WORLD_W - 8; x++) {
      if (!matchBiome(biomes[x])) continue;
      const sy = surfaceY[x];
      const ground = tiles[tileIndex(x, sy)];
      if (
        (ground === BlockId.GRASS || ground === BlockId.SNOW_GRASS || ground === BlockId.PODZOL) &&
        tiles[tileIndex(x, sy - 1)] === BlockId.AIR &&
        tiles[tileIndex(x, sy - 2)] === BlockId.AIR &&
        tiles[tileIndex(x, sy - 4)] === BlockId.AIR &&
        walls[tileIndex(x, sy - 1)] === WallId.NONE
      ) {
        placeTree(tiles, x, sy - 1, 5, style);
        return;
      }
    }
  };
  ensureTree(BlockId.ACACIA_LOG, 'acacia', (b) => b === 'savanna');
  ensureTree(BlockId.BIRCH_LOG, 'birch', (b) => b === 'birch_forest' || b === 'flower_forest');
  ensureTree(BlockId.SPRUCE_LOG, 'spruce', (b) => b === 'taiga' || b === 'old_growth_taiga' || b === 'mountains');

  return {
    world: {
      seed,
      width: WORLD_W,
      height: WORLD_H,
      tiles,
      walls,
      spawnX: spawnX + 0.5,
      spawnY: surfaceY[spawnX],
      villageX: villageCenter,
      villageY: flatVillageY,
      biomes,
      furnaces: {},
      chests,
      structures,
      villagePlan,
      furnitureStates: {},
    },
    initialMobs,
  };
}

/**
 * Generates a playable 2D Nether dimension world matching the Overworld scale,
 * featuring Bedrock ceiling/floor, Netherrack caverns, Soul Sand & Magma veins,
 * Lava sea, hanging Glowstone clusters, Nether Fortresses, Bastions, and a guaranteed
 * safe return Obsidian portal platform near `portalHintX`.
 */
export function generateNetherWorld(
  seedInput?: number | string,
  width = WORLD_W,
  portalHintX?: number
): GeneratedWorld {
  const w = Math.max(WORLD_W, Math.floor(width));
  setActiveWorldWidth(w);
  const baseSeed = parseSeedInput(seedInput);
  const seed = ((baseSeed ^ 0x4e455448) >>> 0) || 1337;
  const rand = mulberry32(seed);
  const tiles = new Uint8Array(w * WORLD_H);
  const walls = new Uint8Array(w * WORLD_H);
  const biomes: BiomeType[] = new Array(w).fill('badlands');
  const chests: Record<string, ChestState> = {};
  const structures: WorldStructureRef[] = [];
  const lavaLevel = 61;
  const floorHeights = new Int32Array(w);
  const ceilHeights = new Int32Array(w);

  const safeSet = (x: number, y: number, b: BlockId, wall?: WallId) => {
    if (x < 0 || x >= w || y < 0 || y >= WORLD_H) return;
    const idx = y * w + x;
    tiles[idx] = b;
    if (wall !== undefined) walls[idx] = wall;
  };

  for (let x = 0; x < w; x++) {
    const ceilNoise = valueNoise1D(x * 0.045, seed + 11) * 7 + valueNoise1D(x * 0.14, seed + 19) * 3;
    const floorNoise = valueNoise1D(x * 0.032, seed + 37) * 18 + valueNoise1D(x * 0.11, seed + 53) * 6;
    const ceilY = Math.max(10, Math.min(24, Math.floor(12 + ceilNoise)));
    const floorY = Math.max(50, Math.min(76, Math.floor(52 + floorNoise)));
    ceilHeights[x] = ceilY;
    floorHeights[x] = floorY;

    for (let y = 0; y < WORLD_H; y++) {
      const idx = y * w + x;
      if (y <= 4 || (y === 5 && hash2d(x, y, seed) > 0.45)) {
        tiles[idx] = BlockId.BEDROCK;
        continue;
      }
      if (y >= WORLD_H - 5 || (y === WORLD_H - 6 && hash2d(x, y, seed + 3) > 0.45)) {
        tiles[idx] = BlockId.BEDROCK;
        continue;
      }

      if (y <= ceilY || y >= floorY) {
        const caveVal = valueNoise2D(x * 0.075, y * 0.085, seed + 91);
        const insideDeepNether = y > ceilY + 2 && y < floorY + 2;
        if (caveVal > 0.72 && insideDeepNether === false && y > 7 && y < WORLD_H - 8) {
          tiles[idx] = y >= lavaLevel && y < floorY + 4 ? BlockId.LAVA : BlockId.AIR;
        } else {
          let block = BlockId.NETHERRACK;
          const vein = valueNoise2D(x * 0.12, y * 0.12, seed + 131);
          const oreHash = hash2d(x, y, seed + 177);
          if (y >= floorY && y <= floorY + 3 && vein > 0.68) {
            block = BlockId.SOUL_SAND;
          } else if (y >= lavaLevel - 2 && y <= lavaLevel + 3 && vein < 0.34) {
            block = BlockId.MAGMA_BLOCK;
          } else if (oreHash > 0.965) {
            block = BlockId.QUARTZ_BLOCK;
          } else if (oreHash > 0.93 && oreHash <= 0.965) {
            block = BlockId.GOLD_ORE;
          } else if (y >= ceilY - 2 && y <= ceilY && oreHash > 0.87) {
            block = BlockId.GLOWSTONE;
          }
          tiles[idx] = block;
        }
      } else if (y >= lavaLevel) {
        tiles[idx] = BlockId.LAVA;
      } else {
        tiles[idx] = BlockId.AIR;
      }
    }

    // Hanging glowstone clusters from Nether ceiling
    if (x % 17 === 0 && hash2d(x, ceilY, seed + 211) > 0.38) {
      for (let gx = -1; gx <= 1; gx++) {
        const dropLen = gx === 0 ? 3 : 2;
        for (let gy = 1; gy <= dropLen; gy++) {
          safeSet(x + gx, ceilY + gy, BlockId.GLOWSTONE);
        }
      }
    }
  }

  const addLootChest = (cx: number, cy: number, items: Array<{ id: string; count: number }>) => {
    if (cx < 1 || cx >= w - 1 || cy < 6 || cy >= WORLD_H - 6) return;
    safeSet(cx, cy, BlockId.CHEST);
    const key = `${cx},${cy}`;
    const chestItems: (ChestState['items'][number])[] = new Array(18).fill(null);
    items.slice(0, 18).forEach((it, i) => {
      chestItems[i] = { ...it };
    });
    chests[key] = { key, items: chestItems };
  };

  // Nether Fortress bridges/keeps across the dimension
  const fortressXs = [Math.floor(w * 0.25), Math.floor(w * 0.68)];
  for (const fx of fortressXs) {
    const fy = 56;
    for (let x = fx - 12; x <= fx + 12; x++) {
      for (let y = fy - 7; y <= fy + 2; y++) {
        const isWall = Math.abs(x - fx) === 12 || y === fy - 7 || y === fy + 2;
        safeSet(x, y, isWall ? BlockId.NETHER_BRICK : BlockId.AIR, WallId.STONE);
      }
      if (x % 5 === 0) {
        for (let py = fy + 3; py < Math.min(WORLD_H - 7, fy + 16); py++) {
          safeSet(x, py, BlockId.NETHER_BRICK);
        }
      }
    }
    safeSet(fx - 12, fy, BlockId.AIR);
    safeSet(fx - 12, fy + 1, BlockId.AIR);
    safeSet(fx + 12, fy, BlockId.AIR);
    safeSet(fx + 12, fy + 1, BlockId.AIR);
    safeSet(fx, fy - 4, BlockId.GLOWSTONE);
    safeSet(fx - 5, fy - 4, BlockId.GLOWSTONE);
    safeSet(fx + 5, fy - 4, BlockId.GLOWSTONE);
    safeSet(fx - 4, fy + 1, BlockId.MAGMA_BLOCK);
    safeSet(fx + 4, fy + 1, BlockId.MAGMA_BLOCK);
    addLootChest(fx + 7, fy + 1, [
      { id: 'gold_ingot', count: 12 },
      { id: 'diamond', count: 3 },
      { id: 'obsidian', count: 6 },
      { id: 'flint_and_steel', count: 1 },
    ]);
    structures.push({ kind: 'nether_fortress', name: 'Pháo đài Địa ngục', x: fx, y: fy });
  }

  // Safe Bastion Remnant chamber
  const bx = Math.floor(w * 0.40);
  const by = 60;
  for (let x = bx - 7; x <= bx + 7; x++) {
    for (let y = by - 5; y <= by + 2; y++) {
      const edge = Math.abs(x - bx) === 7 || y === by - 5 || y === by + 2;
      safeSet(x, y, edge ? (hash2d(x, y, seed + 88) > 0.7 ? BlockId.CRYING_OBSIDIAN : BlockId.OBSIDIAN) : BlockId.AIR, WallId.STONE);
    }
  }
  safeSet(bx - 7, by, BlockId.AIR);
  safeSet(bx - 7, by + 1, BlockId.AIR);
  safeSet(bx + 7, by, BlockId.AIR);
  safeSet(bx + 7, by + 1, BlockId.AIR);
  safeSet(bx - 1, by + 1, BlockId.GOLD_BLOCK);
  safeSet(bx, by + 1, BlockId.GOLD_BLOCK);
  safeSet(bx + 1, by + 1, BlockId.GOLD_BLOCK);
  addLootChest(bx + 4, by + 1, [
    { id: 'gold_ingot', count: 16 },
    { id: 'golden_apple', count: 2 },
    { id: 'obsidian', count: 8 },
  ]);
  structures.push({ kind: 'bastion_remnant', name: 'Tàn tích Bastion', x: bx, y: by });

  // Guaranteed safe landing platform + lit return Obsidian portal near portalHintX
  const portalCenterX = Math.max(20, Math.min(w - 20, Math.round(portalHintX ?? w * 0.5)));
  const portalGroundY = 58;
  for (let x = portalCenterX - 6; x <= portalCenterX + 6; x++) {
    for (let y = portalGroundY - 9; y < portalGroundY; y++) {
      safeSet(x, y, BlockId.AIR, WallId.NONE);
    }
    safeSet(x, portalGroundY, Math.abs(x - portalCenterX) <= 3 ? BlockId.OBSIDIAN : BlockId.NETHER_BRICK);
    safeSet(x, portalGroundY + 1, BlockId.NETHER_BRICK);
  }
  for (let x = portalCenterX - 1; x <= portalCenterX + 2; x++) {
    safeSet(x, portalGroundY, BlockId.OBSIDIAN);
    safeSet(x, portalGroundY - 4, BlockId.OBSIDIAN);
  }
  for (let y = portalGroundY - 4; y <= portalGroundY; y++) {
    safeSet(portalCenterX - 1, y, BlockId.OBSIDIAN);
    safeSet(portalCenterX + 2, y, BlockId.OBSIDIAN);
  }
  for (let y = portalGroundY - 3; y <= portalGroundY - 1; y++) {
    safeSet(portalCenterX, y, BlockId.NETHER_PORTAL);
    safeSet(portalCenterX + 1, y, BlockId.NETHER_PORTAL);
  }
  safeSet(portalCenterX - 4, portalGroundY - 1, BlockId.TORCH);
  safeSet(portalCenterX + 5, portalGroundY - 1, BlockId.TORCH);
  structures.push({ kind: 'ruined_portal', name: 'Cổng trở về', x: portalCenterX, y: portalGroundY - 1 });

  // Populate initial Nether mobs on dry Netherrack/Fortress ledges
  const initialMobs: MobEntity[] = [];
  let nextMobId = 9000;
  const netherMobTypes: MobKind[] = ['enderman', 'skeleton', 'zombie', 'spider'];
  for (let x = 24; x < w - 24; x += 28) {
    if (Math.abs(x - portalCenterX) < 16) continue;
    const fy = floorHeights[x];
    if (fy >= lavaLevel) continue;
    const kind = netherMobTypes[Math.floor(rand() * netherMobTypes.length)];
    const wMob = kind === 'spider' ? 1.15 : 0.72;
    const hMob = kind === 'spider' ? 0.78 : kind === 'enderman' ? 2.55 : 1.8;
    const hp = kind === 'enderman' ? 32 : 20;
    initialMobs.push({
      id: nextMobId++,
      kind,
      x: x + 0.5,
      y: fy - 0.05,
      vx: 0,
      vy: 0,
      w: wMob,
      h: hMob,
      hp,
      maxHp: hp,
      facing: rand() > 0.5 ? 1 : -1,
      onGround: false,
      hostile: kind !== 'enderman',
      neutral: kind === 'enderman',
      angry: false,
      aiTimer: 1 + rand() * 2,
      aiDir: 0,
      walkCycle: 0,
      hitFlash: 0,
      attackCooldown: 0.6,
      telegraphTimer: 0,
      deadTimer: 0,
      homeX: x + 0.5,
      squashX: 1,
      squashY: 1,
    });
  }

  return {
    world: {
      seed,
      width: w,
      height: WORLD_H,
      tiles,
      walls,
      spawnX: portalCenterX + 0.5,
      spawnY: portalGroundY,
      villageX: portalCenterX,
      villageY: portalGroundY,
      biomes,
      furnaces: {},
      chests,
      structures,
    },
    initialMobs,
  };
}

/**
 * Seamlessly expands the world horizontally by `chunkWidth` columns on either the east or west edge,
 * enabling endless Minecraft-style horizontal exploration while preserving every existing tile & structure.
 * Returns the X shift applied to existing world coordinates (`0` for east, `chunkWidth` for west).
 */
export function expandWorldEdge(
  world: WorldData,
  direction: 'east' | 'west',
  chunkWidth = 128
): { shiftX: number; chunkStartX: number; surfaceYs: number[] } {
  const oldW = world.width;
  const newW = oldW + chunkWidth;
  const shiftX = direction === 'west' ? chunkWidth : 0;
  const chunkStartX = direction === 'east' ? oldW : 0;

  const newTiles = new Uint8Array(newW * WORLD_H);
  const newWalls = new Uint8Array(newW * WORLD_H);
  const newBiomes: BiomeType[] = new Array(newW);

  // Copy existing rows into the expanded buffer
  for (let y = 0; y < WORLD_H; y++) {
    const srcStart = y * oldW;
    const dstStart = y * newW + shiftX;
    newTiles.set(world.tiles.subarray(srcStart, srcStart + oldW), dstStart);
    newWalls.set(world.walls.subarray(srcStart, srcStart + oldW), dstStart);
  }
  for (let x = 0; x < oldW; x++) {
    newBiomes[x + shiftX] = world.biomes[x];
  }

  // Generate fresh procedural chunk columns
  const chunkPool: BiomeType[] = [
    'plains', 'sunflower_plains', 'meadow', 'forest', 'flower_forest', 'birch_forest',
    'dark_forest', 'cherry_grove', 'taiga', 'old_growth_taiga', 'jungle', 'bamboo_jungle',
    'savanna', 'desert', 'badlands', 'swamp', 'mangrove_swamp', 'mushroom_fields',
    'snowy_plains', 'ice_spikes', 'mountains', 'stony_shore', 'ocean', 'warm_ocean',
  ];
  const chunkSeed = world.seed + newW * 31 + (direction === 'west' ? 7919 : 1337);
  const rand = mulberry32(chunkSeed);
  const seamX = direction === 'east' ? oldW - 1 : 0;
  let seamY = 44;
  for (let y = 10; y < 65; y++) {
    if (world.tiles[y * oldW + seamX] !== BlockId.AIR && world.tiles[y * oldW + seamX] !== BlockId.WATER) {
      seamY = y;
      break;
    }
  }
  const b1 = chunkPool[Math.floor(rand() * chunkPool.length)];
  const b2 = chunkPool[Math.floor(rand() * chunkPool.length)];
  const surfaceYs: number[] = new Array(chunkWidth);

  setActiveWorldWidth(newW);
  for (let lx = 0; lx < chunkWidth; lx++) {
    const gx = chunkStartX + lx;
    const biome = lx < chunkWidth / 2 ? b1 : b2;
    newBiomes[gx] = biome;
    const n1 = valueNoise1D((gx + chunkSeed) / 20, chunkSeed);
    const n2 = valueNoise1D((gx + chunkSeed) / 7, chunkSeed + 91);
    const rawH = Math.round(seamY + (n1 - 0.5) * 14 + (n2 - 0.5) * 4);
    const distFromSeam = direction === 'east' ? lx : chunkWidth - 1 - lx;
    const blend = Math.min(1, distFromSeam / 12);
    const sy = Math.max(20, Math.min(54, Math.round(seamY * (1 - blend) + rawH * blend)));
    surfaceYs[lx] = sy;

    for (let y = sy; y < WORLD_H; y++) {
      const idx = y * newW + gx;
      if (y >= WORLD_H - 3) {
        newTiles[idx] = BlockId.BEDROCK;
        newWalls[idx] = WallId.STONE;
      } else if (y === sy) {
        newTiles[idx] =
          biome === 'desert' ? BlockId.SAND :
          biome === 'badlands' ? BlockId.RED_SAND :
          biome === 'mushroom_fields' ? BlockId.MYCELIUM :
          biome === 'mangrove_swamp' ? BlockId.MUD :
          biome === 'old_growth_taiga' ? BlockId.PODZOL :
          biome === 'snowy_plains' || biome === 'ice_spikes' ? BlockId.SNOW_GRASS :
          biome === 'stony_shore' || biome === 'ocean' ? BlockId.GRAVEL :
          biome === 'warm_ocean' ? BlockId.CORAL_BLOCK :
          BlockId.GRASS;
        newWalls[idx] = biome === 'desert' || biome === 'badlands' ? WallId.SANDSTONE : WallId.DIRT;
      } else if (y < sy + 4) {
        newTiles[idx] = biome === 'desert' ? BlockId.SAND : biome === 'badlands' ? BlockId.RED_SAND : BlockId.DIRT;
        newWalls[idx] = WallId.DIRT;
      } else {
        const oreRoll = rand();
        if (y >= WORLD_H * 0.75 && oreRoll < 0.008) newTiles[idx] = BlockId.DIAMOND_ORE;
        else if (y >= 90 && oreRoll < 0.015) newTiles[idx] = BlockId.GOLD_ORE;
        else if (y >= 46 && oreRoll < 0.032) newTiles[idx] = BlockId.IRON_ORE;
        else if (y >= 46 && oreRoll < 0.05) newTiles[idx] = BlockId.COAL_ORE;
        else if (biome === 'mountains' && y >= sy + 2 && oreRoll < 0.012) newTiles[idx] = BlockId.EMERALD_ORE;
        else newTiles[idx] = y >= WORLD_H * 0.78 ? BlockId.DEEPSLATE : BlockId.STONE;
        newWalls[idx] = WallId.STONE;
      }
    }

    // Caves
    for (let y = sy + 8; y < WORLD_H - 6; y++) {
      const c = valueNoise2D((gx + 100) / 11, y / 8, chunkSeed + 505);
      if (c > 0.65) newTiles[y * newW + gx] = BlockId.AIR;
    }

    // Surface trees & flora
    if (lx > 4 && lx < chunkWidth - 4 && lx % 7 === 0 && rand() < 0.55) {
      const style: TreeStyle =
        biome === 'cherry_grove' ? 'cherry' :
        biome === 'dark_forest' ? 'dark_oak' :
        biome === 'mangrove_swamp' || biome === 'swamp' ? 'mangrove' :
        biome === 'birch_forest' || biome === 'flower_forest' ? 'birch' :
        biome === 'taiga' || biome === 'old_growth_taiga' || biome === 'mountains' ? 'spruce' :
        biome === 'savanna' ? 'acacia' :
        biome === 'jungle' || biome === 'bamboo_jungle' ? 'jungle' : 'oak';
      if (biome !== 'desert' && biome !== 'badlands' && biome !== 'ocean' && biome !== 'warm_ocean') {
        placeTree(newTiles, gx, sy - 1, 4 + Math.floor(rand() * 3), style);
      }
    } else if (biome === 'desert' && rand() < 0.08 && sy > 4) {
      newTiles[(sy - 1) * newW + gx] = BlockId.CACTUS;
      newTiles[(sy - 2) * newW + gx] = BlockId.CACTUS;
    } else if (biome === 'bamboo_jungle' && rand() < 0.28 && sy > 6) {
      for (let i = 1; i <= 4; i++) newTiles[(sy - i) * newW + gx] = BlockId.BAMBOO;
    }
  }

  // Shift existing metadata when prepending west
  world.width = newW;
  world.tiles = newTiles;
  world.walls = newWalls;
  world.biomes = newBiomes;
  if (shiftX !== 0) {
    world.spawnX += shiftX;
    world.villageX += shiftX;
    if (world.structures) {
      for (const s of world.structures) s.x += shiftX;
    }
    const newChests: Record<string, ChestState> = {};
    for (const [k, v] of Object.entries(world.chests)) {
      const [kx, ky] = k.split(',').map(Number);
      const nk = `${kx + shiftX},${ky}`;
      newChests[nk] = { ...v, key: nk };
    }
    world.chests = newChests;
    const newFurnaces: typeof world.furnaces = {};
    for (const [k, v] of Object.entries(world.furnaces)) {
      const [kx, ky] = k.split(',').map(Number);
      const nk = `${kx + shiftX},${ky}`;
      newFurnaces[nk] = { ...v, key: nk };
    }
    world.furnaces = newFurnaces;
  }

  return { shiftX, chunkStartX, surfaceYs };
}

function createAnimal(
  id: number,
  kind: MobKind,
  x: number,
  y: number
): MobEntity {
  const statsMap: Partial<Record<MobKind, { w: number; h: number; hp: number }>> = {
    cow: { w: 1.0, h: 1.05, hp: 10 },
    pig: { w: 0.9, h: 0.85, hp: 8 },
    sheep: { w: 0.95, h: 1.0, hp: 8 },
    chicken: { w: 0.6, h: 0.68, hp: 4 },
    wolf: { w: 0.85, h: 0.85, hp: 14 },
    fox: { w: 0.8, h: 0.68, hp: 10 },
    ocelot: { w: 0.75, h: 0.65, hp: 10 },
    rabbit: { w: 0.52, h: 0.55, hp: 5 },
    panda: { w: 1.15, h: 1.0, hp: 20 },
    polar_bear: { w: 1.25, h: 1.18, hp: 28 },
    camel: { w: 1.25, h: 1.65, hp: 24 },
    frog: { w: 0.55, h: 0.45, hp: 6 },
    horse: { w: 1.25, h: 1.48, hp: 22 },
    donkey: { w: 1.12, h: 1.32, hp: 18 },
    llama: { w: 1.05, h: 1.55, hp: 18 },
    goat: { w: 0.88, h: 1.0, hp: 10 },
    cat: { w: 0.68, h: 0.6, hp: 10 },
    mooshroom: { w: 1.02, h: 1.08, hp: 12 },
    parrot: { w: 0.48, h: 0.58, hp: 6 },
    bee: { w: 0.52, h: 0.46, hp: 8 },
    turtle: { w: 0.96, h: 0.56, hp: 16 },
    dolphin: { w: 1.22, h: 0.62, hp: 14 },
    axolotl: { w: 0.72, h: 0.42, hp: 12 },
    bat: { w: 0.52, h: 0.48, hp: 6 },
  };
  const stats = statsMap[kind] ?? { w: 0.85, h: 0.85, hp: 8 };
  return {
    id,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    w: stats.w,
    h: stats.h,
    hp: stats.hp,
    maxHp: stats.hp,
    facing: Math.random() > 0.5 ? 1 : -1,
    onGround: true,
    hostile: false,
    aiTimer: 1 + Math.random() * 3,
    aiDir: 0,
    walkCycle: 0,
    hitFlash: 0,
    attackCooldown: 0,
    telegraphTimer: 0,
    deadTimer: 0,
    homeX: x,
    squashX: 1,
    squashY: 1,
  };
}

export type TreeStyle = 'oak' | 'birch' | 'spruce' | 'jungle' | 'acacia' | 'cherry' | 'dark_oak' | 'mangrove';

export function placeTree(
  tiles: Uint8Array,
  baseX: number,
  baseY: number,
  height: number,
  style: TreeStyle = 'oak'
): void {
  const logBlock =
    style === 'birch'
      ? BlockId.BIRCH_LOG
      : style === 'spruce'
        ? BlockId.SPRUCE_LOG
        : style === 'acacia'
          ? BlockId.ACACIA_LOG
          : style === 'cherry'
            ? BlockId.CHERRY_LOG
            : style === 'dark_oak'
              ? BlockId.DARK_OAK_LOG
              : style === 'mangrove'
                ? BlockId.MANGROVE_LOG
                : BlockId.OAK_LOG;
  const leafBlock =
    style === 'birch'
      ? BlockId.BIRCH_LEAVES
      : style === 'spruce'
        ? BlockId.SPRUCE_LEAVES
        : style === 'acacia'
          ? BlockId.ACACIA_LEAVES
          : style === 'cherry'
            ? BlockId.CHERRY_LEAVES
            : style === 'dark_oak'
              ? BlockId.DARK_OAK_LEAVES
              : style === 'mangrove'
                ? BlockId.MANGROVE_LEAVES
                : BlockId.OAK_LEAVES;

  const setLeaf = (lx: number, ly: number) => {
    if (inBounds(lx, ly) && tiles[tileIndex(lx, ly)] === BlockId.AIR) {
      tiles[tileIndex(lx, ly)] = leafBlock;
    }
  };

  if (style === 'acacia') {
    const leanDir = baseX % 2 === 0 ? 1 : -1;
    const splitY = Math.max(2, Math.floor(height * 0.55));
    for (let i = 0; i < height; i++) {
      const tx = i >= splitY ? baseX + leanDir : baseX;
      const ty = baseY - i;
      if (inBounds(tx, ty)) tiles[tileIndex(tx, ty)] = logBlock;
    }
    const cx = baseX + leanDir;
    const topY = baseY - height + 1;
    for (let dx = -3; dx <= 3; dx++) setLeaf(cx + dx, topY);
    for (let dx = -2; dx <= 2; dx++) setLeaf(cx + dx, topY - 1);
    return;
  }

  for (let i = 0; i < height; i++) {
    const ty = baseY - i;
    if (inBounds(baseX, ty)) tiles[tileIndex(baseX, ty)] = logBlock;
  }
  const topY = baseY - height + 1;

  if (style === 'spruce') {
    // Crisp layered conical pine silhouette
    setLeaf(baseX, topY - 2);
    for (let dx = -1; dx <= 1; dx++) setLeaf(baseX + dx, topY - 1);
    for (let dx = -2; dx <= 2; dx++) setLeaf(baseX + dx, topY);
    for (let dx = -1; dx <= 1; dx++) setLeaf(baseX + dx, topY + 1);
    for (let dx = -2; dx <= 2; dx++) setLeaf(baseX + dx, topY + 2);
    return;
  }

  if (style === 'jungle') {
    for (let dy = -2; dy <= 1; dy++) {
      const r = dy === -2 ? 2 : dy <= 0 ? 3 : 2;
      for (let dx = -r; dx <= r; dx++) {
        setLeaf(baseX + dx, topY + dy);
      }
    }
    setLeaf(baseX - 3, topY + 1);
    setLeaf(baseX + 3, topY + 1);
    return;
  }

  if (style === 'cherry') {
    // Wide lush pink blossom canopy
    for (let dy = -2; dy <= 1; dy++) {
      const r = dy === -2 ? 2 : dy <= 0 ? 3 : 2;
      for (let dx = -r; dx <= r; dx++) setLeaf(baseX + dx, topY + dy);
    }
    setLeaf(baseX - 3, topY + 1);
    setLeaf(baseX + 3, topY + 1);
    return;
  }

  if (style === 'dark_oak' || style === 'mangrove') {
    for (let dy = -2; dy <= 1; dy++) {
      const r = dy === -2 ? 2 : 3;
      for (let dx = -r; dx <= r; dx++) setLeaf(baseX + dx, topY + dy);
    }
    return;
  }

  // Oak & Birch: lush full rounded foliage without stray single holes
  for (let dy = -2; dy <= 1; dy++) {
    const radius = dy === -2 ? 1 : dy === 1 ? 1 : 2;
    for (let dx = -radius; dx <= radius; dx++) {
      setLeaf(baseX + dx, topY + dy);
    }
  }
}

function buildHouse(
  tiles: Uint8Array,
  walls: Uint8Array,
  leftX: number,
  groundY: number,
  width: number,
  height: number,
  style: 'blacksmith' | 'farmer' | 'librarian',
  chests: Record<string, ChestState>,
  theme: BiomeType = 'plains',
  doorSide: 'left' | 'right' = 'left',
  twoStory = false,
  villagePlan?: VillagePlanTile[]
): { houseX: number; bedX: number; bedY: number } {
  const rightX = leftX + width - 1;
  const totalHeight = twoStory ? height + 3 : height;
  const roofY = groundY - totalHeight;

  const foundMat =
    theme === 'desert' ? BlockId.SANDSTONE : BlockId.COBBLESTONE;
  const backWall =
    theme === 'desert'
      ? WallId.SANDSTONE
      : style === 'blacksmith' || theme === 'mountains'
        ? WallId.COBBLESTONE
        : WallId.PLANKS;
  const sideMat =
    theme === 'desert'
      ? BlockId.SANDSTONE
      : style === 'blacksmith' || theme === 'mountains'
        ? BlockId.COBBLESTONE
        : BlockId.OAK_PLANKS;
  const roofMat =
    theme === 'desert'
      ? BlockId.SANDSTONE
      : style === 'blacksmith'
        ? BlockId.BRICK
        : theme === 'mountains'
          ? BlockId.COBBLESTONE
          : BlockId.OAK_PLANKS;
  const roofRidgeMat =
    theme === 'desert'
      ? BlockId.SANDSTONE
      : style === 'blacksmith' || theme === 'mountains'
        ? BlockId.BRICK
        : BlockId.OAK_PLANKS;

  // Foundation
  for (let x = leftX; x <= rightX; x++) {
    if (inBounds(x, groundY)) tiles[tileIndex(x, groundY)] = foundMat;
  }

  // Interior background wall
  for (let y = roofY + 1; y < groundY; y++) {
    for (let x = leftX + 1; x < rightX; x++) {
      if (inBounds(x, y)) {
        walls[tileIndex(x, y)] = backWall;
        tiles[tileIndex(x, y)] = BlockId.AIR;
      }
    }
  }

  // Clean Minecraft-style side walls (wooden planks / cobble / sandstone — no striped raw logs)
  for (let y = roofY + 1; y < groundY; y++) {
    if (inBounds(leftX, y)) tiles[tileIndex(leftX, y)] = sideMat;
    if (inBounds(rightX, y)) tiles[tileIndex(rightX, y)] = sideMat;
  }

  // Optional second-story loft floor divider with upper windows & jump-through opening
  if (twoStory) {
    const midY = groundY - height;
    for (let x = leftX + 1; x < rightX - 2; x++) {
      if (inBounds(x, midY)) tiles[tileIndex(x, midY)] = sideMat;
    }
    if (inBounds(leftX, midY - 1)) tiles[tileIndex(leftX, midY - 1)] = BlockId.GLASS;
    if (inBounds(rightX, midY - 1)) tiles[tileIndex(rightX, midY - 1)] = BlockId.GLASS;
    if (inBounds(leftX + 2, midY - 2)) tiles[tileIndex(leftX + 2, midY - 2)] = BlockId.LANTERN;
  }

  // Doors on BOTH left and right sides of every villager house
  tiles[tileIndex(leftX, groundY - 1)] = BlockId.DOOR_CLOSED;
  tiles[tileIndex(leftX, groundY - 2)] = BlockId.AIR;
  tiles[tileIndex(rightX, groundY - 1)] = BlockId.DOOR_CLOSED;
  tiles[tileIndex(rightX, groundY - 2)] = BlockId.AIR;
  if (height >= 4) {
    tiles[tileIndex(leftX, groundY - 3)] = BlockId.GLASS;
    tiles[tileIndex(rightX, groundY - 3)] = BlockId.GLASS;
  }

  // Clean classic Minecraft roof silhouettes
  if (theme === 'desert') {
    for (let x = leftX - 1; x <= rightX + 1; x++) {
      if (inBounds(x, roofY)) tiles[tileIndex(x, roofY)] = roofMat;
    }
    for (let x = leftX; x <= rightX; x += 2) {
      if (inBounds(x, roofY - 1)) tiles[tileIndex(x, roofY - 1)] = BlockId.SANDSTONE;
    }
  } else {
    let spanL = leftX - 1;
    let spanR = rightX + 1;
    let tier = 0;
    while (spanL <= spanR && tier < 4) {
      const ry = roofY - tier;
      const mat = tier >= 2 ? roofRidgeMat : roofMat;
      for (let x = spanL; x <= spanR; x++) {
        if (inBounds(x, ry)) tiles[tileIndex(x, ry)] = mat;
      }
      if (tier > 0) {
        for (let x = Math.max(leftX + 1, spanL + 1); x <= Math.min(rightX - 1, spanR - 1); x++) {
          if (inBounds(x, ry + 1)) walls[tileIndex(x, ry + 1)] = backWall;
        }
      }
      spanL += 1;
      spanR -= 1;
      tier += 1;
    }
  }

  // Warm lanterns, paintings & cozy interior furniture (leaving leftX+1 and rightX-1 clear behind both doors!)
  tiles[tileIndex(leftX + 2, groundY - 3)] = BlockId.LANTERN;
  tiles[tileIndex(rightX - 2, groundY - 3)] = BlockId.LANTERN;
  if (width >= 7 && height >= 4 && tiles[tileIndex(leftX + 3, groundY - 2)] === BlockId.AIR) {
    tiles[tileIndex(leftX + 3, groundY - 2)] = BlockId.PAINTING;
  }
  const bedY = groundY - 1;
  let bedX = leftX + 2;

  if (style === 'blacksmith') {
    bedX = leftX + 2;
    tiles[tileIndex(bedX, bedY)] = BlockId.BED;
    tiles[tileIndex(leftX + 3, bedY)] = BlockId.FURNACE;
    if (leftX + 4 < rightX - 2) {
      tiles[tileIndex(leftX + 4, bedY)] = BlockId.BARREL;
    }
    if (leftX + 5 < rightX - 2) {
      tiles[tileIndex(leftX + 5, bedY)] = BlockId.CHAIR;
    }
    const cx = rightX - 2;
    const cy = bedY;
    tiles[tileIndex(cx, cy)] = BlockId.CHEST;
    const key = `${cx},${cy}`;
    const items: (ChestState['items'][number])[] = new Array(18).fill(null);
    items[0] = { id: 'iron_ingot', count: 3 };
    items[1] = { id: 'coal', count: 6 };
    items[2] = { id: 'bread', count: 3 };
    items[3] = { id: 'torch', count: 8 };
    items[4] = { id: 'emerald', count: 2 };
    chests[key] = { key, items };
  } else if (style === 'farmer') {
    bedX = leftX + 2;
    tiles[tileIndex(bedX, bedY)] = BlockId.BED;
    const cx = rightX - 2;
    const cy = bedY;
    if (cx !== bedX) {
      tiles[tileIndex(cx, cy)] = BlockId.CHEST;
      const key = `${cx},${cy}`;
      const items: (ChestState['items'][number])[] = new Array(18).fill(null);
      items[0] = { id: 'wheat', count: 8 };
      items[1] = { id: 'wheat_seeds', count: 10 };
      items[2] = { id: 'apple', count: 5 };
      items[3] = { id: 'emerald', count: 1 };
      chests[key] = { key, items };
    }
    if (leftX + 3 < cx) {
      tiles[tileIndex(leftX + 3, bedY)] = BlockId.TABLE;
      if (tiles[tileIndex(leftX + 3, bedY - 1)] === BlockId.AIR) {
        tiles[tileIndex(leftX + 3, bedY - 1)] = BlockId.FLOWER_POT;
      }
    }
    if (leftX + 4 < cx) {
      tiles[tileIndex(leftX + 4, bedY)] = BlockId.CHAIR;
    }
  } else {
    tiles[tileIndex(leftX + 2, bedY)] = BlockId.BOOKSHELF;
    bedX = rightX - 2;
    if (leftX + 3 < bedX) {
      tiles[tileIndex(leftX + 3, bedY)] = BlockId.FIREPLACE;
    }
    if (leftX + 4 < bedX) {
      tiles[tileIndex(leftX + 4, bedY)] = BlockId.CHAIR;
    }
    tiles[tileIndex(bedX, bedY)] = BlockId.BED;
  }

  // Record architectural plan so villagers can detect and repair damaged village houses
  if (villagePlan) {
    for (let y = roofY - 3; y <= groundY; y++) {
      for (let x = leftX - 1; x <= rightX + 1; x++) {
        if (!inBounds(x, y)) continue;
        const idx = tileIndex(x, y);
        const t = tiles[idx] as BlockId;
        const w = walls[idx] as WallId;
        if (t !== BlockId.AIR || w !== WallId.NONE) {
          villagePlan.push({ x, y, tile: t, wall: w });
        }
      }
    }
  }

  // Note: keep doorway tiles immediately inside leftX+1 and rightX-1 open
  void doorSide;

  return {
    houseX: leftX + Math.floor(width / 2),
    bedX,
    bedY,
  };
}

/** Run-length encode Uint8Array for compact localStorage persistence */
export function encodeRle(arr: Uint8Array): string {
  const parts: string[] = [];
  let i = 0;
  while (i < arr.length) {
    const val = arr[i];
    let count = 1;
    while (i + count < arr.length && arr[i + count] === val && count < 65535) {
      count++;
    }
    parts.push(count === 1 ? `${val}` : `${val}x${count}`);
    i += count;
  }
  return parts.join(',');
}

export function decodeRle(encoded: string, length: number): Uint8Array {
  const out = new Uint8Array(length);
  const tokens = encoded.split(',');
  let idx = 0;
  for (const tok of tokens) {
    if (!tok) continue;
    const sep = tok.indexOf('x');
    if (sep === -1) {
      out[idx++] = Number(tok);
    } else {
      const val = Number(tok.slice(0, sep));
      const count = Number(tok.slice(sep + 1));
      out.fill(val, idx, idx + count);
      idx += count;
    }
  }
  return out;
}
