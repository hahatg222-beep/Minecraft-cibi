import { audio, MUSIC_DISCS } from './audio';
import {
  BLOCK_DEFS,
  CREATIVE_STARTER_ITEMS,
  ITEM_DEFS,
  RECIPES,
  VILLAGER_PROFESSION_LABELS,
} from './data';
import { MultiplayerClient, RoomStatePayload } from './multiplayer';
import { WorldRenderer } from './renderer';
import {
  addItemToInventory,
  advanceSeasonAndWeather,
  ANIMAL_BEHAVIOR_CONFIG,
  assessSmartMobNavigation,
  BREED_COOLDOWN_SEC,
  BREED_LOVE_DURATION_SEC,
  CACTUS_DAMAGE,
  canAddItem,
  canEnterLoveMode,
  canHarvestDrop,
  canStandUpFromCrawl,
  canTameMobWithItem,
  checkWeatherShelter,
  clampTouchButtonPos,
  collectMinerOre,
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
  createBabyMobFromParents,
  doesBlockWeather,
  DROWN_DAMAGE,
  executeTrade,
  findBreedingPartner,
  findDamagedVillageTile,
  findNearestBedRespawn,
  findNearbyGrassToClear,
  getArmorDefense,
  getBlockSoundMaterial,
  getHungerDrainRate,
  getMiningDuration,
  getMobDisplayName,
  getPackAlertMobIds,
  getSeasonForDay,
  getWeaponDamage,
  getWeatherWindVector,
  isBedClaimedByOther,
  isBlockSolid,
  isDeepPitVignetteActive,
  isEntityTouchingCactus,
  isMinerMineableBlock,
  isPassablePortalObsidian,
  isPlayerInCave,
  isSmartFriendlyMob,
  isTameableAnimal,
  isVillagerGoHomeTime,
  isWithinPlacementReach,
  MAX_OXYGEN,
  MAX_PLACE_REACH,
  MAX_REACH,
  MAX_THIRST,
  pickGolemTarget,
  pickVillagerDialogue,
  planVillagerDoorAction,
  PLAYER_CRAWL_HEIGHT,
  PLAYER_STAND_HEIGHT,
  resolveMobRetaliationTarget,
  resolveNextFurnitureState,
  SEASON_DURATION_SEC,
  SEASON_LABELS,
  shouldVillagerSleep,
  stepCreeperFuse,
  stepFluidWindow,
  stepFurnace,
  stepMinerVillagerCraft,
  stepOxygenState,
  stepSleepTransition,
  stepThirstState,
  TAME_CONFIG,
  TOUCH_BUTTON_IDS,
  tryIgniteNetherPortal,
  WATER_SPEED_MULT,
  WEATHER_DURATION_SEC,
  WEATHER_LABELS,
} from './rules';
import { idbDeleteMap, idbLoadMap, idbSaveMap } from './saveStorage';
import {
  ActiveModal,
  ArmorSlot,
  BiomeType,
  BlockId,
  CharacterAppearance,
  ChestState,
  ControlSettings,
  DAY_LENGTH_SEC,
  DEFAULT_CONTROL_SETTINGS,
  DimensionId,
  DroppedItem,
  FallingTreeEntity,
  FloatingText,
  FurnaceState,
  GameMode,
  GameScreenState,
  GameStats,
  HudSnapshot,
  INVENTORY_SIZE,
  ItemStack,
  KeyBindings,
  loadCharacterAppearance,
  MapSaveMeta,
  MobEntity,
  MobKind,
  normalizeCharacterAppearance,
  Particle,
  PlayerState,
  Projectile,
  RemotePlayerState,
  RoomPeerInfo,
  saveCharacterAppearance,
  Season,
  SerializedSave,
  TILE_SIZE,
  TouchButtonId,
  TouchButtonPos,
  VillagePlanTile,
  WallId,
  WeatherType,
  WORLD_H,
  WORLD_W,
  WorldData,
} from './types';
import {
  decodeRle,
  encodeRle,
  expandWorldEdge,
  generateNetherWorld,
  generateWorld,
  inBounds,
  placeTree,
  setActiveWorldWidth,
  tileIndex,
} from './worldGen';

