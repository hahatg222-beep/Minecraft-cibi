export const WORLD_W = 1080;
export const WORLD_H = 1080;
export const TILE_SIZE = 38;
export const HOTBAR_SIZE = 9;
export const BACKPACK_SIZE = 27;
export const INVENTORY_SIZE = HOTBAR_SIZE + BACKPACK_SIZE;
export const CHEST_SIZE = 18;
export const DAY_LENGTH_SEC = 600; // 10-minute full cycle: 5 min sáng->tối + 5 min tối->sáng
export const DAY_PHASE_DURATION_SEC = DAY_LENGTH_SEC / 2; // 300s = 5 minutes each direction

export enum BlockId {
  AIR = 0,
  GRASS = 1,
  DIRT = 2,
  STONE = 3,
  COBBLESTONE = 4,
  BEDROCK = 5,
  SAND = 6,
  SANDSTONE = 7,
  WATER = 8,
  LAVA = 9,
  OAK_LOG = 10,
  OAK_LEAVES = 11,
  OAK_PLANKS = 12,
  CRAFTING_TABLE = 13,
  FURNACE = 14,
  CHEST = 15,
  TORCH = 16,
  COAL_ORE = 17,
  COPPER_ORE = 18,
  IRON_ORE = 19,
  GOLD_ORE = 20,
  REDSTONE_ORE = 21,
  LAPIS_ORE = 22,
  EMERALD_ORE = 23,
  DIAMOND_ORE = 24,
  OBSIDIAN = 25,
  GLASS = 26,
  DOOR_CLOSED = 27,
  DOOR_OPEN = 28,
  BED = 29,
  LADDER = 30,
  FARMLAND = 31,
  WHEAT_0 = 32,
  WHEAT_1 = 33,
  WHEAT_2 = 34,
  WHEAT_3 = 35,
  CACTUS = 36,
  SNOW_GRASS = 37,
  WOOL = 38,
  BRICK = 39,
  BOOKSHELF = 40,
  FLOWER_RED = 41,
  FLOWER_YELLOW = 42,
  TALL_GRASS = 43,
  GRAVEL = 44,
  SAPLING = 45,
  FENCE = 46,
  TNT = 47,
  COAL_BLOCK = 48,
  IRON_BLOCK = 49,
  GOLD_BLOCK = 50,
  DIAMOND_BLOCK = 51,
  EMERALD_BLOCK = 52,
  COPPER_BLOCK = 53,
  LAPIS_BLOCK = 54,
  REDSTONE_BLOCK = 55,
  BIRCH_LOG = 56,
  BIRCH_LEAVES = 57,
  SPRUCE_LOG = 58,
  SPRUCE_LEAVES = 59,
  ACACIA_LOG = 60,
  ACACIA_LEAVES = 61,
  BERRY_BUSH = 62,
  CARROT_CROP = 63,
  POTATO_CROP = 64,
  MELON_BLOCK = 65,
  NETHER_PORTAL = 66,
  NETHERRACK = 67,
  SOUL_SAND = 68,
  GLOWSTONE = 69,
  CRYING_OBSIDIAN = 70,
  MAGMA_BLOCK = 71,
  NETHER_BRICK = 72,
  QUARTZ_BLOCK = 73,
  END_STONE = 74,
  END_PORTAL_FRAME = 75,
  END_PORTAL = 76,
  CHERRY_LOG = 77,
  CHERRY_LEAVES = 78,
  DARK_OAK_LOG = 79,
  DARK_OAK_LEAVES = 80,
  MANGROVE_LOG = 81,
  MANGROVE_LEAVES = 82,
  TERRACOTTA = 83,
  RED_TERRACOTTA = 84,
  ORANGE_TERRACOTTA = 85,
  YELLOW_TERRACOTTA = 86,
  BLUE_TERRACOTTA = 87,
  RED_SAND = 88,
  MYCELIUM = 89,
  MUSHROOM_STEM = 90,
  RED_MUSHROOM_BLOCK = 91,
  BROWN_MUSHROOM_BLOCK = 92,
  PACKED_ICE = 93,
  SNOW_BLOCK = 94,
  PRISMARINE = 95,
  SEA_LANTERN = 96,
  MOSSY_COBBLESTONE = 97,
  STONE_BRICKS = 98,
  DEEPSLATE = 99,
  SCULK = 100,
  AMETHYST_BLOCK = 101,
  BAMBOO = 102,
  MUD = 103,
  CORAL_BLOCK = 104,
  PODZOL = 105,
  CAULDRON = 106,
  RAIL = 107,
  MELON_STEM = 108,
  CHAIR = 109,
  TABLE = 110,
  LANTERN = 111,
  FLOWER_POT = 112,
  PAINTING = 113,
  FIREPLACE = 114,
  BARREL = 115,
  JUKEBOX = 116,
}