const SAVE_KEY = 'khoi_the_gioi_2d_save_v1';
const SETTINGS_KEY = 'khoi_the_gioi_2d_settings_v1';
const MAPS_INDEX_KEY = 'khoi_the_gioi_2d_maps_index_v2';
const MAP_DATA_PREFIX = 'khoi_the_gioi_2d_map_v2_';
const EAT_DURATION = 0.85;
const PARTICLE_POOL = 220;
const FLOAT_TEXT_POOL = 40;
const GRAVITY = 28;
const PLAYER_SPEED = 6.2;
const JUMP_VELOCITY = -11.8;
const REACH_DIST = MAX_REACH;
const MINE_REACH_DIST = MAX_REACH;

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private renderer = new WorldRenderer();
  private onSnapshot: (snap: HudSnapshot) => void;

  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;
  private snapshotAccum = 0;
  private saveAccum = 0;
  private cropAccum = 0;
  private spawnMobAccum = 0;
  private stepSoundAccum = 0;
  private seasonTimer = SEASON_DURATION_SEC;
  private weatherTimer = WEATHER_DURATION_SEC;
  private thunderTimer = 7;
  private ambientMusicTimer = 2.0;
  private ambientMobSoundCooldown = 3.2;
  private ambientAnimalSoundCooldown = 2.0;
  private swimSoundAccum = 0;
  private rainAmbientTimer = 0.4;
  private envAmbientTimer = 2.4;
  private caveAmbientTimer = 7.5;
  private caveDripTimer = 2.8;
  private cavePebbleTimer = 4.2;
  private mobVoiceCooldowns = new Map<number, number>();
  private sleepTransition: { active: boolean; progress: number; startTimeOfDay: number; targetTimeOfDay: number } = {
    active: false,
    progress: 0,
    startTimeOfDay: 0.75,
    targetTimeOfDay: 0.08,
  };
  private targetHeadPitch = 0;
  private lookHoldTimer = 0;
  private waterFlowAccum = 0;
  private lavaFlowAccum = 0;
  private lavaHissCooldown = 0;
  private fluidLevel: Uint8Array = new Uint8Array(WORLD_W * WORLD_H);
  private introPlayed = false;
  private lightningFlash = 0;
  private shelterFactor = 0;
  private lastFrameDt = 0.016;
  private hitstopTimer = 0;
  private trauma = 0;
  private toastText: string | null = null;
  private toastTimer = 0;
  private rangeToastCooldown = 0;
  private saveNotice = 0;

  private screenState: GameScreenState = 'title';
  private mode: GameMode = 'survival';
  private peaceful = false;
  private modal: ActiveModal = null;
  private controlSettings: ControlSettings = this.loadControlSettings();
  private appearance: CharacterAppearance = loadCharacterAppearance();
  private timeOfDay = 0.2; // bright morning
  private day = 1;
  private season: Season = 'spring';
  private weather: WeatherType = 'clear';
  private activeMapId: string | null = null;
  private activeMapName = 'Thế giới mới';

  private world!: WorldData;
  private player!: PlayerState;
  private mobs: MobEntity[] = [];
  private drops: DroppedItem[] = [];
  private fallingTrees: FallingTreeEntity[] = [];
  private projectiles: Projectile[] = [];
  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];
  private nextEntityId = 1000;
  private stats: GameStats = { day: 1, blocksMined: 0, oresMined: 0, mobsDefeated: 0, tradesCompleted: 0 };

  // Dimensions (Overworld <-> Nether)
  private currentDimension: DimensionId = 'overworld';
  private overworldCache: {
    world: WorldData;
    mobs: MobEntity[];
    drops: DroppedItem[];
    projectiles: Projectile[];
    fluidLevel: Uint8Array;
    fallingTrees: FallingTreeEntity[];
  } | null = null;
  private netherCache: {
    world: WorldData;
    mobs: MobEntity[];
    drops: DroppedItem[];
    projectiles: Projectile[];
    fluidLevel: Uint8Array;
    fallingTrees: FallingTreeEntity[];
  } | null = null;
  private pendingNetherTileDeltas = new Map<string, number>();

  // Cross-network Multiplayer Rooms
  private mp!: MultiplayerClient;
  private remotePlayers: RemotePlayerState[] = [];
  private roomPeers: RoomPeerInfo[] = [];
  private roomError: string | null = null;
  private pendingRoomJoinCode: string | null = null;
  private metaSyncAccum = 0;

  // Camera
  private camX = 128;
  private camY = 36;
  private viewW = 1280;
  private viewH = 720;

  // Input
  private keys = new Set<string>();
  private mouseX = 640;
  private mouseY = 360;
  private mouseLeftDown = false;
  private mouseLeftJustPressed = false;
  private mouseRightJustPressed = false;
  private keyAttackDown = false;
  private touchLeft = false;
  private touchRight = false;
  private touchJump = false;
  private touchAttack = false;
  private usedKeyboardAim = false;
  private lastJumpTapTime = 0;

  // Mining, building & eating state
  private miningX = -1;
  private miningY = -1;
  private miningProgress = 0;
  private mineSoundTimer = 0;
  private placeCooldown = 0;
  private portalCooldown = 0;
  private eatProgress = 0;
  private eatSoundTimer = 0;
  private drinkProgress = 0;
  private drinkVisualTimer = 0;
  private drinkSoundTimer = 0;
  private lastMoveTapDir: -1 | 0 | 1 = 0;
  private lastMoveTapTime = 0;
  private doubleTapSprint = false;
  private startedPressOnSolid = false;
  private startedPressOnMob = false;
  private miningLockUntilRelease = false;
  private pendingInteractTile: { x: number; y: number; startTime: number; startX: number; startY: number } | null = null;
  private lastHitId = 0;
  private resizeObserver: ResizeObserver | null = null;
  private rafTimeoutId: number | null = null;
  private minimapAccum = 0;
  private unsubMusic: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement, onSnapshot: (snap: HudSnapshot) => void) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.onSnapshot = onSnapshot;
    this.unsubMusic = audio.onMusicChange(() => {
      this.emitSnapshot(true);
    });

    // Pre-allocate pooled particles & floating texts
    for (let i = 0; i < PARTICLE_POOL; i++) {
      this.particles.push({
        active: false, x: 0, y: 0, vx: 0, vy: 0, size: 4, color: '#fff', life: 0, maxLife: 1, gravity: 20,
      });
    }
    for (let i = 0; i < FLOAT_TEXT_POOL; i++) {
      this.floatingTexts.push({
        active: false, x: 0, y: 0, vy: -1, text: '', color: '#fff', life: 0, maxLife: 1,
      });
    }

    this.mp = new MultiplayerClient({
      onJoined: ({ roomCode, isHost, roomState }) => {
        this.handleRoomJoined(roomCode, isHost, roomState);
      },
      onError: (msg) => {
        this.roomError = msg;
        this.showToast(msg);
        this.emitSnapshot(true);
      },
      onPeersSync: (peers) => {
        this.syncRoomPeers(peers);
      },
      onTileSet: ({ dim, x, y, block, chest, furnace }) => {
        this.applyRemoteTileSet(dim, x, y, block, chest, furnace);
      },
      onWorldMeta: (meta) => {
        if (!this.mp.isHost) {
          if (typeof meta.timeOfDay === 'number') this.timeOfDay = meta.timeOfDay;
          if (typeof meta.day === 'number') {
            this.day = meta.day;
            this.stats.day = meta.day;
          }
          if (meta.season) this.season = meta.season;
          if (meta.weather) this.weather = meta.weather;
          if (typeof meta.peaceful === 'boolean') this.peaceful = meta.peaceful;
          if (meta.mode) this.mode = meta.mode;
        }
      },
      onHostPromoted: () => {
        this.showToast('Chủ phòng đã rời đi — bạn trở thành Chủ phòng!');
        this.emitSnapshot(true);
      },
      onLeft: () => {
        this.remotePlayers = [];
        this.roomPeers = [];
        this.emitSnapshot(true);
      },
    });

    // Boot a live scenic world right away for Title Screen parallax pan
    const hasExisting = this.hasSavedWorld();
    if (hasExisting) {
      // Load saved world silently so Title Screen shows player's actual world if desired
      const loaded = this.tryLoadSaveObject();
      if (loaded) {
        this.applySave(loaded);
        this.screenState = 'title';
      } else {
        this.initNewWorld('survival', false);
      }
    } else {
      this.initNewWorld('survival', false);
    }

    this.attachEvents();
    this.updateCanvasSize();
    this.syncBodyState();
    this.emitSnapshot(true);

    // Check ?autostart=1 and ?room=CODE invite query parameters
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const roomCode = params.get('room')?.trim().toUpperCase();
      if (roomCode) {
        this.pendingRoomJoinCode = roomCode;
        this.modal = { kind: 'room' };
        this.emitSnapshot(true);
      } else if (params.get('autostart') === '1') {
        this.startGame(this.mode, false);
      }
    }

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  setMinimapCanvas(canvas: HTMLCanvasElement | null) {
    this.minimapCanvas = canvas;
  }

  private sanitizeButtonPositions(
    raw?: Partial<Record<TouchButtonId, TouchButtonPos>>
  ): Partial<Record<TouchButtonId, TouchButtonPos>> {
    const out: Partial<Record<TouchButtonId, TouchButtonPos>> = {};
    if (!raw) return out;
    for (const id of TOUCH_BUTTON_IDS) {
      const p = raw[id];
      if (p && typeof p.x === 'number' && typeof p.y === 'number') {
        out[id] = clampTouchButtonPos(p);
      }
    }
    return out;
  }

  private loadControlSettings(): ControlSettings {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ControlSettings>;
        const orient =
          parsed.orientationMode === 'landscape' || parsed.orientationMode === 'portrait'
            ? parsed.orientationMode
            : 'auto';
        const buttonBottomOffset = [0, 16, 32, 48].includes(Number(parsed.buttonBottomOffset))
          ? Number(parsed.buttonBottomOffset)
          : 0;
        return {
          buttonSize: parsed.buttonSize === 'sm' || parsed.buttonSize === 'lg' ? parsed.buttonSize : 'md',
          buttonOpacity: parsed.buttonOpacity === '50' || parsed.buttonOpacity === '75' ? parsed.buttonOpacity : '100',
          alwaysShowButtons: Boolean(parsed.alwaysShowButtons),
          orientationMode: orient,
          actionSide: parsed.actionSide === 'left' ? 'left' : 'right',
          utilitySide: parsed.utilitySide === 'left' ? 'left' : 'right',
          buttonBottomOffset,
          buttonPositions: this.sanitizeButtonPositions(parsed.buttonPositions),
          keyBindings: {
            ...DEFAULT_CONTROL_SETTINGS.keyBindings,
            ...(parsed.keyBindings ?? {}),
          },
        };
      }
    } catch {
      // ignore storage failure
    }
    return {
      ...DEFAULT_CONTROL_SETTINGS,
      buttonPositions: {},
      keyBindings: { ...DEFAULT_CONTROL_SETTINGS.keyBindings },
    };
  }

  private saveControlSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.controlSettings));
    } catch {
      // ignore storage failure
    }
  }

  updateControlSettings(patch: Partial<ControlSettings>) {
    const nextPositions =
      patch.buttonPositions !== undefined
        ? this.sanitizeButtonPositions(patch.buttonPositions)
        : this.sanitizeButtonPositions(this.controlSettings.buttonPositions);
    const merged: ControlSettings = {
      ...this.controlSettings,
      ...patch,
      buttonPositions: nextPositions,
      keyBindings: {
        ...this.controlSettings.keyBindings,
        ...(patch.keyBindings ?? {}),
      },
    };
    this.controlSettings = merged;
    this.saveControlSettings();
    this.emitSnapshot(true);
  }

  setKeyBinding(action: keyof KeyBindings, code: string) {
    this.controlSettings = {
      ...this.controlSettings,
      keyBindings: {
        ...this.controlSettings.keyBindings,
        [action]: code,
      },
    };
    this.saveControlSettings();
    this.showToast('Đã lưu phím tắt mới!');
    this.emitSnapshot(true);
  }

  resetControlSettings() {
    this.controlSettings = {
      ...DEFAULT_CONTROL_SETTINGS,
      buttonPositions: {},
      keyBindings: { ...DEFAULT_CONTROL_SETTINGS.keyBindings },
    };
    this.saveControlSettings();
    this.showToast('Đã đặt lại cài đặt nút bấm mặc định.');
    this.emitSnapshot(true);
  }

  getCharacterAppearance(): CharacterAppearance {
    return { ...this.appearance };
  }

  setCharacterAppearance(next: CharacterAppearance) {
    this.appearance = saveCharacterAppearance(normalizeCharacterAppearance(next));
    if (this.player) {
      this.player.appearance = { ...this.appearance };
    }
    this.showToast('Đã lưu trang phục & nhân vật!');
    this.emitSnapshot(true);
  }

  openCharacterModal() {
    this.modal = { kind: 'character' };
    this.clearInputs();
    this.emitSnapshot(true);
  }

  hasSavedWorld(): boolean {
    if (this.getSavedMaps().length > 0) return true;
    try {
      return Boolean(localStorage.getItem(SAVE_KEY));
    } catch {
      return false;
    }
  }

  getSavedMaps(): MapSaveMeta[] {
    try {
      const raw = localStorage.getItem(MAPS_INDEX_KEY);
      if (raw) {
        const list = JSON.parse(raw) as MapSaveMeta[];
        if (Array.isArray(list)) {
          return list.sort((a, b) => b.updatedAt - a.updatedAt);
        }
      }
      // Migrate legacy v1 save seamlessly
      const legacy = localStorage.getItem(SAVE_KEY);
      if (legacy) {
        const parsed = JSON.parse(legacy) as SerializedSave;
        if (parsed?.tilesRle) {
          const id = 'map_legacy';
          const meta: MapSaveMeta = {
            id,
            name: 'Thế giới cũ',
            updatedAt: Date.now(),
            day: parsed.day ?? 1,
            season: parsed.season ?? getSeasonForDay(parsed.day ?? 1),
            weather: parsed.weather ?? 'clear',
            mode: parsed.mode ?? 'survival',
            seed: parsed.seed ?? 1,
          };
          localStorage.setItem(MAP_DATA_PREFIX + id, JSON.stringify({ ...parsed, id, name: meta.name, updatedAt: meta.updatedAt }));
          localStorage.setItem(MAPS_INDEX_KEY, JSON.stringify([meta]));
          return [meta];
        }
      }
      return [];
    } catch {
      return [];
    }
  }

  private createEmptyInventory(): (ItemStack | null)[] {
    return new Array(INVENTORY_SIZE).fill(null);
  }

  private populateStarterKit(inv: (ItemStack | null)[], mode: GameMode) {
    if (mode === 'creative') {
      CREATIVE_STARTER_ITEMS.forEach((id, i) => {
        if (i < inv.length) {
          const def = ITEM_DEFS[id];
          inv[i] = { id, count: def?.maxStack === 1 ? 1 : 64 };
        }
      });
    }
    // Survival mode ALWAYS starts completely empty-handed from scratch!
  }

  initNewWorld(mode: GameMode, enterPlaying = true, seed?: number | string) {
    this.currentDimension = 'overworld';
    this.overworldCache = null;
    this.netherCache = null;
    this.pendingNetherTileDeltas.clear();
    const gen = generateWorld(seed);
    this.world = gen.world;
    this.mobs = gen.initialMobs;
    this.nextEntityId = this.mobs.reduce((mx, m) => Math.max(mx, m.id), 100) + 1;
    this.drops = [];
    this.projectiles = [];
    this.mode = mode;
    this.peaceful = false;
    this.timeOfDay = 0.2;
    this.day = 1;
    this.season = getSeasonForDay(1);
    this.weather = 'clear';
    this.seasonTimer = SEASON_DURATION_SEC;
    this.weatherTimer = WEATHER_DURATION_SEC;
    this.fluidLevel.fill(0);
    this.mobVoiceCooldowns.clear();
    this.lightningFlash = 0;
    this.activeMapId = `map_${Date.now()}`;
    this.activeMapName = `Thế giới #${this.world.seed % 1000}`;
    this.modal = null;
    this.miningProgress = 0;
    this.miningX = -1;
    this.miningY = -1;
    this.stats = { day: 1, blocksMined: 0, oresMined: 0, mobsDefeated: 0, tradesCompleted: 0 };

    const inv = this.createEmptyInventory();
    this.populateStarterKit(inv, mode);

    this.player = {
      x: this.world.spawnX,
      y: this.world.spawnY,
      vx: 0,
      vy: 0,
      w: 0.68,
      h: 1.78,
      facing: 1,
      onGround: true,
      inWater: false,
      inLava: false,
      onLadder: false,
      hp: 20,
      maxHp: 20,
      infiniteHp: false,
      hunger: 20,
      maxHunger: 20,
      thirst: MAX_THIRST,
      maxThirst: MAX_THIRST,
      dehydrationTimer: 0,
      oxygen: 10,
      maxOxygen: 10,
      saturation: 5,
      walkCycle: 0,
      swingTimer: 0,
      swingDuration: 0.22,
      hitFlash: 0,
      invulnTimer: 0,
      fallStartY: null,
      coyoteTimer: 0,
      jumpBuffer: 0,
      squashX: 1,
      squashY: 1,
      spawnX: this.world.spawnX,
      spawnY: this.world.spawnY,
      inventory: inv,
      armor: { helmet: null, chestplate: null, leggings: null, boots: null },
      selectedSlot: 0,
      isFlying: false,
      isSprinting: false,
      leanAngle: 0,
      sitting: false,
      appearance: { ...this.appearance },
    };

    this.drinkProgress = 0;
    this.drinkVisualTimer = 0;
    this.doubleTapSprint = false;
    this.camX = this.world.villageX - 10;
    this.camY = this.world.spawnY - 2;
    this.keys.clear();
    this.mouseLeftDown = false;
    this.mouseRightJustPressed = false;

    if (enterPlaying) {
      this.screenState = 'playing';
      this.camX = this.player.x + 2;
      this.camY = this.player.y - 2;
      this.showToast(
        mode === 'survival'
          ? 'Bắt đầu tay trắng! Giữ khối Đào · Chạm mục tiêu Tương tác · Chạm trống Đặt 360°.'
          : 'Chế độ Sáng tạo: Ấn 2× Space để bay · Cầm khối click chỗ trống để đặt 360°!'
      );
      this.syncBodyState();
      this.emitSnapshot(true);
    }
  }

  startGame(mode: GameMode, continueSave: boolean, seedInput?: string | number) {
    this.blurActive();
    audio.playIntro();
    this.introPlayed = true;
    this.ambientMusicTimer = 2.0;
    this.sleepTransition.active = false;
    this.player.sleeping = false;
    this.player.sitting = false;
    this.player.headPitch = 0;
    if (continueSave) {
      const maps = this.getSavedMaps();
      if (maps.length > 0) {
        const topId = maps[0].id;
        let hasSync = false;
        try {
          hasSync = Boolean(localStorage.getItem(MAP_DATA_PREFIX + topId));
        } catch {
          hasSync = false;
        }
        if (hasSync) {
          void this.loadMapById(topId);
          return;
        }
        const loadedQuick = this.tryLoadSaveObject();
        if (loadedQuick && loadedQuick.id === topId) {
          this.applySave(loadedQuick);
          this.mode = loadedQuick.mode ?? mode;
          this.screenState = 'playing';
          this.modal = null;
          this.camX = this.player.x;
          this.camY = this.player.y - 2;
          this.clearInputs();
          this.focusCanvas();
          this.syncBodyState();
          this.showToast(`Đã tiếp tục Ngày ${this.day} · Mùa ${SEASON_LABELS[this.season]}`);
          this.emitSnapshot(true);
          return;
        }
        void this.loadMapById(topId);
        return;
      }
      const loaded = this.tryLoadSaveObject();
      if (loaded) {
        this.applySave(loaded);
        this.mode = loaded.mode ?? mode;
        this.screenState = 'playing';
        this.modal = null;
        this.camX = this.player.x;
        this.camY = this.player.y - 2;
        this.clearInputs();
        this.focusCanvas();
        this.syncBodyState();
        this.showToast(`Đã tiếp tục Ngày ${this.day} · Mùa ${SEASON_LABELS[this.season]}`);
        this.emitSnapshot(true);
        return;
      }
    }
    this.initNewWorld(mode, true, seedInput);
    this.focusCanvas();
    this.saveWorld(false);
  }

  handleAccidentalBack() {
    if (this.modal) {
      this.modal = null;
      this.emitSnapshot(true);
      return;
    }
    if (this.screenState === 'playing') {
      this.screenState = 'paused';
      this.clearInputs();
      this.syncBodyState();
      this.showToast('Đã chặn thoát nhầm! Chọn "Về màn hình chính" để thoát.');
      this.emitSnapshot(true);
    }
  }

  openMapsModal() {
    this.modal = { kind: 'maps' };
    this.clearInputs();
    this.emitSnapshot(true);
  }

  openSettingsModal() {
    this.modal = { kind: 'settings' };
    this.clearInputs();
    this.emitSnapshot(true);
  }

  openRoomModal() {
    this.roomError = null;
    this.modal = { kind: 'room' };
    this.clearInputs();
    this.emitSnapshot(true);
  }

  getPendingRoomCode(): string | null {
    return this.pendingRoomJoinCode;
  }

  createMultiplayerRoom(playerName: string, mode: GameMode) {
    this.roomError = null;
    if (this.screenState !== 'playing') {
      this.initNewWorld(mode, true);
    } else {
      if (this.currentDimension === 'nether') {
        this.switchDimension('overworld', Math.floor(this.world.spawnX), Math.floor(this.world.spawnY));
      }
      if (mode !== this.mode) {
        this.setMode(mode);
      }
    }
    this.mp.createRoom({
      name: playerName,
      mode: this.mode,
      seed: this.world.seed,
      peaceful: this.peaceful,
      timeOfDay: this.timeOfDay,
      day: this.day,
      season: this.season,
      weather: this.weather,
    });
    this.emitSnapshot(true);
  }

  joinMultiplayerRoom(roomCode: string, playerName: string) {
    this.roomError = null;
    this.pendingRoomJoinCode = null;
    this.mp.joinRoom(roomCode, playerName);
    this.emitSnapshot(true);
  }

  leaveMultiplayerRoom() {
    this.mp.leaveRoom();
    this.roomError = null;
    this.showToast('Đã rời phòng chơi mạng.');
    this.emitSnapshot(true);
  }

  private syncRoomPeers(peers: RemotePlayerState[]) {
    const prevCount = this.roomPeers.length;
    this.roomPeers = peers.map((p) => ({
      id: p.id,
      name: p.name,
      dimension: p.dimension === 'nether' ? 'nether' : 'overworld',
      isHost: Boolean(p.isHost),
    }));
    this.remotePlayers = peers.filter((p) => p.id !== this.mp.playerId);
    if (prevCount !== this.roomPeers.length) {
      this.emitSnapshot(true);
    }
  }

  private handleRoomJoined(roomCode: string, isHost: boolean, roomState: RoomStatePayload) {
    this.roomError = null;
    this.pendingRoomJoinCode = null;
    if (!isHost) {
      // Joiners build the exact same normal Minecraft world from roomState.seed + synced deltas
      this.initNewWorld(roomState.mode ?? 'survival', true, roomState.seed);
      this.peaceful = Boolean(roomState.peaceful);
      this.timeOfDay = roomState.timeOfDay ?? 0.2;
      this.day = roomState.day ?? 1;
      this.stats.day = this.day;
      this.season = roomState.season ?? getSeasonForDay(this.day);
      this.weather = roomState.weather ?? 'clear';
      this.activeMapName = `Phòng ${roomCode}`;

      // Apply world block modifications
      for (const [key, blockVal] of Object.entries(roomState.tileDeltas ?? {})) {
        const colon = key.indexOf(':');
        if (colon === -1) continue;
        const dim = key.slice(0, colon) as DimensionId;
        const coords = key.slice(colon + 1).split(',');
        const tx = Number(coords[0]);
        const ty = Number(coords[1]);
        if (!Number.isInteger(tx) || !Number.isInteger(ty)) continue;
        if (dim === 'nether') {
          this.pendingNetherTileDeltas.set(`${tx},${ty}`, Number(blockVal));
        } else if (tx >= 0 && tx < this.world.width && ty >= 0 && ty < WORLD_H) {
          this.world.tiles[ty * this.world.width + tx] = Number(blockVal);
        }
      }
      for (const [ck, cVal] of Object.entries(roomState.chests ?? {})) {
        if (cVal && typeof cVal === 'object') {
          this.world.chests[ck] = cVal as ChestState;
        }
      }
      for (const [fk, fVal] of Object.entries(roomState.furnaces ?? {})) {
        if (fVal && typeof fVal === 'object') {
          this.world.furnaces[fk] = fVal as FurnaceState;
        }
      }
    } else {
      this.activeMapName = `Phòng ${roomCode}`;
      this.screenState = 'playing';
    }

    this.syncRoomPeers(roomState.peers ?? []);
    this.modal = null;
    this.clearInputs();
    this.focusCanvas();
    this.syncBodyState();
    this.showToast(
      isHost
        ? `Đã tạo phòng ${roomCode}! Chia sẻ mã hoặc link cho bạn bè cùng chơi.`
        : `Đã tham gia phòng ${roomCode}!`
    );
    this.emitSnapshot(true);
  }

  private applyRemoteTileSet(
    dim: DimensionId,
    tx: number,
    ty: number,
    block: number,
    chest?: unknown,
    furnace?: unknown
  ) {
    const targetDim = dim === 'nether' ? 'nether' : 'overworld';
    const targetWorld =
      targetDim === this.currentDimension
        ? this.world
        : targetDim === 'overworld'
          ? this.overworldCache?.world
          : this.netherCache?.world;
    const targetFluid =
      targetDim === this.currentDimension
        ? this.fluidLevel
        : targetDim === 'overworld'
          ? this.overworldCache?.fluidLevel
          : this.netherCache?.fluidLevel;

    if (!targetWorld) {
      if (targetDim === 'nether') {
        this.pendingNetherTileDeltas.set(`${tx},${ty}`, block);
      }
      return;
    }

    if (tx >= 0 && tx < targetWorld.width && ty >= 0 && ty < WORLD_H) {
      const idx = ty * targetWorld.width + tx;
      targetWorld.tiles[idx] = block;
      if (targetFluid) targetFluid[idx] = 0;
      const key = `${tx},${ty}`;
      if (chest && typeof chest === 'object') {
        targetWorld.chests[key] = chest as ChestState;
      } else if (block !== BlockId.CHEST) {
        delete targetWorld.chests[key];
      }
      if (furnace && typeof furnace === 'object') {
        targetWorld.furnaces[key] = furnace as FurnaceState;
      } else if (block !== BlockId.FURNACE) {
        delete targetWorld.furnaces[key];
      }
    }
  }

  private syncTileUpdate(
    tx: number,
    ty: number,
    block: BlockId,
    dim: DimensionId = this.currentDimension,
    extra?: { chest?: unknown; furnace?: unknown }
  ) {
    if (!this.mp.roomCode) return;
    this.mp.sendTileUpdate({
      dim,
      x: tx,
      y: ty,
      block,
      ...(extra ?? {}),
    });
  }

  respawnPlayer() {
    this.blurActive();
    // Always respawn in the Overworld at the nearest valid sleeping bed
    if (this.currentDimension !== 'overworld') {
      this.switchDimension('overworld', Math.round(this.player.spawnX), Math.round(this.player.spawnY), true);
    }
    const bedSpot = findNearestBedRespawn(
      this.player.x,
      this.player.y,
      this.player.spawnX,
      this.player.spawnY,
      this.world.width,
      WORLD_H,
      (x, y) => this.getBlockAt(x, y)
    );
    this.player.spawnX = bedSpot.x;
    this.player.spawnY = bedSpot.y;
    this.player.x = bedSpot.x;
    this.player.y = bedSpot.y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.hp = this.player.maxHp;
    this.player.hunger = this.player.maxHunger;
    this.player.thirst = this.player.maxThirst;
    this.player.dehydrationTimer = 0;
    this.player.oxygen = this.player.maxOxygen;
    this.player.invulnTimer = 2.0;
    this.player.fallStartY = null;
    this.player.isSprinting = false;
    this.player.leanAngle = 0;
    this.camX = this.player.x;
    this.camY = this.player.y - 2;
    this.modal = null;
    this.screenState = 'playing';
    this.clearInputs();
    this.focusCanvas();
    this.syncBodyState();
    this.showToast(
      bedSpot.foundBed ? 'Bạn đã hồi sinh tại nơi ngủ gần nhất!' : 'Bạn đã hồi sinh tại điểm xuất phát!'
    );
    this.emitSnapshot(true);
  }

  setMode(mode: GameMode) {
    this.mode = mode;
    if (mode === 'creative') {
      this.player.hp = this.player.maxHp;
      this.player.hunger = this.player.maxHunger;
      this.player.thirst = this.player.maxThirst;
      this.player.dehydrationTimer = 0;
      // Grant starter creative items if missing
      CREATIVE_STARTER_ITEMS.forEach((id) => {
        if (countItem(this.player.inventory, id) === 0) {
          addItemToInventory(this.player.inventory, id, ITEM_DEFS[id]?.maxStack === 1 ? 1 : 64);
        }
      });
      this.showToast('Đã bật chế độ Sáng tạo (2× Space để bay)');
    } else {
      this.player.isFlying = false;
      this.showToast('Đã bật chế độ Sinh tồn');
    }
    this.emitSnapshot(true);
  }

  togglePeaceful() {
    this.setPeaceful(!this.peaceful);
  }

  setPeaceful(next: boolean) {
    this.peaceful = next;
    if (next) {
      // Remove all hostile mobs & hostile projectiles immediately (Minecraft Peaceful rule)
      this.mobs = this.mobs.filter((m) => !m.hostile);
      for (const m of this.mobs) {
        if (m.angry) m.angry = false;
      }
      this.projectiles = this.projectiles.filter((p) => p.fromPlayer);
      if (this.player) {
        this.player.hunger = this.player.maxHunger;
        this.player.thirst = this.player.maxThirst;
        this.player.dehydrationTimer = 0;
      }
      this.showToast('Đã bật chế độ Bình yên (quái vật biến mất, không tụt đói).');
    } else {
      this.showToast('Đã tắt chế độ Bình yên (quái vật hoạt động bình thường).');
    }
    this.saveWorld(false);
    this.emitSnapshot(true);
  }

  togglePause() {
    if (this.modal) {
      this.modal = null;
      this.emitSnapshot(true);
      return;
    }
    if (this.screenState === 'playing') {
      this.screenState = 'paused';
      this.clearInputs();
      this.syncBodyState();
      this.emitSnapshot(true);
    } else if (this.screenState === 'paused') {
      this.screenState = 'playing';
      this.blurActive();
      this.clearInputs();
      this.focusCanvas();
      this.syncBodyState();
      this.emitSnapshot(true);
    }
  }

  goToTitle() {
    this.saveWorld(false);
    this.modal = null;
    this.screenState = 'title';
    this.clearInputs();
    this.syncBodyState();
    this.emitSnapshot(true);
  }

  selectSlot(idx: number) {
    if (idx >= 0 && idx < 9) {
      this.player.selectedSlot = idx;
      this.miningProgress = 0;
      this.eatProgress = 0;
      this.emitSnapshot(true);
    }
  }

  openInventory() {
    if (this.screenState !== 'playing') return;
    if (this.modal?.kind === 'inventory') {
      this.modal = null;
    } else {
      this.modal = { kind: 'inventory', nearTable: this.isNearBlock(BlockId.CRAFTING_TABLE, 4.2) };
      this.clearInputs();
    }
    this.emitSnapshot(true);
  }

  closeModal() {
    this.modal = null;
    this.blurActive();
    this.clearInputs();
    this.focusCanvas();
    this.emitSnapshot(true);
  }

  craft(recipeId: string) {
    const recipe = RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return;
    const nearTable =
      this.mode === 'creative' ||
      (this.modal?.kind === 'inventory' && this.modal.nearTable) ||
      this.isNearBlock(BlockId.CRAFTING_TABLE, 4.2);

    if (craftRecipe(this.player.inventory, recipe, nearTable)) {
      audio.craft();
      const name = ITEM_DEFS[recipe.output.id]?.name ?? recipe.output.id;
      this.showToast(`Đã chế tạo ${recipe.output.count}x ${name}`);
      this.emitSnapshot(true);
    }
  }

  equipOrMoveSlot(slotIndex: number) {
    const item = this.player.inventory[slotIndex];
    if (!item) return;
    const def = ITEM_DEFS[item.id];
    if (def?.armorSlot) {
      const slot = def.armorSlot;
      const prev = this.player.armor[slot];
      this.player.armor[slot] = { id: item.id, count: 1 };
      this.player.inventory[slotIndex] = prev;
      audio.uiClick();
      this.emitSnapshot(true);
      return;
    }
    // Quick-move seamlessly between backpack and hotbar (fills empty slot or stacks first!)
    const isHotbar = slotIndex < 9;
    const rangeStart = isHotbar ? 9 : 0;
    const rangeEnd = isHotbar ? 36 : 9;
    const maxStack = def?.maxStack ?? 64;
    // 1. Try merging into existing matching stack in target zone
    for (let i = rangeStart; i < rangeEnd; i++) {
      const dst = this.player.inventory[i];
      if (dst && dst.id === item.id && dst.count < maxStack) {
        const take = Math.min(item.count, maxStack - dst.count);
        dst.count += take;
        item.count -= take;
        if (item.count <= 0) {
          this.player.inventory[slotIndex] = null;
          audio.uiClick();
          this.emitSnapshot(true);
          return;
        }
      }
    }
    // 2. Try first empty slot in target zone
    for (let i = rangeStart; i < rangeEnd; i++) {
      if (!this.player.inventory[i]) {
        this.player.inventory[i] = item;
        this.player.inventory[slotIndex] = null;
        audio.uiClick();
        this.emitSnapshot(true);
        return;
      }
    }
    // 3. Fallback: swap with active hotbar slot when moving from backpack
    if (!isHotbar) {
      const target = this.player.selectedSlot;
      const temp = this.player.inventory[target];
      this.player.inventory[target] = item;
      this.player.inventory[slotIndex] = temp;
      audio.uiClick();
      this.emitSnapshot(true);
    }
  }

  /** Flexibly move, swap, merge/stack, or split-half between ANY two inventory/hotbar slots. */
  moveInventorySlot(fromIdx: number, toIdx: number, splitHalf = false) {
    if (fromIdx === toIdx) return;
    if (fromIdx < 0 || fromIdx >= 36 || toIdx < 0 || toIdx >= 36) return;
    const src = this.player.inventory[fromIdx];
    if (!src) return;
    const dst = this.player.inventory[toIdx];
    const maxStack = ITEM_DEFS[src.id]?.maxStack ?? 64;

    if (splitHalf && src.count > 1) {
      const moveCount = Math.ceil(src.count / 2);
      if (!dst) {
        this.player.inventory[toIdx] = { id: src.id, count: moveCount };
        src.count -= moveCount;
        audio.uiClick();
        this.emitSnapshot(true);
        return;
      }
      if (dst.id === src.id && dst.count < maxStack) {
        const take = Math.min(moveCount, maxStack - dst.count);
        dst.count += take;
        src.count -= take;
        if (src.count <= 0) this.player.inventory[fromIdx] = null;
        audio.uiClick();
        this.emitSnapshot(true);
        return;
      }
      return;
    }

    if (!dst) {
      this.player.inventory[toIdx] = src;
      this.player.inventory[fromIdx] = null;
    } else if (dst.id === src.id && dst.count < maxStack) {
      const take = Math.min(src.count, maxStack - dst.count);
      dst.count += take;
      src.count -= take;
      if (src.count <= 0) this.player.inventory[fromIdx] = null;
    } else {
      // Swap any two slots (hotbar <-> hotbar, backpack <-> backpack, hotbar <-> backpack)
      this.player.inventory[toIdx] = src;
      this.player.inventory[fromIdx] = dst;
    }
    audio.uiClick();
    this.emitSnapshot(true);
  }

  /** Compact, merge identical stacks, and neatly sort backpack slots (9..35). */
  sortInventoryBackpack() {
    const merged: { id: ItemStack['id']; count: number }[] = [];
    for (let i = 9; i < 36; i++) {
      const st = this.player.inventory[i];
      if (!st) continue;
      let rem = st.count;
      const maxStack = ITEM_DEFS[st.id]?.maxStack ?? 64;
      for (const m of merged) {
        if (m.id === st.id && m.count < maxStack) {
          const take = Math.min(rem, maxStack - m.count);
          m.count += take;
          rem -= take;
          if (rem <= 0) break;
        }
      }
      while (rem > 0) {
        const chunk = Math.min(rem, maxStack);
        merged.push({ id: st.id, count: chunk });
        rem -= chunk;
      }
    }
    merged.sort((a, b) => {
      const na = ITEM_DEFS[a.id]?.name ?? a.id;
      const nb = ITEM_DEFS[b.id]?.name ?? b.id;
      return na.localeCompare(nb, 'vi');
    });
    for (let i = 9; i < 36; i++) {
      this.player.inventory[i] = merged[i - 9] ?? null;
    }
    audio.uiClick();
    this.showToast('Đã sắp xếp ba lô!');
    this.emitSnapshot(true);
  }

  /** Drop one item or full stack from an inventory slot into the world. */
  dropInventorySlot(slotIdx: number, single = false) {
    const src = this.player.inventory[slotIdx];
    if (!src) return;
    const dropCount = single ? 1 : src.count;
    this.spawnDrop(this.player.x + this.player.facing * 0.65, this.player.y - 1.1, {
      id: src.id,
      count: dropCount,
    });
    src.count -= dropCount;
    if (src.count <= 0) this.player.inventory[slotIdx] = null;
    audio.uiClick();
    this.emitSnapshot(true);
  }

  unequipArmor(slot: ArmorSlot) {
    const eq = this.player.armor[slot];
    if (!eq) return;
    const rem = addItemToInventory(this.player.inventory, eq.id, 1);
    if (rem === 0) {
      this.player.armor[slot] = null;
      audio.uiClick();
      this.emitSnapshot(true);
    } else {
      this.showToast('Túi đồ đã đầy!');
    }
  }

  swapHotbarSlotWith(fromIdx: number, toIdx: number) {
    if (fromIdx === toIdx) return;
    const tmp = this.player.inventory[fromIdx];
    this.player.inventory[fromIdx] = this.player.inventory[toIdx];
    this.player.inventory[toIdx] = tmp;
    this.emitSnapshot(true);
  }

  transferFurnace(kind: 'input' | 'fuel' | 'take_output', itemIdx?: number) {
    if (this.modal?.kind !== 'furnace') return;
    const f = this.getOrCreateFurnace(this.modal.key);
    if (kind === 'take_output') {
      if (!f.output) return;
      const rem = addItemToInventory(this.player.inventory, f.output.id, f.output.count);
      if (rem === 0) f.output = null;
      else f.output.count = rem;
      audio.pickup();
    } else if (itemIdx !== undefined) {
      const src = this.player.inventory[itemIdx];
      if (!src) return;
      const cur = f[kind];
      if (!cur) {
        f[kind] = { ...src };
        this.player.inventory[itemIdx] = null;
      } else if (cur.id === src.id && cur.count < 64) {
        const take = Math.min(64 - cur.count, src.count);
        cur.count += take;
        src.count -= take;
        if (src.count <= 0) this.player.inventory[itemIdx] = null;
      } else {
        this.player.inventory[itemIdx] = cur;
        f[kind] = { ...src };
      }
      audio.uiClick();
    }
    if (this.mp.roomCode) {
      const [fxStr, fyStr] = this.modal.key.split(',');
      this.syncTileUpdate(Number(fxStr), Number(fyStr), BlockId.FURNACE, this.currentDimension, {
        furnace: f,
      });
    }
    this.emitSnapshot(true);
  }

  transferChest(direction: 'to_chest' | 'to_player', idx: number) {
    if (this.modal?.kind !== 'chest') return;
    const chest = this.world.chests[this.modal.key];
    if (!chest) return;
    if (direction === 'to_chest') {
      const item = this.player.inventory[idx];
      if (!item) return;
      const rem = addItemToInventory(chest.items, item.id, item.count);
      this.player.inventory[idx] = rem > 0 ? { id: item.id, count: rem } : null;
      audio.uiClick();
    } else {
      const item = chest.items[idx];
      if (!item) return;
      const rem = addItemToInventory(this.player.inventory, item.id, item.count);
      chest.items[idx] = rem > 0 ? { id: item.id, count: rem } : null;
      audio.pickup();
    }
    if (this.mp.roomCode) {
      const [cxStr, cyStr] = this.modal.key.split(',');
      this.syncTileUpdate(Number(cxStr), Number(cyStr), BlockId.CHEST, this.currentDimension, {
        chest,
      });
    }
    this.emitSnapshot(true);
  }

  tradeWithVillager(tradeId: string) {
    if (this.modal?.kind !== 'trade') return;
    const mobId = this.modal.mobId;
    const v = this.mobs.find((m) => m.id === mobId);
    if (!v || !v.trades) return;
    const trade = v.trades.find((t) => t.id === tradeId);
    if (!trade) return;
    if (executeTrade(this.player.inventory, trade)) {
      audio.trade();
      this.stats.tradesCompleted += 1;
      const recv = ITEM_DEFS[trade.receive.id]?.name ?? trade.receive.id;
      this.showToast(`Đã đổi lấy ${trade.receive.count}x ${recv}!`);
      this.spawnParticles(v.x, v.y - 1.4, '#46e679', 10, 4);
      this.emitSnapshot(true);
    } else {
      this.showToast('Không đủ vật phẩm hoặc túi đầy.');
    }
  }

  toggleCrawl(desired?: boolean) {
    if (this.screenState !== 'playing' || this.modal || this.player.sleeping) return;
    const next = desired !== undefined ? desired : !this.player.crawling;
    if (next) {
      if (!this.player.crawling) {
        this.player.crawling = true;
        this.player.h = PLAYER_CRAWL_HEIGHT;
        this.player.isSprinting = false;
        this.doubleTapSprint = false;
        this.player.squashX = 1.18;
        this.player.squashY = 0.72;
        this.emitSnapshot(true);
      }
    } else if (this.player.crawling) {
      const canStand = canStandUpFromCrawl({
        x: this.player.x,
        y: this.player.y,
        w: this.player.w,
        getBlock: (tx, ty) => this.getBlockAt(tx, ty),
      });
      if (!canStand) {
        this.showToast('Trần thấp, không thể đứng dậy!');
        return;
      }
      this.player.crawling = false;
      this.player.h = PLAYER_STAND_HEIGHT;
      this.player.squashX = 0.88;
      this.player.squashY = 1.14;
      this.emitSnapshot(true);
    }
  }

  setTouchControl(control: 'left' | 'right' | 'jump' | 'attack' | 'crawl', active: boolean) {
    if (control === 'left') this.touchLeft = active;
    if (control === 'right') this.touchRight = active;
    if (control === 'crawl') {
      this.toggleCrawl(active);
      return;
    }
    if (control === 'jump') {
      if (active && !this.touchJump) {
        this.handleJumpTap();
      }
      this.touchJump = active;
    }
    if (control === 'attack') {
      this.touchAttack = active;
      if (active) {
        this.usedKeyboardAim = true;
      }
    }
  }

  interactNearest() {
    if (this.screenState !== 'playing' || this.modal) return;
    const held = this.player.inventory[this.player.selectedSlot];

    // 1. Nearby villager (wake & trade) or animal interaction (shear sheep, milk cow, tame/sit pet)
    const v = this.getNearbyVillager(MAX_REACH);
    if (v) {
      if (v.sleeping) {
        v.sleeping = false;
        v.wakeTimer = 8;
        this.showToast(`Đã đánh thức ${v.villagerName ?? 'Dân làng'}!`);
      }
      this.modal = { kind: 'trade', mobId: v.id };
      this.clearInputs();
      this.emitSnapshot(true);
      return;
    }
    for (const m of this.mobs) {
      if (m.deadTimer > 0) continue;
      if (Math.hypot(m.x - this.player.x, m.y - this.player.y) > MAX_REACH) continue;
      if (this.tryInteractMob(m, held)) return;
    }

    // 2. Nearby interactive block (furnace, table, chest, bed, door, ripe wheat, bookshelf, tnt)
    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y - 0.8);
    let best: { x: number; y: number; dist: number; kind: string } | null = null;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const tx = px + dx;
        const ty = py + dy;
        if (!inBounds(tx, ty)) continue;
        const b = this.world.tiles[tileIndex(tx, ty)] as BlockId;
        const inter = BLOCK_DEFS[b]?.interactive;
        if (inter) {
          const d = Math.hypot(tx + 0.5 - this.player.x, ty + 0.5 - (this.player.y - 0.8));
          if (!best || d < best.dist) best = { x: tx, y: ty, dist: d, kind: inter };
        }
      }
    }
    if (best) {
      this.interactBlock(best.x, best.y);
      return;
    }

    // 3. Drink nearby water when thirsty
    const nearbyWater = this.findNearbyWaterTile();
    if (nearbyWater && this.player.thirst < this.player.maxThirst - 0.5) {
      if (this.tryDrinkWaterFrom(nearbyWater.x, nearbyWater.y, 7)) return;
    }

    // 4. Held utility items (compass, clock, bow)
    if (this.tryUseHeldUtility(held)) return;

    // 5. Separate Interact button never opens the backpack — guide user politely
    const heldDef = held ? ITEM_DEFS[held.id] : undefined;
    if (heldDef?.category === 'food') {
      this.showToast('Giữ màn hình / chuột trái khi cầm thực phẩm để ăn!');
    } else {
      this.showToast('Không có đồ vật, nước hoặc dân làng nào ở gần để tương tác.');
    }
    this.emitSnapshot(true);
  }

  private buildSaveObject(id: string, name: string): SerializedSave {
    const overworldData =
      this.currentDimension === 'overworld'
        ? {
            world: this.world,
            mobs: this.mobs,
          }
        : this.overworldCache ?? { world: this.world, mobs: this.mobs };

    const netherData =
      this.currentDimension === 'nether'
        ? {
            world: this.world,
            mobs: this.mobs,
          }
        : this.netherCache;

    return {
      version: 2,
      id,
      name,
      updatedAt: Date.now(),
      seed: overworldData.world.seed,
      width: overworldData.world.width,
      mode: this.mode,
      peaceful: this.peaceful,
      timeOfDay: this.timeOfDay,
      day: this.day,
      season: this.season,
      weather: this.weather,
      seasonTimer: this.seasonTimer,
      weatherTimer: this.weatherTimer,
      tilesRle: encodeRle(overworldData.world.tiles),
      wallsRle: encodeRle(overworldData.world.walls),
      biomes: overworldData.world.biomes,
      villageX: overworldData.world.villageX,
      villageY: overworldData.world.villageY,
      player: {
        x: this.player.x,
        y: this.player.y,
        hp: this.player.hp,
        hunger: this.player.hunger,
        thirst: this.player.thirst,
        oxygen: this.player.oxygen,
        spawnX: this.player.spawnX,
        spawnY: this.player.spawnY,
        selectedSlot: this.player.selectedSlot,
        inventory: this.player.inventory,
        armor: this.player.armor,
      },
      furnaces: overworldData.world.furnaces,
      chests: overworldData.world.chests,
      furnitureStates: overworldData.world.furnitureStates ?? {},
      villagePlan: overworldData.world.villagePlan ?? [],
      mobs: overworldData.mobs.filter((m) => m.deadTimer <= 0).slice(0, 60),
      stats: { ...this.stats },
      currentDimension: this.currentDimension,
      netherSave: netherData
        ? {
            width: netherData.world.width,
            tilesRle: encodeRle(netherData.world.tiles),
            wallsRle: encodeRle(netherData.world.walls),
            spawnX: netherData.world.spawnX,
            spawnY: netherData.world.spawnY,
            furnaces: netherData.world.furnaces,
            chests: netherData.world.chests,
            mobs: netherData.mobs.filter((m) => m.deadTimer <= 0).slice(0, 40),
          }
        : undefined,
    };
  }

  saveMapAs(rawName: string): boolean {
    const cleanName = rawName.trim().slice(0, 32) || this.activeMapName || `Bản đồ #${this.world.seed % 1000}`;
    const maps = this.getSavedMaps();
    // Unlimited map saves: reuse active id if same name, otherwise create a brand-new slot
    const existingByName = maps.find((m) => m.name.toLowerCase() === cleanName.toLowerCase());
    const id = existingByName ? existingByName.id : `map_${Date.now()}`;
    this.activeMapId = id;
    this.activeMapName = cleanName;
    return this.persistMapSlot(id, cleanName, true);
  }

  saveWorld(notify = true) {
    const id = this.activeMapId ?? `map_${Date.now()}`;
    this.activeMapId = id;
    this.persistMapSlot(id, this.activeMapName, notify);
  }

  private persistMapSlot(id: string, name: string, notify: boolean): boolean {
    try {
      const save = this.buildSaveObject(id, name);
      const meta: MapSaveMeta = {
        id,
        name,
        updatedAt: save.updatedAt ?? Date.now(),
        day: save.day,
        season: save.season ?? this.season,
        weather: save.weather ?? this.weather,
        mode: save.mode,
        seed: save.seed,
      };
      const maps = this.getSavedMaps().filter((m) => m.id !== id);
      maps.unshift(meta);
      const serialized = JSON.stringify(save);

      // Primary unlimited backend: IndexedDB stores arbitrarily many worlds
      void idbSaveMap(id, serialized);

      // Update unlimited lightweight metadata index in localStorage
      try {
        localStorage.setItem(MAPS_INDEX_KEY, JSON.stringify(maps));
      } catch {
        // ignore if storage completely restricted
      }

      // Cache recent payloads in localStorage for instant zero-latency synchronous loads
      try {
        localStorage.setItem(MAP_DATA_PREFIX + id, serialized);
        localStorage.setItem(SAVE_KEY, serialized);
      } catch {
        // LocalStorage ~5MB quota hit: keep oldest payloads in IndexedDB and evict cached localStorage copies cleanly
        try {
          for (let i = maps.length - 1; i >= 1; i--) {
            localStorage.removeItem(MAP_DATA_PREFIX + maps[i].id);
          }
          localStorage.setItem(MAP_DATA_PREFIX + id, serialized);
          localStorage.setItem(SAVE_KEY, serialized);
        } catch {
          // Safe fallback: IndexedDB holds the full save
        }
      }

      if (notify) {
        this.saveNotice = Date.now();
        this.showToast(`Đã lưu map "${name}"! (Không giới hạn)`);
        this.emitSnapshot(true);
      }
      return true;
    } catch {
      if (notify) this.showToast('Không thể lưu map.');
      return false;
    }
  }

  async loadMapById(id: string): Promise<boolean> {
    try {
      let raw: string | null = null;
      try {
        raw = localStorage.getItem(MAP_DATA_PREFIX + id);
      } catch {
        raw = null;
      }
      if (!raw) {
        raw = await idbLoadMap(id);
      }
      if (!raw) {
        this.showToast('Không tìm thấy dữ liệu bản đồ này.');
        return false;
      }
      const save = JSON.parse(raw) as SerializedSave;
      if (!save?.tilesRle) return false;
      this.applySave(save);
      this.activeMapId = save.id ?? id;
      this.activeMapName = save.name ?? `Thế giới #${save.seed % 1000}`;
      this.screenState = 'playing';
      this.modal = null;
      this.camX = this.player.x;
      this.camY = this.player.y - 2;
      this.clearInputs();
      this.syncBodyState();
      this.showToast(`Đã mở map "${this.activeMapName}" (Ngày ${this.day} · ${SEASON_LABELS[this.season]})`);
      this.emitSnapshot(true);
      return true;
    } catch {
      this.showToast('Không thể tải map này.');
      return false;
    }
  }

  deleteMap(id: string) {
    try {
      void idbDeleteMap(id);
      localStorage.removeItem(MAP_DATA_PREFIX + id);
      const next = this.getSavedMaps().filter((m) => m.id !== id);
      localStorage.setItem(MAPS_INDEX_KEY, JSON.stringify(next));
      if (next.length === 0) {
        localStorage.removeItem(SAVE_KEY);
      }
      if (this.activeMapId === id) this.activeMapId = null;
      this.showToast('Đã xóa bản đồ đã lưu.');
      this.emitSnapshot(true);
    } catch {
      this.showToast('Không thể xóa map.');
    }
  }

  exportCurrentMapJson() {
    try {
      const id = this.activeMapId ?? `map_${Date.now()}`;
      const save = this.buildSaveObject(id, this.activeMapName);
      const blob = new Blob([JSON.stringify(save)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${this.activeMapName.replace(/\s+/g, '_')}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      this.showToast(`Đã xuất file "${a.download}"!`);
      this.emitSnapshot(true);
    } catch {
      this.showToast('Không thể xuất file map.');
    }
  }

  importMapJson(rawText: string): boolean {
    try {
      const parsed = JSON.parse(rawText) as SerializedSave;
      if (!parsed?.tilesRle || !parsed?.player) {
        this.showToast('File map không hợp lệ.');
        return false;
      }
      const id = `map_import_${Date.now()}`;
      const name = (parsed.name || `Map nhập #${parsed.seed % 1000}`).slice(0, 32);
      this.applySave(parsed);
      this.activeMapId = id;
      this.activeMapName = name;
      this.persistMapSlot(id, name, false);
      this.screenState = 'playing';
      this.modal = null;
      this.syncBodyState();
      this.showToast(`Đã nhập và mở map "${name}"!`);
      this.emitSnapshot(true);
      return true;
    } catch {
      this.showToast('Không thể đọc file JSON map.');
      return false;
    }
  }

  private tryLoadSaveObject(): SerializedSave | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SerializedSave;
      if (parsed && (parsed.version === 1 || parsed.version === 2) && parsed.tilesRle) return parsed;
      return null;
    } catch {
      return null;
    }
  }

  private applySave(save: SerializedSave) {
    const saveW = save.width ?? WORLD_W;
    setActiveWorldWidth(saveW);
    const tiles = decodeRle(save.tilesRle, saveW * WORLD_H);
    const walls = decodeRle(save.wallsRle, saveW * WORLD_H);
    if (save.biomes && save.biomes.length !== saveW) {
      // Old smaller map save: regenerate cleanly with the same seed so expanded world dimensions stay valid
      this.initNewWorld(save.mode ?? 'survival', false, save.seed);
      this.day = save.day ?? 1;
      this.season = save.season ?? getSeasonForDay(this.day);
      this.weather = save.weather ?? 'clear';
      this.activeMapId = save.id ?? this.activeMapId;
      this.activeMapName = save.name ?? this.activeMapName;
      return;
    }
    this.fallingTrees = [];
    this.fluidLevel = new Uint8Array(saveW * WORLD_H);
    const overworldData: WorldData = {
      seed: save.seed,
      width: saveW,
      height: WORLD_H,
      tiles,
      walls,
      spawnX: save.player.spawnX,
      spawnY: save.player.spawnY,
      villageX: save.villageX,
      villageY: save.villageY,
      biomes: save.biomes,
      furnaces: save.furnaces ?? {},
      chests: save.chests ?? {},
      furnitureStates: save.furnitureStates ?? {},
      villagePlan: save.villagePlan ?? [],
    };
    const overworldMobs = this.peaceful ? (save.mobs ?? []).filter((m) => !m.hostile) : (save.mobs ?? []);

    this.netherCache = null;
    this.overworldCache = null;
    this.pendingNetherTileDeltas.clear();
    if (save.netherSave && save.netherSave.tilesRle) {
      const nw = save.netherSave.width ?? saveW;
      this.netherCache = {
        world: {
          seed: ((save.seed ^ 0x4e455448) >>> 0) || 1337,
          width: nw,
          height: WORLD_H,
          tiles: decodeRle(save.netherSave.tilesRle, nw * WORLD_H),
          walls: decodeRle(save.netherSave.wallsRle, nw * WORLD_H),
          spawnX: save.netherSave.spawnX,
          spawnY: save.netherSave.spawnY,
          villageX: save.netherSave.spawnX,
          villageY: save.netherSave.spawnY,
          biomes: new Array(nw).fill('badlands'),
          furnaces: save.netherSave.furnaces ?? {},
          chests: save.netherSave.chests ?? {},
        },
        mobs: this.peaceful ? (save.netherSave.mobs ?? []).filter((m) => !m.hostile) : (save.netherSave.mobs ?? []),
        drops: [],
        projectiles: [],
        fluidLevel: new Uint8Array(nw * WORLD_H),
        fallingTrees: [],
      };
    }

    this.currentDimension = save.currentDimension === 'nether' && this.netherCache ? 'nether' : 'overworld';
    if (this.currentDimension === 'nether' && this.netherCache) {
      this.overworldCache = {
        world: overworldData,
        mobs: overworldMobs,
        drops: [],
        projectiles: [],
        fluidLevel: new Uint8Array(saveW * WORLD_H),
        fallingTrees: [],
      };
      this.world = this.netherCache.world;
      this.mobs = this.netherCache.mobs;
      this.fluidLevel = this.netherCache.fluidLevel;
    } else {
      this.world = overworldData;
      this.mobs = overworldMobs;
      this.fluidLevel = new Uint8Array(saveW * WORLD_H);
    }
    setActiveWorldWidth(this.world.width);

    this.timeOfDay = save.timeOfDay;
    this.day = save.day;
    this.season = save.season ?? getSeasonForDay(save.day);
    this.weather = save.weather ?? 'clear';
    this.seasonTimer =
      typeof save.seasonTimer === 'number' && save.seasonTimer > 0 && save.seasonTimer <= SEASON_DURATION_SEC
        ? save.seasonTimer
        : SEASON_DURATION_SEC;
    this.weatherTimer =
      typeof save.weatherTimer === 'number' && save.weatherTimer > 0 && save.weatherTimer <= WEATHER_DURATION_SEC
        ? save.weatherTimer
        : WEATHER_DURATION_SEC;
    this.mode = save.mode;
    this.peaceful = Boolean(save.peaceful);
    this.activeMapId = save.id ?? this.activeMapId;
    this.activeMapName = save.name ?? this.activeMapName;
    this.stats = save.stats ?? { day: save.day, blocksMined: 0, oresMined: 0, mobsDefeated: 0, tradesCompleted: 0 };
    this.nextEntityId = this.mobs.reduce((mx, m) => Math.max(mx, m.id), 100) + 1;
    this.drops = [];
    this.projectiles = [];
    this.fallingTrees = [];
    this.mobVoiceCooldowns.clear();
    this.player = {
      x: save.player.x,
      y: save.player.y,
      vx: 0,
      vy: 0,
      w: 0.68,
      h: 1.78,
      facing: 1,
      onGround: false,
      inWater: false,
      inLava: false,
      onLadder: false,
      hp: Math.max(1, Math.min(20, save.player.hp || 20)),
      maxHp: 20,
      infiniteHp: false,
      hunger: save.player.hunger,
      maxHunger: 20,
      thirst: save.player.thirst ?? MAX_THIRST,
      maxThirst: MAX_THIRST,
      dehydrationTimer: 0,
      oxygen: save.player.oxygen,
      maxOxygen: 10,
      saturation: 4,
      walkCycle: 0,
      swingTimer: 0,
      swingDuration: 0.22,
      hitFlash: 0,
      invulnTimer: 0,
      fallStartY: null,
      coyoteTimer: 0,
      jumpBuffer: 0,
      squashX: 1,
      squashY: 1,
      spawnX: save.player.spawnX,
      spawnY: save.player.spawnY,
      inventory: save.player.inventory,
      armor: save.player.armor,
      selectedSlot: save.player.selectedSlot,
      isFlying: false,
      isSprinting: false,
      leanAngle: 0,
      headPitch: 0,
      sleeping: false,
      sitting: false,
      appearance: { ...this.appearance },
    };
    this.camX = this.player.x;
    this.camY = this.player.y - 2;
  }

  private getOrCreateFurnace(key: string): FurnaceState {
    if (!this.world.furnaces[key]) {
      this.world.furnaces[key] = {
        key,
        input: null,
        fuel: null,
        output: null,
        burnTime: 0,
        maxBurnTime: 1,
        cookProgress: 0,
        cookTime: 4,
      };
    }
    return this.world.furnaces[key];
  }

  private isNearBlock(blockId: BlockId, radius: number): boolean {
    const r = Math.ceil(radius);
    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y - 0.8);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const tx = px + dx;
        const ty = py + dy;
        if (inBounds(tx, ty) && this.world.tiles[tileIndex(tx, ty)] === blockId) {
          return true;
        }
      }
    }
    return false;
  }

  private getNearbyVillager(range: number): MobEntity | null {
    let best: MobEntity | null = null;
    let bestDist = range;
    for (const m of this.mobs) {
      if (m.kind !== 'villager' || m.deadTimer > 0) continue;
      const d = Math.hypot(m.x - this.player.x, m.y - this.player.y);
      if (d < bestDist) {
        bestDist = d;
        best = m;
      }
    }
    return best;
  }

  private screenToWorld(clientX: number, clientY: number): { wx: number; wy: number } {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const ox = rect.width / 2 - this.camX * TILE_SIZE;
    const oy = rect.height / 2 - this.camY * TILE_SIZE;
    return {
      wx: (sx - ox) / TILE_SIZE,
      wy: (sy - oy) / TILE_SIZE,
    };
  }

  private getTargetTile(): { x: number; y: number; inRange: boolean; inMineRange: boolean } | null {
    const worldPt = this.screenToWorld(this.mouseX, this.mouseY);
    const tx = Math.floor(worldPt.wx);
    const ty = Math.floor(worldPt.wy);
    if (!inBounds(tx, ty)) return null;
    const dist = Math.hypot(tx + 0.5 - this.player.x, ty + 0.5 - (this.player.y - 0.9));
    return {
      x: tx,
      y: ty,
      inRange: dist <= REACH_DIST,
      inMineRange: dist <= MINE_REACH_DIST,
    };
  }

  private interactBlock(tx: number, ty: number): boolean {
    if (!inBounds(tx, ty)) return false;
    const idx = tileIndex(tx, ty);
    const b = this.world.tiles[idx] as BlockId;
    const def = BLOCK_DEFS[b];
    if (!def?.interactive) return false;
    const key = `${tx},${ty}`;
    if (def.interactive === 'crafting_table') {
      audio.uiClick();
      this.modal = { kind: 'inventory', nearTable: true };
      this.clearInputs();
      this.emitSnapshot(true);
      return true;
    }
    if (def.interactive === 'furnace') {
      audio.uiClick();
      this.getOrCreateFurnace(key);
      this.modal = { kind: 'furnace', key };
      this.clearInputs();
      this.emitSnapshot(true);
      return true;
    }
    if (def.interactive === 'chest' || def.interactive === 'barrel') {
      audio.chestOpen();
      if (!this.world.chests[key]) {
        this.world.chests[key] = { key, items: new Array(18).fill(null) };
      }
      this.modal = { kind: 'chest', key };
      this.clearInputs();
      this.emitSnapshot(true);
      return true;
    }
    if (def.interactive === 'chair') {
      this.player.x = tx + 0.5;
      this.player.y = ty + 0.88;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.crawling = false;
      this.player.sleeping = false;
      this.player.sitting = true;
      this.player.h = PLAYER_STAND_HEIGHT;
      audio.uiClick();
      this.showToast('Đang ngồi nghỉ trên ghế! Di chuyển hoặc nhảy để đứng dậy.');
      this.emitSnapshot(true);
      return true;
    }
    if (def.interactive === 'jukebox') {
      const st = audio.getMusicState();
      if (!st.playing) {
        audio.playMusicDisc(st.discIndex, true);
      } else {
        audio.nextMusicDisc();
      }
      const nextSt = audio.getMusicState();
      const disc = MUSIC_DISCS[nextSt.discIndex] ?? MUSIC_DISCS[0];
      this.spawnParticles(tx + 0.5, ty + 0.1, disc.color, 9, 3.2);
      this.spawnFloatingText(tx + 0.5, ty - 0.1, `♪ ${disc.title}`, disc.color);
      this.showToast(`Máy phát nhạc: Đĩa ${nextSt.discIndex + 1} · ${disc.title}`);
      this.emitSnapshot(true);
      return true;
    }
    if (
      def.interactive === 'lantern' ||
      def.interactive === 'fireplace' ||
      def.interactive === 'flower_pot' ||
      def.interactive === 'painting' ||
      def.interactive === 'table'
    ) {
      if (!this.world.furnitureStates) this.world.furnitureStates = {};
      const curState = this.world.furnitureStates[key] ?? 0;
      const nextState = resolveNextFurnitureState(b, curState);
      this.world.furnitureStates[key] = nextState;
      audio.uiClick();
      if (def.interactive === 'lantern') {
        const lit = nextState === 0;
        this.spawnParticles(tx + 0.5, ty + 0.4, lit ? '#ffdb6e' : '#707580', 7, 2.4);
        this.showToast(lit ? 'Đã bật Đèn lồng ấm!' : 'Đã tắt Đèn lồng.');
      } else if (def.interactive === 'fireplace') {
        const lit = nextState === 0;
        this.spawnParticles(tx + 0.5, ty + 0.4, lit ? '#ff942e' : '#666b73', 9, 2.8);
        this.showToast(lit ? 'Đã nhóm lửa Lò sưởi!' : 'Đã tắt Lò sưởi.');
      } else if (def.interactive === 'flower_pot') {
        const flowerNames = ['Hoa hồng đỏ', 'Hướng dương', 'Hoa lan xanh', 'Tulip cam'];
        this.spawnParticles(tx + 0.5, ty + 0.3, '#ff94b8', 7, 2.4);
        this.showToast(`Chậu hoa: ${flowerNames[nextState] ?? 'Hoa xinh'}`);
      } else if (def.interactive === 'painting') {
        const artNames = ['Phong cảnh đồng xanh', 'Hoàng hôn núi tím', 'Chân dung Creeper', 'Đêm đầy sao'];
        this.spawnParticles(tx + 0.5, ty + 0.5, '#ffe082', 6, 2.2);
        this.showToast(`Đổi tranh: ${artNames[nextState] ?? 'Tranh nghệ thuật'}`);
      } else if (def.interactive === 'table') {
        const decorNames = ['Khăn trải gọn', 'Bộ tách trà ấm', 'Nến thơm dịu', 'Đĩa trái cây tươi'];
        this.spawnParticles(tx + 0.5, ty + 0.25, '#f2d085', 6, 2.2);
        this.showToast(`Trên bàn: ${decorNames[nextState] ?? 'Đồ trang trí'}`);
      }
      this.emitSnapshot(true);
      return true;
    }
    if (def.interactive === 'door') {
      const opening = b === BlockId.DOOR_CLOSED;
      const nextBlock = opening ? BlockId.DOOR_OPEN : BlockId.DOOR_CLOSED;
      this.world.tiles[idx] = nextBlock;
      this.syncTileUpdate(tx, ty, nextBlock);
      audio.door(opening);
      return true;
    }
    if (def.interactive === 'bed') {
      if (this.currentDimension === 'nether') {
        this.showToast('Không thể đặt điểm hồi sinh bằng giường ở Địa ngục!');
        return true;
      }
      this.player.spawnX = tx + 0.5;
      this.player.spawnY = ty + 1;
      const isNight = this.timeOfDay > 0.52 || this.timeOfDay < 0.04;
      if (isNight && !this.sleepTransition.active) {
        for (const m of this.mobs) {
          if (m.kind === 'villager' && m.bedX === tx && m.bedY === ty) {
            m.sleeping = false;
            m.wakeTimer = 10;
          }
        }
        this.player.x = tx + 0.5;
        this.player.y = ty + 1;
        this.player.vx = 0;
        this.player.vy = 0;
        this.player.facing = 1;
        this.player.sleeping = true;
        this.player.sitting = false;
        this.player.headPitch = 0;
        this.clearInputs();
        this.sleepTransition = {
          active: true,
          progress: 0,
          startTimeOfDay: this.timeOfDay,
          targetTimeOfDay: 0.08,
        };
        audio.sleep();
        this.showToast('Chúc ngủ ngon... Trời đang dần sáng!');
      } else if (!isNight) {
        this.showToast('Đã đặt điểm hồi sinh! (Ngủ được vào ban đêm)');
      }
      this.emitSnapshot(true);
      return true;
    }
    if (def.interactive === 'wheat_ripe') {
      this.world.tiles[idx] = BlockId.WHEAT_0;
      this.syncTileUpdate(tx, ty, BlockId.WHEAT_0);
      this.spawnDrop(tx + 0.5, ty + 0.35, { id: 'wheat', count: 2 });
      this.spawnDrop(tx + 0.5, ty + 0.35, { id: 'wheat_seeds', count: 1 });
      this.spawnParticles(tx + 0.5, ty + 0.5, '#ffe066', 8, 3.5);
      audio.blockBreak('leaves');
      this.emitSnapshot(true);
      return true;
    }
    if (def.interactive === 'harvest_food' && def.drop) {
      const count = def.dropCount ?? 2;
      const dropItem = ITEM_DEFS[def.drop];
      this.world.tiles[idx] = BlockId.AIR;
      this.fluidLevel[idx] = 0;
      this.syncTileUpdate(tx, ty, BlockId.AIR);
      if (canAddItem(this.player.inventory, def.drop, count)) {
        addItemToInventory(this.player.inventory, def.drop, count);
        audio.pickup();
      } else {
        this.spawnDrop(tx + 0.5, ty + 0.4, { id: def.drop, count });
      }
      const pCol =
        b === BlockId.BERRY_BUSH ? '#e6223c' :
        b === BlockId.CARROT_CROP ? '#eb7717' :
        b === BlockId.POTATO_CROP ? '#d4a359' : '#63b533';
      this.spawnParticles(tx + 0.5, ty + 0.5, pCol, 9, 3.6);
      audio.blockBreak('leaves');
      this.spawnFloatingText(tx + 0.5, ty + 0.1, `+${count} ${dropItem?.name ?? def.name}`, '#94f58e');
      this.player.swingTimer = this.player.swingDuration;
      this.emitSnapshot(true);
      return true;
    }
    if (def.interactive === 'bookshelf') {
      const tips = [
        'Sách cổ: Kim cương thường nằm ở tầng sâu hơn 84, cạnh dung nham.',
        'Sách cổ: Ngọc lục bảo trao đổi được đồ hiếm với dân làng!',
        'Sách cổ: Vào ban đêm, dân làng sẽ trở về giường trong làng để ngủ.',
        'Sách cổ: Dùng Đá lửa (đào sỏi) + Phôi sắt chế Bật lửa mở Cổng Địa ngục!',
        'Sách cổ: Dùng đồ ăn yêu thích cho 2 thú đã thuần hoá ăn để chúng đẻ con!',
      ];
      const pick = tips[(tx * 7 + ty * 13 + this.day) % tips.length];
      this.showToast(pick);
      this.emitSnapshot(true);
      return true;
    }
    if (def.interactive === 'tnt') {
      this.world.tiles[idx] = BlockId.AIR;
      this.syncTileUpdate(tx, ty, BlockId.AIR);
      audio.creeperHiss();
      this.explode(tx + 0.5, ty + 0.5, 3.8);
      this.showToast('BÙM! TNT đã phát nổ!');
      this.emitSnapshot(true);
      return true;
    }
    return false;
  }

  private findNearbyWaterTile(): { x: number; y: number } | null {
    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y - 0.5);
    let best: { x: number; y: number; dist: number } | null = null;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const tx = px + dx;
        const ty = py + dy;
        if (!inBounds(tx, ty)) continue;
        if (this.getBlockAt(tx, ty) === BlockId.WATER) {
          const d = Math.hypot(tx + 0.5 - this.player.x, ty + 0.5 - (this.player.y - 0.6));
          if (d <= 3.2 && (!best || d < best.dist)) {
            best = { x: tx, y: ty, dist: d };
          }
        }
      }
    }
    return best ? { x: best.x, y: best.y } : null;
  }

  private tryDrinkWaterFrom(tx: number, ty: number, sipAmount = 7): boolean {
    if (!inBounds(tx, ty) || this.getBlockAt(tx, ty) !== BlockId.WATER) return false;
    if (this.player.thirst >= this.player.maxThirst - 0.4) {
      this.showToast('Bạn đã uống đủ nước rồi!');
      this.emitSnapshot(true);
      return false;
    }
    const prevThirst = this.player.thirst;
    this.player.thirst = Math.min(this.player.maxThirst, this.player.thirst + sipAmount);
    this.player.dehydrationTimer = 0;
    this.aimPlayerToward(tx + 0.5, ty + 0.5);
    this.player.swingTimer = this.player.swingDuration;
    this.drinkVisualTimer = 0.85;
    audio.drinkWater();
    this.spawnParticles(this.player.x + this.player.facing * 0.3, this.player.y - 1.35, '#7de0ff', 7, 2.8);
    this.spawnParticles(tx + 0.5, ty + 0.25, '#a8ecff', 5, 2.4);
    const gained = Math.max(1, Math.round(this.player.thirst - prevThirst));
    this.spawnFloatingText(this.player.x, this.player.y - 2.15, `+${gained} Nước`, '#66dcff');
    this.emitSnapshot(true);
    return true;
  }

  private canEatFoodNow(): boolean {
    return (
      this.player.hunger < this.player.maxHunger ||
      this.player.hp < this.player.maxHp ||
      this.player.saturation < 8
    );
  }

  private tryEatHeld(): boolean {
    const held = this.player.inventory[this.player.selectedSlot];
    if (!held) return false;
    const def = ITEM_DEFS[held.id];
    if (def?.category !== 'food') return false;
    const hydrationGain =
      held.id === 'milk_bucket'
        ? 8
        : held.id === 'melon_slice'
          ? 4
          : held.id === 'apple' || held.id === 'sweet_berries'
            ? 2
            : 0;
    const canHydrate = hydrationGain > 0 && this.player.thirst < this.player.maxThirst - 0.5;
    if (!this.canEatFoodNow() && !canHydrate) {
      this.showToast('Bạn đang no căng bụng rồi!');
      this.emitSnapshot(true);
      return false;
    }
    const prevHp = this.player.hp;
    this.player.hunger = Math.min(this.player.maxHunger, this.player.hunger + (def.hunger ?? 3));
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + (def.heal ?? 1));
    this.player.saturation = Math.min(10, this.player.saturation + Math.max(1.5, (def.hunger ?? 3) * 0.5));
    if (hydrationGain > 0) {
      this.player.thirst = Math.min(this.player.maxThirst, this.player.thirst + hydrationGain);
      this.player.dehydrationTimer = 0;
    }
    const wasMilk = held.id === 'milk_bucket';
    if (this.mode === 'survival') {
      held.count -= 1;
      if (held.count <= 0) this.player.inventory[this.player.selectedSlot] = null;
      if (wasMilk) addItemToInventory(this.player.inventory, 'bucket', 1);
    }
    if (wasMilk) audio.drinkWater();
    else audio.eat();
    const gainedHp = Math.round(this.player.hp - prevHp);
    const label = gainedHp > 0 ? `+${gainedHp} HP` : hydrationGain > 0 ? `+${hydrationGain} Nước` : `Ăn ${def.name}!`;
    this.spawnFloatingText(this.player.x, this.player.y - 2.1, label, hydrationGain > 0 && gainedHp === 0 ? '#66dcff' : '#78f084');
    this.emitSnapshot(true);
    return true;
  }

  private tryShootBow(): boolean {
    const held = this.player.inventory[this.player.selectedSlot];
    if (!held || held.id !== 'bow') return false;
    if (this.mode === 'survival' && !consumeItem(this.player.inventory, 'arrow', 1)) {
      this.showToast('Hết mũi tên!');
      return true;
    }
    const worldPt = this.screenToWorld(this.mouseX, this.mouseY);
    const sx = this.player.x;
    const sy = this.player.y - 1.15;
    const dx = worldPt.wx - sx;
    const dy = worldPt.wy - sy;
    const len = Math.hypot(dx, dy) || 1;
    const speed = 18;
    this.projectiles.push({
      id: this.nextEntityId++,
      x: sx,
      y: sy,
      vx: (dx / len) * speed,
      vy: (dy / len) * speed - 1.6,
      fromPlayer: true,
      damage: 7,
      life: 3.5,
      angle: Math.atan2(dy, dx),
    });
    this.player.facing = dx >= 0 ? 1 : -1;
    this.player.swingTimer = this.player.swingDuration;
    audio.bowShoot();
    this.emitSnapshot(true);
    return true;
  }

  private tryInteractMob(m: MobEntity, held: ItemStack | null): boolean {
    if (m.kind === 'sheep' && held?.id === 'shears') {
      const woolCount = 1 + Math.floor(Math.random() * 2);
      this.spawnDrop(m.x, m.y - 0.7, { id: 'wool', count: woolCount });
      this.spawnParticles(m.x, m.y - 0.6, '#f5f2eb', 9, 4);
      this.player.swingTimer = this.player.swingDuration;
      audio.shear();
      this.showToast(`Đã cắt được ${woolCount} Len trắng từ Cừu!`);
      this.emitSnapshot(true);
      return true;
    }
    if ((m.kind === 'cow' || m.kind === 'mooshroom') && held?.id === 'bucket') {
      if (this.mode === 'survival') {
        held.count -= 1;
        if (held.count <= 0) this.player.inventory[this.player.selectedSlot] = null;
      }
      addItemToInventory(this.player.inventory, 'milk_bucket', 1);
      this.spawnParticles(m.x, m.y - 0.6, '#ffffff', 6, 3);
      this.player.swingTimer = this.player.swingDuration;
      audio.milkCow();
      this.showToast('Đã vắt được 1 Xô sữa tươi!');
      this.emitSnapshot(true);
      return true;
    }
    // Tameable animals require their species' favorite food to tame
    if (isTameableAnimal(m.kind)) {
      const tameCfg = TAME_CONFIG[m.kind];
      if (!m.tamed) {
        if (!held || !canTameMobWithItem(m.kind, held.id)) {
          const favNames = (tameCfg?.items ?? [])
            .slice(0, 2)
            .map((id) => ITEM_DEFS[id]?.name ?? id)
            .join(' hoặc ');
          this.showToast(`Cầm ${favNames || 'thức ăn yêu thích'} để thuần hoá ${getMobDisplayName(m.kind)}!`);
          return true;
        }
        if (this.mode === 'survival') {
          held.count -= 1;
          if (held.count <= 0) this.player.inventory[this.player.selectedSlot] = null;
        }
        m.tameItem = held.id;
        m.tamed = true;
        m.sitting = false;
        m.angry = false;
        m.fleeTimer = 0;
        m.targetMobId = null;
        m.homeX = this.player.x;
        this.spawnParticles(m.x, m.y - m.h * 0.85, '#ff4d79', 10, 3.6);
        this.spawnFloatingText(m.x, m.y - m.h - 0.35, `Đã thuần hoá!`, '#ff9ebb');
        this.player.swingTimer = this.player.swingDuration;
        const spTame = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 16);
        audio.mobVoice(m.kind, 'ambient', spTame.pan, Math.max(0.45, spTame.volume));
        this.showToast(`Đã thuần hoá ${getMobDisplayName(m.kind)}! Vật nuôi sẽ bảo vệ bạn.`);
        this.emitSnapshot(true);
        return true;
      }
      // Heal tamed pet OR put healthy adult into Love Mode for breeding!
      if (held && canTameMobWithItem(m.kind, held.id)) {
        if (m.hp < m.maxHp) {
          const healGain = Math.max(4, Math.ceil(m.maxHp * 0.35));
          const actualGain = Math.min(m.maxHp - m.hp, healGain);
          m.hp = Math.min(m.maxHp, m.hp + healGain);
          if (this.mode === 'survival') {
            held.count -= 1;
            if (held.count <= 0) this.player.inventory[this.player.selectedSlot] = null;
          }
          this.spawnParticles(m.x, m.y - m.h * 0.8, '#ff6b9d', 9, 3.5);
          this.spawnFloatingText(m.x, m.y - m.h - 0.35, `+${Math.round(actualGain)} HP`, '#78f084');
          this.player.swingTimer = this.player.swingDuration;
          audio.eat();
          const spHeal = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 16);
          audio.mobVoice(m.kind, 'ambient', spHeal.pan, Math.max(0.4, spHeal.volume));
          this.showToast(`Đã hồi ${Math.round(actualGain)} HP cho ${getMobDisplayName(m.kind)}!`);
          this.emitSnapshot(true);
          return true;
        }
        if (canEnterLoveMode(m)) {
          if (this.mode === 'survival') {
            held.count -= 1;
            if (held.count <= 0) this.player.inventory[this.player.selectedSlot] = null;
          }
          m.loveTimer = BREED_LOVE_DURATION_SEC;
          m.sitting = false;
          this.spawnParticles(m.x, m.y - m.h * 0.85, '#ff4d79', 11, 3.8);
          this.spawnFloatingText(m.x, m.y - m.h - 0.35, '♥ Yêu thương!', '#ff7aa8');
          this.player.swingTimer = this.player.swingDuration;
          audio.eat();
          const spLove = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 16);
          audio.mobVoice(m.kind, 'ambient', spLove.pan, Math.max(0.4, spLove.volume));
          this.showToast(`${getMobDisplayName(m.kind)} đang tìm bạn đời đồng loại để sinh con!`);
          this.emitSnapshot(true);
          return true;
        }
        if ((m.breedCooldown ?? 0) > 0 && !m.isBaby) {
          this.showToast(`${getMobDisplayName(m.kind)} cần nghỉ ${Math.ceil(m.breedCooldown!)} giây trước khi sinh thêm.`);
          return true;
        }
      }
      m.sitting = !m.sitting;
      this.spawnParticles(m.x, m.y - m.h * 0.7, m.sitting ? '#ffd93d' : '#78f084', 6, 2.5);
      this.player.swingTimer = this.player.swingDuration;
      this.showToast(
        m.sitting
          ? `${getMobDisplayName(m.kind)} đang ngồi chờ.`
          : `${getMobDisplayName(m.kind)} đang đi theo bạn!`
      );
      this.emitSnapshot(true);
      return true;
    }
    if (m.kind === 'villager') {
      if (m.sleeping) {
        m.sleeping = false;
        m.wakeTimer = 8;
      }
      const goHome = isVillagerGoHomeTime(this.timeOfDay);
      const dlg = pickVillagerDialogue({
        audience: 'player',
        profession: m.profession,
        isNight: goHome,
        weather: this.weather,
        seedIndex: m.id + this.day + Math.floor(this.elapsed),
      });
      m.chatBubble = dlg.text;
      m.chatTimer = 3.2;
      m.chatCooldown = 10;
      const sp = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 18);
      audio.mobVoice('villager', 'ambient', sp.pan, Math.max(0.5, sp.volume));
      this.modal = { kind: 'trade', mobId: m.id };
      this.clearInputs();
      this.emitSnapshot(true);
      return true;
    }
    return false;
  }

  private tryUseHeldUtility(held: ItemStack | null): boolean {
    if (held?.id === 'compass') {
      const dx = Math.round(this.world.villageX - this.player.x);
      const dirText = Math.abs(dx) < 6 ? 'ngay gần bạn!' : dx > 0 ? `cách ${dx}m về phía Đông →` : `cách ${Math.abs(dx)}m về phía Tây ←`;
      this.showToast(`La bàn: Làng ở ${dirText}`);
      this.emitSnapshot(true);
      return true;
    }
    if (held?.id === 'clock') {
      const hour = Math.floor(((this.timeOfDay * 24) + 6) % 24);
      const phase = this.timeOfDay > 0.52 || this.timeOfDay < 0.04 ? 'Ban đêm' : 'Ban ngày';
      this.showToast(`Đồng hồ: ${String(hour).padStart(2, '0')}:00 (${phase}) · Ngày ${this.day} · Mùa ${SEASON_LABELS[this.season]}`);
      this.emitSnapshot(true);
      return true;
    }
    if (held?.id === 'bow') {
      return this.tryShootBow();
    }
    return false;
  }

  private isSeedOrCropBlock(blockId?: BlockId): boolean {
    return (
      blockId === BlockId.WHEAT_0 ||
      blockId === BlockId.CARROT_CROP ||
      blockId === BlockId.POTATO_CROP ||
      blockId === BlockId.MELON_STEM ||
      blockId === BlockId.BERRY_BUSH ||
      blockId === BlockId.SAPLING
    );
  }

  private isPlantableSoil(blockId: BlockId): boolean {
    return (
      blockId === BlockId.FARMLAND ||
      blockId === BlockId.GRASS ||
      blockId === BlockId.DIRT ||
      blockId === BlockId.SNOW_GRASS ||
      blockId === BlockId.MYCELIUM ||
      blockId === BlockId.PODZOL ||
      blockId === BlockId.MUD
    );
  }

  private getTreeStyleForBiome(biome: BiomeType): 'oak' | 'birch' | 'spruce' | 'acacia' | 'jungle' | 'cherry' | 'dark_oak' | 'mangrove' {
    if (biome === 'cherry_grove') return 'cherry';
    if (biome === 'dark_forest') return 'dark_oak';
    if (biome === 'mangrove_swamp' || biome === 'swamp') return 'mangrove';
    if (biome === 'birch_forest' || biome === 'flower_forest') return 'birch';
    if (biome === 'taiga' || biome === 'old_growth_taiga' || biome === 'mountains' || biome === 'snowy_plains' || biome === 'ice_spikes') return 'spruce';
    if (biome === 'savanna') return 'acacia';
    if (biome === 'jungle' || biome === 'bamboo_jungle') return 'jungle';
    return 'oak';
  }

  private tryPlaceBlockAt(tx: number, ty: number): boolean {
    if (!inBounds(tx, ty)) return false;
    const held = this.player.inventory[this.player.selectedSlot];
    const heldDef = held ? ITEM_DEFS[held.id] : undefined;
    if (!held || heldDef?.blockId === undefined) return false;

    let placeX = tx;
    let placeY = ty;
    let idx = tileIndex(placeX, placeY);
    let cur = this.world.tiles[idx] as BlockId;

    // Allow clicking directly on a soil block while holding seeds/saplings/crops to plant above it
    if (
      this.isSeedOrCropBlock(heldDef.blockId) &&
      this.isPlantableSoil(cur) &&
      inBounds(tx, ty - 1)
    ) {
      const above = this.world.tiles[tileIndex(tx, ty - 1)] as BlockId;
      if (above === BlockId.AIR || BLOCK_DEFS[above]?.replaceable) {
        placeY = ty - 1;
        idx = tileIndex(placeX, placeY);
        cur = above;
      }
    }

    // Enforce maximum 4-block placement distance from player
    if (!isWithinPlacementReach(this.player.x, this.player.y, placeX, placeY, MAX_PLACE_REACH)) {
      this.showToast('Chỉ đặt đồ cách tối đa 4 khối!');
      return false;
    }

    if (cur !== BlockId.AIR && !BLOCK_DEFS[cur]?.replaceable) return false;

    // Avoid suffocating player inside solid block
    const pOverlap =
      BLOCK_DEFS[heldDef.blockId].solid &&
      placeX + 1 > this.player.x - this.player.w / 2 &&
      placeX < this.player.x + this.player.w / 2 &&
      placeY + 1 > this.player.y - this.player.h &&
      placeY < this.player.y;
    if (pOverlap) return false;

    // Special planting rule for wheat, carrots, potatoes, melons, berry bushes & saplings
    if (this.isSeedOrCropBlock(heldDef.blockId)) {
      const below = inBounds(placeX, placeY + 1)
        ? (this.world.tiles[tileIndex(placeX, placeY + 1)] as BlockId)
        : BlockId.AIR;
      if (!this.isPlantableSoil(below)) {
        this.showToast('Cần trồng hạt giống và cây con trên đất!');
        return false;
      }
      if (
        (heldDef.blockId === BlockId.WHEAT_0 ||
          heldDef.blockId === BlockId.CARROT_CROP ||
          heldDef.blockId === BlockId.POTATO_CROP ||
          heldDef.blockId === BlockId.MELON_STEM) &&
        (below === BlockId.GRASS || below === BlockId.DIRT || below === BlockId.SNOW_GRASS || below === BlockId.PODZOL)
      ) {
        this.world.tiles[tileIndex(placeX, placeY + 1)] = BlockId.FARMLAND;
        this.syncTileUpdate(placeX, placeY + 1, BlockId.FARMLAND);
      }
    }

    this.world.tiles[idx] = heldDef.blockId;
    this.fluidLevel[idx] = 0;
    if (heldDef.blockId === BlockId.CHEST) {
      this.world.chests[`${placeX},${placeY}`] = {
        key: `${placeX},${placeY}`,
        items: new Array(18).fill(null),
      };
      this.syncTileUpdate(placeX, placeY, heldDef.blockId, this.currentDimension, {
        chest: this.world.chests[`${placeX},${placeY}`],
      });
    } else {
      this.syncTileUpdate(placeX, placeY, heldDef.blockId);
    }
    if (this.mode === 'survival') {
      held.count -= 1;
      if (held.count <= 0) this.player.inventory[this.player.selectedSlot] = null;
    }
    this.aimPlayerToward(placeX + 0.5, placeY + 0.5);
    this.player.swingTimer = this.player.swingDuration;
    this.spawnParticles(placeX + 0.5, placeY + 0.5, this.isSeedOrCropBlock(heldDef.blockId) ? '#7dd457' : '#d6c39c', 6, 3);
    if (this.isSeedOrCropBlock(heldDef.blockId)) {
      this.spawnFloatingText(placeX + 0.5, placeY + 0.15, 'Đã trồng!', '#98f58e');
    }
    this.emitSnapshot(true);
    return true;
  }

  private tryUseFlintAndSteel(tx: number, ty: number): boolean {
    if (!inBounds(tx, ty)) return false;
    if (!isWithinPlacementReach(this.player.x, this.player.y, tx, ty, MAX_PLACE_REACH)) {
      this.showToast('Chỉ thắp lửa trong phạm vi 4 khối!');
      return true;
    }
    const res = tryIgniteNetherPortal(
      tx,
      ty,
      this.world.width,
      WORLD_H,
      (x, y) => this.getBlockAt(x, y),
      (x, y, b) => {
        if (!inBounds(x, y)) return;
        const idx = tileIndex(x, y);
        this.world.tiles[idx] = b;
        this.fluidLevel[idx] = 0;
        this.syncTileUpdate(x, y, b);
      }
    );
    this.aimPlayerToward(tx + 0.5, ty + 0.5);
    this.player.swingTimer = this.player.swingDuration;
    audio.flintIgnite();
    if (res.ignited) {
      for (const cell of res.portalTiles) {
        this.spawnParticles(cell.x + 0.5, cell.y + 0.5, '#c77dff', 4, 3.4);
      }
      this.spawnParticles(tx + 0.5, ty + 0.5, '#ff9f38', 10, 4.2);
      this.showToast('Cánh cổng Địa ngục đã được thắp sáng!');
      this.emitSnapshot(true);
    } else {
      this.spawnParticles(tx + 0.5, ty + 0.5, '#ffb84d', 6, 3.0);
      this.showToast('Cần khung Hắc diện thạch kín tối thiểu 2×3 ô để mở Cổng Địa ngục!');
    }
    return true;
  }

  private handleRightAction() {
    const worldPt = this.screenToWorld(this.mouseX, this.mouseY);
    const held = this.player.inventory[this.player.selectedSlot];

    // 1. Interact with nearby mobs (shears on sheep, bucket on cow, trade with villager)
    for (const m of this.mobs) {
      if (m.deadTimer > 0) continue;
      const distPlayer = Math.hypot(m.x - this.player.x, m.y - this.player.y);
      if (distPlayer > MAX_REACH) continue;
      const nearCursor =
        !this.usedKeyboardAim &&
        Math.abs(worldPt.wx - m.x) < 0.85 &&
        worldPt.wy >= m.y - m.h - 0.15 &&
        worldPt.wy <= m.y + 0.15;
      const nearFront = this.usedKeyboardAim && distPlayer <= MAX_REACH && (m.x - this.player.x) * this.player.facing >= -0.3;

      if ((nearCursor || nearFront) && this.tryInteractMob(m, held)) {
        return;
      }
    }

    // 2. Utility held items (compass, clock, bow)
    if (this.tryUseHeldUtility(held)) return;

    const target = this.getTargetTile();
    if (target && target.inRange) {
      const idx = tileIndex(target.x, target.y);
      const cur = this.world.tiles[idx] as BlockId;
      const heldDef = held ? ITEM_DEFS[held.id] : undefined;

      // 3. Flint & Steel ignites Obsidian / Crying Obsidian Nether Portal frames
      if (held?.id === 'flint_and_steel') {
        if (this.tryUseFlintAndSteel(target.x, target.y)) return;
      }

      // 3a. Hoe tills grass/dirt/podzol into farmland
      if (
        heldDef?.toolKind === 'hoe' &&
        (cur === BlockId.GRASS || cur === BlockId.DIRT || cur === BlockId.SNOW_GRASS || cur === BlockId.PODZOL)
      ) {
        this.world.tiles[idx] = BlockId.FARMLAND;
        this.syncTileUpdate(target.x, target.y, BlockId.FARMLAND);
        this.player.swingTimer = this.player.swingDuration;
        this.spawnParticles(target.x + 0.5, target.y + 0.3, '#6e4926', 6, 3);
        this.emitSnapshot(true);
        return;
      }

      // 3b. Bone meal instantly grows wheat, melon stems or saplings
      if (held?.id === 'bone_meal') {
        if (cur === BlockId.WHEAT_0 || cur === BlockId.WHEAT_1 || cur === BlockId.WHEAT_2) {
          this.world.tiles[idx] = BlockId.WHEAT_3;
          this.syncTileUpdate(target.x, target.y, BlockId.WHEAT_3);
          if (this.mode === 'survival') {
            held.count -= 1;
            if (held.count <= 0) this.player.inventory[this.player.selectedSlot] = null;
          }
          this.spawnParticles(target.x + 0.5, target.y + 0.5, '#78f084', 10, 4);
          this.player.swingTimer = this.player.swingDuration;
          this.showToast('Lúa mì đã chín vàng!');
          this.emitSnapshot(true);
          return;
        }
        if (cur === BlockId.MELON_STEM) {
          this.world.tiles[idx] = BlockId.MELON_BLOCK;
          this.syncTileUpdate(target.x, target.y, BlockId.MELON_BLOCK);
          if (this.mode === 'survival') {
            held.count -= 1;
            if (held.count <= 0) this.player.inventory[this.player.selectedSlot] = null;
          }
          this.spawnParticles(target.x + 0.5, target.y + 0.5, '#78f084', 10, 4);
          this.player.swingTimer = this.player.swingDuration;
          this.showToast('Dưa hấu đã chín lớn!');
          this.emitSnapshot(true);
          return;
        }
        if (cur === BlockId.SAPLING) {
          this.world.tiles[idx] = BlockId.AIR;
          this.syncTileUpdate(target.x, target.y, BlockId.AIR);
          const b = this.world.biomes[target.x] ?? 'plains';
          placeTree(this.world.tiles, target.x, target.y, 5 + Math.floor(Math.random() * 2), this.getTreeStyleForBiome(b));
          if (this.mode === 'survival') {
            held.count -= 1;
            if (held.count <= 0) this.player.inventory[this.player.selectedSlot] = null;
          }
          this.spawnParticles(target.x + 0.5, target.y + 0.5, '#78f084', 12, 4.5);
          this.player.swingTimer = this.player.swingDuration;
          this.showToast('Cây non đã mọc lớn!');
          this.emitSnapshot(true);
          return;
        }
      }

      // 3c. Interactive block (table/furnace/chest/door/bed/wheat_ripe/harvest_food/bookshelf/tnt)
      if (this.interactBlock(target.x, target.y)) return;

      // 3d. Right-click directly on water to drink when thirsty (unless holding a placeable block)
      if (cur === BlockId.WATER && heldDef?.blockId === undefined && this.player.thirst < this.player.maxThirst - 0.4) {
        if (this.tryDrinkWaterFrom(target.x, target.y, 7)) return;
      }

      // 4. Flexible 360° block placement (plantable seeds/crops on soil first; other food eats smoothly!)
      const heldIsPlantableFoodOnSoil =
        heldDef?.category === 'food' &&
        this.isSeedOrCropBlock(heldDef.blockId) &&
        ((this.isPlantableSoil(cur) &&
          inBounds(target.x, target.y - 1) &&
          (this.world.tiles[tileIndex(target.x, target.y - 1)] === BlockId.AIR ||
            BLOCK_DEFS[this.world.tiles[tileIndex(target.x, target.y - 1)] as BlockId]?.replaceable)) ||
          ((cur === BlockId.AIR || BLOCK_DEFS[cur]?.replaceable) &&
            inBounds(target.x, target.y + 1) &&
            this.isPlantableSoil(this.world.tiles[tileIndex(target.x, target.y + 1)] as BlockId)));
      if (heldDef?.category === 'food' && !heldIsPlantableFoodOnSoil) {
        if (this.tryEatHeld()) return;
      }
      if (this.tryPlaceBlockAt(target.x, target.y)) return;
    }

    // 5. Fallback: Eat held food cleanly on right-click / interact!
    const heldDef = held ? ITEM_DEFS[held.id] : undefined;
    if (heldDef?.category === 'food') {
      this.tryEatHeld();
    }
  }

  private tryMeleeAttack(useFrontAim = false): boolean {
    if (this.player.swingTimer > 0.08) return false;
    const worldPt = this.screenToWorld(this.mouseX, this.mouseY);
    const heldId = this.player.inventory[this.player.selectedSlot]?.id ?? null;
    const dmg = getWeaponDamage(heldId);

    for (const m of this.mobs) {
      if (m.deadTimer > 0) continue;
      const distPlayer = Math.hypot(m.x - this.player.x, m.y - m.h / 2 - (this.player.y - 0.9));
      if (distPlayer > MAX_REACH) continue;

      const inFront = (m.x - this.player.x) * this.player.facing >= -0.4 && distPlayer <= MAX_REACH;
      const distMouse = Math.hypot(worldPt.wx - m.x, worldPt.wy - (m.y - m.h / 2));
      if ((useFrontAim && inFront) || (!useFrontAim && distMouse <= 1.75)) {
        const dir = m.x >= this.player.x ? 1 : -1;
        this.damageMob(m, dmg, dir, true);
        this.aimPlayerToward(m.x, m.y - m.h * 0.5);
        this.player.swingTimer = this.player.swingDuration;
        this.lastHitId = m.id;
        return true;
      }
    }
    return false;
  }

  private damageMob(m: MobEntity, dmg: number, dir: number, byPlayer: boolean, attackerMobId?: number) {
    m.hp -= dmg;
    m.hitFlash = 0.14;
    const stun = computeLightStunParams(m.kind);
    m.vx = dir * stun.kbSpeed;
    m.vy = stun.vyPop;
    m.knockbackTimer = stun.stunDuration;
    m.stunTimer = stun.stunDuration;
    m.squashX = 1.16;
    m.squashY = 0.86;
    if (m.neutral && !m.tamed && m.kind !== 'iron_golem') m.angry = true;
    // Mob-vs-mob retaliation: if hurt by another mob, turn around and fight back!
    if (attackerMobId !== undefined && attackerMobId !== m.id && m.hp > 0) {
      m.targetMobId = attackerMobId;
      m.retaliateTimer = 14;
      if (m.kind !== 'iron_golem') m.angry = true;
      m.sleeping = false;
      m.fleeTimer = 0;
    }
    if (byPlayer && m.kind === 'villager') {
      m.sleeping = false;
      m.wakeTimer = 10;
      m.fleeTimer = 3.5;
    }
    // Pack vs. solitary animal retaliation when attacked by the player
    if (byPlayer && !m.tamed && isTameableAnimal(m.kind)) {
      const beh = ANIMAL_BEHAVIOR_CONFIG[m.kind];
      if (beh?.retaliates) {
        const alertIds = new Set(getPackAlertMobIds(m, this.mobs));
        for (const other of this.mobs) {
          if (alertIds.has(other.id)) {
            other.angry = true;
            other.fleeTimer = 0;
          }
        }
        if (m.hp > 0) {
          if (beh.pack && alertIds.size > 1) {
            this.showToast(`Đàn ${getMobDisplayName(m.kind)} nổi giận tấn công bạn!`);
          } else {
            this.showToast(`${getMobDisplayName(m.kind)} quay lại tấn công bạn!`);
          }
        }
      } else {
        m.fleeTimer = 2.6;
        m.aiDir = dir > 0 ? 1 : -1;
      }
    }
    audio.hitMob();
    const sp = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 20);
    audio.mobVoice(m.kind, m.hp <= 0 ? 'death' : 'hurt', sp.pan, Math.max(0.45, sp.volume));
    this.spawnFloatingText(m.x, m.y - m.h - 0.2, `-${dmg}`, byPlayer ? '#ffe169' : '#ff8c66');
    this.spawnParticles(m.x, m.y - m.h * 0.5, '#d94c3d', 6, 3.8);
    this.hitstopTimer = m.hp <= 0 ? 0.04 : 0.018;
    this.trauma = Math.min(1, this.trauma + (m.hp <= 0 ? 0.22 : 0.08));

    if (m.hp <= 0) {
      m.deadTimer = 0.42;
      this.stats.mobsDefeated += 1;
      this.dropMobLoot(m);
    }
  }

  private dropMobLoot(m: MobEntity) {
    const drop = (id: string, count: number) => {
      if (count > 0) this.spawnDrop(m.x, m.y - 0.6, { id, count });
    };
    switch (m.kind) {
      case 'cow':
        drop('raw_beef', 1 + Math.floor(Math.random() * 2));
        drop('leather', 1 + Math.floor(Math.random() * 2));
        break;
      case 'pig':
        drop('raw_pork', 1 + Math.floor(Math.random() * 2));
        break;
      case 'sheep':
        drop('wool', 1 + Math.floor(Math.random() * 2));
        drop('raw_pork', 1);
        break;
      case 'chicken':
        drop('raw_chicken', 1);
        drop('feather', 1 + Math.floor(Math.random() * 2));
        break;
      case 'wolf':
        drop('leather', 1);
        if (Math.random() < 0.4) drop('bone', 1);
        break;
      case 'fox':
        drop('leather', 1);
        if (Math.random() < 0.5) drop('sweet_berries', 1 + Math.floor(Math.random() * 2));
        break;
      case 'ocelot':
        drop('string', 1);
        if (Math.random() < 0.45) drop('feather', 1);
        break;
      case 'rabbit':
        drop('raw_chicken', 1);
        drop('leather', 1);
        if (Math.random() < 0.35) drop('carrot', 1);
        break;
      case 'panda':
        drop('bamboo', 1 + Math.floor(Math.random() * 2));
        break;
      case 'polar_bear':
        drop('raw_beef', 1 + Math.floor(Math.random() * 2));
        drop('leather', 1);
        break;
      case 'camel':
        drop('leather', 2);
        break;
      case 'frog':
        drop('wheat_seeds', 1);
        break;
      case 'horse':
      case 'donkey':
        drop('leather', 1 + Math.floor(Math.random() * 2));
        break;
      case 'llama':
        drop('leather', 1);
        drop('wool', 1);
        break;
      case 'goat':
        drop('wool', 1);
        break;
      case 'cat':
        drop('string', 1 + Math.floor(Math.random() * 2));
        break;
      case 'mooshroom':
        drop('raw_beef', 1 + Math.floor(Math.random() * 2));
        drop('leather', 1);
        break;
      case 'parrot':
        drop('feather', 2 + Math.floor(Math.random() * 2));
        break;
      case 'bee':
        drop('flower_yellow', 1);
        break;
      case 'turtle':
        drop('wheat_seeds', 1);
        break;
      case 'dolphin':
      case 'axolotl':
        drop('raw_chicken', 1);
        break;
      case 'bat':
        drop('leather', 1);
        break;
      case 'zombie':
        drop('rotten_flesh', 1 + Math.floor(Math.random() * 2));
        if (Math.random() < 0.22) drop('raw_iron', 1);
        break;
      case 'skeleton':
        drop('bone', 1 + Math.floor(Math.random() * 2));
        drop('arrow', 2 + Math.floor(Math.random() * 3));
        break;
      case 'creeper':
        drop('gunpowder', 1 + Math.floor(Math.random() * 2));
        break;
      case 'spider':
        drop('string', 2);
        break;
      case 'enderman':
        drop('ender_pearl', 1);
        break;
      case 'villager':
        drop('emerald', 1);
        drop('bread', 1);
        break;
      case 'iron_golem':
        drop('iron_ingot', 3 + Math.floor(Math.random() * 2));
        drop('flower_red', 1);
        break;
    }
  }

  private damagePlayer(rawDmg: number, dir: number, cause = '', bypassArmor = false, attackerMobId?: number) {
    if (this.mode === 'creative' || this.player.invulnTimer > 0 || this.screenState !== 'playing') return;
    const def = getArmorDefense(this.player.armor);
    const dmg = bypassArmor ? Math.max(1, Math.round(rawDmg)) : computeIncomingDamage(rawDmg, def);
    this.player.hp = Math.max(0, this.player.hp - dmg);
    this.player.sitting = false;
    this.player.hitFlash = 0.22;
    this.player.invulnTimer = 0.55;
    this.player.vx = dir * 5.2;
    this.player.vy = -4.2;
    this.player.squashX = 1.2;
    this.player.squashY = 0.8;
    this.hitstopTimer = 0.04;
    this.trauma = Math.min(1, this.trauma + 0.42);
    audio.playerHurt();
    this.spawnFloatingText(this.player.x, this.player.y - 2.1, `-${dmg}`, '#ff5e57');
    this.spawnParticles(this.player.x, this.player.y - 1.0, '#ff4d4d', 10, 5);

    // Alert all non-sitting tamed pets to defend the owner against the attacker!
    if (attackerMobId !== undefined && this.player.hp > 0) {
      for (const pet of this.mobs) {
        if (pet.tamed && !pet.sitting && pet.deadTimer <= 0 && pet.id !== attackerMobId) {
          if (Math.hypot(pet.x - this.player.x, pet.y - this.player.y) <= 20) {
            pet.targetMobId = attackerMobId;
            pet.retaliateTimer = 14;
          }
        }
      }
    }

    if (this.player.hp <= 0) {
      // Drop ALL inventory items & equipped armor at death spot so player can recover them!
      const dx = this.player.x;
      const dy = this.player.y - 0.6;
      let droppedCount = 0;
      for (let i = 0; i < this.player.inventory.length; i++) {
        const stack = this.player.inventory[i];
        if (stack && stack.count > 0) {
          this.spawnDrop(dx, dy, stack, true);
          this.player.inventory[i] = null;
          droppedCount++;
        }
      }
      for (const slot of ['helmet', 'chestplate', 'leggings', 'boots'] as ArmorSlot[]) {
        const piece = this.player.armor[slot];
        if (piece && piece.count > 0) {
          this.spawnDrop(dx, dy, piece, true);
          this.player.armor[slot] = null;
          droppedCount++;
        }
      }
      this.screenState = 'gameover';
      this.modal = null;
      this.clearInputs();
      this.syncBodyState();
      const coordNote = droppedCount > 0 ? ` Đồ đã rơi tại (${Math.round(dx)}, ${Math.round(dy)})!` : '';
      this.showToast(`${cause || 'Bạn đã ngã xuống!'}${coordNote}`);
    }
    this.emitSnapshot(true);
  }

  private spawnDrop(x: number, y: number, item: ItemStack, deathDrop = false) {
    this.drops.push({
      id: this.nextEntityId++,
      x,
      y,
      vx: (Math.random() - 0.5) * (deathDrop ? 5.2 : 3.5),
      vy: -3.2 - Math.random() * (deathDrop ? 2.4 : 1.5),
      item: { ...item },
      age: 0,
      pickupDelay: deathDrop ? 0.6 : 0.25,
      deathDrop,
    });
  }

  private spawnParticles(x: number, y: number, color: string, count: number, speed: number) {
    let spawned = 0;
    for (const pt of this.particles) {
      if (pt.active) continue;
      pt.active = true;
      pt.x = x + (Math.random() - 0.5) * 0.4;
      pt.y = y + (Math.random() - 0.5) * 0.4;
      pt.vx = (Math.random() - 0.5) * speed * 2;
      pt.vy = -Math.random() * speed * 1.2 - 1;
      pt.size = 3 + Math.floor(Math.random() * 4);
      pt.color = color;
      pt.maxLife = 0.35 + Math.random() * 0.4;
      pt.life = pt.maxLife;
      pt.gravity = 18;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string) {
    for (const ft of this.floatingTexts) {
      if (ft.active) continue;
      ft.active = true;
      ft.x = x;
      ft.y = y;
      ft.vy = -1.6;
      ft.text = text;
      ft.color = color;
      ft.maxLife = 0.85;
      ft.life = ft.maxLife;
      return;
    }
  }

  private showToast(msg: string) {
    this.toastText = msg;
    this.toastTimer = 3.2;
  }

  private explode(cx: number, cy: number, radius: number) {
    const sp = computeSpatialAudio(cx - this.player.x, cy - this.player.y, 34);
    audio.explosion(sp.pan, Math.max(0.35, sp.volume));
    this.trauma = 1.0;
    this.hitstopTimer = 0.06;
    this.spawnParticles(cx, cy, '#ffad33', 28, 10);
    this.spawnParticles(cx, cy, '#595550', 20, 7);

    const r = Math.ceil(radius);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > radius * radius) continue;
        const tx = Math.floor(cx + dx);
        const ty = Math.floor(cy + dy);
        if (!inBounds(tx, ty)) continue;
        const b = this.world.tiles[tileIndex(tx, ty)] as BlockId;
        if (b === BlockId.BEDROCK || b === BlockId.OBSIDIAN || b === BlockId.WATER || b === BlockId.LAVA) continue;
        if (b !== BlockId.AIR) {
          this.world.tiles[tileIndex(tx, ty)] = BlockId.AIR;
          if (Math.random() < 0.35 && BLOCK_DEFS[b]?.drop) {
            this.spawnDrop(tx + 0.5, ty + 0.5, { id: BLOCK_DEFS[b].drop!, count: 1 });
          }
        }
      }
    }

    const pDist = Math.hypot(this.player.x - cx, this.player.y - 0.8 - cy);
    if (pDist < radius + 1.8) {
      const dmg = Math.max(2, Math.round((1 - pDist / (radius + 2.2)) * 12));
      this.damagePlayer(dmg, this.player.x >= cx ? 1 : -1, 'Bạn bị Creeper làm nổ tung!');
    }
    for (const m of this.mobs) {
      if (m.deadTimer > 0) continue;
      const d = Math.hypot(m.x - cx, m.y - 0.5 - cy);
      if (d < radius + 1.2) {
        this.damageMob(m, 10, m.x >= cx ? 1 : -1, false);
      }
    }
  }

  private loop = (now: number) => {
    const t0 = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastText = null;
    }

    this.trauma = Math.max(0, this.trauma - dt * 1.9);

    if (this.screenState === 'title') {
      // Live animated parallax tour over the village & landscape!
      const tourX = this.world.villageX - 4 + Math.sin(this.elapsed * 0.14) * 14;
      this.camX += (tourX - this.camX) * Math.min(1, dt * 2.5);
      this.camY += (this.world.villageY - 4 - this.camY) * Math.min(1, dt * 2.5);
      this.timeOfDay = (this.timeOfDay + dt * 0.008) % 1;
      this.updateMobs(dt * 0.8, false);
      this.updateParticles(dt);
    } else if (this.screenState === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else {
        this.stepSimulation(dt);
      }
    }

    this.lastFrameDt = Math.max(0.001, Math.min(0.05, dt));
    this.render();

    this.snapshotAccum += dt;
    if (this.snapshotAccum >= 0.14) {
      this.snapshotAccum = 0;
      this.emitSnapshot(false);
    }

    // Keep gameplay running smoothly at native vsync (no 16ms stall hitch on active frames!)
    if (this.screenState === 'paused') {
      this.rafTimeoutId = window.setTimeout(() => {
        this.rafTimeoutId = null;
        this.rafId = requestAnimationFrame(this.loop);
      }, 90);
    } else {
      this.rafId = requestAnimationFrame(this.loop);
    }
    void t0;
  };

  private aimPlayerToward(wx: number, wy: number) {
    this.player.facing = wx >= this.player.x ? 1 : -1;
    this.targetHeadPitch = computeHeadPitch(this.player.x, this.player.y - 1.55, wx, wy);
    this.lookHoldTimer = 0.58;
  }

  private stepSimulation(dt: number) {
    // Smooth cinematic night-to-morning sleep transition!
    if (this.sleepTransition.active) {
      const sRes = stepSleepTransition(this.sleepTransition, dt, 3.8);
      this.sleepTransition.progress = sRes.progress;
      this.sleepTransition.active = sRes.active;
      this.timeOfDay = sRes.currentTimeOfDay;
      this.player.sleeping = sRes.active;
      this.player.vx = 0;
      this.player.vy = 0;
      // Frame the bed & horizon gently so player watches stars fade into sunrise
      const targetCamX = Math.max(this.viewW / (2 * TILE_SIZE), Math.min(this.world.width - this.viewW / (2 * TILE_SIZE), this.player.x));
      const targetCamY = Math.max(this.viewH / (2 * TILE_SIZE), Math.min(WORLD_H - this.viewH / (2 * TILE_SIZE), this.player.y - 3.6));
      this.camX += (targetCamX - this.camX) * Math.min(1, dt * 4);
      this.camY += (targetCamY - this.camY) * Math.min(1, dt * 4);
      if (sRes.finished) {
        this.player.sleeping = false;
        this.day += 1;
        this.stats.day = this.day;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 6);
        for (const m of this.mobs) {
          if (m.kind === 'villager') {
            m.sleeping = false;
            m.wakeTimer = 0;
          }
        }
        audio.ambientBird();
        this.spawnParticles(this.player.x, this.player.y - 1.2, '#ffe88a', 12, 3.2);
        this.showToast(`Chào buổi sáng Ngày ${this.day} · Mùa ${SEASON_LABELS[this.season]}!`);
        this.emitSnapshot(true);
      }
      this.updateParticles(dt);
      return;
    }

    // Day/night cycle (5 min morning->night + 5 min night->morning; 15-min season rotation)
    this.timeOfDay += dt / DAY_LENGTH_SEC;
    if (this.timeOfDay >= 1) {
      this.timeOfDay -= 1;
      this.day += 1;
      this.stats.day = this.day;
      this.showToast(`Ngày ${this.day} bắt đầu! · Mùa ${SEASON_LABELS[this.season]}`);
    }

    // 4 seasons rotate every 15 minutes; weather rolls randomly per season
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.4);
    const cycle = advanceSeasonAndWeather(
      {
        season: this.season,
        weather: this.weather,
        seasonTimer: this.seasonTimer,
        weatherTimer: this.weatherTimer,
      },
      dt,
      Math.random
    );
    this.season = cycle.next.season;
    this.weather = cycle.next.weather;
    this.seasonTimer = cycle.next.seasonTimer;
    this.weatherTimer = cycle.next.weatherTimer;
    if (cycle.seasonChanged) {
      this.showToast(`Chào Mùa ${SEASON_LABELS[this.season]}! (${WEATHER_LABELS[this.weather]})`);
    } else if (cycle.weatherChanged) {
      this.showToast(`Thời tiết thay đổi: ${WEATHER_LABELS[this.weather]}`);
    }
    if (this.currentDimension === 'overworld') {
      if (this.weather === 'thunder') {
        this.thunderTimer -= dt;
        if (this.thunderTimer <= 0) {
          this.thunderTimer = 6 + Math.random() * 9;
          this.lightningFlash = 0.9;
          audio.thunder();
          this.trauma = Math.min(1, this.trauma + 0.14);
        }
      }
    } else {
      this.lightningFlash = 0;
    }

    // Gentle looping C418-inspired background felt-piano music
    const isNightAmb = this.timeOfDay > 0.52 || this.timeOfDay < 0.04;
    this.ambientMusicTimer -= dt;
    if (this.ambientMusicTimer <= 0) {
      this.ambientMusicTimer = 17.5 + Math.random() * 4.5;
      audio.playBackgroundMusic(isNightAmb, this.season === 'winter');
    }

    // Clearer layered Minecraft-style ambient environment soundscape (caves, weather & biome)
    const ptxAmb = Math.max(0, Math.min(this.world.width - 1, Math.floor(this.player.x)));
    const curBiomeAmb = this.world.biomes[ptxAmb] ?? 'plains';
    const isCaveAmb = isPlayerInCave({
      playerX: this.player.x,
      playerY: this.player.y,
      getTile: (tx, ty) =>
        inBounds(tx, ty)
          ? {
              tile: this.world.tiles[tileIndex(tx, ty)] as BlockId,
              wall: this.world.walls[tileIndex(tx, ty)] as WallId,
            }
          : { tile: BlockId.BEDROCK, wall: WallId.STONE },
    });
    if (
      this.currentDimension === 'overworld' &&
      !isCaveAmb &&
      curBiomeAmb !== 'desert' &&
      (this.weather === 'rain' || this.weather === 'thunder')
    ) {
      this.rainAmbientTimer -= dt;
      if (this.rainAmbientTimer <= 0) {
        this.rainAmbientTimer = 0.78;
        audio.ambientRain(this.weather === 'thunder');
      }
    }
    if (isCaveAmb) {
      this.caveAmbientTimer -= dt;
      if (this.caveAmbientTimer <= 0) {
        this.caveAmbientTimer = 6.5 + Math.random() * 5.5;
        audio.ambientCave();
      }
      this.caveDripTimer -= dt;
      if (this.caveDripTimer <= 0) {
        this.caveDripTimer = 2.2 + Math.random() * 3.0;
        audio.ambientDrip();
      }
      this.cavePebbleTimer -= dt;
      if (this.cavePebbleTimer <= 0) {
        this.cavePebbleTimer = 4.0 + Math.random() * 5.5;
        audio.ambientCavePebble();
      }
    }
    this.envAmbientTimer -= dt;
    if (this.envAmbientTimer <= 0) {
      this.envAmbientTimer = 2.4 + Math.random() * 1.8;
      const ptx = Math.floor(this.player.x);
      const pty = Math.floor(this.player.y);
      let nearWater = false;
      let nearLava = false;
      for (let dy = -3; dy <= 3 && (!nearWater || !nearLava); dy++) {
        for (let dx = -7; dx <= 7; dx++) {
          const b = this.getBlockAt(ptx + dx, pty + dy);
          if (b === BlockId.WATER) nearWater = true;
          else if (b === BlockId.LAVA) nearLava = true;
        }
      }
      if (nearLava) {
        audio.ambientLava();
      } else if (nearWater) {
        audio.ambientWater();
      }
      if (this.currentDimension === 'overworld' && !isCaveAmb) {
        audio.ambientBiome(curBiomeAmb, isNightAmb, this.weather === 'snow' || this.season === 'winter');
      }
    }

    // Active furnaces keep smelting even while exploring!
    for (const key in this.world.furnaces) {
      stepFurnace(this.world.furnaces[key], dt);
    }

    // Periodic wheat & sapling growth (slower in winter, faster in rain!)
    this.cropAccum += dt * (this.weather === 'rain' ? 1.5 : this.season === 'winter' ? 0.45 : 1);
    if (this.cropAccum >= 2.5) {
      this.cropAccum = 0;
      this.tickCropsAndTrees();
    }

    // Gravity-driven water & lava cellular fluid simulation around player
    this.lavaHissCooldown = Math.max(0, this.lavaHissCooldown - dt);
    this.ambientMobSoundCooldown = Math.max(0, this.ambientMobSoundCooldown - dt);
    this.ambientAnimalSoundCooldown = Math.max(0, this.ambientAnimalSoundCooldown - dt);
    const fpx = Math.floor(this.player.x);
    const fpy = Math.floor(this.player.y);
    this.waterFlowAccum += dt;
    if (this.waterFlowAccum >= 0.18) {
      this.waterFlowAccum = 0;
      const res = stepFluidWindow(
        this.world.tiles,
        this.fluidLevel,
        this.world.width,
        WORLD_H,
        fpx - 52,
        fpx + 52,
        fpy - 32,
        fpy + 32,
        'water'
      );
      if (res.obsidianEvents.length > 0) {
        const ev = res.obsidianEvents[0];
        this.spawnParticles(ev.x + 0.5, ev.y + 0.3, '#f2f4f7', 5, 2.2);
        if (this.lavaHissCooldown <= 0) {
          this.lavaHissCooldown = 0.65;
          const sp = computeSpatialAudio(ev.x + 0.5 - this.player.x, ev.y + 0.5 - this.player.y, 20);
          audio.lavaHiss(sp.pan, sp.volume);
        }
      }
    }
    this.lavaFlowAccum += dt;
    if (this.lavaFlowAccum >= 0.48) {
      this.lavaFlowAccum = 0;
      const res = stepFluidWindow(
        this.world.tiles,
        this.fluidLevel,
        this.world.width,
        WORLD_H,
        fpx - 52,
        fpx + 52,
        fpy - 32,
        fpy + 32,
        'lava'
      );
      if (res.obsidianEvents.length > 0) {
        const ev = res.obsidianEvents[0];
        this.spawnParticles(ev.x + 0.5, ev.y + 0.3, '#f2f4f7', 5, 2.2);
        if (this.lavaHissCooldown <= 0) {
          this.lavaHissCooldown = 0.65;
          const sp = computeSpatialAudio(ev.x + 0.5 - this.player.x, ev.y + 0.5 - this.player.y, 20);
          audio.lavaHiss(sp.pan, sp.volume);
        }
      }
    }

    // Auto-save every 45 seconds ONLY when player is standing calmly so running/jumping never hitches!
    this.saveAccum += dt;
    if (
      this.saveAccum >= 45 &&
      Math.abs(this.player.vx) < 0.2 &&
      this.player.onGround &&
      !this.player.inWater &&
      !this.touchLeft &&
      !this.touchRight &&
      !this.touchJump
    ) {
      this.saveAccum = 0;
      this.saveWorld(false);
    }

    if (!this.modal) {
      this.updatePlayer(dt);
      this.updateMiningAndCombat(dt);
    } else {
      // Gentle damping while modal open
      this.player.vx *= 0.8;
      this.mouseRightJustPressed = false;
    }

    // Hostile mob spawning at night or in dark caves (disabled in Creative & Peaceful)
    this.spawnMobAccum += dt;
    if (this.spawnMobAccum >= 4.5 && this.mode === 'survival' && !this.peaceful) {
      this.spawnMobAccum = 0;
      this.trySpawnHostiles();
    }

    if (this.currentDimension === 'overworld' && !this.mp.roomCode) {
      this.ensureInfiniteWorldBounds();
    }
    this.updateFallingTrees(dt);
    this.updateMobs(dt, true);
    this.updateProjectiles(dt);
    this.updateDrops(dt);
    this.updateParticles(dt);

    // Sync local player & host metadata to multiplayer room peers
    if (this.mp.roomCode) {
      this.mp.sendPlayerState({
        x: this.player.x,
        y: this.player.y,
        vx: this.player.vx,
        vy: this.player.vy,
        facing: this.player.facing,
        dimension: this.currentDimension,
        hp: this.player.hp,
        maxHp: this.player.maxHp,
        walkCycle: this.player.walkCycle,
        swingTimer: this.player.swingTimer,
        crawling: Boolean(this.player.crawling),
        sleeping: Boolean(this.player.sleeping),
        inWater: this.player.inWater,
        heldItemId: this.player.inventory[this.player.selectedSlot]?.id ?? null,
        armor: this.player.armor,
        appearance: this.appearance,
      });
      if (this.mp.isHost) {
        this.metaSyncAccum += dt;
        if (this.metaSyncAccum >= 3.0) {
          this.metaSyncAccum = 0;
          this.mp.sendWorldMeta({
            timeOfDay: this.timeOfDay,
            day: this.day,
            season: this.season,
            weather: this.weather,
            peaceful: this.peaceful,
            mode: this.mode,
          });
        }
      }
    }

    // Smooth camera follow
    const lookOffsetX = this.player.facing * 1.1;
    const targetCamX = Math.max(
      this.viewW / (2 * TILE_SIZE),
      Math.min(this.world.width - this.viewW / (2 * TILE_SIZE), this.player.x + lookOffsetX)
    );
    const targetCamY = Math.max(
      this.viewH / (2 * TILE_SIZE) - 2,
      Math.min(WORLD_H - this.viewH / (2 * TILE_SIZE), this.player.y - 1.8)
    );
    this.camX += (targetCamX - this.camX) * Math.min(1, dt * 7);
    this.camY += (targetCamY - this.camY) * Math.min(1, dt * 7);
  }

  private ensureInfiniteWorldBounds() {
    if (this.player.x > this.world.width - 110) {
      const oldW = this.world.width;
      expandWorldEdge(this.world, 'east', 128);
      const nextFluid = new Uint8Array(this.world.width * WORLD_H);
      for (let y = 0; y < WORLD_H; y++) {
        nextFluid.set(this.fluidLevel.subarray(y * oldW, y * oldW + oldW), y * this.world.width);
      }
      this.fluidLevel = nextFluid;
    } else if (this.player.x < 110) {
      const oldW = this.world.width;
      const { shiftX } = expandWorldEdge(this.world, 'west', 128);
      const nextFluid = new Uint8Array(this.world.width * WORLD_H);
      for (let y = 0; y < WORLD_H; y++) {
        nextFluid.set(this.fluidLevel.subarray(y * oldW, y * oldW + oldW), y * this.world.width + shiftX);
      }
      this.fluidLevel = nextFluid;
      this.player.x += shiftX;
      this.player.spawnX += shiftX;
      this.camX += shiftX;
      for (const m of this.mobs) {
        m.x += shiftX;
        m.homeX += shiftX;
        if (m.workX !== undefined) m.workX += shiftX;
        if (m.bedX !== undefined) m.bedX += shiftX;
        if (m.strollTargetX !== undefined) m.strollTargetX += shiftX;
      }
      for (const d of this.drops) d.x += shiftX;
      for (const p of this.projectiles) p.x += shiftX;
      for (const ft of this.fallingTrees) ft.pivotX += shiftX;
    }
  }

  private updatePlayer(dt: number) {
    const p = this.player;
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.swingTimer = Math.max(0, p.swingTimer - dt);
    p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);
    p.squashX += (1 - p.squashX) * Math.min(1, dt * 12);
    p.squashY += (1 - p.squashY) * Math.min(1, dt * 12);
    this.lookHoldTimer = Math.max(0, this.lookHoldTimer - dt);
    const goalPitch = this.lookHoldTimer > 0 ? this.targetHeadPitch : 0;
    const curPitch = p.headPitch ?? 0;
    p.headPitch = curPitch + (goalPitch - curPitch) * Math.min(1, dt * 16);

    // Check fluid/ladder at body center
    const wasInWater = p.inWater;
    const feetBlock = this.getBlockAt(Math.floor(p.x), Math.floor(p.y - 0.1));
    const headOffset = p.crawling ? 0.6 : 1.4;
    const headBlock = this.getBlockAt(Math.floor(p.x), Math.floor(p.y - headOffset));
    p.inWater = feetBlock === BlockId.WATER || headBlock === BlockId.WATER;
    p.headInWater = headBlock === BlockId.WATER;
    p.inLava = feetBlock === BlockId.LAVA || headBlock === BlockId.LAVA;
    p.onLadder = feetBlock === BlockId.LADDER || headBlock === BlockId.LADDER;
    // Keep player height synced cleanly with crawling state
    p.h = p.crawling && !p.isFlying && !p.inWater ? PLAYER_CRAWL_HEIGHT : PLAYER_STAND_HEIGHT;

    // True two-way Overworld <-> Nether dimension travel via lit NETHER_PORTAL
    this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    const inNetherPortal = feetBlock === BlockId.NETHER_PORTAL || headBlock === BlockId.NETHER_PORTAL;
    if (inNetherPortal && this.portalCooldown <= 0) {
      const targetDim: DimensionId = this.currentDimension === 'overworld' ? 'nether' : 'overworld';
      this.switchDimension(targetDim, Math.floor(p.x), Math.floor(p.y));
    }

    if (!wasInWater && p.inWater) {
      this.spawnParticles(p.x, p.y - 0.4, '#9ce0ff', 7, 3.4);
      audio.waterSplash(Math.min(1.2, Math.max(0.5, Math.abs(p.vy) / 9)));
    } else if (p.inWater) {
      if (Math.random() < dt * (Math.abs(p.vx) > 0.2 ? 7 : 3)) {
        this.spawnParticles(p.x + (Math.random() - 0.5) * 0.5, p.y - 1.1, '#d8f4ff', 1, 1.1);
      }
      if (Math.abs(p.vx) > 0.2 || Math.abs(p.vy) > 0.6) {
        this.swimSoundAccum += dt;
        if (this.swimSoundAccum >= 0.52) {
          this.swimSoundAccum = 0;
          audio.waterSwim();
        }
      }
    }

    // Oxygen & Lava damage
    if (this.mode === 'survival') {
      const oxRes = stepOxygenState({
        oxygen: p.oxygen,
        maxOxygen: p.maxOxygen,
        headInWater: p.headInWater,
        drownTimer: p.drownTimer ?? 0,
        dt,
      });
      p.oxygen = oxRes.nextOxygen;
      p.drownTimer = oxRes.nextDrownTimer;
      if (oxRes.shouldDrownDamage && p.invulnTimer <= 0) {
        this.spawnParticles(p.x, p.y - 1.45, '#b8eeff', 6, 2.4);
        audio.drownHurt();
        this.damagePlayer(DROWN_DAMAGE, 0, 'Bạn bị đuối nước!');
      }

      if (p.inLava && p.invulnTimer <= 0) {
        this.damagePlayer(4, -p.facing, 'Bạn bị rơi vào dung nham!');
      }

      // Minecraft-style cactus prick damage (half a heart = 1 HP, bypasses armor)
      if (p.invulnTimer <= 0) {
        const cactusX = isEntityTouchingCactus(p.x, p.y, p.w, p.h, (tx, ty) =>
          this.getBlockAt(tx, ty)
        );
        if (cactusX !== null) {
          const pushDir = p.x >= cactusX ? 1 : -1;
          this.spawnParticles(p.x, p.y - p.h * 0.55, '#59a637', 7, 3.2);
          this.damagePlayer(CACTUS_DAMAGE, pushDir, 'Bạn bị gai xương rồng đâm chết!', true);
          this.player.vx = pushDir * 3.6;
          this.player.vy = Math.min(this.player.vy, -2.8);
          this.showToast('Ôi! Bạn chạm vào gai xương rồng!');
        }
      }

      this.drinkVisualTimer = Math.max(0, this.drinkVisualTimer - dt * 1.35);

      // Hunger, Thirst & slow health regen (Minecraft Peaceful refills vitals gently)
      if (this.peaceful) {
        p.hunger = Math.min(p.maxHunger, p.hunger + dt * 2.5);
        p.thirst = Math.min(p.maxThirst, p.thirst + dt * 2.5);
        p.dehydrationTimer = 0;
        if (p.hp < p.maxHp) {
          p.saturation += dt;
          if (p.saturation >= 1.5) {
            p.saturation = 0;
            p.hp = Math.min(p.maxHp, p.hp + 1);
          }
        }
      } else {
        const moving = Math.abs(p.vx) > 0.5;
        p.hunger = Math.max(
          0,
          p.hunger -
            dt *
              getHungerDrainRate({
                moving,
                sprinting: Boolean(p.isSprinting),
                isCreativeOrPeaceful: this.peaceful,
              })
        );

        const curBiome = this.world.biomes[Math.max(0, Math.min(this.world.width - 1, Math.floor(p.x)))] ?? 'plains';
        const prevThirst = p.thirst;
        const thirstRes = stepThirstState({
          thirst: p.thirst,
          maxThirst: p.maxThirst,
          dehydrationTimer: p.dehydrationTimer ?? 0,
          moving,
          sprinting: Boolean(p.isSprinting),
          biome: curBiome,
          mode: this.mode,
          peaceful: this.peaceful,
          dt,
        });
        p.thirst = thirstRes.nextThirst;
        p.dehydrationTimer = thirstRes.nextDehydrationTimer;
        if (prevThirst > 4 && p.thirst <= 4) {
          this.showToast('Bạn đang khát nước! Đến gần nước và chạm / bấm F để uống.');
        }
        if (thirstRes.shouldDehydrateDamage && p.invulnTimer <= 0) {
          this.damagePlayer(1, 0, 'Bạn đã kiệt sức vì khát nước!');
        }

        if (p.hunger >= 16 && p.thirst >= 10 && p.hp < p.maxHp) {
          p.saturation += dt;
          if (p.saturation >= 3.5) {
            p.saturation = 0;
            p.hp = Math.min(p.maxHp, p.hp + 1);
          }
        }
        if (p.hunger <= 0 && p.invulnTimer <= 0) {
          this.damagePlayer(1, 0, 'Bạn đã kiệt sức vì đói!');
        }
      }
    } else {
      this.drinkVisualTimer = Math.max(0, this.drinkVisualTimer - dt * 1.35);
      if (!p.headInWater) {
        p.oxygen = p.maxOxygen;
        p.drownTimer = 0;
      }
      p.thirst = p.maxThirst;
      p.dehydrationTimer = 0;
    }

    // Horizontal movement (supports Shift / double-tap Sprint & slowed in water)
    if (this.mode !== 'creative' && p.isFlying) {
      p.isFlying = false;
    }
    const kb = this.controlSettings.keyBindings;
    const left = this.keys.has(kb.left) || this.keys.has('ArrowLeft') || this.touchLeft;
    const right = this.keys.has(kb.right) || this.keys.has('ArrowRight') || this.touchRight;
    const move = (right ? 1 : 0) - (left ? 1 : 0);
    const jumpHeldEarly = this.keys.has(kb.jump) || this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchJump;
    if (p.sitting && (move !== 0 || jumpHeldEarly || p.crawling || p.inWater)) {
      p.sitting = false;
    }
    if (p.sitting) {
      p.vx = 0;
      p.vy = 0;
      p.walkCycle = 0;
      p.leanAngle = 0;
      return;
    }
    const shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const canSprint =
      move !== 0 &&
      !p.crawling &&
      !p.isFlying &&
      !p.inWater &&
      !p.onLadder &&
      (this.mode === 'creative' || p.hunger > 4);
    p.isSprinting = canSprint && (shiftHeld || this.doubleTapSprint);
    if (move === 0 || !canSprint) {
      this.doubleTapSprint = false;
    }
    const goalLean = p.sleeping || p.crawling ? 0 : p.isSprinting ? 0.14 * p.facing : move !== 0 ? 0.04 * p.facing : 0;
    p.leanAngle = (p.leanAngle ?? 0) + (goalLean - (p.leanAngle ?? 0)) * Math.min(1, dt * 14);

    const speedMult = p.isFlying
      ? 1.65
      : p.crawling
        ? 0.45
        : p.inWater
          ? WATER_SPEED_MULT
          : p.isSprinting
            ? this.mode === 'creative'
              ? 1.55
              : 1.42
            : this.mode === 'creative'
              ? 1.3
              : 1;
    const targetVx = move * PLAYER_SPEED * speedMult;
    // Crisp, buttery acceleration/deceleration so movement feels nimble with zero robotic hitching
    const accelRate = move === 0 ? (p.onGround ? 26 : 10) : Math.sign(targetVx) !== Math.sign(p.vx) && Math.abs(p.vx) > 0.5 ? 36 : p.onGround ? 30 : 18;
    p.vx += (targetVx - p.vx) * Math.min(1, dt * accelRate);
    if (move === 0 && Math.abs(p.vx) < 0.08) p.vx = 0;

    if (move !== 0) {
      p.facing = move > 0 ? 1 : -1;
      p.walkCycle += dt * (Math.abs(p.vx) / 3.6);
      if (p.onGround && !p.isFlying && !p.inWater) {
        this.stepSoundAccum += dt;
        const stepInterval = p.isSprinting ? 0.22 : 0.34;
        if (this.stepSoundAccum >= stepInterval) {
          this.stepSoundAccum = 0;
          const groundBlock = this.getBlockAt(Math.floor(p.x), Math.floor(p.y + 0.08));
          audio.footstep(getBlockSoundMaterial(groundBlock));
          this.spawnParticles(p.x - p.facing * 0.15, p.y, '#7a6345', p.isSprinting ? 2 : 1, p.isSprinting ? 2.1 : 1.5);
        }
      }
    } else {
      p.walkCycle = 0;
    }

    // Generous Coyote time for silky responsive jumping off ledges
    if (p.onGround) {
      p.coyoteTimer = 0.13;
    } else {
      p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
    }

    // Vertical controls: Creative Flight / Jump / Swim / Ladder
    const jumpHeld = jumpHeldEarly;
    const downHeld =
      this.keys.has('KeyS') ||
      this.keys.has('ArrowDown') ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight');

    if (p.isFlying && this.mode === 'creative') {
      const targetVy = jumpHeld ? -7.8 : downHeld ? 7.8 : 0;
      p.vy += (targetVy - p.vy) * Math.min(1, dt * 14);
      p.fallStartY = null;
      p.onGround = false;
      if (Math.random() < dt * 8) {
        this.spawnParticles(p.x + (Math.random() - 0.5) * 0.6, p.y - 0.1, '#d8f4ff', 1, 0.8);
      }
    } else if (p.onLadder) {
      p.vy = jumpHeld ? -5.5 : downHeld ? 5.5 : 0;
      p.fallStartY = null;
    } else if (p.inWater) {
      if (jumpHeld) p.vy = Math.max(-4.5, p.vy - 21 * dt);
      else if (downHeld) p.vy = Math.min(3.2, p.vy + 16 * dt);
      else p.vy += GRAVITY * 0.22 * dt;
      p.vy = Math.max(-4.5, Math.min(2.6, p.vy));
      p.fallStartY = null;
    } else {
      if ((p.jumpBuffer > 0 || jumpHeld) && p.coyoteTimer > 0) {
        p.vy = JUMP_VELOCITY;
        p.onGround = false;
        p.coyoteTimer = 0;
        p.jumpBuffer = 0;
        p.squashX = 0.84;
        p.squashY = 1.18;
        audio.jump();
      }
      p.vy += GRAVITY * dt;
      p.vy = Math.min(24, p.vy);
    }

    const wasOnGround = p.onGround;
    // Sub-step player physics on slower frames for zero snagging / butter-smooth arcs
    const subSteps = dt > 0.018 ? Math.min(4, Math.ceil(dt / 0.014)) : 1;
    const subDt = dt / subSteps;
    for (let si = 0; si < subSteps; si++) {
      this.moveEntityWithCollisions(p, subDt);
    }

    // Fall damage calculation
    if (!p.isFlying && !p.onGround && !p.inWater && !p.onLadder && p.vy > 0) {
      if (p.fallStartY === null) p.fallStartY = p.y;
    } else if (p.onGround && !wasOnGround && !p.isFlying) {
      p.squashX = 1.22;
      p.squashY = 0.78;
      const fell = p.fallStartY !== null ? p.y - p.fallStartY : 0;
      const groundBlock = this.getBlockAt(Math.floor(p.x), Math.floor(p.y + 0.08));
      audio.land(getBlockSoundMaterial(groundBlock), fell > 3.2);
      if (p.fallStartY !== null && this.mode === 'survival') {
        if (fell > 4.6) {
          const dmg = Math.floor(fell - 3.6);
          if (dmg > 0) this.damagePlayer(dmg, 0, 'Bạn bị ngã từ trên cao!');
        }
      }
      p.fallStartY = null;
    }
  }

  private getFrontTargetTile(): { x: number; y: number; inRange: boolean } | null {
    const fx = Math.floor(this.player.x + this.player.facing * 1.15);
    const fyCandidates = [
      Math.floor(this.player.y - 1.15),
      Math.floor(this.player.y - 0.3),
      Math.floor(this.player.y + 0.35),
    ];
    for (const fy of fyCandidates) {
      if (inBounds(fx, fy)) {
        const b = this.getBlockAt(fx, fy);
        if (b !== BlockId.AIR && b !== BlockId.WATER && b !== BlockId.LAVA) {
          return { x: fx, y: fy, inRange: true };
        }
      }
    }
    const defY = Math.floor(this.player.y - 1.0);
    return inBounds(fx, defY) ? { x: fx, y: defY, inRange: true } : null;
  }

  private updateMiningAndCombat(dt: number) {
    this.placeCooldown = Math.max(0, this.placeCooldown - dt);
    this.rangeToastCooldown = Math.max(0, this.rangeToastCooldown - dt);

    if (this.mouseRightJustPressed) {
      this.mouseRightJustPressed = false;
      this.handleRightAction();
    }

    const justLeft = this.mouseLeftJustPressed;
    this.mouseLeftJustPressed = false;

    // 1. Direct Attack button/key always attacks mobs in front
    if (this.keyAttackDown || this.touchAttack) {
      if (!this.tryMeleeAttack(true) && this.player.swingTimer <= 0.01) {
        this.player.swingTimer = this.player.swingDuration;
        audio.swing();
      }
      this.miningProgress = 0;
      this.miningX = -1;
      this.miningY = -1;
      this.eatProgress = 0;
      return;
    }

    // 2. Unified Pointer/Mouse Smart Control:
    //    - Tap/Click mob -> attack mob with knockback
    //    - Hold while holding food (and hungry/hurt) -> eat food with progress bar & crumbs!
    //    - Tap empty air with a block -> place block flexibly 360°
    //    - Hold on a solid block -> mine that block!
    if (this.mouseLeftDown || justLeft) {
      // NEVER hit mobs while mining a solid block — only attack when tapping a mob directly
      // (or when pressing the dedicated Attack button/key above)!
      const allowPointerAttack = this.startedPressOnMob && !this.startedPressOnSolid && this.miningProgress <= 0;
      if (allowPointerAttack && this.tryMeleeAttack(false)) {
        this.miningProgress = 0;
        this.miningX = -1;
        this.miningY = -1;
        this.eatProgress = 0;
        return;
      }

      const held = this.player.inventory[this.player.selectedSlot];
      const heldDef = held ? ITEM_DEFS[held.id] : undefined;
      const cursorTarget = this.getTargetTile();
      const cb = cursorTarget ? this.getBlockAt(cursorTarget.x, cursorTarget.y) : BlockId.AIR;
      const isSolidAtCursor =
        cursorTarget !== null &&
        cb !== BlockId.AIR &&
        cb !== BlockId.WATER &&
        cb !== BlockId.LAVA &&
        !BLOCK_DEFS[cb]?.replaceable;
      const isMiningSolidNow = this.startedPressOnSolid || (isSolidAtCursor && cursorTarget.inMineRange);

      // Hold-to-eat when holding food (and NOT aiming to mine a solid block)
      if (
        this.mouseLeftDown &&
        !isMiningSolidNow &&
        heldDef?.category === 'food' &&
        (this.canEatFoodNow() ||
          ((held?.id === 'milk_bucket' || held?.id === 'melon_slice' || held?.id === 'apple' || held?.id === 'sweet_berries') &&
            this.player.thirst < this.player.maxThirst - 0.5))
      ) {
        this.miningProgress = 0;
        this.miningX = -1;
        this.miningY = -1;
        this.drinkProgress = 0;
        this.eatProgress += dt / EAT_DURATION;
        this.eatSoundTimer -= dt;
        if (this.eatSoundTimer <= 0) {
          this.eatSoundTimer = 0.22;
          audio.eatCrunch();
          this.spawnParticles(this.player.x + this.player.facing * 0.25, this.player.y - 1.35, '#e8c488', 2, 2.2);
        }
        if (this.eatProgress >= 1) {
          this.eatProgress = 0;
          this.tryEatHeld();
        }
        return;
      } else {
        this.eatProgress = 0;
      }

      // Hold-to-drink directly from Water when thirsty (and not holding a placeable block)
      if (
        this.mouseLeftDown &&
        !this.startedPressOnSolid &&
        !this.startedPressOnMob &&
        heldDef?.blockId === undefined &&
        cursorTarget &&
        cursorTarget.inRange &&
        cb === BlockId.WATER &&
        this.player.thirst < this.player.maxThirst - 0.4
      ) {
        this.miningProgress = 0;
        this.miningX = -1;
        this.miningY = -1;
        this.drinkProgress += dt / 0.75;
        this.drinkSoundTimer -= dt;
        if (this.drinkSoundTimer <= 0) {
          this.drinkSoundTimer = 0.26;
          audio.drinkWater();
          this.spawnParticles(this.player.x + this.player.facing * 0.28, this.player.y - 1.35, '#7de0ff', 3, 2.2);
        }
        if (this.drinkProgress >= 1) {
          this.drinkProgress = 0;
          this.tryDrinkWaterFrom(cursorTarget.x, cursorTarget.y, 7);
        }
        return;
      } else {
        this.drinkProgress = 0;
      }

      // Only place held block when the press gesture did NOT start by mining a solid block
      // and did NOT just break a block (prevents held block from replacing broken block & disappearing!)
      if (
        !this.startedPressOnSolid &&
        !this.miningLockUntilRelease &&
        cursorTarget &&
        cursorTarget.inRange
      ) {
        if (cb === BlockId.AIR || BLOCK_DEFS[cb]?.replaceable) {
          if (heldDef?.blockId !== undefined) {
            if ((justLeft || this.placeCooldown <= 0) && this.tryPlaceBlockAt(cursorTarget.x, cursorTarget.y)) {
              this.placeCooldown = 0.16;
            }
            this.miningProgress = 0;
            this.miningX = -1;
            this.miningY = -1;
            return;
          }
          if (justLeft && this.tryUseHeldUtility(held)) {
            this.miningProgress = 0;
            return;
          }
        }
      }
    } else {
      this.eatProgress = 0;
    }

    if (!this.mouseLeftDown) {
      this.miningProgress = 0;
      this.miningX = -1;
      this.miningY = -1;
      return;
    }

    // Defer mining briefly when pressing an interactive block so quick taps interact cleanly!
    if (this.pendingInteractTile) {
      const heldTime = this.elapsed - this.pendingInteractTile.startTime;
      if (heldTime < 0.28) {
        this.miningProgress = 0;
        this.miningX = -1;
        this.miningY = -1;
        return;
      }
      this.pendingInteractTile = null;
      this.startedPressOnSolid = true;
    }

    const target = this.getTargetTile();
    if (!target || !target.inRange) {
      if (this.player.swingTimer <= 0.01) {
        this.player.swingTimer = this.player.swingDuration;
        audio.swing();
      }
      this.miningProgress = 0;
      return;
    }

    const b = this.getBlockAt(target.x, target.y);
    if (b === BlockId.AIR || b === BlockId.WATER || b === BlockId.LAVA) {
      if (this.player.swingTimer <= 0.01) {
        this.player.swingTimer = this.player.swingDuration;
        audio.swing();
      }
      this.miningProgress = 0;
      return;
    }

    if (!target.inMineRange) {
      this.miningProgress = 0;
      this.miningX = -1;
      this.miningY = -1;
      if (this.rangeToastCooldown <= 0) {
        this.rangeToastCooldown = 2.2;
        this.showToast('Quá xa! Tối đa đào xa 3 khối.');
      }
      return;
    }

    if (target.x !== this.miningX || target.y !== this.miningY) {
      this.miningX = target.x;
      this.miningY = target.y;
      this.miningProgress = 0;
    }

    const heldId = this.player.inventory[this.player.selectedSlot]?.id ?? null;
    const duration = this.mode === 'creative' ? 0.08 : getMiningDuration(b, heldId);
    if (duration === Infinity) return;

    this.aimPlayerToward(target.x + 0.5, target.y + 0.5);
    if (this.player.swingTimer <= 0.01) {
      this.player.swingTimer = this.player.swingDuration;
    }

    this.miningProgress += dt / duration;
    this.mineSoundTimer -= dt;
    if (this.mineSoundTimer <= 0) {
      this.mineSoundTimer = 0.22;
      audio.mineHit(getBlockSoundMaterial(b));
      this.spawnParticles(target.x + 0.5, target.y + 0.5, '#bfb49f', 2, 2.5);
    }

    if (this.miningProgress >= 1) {
      this.miningProgress = 0;
      this.miningLockUntilRelease = true; // never auto-place held block into the newly broken space
      this.breakBlock(target.x, target.y, heldId);
    }
  }

  private breakBlock(tx: number, ty: number, heldId: string | null) {
    const idx = tileIndex(tx, ty);
    const b = this.world.tiles[idx] as BlockId;
    const def = BLOCK_DEFS[b];
    if (!def) return;

    // Also drop chest contents if breaking a chest
    const key = `${tx},${ty}`;
    if (b === BlockId.CHEST && this.world.chests[key]) {
      for (const it of this.world.chests[key].items) {
        if (it) this.spawnDrop(tx + 0.5, ty + 0.5, it);
      }
      delete this.world.chests[key];
    }
    if (b === BlockId.FURNACE && this.world.furnaces[key]) {
      const f = this.world.furnaces[key];
      if (f.input) this.spawnDrop(tx + 0.5, ty + 0.5, f.input);
      if (f.fuel) this.spawnDrop(tx + 0.5, ty + 0.5, f.fuel);
      if (f.output) this.spawnDrop(tx + 0.5, ty + 0.5, f.output);
      delete this.world.furnaces[key];
    }

    this.world.tiles[idx] = BlockId.AIR;
    this.fluidLevel[idx] = 0;
    this.syncTileUpdate(tx, ty, BlockId.AIR);
    this.stats.blocksMined += 1;
    if (
      b === BlockId.COAL_ORE || b === BlockId.COPPER_ORE || b === BlockId.IRON_ORE ||
      b === BlockId.GOLD_ORE || b === BlockId.REDSTONE_ORE || b === BlockId.LAPIS_ORE ||
      b === BlockId.EMERALD_ORE || b === BlockId.DIAMOND_ORE
    ) {
      this.stats.oresMined += 1;
    }

    audio.blockBreak(getBlockSoundMaterial(b));
    const particleColor =
      b === BlockId.DIAMOND_ORE ? '#28d7e0' :
      b === BlockId.EMERALD_ORE ? '#19b859' :
      b === BlockId.GOLD_ORE ? '#f5c52b' :
      b === BlockId.REDSTONE_ORE ? '#d91e1e' :
      b === BlockId.BERRY_BUSH ? '#e6223c' :
      b === BlockId.CARROT_CROP ? '#eb7717' :
      b === BlockId.POTATO_CROP ? '#d4a359' :
      b === BlockId.MELON_BLOCK ? '#63b533' :
      b === BlockId.GRASS || b === BlockId.OAK_LEAVES || b === BlockId.BIRCH_LEAVES || b === BlockId.SPRUCE_LEAVES || b === BlockId.ACACIA_LEAVES ? '#5a9c3b' :
      b === BlockId.OAK_LOG || b === BlockId.SPRUCE_LOG || b === BlockId.ACACIA_LOG || b === BlockId.OAK_PLANKS ? '#9e703f' :
      b === BlockId.BIRCH_LOG ? '#ebe8df' : '#8c8c8f';
    this.spawnParticles(tx + 0.5, ty + 0.5, particleColor, 10, 4.5);

    if (b === BlockId.GRAVEL && Math.random() < 0.25) {
      this.spawnDrop(tx + 0.5, ty + 0.5, { id: 'flint', count: 1 });
    } else if (def.drop && (this.mode === 'creative' || canHarvestDrop(b, heldId))) {
      this.spawnDrop(tx + 0.5, ty + 0.5, { id: def.drop, count: def.dropCount ?? 1 });
      // Chance for bonus apple from oak/birch leaves
      if ((b === BlockId.OAK_LEAVES || b === BlockId.BIRCH_LEAVES) && Math.random() < 0.2) {
        this.spawnDrop(tx + 0.5, ty + 0.5, { id: 'apple', count: 1 });
      }
      // Wheat drops seeds too
      if (b === BlockId.WHEAT_3) {
        this.spawnDrop(tx + 0.5, ty + 0.5, { id: 'wheat_seeds', count: 2 });
      }
    } else if (def.minTier && this.mode === 'survival') {
      this.showToast(`Cần cúp cấp cao hơn để lấy ${def.name}!`);
    }

    // Trigger falling-tree physics when chopping any tree trunk block!
    if (this.isTreeLog(b)) {
      this.tryFellTree(tx, ty, b);
    }
  }

  private isTreeLog(b: BlockId): boolean {
    return (
      b === BlockId.OAK_LOG ||
      b === BlockId.BIRCH_LOG ||
      b === BlockId.SPRUCE_LOG ||
      b === BlockId.ACACIA_LOG ||
      b === BlockId.CHERRY_LOG ||
      b === BlockId.DARK_OAK_LOG ||
      b === BlockId.MANGROVE_LOG
    );
  }

  private isTreeLeaf(b: BlockId): boolean {
    return (
      b === BlockId.OAK_LEAVES ||
      b === BlockId.BIRCH_LEAVES ||
      b === BlockId.SPRUCE_LEAVES ||
      b === BlockId.ACACIA_LEAVES ||
      b === BlockId.CHERRY_LEAVES ||
      b === BlockId.DARK_OAK_LEAVES ||
      b === BlockId.MANGROVE_LEAVES
    );
  }

  private tryFellTree(baseX: number, baseY: number, logBlock: BlockId) {
    // 1. Collect ALL connected trunk & branch logs of this tree via generous BFS
    const visitedLogs = new Set<string>();
    const logs: { x: number; y: number; block: BlockId }[] = [];
    const logQueue: [number, number][] = [[baseX, baseY - 1]];
    while (logQueue.length > 0 && logs.length < 36) {
      const [cx, cy] = logQueue.shift()!;
      const k = `${cx},${cy}`;
      if (visitedLogs.has(k) || !inBounds(cx, cy)) continue;
      const blk = this.world.tiles[tileIndex(cx, cy)] as BlockId;
      if (blk === logBlock && Math.abs(cx - baseX) <= 6) {
        visitedLogs.add(k);
        logs.push({ x: cx, y: cy, block: blk });
        // Follow straight & diagonal upward branches
        logQueue.push(
          [cx, cy - 1],
          [cx - 1, cy - 1],
          [cx + 1, cy - 1],
          [cx - 1, cy],
          [cx + 1, cy]
        );
      }
    }
    if (logs.length === 0) return;

    // 2. Flood-fill ALL connected canopy leaves belonging to this tree so ZERO leaves stay floating!
    const visitedLeaves = new Set<string>();
    const leaves: { x: number; y: number; block: BlockId }[] = [];
    const leafQueue: [number, number][] = [];
    const isNearOurLog = (lx: number, ly: number, maxDist: number) => {
      for (const lg of logs) {
        if (Math.hypot(lx - lg.x, ly - lg.y) <= maxDist) return true;
      }
      return false;
    };
    const isCloserToOtherTree = (lx: number, ly: number) => {
      // Only stop canopy spread if a leaf is touching another tree's separate trunk
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1]]) {
        const nx = lx + dx;
        const ny = ly + dy;
        if (!inBounds(nx, ny)) continue;
        const nb = this.world.tiles[tileIndex(nx, ny)] as BlockId;
        if (this.isTreeLog(nb) && !visitedLogs.has(`${nx},${ny}`)) {
          return true;
        }
      }
      return false;
    };

    // Seed flood-fill from every leaf within 2 tiles of any trunk/branch log
    for (const lg of logs) {
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const lx = lg.x + dx;
          const ly = lg.y + dy;
          const k = `${lx},${ly}`;
          if (visitedLeaves.has(k) || !inBounds(lx, ly)) continue;
          const blk = this.world.tiles[tileIndex(lx, ly)] as BlockId;
          if (this.isTreeLeaf(blk)) {
            visitedLeaves.add(k);
            leaves.push({ x: lx, y: ly, block: blk });
            leafQueue.push([lx, ly]);
          }
        }
      }
    }

    // Expand across the entire connected canopy (up to 6.5 tiles from any log of this tree)
    while (leafQueue.length > 0 && leaves.length < 180) {
      const [cx, cy] = leafQueue.shift()!;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const lx = cx + dx;
          const ly = cy + dy;
          const k = `${lx},${ly}`;
          if (visitedLeaves.has(k) || !inBounds(lx, ly)) continue;
          if (!isNearOurLog(lx, ly, 6.5)) continue;
          const blk = this.world.tiles[tileIndex(lx, ly)] as BlockId;
          if (this.isTreeLeaf(blk) && !isCloserToOtherTree(lx, ly)) {
            visitedLeaves.add(k);
            leaves.push({ x: lx, y: ly, block: blk });
            leafQueue.push([lx, ly]);
          }
        }
      }
    }
    if (leaves.length < 3) return;

    // Remove tree blocks from world & spawn rotating FallingTreeEntity tipping away from player
    const blocks: { dx: number; dy: number; block: BlockId }[] = [];
    for (const lg of logs) {
      this.world.tiles[tileIndex(lg.x, lg.y)] = BlockId.AIR;
      this.syncTileUpdate(lg.x, lg.y, BlockId.AIR);
      blocks.push({ dx: lg.x - baseX, dy: lg.y - baseY, block: lg.block });
    }
    for (const lf of leaves) {
      this.world.tiles[tileIndex(lf.x, lf.y)] = BlockId.AIR;
      this.syncTileUpdate(lf.x, lf.y, BlockId.AIR);
      blocks.push({ dx: lf.x - baseX, dy: lf.y - baseY, block: lf.block });
    }
    const dir: 1 | -1 = this.player.x <= baseX + 0.5 ? 1 : -1;
    const style: FallingTreeEntity['style'] =
      logBlock === BlockId.BIRCH_LOG ? 'birch' :
      logBlock === BlockId.SPRUCE_LOG ? 'spruce' :
      logBlock === BlockId.ACACIA_LOG ? 'acacia' :
      logBlock === BlockId.CHERRY_LOG ? 'cherry' :
      logBlock === BlockId.DARK_OAK_LOG ? 'dark_oak' :
      logBlock === BlockId.MANGROVE_LOG ? 'mangrove' : 'oak';

    this.fallingTrees.push({
      id: this.nextEntityId++,
      pivotX: baseX,
      pivotY: baseY,
      dir,
      angle: 0,
      angularVel: dir * 0.45,
      fallenTime: 0,
      maxAngle: Math.PI * 0.49,
      style,
      blocks,
    });
    this.spawnFloatingText(baseX + 0.5, baseY - 1.4, 'RẮC! Cây đang đổ!', '#ffe27a');
  }

  private updateFallingTrees(dt: number) {
    for (let i = this.fallingTrees.length - 1; i >= 0; i--) {
      const ft = this.fallingTrees[i];
      if (Math.abs(ft.angle) < ft.maxAngle) {
        ft.angularVel += ft.dir * 5.6 * dt;
        ft.angle += ft.angularVel * dt;
        if (Math.abs(ft.angle) >= ft.maxAngle) {
          ft.angle = ft.dir * ft.maxAngle;
          this.trauma = Math.min(1, this.trauma + 0.25);
          // Impact burst & shatter into wood logs + saplings + apples at true rotated landing spots!
          const cosA = Math.cos(ft.angle);
          const sinA = Math.sin(ft.angle);
          for (const blk of ft.blocks) {
            const wx = ft.pivotX + 0.5 + blk.dx * cosA - blk.dy * sinA;
            const wy = ft.pivotY + 0.75 + Math.max(-2.5, (blk.dx * sinA + blk.dy * cosA) * 0.25);
            const def = BLOCK_DEFS[blk.block];
            if (!def) continue;
            if (this.isTreeLog(blk.block)) {
              if (def.drop) this.spawnDrop(wx, wy, { id: def.drop, count: 1 });
              this.spawnParticles(wx, wy, '#9e703f', 3, 3.2);
            } else if (this.isTreeLeaf(blk.block)) {
              if (Math.random() < 0.22) this.spawnDrop(wx, wy, { id: 'sapling', count: 1 });
              if (Math.random() < 0.12) this.spawnDrop(wx, wy, { id: 'apple', count: 1 });
              this.spawnParticles(wx, wy, blk.block === BlockId.CHERRY_LEAVES ? '#f7b2d0' : '#5a9c3b', 2, 2.8);
            }
          }
        }
      } else {
        ft.fallenTime += dt;
        if (ft.fallenTime >= 0.45) {
          this.fallingTrees.splice(i, 1);
        }
      }
    }
  }

  private tickCropsAndTrees() {
    // Scan window around player for growing wheat, melon stems, and saplings
    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y);
    for (let i = 0; i < 75; i++) {
      const tx = px + Math.floor((Math.random() - 0.5) * 64);
      const ty = py + Math.floor((Math.random() - 0.5) * 28);
      if (!inBounds(tx, ty)) continue;
      const b = this.world.tiles[tileIndex(tx, ty)] as BlockId;
      if (b === BlockId.WHEAT_0 || b === BlockId.WHEAT_1 || b === BlockId.WHEAT_2) {
        this.world.tiles[tileIndex(tx, ty)] = b + 1;
      } else if (b === BlockId.MELON_STEM && Math.random() < 0.28) {
        this.world.tiles[tileIndex(tx, ty)] = BlockId.MELON_BLOCK;
      } else if (b === BlockId.SAPLING && Math.random() < 0.22) {
        const biome = this.world.biomes[tx] ?? 'plains';
        placeTree(this.world.tiles, tx, ty, 4 + Math.floor(Math.random() * 2), this.getTreeStyleForBiome(biome));
      }
    }
  }

  private trySpawnHostiles() {
    if (this.peaceful) return;
    const hostileCount = this.mobs.filter((m) => m.hostile && m.deadTimer <= 0).length;
    if (hostileCount >= 10) return;

    const isNight = this.timeOfDay > 0.52 || this.timeOfDay < 0.04;
    const isUnderground = this.player.y > 46;
    if (!isNight && !isUnderground) return;

    const side = Math.random() > 0.5 ? 1 : -1;
    const sx = Math.floor(this.player.x + side * (16 + Math.floor(Math.random() * 14)));
    if (sx < 4 || sx >= this.world.width - 4) return;

    // Find a clear floor near player's Y level
    let spawnY = -1;
    const searchCenter = Math.floor(this.player.y);
    for (let y = Math.max(10, searchCenter - 12); y < Math.min(WORLD_H - 5, searchCenter + 12); y++) {
      const cur = this.getBlockAt(sx, y);
      const above = this.getBlockAt(sx, y - 1);
      const above2 = this.getBlockAt(sx, y - 2);
      if (isBlockSolid(cur) && above === BlockId.AIR && above2 === BlockId.AIR) {
        spawnY = y;
        break;
      }
    }
    if (spawnY === -1) return;

    // Keep village slightly safer directly next to iron golem
    if (Math.abs(sx - this.world.villageX) < 6 && isNight && Math.random() < 0.45) return;

    const roll = Math.random();
    const kind: MobKind =
      roll < 0.34 ? 'zombie' :
      roll < 0.58 ? 'skeleton' :
      roll < 0.78 ? 'creeper' :
      roll < 0.92 ? 'spider' : 'enderman';

    const specs: Record<string, { w: number; h: number; hp: number; neutral?: boolean }> = {
      zombie: { w: 0.7, h: 1.78, hp: 18 },
      skeleton: { w: 0.65, h: 1.75, hp: 14 },
      creeper: { w: 0.7, h: 1.7, hp: 16 },
      spider: { w: 1.0, h: 0.75, hp: 14 },
      enderman: { w: 0.72, h: 2.45, hp: 28, neutral: true },
    };
    const sp = specs[kind];
    this.mobs.push({
      id: this.nextEntityId++,
      kind,
      x: sx + 0.5,
      y: spawnY,
      vx: 0,
      vy: 0,
      w: sp.w,
      h: sp.h,
      hp: sp.hp,
      maxHp: sp.hp,
      facing: side > 0 ? -1 : 1,
      onGround: true,
      hostile: !sp.neutral,
      neutral: sp.neutral,
      angry: false,
      aiTimer: 1,
      aiDir: 0,
      walkCycle: 0,
      hitFlash: 0,
      attackCooldown: 0.8,
      telegraphTimer: 0,
      deadTimer: 0,
      homeX: sx + 0.5,
      squashX: 1,
      squashY: 1,
    });
  }

  private updateMobs(dt: number, allowHostileCombat: boolean) {
    const isDay = this.timeOfDay > 0.05 && this.timeOfDay < 0.50;

    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i];
      m.hitFlash = Math.max(0, m.hitFlash - dt);
      m.attackCooldown = Math.max(0, m.attackCooldown - dt);
      if (m.loveTimer && m.loveTimer > 0) {
        m.loveTimer = Math.max(0, m.loveTimer - dt);
        if (Math.random() < dt * 3.2) {
          this.spawnParticles(m.x + (Math.random() - 0.5) * 0.4, m.y - m.h - 0.15, '#ff4d79', 1, 1.4);
        }
      }
      if (m.breedCooldown && m.breedCooldown > 0) {
        m.breedCooldown = Math.max(0, m.breedCooldown - dt);
      }
      if (m.minerCraftTimer && m.minerCraftTimer > 0) {
        m.minerCraftTimer = Math.max(0, m.minerCraftTimer - dt);
      }
      if (m.retaliateTimer && m.retaliateTimer > 0) {
        m.retaliateTimer = Math.max(0, m.retaliateTimer - dt);
        if (m.retaliateTimer <= 0) m.targetMobId = null;
      }
      if (m.attackAnim && m.attackAnim > 0) {
        m.attackAnim = Math.max(0, m.attackAnim - dt);
      }
      m.squashX += (1 - m.squashX) * Math.min(1, dt * 10);
      m.squashY += (1 - m.squashY) * Math.min(1, dt * 10);

      if (m.deadTimer > 0) {
        m.deadTimer -= dt;
        if (m.deadTimer <= 0) this.mobs.splice(i, 1);
        continue;
      }

      // Despawn far-away hostiles so pool stays lean
      if ((m.hostile || m.neutral) && !m.tamed && Math.abs(m.x - this.player.x) > 68) {
        this.mobs.splice(i, 1);
        continue;
      }

      // Sunlight burns undead surface zombies/skeletons at dawn!
      if ((m.kind === 'zombie' || m.kind === 'skeleton') && isDay && m.y < 43) {
        m.burning = true;
        m.aiTimer -= dt;
        if (m.aiTimer <= 0) {
          m.aiTimer = 1.2;
          this.damageMob(m, 3, m.facing, false);
          if (m.deadTimer > 0) continue;
        }
      } else {
        m.burning = false;
      }

      // Preserve crisp knockback momentum (slowed inside water) so mobs visibly react when hit
      if (m.knockbackTimer && m.knockbackTimer > 0) {
        m.knockbackTimer = Math.max(0, m.knockbackTimer - dt);
        const kbFeet = this.getBlockAt(Math.floor(m.x), Math.floor(m.y - 0.2));
        const kbHead = this.getBlockAt(Math.floor(m.x), Math.floor(m.y - m.h * 0.78));
        m.inWater = kbFeet === BlockId.WATER || kbHead === BlockId.WATER;
        m.headInWater = kbHead === BlockId.WATER;
        m.vx *= Math.max(0, 1 - dt * (m.inWater ? 6.5 : 3.2));
        if (Math.random() < dt * 16) {
          this.spawnParticles(m.x, m.y - 0.35, m.inWater ? '#b8eeff' : '#e8dfd0', 1, 1.4);
        }
        const gravKb = m.inWater ? GRAVITY * 0.22 : m.kind === 'chicken' && m.vy > 0 ? GRAVITY * 0.35 : GRAVITY;
        m.vy = Math.min(m.inWater ? 2.6 : 20, m.vy + gravKb * dt);
        const kbSwim = computeMobSwimAction({
          kind: m.kind,
          inWater: Boolean(m.inWater),
          headInWater: Boolean(m.headInWater),
          currentVy: m.vy,
          blockedX: false,
          aiDir: m.aiDir,
          sleeping: m.sleeping,
        });
        if (kbSwim.targetVy !== null) m.vy = kbSwim.targetVy;
        if (m.headInWater) {
          const mOx = stepOxygenState({
            oxygen: m.oxygen ?? MAX_OXYGEN,
            maxOxygen: m.maxOxygen ?? MAX_OXYGEN,
            headInWater: true,
            drownTimer: m.drownTimer ?? 0,
            dt,
          });
          m.oxygen = mOx.nextOxygen;
          m.drownTimer = mOx.nextDrownTimer;
        }
        this.moveEntityWithCollisions(m, dt);
        continue;
      }

      const distToPlayer = Math.hypot(this.player.x - m.x, this.player.y - m.y);
      const isAggressive =
        !m.tamed && !this.peaceful && (m.hostile || m.angry) && allowHostileCombat && this.mode === 'survival';

      // Minecraft-style spatial ambient vocalizations for ALL nearby animals, villagers, golems & mobs!
      const isAnimal = isTameableAnimal(m.kind);
      if (distToPlayer < (isAnimal ? 19 : 17) && !m.sleeping) {
        const sp = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, isAnimal ? 19 : 17);
        const lastPlayed = this.mobVoiceCooldowns.get(m.id) ?? -999;
        if (isAnimal && this.ambientAnimalSoundCooldown <= 0) {
          if (this.elapsed - lastPlayed >= 6.5 && Math.random() < dt * 1.15) {
            this.mobVoiceCooldowns.set(m.id, this.elapsed);
            this.ambientAnimalSoundCooldown = 2.4 + Math.random() * 2.1;
            audio.mobVoice(m.kind, 'ambient', sp.pan, Math.max(0.18, sp.volume));
          }
        } else if (!isAnimal && this.ambientMobSoundCooldown <= 0) {
          if (this.elapsed - lastPlayed >= 8.5 && Math.random() < dt * 0.72) {
            this.mobVoiceCooldowns.set(m.id, this.elapsed);
            this.ambientMobSoundCooldown = 3.2 + Math.random() * 2.6;
            audio.mobVoice(m.kind, 'ambient', sp.pan, Math.max(0.16, sp.volume));
          }
        }
      }

      if (m.kind === 'villager') {
        if (m.wakeTimer && m.wakeTimer > 0) m.wakeTimer = Math.max(0, m.wakeTimer - dt);
        if (m.fleeTimer && m.fleeTimer > 0) {
          m.fleeTimer = Math.max(0, m.fleeTimer - dt);
          m.sleeping = false;
          const fleeDir = m.x >= this.player.x ? 1 : -1;
          m.vx = fleeDir * 3.8;
          m.facing = fleeDir;
        } else {
          const isStormy = this.weather === 'rain' || this.weather === 'thunder';
          const goHome = isVillagerGoHomeTime(this.timeOfDay) || isStormy;
          let hasValidBed = false;
          if (goHome && !(m.wakeTimer && m.wakeTimer > 0) && isVillagerGoHomeTime(this.timeOfDay)) {
            // Each villager goes back to their OWN house & unshared bed at dusk/night!
            if (
              m.bedX !== undefined &&
              m.bedY !== undefined &&
              this.getBlockAt(m.bedX, m.bedY) === BlockId.BED &&
              !isBedClaimedByOther(m.bedX, m.bedY, m.id, this.mobs, this.player)
            ) {
              hasValidBed = true;
            } else {
              m.bedX = undefined;
              m.bedY = undefined;
              const found = this.findNearestBed(m.homeX, m.y, m.id);
              if (found) {
                m.bedX = found.x;
                m.bedY = found.y;
                hasValidBed = true;
              } else {
                hasValidBed = false;
              }
            }
          }
          const targetX = hasValidBed && m.bedX !== undefined ? m.bedX + 0.5 : m.homeX;
          const targetY = hasValidBed && m.bedY !== undefined ? m.bedY + 1 : m.y;
          const sleepState = shouldVillagerSleep({
            isNight: goHome,
            wakeTimer: m.wakeTimer ?? 0,
            hasValidBed,
            distX: targetX - m.x,
            distY: targetY - m.y,
          });
          if (sleepState === 'sleep') {
            m.x = targetX;
            m.y = targetY;
            m.vx = 0;
            m.vy = 0;
            m.sleeping = true;
            m.facing = 1;
          } else if (sleepState === 'walk_to_bed') {
            m.sleeping = false;
            const dx = targetX - m.x;
            const dir: 1 | -1 = dx >= 0 ? 1 : -1;
            m.facing = dir;
            m.vx = dir * 2.15;
          } else {
            m.sleeping = false;
            if (goHome && !hasValidBed) {
              // No bed in own home: walk home & guard inside near homeX
              const dxHome = m.homeX - m.x;
              if (Math.abs(dxHome) > 2.2) {
                const dir: 1 | -1 = dxHome >= 0 ? 1 : -1;
                m.vx = dir * 1.85;
                m.facing = dir;
              } else {
                m.aiTimer -= dt;
                if (m.aiTimer <= 0) {
                  m.aiTimer = 2 + Math.random() * 3;
                  m.aiDir = Math.abs(dxHome) > 1.5 ? (dxHome >= 0 ? 1 : -1) : Math.random() < 0.35 ? -1 : Math.random() < 0.7 ? 1 : 0;
                }
                m.vx = m.aiDir * 1.0;
                if (m.aiDir !== 0) m.facing = m.aiDir;
              }
            } else {
              // Daytime: villagers work around their own workX station, greet player, and chat with each other!
              const workAnchor = m.workX ?? m.homeX;
              if (m.chatTimer && m.chatTimer > 0) {
                m.chatTimer = Math.max(0, m.chatTimer - dt);
                if (m.chatTimer <= 0) m.chatBubble = null;
              }
              if (m.chatCooldown && m.chatCooldown > 0) {
                m.chatCooldown = Math.max(0, m.chatCooldown - dt);
              }
              if (m.chatReplyDelay && m.chatReplyDelay > 0) {
                m.chatReplyDelay -= dt;
                if (m.chatReplyDelay <= 0 && m.chatReplyText) {
                  m.chatBubble = m.chatReplyText;
                  m.chatTimer = 3.2;
                  m.chatReplyText = null;
                  m.chatReplyDelay = 0;
                  if (distToPlayer < 18) {
                    const spR = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 18);
                    audio.mobVoice('villager', 'ambient', spR.pan, Math.max(0.22, spR.volume * 0.85));
                  }
                }
              }

              // Mutual greeting with Player
              if (distToPlayer < 3.4) {
                m.vx = 0;
                m.facing = this.player.x >= m.x ? 1 : -1;
                if ((m.chatCooldown ?? 0) <= 0 && !m.chatBubble) {
                  const dlg = pickVillagerDialogue({
                    audience: 'player',
                    profession: m.profession,
                    isNight: goHome,
                    weather: this.weather,
                    seedIndex: m.id + this.day + Math.floor(this.elapsed * 0.5),
                  });
                  m.chatBubble = dlg.text;
                  m.chatTimer = 3.4;
                  m.chatCooldown = 14 + Math.random() * 8;
                  const spP = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 16);
                  audio.mobVoice('villager', 'ambient', spP.pan, Math.max(0.28, spP.volume * 0.9));
                }
              } else {
                // Villager-to-Villager social chatting when meeting another awake villager
                let peerChatting = false;
                if (!goHome && (m.chatCooldown ?? 0) <= 0 && !m.chatBubble && !m.chatReplyText) {
                  for (const other of this.mobs) {
                    if (
                      other.id === m.id ||
                      other.kind !== 'villager' ||
                      other.deadTimer > 0 ||
                      other.sleeping ||
                      (other.fleeTimer ?? 0) > 0 ||
                      (other.chatCooldown ?? 0) > 0 ||
                      other.chatBubble ||
                      other.chatReplyText
                    ) {
                      continue;
                    }
                    if (Math.abs(other.x - m.x) <= 3.4 && Math.abs(other.y - m.y) < 1.8) {
                      const dlg = pickVillagerDialogue({
                        audience: 'villager',
                        seedIndex: m.id + other.id + this.day + Math.floor(this.elapsed * 0.3),
                      });
                      m.vx = 0;
                      other.vx = 0;
                      m.facing = other.x >= m.x ? 1 : -1;
                      other.facing = m.x >= other.x ? 1 : -1;
                      m.chatBubble = dlg.text;
                      m.chatTimer = 3.2;
                      m.chatCooldown = 16 + Math.random() * 10;
                      other.chatReplyText = dlg.reply ?? 'Chào bác nhé!';
                      other.chatReplyDelay = 1.65;
                      other.chatCooldown = 16 + Math.random() * 10;
                      peerChatting = true;
                      if (distToPlayer < 18) {
                        const spV = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 18);
                        audio.mobVoice('villager', 'ambient', spV.pan, Math.max(0.22, spV.volume * 0.85));
                      }
                      break;
                    }
                  }
                }
                if (!peerChatting && (m.chatBubble || m.chatReplyText)) {
                  // Briefly pause & chat with partner instead of walking away mid-sentence
                  m.vx = 0;
                } else if (!peerChatting) {
                  const station = this.findVillagerWorkstation(m);
                  if (station) {
                    const dx = station.x + 0.5 - m.x;
                    if (Math.abs(dx) > 1.2) {
                      const dir: 1 | -1 = dx >= 0 ? 1 : -1;
                      m.facing = dir;
                      m.vx = dir * 1.7;
                    } else {
                      m.vx = 0;
                      m.facing = dx >= 0 ? 1 : -1;
                      m.aiTimer -= dt;
                      if (m.aiTimer <= 0) {
                        m.aiTimer = station.kind === 'repair' || station.kind === 'clear_grass' ? 1.8 : 3.0 + Math.random() * 2.4;
                        this.performVillagerJob(m, station);
                      }
                    }
                  } else {
                    m.aiTimer -= dt;
                    if (m.aiTimer <= 0) {
                      m.aiTimer = 2 + Math.random() * 3.5;
                      if (Math.abs(m.x - workAnchor) > 6) {
                        m.aiDir = m.x > workAnchor ? -1 : 1;
                      } else {
                        const r = Math.random();
                        m.aiDir = r < 0.35 ? -1 : r < 0.7 ? 1 : 0;
                      }
                    }
                    m.vx = m.aiDir * 1.4;
                    if (m.aiDir !== 0) m.facing = m.aiDir;
                  }
                }
              }
            }
          }
        }

        // Open doors ahead and close them behind after walking into/out of a house
        const doorPlan = planVillagerDoorAction({
          x: m.x,
          y: m.y,
          vx: m.vx,
          facing: m.facing,
          sleeping: Boolean(m.sleeping),
          lastDoorX: m.lastDoorX,
          lastDoorY: m.lastDoorY,
          getBlock: (tx, ty) => (inBounds(tx, ty) ? this.getBlockAt(tx, ty) : BlockId.AIR),
          isDoorwayOccupied: (tx, ty) => {
            const cx = tx + 0.5;
            const cy = ty + 1;
            if (Math.abs(this.player.x - cx) < 0.85 && Math.abs(this.player.y - cy) < 1.5) return true;
            return this.mobs.some(
              (o) =>
                o.id !== m.id &&
                o.deadTimer <= 0 &&
                Math.abs(o.x - cx) < 0.8 &&
                Math.abs(o.y - cy) < 1.5
            );
          },
        });
        if (doorPlan.openTile) {
          const { x: dxTile, y: dyTile } = doorPlan.openTile;
          this.world.tiles[tileIndex(dxTile, dyTile)] = BlockId.DOOR_OPEN;
          if (Math.hypot(dxTile + 0.5 - this.player.x, dyTile + 0.5 - this.player.y) < 18) {
            audio.door(true);
          }
        }
        if (doorPlan.closeTile) {
          const { x: dxTile, y: dyTile } = doorPlan.closeTile;
          this.world.tiles[tileIndex(dxTile, dyTile)] = BlockId.DOOR_CLOSED;
          if (Math.hypot(dxTile + 0.5 - this.player.x, dyTile + 0.5 - this.player.y) < 18) {
            audio.door(false);
          }
        }
        m.lastDoorX = doorPlan.nextLastDoor?.x;
        m.lastDoorY = doorPlan.nextLastDoor?.y;
      } else if (m.kind === 'iron_golem') {
        // Iron Golems NEVER hold grudges against the player; they strictly protect villagers from hostile monsters!
        m.angry = false;
        const targetHostile = pickGolemTarget(m, this.mobs, 24, 16);
        if (targetHostile) {
          const distH = Math.hypot(targetHostile.x - m.x, targetHostile.y - m.y);
          const dir = targetHostile.x >= m.x ? 1 : -1;
          m.facing = dir;
          m.vx = dir * 4.2;
          if (distH < 2.2 && m.attackCooldown <= 0) {
            m.attackCooldown = 0.9;
            m.attackAnim = 0.52;
            const spG = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 22);
            audio.mobVoice('iron_golem', 'hurt', spG.pan, Math.max(0.3, spG.volume));
            this.damageMob(targetHostile, 13, dir, false, m.id);
            targetHostile.vy = -9.8;
            this.spawnParticles(targetHostile.x, targetHostile.y - 0.6, '#f0f4ff', 9, 5.4);
          }
        } else {
          m.aiTimer -= dt;
          if (m.aiTimer <= 0) {
            m.aiTimer = 2.4 + Math.random() * 2.6;
            if (Math.abs(m.x - m.homeX) > 20) m.aiDir = m.x > m.homeX ? -1 : 1;
            else m.aiDir = Math.random() < 0.5 ? -1 : 1;
          }
          m.vx = m.aiDir * 1.7;
          if (m.aiDir !== 0) m.facing = m.aiDir;
        }
      } else if (m.targetMobId) {
        // Mob-vs-mob retaliation: chase and fight the mob that attacked us!
        const rival = resolveMobRetaliationTarget(m, this.mobs, 26);
        if (!rival) {
          m.targetMobId = null;
          m.retaliateTimer = 0;
        } else {
          const distR = Math.hypot(rival.x - m.x, rival.y - m.y);
          const dir = rival.x >= m.x ? 1 : -1;
          m.facing = dir;
          const speed =
            m.kind === 'spider'
              ? 4.1
              : m.kind === 'enderman'
                ? 4.3
                : m.kind === 'wolf'
                  ? 4.0
                  : m.kind === 'polar_bear'
                    ? 3.1
                    : m.kind === 'chicken'
                      ? 2.4
                      : 3.2;
          m.vx = dir * speed;
          if (distR < 1.8 && m.attackCooldown <= 0) {
            m.attackCooldown = m.kind === 'spider' || m.kind === 'wolf' ? 0.85 : 1.05;
            m.attackAnim = 0.42;
            const atkDmg =
              m.kind === 'polar_bear'
                ? 6
                : m.kind === 'enderman'
                  ? 5
                  : m.kind === 'wolf'
                    ? 4
                    : m.kind === 'zombie' || m.kind === 'spider'
                      ? 3
                      : 2;
            this.damageMob(rival, atkDmg, dir, false, m.id);
          }
        }
      } else if (!isAggressive) {
        if (m.tamed) {
          // Love-mode tamed adult animals seek a matching-species partner & birth a cute chibi baby!
          let breedingHandled = false;
          if (!m.isBaby && (m.loveTimer ?? 0) > 0 && !m.sitting) {
            const partner = findBreedingPartner(m, this.mobs, 12);
            if (partner) {
              breedingHandled = true;
              const dxMate = partner.x - m.x;
              const distMate = Math.hypot(dxMate, partner.y - m.y);
              const dirMate: 1 | -1 = dxMate >= 0 ? 1 : -1;
              m.facing = dirMate;
              m.vx = dirMate * 2.9;
              if (distMate <= 1.85) {
                m.loveTimer = 0;
                partner.loveTimer = 0;
                m.breedCooldown = BREED_COOLDOWN_SEC;
                partner.breedCooldown = BREED_COOLDOWN_SEC;
                const baby = createBabyMobFromParents(m, partner, this.nextEntityId++);
                this.mobs.push(baby);
                this.spawnParticles(baby.x, baby.y - baby.h, '#ff4d79', 14, 4.4);
                this.spawnFloatingText(baby.x, baby.y - 1.2, '♥ Bé mới chào đời!', '#ff99c2');
                this.showToast(`Chúc mừng! Bé ${getMobDisplayName(m.kind)} vừa chào đời!`);
                const spBaby = computeSpatialAudio(baby.x - this.player.x, baby.y - this.player.y, 16);
                audio.mobVoice(m.kind, 'ambient', spBaby.pan, Math.max(0.45, spBaby.volume));
                this.emitSnapshot(true);
              }
            }
          }
          // ALL non-sitting tamed pets protect the player against nearby hostile monsters!
          if (!breedingHandled && !m.sitting && !this.peaceful) {
            let closestHostile: MobEntity | null = null;
            let closestD = 14;
            for (const other of this.mobs) {
              if (!other.hostile || other.deadTimer > 0) continue;
              const d = Math.hypot(other.x - this.player.x, other.y - this.player.y);
              if (d < closestD) {
                closestD = d;
                closestHostile = other;
              }
            }
            if (closestHostile) {
              m.targetMobId = closestHostile.id;
              m.retaliateTimer = 10;
            }
          }
          if (!breedingHandled) {
            const follow = computeTamedFollowVx({
              mobX: m.x,
              playerX: this.player.x,
              sitting: m.sitting,
              speed: m.kind === 'wolf' || m.kind === 'fox' || m.kind === 'ocelot' ? 4.2 : 3.2,
            });
            if (follow.shouldTeleport && !m.sitting) {
              m.x = this.player.x - this.player.facing * 2.0;
              m.y = this.player.y;
              m.vx = 0;
              m.vy = 0;
            } else {
              m.vx = follow.vx;
              if (follow.facing) m.facing = follow.facing;
            }
          }
        } else if (m.fleeTimer && m.fleeTimer > 0) {
          m.fleeTimer = Math.max(0, m.fleeTimer - dt);
          m.vx = m.aiDir * 3.4;
          if (m.aiDir !== 0) m.facing = m.aiDir;
        } else {
          // Passive animals wander gently; pack species drift loosely toward nearby packmates
          const beh = ANIMAL_BEHAVIOR_CONFIG[m.kind];
          m.aiTimer -= dt;
          if (m.aiTimer <= 0) {
            m.aiTimer = 1.5 + Math.random() * 3.5;
            if (beh?.pack) {
              let nearestMate: MobEntity | null = null;
              let bestD = 18;
              for (const other of this.mobs) {
                if (other.id === m.id || other.kind !== m.kind || other.tamed || other.deadTimer > 0) continue;
                const d = Math.hypot(other.x - m.x, other.y - m.y);
                if (d < bestD) {
                  bestD = d;
                  nearestMate = other;
                }
              }
              if (nearestMate && bestD > 5.0) {
                m.aiDir = nearestMate.x >= m.x ? 1 : -1;
              } else {
                const r = Math.random();
                m.aiDir = r < 0.35 ? -1 : r < 0.7 ? 1 : 0;
              }
            } else {
              const r = Math.random();
              m.aiDir = r < 0.35 ? -1 : r < 0.7 ? 1 : 0;
            }
          }
          m.vx = m.aiDir * (m.kind === 'chicken' || m.kind === 'rabbit' || m.kind === 'frog' ? 1.7 : 1.3);
          if (m.aiDir !== 0) m.facing = m.aiDir;
        }
      } else if (isTameableAnimal(m.kind) && m.angry) {
        // Provoked wild animal (solo or pack) chases & counter-attacks the player
        if (distToPlayer > 28) {
          m.angry = false;
          m.vx = 0;
        } else {
          const beh = ANIMAL_BEHAVIOR_CONFIG[m.kind];
          const dir = this.player.x >= m.x ? 1 : -1;
          m.facing = dir;
          const speed = beh?.speed ?? 3.4;
          const reach =
            m.kind === 'polar_bear' || m.kind === 'horse' || m.kind === 'camel' || m.kind === 'llama'
              ? 1.75
              : 1.45;
          m.vx = dir * speed;
          if (m.onGround && (m.kind === 'wolf' || m.kind === 'fox' || m.kind === 'goat') && distToPlayer > 2.2 && distToPlayer < 5.5 && Math.random() < dt * 1.4) {
            m.vy = -7.6;
          }
          if (distToPlayer < reach && m.attackCooldown <= 0) {
            m.attackCooldown = 1.05;
            m.attackAnim = 0.4;
            this.damagePlayer(
              beh?.damage ?? 2,
              dir,
              `Bạn bị ${getMobDisplayName(m.kind)} hạ gục!`,
              false,
              m.id
            );
          }
        }
      } else if (m.kind === 'zombie' || m.kind === 'enderman') {
        // Chaser / Melee
        const dir = this.player.x >= m.x ? 1 : -1;
        m.facing = dir;
        const speed = m.kind === 'enderman' ? 4.2 : 2.5;
        m.vx = distToPlayer < 18 ? dir * speed : 0;
        if (distToPlayer < 1.35 && m.attackCooldown <= 0) {
          m.attackCooldown = 1.15;
          m.attackAnim = 0.42;
          this.damagePlayer(
            m.kind === 'enderman' ? 5 : 3,
            dir,
            `Bạn bị ${m.kind === 'enderman' ? 'Enderman' : 'Thây ma'} hạ gục!`,
            false,
            m.id
          );
        }
      } else if (m.kind === 'spider') {
        // Fast leaping flanker
        const dir = this.player.x >= m.x ? 1 : -1;
        m.facing = dir;
        m.vx = distToPlayer < 18 ? dir * 3.9 : 0;
        if (m.onGround && distToPlayer > 2 && distToPlayer < 6 && Math.random() < dt * 1.8) {
          m.vy = -8.2;
          m.vx = dir * 7.2;
          m.attackAnim = 0.4;
        }
        if (distToPlayer < 1.4 && m.attackCooldown <= 0) {
          m.attackCooldown = 0.95;
          m.attackAnim = 0.4;
          this.damagePlayer(2, dir, 'Bạn bị Nhện cắn gục!', false, m.id);
        }
      } else if (m.kind === 'skeleton') {
        // Ranged kiter with visible bow aim telegraph!
        const dir = this.player.x >= m.x ? 1 : -1;
        m.facing = dir;
        if (distToPlayer < 5.5) {
          m.vx = -dir * 2.1; // backs up to keep range
        } else if (distToPlayer > 11 && distToPlayer < 22) {
          m.vx = dir * 2.2;
        } else {
          m.vx = 0;
        }
        if (distToPlayer < 15 && m.attackCooldown <= 0) {
          if (m.telegraphTimer <= 0) {
            m.telegraphTimer = 0.65; // aim telegraph
          } else {
            m.telegraphTimer -= dt;
            if (m.telegraphTimer <= 0) {
              m.attackCooldown = 2.4;
              m.attackAnim = 0.35;
              const dx = this.player.x - m.x;
              const dy = this.player.y - 1.0 - (m.y - 1.1);
              const len = Math.hypot(dx, dy) || 1;
              this.projectiles.push({
                id: this.nextEntityId++,
                x: m.x,
                y: m.y - 1.1,
                vx: (dx / len) * 12,
                vy: (dy / len) * 12 - 1.2,
                fromPlayer: false,
                damage: 3,
                life: 3.0,
                angle: Math.atan2(dy, dx),
              });
              const spBow = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 20);
              audio.bowShoot(spBow.pan, Math.max(0.25, spBow.volume));
            }
          }
        } else {
          m.telegraphTimer = 0;
        }
      } else if (m.kind === 'creeper') {
        // Stealth stalker: only starts fuse when very close; smoothly defuses if player escapes!
        const dir = this.player.x >= m.x ? 1 : -1;
        m.facing = dir;
        const fuse = stepCreeperFuse({
          distToPlayer,
          telegraphTimer: m.telegraphTimer,
          dt,
        });
        m.telegraphTimer = fuse.nextTimer;
        if (fuse.shouldHiss) {
          const spCr = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 18);
          audio.creeperHiss(spCr.pan, Math.max(0.35, spCr.volume));
        }
        if (fuse.shouldExplode) {
          this.explode(m.x, m.y - 0.7, 3.2);
          this.mobs.splice(i, 1);
          continue;
        }
        if (fuse.fusing) {
          m.vx = 0;
        } else if (distToPlayer < 16) {
          m.vx = dir * 2.3;
        } else {
          m.vx = 0;
        }
      }

      // Underwater swimming slowdown, buoyancy, bubbles & drowning for ALL mobs like Minecraft!
      const wasMobInWater = Boolean(m.inWater);
      const feetBlock = this.getBlockAt(Math.floor(m.x), Math.floor(m.y - 0.25));
      const headBlock = this.getBlockAt(Math.floor(m.x), Math.floor(m.y - m.h * 0.78));
      const mobInWater = feetBlock === BlockId.WATER || headBlock === BlockId.WATER;
      const mobHeadInWater = headBlock === BlockId.WATER;
      m.inWater = mobInWater;
      m.headInWater = mobHeadInWater;

      if (mobInWater) {
        m.vx *= WATER_SPEED_MULT;
        m.swimCycle = (m.swimCycle ?? 0) + dt * (Math.abs(m.vx) > 0.12 ? 7.0 : 3.2);
        if (!wasMobInWater) {
          this.spawnParticles(m.x, m.y - 0.3, '#9ce0ff', 5, 2.8);
        } else if (Math.random() < dt * (Math.abs(m.vx) > 0.12 ? 5.5 : 2.2)) {
          this.spawnParticles(m.x + (Math.random() - 0.5) * 0.5, m.y - m.h * 0.65, '#d8f4ff', 1, 1.0);
        }
      }

      // Minecraft-style oxygen drain & drowning damage (Iron Golems sink without drowning!)
      if (m.kind !== 'iron_golem') {
        const maxMobOx = m.maxOxygen ?? MAX_OXYGEN;
        const mobOxRes = stepOxygenState({
          oxygen: m.oxygen ?? maxMobOx,
          maxOxygen: maxMobOx,
          headInWater: mobHeadInWater,
          drownTimer: m.drownTimer ?? 0,
          dt,
        });
        m.maxOxygen = maxMobOx;
        m.oxygen = mobOxRes.nextOxygen;
        m.drownTimer = mobOxRes.nextDrownTimer;
        if (mobOxRes.shouldDrownDamage && m.deadTimer <= 0) {
          m.hp -= DROWN_DAMAGE;
          m.hitFlash = 0.16;
          m.squashX = 1.15;
          m.squashY = 0.85;
          this.spawnFloatingText(m.x, m.y - m.h - 0.2, `-${DROWN_DAMAGE}`, '#6bd8ff');
          this.spawnParticles(m.x, m.y - m.h * 0.75, '#a8ecff', 7, 2.8);
          if (Math.hypot(m.x - this.player.x, m.y - this.player.y) < 18) {
            const spD = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 18);
            audio.mobVoice(m.kind, m.hp <= 0 ? 'death' : 'hurt', spD.pan, Math.max(0.25, spD.volume));
          }
          if (m.hp <= 0) {
            m.deadTimer = 0.42;
            this.dropMobLoot(m);
            continue;
          }
        }
      }

      // Cactus prick damage for mobs/animals walking past cacti (half a heart = 1 HP)
      if ((m.cactusCooldown ?? 0) > 0) {
        m.cactusCooldown = Math.max(0, (m.cactusCooldown ?? 0) - dt);
      } else if (m.deadTimer <= 0) {
        const cactusX = isEntityTouchingCactus(m.x, m.y, m.w, m.h, (tx, ty) =>
          this.getBlockAt(tx, ty)
        );
        if (cactusX !== null) {
          const pushDir = m.x >= cactusX ? 1 : -1;
          m.cactusCooldown = 0.65;
          m.hp -= CACTUS_DAMAGE;
          m.hitFlash = 0.16;
          m.vx = pushDir * 3.0;
          m.vy = Math.min(m.vy, -2.5);
          m.squashX = 1.14;
          m.squashY = 0.86;
          this.spawnFloatingText(m.x, m.y - m.h - 0.2, `-${CACTUS_DAMAGE}`, '#82e056');
          this.spawnParticles(m.x, m.y - m.h * 0.5, '#59a637', 5, 2.6);
          if (Math.hypot(m.x - this.player.x, m.y - this.player.y) < 18) {
            const spC = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 18);
            audio.mobVoice(m.kind, m.hp <= 0 ? 'death' : 'hurt', spC.pan, Math.max(0.2, spC.volume));
          }
          if (m.hp <= 0) {
            m.deadTimer = 0.42;
            this.dropMobLoot(m);
            continue;
          }
        }
      }

      // Flying/hovering AI for parrots, bees, and bats; smooth aquatic AI for dolphins/axolotls/turtles
      const isFlyer = m.kind === 'parrot' || m.kind === 'bee' || m.kind === 'bat';
      const isSwimmer = m.kind === 'dolphin' || m.kind === 'axolotl' || m.kind === 'turtle';
      if (isFlyer && !m.sitting) {
        const hoverPhase = this.elapsed * (m.kind === 'bee' ? 5.2 : m.kind === 'bat' ? 6.8 : 3.2) + m.id * 1.7;
        const groundYBelow = this.getSurfaceYAtTile(Math.floor(m.x));
        const targetAlt =
          m.kind === 'bat'
            ? Math.min(WORLD_H - 12, groundYBelow + 3 + Math.sin(hoverPhase * 0.4) * 2.5)
            : groundYBelow - (m.kind === 'bee' ? 2.1 : 2.8) + Math.sin(hoverPhase) * 0.65;
        const dyAlt = targetAlt - m.y;
        m.vy = Math.max(-4.2, Math.min(4.2, dyAlt * 2.4 + Math.sin(hoverPhase * 1.3) * 0.8));
      } else if (isSwimmer && mobInWater) {
        const swimWave = Math.sin(this.elapsed * 2.2 + m.id) * 1.6;
        m.vy = m.kind === 'dolphin' && Math.random() < dt * 0.45 && !mobHeadInWater ? -5.8 : swimWave;
      } else {
        // Gravity, active upward swimming to surface, and smart obstacle jumping
        const grav = mobInWater ? GRAVITY * 0.22 : m.kind === 'chicken' && m.vy > 0 ? GRAVITY * 0.35 : GRAVITY;
        m.vy = Math.min(mobInWater ? 2.6 : 20, m.vy + grav * dt);

        const preSwim = computeMobSwimAction({
          kind: m.kind,
          inWater: mobInWater,
          headInWater: mobHeadInWater,
          currentVy: m.vy,
          blockedX: false,
          aiDir: m.aiDir,
          sleeping: m.sleeping,
        });
        if (preSwim.targetVy !== null) {
          m.vy = preSwim.targetVy;
        }
        if (preSwim.steerDir !== null && m.kind !== 'villager') {
          m.aiDir = preSwim.steerDir;
          m.facing = preSwim.steerDir;
          m.vx = preSwim.steerDir * (m.kind === 'chicken' ? 1.5 : 1.35) * WATER_SPEED_MULT;
        }
      }

      // Smart navigation for animals, villagers, and Iron Golems; hostile monsters remain intentionally simple
      if (isSmartFriendlyMob(m.kind) && !isFlyer && !m.sleeping) {
        let nearbyThreatX: number | null = null;
        if (!m.angry && m.kind !== 'iron_golem' && !m.tamed) {
          let bestThreatDist = 8.5;
          for (const other of this.mobs) {
            if (!other.hostile || other.deadTimer > 0) continue;
            const dxThreat = Math.abs(other.x - m.x);
            if (dxThreat < bestThreatDist && Math.abs(other.y - m.y) < 3.5) {
              bestThreatDist = dxThreat;
              nearbyThreatX = other.x;
            }
          }
        }

        const isPrecip = this.weather === 'rain' || this.weather === 'thunder';
        let isSheltered = true;
        let nearbyShelterX: number | null = null;
        if (isPrecip && !m.tamed && !m.angry) {
          const wind = getWeatherWindVector(this.weather, this.elapsed);
          isSheltered = checkWeatherShelter({
            x: m.x,
            y: m.y,
            h: m.h,
            windVx: wind.vx,
            windVy: wind.vy,
            maxDist: 28,
            getBlock: (tx, ty) => (inBounds(tx, ty) ? this.getBlockAt(tx, ty) : BlockId.AIR),
          }).sheltered;
          if (!isSheltered) {
            const baseTx = Math.floor(m.x);
            const headTy = Math.floor(m.y - m.h);
            let bestShelterDist = 99;
            for (let dx = -9; dx <= 9; dx++) {
              const qx = baseTx + dx;
              if (!inBounds(qx, headTy)) continue;
              for (let dy = 1; dy <= 10; dy++) {
                const qy = headTy - dy;
                if (qy < 0) break;
                if (doesBlockWeather(this.getBlockAt(qx, qy))) {
                  if (Math.abs(dx) < bestShelterDist) {
                    bestShelterDist = Math.abs(dx);
                    nearbyShelterX = qx + 0.5;
                  }
                  break;
                }
              }
            }
          }
        }

        let nearbyForageX: number | null = null;
        if (
          !m.tamed &&
          !m.angry &&
          !isPrecip &&
          (m.kind === 'cow' ||
            m.kind === 'sheep' ||
            m.kind === 'pig' ||
            m.kind === 'mooshroom' ||
            m.kind === 'bee' ||
            m.kind === 'rabbit' ||
            m.kind === 'goat')
        ) {
          const baseTx = Math.floor(m.x);
          const baseTy = Math.floor(m.y - 0.3);
          let bestForageDist = 99;
          for (let dx = -6; dx <= 6; dx++) {
            const qx = baseTx + dx;
            for (let dy = -1; dy <= 1; dy++) {
              const qy = baseTy + dy;
              if (!inBounds(qx, qy)) continue;
              const blk = this.getBlockAt(qx, qy);
              const good =
                blk === BlockId.FLOWER_RED ||
                blk === BlockId.FLOWER_YELLOW ||
                (m.kind !== 'bee' && blk === BlockId.TALL_GRASS);
              if (good && Math.abs(dx) < bestForageDist) {
                bestForageDist = Math.abs(dx);
                nearbyForageX = qx + 0.5;
              }
            }
          }
        }

        const smart = assessSmartMobNavigation({
          kind: m.kind,
          x: m.x,
          y: m.y,
          vx: m.vx,
          onGround: m.onGround,
          inWater: mobInWater,
          angry: m.angry,
          tamed: m.tamed,
          sleeping: m.sleeping,
          weather: this.weather,
          nearbyThreatX,
          nearbyForageX,
          nearbyShelterX,
          isSheltered,
          getBlock: (tx, ty) => (inBounds(tx, ty) ? this.getBlockAt(tx, ty) : BlockId.AIR),
        });

        if (smart.steerDir !== null) {
          m.aiDir = smart.steerDir;
          m.facing = smart.steerDir;
          const steerSpeed =
            smart.reason === 'threat'
              ? 3.4
              : smart.reason === 'shelter'
                ? Math.max(Math.abs(m.vx), 2.1)
                : Math.max(Math.abs(m.vx), 1.4);
          m.vx = smart.steerDir * steerSpeed;
        }
        if (smart.shouldJumpGap && m.onGround && !mobInWater) {
          m.vy = m.kind === 'goat' ? -11.4 : m.kind === 'horse' ? -10.5 : m.kind === 'iron_golem' ? -9.8 : -9.4;
        }
      }

      const desiredVx = m.vx;
      const moveRes = this.moveEntityWithCollisions(m, dt);
      const canTurnAround = !m.hostile && !m.angry && !(m.fleeTimer && m.fleeTimer > 0) && m.kind !== 'iron_golem';
      const action = computeMobObstacleAction({
        desiredVx,
        blockedX: moveRes.blockedX,
        onGround: m.onGround,
        inWater: mobInWater,
        sleeping: m.sleeping,
        stuckTimer: m.stuckTimer ?? 0,
        dt,
        canTurnAround,
      });
      m.stuckTimer = action.nextStuckTimer;
      if (action.shouldJump && !isFlyer) {
        m.vy = m.kind === 'goat' ? -11.4 : m.kind === 'horse' ? -10.5 : m.kind === 'iron_golem' ? -9.8 : -9.4;
      } else if (m.kind === 'goat' && m.onGround && !mobInWater && Math.random() < dt * 0.16) {
        m.vy = -10.2;
      } else if (!isFlyer && m.kind !== 'iron_golem' && (action.shouldSwimUp || (mobInWater && moveRes.blockedX))) {
        const edgeSwim = computeMobSwimAction({
          kind: m.kind,
          inWater: mobInWater,
          headInWater: mobHeadInWater,
          currentVy: m.vy,
          blockedX: moveRes.blockedX,
          aiDir: m.aiDir,
          sleeping: m.sleeping,
        });
        m.vy = edgeSwim.targetVy ?? Math.min(m.vy, -6.5);
      }
      if (action.flipDir && m.aiDir !== 0) {
        m.aiDir = m.aiDir === 1 ? -1 : 1;
        m.facing = m.aiDir;
      }
      if (Math.abs(desiredVx) > 0.15 && !moveRes.blockedX && !mobInWater) {
        m.walkCycle += dt * (Math.abs(desiredVx) / 2.2);
      }
    }
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.vy += 12 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle = Math.atan2(p.vy, p.vx);

      if (p.life <= 0 || isBlockSolid(this.getBlockAt(Math.floor(p.x), Math.floor(p.y)))) {
        this.spawnParticles(p.x, p.y, '#c9c2b2', 3, 2.5);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.fromPlayer) {
        let hit = false;
        for (const m of this.mobs) {
          if (m.deadTimer > 0) continue;
          if (Math.abs(p.x - m.x) < m.w * 0.65 && p.y >= m.y - m.h && p.y <= m.y) {
            this.damageMob(m, p.damage, p.vx >= 0 ? 1 : -1, true);
            hit = true;
            break;
          }
        }
        if (hit) {
          this.projectiles.splice(i, 1);
        }
      } else {
        if (
          Math.abs(p.x - this.player.x) < this.player.w * 0.6 &&
          p.y >= this.player.y - this.player.h &&
          p.y <= this.player.y
        ) {
          this.damagePlayer(p.damage, p.vx >= 0 ? 1 : -1, 'Bạn bị Bộ xương bắn hạ!');
          this.projectiles.splice(i, 1);
        }
      }
    }
  }

  private updateDrops(dt: number) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;
      d.pickupDelay = Math.max(0, d.pickupDelay - dt);
      d.vy = Math.min(18, d.vy + 20 * dt);
      d.vx *= 0.92;
      d.x += d.vx * dt;
      d.y += d.vy * dt;

      if (isBlockSolid(this.getBlockAt(Math.floor(d.x), Math.floor(d.y)))) {
        d.y = Math.floor(d.y);
        d.vy = 0;
      }

      // Magnetic pull toward player
      const dx = this.player.x - d.x;
      const dy = this.player.y - 0.8 - d.y;
      const dist = Math.hypot(dx, dy);
      if (d.pickupDelay <= 0 && dist < 3.0) {
        d.x += (dx / (dist || 1)) * 9 * dt;
        d.y += (dy / (dist || 1)) * 9 * dt;
        if (dist < 0.75) {
          const rem = addItemToInventory(this.player.inventory, d.item.id, d.item.count);
          if (rem < d.item.count) {
            audio.pickup();
            if (rem === 0) {
              this.drops.splice(i, 1);
              continue;
            } else {
              d.item.count = rem;
            }
          }
        }
      }
      if (d.age > (d.deathDrop ? 900 : 90)) this.drops.splice(i, 1);
    }
  }

  private updateParticles(dt: number) {
    for (const pt of this.particles) {
      if (!pt.active) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.active = false;
        continue;
      }
      pt.vy += pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }
    for (const ft of this.floatingTexts) {
      if (!ft.active) continue;
      ft.life -= dt;
      if (ft.life <= 0) {
        ft.active = false;
        continue;
      }
      ft.y += ft.vy * dt;
    }
  }

  private moveEntityWithCollisions(
    e: { x: number; y: number; vx: number; vy: number; w: number; h: number; onGround: boolean },
    dt: number
  ): { blockedX: boolean; hitHead: boolean; hitGround: boolean } {
    const hw = e.w / 2;

    // Horizontal move
    const nextX = Math.max(hw + 0.5, Math.min(this.world.width - hw - 0.5, e.x + e.vx * dt));
    const checkSide = e.vx >= 0 ? Math.floor(nextX + hw) : Math.floor(nextX - hw);
    let blockedX = false;
    const minTileY = Math.floor(e.y - e.h + 0.08);
    const maxTileY = Math.floor(e.y - 0.08);
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      const b = this.getBlockAt(checkSide, ty);
      if (
        isBlockSolid(b) &&
        !isPassablePortalObsidian(checkSide, ty, (qx, qy) => this.getBlockAt(qx, qy))
      ) {
        blockedX = true;
        break;
      }
    }
    if (!blockedX) {
      e.x = nextX;
    } else {
      // Effortless step-up onto the 1-block obsidian sill directly below a lit Nether Portal pillar
      const sillBlock = this.getBlockAt(checkSide, maxTileY);
      const isPortalSill =
        (sillBlock === BlockId.OBSIDIAN || sillBlock === BlockId.CRYING_OBSIDIAN) &&
        isPassablePortalObsidian(checkSide, maxTileY - 1, (qx, qy) => this.getBlockAt(qx, qy)) &&
        !isBlockSolid(this.getBlockAt(checkSide, maxTileY - 2));
      if (isPortalSill && e.onGround && Math.abs(e.vx) > 0.2) {
        e.y = maxTileY;
        e.x = nextX;
        blockedX = false;
      } else {
        e.vx = 0;
      }
    }

    // Vertical move
    const nextY = e.y + e.vy * dt;
    e.onGround = false;
    let hitHead = false;
    let hitGround = false;
    const minTileX = Math.floor(e.x - hw + 0.05);
    const maxTileX = Math.floor(e.x + hw - 0.05);

    if (e.vy >= 0) {
      const footY = Math.floor(nextY);
      let hit = false;
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        if (isBlockSolid(this.getBlockAt(tx, footY))) {
          hit = true;
          break;
        }
      }
      if (hit) {
        e.y = footY;
        e.vy = 0;
        e.onGround = true;
        hitGround = true;
      } else {
        e.y = nextY;
      }
    } else {
      const headY = Math.floor(nextY - e.h);
      let hit = false;
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        if (isBlockSolid(this.getBlockAt(tx, headY))) {
          hit = true;
          break;
        }
      }
      if (hit) {
        // Gentle smooth head-corner nudge when barely clipping a ceiling edge while jumping
        const leftEdgeOpen = !isBlockSolid(this.getBlockAt(Math.floor(e.x - hw + 0.05), headY));
        const rightEdgeOpen = !isBlockSolid(this.getBlockAt(Math.floor(e.x + hw - 0.05), headY));
        if (leftEdgeOpen && !rightEdgeOpen && e.vx <= 0.5) {
          e.x -= Math.min(0.06, 2.4 * dt);
          e.y = nextY;
        } else if (rightEdgeOpen && !leftEdgeOpen && e.vx >= -0.5) {
          e.x += Math.min(0.06, 2.4 * dt);
          e.y = nextY;
        } else {
          e.y = headY + 1 + e.h;
          e.vy = 0;
          hitHead = true;
        }
      } else {
        e.y = nextY;
      }
    }

    if (e.y > WORLD_H - 1) {
      e.y = WORLD_H - 1;
      e.vy = 0;
      e.onGround = true;
      hitGround = true;
    }
    return { blockedX, hitHead, hitGround };
  }

  private getBlockAt(tx: number, ty: number): BlockId {
    if (!inBounds(tx, ty)) return BlockId.BEDROCK;
    return this.world.tiles[tileIndex(tx, ty)] as BlockId;
  }

  private render() {
    const shakeMag = this.trauma * this.trauma * 10;
    const shakeX = (Math.random() * 2 - 1) * shakeMag;
    const shakeY = (Math.random() * 2 - 1) * shakeMag;

    const target =
      this.screenState === 'playing' && !this.modal
        ? this.usedKeyboardAim
          ? this.getFrontTargetTile()
          : this.getTargetTile()
        : null;
    const nearbyV = this.screenState === 'playing' && !this.modal ? this.getNearbyVillager(MAX_REACH) : null;

    const pCol = Math.max(0, Math.min(this.world.width - 1, Math.floor(this.player.x)));
    let surfaceYAtPlayer = 39;
    for (let sy = 4; sy < WORLD_H - 2; sy++) {
      const sb = this.world.tiles[tileIndex(pCol, sy)] as BlockId;
      if (
        isBlockSolid(sb) &&
        sb !== BlockId.OAK_LOG &&
        sb !== BlockId.BIRCH_LOG &&
        sb !== BlockId.SPRUCE_LOG &&
        sb !== BlockId.ACACIA_LOG &&
        sb !== BlockId.OAK_LEAVES &&
        sb !== BlockId.BIRCH_LEAVES &&
        sb !== BlockId.SPRUCE_LEAVES &&
        sb !== BlockId.ACACIA_LEAVES
      ) {
        surfaceYAtPlayer = sy;
        break;
      }
    }
    const isDeepPit =
      this.screenState === 'playing' &&
      isDeepPitVignetteActive({
        playerY: this.player.y,
        surfaceY: surfaceYAtPlayer,
      });

    // Smooth wind-angle weather shelter detection (-windVx / windVy) so rain/snow smoothly fades indoors
    const wind = getWeatherWindVector(this.weather, this.elapsed);
    const shelterRes =
      this.weather === 'clear'
        ? { sheltered: false, hitTile: null }
        : checkWeatherShelter({
            x: this.player.x,
            y: this.player.y,
            h: this.player.h,
            windVx: wind.vx,
            windVy: wind.vy,
            getBlock: (tx, ty) => this.getBlockAt(tx, ty),
          });
    const targetShelter = shelterRes.sheltered ? 1 : 0;
    this.shelterFactor += (targetShelter - this.shelterFactor) * Math.min(1, this.lastFrameDt * 5.2);

    const visibleRemotePlayers = this.remotePlayers.filter((rp) => rp.dimension === this.currentDimension);

    this.renderer.render(this.ctx, this.viewW, this.viewH, {
      world: this.world,
      player: this.player,
      remotePlayers: visibleRemotePlayers,
      dimension: this.currentDimension,
      mobs: this.mobs,
      drops: this.drops,
      projectiles: this.projectiles,
      particles: this.particles,
      floatingTexts: this.floatingTexts,
      camX: this.camX,
      camY: this.camY,
      shakeX,
      shakeY,
      timeOfDay: this.timeOfDay,
      season: this.season,
      weather: this.weather,
      lightningFlash: this.lightningFlash,
      elapsed: this.elapsed,
      dt: this.lastFrameDt,
      shelterFactor: this.currentDimension === 'nether' ? 1 : this.shelterFactor,
      targetTile: target,
      miningTile: this.miningProgress > 0 ? { x: this.miningX, y: this.miningY, progress: this.miningProgress } : null,
      showHudReticle: this.screenState === 'playing' && !this.modal && !this.sleepTransition.active,
      nearbyVillagerId: nearbyV?.id ?? null,
      sleepOverlay: this.sleepTransition.active ? this.sleepTransition.progress : undefined,
      isDeepPit,
      eatProgress: this.eatProgress,
      drinkProgress: Math.max(this.drinkProgress, this.drinkVisualTimer),
      fallingTrees: this.fallingTrees,
    });

    if (this.minimapCanvas && this.screenState === 'playing') {
      this.minimapAccum += this.lastFrameDt;
      if (this.minimapAccum >= 0.12) {
        this.minimapAccum = 0;
        const mctx = this.minimapCanvas.getContext('2d');
        if (mctx) {
          this.renderer.renderMinimap(
            mctx,
            this.minimapCanvas.width,
            this.minimapCanvas.height,
            this.world,
            this.player,
            this.mobs,
            this.currentDimension
          );
        }
      }
    }
  }

  private switchDimension(targetDim: DimensionId, portalHintX: number, portalHintY: number, silent = false) {
    if (this.currentDimension === targetDim) return;
    const prevSnapshot = {
      world: this.world,
      mobs: this.mobs,
      drops: this.drops,
      projectiles: this.projectiles,
      fluidLevel: this.fluidLevel,
      fallingTrees: this.fallingTrees,
    };
    if (this.currentDimension === 'overworld') {
      this.overworldCache = prevSnapshot;
    } else {
      this.netherCache = prevSnapshot;
    }

    this.currentDimension = targetDim;
    if (targetDim === 'nether') {
      if (!this.netherCache) {
        const owWorld = this.overworldCache ? this.overworldCache.world : prevSnapshot.world;
        const gen = generateNetherWorld(owWorld.seed, owWorld.width, portalHintX);
        if (this.pendingNetherTileDeltas.size > 0) {
          for (const [k, blk] of this.pendingNetherTileDeltas.entries()) {
            const [txStr, tyStr] = k.split(',');
            const tx = Number(txStr);
            const ty = Number(tyStr);
            if (tx >= 0 && tx < gen.world.width && ty >= 0 && ty < WORLD_H) {
              gen.world.tiles[ty * gen.world.width + tx] = blk;
            }
          }
          this.pendingNetherTileDeltas.clear();
        }
        this.netherCache = {
          world: gen.world,
          mobs: this.peaceful ? gen.initialMobs.filter((m) => !m.hostile) : gen.initialMobs,
          drops: [],
          projectiles: [],
          fluidLevel: new Uint8Array(gen.world.width * WORLD_H),
          fallingTrees: [],
        };
      }
      this.world = this.netherCache.world;
      this.mobs = this.netherCache.mobs;
      this.drops = this.netherCache.drops;
      this.projectiles = this.netherCache.projectiles;
      this.fluidLevel = this.netherCache.fluidLevel;
      this.fallingTrees = this.netherCache.fallingTrees;
    } else if (this.overworldCache) {
      this.world = this.overworldCache.world;
      this.mobs = this.overworldCache.mobs;
      this.drops = this.overworldCache.drops;
      this.projectiles = this.overworldCache.projectiles;
      this.fluidLevel = this.overworldCache.fluidLevel;
      this.fallingTrees = this.overworldCache.fallingTrees;
    }

    setActiveWorldWidth(this.world.width);
    this.nextEntityId = Math.max(this.nextEntityId, this.mobs.reduce((mx, m) => Math.max(mx, m.id), 100) + 1);

    if (!silent) {
      const dest = this.ensureLinkedReturnPortal(portalHintX, portalHintY);
      this.spawnParticles(this.player.x, this.player.y - 1.0, '#b96bff', 16, 4.5);
      this.player.x = dest.x;
      this.player.y = dest.y;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.fallStartY = dest.y;
      this.portalCooldown = 3.5;
      this.trauma = Math.min(1, this.trauma + 0.25);
      this.camX = this.player.x;
      this.camY = this.player.y - 2;
      this.spawnParticles(this.player.x, this.player.y - 1.0, '#c77dff', 18, 4.8);
      audio.portalTravel();
      this.showToast(
        targetDim === 'nether'
          ? 'Đã bước qua Cổng sang Địa ngục!'
          : 'Đã quay về Thế giới Chính qua Cổng Địa ngục!'
      );
      this.emitSnapshot(true);
    }
  }

  private ensureLinkedReturnPortal(hintX: number, _hintY: number): { x: number; y: number } {
    const cx = Math.max(12, Math.min(this.world.width - 12, Math.round(hintX)));
    // Look for nearest existing lit NETHER_PORTAL around cx
    let bestPortal: { x: number; y: number; dist: number } | null = null;
    for (let dx = -24; dx <= 24; dx++) {
      const tx = cx + dx;
      if (tx < 2 || tx >= this.world.width - 2) continue;
      for (let ty = 8; ty < WORLD_H - 8; ty++) {
        if (this.getBlockAt(tx, ty) === BlockId.NETHER_PORTAL && this.getBlockAt(tx, ty + 1) === BlockId.OBSIDIAN) {
          const d = Math.abs(tx - cx);
          if (!bestPortal || d < bestPortal.dist) {
            bestPortal = { x: tx, y: ty + 1, dist: d };
          }
        }
      }
    }
    if (bestPortal) {
      return { x: bestPortal.x + 0.5, y: bestPortal.y };
    }

    // Build a clean safe Obsidian landing pad & lit return portal
    const baseY = this.currentDimension === 'nether' ? 58 : Math.max(16, Math.min(72, this.getSurfaceYAtTile(cx)));
    const setTileSynced = (x: number, y: number, b: BlockId) => {
      if (!inBounds(x, y)) return;
      const idx = tileIndex(x, y);
      this.world.tiles[idx] = b;
      this.fluidLevel[idx] = 0;
      this.syncTileUpdate(x, y, b);
    };
    for (let x = cx - 4; x <= cx + 5; x++) {
      for (let y = baseY - 6; y < baseY; y++) {
        setTileSynced(x, y, BlockId.AIR);
      }
      setTileSynced(x, baseY, BlockId.OBSIDIAN);
      if (this.currentDimension === 'nether') {
        setTileSynced(x, baseY + 1, BlockId.NETHER_BRICK);
      }
    }
    for (let x = cx - 1; x <= cx + 2; x++) {
      setTileSynced(x, baseY, BlockId.OBSIDIAN);
      setTileSynced(x, baseY - 4, BlockId.OBSIDIAN);
    }
    for (let y = baseY - 4; y <= baseY; y++) {
      setTileSynced(cx - 1, y, BlockId.OBSIDIAN);
      setTileSynced(cx + 2, y, BlockId.OBSIDIAN);
    }
    for (let y = baseY - 3; y <= baseY - 1; y++) {
      setTileSynced(cx, y, BlockId.NETHER_PORTAL);
      setTileSynced(cx + 1, y, BlockId.NETHER_PORTAL);
    }
    return { x: cx + 0.5, y: baseY };
  }

  private getSurfaceYAtTile(col: number): number {
    const safeCol = Math.max(0, Math.min(this.world.width - 1, col));
    for (let sy = 4; sy < WORLD_H - 2; sy++) {
      const sb = this.world.tiles[tileIndex(safeCol, sy)] as BlockId;
      if (
        isBlockSolid(sb) &&
        sb !== BlockId.OAK_LOG &&
        sb !== BlockId.BIRCH_LOG &&
        sb !== BlockId.SPRUCE_LOG &&
        sb !== BlockId.ACACIA_LOG &&
        sb !== BlockId.CHERRY_LOG &&
        sb !== BlockId.DARK_OAK_LOG &&
        sb !== BlockId.MANGROVE_LOG
      ) {
        return sy;
      }
    }
    return 39;
  }

  private findVillagerWorkstation(
    m: MobEntity
  ):
    | { kind: 'repair'; x: number; y: number; block: BlockId; repairEntry: VillagePlanTile }
    | { kind: 'clear_grass'; x: number; y: number; block: BlockId }
    | { kind: 'work'; x: number; y: number; block: BlockId }
    | null {
    const cx = Math.floor(m.workX ?? m.homeX);
    const cy = Math.floor(m.y - 0.5);

    // 1. All villagers inspect and rebuild any damaged village houses/blocks around the village!
    if (this.currentDimension === 'overworld' && this.world.villagePlan && this.world.villagePlan.length > 0) {
      const damaged = findDamagedVillageTile(
        this.world.villagePlan,
        m.x,
        m.y,
        (tx, ty) => (inBounds(tx, ty) ? this.getBlockAt(tx, ty) : BlockId.AIR),
        (tx, ty) => (inBounds(tx, ty) ? (this.world.walls[tileIndex(tx, ty)] as WallId) : WallId.NONE),
        22
      );
      if (damaged) {
        return { kind: 'repair', x: damaged.x, y: damaged.y, block: damaged.tile, repairEntry: damaged };
      }
    }

    // 2. Keep village paths & lawns clean by clearing wild tall grass nearby
    const grass = findNearbyGrassToClear(
      m.homeX,
      m.y,
      this.world.width,
      WORLD_H,
      (tx, ty) => this.getBlockAt(tx, ty),
      10
    );
    if (grass) {
      return { kind: 'clear_grass', x: grass.x, y: grass.y, block: BlockId.TALL_GRASS };
    }

    // 3. Miner villagers actively mine stone/ores at quarry/mine and smelt/craft items to sell!
    if (m.profession === 'miner') {
      const bag = m.minerOreBag ?? {};
      const bagTotal = Object.values(bag).reduce((s, v) => s + v, 0);
      const goCraft = bagTotal >= 3 || (m.minerCraftTimer ?? 0) <= 0 && bagTotal >= 1;
      if (goCraft) {
        for (const wanted of [BlockId.FURNACE, BlockId.CRAFTING_TABLE]) {
          let best: { x: number; y: number; dist: number } | null = null;
          for (let dx = -22; dx <= 22; dx++) {
            for (let dy = -5; dy <= 4; dy++) {
              const tx = cx + dx;
              const ty = cy + dy;
              if (!inBounds(tx, ty)) continue;
              if (this.getBlockAt(tx, ty) === wanted) {
                const d = Math.abs(tx + 0.5 - m.x) + Math.abs(dy) * 2;
                if (!best || d < best.dist) best = { x: tx, y: ty, dist: d };
              }
            }
          }
          if (best) return { kind: 'work', x: best.x, y: best.y, block: wanted };
        }
      }
      const planSet = new Set((this.world.villagePlan ?? []).map((p) => `${p.x},${p.y}`));
      let bestMine: { x: number; y: number; block: BlockId; dist: number } | null = null;
      for (let dx = -20; dx <= 20; dx++) {
        for (let dy = -6; dy <= 8; dy++) {
          const tx = cx + dx;
          const ty = cy + dy;
          if (!inBounds(tx, ty)) continue;
          if (planSet.has(`${tx},${ty}`)) continue;
          const b = this.getBlockAt(tx, ty);
          if (!isMinerMineableBlock(b)) continue;
          const isOre =
            b === BlockId.COAL_ORE ||
            b === BlockId.COPPER_ORE ||
            b === BlockId.IRON_ORE ||
            b === BlockId.GOLD_ORE ||
            b === BlockId.DIAMOND_ORE;
          const d = Math.abs(tx + 0.5 - m.x) + Math.abs(dy) * 1.8 - (isOre ? 3.5 : 0);
          if (!bestMine || d < bestMine.dist) {
            bestMine = { x: tx, y: ty, block: b, dist: d };
          }
        }
      }
      if (bestMine) return { kind: 'work', x: bestMine.x, y: bestMine.y, block: bestMine.block };
      return null;
    }

    if (m.profession === 'blacksmith') {
      // Blacksmith alternates between mining exposed IRON_ORE near forge and smelting at FURNACE!
      const preferOre = Math.floor(this.elapsed / 9 + m.id) % 2 === 0;
      const order: BlockId[] = preferOre
        ? [BlockId.IRON_ORE, BlockId.FURNACE]
        : [BlockId.FURNACE, BlockId.IRON_ORE];
      for (const wanted of order) {
        let best: { x: number; y: number; dist: number } | null = null;
        for (let dx = -20; dx <= 20; dx++) {
          for (let dy = -4; dy <= 3; dy++) {
            const tx = cx + dx;
            const ty = cy + dy;
            if (!inBounds(tx, ty)) continue;
            if (this.getBlockAt(tx, ty) === wanted) {
              const d = Math.abs(tx + 0.5 - m.x) + Math.abs(dy) * 2;
              if (!best || d < best.dist) best = { x: tx, y: ty, dist: d };
            }
          }
        }
        if (best) return { kind: 'work', x: best.x, y: best.y, block: wanted };
      }
      return null;
    }

    if (m.profession === 'farmer') {
      const scanTargets: BlockId[] = [
        BlockId.WHEAT_3,
        BlockId.FARMLAND,
        BlockId.WHEAT_0,
        BlockId.WHEAT_1,
        BlockId.WHEAT_2,
      ];
      for (const wanted of scanTargets) {
        let best: { x: number; y: number; dist: number } | null = null;
        for (let dx = -16; dx <= 16; dx++) {
          for (let dy = -3; dy <= 3; dy++) {
            const tx = cx + dx;
            const ty = cy + dy;
            if (!inBounds(tx, ty)) continue;
            const b = this.getBlockAt(tx, ty);
            if (b !== wanted) continue;
            if (wanted === BlockId.FARMLAND && (!inBounds(tx, ty - 1) || this.getBlockAt(tx, ty - 1) !== BlockId.AIR)) {
              continue;
            }
            const d = Math.abs(tx + 0.5 - m.x) + Math.abs(dy) * 2;
            if (!best || d < best.dist) best = { x: tx, y: ty, dist: d };
          }
        }
        if (best) return { kind: 'work', x: best.x, y: best.y, block: wanted };
      }
      for (let dx = -10; dx <= 10; dx++) {
        const tx = cx + dx;
        for (let dy = -2; dy <= 2; dy++) {
          const ty = cy + dy;
          if (!inBounds(tx, ty) || !inBounds(tx, ty - 1)) continue;
          const b = this.getBlockAt(tx, ty);
          if ((b === BlockId.GRASS || b === BlockId.DIRT) && this.getBlockAt(tx, ty - 1) === BlockId.AIR) {
            return { kind: 'work', x: tx, y: ty, block: b };
          }
        }
      }
      return null;
    }

    const targets: BlockId[] =
      m.profession === 'librarian'
        ? [BlockId.BOOKSHELF]
        : [BlockId.CRAFTING_TABLE, BlockId.CHEST];

    for (const wanted of targets) {
      let best: { x: number; y: number; dist: number } | null = null;
      for (let dx = -16; dx <= 16; dx++) {
        for (let dy = -3; dy <= 3; dy++) {
          const tx = cx + dx;
          const ty = cy + dy;
          if (!inBounds(tx, ty)) continue;
          if (this.getBlockAt(tx, ty) === wanted) {
            const d = Math.abs(tx + 0.5 - m.x) + Math.abs(dy) * 2;
            if (!best || d < best.dist) best = { x: tx, y: ty, dist: d };
          }
        }
      }
      if (best) return { kind: 'work', x: best.x, y: best.y, block: wanted };
    }
    return null;
  }

  private performVillagerJob(
    m: MobEntity,
    station:
      | { kind: 'repair'; x: number; y: number; block: BlockId; repairEntry: VillagePlanTile }
      | { kind: 'clear_grass'; x: number; y: number; block: BlockId }
      | { kind: 'work'; x: number; y: number; block: BlockId }
  ) {
    const { x: tx, y: ty, block } = station;
    if (!inBounds(tx, ty)) return;
    const idx = tileIndex(tx, ty);

    if (station.kind === 'repair') {
      const entry = station.repairEntry;
      m.jobTool = 'hammer';
      m.attackAnim = 0.42;
      if (entry.wall !== WallId.NONE) {
        this.world.walls[idx] = entry.wall;
      }
      if (entry.tile !== BlockId.AIR) {
        this.world.tiles[idx] = entry.tile;
      }
      this.spawnParticles(tx + 0.5, ty + 0.5, '#f2d085', 7, 2.8);
      this.spawnFloatingText(m.x, m.y - 2.1, 'Sửa nhà!', '#ffe082');
      if (Math.hypot(m.x - this.player.x, m.y - this.player.y) < 16) {
        const spR = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 16);
        audio.blockPlace('wood', spR.pan, Math.max(0.2, spR.volume * 0.65));
      }
      return;
    }

    if (station.kind === 'clear_grass') {
      m.jobTool = 'hoe';
      m.attackAnim = 0.38;
      if (this.getBlockAt(tx, ty) === BlockId.TALL_GRASS) {
        this.world.tiles[idx] = BlockId.AIR;
        this.spawnParticles(tx + 0.5, ty + 0.6, '#6cb83d', 6, 2.4);
        this.spawnFloatingText(m.x, m.y - 2.1, 'Dọn cỏ', '#a6f07e');
        if (Math.hypot(m.x - this.player.x, m.y - this.player.y) < 14) {
          const spG = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 14);
          audio.blockBreak('leaves', spG.pan, Math.max(0.18, spG.volume * 0.6));
        }
      }
      return;
    }

    if (m.profession === 'miner') {
      m.jobTool = 'pickaxe';
      m.attackAnim = 0.45;
      const spM = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 16);
      if (block === BlockId.FURNACE || block === BlockId.CRAFTING_TABLE) {
        const crafted = stepMinerVillagerCraft(m.minerOreBag ?? {}, m.trades ?? []);
        m.minerOreBag = crafted.bag;
        m.trades = crafted.trades;
        m.minerCraftTimer = 8;
        if (crafted.craftedItemId) {
          const itemName = ITEM_DEFS[crafted.craftedItemId]?.name ?? crafted.craftedItemId;
          this.spawnParticles(tx + 0.5, ty + 0.3, '#ffd954', 9, 3.2);
          this.spawnFloatingText(m.x, m.y - 2.2, `Chế ${itemName}!`, '#ffe680');
          if (spM.volume > 0.05) audio.mineHit('metal', spM.pan, spM.volume * 0.65);
        } else {
          this.spawnParticles(tx + 0.5, ty + 0.3, '#ffb35c', 5, 2.2);
          this.spawnFloatingText(m.x, m.y - 2.1, 'Kiểm tra lò', '#ffd494');
        }
      } else if (isMinerMineableBlock(block)) {
        m.minerOreBag = collectMinerOre(m.minerOreBag ?? {}, block);
        m.minerCraftTimer = 6;
        const oreColor =
          block === BlockId.DIAMOND_ORE ? '#4ef2ff' :
          block === BlockId.GOLD_ORE ? '#ffe052' :
          block === BlockId.IRON_ORE ? '#e6c5a3' :
          block === BlockId.COPPER_ORE ? '#e08448' :
          block === BlockId.COAL_ORE ? '#484c54' : '#9aa0a8';
        this.spawnParticles(tx + 0.5, ty + 0.4, oreColor, 7, 3.2);
        this.spawnFloatingText(m.x, m.y - 2.1, `Đào ${BLOCK_DEFS[block]?.name ?? 'khoáng sản'}`, oreColor);
        if (spM.volume > 0.05) audio.mineHit('stone', spM.pan, spM.volume * 0.72);
        if (Math.random() < 0.45 && ty < this.world.villageY + 6) {
          this.world.tiles[idx] = block === BlockId.STONE ? BlockId.AIR : BlockId.COBBLESTONE;
        }
      }
      return;
    }

    if (m.profession === 'farmer') {
      m.jobTool = 'hoe';
      m.attackAnim = 0.42;
      if (block === BlockId.WHEAT_3) {
        this.world.tiles[idx] = BlockId.WHEAT_0;
        this.spawnParticles(tx + 0.5, ty + 0.5, '#ffe066', 6, 3);
        this.spawnFloatingText(m.x, m.y - 2.1, 'Thu hoạch & Gieo', '#ffe066');
      } else if (block === BlockId.WHEAT_0 || block === BlockId.WHEAT_1 || block === BlockId.WHEAT_2) {
        this.world.tiles[idx] = block + 1;
        this.spawnParticles(tx + 0.5, ty + 0.5, '#78f084', 5, 2.5);
        this.spawnFloatingText(m.x, m.y - 2.1, 'Chăm lúa', '#78f084');
      } else if (block === BlockId.FARMLAND && inBounds(tx, ty - 1) && this.getBlockAt(tx, ty - 1) === BlockId.AIR) {
        this.world.tiles[tileIndex(tx, ty - 1)] = BlockId.WHEAT_0;
        this.spawnParticles(tx + 0.5, ty - 0.5, '#9ce066', 6, 2.5);
        this.spawnFloatingText(m.x, m.y - 2.1, 'Trồng lúa', '#9ce066');
      } else if ((block === BlockId.GRASS || block === BlockId.DIRT) && inBounds(tx, ty - 1) && this.getBlockAt(tx, ty - 1) === BlockId.AIR) {
        this.world.tiles[idx] = BlockId.FARMLAND;
        this.world.tiles[tileIndex(tx, ty - 1)] = BlockId.WHEAT_0;
        this.spawnParticles(tx + 0.5, ty - 0.4, '#8c6239', 6, 2.6);
        this.spawnFloatingText(m.x, m.y - 2.1, 'Trồng lúa', '#9ce066');
      }
      if (Math.hypot(m.x - this.player.x, m.y - this.player.y) < 14) {
        const spJ = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 14);
        audio.tillDirt();
        if (spJ.volume > 0.25) audio.mineHit('dirt', spJ.pan, spJ.volume * 0.65);
      }
    } else if (m.profession === 'blacksmith') {
      m.jobTool = 'pickaxe';
      m.attackAnim = 0.45;
      const spS = computeSpatialAudio(m.x - this.player.x, m.y - this.player.y, 15);
      if (block === BlockId.IRON_ORE) {
        this.spawnParticles(tx + 0.5, ty + 0.4, '#d9b99b', 7, 3.4);
        this.spawnFloatingText(m.x, m.y - 2.1, 'Đào quặng sắt', '#e6c5a3');
        if (spS.volume > 0.05) {
          audio.mineHit('stone', spS.pan, spS.volume * 0.72);
        }
        if (Math.random() < 0.35 && ty < this.world.villageY) {
          this.world.tiles[idx] = BlockId.COBBLESTONE;
        }
      } else {
        this.spawnParticles(tx + 0.5, ty + 0.25, '#ff9c33', 6, 3.2);
        this.spawnFloatingText(m.x, m.y - 2.1, 'Rèn sắt', '#ffb35c');
        if (spS.volume > 0.05) {
          audio.mineHit('metal', spS.pan, spS.volume * 0.65);
        }
      }
    } else if (m.profession === 'librarian') {
      m.jobTool = 'book';
      m.attackAnim = 0.4;
      this.spawnParticles(tx + 0.5, ty + 0.3, '#f7e6a3', 5, 2.2);
      this.spawnFloatingText(m.x, m.y - 2.1, 'Đọc sách', '#e8f0ff');
    } else {
      m.jobTool = null;
      this.spawnParticles(tx + 0.5, ty + 0.2, '#f2eee6', 5, 2.0);
      this.spawnFloatingText(m.x, m.y - 2.1, 'Chuẩn bị đồ', '#ffd7b3');
    }
  }

  private findNearestBed(homeX: number, y: number, selfId: number): { x: number; y: number } | null {
    const cx = Math.floor(homeX);
    const cy = Math.floor(y);
    let best: { x: number; y: number; dist: number } | null = null;
    for (let dx = -24; dx <= 24; dx++) {
      for (let dy = -6; dy <= 6; dy++) {
        const tx = cx + dx;
        const ty = cy + dy;
        if (!inBounds(tx, ty)) continue;
        if (
          this.getBlockAt(tx, ty) === BlockId.BED &&
          !isBedClaimedByOther(tx, ty, selfId, this.mobs, this.player)
        ) {
          const dist = Math.abs(dx) + Math.abs(dy) * 2;
          if (!best || dist < best.dist) best = { x: tx, y: ty, dist };
        }
      }
    }
    return best ? { x: best.x, y: best.y } : null;
  }

  private getNearbyInteractHint(): string | null {
    if (this.screenState !== 'playing' || this.modal) return null;
    const nearbyV = this.getNearbyVillager(MAX_REACH);
    if (nearbyV) {
      const prof = VILLAGER_PROFESSION_LABELS[nearbyV.profession ?? 'farmer'];
      return nearbyV.sleeping
        ? `Chạm vào ${nearbyV.villagerName} (${prof}) để đánh thức & giao dịch`
        : `Chạm vào ${nearbyV.villagerName} (${prof}) để giao dịch`;
    }
    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y - 0.8);
    const isNight = this.timeOfDay > 0.52 || this.timeOfDay < 0.04;
    let best: { kind: string; block: BlockId; dist: number } | null = null;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const tx = px + dx;
        const ty = py + dy;
        if (!inBounds(tx, ty)) continue;
        const b = this.world.tiles[tileIndex(tx, ty)] as BlockId;
        const inter = BLOCK_DEFS[b]?.interactive;
        if (inter) {
          const d = Math.hypot(tx + 0.5 - this.player.x, ty + 0.5 - (this.player.y - 0.8));
          if (d <= 2.9 && (!best || d < best.dist)) best = { kind: inter, block: b, dist: d };
        }
      }
    }
    if (!best) {
      if (this.player.thirst < this.player.maxThirst - 2 && this.findNearbyWaterTile()) {
        return 'Chạm vào Nước (hoặc bấm F) để uống nước!';
      }
      return null;
    }
    switch (best.kind) {
      case 'crafting_table':
        return 'Chạm vào Bàn chế tạo để mở';
      case 'furnace':
        return 'Chạm vào Lò nung để mở';
      case 'chest':
        return 'Chạm vào Rương gỗ để mở';
      case 'barrel':
        return 'Chạm vào Thùng gỗ sồi để mở';
      case 'chair':
        return 'Chạm vào Ghế gỗ để ngồi nghỉ';
      case 'table':
        return 'Chạm vào Bàn trang trí để đổi đồ trên bàn';
      case 'lantern':
        return 'Chạm vào Đèn lồng ấm để bật/tắt';
      case 'flower_pot':
        return 'Chạm vào Chậu hoa để đổi loài hoa';
      case 'painting':
        return 'Chạm vào Tranh treo tường để đổi bức tranh';
      case 'fireplace':
        return 'Chạm vào Lò sưởi ấm để nhóm/tắt lửa';
      case 'jukebox':
        return 'Chạm vào Máy phát nhạc để phát/chuyển đĩa nhạc';
      case 'door':
        return best.block === BlockId.DOOR_CLOSED
          ? 'Chạm vào Cửa gỗ để mở'
          : 'Chạm vào Cửa gỗ để đóng';
      case 'bed':
        return isNight
          ? 'Chạm vào Giường để ngủ qua đêm'
          : 'Chạm vào Giường để đặt điểm hồi sinh';
      case 'wheat_ripe':
        return 'Chạm vào Lúa chín để thu hoạch';
      case 'harvest_food':
        return `Chạm để hái ${BLOCK_DEFS[best.block]?.name ?? 'thực phẩm'}`;
      case 'bookshelf':
        return 'Chạm vào Kệ sách để đọc';
      case 'tnt':
        return 'Chạm vào TNT để kích nổ!';
      default:
        return null;
    }
  }

  private emitSnapshot(force: boolean) {
    if (!force && !this.onSnapshot) return;
    const interactHint = this.getNearbyInteractHint();

    let activeFurnace: FurnaceState | null = null;
    if (this.modal?.kind === 'furnace') {
      activeFurnace = { ...this.getOrCreateFurnace(this.modal.key) };
    }
    let activeChest = null;
    if (this.modal?.kind === 'chest' && this.world.chests[this.modal.key]) {
      activeChest = {
        key: this.modal.key,
        items: this.world.chests[this.modal.key].items.map((s) => (s ? { ...s } : null)),
      };
    }
    let activeVillager = null;
    if (this.modal?.kind === 'trade') {
      const mobId = this.modal.mobId;
      const v = this.mobs.find((m) => m.id === mobId);
      if (v && v.trades && v.profession) {
        activeVillager = {
          id: v.id,
          name: v.villagerName ?? 'Dân làng',
          profession: v.profession,
          trades: v.trades.map((t) => ({ ...t })),
        };
      }
    }

    const ptx = Math.max(0, Math.min(this.world.width - 1, Math.floor(this.player.x)));
    const pty = Math.round(this.player.y);
    let nearestStructure: string | null = null;
    if (this.world.structures && this.world.structures.length > 0) {
      let bestDist = 48;
      for (const s of this.world.structures) {
        const d = Math.hypot(s.x - this.player.x, s.y - this.player.y);
        if (d < bestDist) {
          bestDist = d;
          nearestStructure = `${s.name} (${Math.round(d)}m)`;
        }
      }
    }

    this.onSnapshot({
      screenState: this.screenState,
      mode: this.mode,
      peaceful: this.peaceful,
      isFlying: this.player.isFlying,
      isSprinting: Boolean(this.player.isSprinting),
      isCrawling: Boolean(this.player.crawling),
      eatProgress: this.eatProgress,
      drinkProgress: Math.max(this.drinkProgress, this.drinkVisualTimer),
      appearance: { ...this.appearance },
      controlSettings: {
        ...this.controlSettings,
        buttonPositions: { ...(this.controlSettings.buttonPositions ?? {}) },
        keyBindings: { ...this.controlSettings.keyBindings },
      },
      musicState: audio.getMusicState(),
      modal: this.modal,
      hp: Math.round(this.player.hp),
      maxHp: this.player.maxHp,
      infiniteHp: Boolean(this.player.infiniteHp),
      hunger: Math.round(this.player.hunger),
      maxHunger: this.player.maxHunger,
      thirst: Math.round(this.player.thirst),
      maxThirst: this.player.maxThirst,
      oxygen: Math.round(this.player.oxygen),
      maxOxygen: this.player.maxOxygen,
      defense: getArmorDefense(this.player.armor),
      day: this.day,
      season: this.season,
      weather: this.weather,
      seasonTimeLeft: Math.max(0, Math.ceil(this.seasonTimer)),
      weatherTimeLeft: Math.max(0, Math.ceil(this.weatherTimer)),
      timeOfDay: this.timeOfDay,
      isNight: this.timeOfDay > 0.52 || this.timeOfDay < 0.04,
      inventory: this.player.inventory.map((s) => (s ? { ...s } : null)),
      armor: { ...this.player.armor },
      selectedSlot: this.player.selectedSlot,
      hasSave: this.hasSavedWorld(),
      savedMaps: this.getSavedMaps(),
      activeMapId: this.activeMapId,
      activeMapName: this.activeMapName,
      seed: this.world.seed,
      toast: this.toastText,
      interactHint,
      activeFurnace,
      activeChest,
      activeVillager,
      stats: { ...this.stats },
      playerTileX: Math.round(this.player.x),
      playerTileY: pty,
      surfaceTileY: 62,
      villageTileX: Math.round(this.world.villageX),
      villageTileY: Math.round(this.world.villageY),
      currentBiome: this.world.biomes[ptx] ?? 'plains',
      dimension: this.currentDimension,
      nearestStructure,
      saveNotice: this.saveNotice,
      room: {
        connected: Boolean(this.mp.roomCode),
        roomCode: this.mp.roomCode,
        isHost: this.mp.isHost,
        playerId: this.mp.playerId,
        playerName: this.mp.playerName,
        peers: this.roomPeers.slice(),
        error: this.roomError,
      },
    });
  }

  private syncBodyState() {
    if (typeof document !== 'undefined') {
      document.body.dataset.state = this.screenState;
    }
  }

  private clearInputs() {
    this.keys.clear();
    this.mouseLeftDown = false;
    this.mouseLeftJustPressed = false;
    this.mouseRightJustPressed = false;
    this.keyAttackDown = false;
    this.touchLeft = false;
    this.touchRight = false;
    this.touchJump = false;
    this.touchAttack = false;
    this.eatProgress = 0;
    this.drinkProgress = 0;
    this.doubleTapSprint = false;
    this.startedPressOnSolid = false;
    this.startedPressOnMob = false;
    this.miningLockUntilRelease = false;
    this.pendingInteractTile = null;
  }

  private blurActive() {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  private focusCanvas() {
    if (this.screenState === 'playing' && !this.modal) {
      try {
        this.canvas.focus({ preventScroll: true });
      } catch {
        // ignore focus restriction
      }
    }
  }

  private updateCanvasSize = () => {
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = Math.max(320, w);
    this.viewH = Math.max(240, h);
    this.canvas.width = Math.round(this.viewW * dpr);
    this.canvas.height = Math.round(this.viewH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  private handleJumpTap() {
    const now = performance.now();
    if (this.mode === 'creative') {
      if (now - this.lastJumpTapTime <= 340 && now - this.lastJumpTapTime > 25) {
        this.player.isFlying = !this.player.isFlying;
        this.player.vy = 0;
        this.player.fallStartY = null;
        this.lastJumpTapTime = 0;
        this.showToast(
          this.player.isFlying
            ? 'Đang bay! Giữ Space bay lên · Shift/S hạ xuống · 2× Space để tắt'
            : 'Đã tắt chế độ bay'
        );
        this.emitSnapshot(true);
        return;
      }
      this.lastJumpTapTime = now;
    }
    this.player.jumpBuffer = 0.16;
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.screenState === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.startGame(this.mode, false);
      }
      return;
    }

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) {
      e.preventDefault();
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      this.togglePause();
      return;
    }
    if (this.screenState !== 'playing') return;

    const kb = this.controlSettings.keyBindings;
    if (e.code === kb.inventory || e.code === 'Tab') {
      this.openInventory();
      return;
    }
    if (e.code === kb.interact) {
      this.interactNearest();
      return;
    }
    if (e.code === kb.attack || e.code === 'KeyZ') {
      this.keyAttackDown = true;
      this.usedKeyboardAim = true;
      return;
    }
    if (e.code === (kb.crawl ?? 'KeyC')) {
      this.toggleCrawl();
      return;
    }
    if (e.code === 'KeyK') {
      this.usedKeyboardAim = true;
      this.mouseRightJustPressed = true;
      return;
    }
    if (e.code.startsWith('Digit')) {
      const n = Number(e.code.slice(5));
      if (n >= 1 && n <= 9) {
        this.selectSlot(n - 1);
      }
    }

    const isLeftKey = e.code === kb.left || e.code === 'ArrowLeft';
    const isRightKey = e.code === kb.right || e.code === 'ArrowRight';
    if ((isLeftKey || isRightKey) && !this.keys.has(e.code)) {
      const dir: -1 | 1 = isLeftKey ? -1 : 1;
      const now = performance.now();
      if (this.lastMoveTapDir === dir && now - this.lastMoveTapTime <= 320 && now - this.lastMoveTapTime > 20) {
        this.doubleTapSprint = true;
      }
      this.lastMoveTapDir = dir;
      this.lastMoveTapTime = now;
    }

    if ((e.code === kb.jump || e.code === 'KeyW' || e.code === 'ArrowUp') && !this.keys.has(e.code)) {
      this.handleJumpTap();
    }
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const kb = this.controlSettings.keyBindings;
    this.keys.delete(e.code);
    if (e.code === kb.attack || e.code === 'KeyZ') {
      this.keyAttackDown = false;
    }
    // Variable jump height cut (keeps minimum 1.4+ block jump height even on fast taps)
    if (
      !this.player.isFlying &&
      (e.code === kb.jump || e.code === 'KeyW' || e.code === 'ArrowUp') &&
      this.player.vy < -3 &&
      !this.player.inWater
    ) {
      this.player.vy = Math.max(this.player.vy * 0.76, -8.9);
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
    this.usedKeyboardAim = false;
  };

  private onPointerDown = (e: PointerEvent) => {
    if (!this.introPlayed) {
      this.introPlayed = true;
      audio.playIntro();
    }
    if (e.target !== this.canvas || this.screenState !== 'playing' || this.modal) return;
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
    this.usedKeyboardAim = false;
    if (e.button === 0 || e.pointerType === 'touch') {
      const worldPt = this.screenToWorld(this.mouseX, this.mouseY);
      const tx = Math.floor(worldPt.wx);
      const ty = Math.floor(worldPt.wy);
      const held = this.player.inventory[this.player.selectedSlot];

      // Direct tap-to-interact on nearby villagers, sheep+shears, cow+bucket, tamed pets, or animals with favorite food
      for (const m of this.mobs) {
        if (m.deadTimer > 0) continue;
        const distPlayer = Math.hypot(m.x - this.player.x, m.y - m.h / 2 - (this.player.y - 0.9));
        if (distPlayer > MAX_REACH) continue;
        const hitMob =
          Math.abs(worldPt.wx - m.x) <= Math.max(0.85, m.w * 0.8) &&
          worldPt.wy >= m.y - m.h - 0.25 &&
          worldPt.wy <= m.y + 0.2;
        if (hitMob) {
          if (
            m.kind === 'villager' ||
            ((m.kind === 'sheep' && held?.id === 'shears') ||
              ((m.kind === 'cow' || m.kind === 'mooshroom') && held?.id === 'bucket')) ||
            (isTameableAnimal(m.kind) && (m.tamed || canTameMobWithItem(m.kind, held?.id)))
          ) {
            if (this.tryInteractMob(m, held)) {
              return;
            }
          }
        }
      }

      this.mouseLeftDown = true;
      this.mouseLeftJustPressed = true;
      this.miningLockUntilRelease = false;
      this.pendingInteractTile = null;

      // Check whether the user tapped directly on an interactive block (tap = interact, hold = mine!)
      if (inBounds(tx, ty)) {
        const b = this.getBlockAt(tx, ty);
        const tileDist = Math.hypot(tx + 0.5 - this.player.x, ty + 0.5 - (this.player.y - 0.8));
        const heldDef = held ? ITEM_DEFS[held.id] : undefined;
        const isInteractiveBlock = Boolean(BLOCK_DEFS[b]?.interactive);
        const isToolUseOnBlock =
          (heldDef?.toolKind === 'hoe' &&
            (b === BlockId.GRASS || b === BlockId.DIRT || b === BlockId.SNOW_GRASS || b === BlockId.PODZOL)) ||
          (this.isSeedOrCropBlock(heldDef?.blockId) &&
            this.isPlantableSoil(b) &&
            inBounds(tx, ty - 1) &&
            (this.world.tiles[tileIndex(tx, ty - 1)] === BlockId.AIR ||
              BLOCK_DEFS[this.world.tiles[tileIndex(tx, ty - 1)] as BlockId]?.replaceable)) ||
          (held?.id === 'bone_meal' &&
            (b === BlockId.WHEAT_0 ||
              b === BlockId.WHEAT_1 ||
              b === BlockId.WHEAT_2 ||
              b === BlockId.MELON_STEM ||
              b === BlockId.SAPLING)) ||
          (held?.id === 'flint_and_steel' &&
            (b === BlockId.OBSIDIAN || b === BlockId.CRYING_OBSIDIAN || b === BlockId.AIR));

        if ((isInteractiveBlock || isToolUseOnBlock) && tileDist <= MAX_PLACE_REACH) {
          this.pendingInteractTile = {
            x: tx,
            y: ty,
            startTime: this.elapsed,
            startX: e.clientX,
            startY: e.clientY,
          };
          this.startedPressOnSolid = true;
          this.startedPressOnMob = false;
          return;
        }
      }

      // Check whether the user tapped directly on a solid block OR on a mob hitbox
      let tappedMob = false;
      for (const m of this.mobs) {
        if (m.deadTimer > 0) continue;
        const distPlayer = Math.hypot(m.x - this.player.x, m.y - m.h / 2 - (this.player.y - 0.9));
        if (distPlayer > MAX_REACH) continue;
        if (
          Math.abs(worldPt.wx - m.x) <= Math.max(0.7, m.w * 0.7) &&
          worldPt.wy >= m.y - m.h - 0.15 &&
          worldPt.wy <= m.y + 0.15
        ) {
          tappedMob = true;
          break;
        }
      }

      if (inBounds(tx, ty)) {
        const b = this.getBlockAt(tx, ty);
        const isSolid =
          b !== BlockId.AIR && b !== BlockId.WATER && b !== BlockId.LAVA && !BLOCK_DEFS[b]?.replaceable;
        // Prioritize solid block mining if pressing directly on a solid tile (prevents hitting mobs while mining!)
        if (isSolid && !tappedMob) {
          this.startedPressOnSolid = true;
          this.startedPressOnMob = false;
        } else if (tappedMob) {
          this.startedPressOnMob = true;
          this.startedPressOnSolid = false;
        } else {
          this.startedPressOnSolid = false;
          this.startedPressOnMob = false;
        }
      } else {
        this.startedPressOnSolid = false;
        this.startedPressOnMob = tappedMob;
      }
    } else if (e.button === 2) {
      this.mouseRightJustPressed = true;
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.button === 0 || e.pointerType === 'touch') {
      if (this.pendingInteractTile) {
        const pt = this.pendingInteractTile;
        const moved = Math.hypot(e.clientX - pt.startX, e.clientY - pt.startY);
        const heldTime = this.elapsed - pt.startTime;
        this.pendingInteractTile = null;
        if (heldTime <= 0.3 && moved <= 24 && this.screenState === 'playing' && !this.modal) {
          const held = this.player.inventory[this.player.selectedSlot];
          const heldDef = held ? ITEM_DEFS[held.id] : undefined;
          const idx = tileIndex(pt.x, pt.y);
          const cur = inBounds(pt.x, pt.y) ? (this.world.tiles[idx] as BlockId) : BlockId.AIR;
          let handled = false;
          if (held?.id === 'flint_and_steel') {
            handled = this.tryUseFlintAndSteel(pt.x, pt.y);
          } else if (
            heldDef?.toolKind === 'hoe' &&
            (cur === BlockId.GRASS || cur === BlockId.DIRT || cur === BlockId.SNOW_GRASS || cur === BlockId.PODZOL)
          ) {
            this.world.tiles[idx] = BlockId.FARMLAND;
            this.syncTileUpdate(pt.x, pt.y, BlockId.FARMLAND);
            this.player.swingTimer = this.player.swingDuration;
            this.spawnParticles(pt.x + 0.5, pt.y + 0.3, '#6e4926', 6, 3);
            this.emitSnapshot(true);
            handled = true;
          } else if (this.isSeedOrCropBlock(heldDef?.blockId) && this.isPlantableSoil(cur)) {
            handled = this.tryPlaceBlockAt(pt.x, pt.y);
          } else if (held?.id === 'bone_meal') {
            if (cur === BlockId.WHEAT_0 || cur === BlockId.WHEAT_1 || cur === BlockId.WHEAT_2) {
              this.world.tiles[idx] = BlockId.WHEAT_3;
              this.syncTileUpdate(pt.x, pt.y, BlockId.WHEAT_3);
              if (this.mode === 'survival') {
                held.count -= 1;
                if (held.count <= 0) this.player.inventory[this.player.selectedSlot] = null;
              }
              this.spawnParticles(pt.x + 0.5, pt.y + 0.5, '#78f084', 10, 4);
              this.player.swingTimer = this.player.swingDuration;
              this.showToast('Lúa mì đã chín vàng!');
              this.emitSnapshot(true);
              handled = true;
            } else if (cur === BlockId.MELON_STEM) {
              this.world.tiles[idx] = BlockId.MELON_BLOCK;
              this.syncTileUpdate(pt.x, pt.y, BlockId.MELON_BLOCK);
              if (this.mode === 'survival') {
                held.count -= 1;
                if (held.count <= 0) this.player.inventory[this.player.selectedSlot] = null;
              }
              this.spawnParticles(pt.x + 0.5, pt.y + 0.5, '#78f084', 10, 4);
              this.player.swingTimer = this.player.swingDuration;
              this.showToast('Dưa hấu đã chín lớn!');
              this.emitSnapshot(true);
              handled = true;
            } else if (cur === BlockId.SAPLING) {
              this.world.tiles[idx] = BlockId.AIR;
              this.syncTileUpdate(pt.x, pt.y, BlockId.AIR);
              const biome = this.world.biomes[pt.x] ?? 'plains';
              placeTree(this.world.tiles, pt.x, pt.y, 5 + Math.floor(Math.random() * 2), this.getTreeStyleForBiome(biome));
              if (this.mode === 'survival') {
                held.count -= 1;
                if (held.count <= 0) this.player.inventory[this.player.selectedSlot] = null;
              }
              this.spawnParticles(pt.x + 0.5, pt.y + 0.5, '#78f084', 12, 4.5);
              this.player.swingTimer = this.player.swingDuration;
              this.showToast('Cây non đã mọc lớn!');
              this.emitSnapshot(true);
              handled = true;
            }
          }
          if (!handled) {
            this.interactBlock(pt.x, pt.y);
          }
        }
      }
      this.mouseLeftDown = false;
      this.eatProgress = 0;
      this.startedPressOnSolid = false;
      this.startedPressOnMob = false;
      this.miningLockUntilRelease = false;
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.screenState !== 'playing' || this.modal) return;
    const dir = e.deltaY > 0 ? 1 : -1;
    const next = (this.player.selectedSlot + dir + 9) % 9;
    this.selectSlot(next);
  };

  private onContextMenu = (e: MouseEvent) => {
    if (e.target === this.canvas) e.preventDefault();
  };

  private onWindowBlur = () => {
    this.clearInputs();
  };

  private onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      this.clearInputs();
    }
  };

  private attachEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(this.updateCanvasSize);
      this.resizeObserver.observe(this.canvas.parentElement);
    } else {
      window.addEventListener('resize', this.updateCanvasSize);
    }
  }

  destroy() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.rafTimeoutId !== null) clearTimeout(this.rafTimeoutId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    if (this.resizeObserver) this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.updateCanvasSize);
    if (this.unsubMusic) {
      this.unsubMusic();
      this.unsubMusic = null;
    }
    this.mp.destroy();
  }
}