export enum WallId {
  NONE = 0,
  DIRT = 1,
  STONE = 2,
  PLANKS = 3,
  COBBLESTONE = 4,
  SANDSTONE = 5,
}

export type ItemCategory = 'block' | 'material' | 'tool' | 'weapon' | 'armor' | 'food' | 'misc';
export type ToolKind = 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'sword' | 'bow' | 'shears';
export type ToolTier = 'hand' | 'wood' | 'stone' | 'iron' | 'gold' | 'diamond';
export type ArmorSlot = 'helmet' | 'chestplate' | 'leggings' | 'boots';
export type BiomeType =
  | 'plains'
  | 'sunflower_plains'
  | 'meadow'
  | 'forest'
  | 'flower_forest'
  | 'birch_forest'
  | 'dark_forest'
  | 'cherry_grove'
  | 'taiga'
  | 'old_growth_taiga'
  | 'jungle'
  | 'bamboo_jungle'
  | 'savanna'
  | 'desert'
  | 'badlands'
  | 'swamp'
  | 'mangrove_swamp'
  | 'mushroom_fields'
  | 'snowy_plains'
  | 'ice_spikes'
  | 'mountains'
  | 'stony_shore'
  | 'ocean'
  | 'warm_ocean';

export type DimensionId = 'overworld' | 'nether';

export type CharacterGender = 'male' | 'female';
export type CharacterHairStyle = 'classic' | 'spiky' | 'long' | 'ponytail' | 'bob';
export type CharacterOutfitStyle = 'classic' | 'tunic' | 'hoodie' | 'overall' | 'royal';
export type CharacterAccessory = 'none' | 'scarf' | 'ribbon' | 'glasses' | 'crown' | 'headband';

export interface CharacterAppearance {
  gender: CharacterGender;
  skinTone: string;
  hairStyle: CharacterHairStyle;
  hairColor: string;
  eyeColor: string;
  outfitStyle: CharacterOutfitStyle;
  shirtColor: string;
  pantsColor: string;
  accessory: CharacterAccessory;
}

export const CHARACTER_APPEARANCE_STORAGE_KEY = 'mc2d_character_appearance_v1';

export const DEFAULT_CHARACTER_APPEARANCE: CharacterAppearance = {
  gender: 'male',
  skinTone: '#f1c29b',
  hairStyle: 'classic',
  hairColor: '#4c3222',
  eyeColor: '#2d68d8',
  outfitStyle: 'classic',
  shirtColor: '#2ab7ca',
  pantsColor: '#3b4cca',
  accessory: 'none',
};

export function normalizeCharacterAppearance(
  raw?: Partial<CharacterAppearance> | null
): CharacterAppearance {
  const gender: CharacterGender = raw?.gender === 'female' ? 'female' : 'male';
  const validHairs: CharacterHairStyle[] = ['classic', 'spiky', 'long', 'ponytail', 'bob'];
  const validOutfits: CharacterOutfitStyle[] = ['classic', 'tunic', 'hoodie', 'overall', 'royal'];
  const validAccs: CharacterAccessory[] = ['none', 'scarf', 'ribbon', 'glasses', 'crown', 'headband'];
  return {
    gender,
    skinTone: typeof raw?.skinTone === 'string' && raw.skinTone.startsWith('#') ? raw.skinTone : DEFAULT_CHARACTER_APPEARANCE.skinTone,
    hairStyle: validHairs.includes(raw?.hairStyle as CharacterHairStyle) ? (raw!.hairStyle as CharacterHairStyle) : (gender === 'female' ? 'long' : 'classic'),
    hairColor: typeof raw?.hairColor === 'string' && raw.hairColor.startsWith('#') ? raw.hairColor : DEFAULT_CHARACTER_APPEARANCE.hairColor,
    eyeColor: typeof raw?.eyeColor === 'string' && raw.eyeColor.startsWith('#') ? raw.eyeColor : DEFAULT_CHARACTER_APPEARANCE.eyeColor,
    outfitStyle: validOutfits.includes(raw?.outfitStyle as CharacterOutfitStyle) ? (raw!.outfitStyle as CharacterOutfitStyle) : DEFAULT_CHARACTER_APPEARANCE.outfitStyle,
    shirtColor: typeof raw?.shirtColor === 'string' && raw.shirtColor.startsWith('#') ? raw.shirtColor : (gender === 'female' ? '#ec4899' : DEFAULT_CHARACTER_APPEARANCE.shirtColor),
    pantsColor: typeof raw?.pantsColor === 'string' && raw.pantsColor.startsWith('#') ? raw.pantsColor : DEFAULT_CHARACTER_APPEARANCE.pantsColor,
    accessory: validAccs.includes(raw?.accessory as CharacterAccessory) ? (raw!.accessory as CharacterAccessory) : 'none',
  };
}

export function loadCharacterAppearance(): CharacterAppearance {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_CHARACTER_APPEARANCE };
    const raw = localStorage.getItem(CHARACTER_APPEARANCE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CHARACTER_APPEARANCE };
    return normalizeCharacterAppearance(JSON.parse(raw) as Partial<CharacterAppearance>);
  } catch {
    return { ...DEFAULT_CHARACTER_APPEARANCE };
  }
}

export function saveCharacterAppearance(appearance: CharacterAppearance): CharacterAppearance {
  const clean = normalizeCharacterAppearance(appearance);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CHARACTER_APPEARANCE_STORAGE_KEY, JSON.stringify(clean));
    }
  } catch {
    // ignore storage errors
  }
  return clean;
}

export interface RemotePlayerState {
  id: string;
  name: string;
  isHost?: boolean;
  dimension: DimensionId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  walkCycle: number;
  swingTimer: number;
  crawling: boolean;
  sleeping: boolean;
  inWater: boolean;
  heldItemId: string | null;
  armor: Record<ArmorSlot, ItemStack | null>;
  appearance?: CharacterAppearance;
}

export interface RoomPeerInfo {
  id: string;
  name: string;
  dimension: DimensionId;
  isHost: boolean;
}

export interface RoomInfoSnapshot {
  connected: boolean;
  roomCode: string | null;
  isHost: boolean;
  playerId: string | null;
  playerName: string;
  peers: RoomPeerInfo[];
  error: string | null;
}

export interface ItemStack {
  id: string;
  count: number;
}

export interface BlockDef {
  id: BlockId;
  name: string;
  solid: boolean;
  transparent: boolean;
  blocksWeather?: boolean;
  fluid?: 'water' | 'lava';
  climbable?: boolean;
  hardness: number; // seconds by hand; 0 = instant; Infinity = unbreakable
  tool?: ToolKind;
  minTier?: ToolTier;
  drop?: string;
  dropCount?: number;
  light?: number; // 0..12
  replaceable?: boolean;
  interactive?:
    | 'crafting_table'
    | 'furnace'
    | 'chest'
    | 'door'
    | 'bed'
    | 'wheat_ripe'
    | 'harvest_food'
    | 'bookshelf'
    | 'tnt'
    | 'chair'
    | 'table'
    | 'lantern'
    | 'flower_pot'
    | 'painting'
    | 'fireplace'
    | 'barrel'
    | 'jukebox';
}

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  maxStack: number;
  blockId?: BlockId;
  toolKind?: ToolKind;
  tier?: ToolTier;
  miningPower?: number;
  damage?: number;
  armorSlot?: ArmorSlot;
  defense?: number;
  armorTier?: 'leather' | 'iron' | 'gold' | 'diamond';
  hunger?: number;
  heal?: number;
  fuelTime?: number;
  description?: string;
}

export interface Recipe {
  id: string;
  output: ItemStack;
  ingredients: ItemStack[];
  requiresTable: boolean;
  category: 'tools' | 'blocks' | 'armor' | 'food' | 'misc';
}

export interface SmeltRecipe {
  input: string;
  output: string;
  time: number; // seconds
}

export interface FurnaceState {
  key: string; // "x,y"
  input: ItemStack | null;
  fuel: ItemStack | null;
  output: ItemStack | null;
  burnTime: number;
  maxBurnTime: number;
  cookProgress: number;
  cookTime: number;
}

export interface ChestState {
  key: string; // "x,y"
  items: (ItemStack | null)[];
}

export type MobKind =
  | 'cow'
  | 'pig'
  | 'sheep'
  | 'chicken'
  | 'wolf'
  | 'fox'
  | 'ocelot'
  | 'rabbit'
  | 'panda'
  | 'polar_bear'
  | 'camel'
  | 'frog'
  | 'horse'
  | 'donkey'
  | 'llama'
  | 'goat'
  | 'cat'
  | 'mooshroom'
  | 'parrot'
  | 'bee'
  | 'sparrow'
  | 'turtle'
  | 'dolphin'
  | 'axolotl'
  | 'bat'
  | 'zombie'
  | 'skeleton'
  | 'creeper'
  | 'spider'
  | 'enderman'
  | 'villager'
  | 'iron_golem';

export type VillagerProfession =
  | 'farmer'
  | 'blacksmith'
  | 'librarian'
  | 'butcher'
  | 'cleric'
  | 'cartographer'
  | 'fletcher'
  | 'mason'
  | 'shepherd'
  | 'miner';

export interface VillagerTrade {
  id: string;
  give: ItemStack;
  receive: ItemStack;
  uses: number;
  maxUses: number;
}

export interface MobEntity {
  id: number;
  kind: MobKind;
  x: number; // tile coords (center bottom)
  y: number; // tile coords (feet Y)
  vx: number;
  vy: number;
  w: number; // tile width
  h: number; // tile height
  hp: number;
  maxHp: number;
  facing: 1 | -1;
  onGround: boolean;
  hostile: boolean;
  neutral?: boolean;
  angry?: boolean;
  aiTimer: number;
  aiDir: -1 | 0 | 1;
  walkCycle: number;
  hitFlash: number;
  attackCooldown: number;
  telegraphTimer: number; // windup for creeper fuse / skeleton aim / melee windup
  deadTimer: number; // KO topple animation
  homeX: number;
  workX?: number;
  // Villager specific
  profession?: VillagerProfession;
  villagerName?: string;
  trades?: VillagerTrade[];
  sleeping?: boolean;
  bedX?: number;
  bedY?: number;
  lastDoorX?: number;
  lastDoorY?: number;
  wakeTimer?: number;
  fleeTimer?: number;
  knockbackTimer?: number;
  stuckTimer?: number;
  attackAnim?: number;
  jobTool?: 'pickaxe' | 'hoe' | 'book' | 'potion' | 'map' | 'bow' | 'hammer' | 'shears' | null;
  dailyMode?: 'work' | 'stroll';
  strollTargetX?: number;
  inWater?: boolean;
  headInWater?: boolean;
  oxygen?: number;
  maxOxygen?: number;
  drownTimer?: number;
  swimCycle?: number;
  cactusCooldown?: number;
  chatBubble?: string | null;
  chatTimer?: number;
  chatCooldown?: number;
  chatPartnerId?: number | null;
  chatReplyText?: string | null;
  chatReplyDelay?: number;
  targetMobId?: number | null;
  retaliateTimer?: number;
  // Taming, breeding & light hit stun
  tamed?: boolean;
  tameItem?: string;
  sitting?: boolean;
  stunTimer?: number;
  isBaby?: boolean;
  loveTimer?: number;
  breedCooldown?: number;
  // Miner villager work state
  minerOreBag?: Record<string, number>;
  minerCraftTimer?: number;
  // Animation extras
  squashX: number;
  squashY: number;
  burning?: boolean;
}

export interface FallingTreeEntity {
  id: number;
  pivotX: number;
  pivotY: number;
  dir: 1 | -1;
  angle: number;
  angularVel: number;
  fallenTime: number;
  maxAngle: number;
  style: 'oak' | 'birch' | 'spruce' | 'acacia' | 'jungle' | 'cherry' | 'dark_oak' | 'mangrove';
  blocks: { dx: number; dy: number; block: BlockId }[];
}

export interface Projectile {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fromPlayer: boolean;
  damage: number;
  life: number;
  angle: number;
}

export interface DroppedItem {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  item: ItemStack;
  age: number;
  pickupDelay: number;
  deathDrop?: boolean;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface PlayerState {
  x: number;
  y: number; // feet Y in tile coords
  vx: number;
  vy: number;
  w: number;
  h: number;
  facing: 1 | -1;
  onGround: boolean;
  inWater: boolean;
  headInWater?: boolean;
  inLava: boolean;
  onLadder: boolean;
  hp: number;
  maxHp: number;
  infiniteHp?: boolean;
  hunger: number;
  maxHunger: number;
  thirst: number;
  maxThirst: number;
  dehydrationTimer?: number;
  oxygen: number;
  maxOxygen: number;
  drownTimer?: number;
  saturation: number;
  walkCycle: number;
  swingTimer: number;
  swingDuration: number;
  hitFlash: number;
  invulnTimer: number;
  fallStartY: number | null;
  coyoteTimer: number;
  jumpBuffer: number;
  squashX: number;
  squashY: number;
  spawnX: number;
  spawnY: number;
  inventory: (ItemStack | null)[];
  armor: Record<ArmorSlot, ItemStack | null>;
  selectedSlot: number;
  isFlying: boolean;
  isSprinting?: boolean;
  crawling?: boolean;
  headPitch?: number;
  leanAngle?: number;
  sleeping?: boolean;
  sitting?: boolean;
  appearance?: CharacterAppearance;
}

export type GameMode = 'survival' | 'creative';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type WeatherType = 'clear' | 'rain' | 'thunder' | 'snow';
export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';
export type StructureKind =
  | 'village'
  | 'nether_portal'
  | 'ruined_portal'
  | 'desert_pyramid'
  | 'desert_well'
  | 'jungle_temple'
  | 'igloo'
  | 'witch_hut'
  | 'pillager_outpost'
  | 'woodland_mansion'
  | 'ocean_monument'
  | 'ocean_ruin'
  | 'shipwreck'
  | 'stronghold'
  | 'ancient_city'
  | 'nether_fortress'
  | 'bastion_remnant'
  | 'mineshaft'
  | 'dungeon'
  | 'amethyst_geode'
  | 'trail_ruins';

export interface WorldStructureRef {
  kind: StructureKind;
  name: string;
  x: number;
  y: number;
}
export type ControlButtonSize = 'sm' | 'md' | 'lg';
export type ControlButtonOpacity = '50' | '75' | '100';
export type OrientationMode = 'auto' | 'landscape' | 'portrait';
export type HudSide = 'left' | 'right';

export type TouchButtonId = 'left' | 'right' | 'crawl' | 'attack' | 'inventory' | 'jump';

export interface TouchButtonPos {
  x: number; // viewport % (6..94)
  y: number; // viewport % (16..94)
}

export interface KeyBindings {
  left: string;
  right: string;
  jump: string;
  attack: string;
  interact: string;
  inventory: string;
  crawl?: string;
}

export interface ControlSettings {
  buttonSize: ControlButtonSize;
  buttonOpacity: ControlButtonOpacity;
  alwaysShowButtons: boolean;
  orientationMode: OrientationMode;
  actionSide: HudSide;
  utilitySide: HudSide;
  buttonBottomOffset: number;
  buttonPositions?: Partial<Record<TouchButtonId, TouchButtonPos>>;
  keyBindings: KeyBindings;
}

export const DEFAULT_CONTROL_SETTINGS: ControlSettings = {
  buttonSize: 'md',
  buttonOpacity: '100',
  alwaysShowButtons: false,
  orientationMode: 'auto',
  actionSide: 'right',
  utilitySide: 'right',
  buttonBottomOffset: 0,
  buttonPositions: {},
  keyBindings: {
    left: 'KeyA',
    right: 'KeyD',
    jump: 'Space',
    attack: 'KeyJ',
    interact: 'KeyF',
    inventory: 'KeyE',
    crawl: 'KeyC',
  },
};

export function formatKeyCodeLabel(code: string): string {
  if (code === 'Space') return 'Space';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  return code;
}
export type ActiveModal =
  | null
  | { kind: 'inventory'; nearTable: boolean }
  | { kind: 'furnace'; key: string }
  | { kind: 'chest'; key: string }
  | { kind: 'trade'; mobId: number }
  | { kind: 'maps' }
  | { kind: 'settings' }
  | { kind: 'room' }
  | { kind: 'character' };

export interface MapSaveMeta {
  id: string;
  name: string;
  updatedAt: number;
  day: number;
  season: Season;
  weather: WeatherType;
  mode: GameMode;
  seed: number;
}

export interface GameStats {
  day: number;
  blocksMined: number;
  oresMined: number;
  mobsDefeated: number;
  tradesCompleted: number;
}

export interface HudSnapshot {
  screenState: GameScreenState;
  mode: GameMode;
  peaceful: boolean;
  isFlying: boolean;
  isSprinting: boolean;
  isCrawling: boolean;
  eatProgress: number;
  drinkProgress: number;
  controlSettings: ControlSettings;
  musicState: {
    enabled: boolean;
    playing: boolean;
    discIndex: number;
    volume: number;
    autoNext: boolean;
  };
  modal: ActiveModal;
  hp: number;
  maxHp: number;
  infiniteHp: boolean;
  hunger: number;
  maxHunger: number;
  thirst: number;
  maxThirst: number;
  oxygen: number;
  maxOxygen: number;
  defense: number;
  day: number;
  season: Season;
  weather: WeatherType;
  seasonTimeLeft: number;
  weatherTimeLeft: number;
  timeOfDay: number; // 0..1 (0.0 dawn, 0.25 noon, 0.5 dusk, 0.75 midnight)
  isNight: boolean;
  inventory: (ItemStack | null)[];
  armor: Record<ArmorSlot, ItemStack | null>;
  selectedSlot: number;
  hasSave: boolean;
  savedMaps: MapSaveMeta[];
  activeMapId: string | null;
  activeMapName: string;
  seed: number;
  toast: string | null;
  interactHint: string | null;
  activeFurnace: FurnaceState | null;
  activeChest: ChestState | null;
  activeVillager: {
    id: number;
    name: string;
    profession: VillagerProfession;
    trades: VillagerTrade[];
  } | null;
  stats: GameStats;
  playerTileX: number;
  playerTileY: number;
  surfaceTileY: number;
  villageTileX: number;
  villageTileY: number;
  currentBiome: BiomeType;
  dimension: DimensionId;
  nearestStructure: string | null;
  saveNotice: number;
  room: RoomInfoSnapshot;
  appearance: CharacterAppearance;
}

export interface VillagePlanTile {
  x: number;
  y: number;
  tile: BlockId;
  wall: WallId;
}

export interface WorldData {
  seed: number;
  width: number;
  height: number;
  tiles: Uint8Array;
  walls: Uint8Array;
  spawnX: number;
  spawnY: number;
  villageX: number;
  villageY: number;
  biomes: BiomeType[];
  furnaces: Record<string, FurnaceState>;
  chests: Record<string, ChestState>;
  structures?: WorldStructureRef[];
  villagePlan?: VillagePlanTile[];
  furnitureStates?: Record<string, number>;
}

export interface SerializedSave {
  version: number;
  id?: string;
  name?: string;
  updatedAt?: number;
  seed: number;
  width?: number;
  mode: GameMode;
  peaceful?: boolean;
  timeOfDay: number;
  day: number;
  season?: Season;
  weather?: WeatherType;
  seasonTimer?: number;
  weatherTimer?: number;
  tilesRle: string;
  wallsRle: string;
  biomes: BiomeType[];
  villageX: number;
  villageY: number;
  player: {
    x: number;
    y: number;
    hp: number;
    hunger: number;
    thirst?: number;
    oxygen: number;
    spawnX: number;
    spawnY: number;
    selectedSlot: number;
    inventory: (ItemStack | null)[];
    armor: Record<ArmorSlot, ItemStack | null>;
  };
  furnaces: Record<string, FurnaceState>;
  chests: Record<string, ChestState>;
  mobs: MobEntity[];
  stats: GameStats;
  villagePlan?: VillagePlanTile[];
  furnitureStates?: Record<string, number>;
  currentDimension?: DimensionId;
  netherSave?: {
    width: number;
    tilesRle: string;
    wallsRle: string;
    spawnX: number;
    spawnY: number;
    furnaces: Record<string, FurnaceState>;
    chests: Record<string, ChestState>;
    mobs: MobEntity[];
    furnitureStates?: Record<string, number>;
  };
}
