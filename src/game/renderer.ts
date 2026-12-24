import { audio } from './audio';
import { BLOCK_DEFS, ITEM_DEFS, VILLAGER_PROFESSION_LABELS } from './data';
import { getMobDisplayName, getWeatherWindVector, TAME_CONFIG } from './rules';
import { textures } from './textures';
import { WeatherParticleSystem } from './weather';
import {
  BlockId,
  CharacterAppearance,
  DEFAULT_CHARACTER_APPEARANCE,
  DimensionId,
  DroppedItem,
  FallingTreeEntity,
  FloatingText,
  MobEntity,
  normalizeCharacterAppearance,
  Particle,
  PlayerState,
  Projectile,
  RemotePlayerState,
  Season,
  TILE_SIZE,
  WallId,
  WeatherType,
  WORLD_H,
  WorldData,
} from './types';
import { inBounds, tileIndex } from './worldGen';

export interface RenderContextState {
  world: WorldData;
  player: PlayerState;
  mobs: MobEntity[];
  drops: DroppedItem[];
  projectiles: Projectile[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  camX: number; // world tile center
  camY: number;
  shakeX: number;
  shakeY: number;
  timeOfDay: number; // 0..1
  season: Season;
  weather: WeatherType;
  lightningFlash: number;
  elapsed: number;
  dt?: number;
  shelterFactor?: number;
  targetTile: { x: number; y: number; inRange: boolean; inMineRange?: boolean } | null;
  miningTile: { x: number; y: number; progress: number } | null;
  showHudReticle: boolean;
  nearbyVillagerId: number | null;
  isDeepPit: boolean;
  eatProgress?: number;
  drinkProgress?: number;
  sleepOverlay?: number; // 0..1 active sleep progress (keeps sky transition visible)
  fallingTrees?: FallingTreeEntity[];
  dimension?: DimensionId;
  remotePlayers?: RemotePlayerState[];
}

const ARMOR_COLORS: Record<string, { main: string; hi: string }> = {
  leather: { main: '#9e5c2c', hi: '#c98249' },
  iron: { main: '#ced4d9', hi: '#f2f6f7' },
  gold: { main: '#f2be22', hi: '#fff18c' },
  diamond: { main: '#2ad6de', hi: '#a6fcff' },
};

const DARK_SHADES = Array.from({ length: 17 }, (_, i) => `rgba(14, 12, 22, ${(i / 16 * 0.78).toFixed(2)})`);

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpColor(c1: [number, number, number], c2: [number, number, number], t: number): string {
  const k = Math.max(0, Math.min(1, t));
  const r = Math.round(lerp(c1[0], c2[0], k));
  const g = Math.round(lerp(c1[1], c2[1], k));
  const b = Math.round(lerp(c1[2], c2[2], k));
  return `rgb(${r},${g},${b})`;
}

export function getDaylightLevel(timeOfDay: number): number {
  // 0.0 = dawn (0.4), 0.25 = noon (1.0), 0.5 = dusk (0.45), 0.75 = midnight (0.14)
  const wave = Math.sin(timeOfDay * Math.PI * 2);
  if (wave >= 0) {
    return 0.42 + wave * 0.58;
  }
  return Math.max(0.14, 0.42 + wave * 0.28);
}

export class WorldRenderer {
  private lightBuf = new Float32Array(0);
  private torchGlow: HTMLCanvasElement | null = null;
  private netherGlow: HTMLCanvasElement | null = null;
  private endGlow: HTMLCanvasElement | null = null;
  private roundedLeafCache = new Map<BlockId, HTMLCanvasElement>();
  private weatherFx = new WeatherParticleSystem();

  private getRoundedLeaf(blockId: BlockId, tex: HTMLCanvasElement): HTMLCanvasElement {
    const cached = this.roundedLeafCache.get(blockId);
    if (cached) return cached;
    const size = TILE_SIZE + 3;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const lctx = c.getContext('2d')!;
    lctx.imageSmoothingEnabled = false;
    lctx.beginPath();
    lctx.roundRect(0, 0, size, size, TILE_SIZE * 0.34);
    lctx.clip();
    lctx.drawImage(tex, 0, 0, size, size);
    this.roundedLeafCache.set(blockId, c);
    return c;
  }

  private getPortalGlow(kind: 'nether' | 'end'): HTMLCanvasElement {
    const existing = kind === 'nether' ? this.netherGlow : this.endGlow;
    if (existing) return existing;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const gctx = c.getContext('2d')!;
    const grad = gctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    if (kind === 'nether') {
      grad.addColorStop(0, 'rgba(180, 60, 255, 0.28)');
      grad.addColorStop(1, 'rgba(180, 60, 255, 0)');
    } else {
      grad.addColorStop(0, 'rgba(69, 245, 210, 0.22)');
      grad.addColorStop(1, 'rgba(69, 245, 210, 0)');
    }
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, 128, 128);
    if (kind === 'nether') this.netherGlow = c;
    else this.endGlow = c;
    return c;
  }

  private getTorchGlow(): HTMLCanvasElement {
    if (!this.torchGlow) {
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 160;
      const gctx = c.getContext('2d')!;
      const grad = gctx.createRadialGradient(80, 80, 4, 80, 80, 80);
      grad.addColorStop(0, 'rgba(255, 205, 95, 0.34)');
      grad.addColorStop(0.5, 'rgba(255, 170, 50, 0.14)');
      grad.addColorStop(1, 'rgba(255, 160, 40, 0)');
      gctx.fillStyle = grad;
      gctx.fillRect(0, 0, 160, 160);
      this.torchGlow = c;
    }
    return this.torchGlow;
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number, state: RenderContextState) {
    textures.init();
    ctx.imageSmoothingEnabled = false;

    const isNether = state.dimension === 'nether';
    const daylight = isNether ? 0.58 : getDaylightLevel(state.timeOfDay);
    this.drawSky(ctx, w, h, state.timeOfDay, daylight, state.camX, state.elapsed, state.season, state.weather, isNether);

    const ts = TILE_SIZE;
    const ox = Math.round(w / 2 - state.camX * ts + state.shakeX);
    const oy = Math.round(h / 2 - state.camY * ts + state.shakeY);

    const minX = Math.max(0, Math.floor(-ox / ts) - 1);
    const maxX = Math.min(state.world.width - 1, Math.ceil((w - ox) / ts) + 1);
    const minY = Math.max(0, Math.floor(-oy / ts) - 1);
    const maxY = Math.min(WORLD_H - 1, Math.ceil((h - oy) / ts) + 1);

    // Compute fast viewport light grid
    const pad = 6;
    const lMinX = Math.max(0, minX - pad);
    const lMaxX = Math.min(state.world.width - 1, maxX + pad);
    const lMinY = Math.max(0, minY - pad);
    const lMaxY = Math.min(WORLD_H - 1, maxY + pad);
    const lw = lMaxX - lMinX + 1;
    const lh = lMaxY - lMinY + 1;
    if (this.lightBuf.length < lw * lh) {
      this.lightBuf = new Float32Array(lw * lh);
    }
    this.computeLight(state.world, lMinX, lMaxX, lMinY, lMaxY, lw, lh, daylight);

    // Parallax far hills (behind underground & trees)
    this.drawParallaxHills(ctx, w, h, state.camX, oy, daylight, isNether);

    // Draw background walls + foreground tiles
    for (let y = minY; y <= maxY; y++) {
      const sy = oy + y * ts;
      for (let x = minX; x <= maxX; x++) {
        const sx = ox + x * ts;
        const idx = tileIndex(x, y);
        const tile = state.world.tiles[idx] as BlockId;
        const wall = state.world.walls[idx] as WallId;
        const light = this.lightBuf[(y - lMinY) * lw + (x - lMinX)];

        if (wall !== WallId.NONE && (tile === BlockId.AIR || BLOCK_DEFS[tile]?.transparent)) {
          const wtex = textures.getWall(wall);
          if (wtex) ctx.drawImage(wtex, sx, sy, ts, ts);
        }

        if (tile !== BlockId.AIR) {
          const tex = textures.getBlock(tile);
          if (tex) {
            if (tile === BlockId.WATER || tile === BlockId.LAVA) {
              const wave = Math.sin(state.elapsed * 3.5 + x * 0.9) * 2;
              const aboveSame = y > 0 && state.world.tiles[tileIndex(x, y - 1)] === tile;
              ctx.drawImage(
                tex,
                sx,
                aboveSame ? sy : sy + wave + 2,
                ts,
                aboveSame ? ts : ts - wave - 2
              );
            } else {
              if (tile === BlockId.DOOR_CLOSED || tile === BlockId.DOOR_OPEN) {
                // Draw tall 2-block Minecraft door spanning cleanly up into the doorway
                ctx.drawImage(tex, sx, sy - ts * 0.9, ts, ts * 1.9);
              } else if (tile === BlockId.NETHER_PORTAL) {
                // Swirling animated Nether Portal membrane
                const swirl = Math.sin(state.elapsed * 5.2 + x * 1.1 + y * 0.7);
                const pulse = 0.72 + 0.24 * Math.sin(state.elapsed * 3.8 + y * 0.6);
                ctx.save();
                ctx.globalAlpha = pulse;
                ctx.drawImage(tex, sx, sy, ts, ts);
                ctx.fillStyle = `rgba(186, 68, 255, ${(0.28 + 0.16 * swirl).toFixed(2)})`;
                ctx.fillRect(sx, sy, ts, ts);
                const bandY = sy + ((state.elapsed * 26 + y * 9 + x * 5) % ts);
                ctx.fillStyle = 'rgba(248, 198, 255, 0.55)';
                ctx.fillRect(sx + 2, bandY, ts - 4, 3);
                ctx.restore();
                const gr = ts * 1.5;
                ctx.drawImage(this.getPortalGlow('nether'), sx + ts * 0.5 - gr, sy + ts * 0.5 - gr, gr * 2, gr * 2);
              } else if (tile === BlockId.END_PORTAL) {
                // Deep cosmic shimmering End Portal
                ctx.fillStyle = '#050812';
                ctx.fillRect(sx, sy, ts, ts);
                const t = state.elapsed;
                for (let si = 0; si < 5; si++) {
                  const px = sx + ((x * 13 + si * 9 + t * (10 + si * 3)) % (ts - 2));
                  const py = sy + ((y * 17 + si * 11 + Math.sin(t * 2 + si + x) * 4 + ts) % (ts - 2));
                  ctx.fillStyle = si % 2 === 0 ? '#45f5d2' : si === 3 ? '#ffffff' : '#b270ff';
                  ctx.fillRect(px, py, 2, 2);
                }
                const gr = ts * 1.4;
                ctx.drawImage(this.getPortalGlow('end'), sx + ts * 0.5 - gr, sy + ts * 0.5 - gr, gr * 2, gr * 2);
              } else if (
                tile === BlockId.OAK_LEAVES ||
                tile === BlockId.BIRCH_LEAVES ||
                tile === BlockId.SPRUCE_LEAVES ||
                tile === BlockId.ACACIA_LEAVES ||
                tile === BlockId.CHERRY_LEAVES ||
                tile === BlockId.DARK_OAK_LEAVES ||
                tile === BlockId.MANGROVE_LEAVES
              ) {
                // Fast cached rounded wind-swaying leaf cluster (no per-tile clip path allocations!)
                const stormBoost = state.weather === 'thunder' ? 2.4 : state.weather === 'rain' ? 1.65 : state.weather === 'snow' ? 1.25 : 1;
                const swayX =
                  Math.sin(state.elapsed * (2.1 * stormBoost) + x * 0.65 + y * 0.35) * (1.8 * stormBoost) +
                  (state.weather === 'thunder' ? -2.2 : state.weather === 'rain' ? -1.0 : 0);
                const swayY = Math.cos(state.elapsed * (1.5 * stormBoost) + x * 0.5) * (0.7 * stormBoost);
                ctx.drawImage(this.getRoundedLeaf(tile, tex), sx + swayX - 1.5, sy + swayY - 1.5, ts + 3, ts + 3);
              } else {
                ctx.drawImage(tex, sx, sy, ts, ts);
              }
              // Seasonal foliage & winter snow cap overlay on exposed blocks
              if (state.season === 'autumn' && (tile === BlockId.OAK_LEAVES || tile === BlockId.GRASS || tile === BlockId.TALL_GRASS)) {
                ctx.fillStyle = tile === BlockId.OAK_LEAVES ? 'rgba(218, 118, 28, 0.42)' : 'rgba(204, 138, 42, 0.28)';
                ctx.fillRect(sx, sy, ts, tile === BlockId.GRASS ? 10 : ts);
              } else if (state.season === 'winter') {
                const aboveAir = y > 0 && state.world.tiles[tileIndex(x, y - 1)] === BlockId.AIR;
                if (
                  aboveAir &&
                  (tile === BlockId.GRASS ||
                    tile === BlockId.OAK_LEAVES ||
                    tile === BlockId.OAK_PLANKS ||
                    tile === BlockId.COBBLESTONE ||
                    tile === BlockId.BRICK ||
                    tile === BlockId.OAK_LOG)
                ) {
                  ctx.fillStyle = '#eef6fc';
                  ctx.fillRect(sx, sy, ts, 6);
                  ctx.fillStyle = '#d2e4f0';
                  ctx.fillRect(sx, sy + 6, ts, 2);
                }
              } else if (state.season === 'spring' && tile === BlockId.OAK_LEAVES && (x + y) % 3 === 0) {
                ctx.fillStyle = 'rgba(255, 190, 212, 0.34)';
                ctx.fillRect(sx, sy, ts, ts);
              }
              // Interactive furniture state-driven visuals (flowers, paintings, table props, hearth flame, lantern glow, jukebox)
              const fState = state.world.furnitureStates?.[`${x},${y}`] ?? 0;
              if (tile === BlockId.LANTERN) {
                if (fState === 0) {
                  const flick = 0.65 + Math.sin(state.elapsed * 9 + x * 2.1 + y) * 0.14;
                  const glow = this.getTorchGlow();
                  const gs = ts * 4.5;
                  ctx.globalAlpha = flick;
                  ctx.drawImage(glow, sx + ts / 2 - gs / 2, sy + ts * 0.52 - gs / 2, gs, gs);
                  ctx.globalAlpha = 1;
                  ctx.fillStyle = '#fff5b8';
                  ctx.fillRect(sx + ts * 0.38, sy + ts * 0.42, ts * 0.24, ts * 0.24);
                } else {
                  ctx.fillStyle = 'rgba(20, 24, 34, 0.58)';
                  ctx.fillRect(sx + ts * 0.28, sy + ts * 0.32, ts * 0.44, ts * 0.44);
                }
              } else if (tile === BlockId.FIREPLACE) {
                if (fState === 0) {
                  const flicker = Math.sin(state.elapsed * 16 + x * 3) * 2.5;
                  ctx.fillStyle = 'rgba(255, 132, 32, 0.22)';
                  ctx.fillRect(sx - 4, sy - 4, ts + 8, ts + 8);
                  ctx.fillStyle = '#ff6b1a';
                  ctx.fillRect(sx + 8, sy + ts - 15 + flicker * 0.3, 6, 9);
                  ctx.fillRect(sx + 16, sy + ts - 18 - flicker * 0.4, 7, 12);
                  ctx.fillRect(sx + 25, sy + ts - 14 + flicker * 0.2, 5, 8);
                  ctx.fillStyle = '#ffe566';
                  ctx.fillRect(sx + 12, sy + ts - 12 + flicker * 0.2, 4, 6);
                  ctx.fillRect(sx + 19, sy + ts - 14 - flicker * 0.3, 4, 8);
                } else {
                  ctx.fillStyle = 'rgba(26, 26, 30, 0.72)';
                  ctx.fillRect(sx + 7, sy + ts - 18, ts - 14, 13);
                }
              } else if (tile === BlockId.FLOWER_POT) {
                // Draw vibrant flower variants above terracotta pot base
                ctx.fillStyle = '#47942e';
                ctx.fillRect(sx + ts * 0.46, sy + ts * 0.22, 3, ts * 0.34);
                ctx.fillRect(sx + ts * 0.34, sy + ts * 0.36, 4, 3);
                if (fState === 0) {
                  // Red rose
                  ctx.fillStyle = '#e6293d';
                  ctx.fillRect(sx + ts * 0.35, sy + ts * 0.08, 10, 8);
                  ctx.fillStyle = '#ff7084';
                  ctx.fillRect(sx + ts * 0.4, sy + ts * 0.1, 4, 4);
                } else if (fState === 1) {
                  // Sunflower
                  ctx.fillStyle = '#ffd52e';
                  ctx.fillRect(sx + ts * 0.31, sy + ts * 0.06, 14, 11);
                  ctx.fillStyle = '#5c3b1e';
                  ctx.fillRect(sx + ts * 0.41, sy + ts * 0.13, 6, 5);
                } else if (fState === 2) {
                  // Blue orchid
                  ctx.fillStyle = '#38bdf8';
                  ctx.fillRect(sx + ts * 0.34, sy + ts * 0.07, 11, 9);
                  ctx.fillStyle = '#e0f2fe';
                  ctx.fillRect(sx + ts * 0.42, sy + ts * 0.12, 4, 4);
                } else {
                  // Orange tulip
                  ctx.fillStyle = '#fb923c';
                  ctx.fillRect(sx + ts * 0.37, sy + ts * 0.08, 9, 9);
                  ctx.fillStyle = '#fed7aa';
                  ctx.fillRect(sx + ts * 0.4, sy + ts * 0.08, 3, 4);
                }
              } else if (tile === BlockId.PAINTING) {
                const ix = sx + 5;
                const iy = sy + 5;
                const iw = ts - 10;
                const ih = ts - 10;
                if (fState === 0) {
                  ctx.fillStyle = '#75b8ff';
                  ctx.fillRect(ix, iy, iw, ih * 0.55);
                  ctx.fillStyle = '#539e38';
                  ctx.fillRect(ix, iy + ih * 0.55, iw, ih * 0.45);
                  ctx.fillStyle = '#ffe96b';
                  ctx.fillRect(ix + iw - 7, iy + 3, 4, 4);
                } else if (fState === 1) {
                  ctx.fillStyle = '#f97316';
                  ctx.fillRect(ix, iy, iw, ih * 0.55);
                  ctx.fillStyle = '#6d28d9';
                  ctx.fillRect(ix, iy + ih * 0.55, iw, ih * 0.45);
                  ctx.fillStyle = '#fde047';
                  ctx.fillRect(ix + iw * 0.4, iy + ih * 0.35, 6, 4);
                } else if (fState === 2) {
                  ctx.fillStyle = '#3b5240';
                  ctx.fillRect(ix, iy, iw, ih);
                  ctx.fillStyle = '#63c44b';
                  ctx.fillRect(ix + 5, iy + 4, iw - 10, ih - 8);
                  ctx.fillStyle = '#182416';
                  ctx.fillRect(ix + 8, iy + 8, 4, 4);
                  ctx.fillRect(ix + iw - 12, iy + 8, 4, 4);
                  ctx.fillRect(ix + 10, iy + 13, iw - 20, 5);
                } else {
                  ctx.fillStyle = '#0f172a';
                  ctx.fillRect(ix, iy, iw, ih);
                  ctx.fillStyle = '#fef08a';
                  ctx.fillRect(ix + 4, iy + 4, 3, 3);
                  ctx.fillRect(ix + iw - 8, iy + 6, 2, 2);
                  ctx.fillRect(ix + 9, iy + ih - 8, 2, 2);
                  ctx.fillStyle = '#e2e8f0';
                  ctx.fillRect(ix + iw - 9, iy + ih - 9, 5, 5);
                }
              } else if (tile === BlockId.TABLE) {
                if (fState === 1) {
                  // Steaming tea cup
                  ctx.fillStyle = '#f8fafc';
                  ctx.fillRect(sx + ts * 0.4, sy + ts * 0.12, 8, 7);
                  ctx.fillStyle = '#92400e';
                  ctx.fillRect(sx + ts * 0.42, sy + ts * 0.12, 5, 2);
                } else if (fState === 2) {
                  // Warm candle
                  ctx.fillStyle = '#fef3c7';
                  ctx.fillRect(sx + ts * 0.44, sy + ts * 0.08, 5, 11);
                  ctx.fillStyle = '#ff942e';
                  ctx.fillRect(sx + ts * 0.46, sy + ts * 0.01, 3, 5);
                } else if (fState === 3) {
                  // Fruit bowl
                  ctx.fillStyle = '#78350f';
                  ctx.fillRect(sx + ts * 0.3, sy + ts * 0.16, 15, 5);
                  ctx.fillStyle = '#ef4444';
                  ctx.fillRect(sx + ts * 0.34, sy + ts * 0.08, 5, 5);
                  ctx.fillStyle = '#facc15';
                  ctx.fillRect(sx + ts * 0.48, sy + ts * 0.09, 5, 5);
                }
              } else if (tile === BlockId.JUKEBOX && audio.getMusicState().playing) {
                const disc = Math.floor(state.elapsed * 3) % 3;
                ctx.fillStyle = disc === 0 ? '#67e8f9' : disc === 1 ? '#f472b6' : '#facc15';
                ctx.fillRect(sx + ts * 0.3, sy + 4, ts * 0.4, 3);
                const noteY = sy - 4 - ((state.elapsed * 16 + x * 5) % 14);
                ctx.fillStyle = '#ffe566';
                ctx.fillRect(sx + ts * 0.45, noteY, 4, 4);
                ctx.fillRect(sx + ts * 0.45 + 3, noteY - 2, 3, 2);
              }
              // Subtle torch / emissive block glow
              if (tile === BlockId.TORCH) {
                const flick = 0.72 + Math.sin(state.elapsed * 12 + x * 3) * 0.18;
                const glow = this.getTorchGlow();
                const gs = ts * 4.2;
                ctx.globalAlpha = flick;
                ctx.drawImage(glow, sx + ts / 2 - gs / 2, sy + ts * 0.28 - gs / 2, gs, gs);
                ctx.globalAlpha = 1;
              } else if (tile === BlockId.GLOWSTONE || tile === BlockId.SEA_LANTERN || tile === BlockId.AMETHYST_BLOCK) {
                const tint =
                  tile === BlockId.SEA_LANTERN ? 'rgba(130, 245, 235, 0.16)' :
                  tile === BlockId.AMETHYST_BLOCK ? 'rgba(190, 115, 255, 0.14)' :
                  'rgba(255, 224, 125, 0.18)';
                ctx.fillStyle = tint;
                ctx.fillRect(sx - 4, sy - 4, ts + 8, ts + 8);
              }
            }
          }
        }

        // Apply atmospheric lighting shade over dark underground or night tiles (never mask a missing texture as black silhouette)
        const hasVisibleTex = tile === BlockId.AIR ? wall !== WallId.NONE : Boolean(textures.getBlock(tile));
        if (light < 0.94 && hasVisibleTex) {
          const step = Math.min(16, Math.max(0, Math.round((1 - light) * 16)));
          if (step > 0) {
            ctx.fillStyle = DARK_SHADES[step];
            ctx.fillRect(sx, sy, ts, ts);
          }
        }
      }
    }

    // Mining crack overlay + crisp progress bar
    if (state.miningTile && state.miningTile.progress > 0) {
      const mx = ox + state.miningTile.x * ts;
      const my = oy + state.miningTile.y * ts;
      this.drawCracks(ctx, mx, my, ts, state.miningTile.progress);
      ctx.fillStyle = 'rgba(20, 16, 14, 0.8)';
      ctx.fillRect(mx + 2, my + ts - 7, ts - 4, 5);
      ctx.fillStyle = '#ffe052';
      ctx.fillRect(mx + 3, my + ts - 6, Math.round((ts - 6) * Math.min(1, state.miningTile.progress)), 3);
    }

    // Target tile outline + translucent 360° block placement preview
    if (state.showHudReticle && state.targetTile && state.targetTile.inRange) {
      const ttx = state.targetTile.x;
      const tty = state.targetTile.y;
      const tx = ox + ttx * ts;
      const ty = oy + tty * ts;
      let canPreviewPlace = false;
      if (inBounds(ttx, tty)) {
        const curBlock = state.world.tiles[tileIndex(ttx, tty)] as BlockId;
        const held = state.player.inventory[state.player.selectedSlot];
        const heldDef = held ? ITEM_DEFS[held.id] : undefined;
        if (
          heldDef?.blockId !== undefined &&
          (curBlock === BlockId.AIR || BLOCK_DEFS[curBlock]?.replaceable)
        ) {
          const pOverlap =
            BLOCK_DEFS[heldDef.blockId].solid &&
            ttx + 1 > state.player.x - state.player.w / 2 &&
            ttx < state.player.x + state.player.w / 2 &&
            tty + 1 > state.player.y - state.player.h &&
            tty < state.player.y;
          if (!pOverlap) {
            const pTex = textures.getBlock(heldDef.blockId);
            if (pTex) {
              canPreviewPlace = true;
              ctx.globalAlpha = 0.48;
              if (heldDef.blockId === BlockId.DOOR_CLOSED) {
                ctx.drawImage(pTex, tx, ty - ts * 0.9, ts, ts * 1.9);
              } else {
                ctx.drawImage(pTex, tx, ty, ts, ts);
              }
              ctx.globalAlpha = 1;
            }
          }
        }
      }
      const curIsSolid =
        inBounds(ttx, tty) &&
        state.world.tiles[tileIndex(ttx, tty)] !== BlockId.AIR &&
        state.world.tiles[tileIndex(ttx, tty)] !== BlockId.WATER &&
        state.world.tiles[tileIndex(ttx, tty)] !== BlockId.LAVA &&
        !BLOCK_DEFS[state.world.tiles[tileIndex(ttx, tty)] as BlockId]?.replaceable;
      const outOfMineReach = curIsSolid && state.targetTile.inMineRange === false;
      ctx.strokeStyle = canPreviewPlace
        ? 'rgba(205, 255, 168, 0.92)'
        : outOfMineReach
          ? 'rgba(255, 118, 92, 0.85)'
          : 'rgba(255, 250, 224, 0.85)';
      ctx.lineWidth = 2;
      ctx.strokeRect(tx + 1, ty + 1, ts - 2, ts - 2);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(tx + 3, ty + 3, ts - 6, ts - 6);
    }

    // Dropped items (bobbing + gentle 3D horizontal spin)
    for (const d of state.drops) {
      const sx = ox + d.x * ts;
      const sy = oy + d.y * ts + Math.sin(state.elapsed * 4.5 + d.id) * 4 - 8;
      if (sx < -ts || sx > w + ts || sy < -ts || sy > h + ts) continue;
      const def = ITEM_DEFS[d.item.id];
      const tex = textures.getItemCanvas(d.item.id, def?.blockId);
      if (tex) {
        const spin = Math.cos(state.elapsed * 3.1 + d.id);
        const wScale = Math.max(0.22, Math.abs(spin));
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(sx - 6 * wScale, oy + d.y * ts - 2, 12 * wScale, 3);
        ctx.save();
        ctx.translate(Math.round(sx), Math.round(sy));
        ctx.scale(wScale, 1);
        ctx.drawImage(tex, -10, -10, 20, 20);
        ctx.restore();
      }
    }

    // Falling trees physics render (pivoting logs + rounded canopy)
    if (state.fallingTrees && state.fallingTrees.length > 0) {
      for (const ft of state.fallingTrees) {
        const px = ox + (ft.pivotX + 0.5) * ts;
        const py = oy + (ft.pivotY + 1) * ts;
        const fade = ft.fallenTime > 0 ? Math.max(0, 1 - ft.fallenTime / 0.45) : 1;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(px, py);
        ctx.rotate(ft.angle);
        for (const blk of ft.blocks) {
          const tex = textures.getBlock(blk.block);
          if (!tex) continue;
          const bx = blk.dx * ts - ts * 0.5;
          const by = blk.dy * ts - ts;
          const isLeaf =
            blk.block === BlockId.OAK_LEAVES ||
            blk.block === BlockId.BIRCH_LEAVES ||
            blk.block === BlockId.SPRUCE_LEAVES ||
            blk.block === BlockId.ACACIA_LEAVES ||
            blk.block === BlockId.CHERRY_LEAVES ||
            blk.block === BlockId.DARK_OAK_LEAVES ||
            blk.block === BlockId.MANGROVE_LEAVES;
          if (isLeaf) {
            ctx.drawImage(this.getRoundedLeaf(blk.block, tex), bx - 1, by - 1, ts + 2, ts + 2);
          } else {
            ctx.drawImage(tex, bx, by, ts, ts);
          }
        }
        ctx.restore();
      }
    }

    // Mobs & Villagers
    for (const m of state.mobs) {
      const sx = ox + m.x * ts;
      const sy = oy + m.y * ts;
      if (sx < -ts * 3 || sx > w + ts * 3 || sy < -ts * 3 || sy > h + ts * 3) continue;
      const ltx = Math.max(lMinX, Math.min(lMaxX, Math.floor(m.x)));
      const lty = Math.max(lMinY, Math.min(lMaxY, Math.floor(m.y - 0.5)));
      const light = this.lightBuf[(lty - lMinY) * lw + (ltx - lMinX)] ?? 1;
      const isNearTame =
        Boolean(TAME_CONFIG[m.kind]) &&
        m.deadTimer <= 0 &&
        Math.hypot(m.x - state.player.x, m.y - state.player.y) <= 4.0;
      this.drawMob(ctx, m, sx, sy, ts, light, state.elapsed, m.id === state.nearbyVillagerId, isNearTame);
    }

    // Remote multiplayer peers in same dimension
    if (state.remotePlayers && state.remotePlayers.length > 0) {
      for (const rp of state.remotePlayers) {
        const rsx = ox + rp.x * ts;
        const rsy = oy + rp.y * ts;
        if (rsx < -ts * 3 || rsx > w + ts * 3 || rsy < -ts * 3 || rsy > h + ts * 3) continue;
        this.drawRemotePlayer(ctx, rp, rsx, rsy, ts, state.elapsed);
      }
    }

    // Player
    this.drawPlayer(
      ctx,
      state.player,
      ox + state.player.x * ts,
      oy + state.player.y * ts,
      ts,
      state.elapsed,
      state.eatProgress ?? 0,
      state.drinkProgress ?? 0
    );

    // Projectiles (arrows)
    for (const p of state.projectiles) {
      const sx = ox + p.x * ts;
      const sy = oy + p.y * ts;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(p.angle);
      ctx.fillStyle = '#754e27';
      ctx.fillRect(-10, -1, 18, 2);
      ctx.fillStyle = '#d4dbe0';
      ctx.fillRect(7, -3, 5, 6);
      ctx.fillStyle = '#f5f5f5';
      ctx.fillRect(-12, -3, 4, 6);
      ctx.restore();
    }

    // Particles
    for (const pt of state.particles) {
      if (!pt.active) continue;
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.fillRect(
        Math.round(ox + pt.x * ts - pt.size / 2),
        Math.round(oy + pt.y * ts - pt.size / 2),
        pt.size,
        pt.size
      );
    }
    ctx.globalAlpha = 1;

    // Floating damage/pickup texts
    ctx.font = 'bold 14px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    for (const ft of state.floatingTexts) {
      if (!ft.active) continue;
      const alpha = Math.max(0, ft.life / ft.maxLife);
      ctx.globalAlpha = alpha;
      const fx = ox + ft.x * ts;
      const fy = oy + ft.y * ts;
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#181410';
      ctx.strokeText(ft.text, fx, fy);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, fx, fy);
    }
    ctx.globalAlpha = 1;

    // Weather & seasonal ambient effects (Overworld only; Nether uses ember motes in sky/world)
    const getWorldBlock = (tx: number, ty: number): BlockId => {
      if (!inBounds(tx, ty)) return ty < 0 ? BlockId.AIR : BlockId.BEDROCK;
      return state.world.tiles[tileIndex(tx, ty)] as BlockId;
    };
    const shelterFactor = isNether ? 1 : (state.shelterFactor ?? 0);
    if (!isNether) {
      this.weatherFx.update({
        weather: state.weather,
        dt: state.dt ?? 0.016,
        elapsed: state.elapsed,
        camMinX: minX,
        camMaxX: maxX,
        camMinY: minY,
        camMaxY: maxY,
        shelterFactor,
        getBlock: getWorldBlock,
      });
      this.weatherFx.render(ctx, ox, oy, ts, state.weather, state.elapsed, getWorldBlock);
      this.drawWeatherAndSeasonFx(
        ctx,
        w,
        h,
        state.season,
        state.weather,
        daylight,
        state.elapsed,
        state.lightningFlash,
        shelterFactor
      );
    }

    // Subtle deep-cave / night edge vignette
    if (daylight < 0.5 || state.player.y > 46) {
      const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      const strength = state.player.y > 46 ? 0.42 : 0.26;
      vig.addColorStop(1, `rgba(8, 10, 18, ${strength})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    // Critical HP red edge flash
    if (state.player.hp <= 6 && state.showHudReticle) {
      const pulse = 0.14 + Math.sin(state.elapsed * 6) * 0.08;
      const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
      vig.addColorStop(0, 'rgba(180,0,0,0)');
      vig.addColorStop(1, `rgba(185, 25, 25, ${pulse})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    // Dreamy translucent sleep vignette keeping night->dawn->morning sky clearly visible!
    if (state.sleepOverlay !== undefined && state.sleepOverlay > 0) {
      const sp = state.sleepOverlay;
      const edgeAlpha = Math.sin(sp * Math.PI) * 0.34;
      const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.72);
      vig.addColorStop(0, 'rgba(12, 16, 36, 0)');
      vig.addColorStop(1, `rgba(10, 14, 30, ${edgeAlpha.toFixed(2)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      // Gentle golden sunrise sheen as dawn nears
      if (sp > 0.55) {
        const sunGlow = Math.sin(((sp - 0.55) / 0.45) * Math.PI) * 0.16;
        ctx.fillStyle = `rgba(255, 206, 122, ${sunGlow.toFixed(2)})`;
        ctx.fillRect(0, 0, w, h);
      }

      ctx.save();
      ctx.font = 'bold 20px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(20, 16, 14, 0.85)';
      const label = sp < 0.78 ? 'Đang ngủ qua đêm...' : 'Chào buổi sáng!';
      const floatY = h * 0.22 + Math.sin(state.elapsed * 2.5) * 3;
      ctx.strokeText(label, w / 2, floatY);
      ctx.fillStyle = sp < 0.78 ? '#dce6ff' : '#ffe88a';
      ctx.fillText(label, w / 2, floatY);
      ctx.restore();
    }
  }

  private drawSky(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    timeOfDay: number,
    daylight: number,
    camX: number,
    elapsed: number,
    season: Season,
    weather: WeatherType,
    isNether = false
  ) {
    if (isNether) {
      const nGrad = ctx.createLinearGradient(0, 0, 0, h);
      nGrad.addColorStop(0, '#1c0508');
      nGrad.addColorStop(0.55, '#420c10');
      nGrad.addColorStop(1, '#631710');
      ctx.fillStyle = nGrad;
      ctx.fillRect(0, 0, w, h);

      // Warm lava-lake glow near horizon & rising ember motes
      const emberGlow = ctx.createLinearGradient(0, h * 0.55, 0, h);
      emberGlow.addColorStop(0, 'rgba(255, 92, 24, 0)');
      emberGlow.addColorStop(1, 'rgba(255, 98, 28, 0.24)');
      ctx.fillStyle = emberGlow;
      ctx.fillRect(0, h * 0.55, w, h * 0.45);

      for (let i = 0; i < 34; i++) {
        const ex = (((i * 191.7 - camX * 12 + Math.sin(elapsed * 1.4 + i) * 26) % w) + w) % w;
        const ey = (((h - ((elapsed * (22 + (i % 4) * 7) + i * 73) % (h + 30))) % (h + 30)) + (h + 30)) % (h + 30);
        const flick = 0.4 + 0.6 * Math.abs(Math.sin(elapsed * 3.5 + i * 1.7));
        ctx.fillStyle = i % 3 === 0 ? `rgba(255, 224, 120, ${flick.toFixed(2)})` : `rgba(255, 118, 46, ${(flick * 0.85).toFixed(2)})`;
        ctx.fillRect(ex, ey, i % 4 === 0 ? 3 : 2, i % 4 === 0 ? 3 : 2);
      }
      return;
    }

    const dayTop: [number, number, number] =
      season === 'autumn' ? [126, 152, 206] :
      season === 'winter' ? [138, 174, 212] :
      season === 'summer' ? [76, 152, 238] : [98, 166, 236];
    const dayBot: [number, number, number] =
      season === 'autumn' ? [232, 198, 162] :
      season === 'winter' ? [216, 232, 245] :
      season === 'summer' ? [184, 228, 255] : [196, 228, 248];
    const duskTop: [number, number, number] = [74, 62, 110];
    const duskBot: [number, number, number] = [230, 134, 78];
    const nightTop: [number, number, number] = [12, 16, 36];
    const nightBot: [number, number, number] = [28, 36, 68];

    const grad = ctx.createLinearGradient(0, 0, 0, h * 0.75);
    if (daylight > 0.6) {
      const t = (daylight - 0.6) / 0.4;
      grad.addColorStop(0, lerpColor(duskTop, dayTop, t));
      grad.addColorStop(1, lerpColor(duskBot, dayBot, t));
    } else {
      const t = Math.max(0, (daylight - 0.14) / 0.46);
      grad.addColorStop(0, lerpColor(nightTop, duskTop, t));
      grad.addColorStop(1, lerpColor(nightBot, duskBot, t));
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Overcast atmospheric tint during rain/storm/snow
    if (weather === 'rain' || weather === 'thunder') {
      ctx.fillStyle = weather === 'thunder' ? 'rgba(28, 36, 52, 0.42)' : 'rgba(54, 68, 88, 0.28)';
      ctx.fillRect(0, 0, w, h);
    } else if (weather === 'snow') {
      ctx.fillStyle = 'rgba(206, 222, 240, 0.2)';
      ctx.fillRect(0, 0, w, h);
    }

    // Stars at night
    if (daylight < 0.55) {
      const starAlpha = Math.min(1, (0.55 - daylight) / 0.35);
      ctx.fillStyle = `rgba(255, 252, 230, ${starAlpha.toFixed(2)})`;
      for (let i = 0; i < 42; i++) {
        const sx = ((i * 197.3) % w);
        const sy = ((i * 89.7) % (h * 0.45));
        const tw = (i % 3 === 0 ? Math.sin(elapsed * 2 + i) * 0.3 + 0.7 : 1);
        ctx.globalAlpha = starAlpha * tw;
        ctx.fillRect(sx, sy, i % 5 === 0 ? 3 : 2, i % 5 === 0 ? 3 : 2);
      }
      ctx.globalAlpha = 1;
    }

    // Sun & Moon arc
    const angle = timeOfDay * Math.PI * 2;
    const sunX = w * 0.5 - Math.cos(angle) * (w * 0.44);
    const sunY = h * 0.58 - Math.sin(angle) * (h * 0.48);
    if (Math.sin(angle) > -0.15) {
      ctx.fillStyle = 'rgba(255, 236, 150, 0.25)';
      ctx.fillRect(sunX - 38, sunY - 38, 76, 76);
      ctx.fillStyle = '#ffe57a';
      ctx.fillRect(sunX - 24, sunY - 24, 48, 48);
      ctx.fillStyle = '#fff9cc';
      ctx.fillRect(sunX - 18, sunY - 18, 36, 36);
    }

    const moonX = w * 0.5 + Math.cos(angle) * (w * 0.44);
    const moonY = h * 0.58 + Math.sin(angle) * (h * 0.48);
    if (Math.sin(angle) < 0.15) {
      ctx.fillStyle = 'rgba(200, 220, 255, 0.2)';
      ctx.fillRect(moonX - 30, moonY - 30, 60, 60);
      ctx.fillStyle = '#dbe7fa';
      ctx.fillRect(moonX - 18, moonY - 18, 36, 36);
      ctx.fillStyle = '#b4c6e3';
      ctx.fillRect(moonX - 8, moonY - 6, 8, 8);
      ctx.fillRect(moonX + 4, moonY + 4, 6, 6);
    }

    // Soft blocky clouds
    const cloudAlpha = Math.max(0.22, daylight * 0.85);
    ctx.fillStyle = `rgba(255, 253, 248, ${cloudAlpha.toFixed(2)})`;
    for (let i = 0; i < 8; i++) {
      const cw = 90 + (i % 3) * 38;
      const ch = 22 + (i % 2) * 8;
      const base = (i * 260 + elapsed * (8 + (i % 3) * 2) - camX * 8) % (w + 320);
      const cx = base < -160 ? base + w + 320 : base - 80;
      const cy = 50 + (i % 4) * 36;
      ctx.fillRect(cx, cy, cw, ch);
      ctx.fillRect(cx + 16, cy - 10, cw - 32, 12);
    }
  }

  private drawParallaxHills(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    oy: number,
    daylight: number,
    isNether = false
  ) {
    const horizonY = oy + 40 * TILE_SIZE;
    if (horizonY < -100) return;
    const farColor = isNether ? '#26080b' : lerpColor([22, 30, 48], [108, 152, 124], daylight);
    const midColor = isNether ? '#3a0e12' : lerpColor([18, 28, 38], [76, 126, 82], daylight);

    ctx.fillStyle = farColor;
    for (let sx = -40; sx < w + 80; sx += 40) {
      const wx = sx + camX * 6;
      const hh = 70 + Math.round(Math.sin(wx * 0.008) * 32 + Math.cos(wx * 0.02) * 14);
      ctx.fillRect(sx, Math.min(h, horizonY - hh), 42, hh + 240);
    }
    ctx.fillStyle = midColor;
    for (let sx = -32; sx < w + 64; sx += 32) {
      const wx = sx + camX * 14;
      const hh = 36 + Math.round(Math.sin(wx * 0.015 + 2) * 22);
      ctx.fillRect(sx, Math.min(h, horizonY - hh), 34, hh + 240);
    }
  }

  private computeLight(
    world: WorldData,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    lw: number,
    lh: number,
    daylight: number
  ) {
    // 1. Seed sunlight columns & glowing blocks
    for (let x = minX; x <= maxX; x++) {
      let sun = daylight;
      for (let y = 0; y < minY; y++) {
        const b = world.tiles[tileIndex(x, y)] as BlockId;
        if (!BLOCK_DEFS[b]?.transparent) {
          sun = 0.14;
          break;
        }
      }
      for (let y = minY; y <= maxY; y++) {
        const b = world.tiles[tileIndex(x, y)] as BlockId;
        const w = world.walls[tileIndex(x, y)] as WallId;
        const def = BLOCK_DEFS[b];
        if (b !== BlockId.AIR && !def.transparent) {
          sun = Math.max(0.14, sun * 0.66);
        } else if (w !== WallId.NONE && y > 41) {
          sun = Math.max(0.14, Math.min(sun, daylight * 0.72));
        }
        // Keep man-made house interiors & wood/stone structures softly lit instead of dreary black shadows
        const isHouseWall =
          w === WallId.PLANKS || w === WallId.COBBLESTONE || w === WallId.SANDSTONE;
        const houseBounce = isHouseWall && y <= 52 ? daylight * 0.62 : 0;
        let emit = def?.light ? def.light / 11 : 0;
        if (b === BlockId.LANTERN || b === BlockId.FIREPLACE) {
          const fState = world.furnitureStates?.[`${x},${y}`] ?? 0;
          if (fState !== 0) emit = 0;
        }
        this.lightBuf[(y - minY) * lw + (x - minX)] = Math.max(sun, emit, houseBounce);
      }
    }

    // 2. Two-pass horizontal/vertical light diffusion (fast & cozy cave lighting)
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 1; y < lh - 1; y++) {
        for (let x = 1; x < lw - 1; x++) {
          const i = y * lw + x;
          const b = world.tiles[tileIndex(minX + x, minY + y)] as BlockId;
          const drop = BLOCK_DEFS[b]?.transparent ? 0.14 : 0.24;
          const n = Math.max(
            this.lightBuf[i - 1],
            this.lightBuf[i + 1],
            this.lightBuf[i - lw],
            this.lightBuf[i + lw]
          );
          if (n - drop > this.lightBuf[i]) {
            this.lightBuf[i] = n - drop;
          }
        }
      }
      for (let y = lh - 2; y >= 1; y--) {
        for (let x = lw - 2; x >= 1; x--) {
          const i = y * lw + x;
          const b = world.tiles[tileIndex(minX + x, minY + y)] as BlockId;
          const drop = BLOCK_DEFS[b]?.transparent ? 0.14 : 0.24;
          const n = Math.max(
            this.lightBuf[i - 1],
            this.lightBuf[i + 1],
            this.lightBuf[i - lw],
            this.lightBuf[i + lw]
          );
          if (n - drop > this.lightBuf[i]) {
            this.lightBuf[i] = n - drop;
          }
        }
      }
    }
  }

  private drawCracks(ctx: CanvasRenderingContext2D, sx: number, sy: number, ts: number, progress: number) {
    const stage = Math.min(5, Math.max(1, Math.ceil(progress * 5)));
    ctx.strokeStyle = 'rgba(20, 16, 14, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const cx = sx + ts / 2;
    const cy = sy + ts / 2;
    if (stage >= 1) {
      ctx.moveTo(cx - 4, cy - 3);
      ctx.lineTo(cx + 5, cy + 4);
    }
    if (stage >= 2) {
      ctx.moveTo(cx + 5, cy + 4);
      ctx.lineTo(cx + 12, cy - 4);
      ctx.moveTo(cx - 4, cy - 3);
      ctx.lineTo(cx - 12, cy + 6);
    }
    if (stage >= 3) {
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx - 6, cy - 14);
      ctx.moveTo(cx + 3, cy + 3);
      ctx.lineTo(cx + 8, cy + 15);
    }
    if (stage >= 4) {
      ctx.moveTo(cx - 12, cy - 10);
      ctx.lineTo(cx + 10, cy + 12);
      ctx.moveTo(cx + 14, cy + 2);
      ctx.lineTo(cx - 14, cy - 2);
    }
    if (stage >= 5) {
      ctx.moveTo(sx + 2, sy + 2);
      ctx.lineTo(sx + ts - 2, sy + ts - 2);
      ctx.moveTo(sx + ts - 2, sy + 2);
      ctx.lineTo(sx + 2, sy + ts - 2);
    }
    ctx.stroke();
  }

  private drawChibiBox(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    fill: string,
    outline = 'rgba(26, 20, 18, 0.72)',
    lw = 1.25
  ) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
    ctx.fillStyle = fill;
    ctx.fill();
    if (lw > 0) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  }

  private drawCuteEye(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    iris: string,
    blinking: boolean,
    sparkle = true
  ) {
    if (blinking) {
      ctx.fillStyle = '#362318';
      ctx.fillRect(x, y + Math.max(1, h * 0.45), w, 2);
      return;
    }
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, Math.min(2, w / 2, h / 2));
    ctx.fill();
    if (sparkle) {
      ctx.fillStyle = '#ffffff';
      const sw = Math.max(1.5, Math.min(2.2, w * 0.45));
      ctx.fillRect(x + 0.5, y + 0.6, sw, sw);
      if (w >= 4 && h >= 4) {
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.fillRect(x + w - 1.6, y + h - 1.6, 1.2, 1.2);
      }
    }
  }

  private drawBlush(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w = 4.5,
    h = 2.5,
    color = 'rgba(255, 128, 158, 0.55)'
  ) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 1.5);
    ctx.fill();
  }

  private drawArticulatedLimb(
    ctx: CanvasRenderingContext2D,
    px: number,
    py: number,
    upperRot: number,
    lowerRot: number,
    w: number,
    upperH: number,
    lowerH: number,
    upperColor: string,
    lowerColor: string,
    ox = -w / 2
  ) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(upperRot);
    this.drawChibiBox(ctx, ox, 0, w, upperH + 1, 2.2, upperColor, 'rgba(26, 20, 18, 0.58)', 1.1);
    ctx.translate(0, upperH);
    ctx.rotate(lowerRot);
    this.drawChibiBox(ctx, ox, 0, w, lowerH, 2.4, lowerColor, 'rgba(26, 20, 18, 0.62)', 1.1);
    ctx.restore();
  }

  private drawAppearanceHairAndAcc(
    ctx: CanvasRenderingContext2D,
    app: CharacterAppearance,
    flash: boolean,
    blink: boolean,
    elapsed: number,
    moving: boolean
  ) {
    if (!flash) {
      // Eye + optional feminine lash
      this.drawCuteEye(ctx, 2, -11.5, 5, 5.5, app.eyeColor || '#222b38', blink);
      if (app.gender === 'female' && !blink) {
        ctx.fillStyle = '#1f1612';
        ctx.fillRect(1.2, -12.3, 6.2, 1.4);
        ctx.fillRect(6.4, -13.2, 1.6, 1.2);
      }
      this.drawBlush(
        ctx,
        0.5,
        -5.5,
        4.5,
        2.5,
        app.gender === 'female' ? 'rgba(255, 110, 152, 0.68)' : 'rgba(255, 128, 158, 0.50)'
      );
      if (!blink) {
        ctx.fillStyle = '#9c5d48';
        ctx.fillRect(6, -3.5, 2.5, 1.3);
      }

      // Glasses accessory
      if (app.accessory === 'glasses') {
        ctx.fillStyle = 'rgba(205, 240, 255, 0.35)';
        ctx.fillRect(0.5, -13, 8, 7.5);
        ctx.strokeStyle = '#1f2937';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(0.5, -13, 8, 7.5);
        ctx.beginPath();
        ctx.moveTo(0.5, -10.5);
        ctx.lineTo(-10.5, -11);
        ctx.stroke();
      }

      // Hair styles
      ctx.fillStyle = app.hairColor;
      ctx.beginPath();
      ctx.roundRect(-11, -22, 22, 7.5, [5, 5, 1.5, 1.5]);
      ctx.fill();
      if (app.hairStyle === 'spiky') {
        ctx.fillRect(-9, -25.5, 4, 4);
        ctx.fillRect(-3, -26.5, 5, 5);
        ctx.fillRect(4, -25, 4, 3.5);
        ctx.fillRect(-11, -16, 4.5, 6);
        ctx.fillRect(4, -16.5, 6, 3);
      } else if (app.hairStyle === 'long') {
        ctx.beginPath();
        ctx.roundRect(-12.5, -18, 6.5, 26, [2, 2, 3, 3]);
        ctx.fill();
        ctx.fillRect(-6, -16, 4.5, 11);
        ctx.fillRect(3, -17, 7, 3.5);
      } else if (app.hairStyle === 'ponytail') {
        ctx.fillRect(-11, -16, 5.5, 7);
        ctx.fillRect(3, -17, 7, 3.5);
        const sway = Math.sin(elapsed * (moving ? 9 : 2.6)) * (moving ? 0.25 : 0.08);
        ctx.save();
        ctx.translate(-11, -15);
        ctx.rotate(0.28 + sway);
        ctx.beginPath();
        ctx.roundRect(-4.5, 0, 5.5, 16, 2.8);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = app.shirtColor;
        ctx.fillRect(-12.2, -16, 3, 3);
      } else if (app.hairStyle === 'bob') {
        ctx.beginPath();
        ctx.roundRect(-12, -17, 6.5, 15, [1.5, 1.5, 3, 3]);
        ctx.fill();
        ctx.fillRect(3, -17, 7, 4);
      } else {
        ctx.fillRect(-11, -16, 5.5, 7);
        ctx.fillRect(3, -17, 7, 3.5);
        ctx.fillRect(-3, -24.5, 6, 3);
      }

      // Headband / Ribbon / Crown accessories
      if (app.accessory === 'headband') {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(-11.3, -17.5, 22.6, 2.8);
      } else if (app.accessory === 'ribbon') {
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(-7, -25.5, 4.5, 4);
        ctx.fillRect(-1.5, -25.5, 4.5, 4);
        ctx.fillStyle = '#ffe4e6';
        ctx.fillRect(-3, -24.5, 2.5, 2.5);
      } else if (app.accessory === 'crown') {
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(-8, -26.5, 16, 4.5);
        ctx.fillRect(-8, -29.5, 3, 3.5);
        ctx.fillRect(-1.5, -30.5, 3, 4.5);
        ctx.fillRect(5, -29.5, 3, 3.5);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(-1, -25.5, 2.5, 2.5);
      }
    }
  }

  public drawCharacterPreview(
    ctx: CanvasRenderingContext2D,
    appearance: CharacterAppearance,
    w: number,
    h: number,
    elapsed: number
  ) {
    const pseudoPlayer: PlayerState = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      w: 0.68,
      h: 1.8,
      facing: 1,
      onGround: true,
      inWater: false,
      inLava: false,
      onLadder: false,
      hp: 20,
      maxHp: 20,
      hunger: 20,
      maxHunger: 20,
      thirst: 20,
      maxThirst: 20,
      oxygen: 10,
      maxOxygen: 10,
      saturation: 5,
      walkCycle: elapsed * 0.4,
      swingTimer: 0,
      swingDuration: 0.25,
      hitFlash: 0,
      invulnTimer: 0,
      fallStartY: null,
      coyoteTimer: 0,
      jumpBuffer: 0,
      squashX: 1,
      squashY: 1,
      spawnX: 0,
      spawnY: 0,
      inventory: new Array(9).fill(null),
      armor: { helmet: null, chestplate: null, leggings: null, boots: null },
      selectedSlot: 0,
      isFlying: false,
      appearance: normalizeCharacterAppearance(appearance),
    };
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    const scale = Math.min(w / 92, h / 118);
    ctx.translate(w / 2, h * 0.85);
    ctx.scale(scale, scale);
    this.drawPlayer(ctx, pseudoPlayer, 0, 0, TILE_SIZE, elapsed, 0, 0);
    ctx.restore();
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    p: PlayerState,
    sx: number,
    sy: number,
    ts: number,
    elapsed: number,
    eatProgress = 0,
    drinkProgress = 0,
    palette?: { tunicMain: string; tunicHi: string; tunicDark: string; hair: string; scarfMain: string; scarfHi: string }
  ) {
    ctx.save();
    const app = normalizeCharacterAppearance(p.appearance ?? DEFAULT_CHARACTER_APPEARANCE);
    const pal = palette ?? {
      tunicMain: app.shirtColor,
      tunicHi: app.shirtColor,
      tunicDark: app.shirtColor,
      hair: app.hairColor,
      scarfMain: app.accessory === 'scarf' ? '#d94848' : app.outfitStyle === 'royal' ? '#eab308' : '#a63434',
      scarfHi: app.accessory === 'scarf' ? '#f87171' : app.outfitStyle === 'royal' ? '#fde047' : '#cf4844',
    };
    const isSwimming = p.inWater && !p.isFlying && !p.sleeping;
    const isSwimmingMove = isSwimming && (Math.abs(p.vx) > 0.16 || Math.abs(p.vy) > 0.4);
    const isCrawling = Boolean(p.crawling && !isSwimming && !p.isFlying && !p.sleeping);
    const isSitting = Boolean(p.sitting && !isSwimming && !isCrawling && !p.sleeping);
    const moving = !isSitting && Math.abs(p.vx) > 0.18;
    const sprinting = Boolean(p.isSprinting && moving && !isSwimming && !isCrawling && !isSitting);
    const airborne = !p.onGround && !isSwimming && !p.sleeping && !p.onLadder && !isSitting;
    const speedRatio = Math.min(1.5, Math.abs(p.vx) / 5.2);

    const swimBob = isSwimming ? Math.sin(elapsed * (isSwimmingMove ? 7.5 : 4.2)) * (isSwimmingMove ? 2.2 : 3.2) : 0;
    const swimCycle = elapsed * (isSwimmingMove ? 11.5 : 4.8);
    const crawlCycle = p.walkCycle * 10.5;
    const walkPhase = p.walkCycle * (sprinting ? 10.8 : 9.4);
    const walkBob =
      moving && p.onGround && !isSwimming && !isCrawling && !p.sleeping
        ? -Math.abs(Math.sin(walkPhase)) * (sprinting ? 4.2 : 2.6)
        : 0;
    const idleBreathe = !p.sleeping && !moving ? Math.sin(elapsed * 2.6) * 0.95 : 0;

    // Ground contact shadow (shrinks softly while jumping)
    if (!p.inWater && !p.sleeping) {
      const shW = isCrawling ? 24 : p.onGround ? 14 : 10;
      ctx.fillStyle = p.onGround ? 'rgba(0,0,0,0.30)' : 'rgba(0,0,0,0.16)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 1, shW, isCrawling ? 3.5 : 3.0, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const helm = p.armor.helmet ? ARMOR_COLORS[ITEM_DEFS[p.armor.helmet.id]?.armorTier ?? ''] : null;
    const chest = p.armor.chestplate ? ARMOR_COLORS[ITEM_DEFS[p.armor.chestplate.id]?.armorTier ?? ''] : null;
    const legs = p.armor.leggings ? ARMOR_COLORS[ITEM_DEFS[p.armor.leggings.id]?.armorTier ?? ''] : null;
    const boots = p.armor.boots ? ARMOR_COLORS[ITEM_DEFS[p.armor.boots.id]?.armorTier ?? ''] : null;
    const flash = p.hitFlash > 0;
    const blink = !p.sleeping && Math.sin(elapsed * 0.9) > 0.985;
    const held = p.inventory[p.selectedSlot];

    // === DEDICATED PRONE CRAWLING ANIMATION ===
    if (isCrawling) {
      ctx.translate(Math.round(sx), Math.round(sy - 3));
      ctx.scale(p.squashX * p.facing, p.squashY);

      const wiggle = moving ? Math.sin(crawlCycle) * 1.4 : Math.sin(elapsed * 2.2) * 0.35;
      const reachFront = moving ? Math.sin(crawlCycle) * 0.52 - 1.38 : -1.25;
      const reachBack = moving ? Math.sin(crawlCycle + Math.PI) * 0.52 - 1.38 : -1.35;
      const elbowFront = moving ? -0.35 - Math.max(0, Math.cos(crawlCycle)) * 0.45 : -0.3;
      const elbowBack = moving ? -0.35 - Math.max(0, Math.cos(crawlCycle + Math.PI)) * 0.45 : -0.3;
      const legKickA = moving ? Math.sin(crawlCycle + Math.PI) * 0.28 + 1.48 : 1.54;
      const legKickB = moving ? Math.sin(crawlCycle) * 0.28 + 1.48 : 1.52;
      const kneeBendA = moving ? -Math.max(0, Math.sin(crawlCycle)) * 0.48 : -0.15;
      const kneeBendB = moving ? -Math.max(0, Math.sin(crawlCycle + Math.PI)) * 0.48 : -0.12;

      // Back arm pulling forward along the floor
      this.drawArticulatedLimb(
        ctx,
        7,
        -9 + wiggle * 0.4,
        reachBack,
        elbowBack,
        7,
        9.5,
        9.5,
        flash ? '#fff' : chest ? chest.main : pal.tunicDark,
        flash ? '#fff' : app.skinTone
      );

      // Trailing legs pushing off the ground
      this.drawArticulatedLimb(
        ctx,
        -12,
        -7 + wiggle * 0.3,
        legKickB,
        kneeBendB,
        8,
        10.5,
        9.5,
        flash ? '#fff' : legs ? legs.main : app.pantsColor,
        flash ? '#fff' : boots ? boots.main : '#5c4330'
      );
      this.drawArticulatedLimb(
        ctx,
        -10,
        -6 - wiggle * 0.25,
        legKickA,
        kneeBendA,
        8,
        10.5,
        9.5,
        flash ? '#fff' : legs ? legs.hi : app.pantsColor,
        flash ? '#fff' : boots ? boots.hi : '#785a43'
      );

      // Horizontal rounded torso resting low on belly
      ctx.save();
      ctx.translate(-1, -10 + wiggle * 0.25);
      ctx.rotate(-0.08 + (moving ? Math.sin(crawlCycle * 2) * 0.04 : 0));
      this.drawChibiBox(ctx, -12, -7, 22, 14, 3.5, flash ? '#fff' : chest ? chest.main : pal.tunicMain);
      if (chest && !flash) {
        ctx.fillStyle = chest.hi;
        ctx.fillRect(-8, -5, 11, 4);
      }
      ctx.restore();

      // Cute lifted chibi head
      ctx.save();
      ctx.translate(12, -13 + wiggle * 0.2 + Math.sin(elapsed * 2.5) * 0.4);
      ctx.rotate(Math.max(-0.42, Math.min(0.28, (p.headPitch ?? 0) * 0.65 - 0.08)));
      this.drawChibiBox(ctx, -9, -16, 20, 19, 4.5, flash ? '#fff' : app.skinTone, '#241a15', 1.4);
      if (!flash) {
        ctx.fillStyle = pal.hair;
        ctx.beginPath();
        ctx.roundRect(-9, -16, 20, 6.5, [4.5, 4.5, 1, 1]);
        ctx.fill();
        ctx.fillRect(-9, -11, 5.5, 6);
        ctx.fillRect(4, -12, 5, 3);
        this.drawCuteEye(ctx, 2.5, -7.5, 4.8, 5, app.eyeColor || '#222b38', blink);
        this.drawBlush(ctx, 0.5, -2.5, 4.5, 2.4);
      }
      if (helm && !flash) {
        this.drawChibiBox(ctx, -10, -18, 22, 8, 3.2, helm.main);
        ctx.fillStyle = helm.hi;
        ctx.fillRect(-7, -16.5, 11, 2.5);
      }
      ctx.restore();

      // Front pulling arm + held item
      const swing = p.swingTimer > 0 ? Math.sin((1 - p.swingTimer / p.swingDuration) * Math.PI) * 1.1 : 0;
      ctx.save();
      ctx.translate(8, -8);
      ctx.rotate(reachFront - swing);
      this.drawChibiBox(ctx, -3.5, 0, 7, 10, 2.5, flash ? '#fff' : chest ? chest.main : pal.tunicMain);
      ctx.translate(0, 9.5);
      ctx.rotate(elbowFront);
      this.drawChibiBox(ctx, -3.5, 0, 7, 9.5, 2.5, flash ? '#fff' : app.skinTone);
      if (held) {
        const def = ITEM_DEFS[held.id];
        const tex = textures.getItemCanvas(held.id, def?.blockId);
        if (tex) ctx.drawImage(tex, 0, 2, def?.toolKind ? 18 : 13, def?.toolKind ? 18 : 13);
      }
      ctx.restore();

      ctx.restore();
      return;
    }

    // === STANDING, WALKING, SPRINTING, JUMPING, SWIMMING, SLEEPING, SITTING ===
    const sitDrop = isSitting ? 6 : 0;
    ctx.translate(Math.round(sx), Math.round(sy + swimBob + walkBob + sitDrop));
    if (p.sleeping) {
      ctx.translate(-8, -14);
      ctx.rotate(-Math.PI / 2);
      ctx.translate(0, 32);
    } else if (isSwimming && isSwimmingMove) {
      const vySlope = Math.max(-0.42, Math.min(0.42, p.vy * 0.08));
      const bodyPitch = (1.36 + vySlope + Math.sin(swimCycle * 0.5) * 0.05) * p.facing;
      ctx.translate(0, -ts * 0.78);
      ctx.rotate(bodyPitch);
      ctx.translate(0, ts * 0.92);
    } else if (isSwimming) {
      ctx.translate(0, -ts * 0.75);
      ctx.rotate(0.14 * p.facing + Math.sin(swimCycle * 0.7) * 0.04);
      ctx.translate(0, ts * 0.75);
    } else {
      ctx.rotate((p.leanAngle ?? 0) + (airborne ? Math.max(-0.12, Math.min(0.12, p.vy * 0.012)) * p.facing : 0));
    }
    ctx.scale(p.squashX * p.facing, p.squashY);

    const swing = p.sleeping
      ? 0
      : p.swingTimer > 0
        ? Math.sin((1 - p.swingTimer / p.swingDuration) * Math.PI) * 1.55
        : 0;
    const eatBob = eatProgress > 0 || drinkProgress > 0 ? Math.sin(elapsed * 18) * 0.18 : 0;

    const stride = p.sleeping
      ? 0
      : isSitting
        ? -1.25
        : isSwimming
          ? Math.sin(swimCycle) * (isSwimmingMove ? 0.52 : 0.25)
          : airborne
            ? Math.max(-0.45, Math.min(0.48, -p.vy * 0.05))
            : Math.sin(walkPhase) * (moving ? (sprinting ? 0.68 : 0.48) : 0);

    const kneeA = p.sleeping
      ? 0
      : isSitting
        ? 1.25
        : isSwimming
          ? Math.max(0, -Math.cos(swimCycle)) * 0.38
          : airborne
            ? 0.42
            : moving
              ? Math.max(0, Math.cos(walkPhase)) * (sprinting ? 0.52 : 0.32)
              : 0;
    const kneeB = p.sleeping
      ? 0
      : isSitting
        ? 1.25
        : isSwimming
          ? Math.max(0, Math.cos(swimCycle)) * 0.38
          : airborne
            ? 0.22
            : moving
              ? Math.max(0, -Math.cos(walkPhase)) * (sprinting ? 0.52 : 0.32)
              : 0;

    const armBackHip = p.sleeping
      ? 0
      : isSitting
        ? -0.35
        : isSwimmingMove
          ? Math.sin(swimCycle + Math.PI) * 1.35 - 1.3
          : isSwimming
            ? -0.9 + Math.sin(swimCycle) * 0.42
            : airborne
              ? -0.35 + Math.max(-0.3, Math.min(0.3, p.vy * 0.04))
              : -stride * 0.85;
    const armBackElbow = isSitting
      ? -0.45
      : isSwimmingMove
        ? -0.45 - Math.max(0, Math.cos(swimCycle + Math.PI)) * 0.55
        : moving || airborne
          ? -0.22 - Math.abs(stride) * 0.28
          : -0.06;

    const swimArmFront = isSwimmingMove
      ? Math.sin(swimCycle) * 1.35 - 1.3
      : isSwimming
        ? -0.9 + Math.sin(swimCycle + Math.PI) * 0.42
        : 0;
    const headPitch = p.sleeping
      ? 0
      : isSwimmingMove
        ? -0.98
        : eatProgress > 0 || drinkProgress > 0
          ? 0.14 + eatBob * 0.5
          : (p.headPitch ?? 0) + (moving ? Math.sin(walkPhase * 2) * 0.025 : Math.sin(elapsed * 1.9) * 0.02);

    // Cute cozy adventurer scarf/cape
    if (!p.sleeping && (app.accessory === 'scarf' || app.outfitStyle === 'royal' || palette)) {
      const windPush = Math.sin(elapsed * 4.5) * 2.5;
      const capeTail = Math.min(18, 6 + speedRatio * 9 + (airborne ? Math.abs(p.vy) * 0.6 : 0));
      ctx.save();
      ctx.translate(-7, -42 + idleBreathe * 0.4);
      ctx.rotate((airborne ? -0.35 : moving ? -0.2 - speedRatio * 0.3 : -0.08) + Math.sin(elapsed * 6.5) * 0.06);
      ctx.fillStyle = flash ? '#fff' : pal.scarfMain;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-capeTail, 9 + windPush * 0.35);
      ctx.lineTo(-capeTail + 2, 20 + windPush * 0.5);
      ctx.lineTo(0, 17);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = flash ? '#fff' : pal.scarfHi;
      ctx.beginPath();
      ctx.roundRect(-3, 0, 5, 16, 2);
      ctx.fill();
      ctx.restore();
    }

    // Back articulated arm
    if (!p.sleeping) {
      this.drawArticulatedLimb(
        ctx,
        -2,
        -41 + idleBreathe * 0.4,
        armBackHip,
        armBackElbow,
        7.5,
        9.5,
        9.5,
        flash ? '#fff' : chest ? chest.main : pal.tunicDark,
        flash ? '#fff' : app.skinTone
      );
    }

    // Back & front chibi legs
    this.drawArticulatedLimb(
      ctx,
      -1,
      -ts * 0.59,
      isSitting ? stride : -stride,
      kneeB,
      8.5,
      10.5,
      10.5,
      flash ? '#fff' : legs ? legs.main : app.pantsColor,
      flash ? '#fff' : boots ? boots.main : '#5c4330'
    );
    this.drawArticulatedLimb(
      ctx,
      1,
      -ts * 0.59,
      stride,
      kneeA,
      8.5,
      10.5,
      10.5,
      flash ? '#fff' : legs ? legs.hi : app.pantsColor,
      flash ? '#fff' : boots ? boots.hi : '#785a43'
    );

    // Cute compact rounded torso with selected Outfit Style & Gender tailoring
    const twist = swing > 0 ? Math.sin(swing) * 0.08 : 0;
    ctx.save();
    ctx.translate(0, -32 + idleBreathe * 0.45);
    ctx.rotate(twist);
    this.drawChibiBox(ctx, -8.5, -12, 17, 22, 3.5, flash ? '#fff' : chest ? chest.main : pal.tunicMain);
    if (!flash && !chest) {
      if (app.outfitStyle === 'overall') {
        ctx.fillStyle = app.pantsColor;
        ctx.fillRect(-7.5, -2, 15, 11);
        ctx.fillRect(-6, -12, 3, 10);
        ctx.fillRect(3, -12, 3, 10);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(-5.5, -3, 2, 2);
        ctx.fillRect(3.5, -3, 2, 2);
      } else if (app.outfitStyle === 'hoodie') {
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.roundRect(-6, 1, 12, 7.5, 2.5);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(-2.5, -10, 1.5, 5);
        ctx.fillRect(2, -10, 1.5, 5);
      } else if (app.outfitStyle === 'royal') {
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(-8.5, -12, 17, 4);
        ctx.fillRect(-2, -12, 4, 21);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(-1.5, -6, 3, 3);
      } else if (app.outfitStyle === 'tunic') {
        ctx.fillStyle = '#5c4028';
        ctx.fillRect(-8.5, 4, 17, 4);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(1, 4.5, 4, 3);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.roundRect(-6.5, -10, 6, 13, 2);
        ctx.fill();
      }
      if (app.accessory === 'scarf') {
        ctx.fillStyle = pal.scarfHi;
        ctx.beginPath();
        ctx.roundRect(-8.5, -12, 17, 4.5, 2);
        ctx.fill();
      }
      if (app.gender === 'female') {
        // Soft flared skirt/tunic hem accent
        ctx.fillStyle = pal.tunicMain;
        ctx.beginPath();
        ctx.roundRect(-10, 6, 20, 6, 2.5);
        ctx.fill();
      }
    } else if (!flash && chest) {
      ctx.fillStyle = chest.hi;
      ctx.beginPath();
      ctx.roundRect(-6.5, -10, 6, 13, 2);
      ctx.fill();
    }
    ctx.restore();

    // Cute large chibi head with customizable hair, eye color, eyelashes & accessories
    ctx.save();
    ctx.translate(0, -45 + idleBreathe);
    ctx.rotate(headPitch);
    this.drawChibiBox(ctx, -11, -22, 22, 22, 5.2, flash ? '#fff' : app.skinTone, '#241a15', 1.45);
    this.drawAppearanceHairAndAcc(ctx, app, flash, p.sleeping || blink, elapsed, moving);
    if (helm && !flash) {
      this.drawChibiBox(ctx, -12, -24, 24, 9.5, 3.5, helm.main);
      ctx.fillStyle = helm.main;
      ctx.fillRect(-12, -16, 5.5, 9);
      ctx.fillStyle = helm.hi;
      ctx.fillRect(-9.5, -22.5, 13, 3);
    }
    ctx.restore();

    // Front articulated arm + held item
    const isConsuming = eatProgress > 0 || drinkProgress > 0;
    const armFrontHip = isSwimming
      ? swimArmFront - swing
      : isSitting
        ? -0.4 - swing
        : isConsuming
          ? -1.65 + eatBob
          : -stride * 0.8 + headPitch * 0.65 - swing;
    const armFrontElbow = isSitting
      ? -0.45
      : isSwimmingMove
        ? -0.45 - Math.max(0, Math.cos(swimCycle)) * 0.55
        : isConsuming
          ? -0.95 + eatBob * 0.7
          : swing > 0
            ? -0.22
            : -0.18 - Math.abs(stride) * 0.25;

    ctx.save();
    ctx.translate(2, -41 + idleBreathe * 0.45);
    ctx.rotate(armFrontHip);
    this.drawChibiBox(ctx, -3.8, 0, 8, 10, 2.5, flash ? '#fff' : chest ? chest.main : pal.tunicMain);
    ctx.translate(0, 9.5);
    ctx.rotate(armFrontElbow);
    this.drawChibiBox(ctx, -3.8, 0, 8, 10, 2.5, flash ? '#fff' : app.skinTone);

    if (held && !p.sleeping) {
      const def = ITEM_DEFS[held.id];
      const tex = textures.getItemCanvas(held.id, def?.blockId);
      if (tex) {
        if (def?.toolKind) {
          ctx.drawImage(tex, 1, -4, 21, 21);
        } else {
          ctx.drawImage(tex, 1, 5, 15, 15);
        }
      }
    }
    ctx.restore();

    // Crisp melee/mining slash smear arc
    if (p.swingTimer > 0 && !p.sleeping) {
      const progress = 1 - p.swingTimer / p.swingDuration;
      ctx.save();
      ctx.translate(2, -40);
      ctx.rotate(headPitch * 0.78);
      ctx.strokeStyle = `rgba(255, 248, 212, ${(1 - progress) * 0.9})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(12, 2, 28, -1.25 + progress * 0.45, 0.75 + progress * 0.45);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // Floating dreamy "Zzz" above the sleeping player
    if (p.sleeping) {
      ctx.save();
      ctx.font = 'bold 14px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#dce6ff';
      const drift = (elapsed * 18) % 24;
      ctx.globalAlpha = Math.max(0.25, 1 - drift / 24);
      ctx.fillText('Z', sx - 8 + Math.sin(elapsed * 3) * 4, sy - 38 - drift);
      ctx.fillText('z', sx + 4 + Math.cos(elapsed * 2.5) * 4, sy - 48 - ((drift + 10) % 24));
      ctx.restore();
    }

    // Water surface wake & trailing freestyle bubbles while swimming
    if (isSwimming) {
      ctx.save();
      ctx.strokeStyle = 'rgba(204, 244, 255, 0.78)';
      ctx.lineWidth = 2;
      if (isSwimmingMove) {
        for (let wi = 0; wi < 3; wi++) {
          const trail = (elapsed * 38 + wi * 14) % 44;
          const wx = sx - p.facing * (12 + trail);
          const wy = sy - 26 + Math.sin(elapsed * 9 + wi) * 6;
          ctx.globalAlpha = Math.max(0, 1 - trail / 44) * 0.8;
          ctx.beginPath();
          ctx.moveTo(wx, wy);
          ctx.lineTo(wx - p.facing * 8, wy);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else {
        const rw = 16 + Math.sin(elapsed * 6) * 4;
        ctx.beginPath();
        ctx.moveTo(sx - rw, sy - 26 + swimBob * 0.5);
        ctx.lineTo(sx + rw, sy - 26 + swimBob * 0.5);
        ctx.stroke();
      }
      for (let i = 0; i < 4; i++) {
        const rise = (elapsed * 28 + i * 12) % 40;
        const bx = sx - p.facing * (isSwimmingMove ? 14 + i * 7 : 0) + Math.sin(elapsed * 4 + i * 2.1) * 9;
        const by = sy - 30 - rise;
        ctx.fillStyle = 'rgba(208, 246, 255, 0.84)';
        ctx.fillRect(bx - 2, by - 2, 4, 4);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bx - 1, by - 1, 1, 1);
      }
      ctx.restore();
    }
  }

  private drawRemotePlayer(
    ctx: CanvasRenderingContext2D,
    rp: RemotePlayerState,
    sx: number,
    sy: number,
    ts: number,
    elapsed: number
  ) {
    const peerPalettes = [
      { tunicMain: '#e06d53', tunicHi: '#f58c73', tunicDark: '#b34b34', hair: '#3b2820', scarfMain: '#2d7a9c', scarfHi: '#429fc7' },
      { tunicMain: '#50b565', tunicHi: '#72d487', tunicDark: '#368a47', hair: '#6b3e26', scarfMain: '#d99826', scarfHi: '#f5b842' },
      { tunicMain: '#8c62d6', tunicHi: '#ad85f2', tunicDark: '#6743a8', hair: '#2a222e', scarfMain: '#e05a8e', scarfHi: '#f77eb0' },
      { tunicMain: '#d99c38', tunicHi: '#f2ba5a', tunicDark: '#a6721f', hair: '#543822', scarfMain: '#479c6e', scarfHi: '#62bf8d' },
    ];
    let hash = 0;
    for (let i = 0; i < rp.id.length; i++) hash = (hash * 31 + rp.id.charCodeAt(i)) | 0;
    const pal = peerPalettes[Math.abs(hash) % peerPalettes.length];
    const pseudoInv = new Array(9).fill(null);
    if (rp.heldItemId) pseudoInv[0] = { id: rp.heldItemId, count: 1 };

    const pseudoPlayer: PlayerState = {
      x: rp.x,
      y: rp.y,
      vx: rp.vx,
      vy: rp.vy,
      w: 0.68,
      h: rp.crawling ? 0.92 : 1.72,
      facing: rp.facing,
      onGround: true,
      inWater: rp.inWater,
      headInWater: false,
      inLava: false,
      onLadder: false,
      crawling: rp.crawling,
      sleeping: rp.sleeping,
      hp: rp.hp,
      maxHp: rp.maxHp,
      hunger: 20,
      maxHunger: 20,
      oxygen: 10,
      maxOxygen: 10,
      thirst: 20,
      maxThirst: 20,
      saturation: 5,
      selectedSlot: 0,
      inventory: pseudoInv,
      armor: rp.armor ?? { helmet: null, chestplate: null, leggings: null, boots: null },
      swingTimer: rp.swingTimer ?? 0,
      swingDuration: 0.25,
      walkCycle: rp.walkCycle,
      hitFlash: 0,
      invulnTimer: 0,
      fallStartY: null,
      coyoteTimer: 0,
      jumpBuffer: 0,
      squashX: 1,
      squashY: 1,
      spawnX: rp.x,
      spawnY: rp.y,
      isFlying: false,
      appearance: rp.appearance,
    };

    this.drawPlayer(ctx, pseudoPlayer, sx, sy, ts, elapsed, 0, 0, rp.appearance ? undefined : pal);

    // Floating multiplayer nametag badge
    ctx.save();
    ctx.font = 'bold 11px "Be Vietnam Pro", sans-serif';
    ctx.textAlign = 'center';
    const label = rp.isHost ? `★ ${rp.name}` : rp.name;
    const tw = Math.max(44, Math.ceil(ctx.measureText(label).width) + 12);
    const ty = rp.crawling ? sy - 42 : rp.sleeping ? sy - 50 : sy - 78;
    ctx.fillStyle = 'rgba(20, 18, 22, 0.78)';
    ctx.beginPath();
    ctx.roundRect(sx - tw / 2, ty, tw, 18, 5);
    ctx.fill();
    ctx.strokeStyle = rp.isHost ? '#ffd659' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = rp.isHost ? '#ffe885' : '#f4f8ff';
    ctx.fillText(label, sx, ty + 12.5);
    ctx.restore();
  }

  private drawWeatherAndSeasonFx(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    season: Season,
    weather: WeatherType,
    daylight: number,
    elapsed: number,
    lightningFlash: number,
    shelterFactor = 0
  ) {
    // Soft atmospheric rain/storm lighting veil & drifting mist ribbons (fades smoothly indoors)
    if ((weather === 'rain' || weather === 'thunder') && shelterFactor < 0.96) {
      const outdoor = Math.max(0, 1 - shelterFactor);
      ctx.save();
      ctx.fillStyle =
        weather === 'thunder'
          ? `rgba(22, 36, 56, ${(0.22 * outdoor).toFixed(3)})`
          : `rgba(38, 62, 88, ${(0.14 * outdoor).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);

      // Soft horizon mist ribbons gliding with the rain wind
      const mistY = h * 0.62;
      const grad = ctx.createLinearGradient(0, mistY, 0, h);
      grad.addColorStop(0, 'rgba(185, 212, 238, 0)');
      grad.addColorStop(1, `rgba(185, 212, 238, ${(0.12 * outdoor).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, mistY, w, h - mistY);
      ctx.restore();
    }

    // Only render subtle atmospheric lightning flash when outside or peeking near roof edges
    if ((weather === 'rain' || weather === 'thunder') && lightningFlash > 0) {
      const outdoor = Math.max(0.22, 1 - shelterFactor * 0.72);
      ctx.fillStyle = `rgba(240, 248, 255, ${(lightningFlash * 0.45 * outdoor).toFixed(2)})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Seasonal floating ambience (fades smoothly indoors)
    if (shelterFactor > 0.85) return;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - shelterFactor);
    if (season === 'spring' && weather === 'clear') {
      ctx.fillStyle = 'rgba(255, 182, 208, 0.82)';
      for (let i = 0; i < 18; i++) {
        const px = ((i * 211 + elapsed * (32 + (i % 3) * 8) + Math.sin(elapsed * 2 + i) * 20) % (w + 40)) - 20;
        const py = ((i * 131 + elapsed * (28 + (i % 3) * 6)) % (h + 30)) - 15;
        ctx.fillRect(px, py, 5, 3);
      }
    } else if (season === 'autumn' && weather === 'clear') {
      for (let i = 0; i < 20; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(224, 118, 32, 0.86)' : 'rgba(240, 178, 42, 0.85)';
        const ax = ((i * 227 + elapsed * (40 + (i % 3) * 10) + Math.cos(elapsed * 1.8 + i) * 24) % (w + 40)) - 20;
        const ay = ((i * 119 + elapsed * (34 + (i % 4) * 8)) % (h + 30)) - 15;
        ctx.fillRect(ax, ay, 6, 4);
      }
    } else if (season === 'summer' && daylight < 0.48) {
      ctx.fillStyle = 'rgba(255, 240, 110, 0.85)';
      for (let i = 0; i < 14; i++) {
        const fx = ((i * 193 + Math.sin(elapsed * 0.9 + i * 1.7) * 45) % w + w) % w;
        const fy = h * 0.42 + ((i * 61 + Math.cos(elapsed * 1.3 + i) * 26) % (h * 0.35));
        const blink = Math.sin(elapsed * 4 + i * 2);
        if (blink > 0) ctx.fillRect(fx, fy, 3, 3);
      }
    }
    ctx.restore();
    void getWeatherWindVector;
  }

  private drawMob(
    ctx: CanvasRenderingContext2D,
    m: MobEntity,
    sx: number,
    sy: number,
    ts: number,
    light: number,
    elapsed: number,
    isNearbyVillager: boolean,
    isNearbyTame = false
  ) {
    ctx.save();
    const isMobSwimming = Boolean(m.inWater && m.deadTimer <= 0 && !m.sleeping);
    const swimPhase = m.swimCycle ?? elapsed * 5;
    const swimBob = isMobSwimming ? Math.sin(swimPhase * 1.1) * 3.5 : 0;
    ctx.translate(Math.round(sx), Math.round(sy + swimBob));

    // KO topple animation
    if (m.deadTimer > 0) {
      const t = Math.min(1, 1 - m.deadTimer / 0.42);
      ctx.rotate(t * 1.45 * m.facing);
      ctx.globalAlpha = Math.max(0.15, 1 - t * 0.85);
    } else if (isMobSwimming) {
      const movingInWater = Math.abs(m.vx) > 0.12;
      const tilt = movingInWater
        ? (m.kind === 'cow' || m.kind === 'pig' || m.kind === 'sheep' || m.kind === 'spider' ? 0.24 : 0.34)
        : 0.08;
      ctx.rotate((tilt + Math.sin(swimPhase * 1.8) * 0.06) * m.facing);
    }

    const babyScale = m.isBaby && m.kind !== 'villager' ? 0.64 : 1;
    ctx.scale(m.squashX * m.facing * babyScale, m.squashY * babyScale);
    const flash = m.hitFlash > 0 || (m.kind === 'creeper' && m.telegraphTimer > 0 && Math.floor(elapsed * 18) % 2 === 0);

    // Subtle ground shadow
    if (m.onGround && m.deadTimer <= 0 && !isMobSwimming) {
      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      ctx.fillRect(-m.w * ts * 0.42, -2, m.w * ts * 0.84, 4);
    }

    // Rich organic animation drivers shared across all mobs
    const speedRatio = Math.min(1, Math.abs(m.vx) / 2.2);
    const gaitPhase = isMobSwimming ? swimPhase * 2.2 : m.walkCycle * 8.5;
    const stride = isMobSwimming
      ? Math.sin(gaitPhase) * (speedRatio > 0.08 ? 0.58 : 0.25)
      : Math.sin(gaitPhase) * speedRatio * 0.56;
    const stepBounce = isMobSwimming ? 0 : Math.abs(Math.sin(gaitPhase)) * speedRatio * 2.6;
    const mobBreathe = !m.sleeping && m.deadTimer <= 0 ? Math.sin(elapsed * 2.6 + m.id * 1.7) * (0.65 + (1 - speedRatio) * 0.45) : 0;
    const headBob = Math.sin(elapsed * 2.1 + m.id * 2.3) * 0.035 + speedRatio * Math.sin(gaitPhase * 2) * 0.045;
    const isBlinking = !m.sleeping && m.deadTimer <= 0 && ((elapsed + m.id * 1.37) % 4.35) > 4.18;
    const earTwitch = !m.sleeping && ((elapsed * 1.65 + m.id * 0.93) % 5.1) > 4.84 ? 0.24 : 0;

    // Tiny zero-alloc helper for hip/shoulder/tail/ear pivoted shapes
    const pivotRect = (
      px: number,
      py: number,
      rot: number,
      rx: number,
      ry: number,
      w: number,
      h: number,
      color: string
    ) => {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.fillStyle = color;
      ctx.fillRect(rx, ry, w, h);
      ctx.restore();
    };

    if (m.kind === 'villager') {
      const profColors: Record<string, { robe: string; sash: string; hat?: string }> = {
        farmer: { robe: '#8c6642', sash: '#5c4128', hat: '#ebd06a' },
        blacksmith: { robe: '#75583d', sash: '#2d3036' },
        librarian: { robe: '#f5f1e6', sash: '#ad352d', hat: '#b8322a' },
        butcher: { robe: '#7d5b3b', sash: '#f2eee6' },
        cleric: { robe: '#6d3b8c', sash: '#3e2154' },
        cartographer: { robe: '#856544', sash: '#32788a' },
        fletcher: { robe: '#73573b', sash: '#4a7a38' },
        mason: { robe: '#825d42', sash: '#6e7378' },
        shepherd: { robe: '#785a3d', sash: '#d9d4c7' },
        miner: { robe: '#3d5066', sash: '#252e3a', hat: '#eab308' },
      };
      const pc = profColors[m.profession ?? 'farmer'] ?? profColors.farmer;
      if (m.sleeping) {
        ctx.translate(-8, -14);
        ctx.rotate(-Math.PI / 2);
        ctx.translate(0, 34);
      } else {
        ctx.translate(0, -stepBounce * 0.75 + mobBreathe * 0.45);
      }
      if (!m.sleeping) {
        ctx.rotate(stride * 0.08 + speedRatio * 0.04);
      }
      if (!m.sleeping) {
        pivotRect(-3, -12, -stride * 0.7, -3.5, 0, 7, 12, flash ? '#fff' : '#523b29');
        pivotRect(3, -12, stride * 0.7, -3.5, 0, 7, 12, flash ? '#fff' : '#694b34');
      }
      // Cute rounded villager robe
      ctx.save();
      ctx.translate(0, -45);
      this.drawChibiBox(ctx, -10, 0, 20, 31, 3.5, flash ? '#fff' : pc.robe);
      ctx.save();
      ctx.translate(0, 27);
      ctx.rotate(-stride * 0.14);
      this.drawChibiBox(ctx, -10.5, 0, 21, 15, 3, flash ? '#fff' : pc.sash);
      ctx.restore();
      ctx.restore();
      const jobAnim = m.attackAnim ?? 0;
      if (jobAnim > 0 && !m.sleeping) {
        const phase = Math.sin((jobAnim / 0.45) * Math.PI);
        ctx.save();
        ctx.translate(4, -34 + mobBreathe * 0.3);
        ctx.rotate(-0.95 + phase * 1.7);
        this.drawChibiBox(ctx, -3, -3, 18, 7, 2.5, flash ? '#fff' : '#8f6946');
        if (m.jobTool === 'pickaxe') {
          ctx.fillStyle = '#754e27';
          ctx.fillRect(11, -18, 4, 24);
          ctx.fillStyle = '#cfd6db';
          ctx.fillRect(4, -20, 18, 5);
          ctx.fillStyle = '#eff5f7';
          ctx.fillRect(6, -20, 12, 2);
        } else if (m.jobTool === 'hammer') {
          ctx.fillStyle = '#754e27';
          ctx.fillRect(11, -16, 4, 22);
          ctx.fillStyle = '#8b939c';
          ctx.fillRect(6, -20, 14, 7);
        } else if (m.jobTool === 'hoe') {
          ctx.fillStyle = '#754e27';
          ctx.fillRect(11, -18, 4, 24);
          ctx.fillStyle = '#d9b543';
          ctx.fillRect(11, -20, 12, 5);
        } else if (m.jobTool === 'book') {
          ctx.fillStyle = '#8f2920';
          ctx.fillRect(10, -10, 10, 13);
          ctx.fillStyle = '#f5efd6';
          ctx.fillRect(12, -8, 6, 9);
        }
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(0, -33 + mobBreathe * 0.25);
        ctx.rotate(m.sleeping ? 0 : Math.sin(gaitPhase) * speedRatio * 0.08);
        this.drawChibiBox(ctx, -11.5, -4, 23, 8.5, 3, flash ? '#fff' : '#946e4c');
        ctx.restore();
      }
      // Cute rounded chibi villager head with sparkling emerald eyes, blush & cute nose
      ctx.save();
      ctx.translate(0, -45);
      ctx.rotate(m.sleeping ? 0 : headBob);
      this.drawChibiBox(ctx, -11, -22, 22, 22, 5, flash ? '#fff' : '#e8bb94', '#261c15', 1.4);
      if (!flash) {
        ctx.fillStyle = '#5c3c26';
        ctx.beginPath();
        ctx.roundRect(-7, -14.5, 15, 2.5, 1.2);
        ctx.fill();
        this.drawCuteEye(ctx, 2, -11, 5, 5, '#1e8a47', m.sleeping || isBlinking);
        this.drawBlush(ctx, -2, -5.5, 4.5, 2.5);
        this.drawChibiBox(ctx, 7.5, -8, 5.5, 7, 2.2, '#d49d74', '#261c15', 1.1);
      }
      if (pc.hat && !flash) {
        this.drawChibiBox(ctx, -14, -24, 28, 4.5, 2, pc.hat);
        this.drawChibiBox(ctx, -10, -29, 20, 6.5, 2.5, pc.hat);
        if (m.profession === 'miner') {
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(6, -28, 5, 4);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(8, -27, 2, 2);
        }
      }
      ctx.restore();
      ctx.restore();

      // Sleeping Zzz animation above bed
      if (m.deadTimer <= 0 && m.sleeping) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = 'bold 12px "Chakra Petch", sans-serif';
        const drift = (elapsed * 14 + m.id * 9) % 24;
        ctx.fillStyle = `rgba(210, 232, 255, ${Math.max(0.25, 1 - drift / 24)})`;
        ctx.fillText('Zzz', sx + Math.sin(elapsed * 2 + m.id) * 5, sy - 38 - drift);
        ctx.restore();
      }

      // Damaged villager HP bar
      if (m.deadTimer <= 0 && m.hp < m.maxHp) {
        const bw = 32;
        const bh = 5;
        const by = m.sleeping ? sy - 46 : sy - m.h * ts - 12;
        ctx.fillStyle = '#1c1814';
        ctx.fillRect(sx - bw / 2 - 1, by - 1, bw + 2, bh + 2);
        ctx.fillStyle = '#d9382e';
        ctx.fillRect(sx - bw / 2, by, Math.round(bw * Math.max(0, m.hp / m.maxHp)), bh);
      }

      // Villager speech bubble (chatting with player or fellow villagers!)
      const hasBubble = Boolean(m.deadTimer <= 0 && !m.sleeping && m.chatBubble && (m.chatTimer ?? 0) > 0);
      if (hasBubble && m.chatBubble) {
        ctx.save();
        ctx.font = '600 11px "Be Vietnam Pro", sans-serif';
        const text = m.chatBubble;
        const padX = 8;
        const bw = Math.min(200, Math.ceil(ctx.measureText(text).width) + padX * 2);
        const bh = 22;
        const fade = Math.min(1, (m.chatTimer ?? 1) / 0.38);
        const bx = Math.round(sx - bw / 2);
        const by = Math.round(isNearbyVillager ? sy - 134 : sy - 108);
        ctx.globalAlpha = fade;
        ctx.fillStyle = 'rgba(252, 248, 232, 0.96)';
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 5);
        ctx.fill();
        ctx.strokeStyle = '#5c4932';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = 'rgba(252, 248, 232, 0.96)';
        ctx.beginPath();
        ctx.moveTo(sx - 4, by + bh - 1);
        ctx.lineTo(sx + 4, by + bh - 1);
        ctx.lineTo(sx, by + bh + 5);
        ctx.closePath();
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#241b12';
        ctx.fillText(text, sx, by + 14.5, bw - 8);
        ctx.restore();
      }

      // Name & trade prompt above villager
      if (m.deadTimer <= 0 && (isNearbyVillager || light > 0.35)) {
        ctx.save();
        ctx.textAlign = 'center';
        const label = m.villagerName ?? 'Dân làng';
        ctx.font = 'bold 11px "Be Vietnam Pro", sans-serif';
        if (isNearbyVillager) {
          const prof = m.profession ? VILLAGER_PROFESSION_LABELS[m.profession] : '';
          ctx.fillStyle = 'rgba(28, 23, 18, 0.9)';
          const py = m.sleeping ? sy - 76 : sy - 108;
          ctx.fillRect(sx - 64, py, 128, 24);
          ctx.strokeStyle = '#d4af37';
          ctx.lineWidth = 2;
          ctx.strokeRect(sx - 64, py, 128, 24);
          ctx.fillStyle = '#ffe680';
          ctx.fillText(m.sleeping ? `[F] Đánh thức` : `[F] ${prof}`, sx, py + 16);
        } else if (!m.sleeping && !hasBubble) {
          ctx.fillStyle = 'rgba(255, 250, 230, 0.85)';
          ctx.fillText(label, sx, sy - 82);
        }
        ctx.restore();
      }
      return;
    }

    if (m.kind === 'iron_golem') {
      const gAtk = m.attackAnim ?? 0;
      const slamP = gAtk > 0 ? 1 - gAtk / 0.52 : 0;
      pivotRect(-6, -26, -stride * 0.65, -5, 0, 10, 26, flash ? '#fff' : '#b0b8bf');
      pivotRect(6, -26, stride * 0.65, -5, 0, 10, 26, flash ? '#fff' : '#cdd4db');
      pivotRect(-11, -56 + mobBreathe * 0.5, stride * 0.85, -4.5, 0, 9, 40, flash ? '#fff' : '#b9c0c7');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.65 + mobBreathe * 0.6);
      ctx.rotate(stride * 0.06 + (gAtk > 0 ? Math.sin(slamP * Math.PI) * 0.14 : 0));
      this.drawChibiBox(ctx, -17, -62, 34, 38, 6, flash ? '#fff' : '#e0e5eb', '#2a2e33', 1.5);
      if (!flash) {
        ctx.fillStyle = '#5ba339';
        ctx.beginPath();
        ctx.roundRect(-13, -58, 6, 15, 2);
        ctx.roundRect(7, -41, 6, 13, 2);
        ctx.fill();
      }
      // Cute friendly gentle-giant chibi head with little sprout!
      ctx.save();
      ctx.translate(0, -62);
      ctx.rotate(headBob * 0.7);
      this.drawChibiBox(ctx, -11, -21, 22, 22, 5, flash ? '#fff' : '#e9edf2', '#2a2e33', 1.5);
      if (!flash) {
        ctx.fillStyle = '#5ba339';
        ctx.fillRect(-3, -25, 2, 4);
        ctx.fillStyle = '#ffd94d';
        ctx.fillRect(-4, -27, 4, 3);
        this.drawChibiBox(ctx, 8, -8, 5, 8, 2, '#aeb5bd', '#2a2e33', 1);
        this.drawCuteEye(ctx, 2, -13, 4.5, 4.5, '#d14334', isBlinking);
        this.drawBlush(ctx, -1, -7, 4.5, 2.4);
      }
      ctx.restore();
      if (gAtk > 0) {
        const armAngle = -2.35 + Math.sin(slamP * Math.PI) * 2.75;
        ctx.save();
        ctx.translate(10, -56);
        ctx.rotate(armAngle);
        this.drawChibiBox(ctx, -4.5, 0, 10, 42, 3.5, flash ? '#fff' : '#d2d8de');
        if (!flash) {
          ctx.fillStyle = '#eb3636';
          ctx.fillRect(1, 38, 5, 4);
        }
        ctx.restore();
        ctx.strokeStyle = `rgba(240, 248, 255, ${(1 - slamP) * 0.9})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(16, -42, 36, -1.5, 0.55);
        ctx.stroke();
      } else {
        ctx.save();
        ctx.translate(12, -58);
        ctx.rotate(-stride * 0.85 + Math.sin(elapsed * 2 + m.id) * 0.04);
        this.drawChibiBox(ctx, -4.5, 0, 9.5, 40, 3.5, flash ? '#fff' : '#d2d8de');
        if (!flash) {
          ctx.fillStyle = '#eb3636';
          ctx.beginPath();
          ctx.roundRect(0, 36, 5, 5, 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    } else if (m.kind === 'cow') {
      const graze = speedRatio < 0.08 && Math.sin(elapsed * 0.9 + m.id) > 0.65 ? 0.34 : 0;
      pivotRect(-11, -13, stride * 0.72, -3.5, 0, 7, 13, flash ? '#fff' : '#4a3324');
      pivotRect(10, -13, -stride * 0.72, -3.5, 0, 7, 13, flash ? '#fff' : '#4a3324');
      pivotRect(-17, -27 - stepBounce * 0.5, 0.25 + Math.sin(elapsed * 4.2 + m.id) * 0.24, -2, 0, 3, 11, flash ? '#fff' : '#5e432e');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.5 + mobBreathe * 0.5);
      ctx.rotate(stride * 0.04);
      this.drawChibiBox(ctx, -17, -31, 32, 19, 5, flash ? '#fff' : '#73533a');
      if (!flash) {
        ctx.fillStyle = '#f5f0e6';
        ctx.beginPath();
        ctx.roundRect(-10, -27, 11, 9, 3);
        ctx.roundRect(5, -31, 8, 7, 2.5);
        ctx.fill();
        ctx.fillStyle = '#f5aeb6';
        ctx.beginPath();
        ctx.roundRect(-8, -14, 9, 3.5, 1.5);
        ctx.fill();
      }
      pivotRect(-12, -13 + stepBounce * 0.4, -stride * 0.72, -3.5, 0, 7, 13, flash ? '#fff' : '#5e432e');
      pivotRect(8, -13 + stepBounce * 0.4, stride * 0.72, -3.5, 0, 7, 13, flash ? '#fff' : '#5e432e');
      ctx.save();
      ctx.translate(12, -29);
      ctx.rotate(headBob + graze);
      this.drawChibiBox(ctx, -3, -12, 16, 17, 4.5, flash ? '#fff' : '#73533a');
      if (!flash) {
        this.drawChibiBox(ctx, 6, -3, 8, 7.5, 3, '#f2c4ca', '#2b1d16', 1);
        this.drawCuteEye(ctx, 5, -9.5, 4, 4, '#1f1c18', isBlinking);
        this.drawBlush(ctx, 2, -4, 3.5, 2);
        this.drawChibiBox(ctx, -1, -15, 3.5, 4.5, 1.5, '#f0e6d2', '#2b1d16', 0.9);
      }
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'pig') {
      pivotRect(-9, -10, stride * 0.78, -3, 0, 6, 10, flash ? '#fff' : '#d6858a');
      pivotRect(8, -10, -stride * 0.78, -3, 0, 6, 10, flash ? '#fff' : '#d6858a');
      pivotRect(-15, -20 - stepBounce * 0.4, Math.sin(elapsed * 9 + m.id) * 0.35, -4, -2, 5, 4, flash ? '#fff' : '#f29ea3');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.55 + mobBreathe * 0.45);
      ctx.rotate(stride * 0.05);
      this.drawChibiBox(ctx, -15, -26, 29, 17, 6, flash ? '#fff' : '#ffadb2');
      pivotRect(-11, -10 + stepBounce * 0.45, -stride * 0.78, -3, 0, 6, 10, flash ? '#fff' : '#f29ea3');
      pivotRect(6, -10 + stepBounce * 0.45, stride * 0.78, -3, 0, 6, 10, flash ? '#fff' : '#f29ea3');
      ctx.save();
      ctx.translate(10, -23);
      ctx.rotate(headBob * 1.2);
      this.drawChibiBox(ctx, -2, -10, 15, 15, 5, flash ? '#fff' : '#ffadb2');
      if (!flash) {
        this.drawChibiBox(ctx, 10, -3 + Math.sin(elapsed * 7 + m.id) * 0.6, 6, 7, 2.5, '#e87d84', '#2e1a1c', 1);
        this.drawCuteEye(ctx, 6, -7.5, 4, 4, '#241b1c', isBlinking);
        this.drawBlush(ctx, 3, -2, 4, 2.2, 'rgba(255, 105, 138, 0.55)');
      }
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'sheep') {
      const graze = speedRatio < 0.08 && Math.sin(elapsed * 0.8 + m.id * 2) > 0.62 ? 0.38 : 0;
      pivotRect(-9, -12, stride * 0.65, -3, 0, 6, 12, flash ? '#fff' : '#c2ad95');
      pivotRect(8, -12, -stride * 0.65, -3, 0, 6, 12, flash ? '#fff' : '#c2ad95');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.55 + mobBreathe * 0.5);
      ctx.rotate(stride * 0.045);
      pivotRect(-17, -25, Math.sin(elapsed * 5 + m.id) * 0.25, -4, -3, 6, 7, flash ? '#fff' : '#f5f1e8');
      this.drawChibiBox(ctx, -17, -33, 34, 23, 8, flash ? '#fff' : '#fbf8f2', '#4d453b', 1.4);
      if (!flash) {
        ctx.fillStyle = '#ebe5d8';
        ctx.beginPath();
        ctx.roundRect(-12, -26, 10, 11, 4);
        ctx.fill();
      }
      pivotRect(-11, -12 + stepBounce * 0.45, -stride * 0.65, -3, 0, 6, 12, flash ? '#fff' : '#d9c5ae');
      pivotRect(6, -12 + stepBounce * 0.45, stride * 0.65, -3, 0, 6, 12, flash ? '#fff' : '#d9c5ae');
      ctx.save();
      ctx.translate(12, -27);
      ctx.rotate(headBob + graze);
      this.drawChibiBox(ctx, -2, -9, 14, 15, 5, flash ? '#fff' : '#ebd4c0');
      if (!flash) {
        ctx.fillStyle = '#fbf8f2';
        ctx.beginPath();
        ctx.roundRect(-3, -12, 12, 6, 3);
        ctx.fill();
        this.drawCuteEye(ctx, 6, -5, 4, 4, '#241e1b', isBlinking);
        this.drawBlush(ctx, 3, -0.5, 4, 2.2);
      }
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'chicken') {
      const peck = speedRatio < 0.08 && Math.sin(elapsed * 2.2 + m.id) > 0.72 ? 0.52 : 0;
      const wingFlap = !m.onGround || isMobSwimming ? Math.sin(elapsed * 28 + m.id) * 0.85 - 0.35 : Math.sin(gaitPhase) * speedRatio * 0.16;
      pivotRect(-1, -8, -stride * 0.9, -1.5, 0, 3, 8, '#cf9c23');
      pivotRect(3, -8, stride * 0.9, -1.5, 0, 3, 8, '#e8b32c');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.7 + mobBreathe * 0.4);
      pivotRect(-8, -17, -0.35 + Math.sin(elapsed * 6 + m.id) * 0.15, -4, -3, 6, 5, flash ? '#fff' : '#ede9de');
      this.drawChibiBox(ctx, -9, -20, 18, 14, 5.5, flash ? '#fff' : '#fcfaf5');
      pivotRect(-2, -16, wingFlap, -5, -1, 10, 7, flash ? '#fff' : '#ebe6dc');
      ctx.save();
      ctx.translate(6, -18);
      ctx.rotate(headBob * 1.4 + peck);
      this.drawChibiBox(ctx, -4, -10, 12, 12, 4.5, flash ? '#fff' : '#fcfaf5');
      if (!flash) {
        this.drawChibiBox(ctx, 6, -5, 5.5, 4, 1.5, '#f2b830', '#402c0a', 0.9);
        ctx.fillStyle = '#e03636';
        ctx.beginPath();
        ctx.roundRect(4, -1, 3.5, 4, 1.5);
        ctx.roundRect(0, -13, 4, 3.5, 1.5);
        ctx.fill();
        this.drawCuteEye(ctx, 2, -7.5, 3.2, 3.2, '#1f1c18', isBlinking);
        this.drawBlush(ctx, 0, -4, 3, 1.8);
      }
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'wolf') {
      const sit = m.sitting ? 5 : 0;
      const collar = m.tamed ? (TAME_CONFIG.wolf?.collar ?? '#e02f2f') : null;
      const wagSpeed = m.tamed ? 14 : m.angry ? 10 : 4.2;
      const wagAmp = m.tamed ? 0.52 : 0.25;
      pivotRect(-13, -20 + sit, -0.25 + Math.sin(elapsed * wagSpeed + m.id) * wagAmp, -9, -2, 10, 4.5, flash ? '#fff' : '#c9c6be');
      pivotRect(-9, -12 + sit, stride * 0.78, -2.5, 0, 5, 12 - sit, flash ? '#fff' : '#9c998f');
      pivotRect(8, -12 + sit, -stride * 0.78, -2.5, 0, 5, 12 - sit, flash ? '#fff' : '#9c998f');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.6 + mobBreathe * 0.45);
      ctx.rotate(m.sitting ? -0.18 : stride * 0.045);
      this.drawChibiBox(ctx, -13, -25 + sit, 25, 14, 4.5, flash ? '#fff' : '#e3e0d8');
      this.drawChibiBox(ctx, 3, -27 + sit, 12, 16, 4.5, flash ? '#fff' : '#f5f3ee');
      if (collar && !flash) {
        ctx.fillStyle = collar;
        ctx.fillRect(9, -26 + sit, 4, 14);
      }
      pivotRect(-11, -12 + sit + stepBounce * 0.45, -stride * 0.78, -2.5, 0, 5, 12 - sit, flash ? '#fff' : '#b5b2a8');
      pivotRect(6, -12 + sit + stepBounce * 0.45, stride * 0.78, -2.5, 0, 5, 12 - sit, flash ? '#fff' : '#b5b2a8');
      ctx.save();
      ctx.translate(11, -26 + sit);
      ctx.rotate(headBob + (m.tamed && speedRatio < 0.08 ? Math.sin(elapsed * 1.4 + m.id) * 0.14 : 0));
      this.drawChibiBox(ctx, -2, -9, 15, 14, 5, flash ? '#fff' : '#ebe8e1');
      pivotRect(1, -9, -earTwitch, -1.5, -5.5, 4.5, 6, flash ? '#fff' : '#dedbd3');
      pivotRect(8, -9, earTwitch, -1.5, -5.5, 4.5, 6, flash ? '#fff' : '#dedbd3');
      if (!flash) {
        this.drawChibiBox(ctx, 10, -2, 6, 5.5, 2, '#f5f3ee', '#2b2623', 1);
        ctx.fillStyle = '#24211e';
        ctx.fillRect(14, -2, 2.5, 2.5);
        this.drawCuteEye(ctx, 6, -6, 3.8, 3.8, m.angry ? '#d92626' : '#1f1c18', isBlinking);
        this.drawBlush(ctx, 3, -1.5, 3.8, 2);
      }
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'fox') {
      const sit = m.sitting ? 4 : 0;
      const collar = m.tamed ? (TAME_CONFIG.fox?.collar ?? '#2db84e') : null;
      ctx.save();
      ctx.translate(-12, -16 + sit);
      ctx.rotate(0.12 + Math.sin(elapsed * 5.2 + m.id) * 0.28);
      this.drawChibiBox(ctx, -11, -3.5, 12, 7, 3, flash ? '#fff' : '#eb762d');
      ctx.fillStyle = '#faf6ee';
      ctx.beginPath();
      ctx.roundRect(-14, -3, 6, 6, 2.5);
      ctx.fill();
      ctx.restore();
      pivotRect(-8, -10 + sit, stride * 0.72, -2.5, 0, 5, 10 - sit, '#241c19');
      pivotRect(8, -10 + sit, -stride * 0.72, -2.5, 0, 5, 10 - sit, '#241c19');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.65 + mobBreathe * 0.4);
      this.drawChibiBox(ctx, -12, -21 + sit, 24, 12, 4.5, flash ? '#fff' : '#f07e35');
      if (collar && !flash) {
        ctx.fillStyle = collar;
        ctx.fillRect(7, -21 + sit, 4, 12);
      }
      pivotRect(-10, -10 + sit + stepBounce * 0.45, -stride * 0.72, -2.5, 0, 5, 10 - sit, '#302622');
      pivotRect(6, -10 + sit + stepBounce * 0.45, stride * 0.72, -2.5, 0, 5, 10 - sit, '#302622');
      ctx.save();
      ctx.translate(10, -21 + sit);
      ctx.rotate(headBob * 1.2);
      this.drawChibiBox(ctx, -2, -9, 15, 13.5, 5, flash ? '#fff' : '#f07e35');
      pivotRect(1, -9, -earTwitch * 1.1, -1.5, -5.5, 4.5, 6, flash ? '#fff' : '#f07e35');
      pivotRect(8, -9, earTwitch * 1.1, -1.5, -5.5, 4.5, 6, flash ? '#fff' : '#f07e35');
      if (!flash) {
        ctx.fillStyle = '#faf6ee';
        ctx.beginPath();
        ctx.roundRect(3, -1.5, 11, 5.5, 2.5);
        ctx.fill();
        ctx.fillStyle = '#1f1a18';
        ctx.fillRect(12, -1.5, 3, 3);
        this.drawCuteEye(ctx, 6, -6, 3.8, 3.8, '#1f1a18', isBlinking);
        this.drawBlush(ctx, 2.5, -2, 3.8, 2);
      }
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'ocelot') {
      const sit = m.sitting ? 4 : 0;
      const collar = m.tamed ? (TAME_CONFIG.ocelot?.collar ?? '#2f82e6') : null;
      ctx.save();
      ctx.translate(-11, -16 + sit);
      ctx.rotate(-0.2 + Math.sin(elapsed * 6.2 + m.id) * 0.34);
      this.drawChibiBox(ctx, -10, -2, 11, 3.5, 1.5, flash ? '#fff' : '#f2c355');
      pivotRect(-10, -1, Math.sin(elapsed * 6.2 + m.id - 0.8) * 0.35, -5, -1.5, 6, 3, flash ? '#fff' : '#d9a136');
      ctx.restore();
      pivotRect(-7, -10 + sit, stride * 0.72, -2, 0, 4, 10 - sit, flash ? '#fff' : '#d4a640');
      pivotRect(7, -10 + sit, -stride * 0.72, -2, 0, 4, 10 - sit, flash ? '#fff' : '#d4a640');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.5 + mobBreathe * 0.4);
      this.drawChibiBox(ctx, -11, -20 + sit, 21, 11, 4.5, flash ? '#fff' : '#f2c355');
      if (!flash) {
        ctx.fillStyle = '#96651f';
        ctx.fillRect(-6, -18 + sit, 3, 3);
        ctx.fillRect(2, -16 + sit, 3, 3);
      }
      if (collar && !flash) {
        ctx.fillStyle = collar;
        ctx.fillRect(6, -20 + sit, 3, 11);
      }
      pivotRect(-9, -10 + sit + stepBounce * 0.35, -stride * 0.72, -2, 0, 4, 10 - sit, flash ? '#fff' : '#f2c355');
      pivotRect(5, -10 + sit + stepBounce * 0.35, stride * 0.72, -2, 0, 4, 10 - sit, flash ? '#fff' : '#f2c355');
      ctx.save();
      ctx.translate(9, -20 + sit);
      ctx.rotate(headBob);
      this.drawChibiBox(ctx, -2, -9, 13, 11.5, 4.5, flash ? '#fff' : '#f7ca5e');
      pivotRect(1, -9, -earTwitch, -1, -4.5, 3.5, 5, flash ? '#fff' : '#f7ca5e');
      pivotRect(7, -9, earTwitch, -1, -4.5, 3.5, 5, flash ? '#fff' : '#f7ca5e');
      if (!flash) {
        this.drawCuteEye(ctx, 5, -5.5, 3.8, 3.4, '#2dad42', isBlinking);
        this.drawBlush(ctx, 2, -1.5, 3.5, 1.8);
      }
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'rabbit') {
      const hopPhase = Math.sin(m.walkCycle * 10);
      const hop = m.sitting ? 0 : Math.abs(hopPhase) * speedRatio * 7;
      const hopTilt = m.sitting ? 0 : Math.cos(m.walkCycle * 10) * speedRatio * 0.24;
      const collar = m.tamed ? (TAME_CONFIG.rabbit?.collar ?? '#f279b6') : null;
      ctx.save();
      ctx.translate(0, -hop + mobBreathe * 0.3);
      ctx.rotate(hopTilt);
      ctx.fillStyle = '#faf8f2';
      ctx.beginPath();
      ctx.arc(-10, -8 + Math.sin(elapsed * 8 + m.id) * 0.6, 3, 0, Math.PI * 2);
      ctx.fill();
      this.drawChibiBox(ctx, -8, -14, 15, 11.5, 5, flash ? '#fff' : '#e6d0b3');
      if (collar && !flash) {
        ctx.fillStyle = collar;
        ctx.fillRect(4, -14, 5, 3);
      }
      ctx.save();
      ctx.translate(6, -13);
      ctx.rotate(headBob);
      this.drawChibiBox(ctx, -3, -9.5, 12, 11.5, 5, flash ? '#fff' : '#ebd7bc');
      pivotRect(0, -9, -0.18 - hopTilt * 1.4 - earTwitch, -1.5, -10, 3.5, 10, flash ? '#fff' : '#dbc3a4');
      pivotRect(5, -9, -0.08 - hopTilt * 1.2 + earTwitch, -1.5, -9, 3.5, 9, flash ? '#fff' : '#ebd7bc');
      if (!flash) {
        ctx.fillStyle = '#f58ca6';
        ctx.fillRect(7.5, -3 + Math.sin(elapsed * 12 + m.id) * 0.4, 2.5, 2.5);
        this.drawCuteEye(ctx, 4, -6.5, 3.2, 3.2, '#241e1b', isBlinking);
        this.drawBlush(ctx, 1.5, -2.5, 3.2, 1.8);
      }
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'panda') {
      const sit = m.sitting ? 5 : 0;
      const collar = m.tamed ? (TAME_CONFIG.panda?.collar ?? '#5ec936') : null;
      pivotRect(-10, -12 + sit, stride * 0.55, -4, 0, 8, 12 - sit, '#1d1c21');
      pivotRect(10, -12 + sit, -stride * 0.55, -4, 0, 8, 12 - sit, '#1d1c21');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.5 + mobBreathe * 0.65);
      ctx.rotate(stride * 0.05);
      this.drawChibiBox(ctx, -17, -32 + sit, 34, 22, 7, flash ? '#fff' : '#faf8f2');
      if (!flash) {
        ctx.fillStyle = '#242229';
        ctx.beginPath();
        ctx.roundRect(-17, -32 + sit, 11, 22, [7, 2, 2, 7]);
        ctx.roundRect(8, -32 + sit, 9, 10, 3);
        ctx.fill();
      }
      if (collar && !flash) {
        ctx.fillStyle = collar;
        ctx.fillRect(9, -26 + sit, 5, 14);
      }
      pivotRect(-12, -12 + sit + stepBounce * 0.35, -stride * 0.55, -4, 0, 8, 12 - sit, '#242229');
      pivotRect(8, -12 + sit + stepBounce * 0.35, stride * 0.55, -4, 0, 8, 12 - sit, '#242229');
      ctx.save();
      ctx.translate(11, -30 + sit);
      ctx.rotate(headBob * 0.9);
      this.drawChibiBox(ctx, -2, -13, 18, 16, 6, flash ? '#fff' : '#faf8f2');
      if (!flash) {
        ctx.fillStyle = '#242229';
        ctx.beginPath();
        ctx.roundRect(-2, -17 + earTwitch * 2, 5.5, 5.5, 2.5);
        ctx.roundRect(11, -17 + earTwitch * 2, 5.5, 5.5, 2.5);
        ctx.roundRect(5, -9, 5.5, 5.5, 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(7.5, -8, 1.8, 1.8);
        ctx.fillStyle = '#242229';
        ctx.fillRect(12, -3, 4.5, 3.5);
        this.drawBlush(ctx, 3, -3, 4.5, 2.4);
      }
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'polar_bear') {
      const sit = m.sitting ? 5 : 0;
      const collar = m.tamed ? (TAME_CONFIG.polar_bear?.collar ?? '#29d4e0') : null;
      pivotRect(-11, -16 + sit, stride * 0.52, -4.5, 0, 9, 16 - sit, flash ? '#fff' : '#dce5f0');
      pivotRect(11, -16 + sit, -stride * 0.52, -4.5, 0, 9, 16 - sit, flash ? '#fff' : '#dce5f0');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.5 + mobBreathe * 0.65);
      ctx.rotate(stride * 0.04);
      this.drawChibiBox(ctx, -20, -38 + sit, 40, 24, 7.5, flash ? '#fff' : '#f7faff');
      ctx.fillStyle = '#f7faff';
      ctx.beginPath();
      ctx.arc(-21, -31 + sit, 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (collar && !flash) {
        ctx.fillStyle = collar;
        ctx.fillRect(11, -36 + sit, 5, 20);
      }
      pivotRect(-13, -16 + sit + stepBounce * 0.35, -stride * 0.52, -4.5, 0, 9, 16 - sit, flash ? '#fff' : '#eef4fa');
      pivotRect(9, -16 + sit + stepBounce * 0.35, stride * 0.52, -4.5, 0, 9, 16 - sit, flash ? '#fff' : '#eef4fa');
      ctx.save();
      ctx.translate(13, -34 + sit);
      ctx.rotate(headBob * 0.8);
      this.drawChibiBox(ctx, -2, -12, 18, 16, 6, flash ? '#fff' : '#f7faff');
      if (!flash) {
        this.drawChibiBox(ctx, 0, -16, 5, 5, 2.5, '#f7faff');
        this.drawChibiBox(ctx, 10, -16, 5, 5, 2.5, '#f7faff');
        ctx.fillStyle = '#242933';
        ctx.beginPath();
        ctx.roundRect(12, -3, 5, 4, 1.5);
        ctx.fill();
        this.drawCuteEye(ctx, 8, -8, 3.8, 3.8, '#1f2329', isBlinking);
        this.drawBlush(ctx, 4, -3, 4.5, 2.2);
      }
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'camel') {
      const sit = m.sitting ? 10 : 0;
      const collar = m.tamed ? (TAME_CONFIG.camel?.collar ?? '#e6a82e') : null;
      pivotRect(-11, -22 + sit, stride * 0.62, -3, 0, 6, 22 - sit, flash ? '#fff' : '#b38646');
      pivotRect(10, -22 + sit, -stride * 0.62, -3, 0, 6, 22 - sit, flash ? '#fff' : '#b38646');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.55 + mobBreathe * 0.5);
      this.drawChibiBox(ctx, -18, -38 + sit, 34, 18, 5.5, flash ? '#fff' : '#dbab61');
      this.drawChibiBox(ctx, -9, -46 + sit, 16, 10, 4.5, flash ? '#fff' : '#dbab61');
      if (collar && !flash) {
        this.drawChibiBox(ctx, -10, -40 + sit, 18, 12, 3, collar);
        ctx.fillStyle = '#cf3229';
        ctx.fillRect(-8, -38 + sit, 14, 4);
      }
      pivotRect(-13, -22 + sit + stepBounce * 0.4, -stride * 0.62, -3, 0, 6, 22 - sit, flash ? '#fff' : '#c99851');
      pivotRect(8, -22 + sit + stepBounce * 0.4, stride * 0.62, -3, 0, 6, 22 - sit, flash ? '#fff' : '#c99851');
      ctx.save();
      ctx.translate(12, -34 + sit);
      ctx.rotate(-stride * 0.16 + Math.sin(elapsed * 2 + m.id) * 0.05);
      this.drawChibiBox(ctx, -2, -22, 9, 24, 3, flash ? '#fff' : '#e3b366');
      ctx.save();
      ctx.translate(2, -22);
      ctx.rotate(headBob + stride * 0.14);
      this.drawChibiBox(ctx, -2, -7, 17, 11.5, 4.5, flash ? '#fff' : '#e3b366');
      if (!flash) {
        this.drawCuteEye(ctx, 8, -4.5, 3.8, 3.8, '#1f1a15', isBlinking);
        this.drawBlush(ctx, 5, 0.5, 4, 2);
      }
      ctx.restore();
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'frog') {
      const hopPhase = Math.sin(m.walkCycle * 10);
      const hop = m.sitting ? 0 : Math.abs(hopPhase) * speedRatio * 9;
      const croak = Math.max(0, Math.sin(elapsed * 2.8 + m.id * 3)) * 2.2;
      const collar = m.tamed ? (TAME_CONFIG.frog?.collar ?? '#ffd93d') : null;
      ctx.save();
      ctx.translate(0, -hop);
      ctx.rotate(m.sitting ? 0 : -Math.cos(m.walkCycle * 10) * speedRatio * 0.25);
      pivotRect(-8, -3, hop > 1 ? 0.8 : -0.25, -5, -2, 7, 5, flash ? '#fff' : '#408a33');
      this.drawChibiBox(ctx, -10.5, -12, 21, 11, 5, flash ? '#fff' : '#58b347');
      ctx.fillStyle = '#f5e487';
      ctx.beginPath();
      ctx.roundRect(-6, -4 - croak * 0.25, 14 + croak * 0.8, 3.5 + croak, 2);
      ctx.fill();
      if (collar && !flash) {
        ctx.fillStyle = collar;
        ctx.fillRect(-3, -12, 4, 4);
      }
      this.drawChibiBox(ctx, -9, -16.5, 6, 6, 3, '#4aa13a');
      this.drawChibiBox(ctx, 3, -16.5, 6, 6, 3, '#4aa13a');
      if (!flash) {
        this.drawCuteEye(ctx, 5, -15, 3, 3, '#181f16', isBlinking);
        this.drawBlush(ctx, 2, -7.5, 4, 2);
      }
      ctx.restore();
    } else if (m.kind === 'horse') {
      const sit = m.sitting ? 6 : 0;
      const collar = m.tamed ? (TAME_CONFIG.horse?.collar ?? '#b85c28') : null;
      const coatVariants = ['#9c623b', '#d4b087', '#523a2a', '#e8e2d8'];
      const coat = coatVariants[m.id % coatVariants.length];
      const maneCol = m.id % 4 === 3 ? '#cfc9bd' : '#302219';
      pivotRect(-18, -31 + sit, 0.28 + Math.sin(elapsed * 4.5 + m.id) * 0.26 + stride * 0.2, -3, 0, 5, 18, flash ? '#fff' : maneCol);
      pivotRect(-12, -20 + sit, stride * 0.85, -3, 0, 6, 20 - sit, flash ? '#fff' : '#422c1e');
      pivotRect(10, -20 + sit, -stride * 0.85, -3, 0, 6, 20 - sit, flash ? '#fff' : '#422c1e');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.75 + mobBreathe * 0.5);
      ctx.rotate(stride * 0.06);
      this.drawChibiBox(ctx, -18, -38 + sit, 36, 19, 5.5, flash ? '#fff' : coat);
      if (collar && !flash) {
        this.drawChibiBox(ctx, -7, -39 + sit, 14, 10, 3, '#69391d');
        ctx.fillStyle = collar;
        ctx.fillRect(-5, -38 + sit, 10, 4);
      }
      pivotRect(-14, -20 + sit + stepBounce * 0.45, -stride * 0.85, -3, 0, 6, 20 - sit, flash ? '#fff' : coat);
      pivotRect(8, -20 + sit + stepBounce * 0.45, stride * 0.85, -3, 0, 6, 20 - sit, flash ? '#fff' : coat);
      ctx.fillStyle = '#241c17';
      ctx.fillRect(-17, -4, 6, 4);
      ctx.fillRect(5, -4, 6, 4);
      ctx.save();
      ctx.translate(12, -34 + sit);
      ctx.rotate(-stride * 0.14 + headBob * 0.7);
      this.drawChibiBox(ctx, -3, -22, 11, 24, 3.5, flash ? '#fff' : coat);
      ctx.fillStyle = flash ? '#fff' : maneCol;
      ctx.fillRect(-6, -22, 4, 20);
      ctx.save();
      ctx.translate(2, -21);
      ctx.rotate(headBob * 0.6);
      this.drawChibiBox(ctx, -2, -7, 18, 11.5, 4.5, flash ? '#fff' : coat);
      ctx.fillRect(0, -11, 3.5, 6);
      if (!flash) {
        this.drawCuteEye(ctx, 7, -4.5, 3.8, 3.8, '#1b1612', isBlinking);
        this.drawBlush(ctx, 4, 0.5, 4, 2);
      }
      ctx.restore();
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'donkey') {
      const sit = m.sitting ? 5 : 0;
      const collar = m.tamed ? (TAME_CONFIG.donkey?.collar ?? '#8a8275') : null;
      pivotRect(-16, -28 + sit, 0.25 + Math.sin(elapsed * 4.2 + m.id) * 0.2, -2, 0, 4, 15, flash ? '#fff' : '#4a4541');
      pivotRect(-11, -18 + sit, stride * 0.76, -3, 0, 6, 18 - sit, flash ? '#fff' : '#69625b');
      pivotRect(9, -18 + sit, -stride * 0.76, -3, 0, 6, 18 - sit, flash ? '#fff' : '#69625b');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.65 + mobBreathe * 0.45);
      this.drawChibiBox(ctx, -16, -34 + sit, 32, 17, 5, flash ? '#fff' : '#8a8279');
      if (collar && !flash) {
        this.drawChibiBox(ctx, -9, -32 + sit, 14, 11, 3, '#ad763b');
      }
      pivotRect(-13, -18 + sit + stepBounce * 0.4, -stride * 0.76, -3, 0, 6, 18 - sit, flash ? '#fff' : '#8a8279');
      pivotRect(7, -18 + sit + stepBounce * 0.4, stride * 0.76, -3, 0, 6, 18 - sit, flash ? '#fff' : '#8a8279');
      ctx.save();
      ctx.translate(11, -31 + sit);
      ctx.rotate(-stride * 0.12 + headBob * 0.8);
      this.drawChibiBox(ctx, -2, -19, 10, 21, 3, flash ? '#fff' : '#8a8279');
      ctx.fillStyle = '#383430';
      ctx.fillRect(-5, -19, 4, 17);
      this.drawChibiBox(ctx, 0, -25, 16, 10.5, 4, flash ? '#fff' : '#948c83');
      if (!flash) {
        ctx.fillStyle = '#ebe4d8';
        ctx.beginPath();
        ctx.roundRect(10, -21, 6, 6, 2);
        ctx.fill();
        this.drawCuteEye(ctx, 6.5, -22.5, 3.6, 3.2, '#1f1c19', isBlinking);
        this.drawBlush(ctx, 4, -18, 3.5, 2);
      }
      pivotRect(1, -24, -0.25 - earTwitch, -1.5, -11, 3.5, 11, flash ? '#fff' : '#736c64');
      pivotRect(5, -24, 0.08 + earTwitch, -1.5, -11, 3.5, 11, flash ? '#fff' : '#8a8279');
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'llama') {
      const sit = m.sitting ? 6 : 0;
      const collar = m.tamed ? (TAME_CONFIG.llama?.collar ?? '#e0527b') : null;
      const fleece = m.id % 2 === 0 ? '#f2eadc' : '#cfb897';
      pivotRect(-11, -20 + sit, stride * 0.65, -3, 0, 6, 20 - sit, flash ? '#fff' : '#d6cbb9');
      pivotRect(9, -20 + sit, -stride * 0.65, -3, 0, 6, 20 - sit, flash ? '#fff' : '#d6cbb9');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.6 + mobBreathe * 0.5);
      this.drawChibiBox(ctx, -16, -38 + sit, 31, 20, 6, flash ? '#fff' : fleece);
      if (collar && !flash) {
        this.drawChibiBox(ctx, -9, -39 + sit, 16, 13, 3, collar);
        ctx.fillStyle = '#ffd659';
        ctx.fillRect(-7, -34 + sit, 12, 3);
      }
      pivotRect(-13, -20 + sit + stepBounce * 0.4, -stride * 0.65, -3, 0, 6, 20 - sit, flash ? '#fff' : fleece);
      pivotRect(7, -20 + sit + stepBounce * 0.4, stride * 0.65, -3, 0, 6, 20 - sit, flash ? '#fff' : fleece);
      ctx.save();
      ctx.translate(10, -34 + sit);
      ctx.rotate(-stride * 0.1 + Math.sin(elapsed * 2 + m.id) * 0.04);
      this.drawChibiBox(ctx, -2, -24, 10, 26, 3.5, flash ? '#fff' : fleece);
      this.drawChibiBox(ctx, 0, -30, 14, 11.5, 4.5, flash ? '#fff' : fleece);
      if (!flash) {
        ctx.fillStyle = '#b3977f';
        ctx.beginPath();
        ctx.roundRect(9, -24, 5.5, 5, 2);
        ctx.fill();
        this.drawCuteEye(ctx, 7, -27.5, 3.4, 3.4, '#1f1a16', isBlinking);
        this.drawBlush(ctx, 4, -23, 3.5, 2);
      }
      pivotRect(1, -29, -earTwitch, -1, -7, 3.5, 7, flash ? '#fff' : fleece);
      pivotRect(5, -29, earTwitch, -1, -7, 3.5, 7, flash ? '#fff' : fleece);
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'goat') {
      pivotRect(-10, -14, stride * 0.8, -2.5, 0, 5, 14, flash ? '#fff' : '#e6dfd3');
      pivotRect(8, -14, -stride * 0.8, -2.5, 0, 5, 14, flash ? '#fff' : '#e6dfd3');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.7 + mobBreathe * 0.45);
      ctx.rotate(stride * 0.06);
      this.drawChibiBox(ctx, -14, -29, 28, 16, 5, flash ? '#fff' : '#f5f0e6');
      pivotRect(-12, -14 + stepBounce * 0.45, -stride * 0.8, -2.5, 0, 5, 14, flash ? '#fff' : '#faf6ed');
      pivotRect(6, -14 + stepBounce * 0.45, stride * 0.8, -2.5, 0, 5, 14, flash ? '#fff' : '#faf6ed');
      ctx.save();
      ctx.translate(10, -27);
      ctx.rotate(headBob * 1.1);
      this.drawChibiBox(ctx, -2, -11, 15, 14, 4.5, flash ? '#fff' : '#f5f0e6');
      if (!flash) {
        ctx.fillStyle = '#5c534b';
        ctx.fillRect(0, -17, 3, 7);
        ctx.fillRect(4, -18, 3, 8);
        ctx.fillStyle = '#cfc6ba';
        ctx.fillRect(6, 2, 4, 5);
        this.drawCuteEye(ctx, 8, -7.5, 3.6, 3.2, '#1d1a16', isBlinking);
        this.drawBlush(ctx, 4, -3, 3.5, 2);
      }
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'cat') {
      const sit = m.sitting ? 4 : 0;
      const collar = m.tamed ? (TAME_CONFIG.cat?.collar ?? '#f59e0b') : null;
      const catPalettes = ['#f09948', '#423f3b', '#f7f3eb', '#a38f7a'];
      const coat = catPalettes[m.id % catPalettes.length];
      ctx.save();
      ctx.translate(-10, -15 + sit);
      ctx.rotate(-0.35 + Math.sin(elapsed * 5.8 + m.id) * 0.36);
      this.drawChibiBox(ctx, -10, -2, 11, 3.5, 1.5, flash ? '#fff' : coat);
      ctx.restore();
      pivotRect(-7, -9 + sit, stride * 0.78, -2, 0, 4, 9 - sit, flash ? '#fff' : coat);
      pivotRect(7, -9 + sit, -stride * 0.78, -2, 0, 4, 9 - sit, flash ? '#fff' : coat);
      ctx.save();
      ctx.translate(0, -stepBounce * 0.5 + mobBreathe * 0.38);
      this.drawChibiBox(ctx, -10, -18 + sit, 20, 10, 4.5, flash ? '#fff' : coat);
      if (collar && !flash) {
        ctx.fillStyle = collar;
        ctx.fillRect(6, -18 + sit, 3, 10);
      }
      pivotRect(-8, -9 + sit + stepBounce * 0.35, -stride * 0.78, -2, 0, 4, 9 - sit, flash ? '#fff' : coat);
      pivotRect(5, -9 + sit + stepBounce * 0.35, stride * 0.78, -2, 0, 4, 9 - sit, flash ? '#fff' : coat);
      ctx.save();
      ctx.translate(8, -18 + sit);
      ctx.rotate(headBob * 1.1);
      this.drawChibiBox(ctx, -2, -9.5, 13, 11.5, 5, flash ? '#fff' : coat);
      pivotRect(1, -9, -earTwitch, -1, -4.5, 3.5, 5, flash ? '#fff' : coat);
      pivotRect(7, -9, earTwitch, -1, -4.5, 3.5, 5, flash ? '#fff' : coat);
      if (!flash) {
        this.drawCuteEye(ctx, 5.5, -6, 3.8, 3.5, '#3fc960', isBlinking);
        this.drawBlush(ctx, 2, -2, 3.5, 2);
      }
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'mooshroom') {
      const graze = speedRatio < 0.08 && Math.sin(elapsed * 0.9 + m.id) > 0.65 ? 0.34 : 0;
      pivotRect(-11, -13, stride * 0.72, -3.5, 0, 7, 13, flash ? '#fff' : '#802020');
      pivotRect(10, -13, -stride * 0.72, -3.5, 0, 7, 13, flash ? '#fff' : '#802020');
      pivotRect(-17, -27 - stepBounce * 0.5, 0.25 + Math.sin(elapsed * 4.2 + m.id) * 0.24, -2, 0, 3, 11, flash ? '#fff' : '#a12626');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.5 + mobBreathe * 0.5);
      ctx.rotate(stride * 0.04);
      this.drawChibiBox(ctx, -18, -32, 34, 20, 5.5, flash ? '#fff' : '#bd3131');
      if (!flash) {
        ctx.fillStyle = '#f5f0e8';
        ctx.beginPath();
        ctx.roundRect(-10, -28, 10, 9, 3);
        ctx.roundRect(5, -31, 8, 7, 2.5);
        ctx.fill();
        ctx.fillStyle = '#e0d6c8';
        ctx.fillRect(-6, -37, 3, 6);
        this.drawChibiBox(ctx, -9, -42, 9, 5.5, 2.5, '#eb3b3b');
        ctx.fillStyle = '#faf6ee';
        ctx.fillRect(-7, -40, 2, 2);
        ctx.fillRect(-3, -39, 2, 2);
      }
      pivotRect(-13, -13 + stepBounce * 0.4, -stride * 0.72, -3.5, 0, 7, 13, flash ? '#fff' : '#a12626');
      pivotRect(8, -13 + stepBounce * 0.4, stride * 0.72, -3.5, 0, 7, 13, flash ? '#fff' : '#a12626');
      ctx.save();
      ctx.translate(12, -30);
      ctx.rotate(headBob + graze);
      this.drawChibiBox(ctx, -3, -11, 15, 16, 4.5, flash ? '#fff' : '#bd3131');
      if (!flash) {
        this.drawChibiBox(ctx, 6, -2, 7.5, 7, 2.5, '#f0d5d5', '#3d1717', 0.9);
        this.drawCuteEye(ctx, 5.5, -8.5, 3.8, 3.8, '#1f1c18', isBlinking);
        this.drawBlush(ctx, 2, -3.5, 3.5, 2);
      }
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'parrot') {
      const flap = m.sitting ? 0 : Math.sin(elapsed * 24 + m.id) * 0.95 - 0.25;
      const bodyCols = ['#f24444', '#38aaf7', '#4fd167', '#ffd13b'];
      const bodyCol = bodyCols[m.id % bodyCols.length];
      ctx.save();
      ctx.translate(0, m.sitting ? 0 : -4 + Math.sin(elapsed * 6 + m.id) * 2.5);
      pivotRect(-5, -8, -0.35 + Math.sin(elapsed * 5 + m.id) * 0.15, -3, 0, 5, 10, '#367bc7');
      this.drawChibiBox(ctx, -6.5, -19, 13, 15, 5, flash ? '#fff' : bodyCol);
      pivotRect(0, -14, flap, -5, -1, 10, 6, flash ? '#fff' : '#ffe052');
      if (!flash) {
        ctx.fillStyle = '#faf6ee';
        ctx.beginPath();
        ctx.roundRect(0, -22, 6, 4.5, 2);
        ctx.fill();
        this.drawChibiBox(ctx, 6, -17, 4.5, 4.5, 2, '#2b2724', '#1a1614', 0.8);
        this.drawCuteEye(ctx, 2.5, -18.5, 3.2, 3.2, '#181614', isBlinking);
        this.drawBlush(ctx, 0.5, -14.5, 3, 1.8);
      }
      ctx.restore();
    } else if (m.kind === 'bee') {
      const buzz = Math.sin(elapsed * 42 + m.id) * 0.85;
      ctx.save();
      ctx.translate(0, -6 + Math.sin(elapsed * 5.2 + m.id) * 3.5);
      ctx.rotate(Math.sin(elapsed * 3.1 + m.id) * 0.1);
      pivotRect(-3, -10, -0.35 + buzz, -6, -8, 10, 8, 'rgba(225, 245, 255, 0.82)');
      pivotRect(2, -10, 0.35 - buzz, -4, -8, 9, 8, 'rgba(215, 240, 255, 0.75)');
      this.drawChibiBox(ctx, -10, -12, 20, 14, 6, flash ? '#fff' : '#ffd147');
      if (!flash) {
        ctx.fillStyle = '#332922';
        ctx.fillRect(-6, -11.5, 3, 13);
        ctx.fillRect(0, -11.5, 3, 13);
        ctx.fillRect(-13, -6, 3, 2);
        this.drawCuteEye(ctx, 5, -9, 4.2, 4.2, '#34b5e5', isBlinking);
        this.drawBlush(ctx, 2, -4, 3.5, 2);
        ctx.fillStyle = '#332922';
        ctx.fillRect(6, -15, 2, 4);
      }
      ctx.restore();
    } else if (m.kind === 'turtle') {
      const flipAngle = Math.sin(gaitPhase * 0.9 + (isMobSwimming ? swimPhase : 0)) * (isMobSwimming ? 0.55 : 0.25);
      pivotRect(-11, -4, flipAngle, -3, 0, 8, 5, flash ? '#fff' : '#4ea662');
      pivotRect(10, -4, -flipAngle, -3, 0, 8, 5, flash ? '#fff' : '#4ea662');
      ctx.save();
      ctx.translate(0, mobBreathe * 0.35);
      this.drawChibiBox(ctx, -15, -15, 30, 11, 5, flash ? '#fff' : '#3a874a');
      this.drawChibiBox(ctx, -12, -18, 24, 6, 3, flash ? '#fff' : '#4dab60');
      ctx.fillStyle = '#e8d7a2';
      ctx.fillRect(-13, -5, 26, 3);
      this.drawChibiBox(ctx, 13, -11, 11, 8.5, 4, flash ? '#fff' : '#58ba6b');
      if (!flash) {
        this.drawCuteEye(ctx, 19, -9.5, 3.2, 3.2, '#182419', isBlinking);
        this.drawBlush(ctx, 15.5, -5.5, 3.2, 1.8);
      }
      ctx.restore();
    } else if (m.kind === 'dolphin') {
      const swimTilt = isMobSwimming ? Math.max(-0.45, Math.min(0.45, m.vy * 0.08)) : 0;
      const tailWave = Math.sin(elapsed * 8 + m.id) * 0.35;
      ctx.save();
      ctx.translate(0, -10 + Math.sin(elapsed * 3.5 + m.id) * 2.2);
      ctx.rotate(swimTilt);
      pivotRect(-17, -1, tailWave, -9, -3, 10, 6, flash ? '#fff' : '#a4b9d1');
      this.drawChibiBox(ctx, -16, -7, 32, 14, 6.5, flash ? '#fff' : '#b7cbe0');
      if (!flash) {
        ctx.fillStyle = '#e6eff7';
        ctx.beginPath();
        ctx.roundRect(-12, 2, 24, 4.5, 2);
        ctx.fill();
        this.drawChibiBox(ctx, -3, -15, 7, 9, 3, '#9bb2cc');
      }
      this.drawChibiBox(ctx, 14, -2.5, 9, 5.5, 2.5, flash ? '#fff' : '#b7cbe0');
      pivotRect(4, 2, Math.sin(elapsed * 6 + m.id) * 0.3, -3, 0, 8, 5, '#9bb2cc');
      if (!flash) {
        this.drawCuteEye(ctx, 10, -4, 3.4, 3.4, '#18212b', isBlinking);
        this.drawBlush(ctx, 6.5, 0, 3.5, 2);
      }
      ctx.restore();
    } else if (m.kind === 'axolotl') {
      const wag = Math.sin(elapsed * 9 + m.id) * 0.32;
      const collar = m.tamed ? (TAME_CONFIG.axolotl?.collar ?? '#ff85c0') : null;
      ctx.save();
      ctx.translate(0, -4 + (isMobSwimming ? Math.sin(elapsed * 3.2 + m.id) * 1.8 : 0));
      pivotRect(-10, -4, wag, -11, -2.5, 12, 5, flash ? '#fff' : '#ffabd4');
      pivotRect(-6, -1, stride * 0.6, -1.5, 0, 3, 4, '#f78ec0');
      pivotRect(5, -1, -stride * 0.6, -1.5, 0, 3, 4, '#f78ec0');
      this.drawChibiBox(ctx, -10, -9, 20, 9.5, 4.5, flash ? '#fff' : '#ffc4e2');
      if (collar && !flash) {
        ctx.fillStyle = collar;
        ctx.fillRect(5, -9, 3, 9);
      }
      this.drawChibiBox(ctx, 7, -12.5, 12.5, 11.5, 5, flash ? '#fff' : '#ffd1e8');
      if (!flash) {
        ctx.fillStyle = '#ed559f';
        ctx.beginPath();
        ctx.roundRect(4, -12, 4, 3, 1.5);
        ctx.roundRect(4, -7, 4, 3, 1.5);
        ctx.roundRect(9, -15, 7, 3, 1.5);
        ctx.fill();
        this.drawCuteEye(ctx, 14, -8.5, 3.2, 3.2, '#24151e', isBlinking);
        this.drawBlush(ctx, 10, -4.5, 3.5, 2, 'rgba(255, 92, 155, 0.62)');
      }
      ctx.restore();
    } else if (m.kind === 'bat') {
      const flap = Math.sin(elapsed * 26 + m.id) * 0.9;
      ctx.save();
      ctx.translate(0, -10 + Math.sin(elapsed * 6.5 + m.id) * 3.2);
      pivotRect(-4, -3, -0.25 + flap, -12, -3, 13, 8, flash ? '#fff' : '#5e4f47');
      pivotRect(4, -3, 0.25 - flap, -1, -3, 13, 8, flash ? '#fff' : '#6e5c52');
      this.drawChibiBox(ctx, -6, -9, 12, 13, 5, flash ? '#fff' : '#806c60');
      if (!flash) {
        this.drawChibiBox(ctx, -5, -13, 3.5, 5, 1.5, '#5e4f47');
        this.drawChibiBox(ctx, 1.5, -13, 3.5, 5, 1.5, '#5e4f47');
        this.drawCuteEye(ctx, -3.5, -6, 2.8, 2.8, '#211915', isBlinking);
        this.drawCuteEye(ctx, 1, -6, 2.8, 2.8, '#211915', isBlinking);
        this.drawBlush(ctx, -4, -2.5, 2.5, 1.5);
        this.drawBlush(ctx, 1.5, -2.5, 2.5, 1.5);
      }
      ctx.restore();
    } else if (m.kind === 'zombie') {
      // Cute pastel chibi zombie!
      const zAtk = m.attackAnim ?? 0;
      const lunge = zAtk > 0 ? Math.sin((zAtk / 0.42) * Math.PI) : 0;
      pivotRect(-2, -22, stride * 0.72, -4.5, 0, 8.5, 22, flash ? '#fff' : '#3a4982');
      pivotRect(1, -22, -stride * 0.72, -4.5, 0, 8.5, 22, flash ? '#fff' : '#4a5ca1');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.7 + mobBreathe * 0.4);
      ctx.rotate(0.06 + lunge * 0.16 + Math.sin(elapsed * 2.5 + m.id) * 0.03);
      pivotRect(2, -38, -0.15 - lunge * 0.8 + Math.sin(elapsed * 3.1 + m.id) * 0.08, 0, -3.5, 18, 7, flash ? '#fff' : '#659e58');
      this.drawChibiBox(ctx, -8.5, -43, 17, 22, 4, flash ? '#fff' : '#46a8ad');
      // Larger cute rounded chibi zombie head
      ctx.save();
      ctx.translate(0, -43);
      ctx.rotate(headBob + 0.05);
      this.drawChibiBox(ctx, -11, -22, 22, 22, 5.5, flash ? '#fff' : '#7ac26b', '#22381d', 1.4);
      if (!flash) {
        ctx.fillStyle = '#5c9c4e';
        ctx.beginPath();
        ctx.roundRect(-11, -22, 22, 6, [5, 5, 1, 1]);
        ctx.fill();
        this.drawCuteEye(ctx, 2, -12, 5, 5, '#1d2b18', isBlinking);
        this.drawBlush(ctx, -1, -6, 4.5, 2.5, 'rgba(255, 140, 150, 0.5)');
        ctx.fillStyle = '#3d6b34';
        ctx.fillRect(5, -4, 4, 1.8);
      }
      ctx.restore();
      ctx.save();
      ctx.translate(4, -38);
      ctx.rotate(-lunge * 0.95 - Math.sin(elapsed * 3.1 + m.id) * 0.08);
      this.drawChibiBox(ctx, 0, -4, 19 + lunge * 4, 7.5, 3, flash ? '#fff' : '#7ac26b');
      ctx.restore();
      if (lunge > 0.15) {
        ctx.strokeStyle = `rgba(255, 220, 180, ${lunge * 0.85})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(16, -34, 20, -1.1, 0.7);
        ctx.stroke();
      }
      ctx.restore();
    } else if (m.kind === 'skeleton') {
      // Cute ivory chibi skeleton!
      const skAtk = m.attackAnim ?? 0;
      const recoil = skAtk > 0 ? Math.sin((skAtk / 0.35) * Math.PI) * 5 : 0;
      const rattle = Math.sin(elapsed * 9 + m.id) * 0.02;
      pivotRect(-2, -22, stride * 0.75, -3, 0, 6, 22, flash ? '#fff' : '#dad7cd');
      pivotRect(2, -22, -stride * 0.75, -3, 0, 6, 22, flash ? '#fff' : '#ebe8df');
      ctx.save();
      ctx.translate(0, -stepBounce * 0.65 + mobBreathe * 0.35);
      ctx.rotate(rattle);
      this.drawChibiBox(ctx, -7, -43, 14, 21, 4, flash ? '#fff' : '#ebe8df', '#4d4a44', 1.3);
      if (!flash) {
        ctx.fillStyle = '#75726a';
        ctx.fillRect(-4.5, -37, 9, 2);
        ctx.fillRect(-4.5, -32, 9, 2);
      }
      ctx.save();
      ctx.translate(0, -43);
      ctx.rotate(headBob);
      this.drawChibiBox(ctx, -10.5, -21, 21, 21, 5.5, flash ? '#fff' : '#f5f2ea', '#45423c', 1.4);
      if (!flash) {
        this.drawCuteEye(ctx, 2, -12, 5.2, 5.2, '#2b2926', isBlinking);
        this.drawBlush(ctx, -1, -6, 4.2, 2.2, 'rgba(255, 145, 165, 0.45)');
        ctx.fillStyle = '#59564e';
        ctx.fillRect(5, -4, 3, 2);
      }
      ctx.restore();
      const pull = m.telegraphTimer > 0 ? Math.min(1, (0.65 - m.telegraphTimer) / 0.65) : 0;
      ctx.save();
      ctx.translate(4, -37);
      ctx.rotate(-pull * 0.08 - recoil * 0.04);
      this.drawChibiBox(ctx, -2, -2, 12 - recoil * 0.4, 4.5, 2, flash ? '#fff' : '#ebe8df');
      ctx.fillStyle = '#754e27';
      ctx.fillRect(6 - recoil, -11, 3, 22);
      ctx.fillStyle = '#dedede';
      ctx.fillRect(4 - recoil - pull * 6, -9, 1, 18);
      if (pull > 0) {
        ctx.fillStyle = '#754e27';
        ctx.fillRect(2 - pull * 6, -1, 14, 2);
        ctx.fillStyle = '#e5edf2';
        ctx.fillRect(14 - pull * 6, -3, 4, 6);
      }
      ctx.restore();
      if (m.telegraphTimer > 0 && m.deadTimer <= 0) {
        ctx.strokeStyle = 'rgba(255, 90, 70, 0.72)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(12, -37);
        ctx.lineTo(130, -37);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    } else if (m.kind === 'creeper') {
      // Cute chubby pastel-lime Creeper!
      const fuseT = m.telegraphTimer > 0 ? Math.max(0, 1.2 - m.telegraphTimer) : 0;
      const swell = 1 + fuseT * 0.24 + Math.sin(elapsed * 3.1 + m.id) * 0.02;
      const jitter = m.telegraphTimer > 0 ? Math.sin(elapsed * 46) * (2 + fuseT * 2) : 0;
      ctx.save();
      ctx.translate(jitter, 0);
      ctx.scale(swell, 2 - (2 - swell) * 0.8);
      pivotRect(-5, -14, stride * 0.8, -4.5, 0, 9, 14, flash ? '#ffffff' : '#4fa640');
      pivotRect(5, -14, -stride * 0.8, -4.5, 0, 9, 14, flash ? '#ffffff' : '#65c454');
      ctx.translate(0, -stepBounce * 0.55);
      this.drawChibiBox(ctx, -9, -43, 18, 30, 5, flash ? '#ffffff' : '#65c454', '#22471b', 1.4);
      if (!flash) {
        ctx.fillStyle = '#48993b';
        ctx.beginPath();
        ctx.roundRect(-7, -36, 6, 8, 2);
        ctx.roundRect(3, -24, 5, 7, 2);
        ctx.fill();
      }
      ctx.save();
      ctx.translate(0, -42);
      ctx.rotate(headBob * 1.1);
      this.drawChibiBox(ctx, -11, -22, 22, 22, 5.5, flash ? '#ffffff' : '#70cf5f', '#22471b', 1.4);
      if (!flash) {
        this.drawCuteEye(ctx, -6, -15, 4.5, 4.5, '#192916', isBlinking);
        this.drawCuteEye(ctx, 2.5, -15, 4.5, 4.5, '#192916', isBlinking);
        this.drawBlush(ctx, -8, -9, 3.5, 2, 'rgba(255, 130, 150, 0.5)');
        this.drawBlush(ctx, 5.5, -9, 3.5, 2, 'rgba(255, 130, 150, 0.5)');
        ctx.fillStyle = '#192916';
        ctx.fillRect(-1, -10, 4, 4);
        ctx.fillRect(-4, -8, 3, 5);
        ctx.fillRect(3, -8, 3, 5);
      }
      ctx.restore();
      ctx.restore();
    } else if (m.kind === 'spider') {
      // Cute plush-chibi spider with big sparkling ruby eyes!
      const spAtk = m.attackAnim ?? 0;
      const rear = spAtk > 0 ? Math.sin((spAtk / 0.4) * Math.PI) : 0;
      ctx.save();
      if (rear > 0) ctx.rotate(-rear * 0.28);
      const legAnchors = [-11, -4, 3, 10];
      for (let i = 0; i < legAnchors.length; i++) {
        const lx = legAnchors[i];
        const wave = Math.sin(gaitPhase * 1.45 + i * 1.35 + (isMobSwimming ? swimPhase : 0)) * (speedRatio > 0.08 ? 0.34 : 0.08);
        const lift = i === 3 ? -rear * 0.85 : 0;
        pivotRect(lx, -13, -0.35 - wave + lift * 0.6, -2, -2, 4, 15, flash ? '#fff' : '#2a2429');
      }
      ctx.save();
      ctx.translate(-6, -17 + Math.sin(elapsed * 5 + m.id) * 0.8);
      ctx.rotate(Math.sin(elapsed * 4.5 + m.id) * 0.05);
      this.drawChibiBox(ctx, -11, -9, 21, 15, 7, flash ? '#fff' : '#4a4146');
      ctx.restore();
      this.drawChibiBox(ctx, 3, -23, 15, 13, 6, flash ? '#fff' : '#3d363a');
      for (let i = 0; i < legAnchors.length; i++) {
        const lx = legAnchors[i];
        const wave = Math.sin(gaitPhase * 1.45 + i * 1.35 + Math.PI) * (speedRatio > 0.08 ? 0.36 : 0.08);
        const lift = i === 3 ? -rear * 0.9 : 0;
        pivotRect(lx, -12, 0.28 + wave + lift, -2, 0, 4, 14, flash ? '#fff' : '#3a3236');
      }
      if (!flash) {
        this.drawCuteEye(ctx, 10.5, -20.5, 4, 4, '#f03e5f', isBlinking);
        this.drawCuteEye(ctx, 14.5, -17, 2.8, 2.8, '#ff6b8b', isBlinking);
        this.drawBlush(ctx, 6.5, -15, 3.8, 2);
      }
      if (rear > 0.2) {
        ctx.fillStyle = '#ff859d';
        ctx.fillRect(16, -13, 4.5, 3);
      }
      ctx.restore();
    } else if (m.kind === 'enderman') {
      // Cute tall chibi Enderman with big glowing lavender sparkle eyes!
      const eAtk = m.attackAnim ?? 0;
      const lunge = eAtk > 0 ? Math.sin((eAtk / 0.42) * Math.PI) : 0;
      const tremor = lunge > 0 || m.angry ? Math.sin(elapsed * 52) * 1.5 : 0;
      pivotRect(-2, -44, stride * 0.48, -3, 0, 5.5, 44, flash ? '#fff' : '#211929');
      pivotRect(2, -44, -stride * 0.48, -3, 0, 5.5, 44, flash ? '#fff' : '#2d2238');
      ctx.save();
      ctx.translate(tremor, -stepBounce * 0.55 + Math.sin(elapsed * 2.2 + m.id) * 1.2);
      if (lunge > 0) ctx.rotate(lunge * 0.14);
      pivotRect(-5, -66, stride * 0.4 - lunge * 1.2, -2.5, 0, 5, 35, flash ? '#fff' : '#211929');
      this.drawChibiBox(ctx, -8, -72, 16, 29, 5, flash ? '#fff' : '#2a2033');
      ctx.save();
      ctx.translate(0, -72 - lunge * 3);
      ctx.rotate(headBob * 0.8);
      this.drawChibiBox(ctx, -10.5, -21, 21, 21, 5.5, flash ? '#fff' : '#2a2033', '#140e1a', 1.4);
      if (!flash) {
        const eyePulse = 0.85 + Math.sin(elapsed * 8 + m.id) * 0.15;
        ctx.fillStyle = `rgba(222, 118, 255, ${eyePulse})`;
        ctx.beginPath();
        ctx.roundRect(1, -13, 8, 4.5 + lunge * 1.5, 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(2, -12.5, 2.2, 2.2);
        this.drawBlush(ctx, -2, -6.5, 4.5, 2.4, 'rgba(222, 130, 255, 0.45)');
      }
      ctx.restore();
      pivotRect(6, -66, -stride * 0.4 - lunge * 1.5, -2, 0, 5.5, 36, flash ? '#fff' : '#2d2238');
      if (!flash) {
        ctx.fillStyle = 'rgba(218, 116, 255, 0.78)';
        const m1x = Math.sin(elapsed * 2.4 + m.id) * 15;
        const m1y = -48 - ((elapsed * 18 + m.id * 7) % 36);
        ctx.fillRect(m1x, m1y, 3, 3);
        const m2x = Math.cos(elapsed * 1.9 + m.id * 2) * 14;
        const m2y = -32 - ((elapsed * 14 + m.id * 11) % 30);
        ctx.fillRect(m2x, m2y, 2.5, 2.5);
      }
      if (lunge > 0.15) {
        ctx.strokeStyle = `rgba(218, 110, 255, ${lunge * 0.85})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(14, -54, 28, -1.2, 0.75);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Burning flame overlay at dawn
    if (m.burning && m.deadTimer <= 0) {
      ctx.fillStyle = 'rgba(255, 130, 20, 0.78)';
      ctx.fillRect(-10, -40 - Math.sin(elapsed * 20) * 6, 20, 14);
      ctx.fillStyle = 'rgba(255, 225, 80, 0.85)';
      ctx.fillRect(-6, -34 - Math.cos(elapsed * 24) * 5, 12, 10);
    }

    ctx.restore();

    // Hostile/injured mob HP bar & underwater ripple/bubbles/oxygen pips
    if (m.deadTimer <= 0 && m.inWater) {
      ctx.save();
      ctx.strokeStyle = 'rgba(176, 232, 255, 0.7)';
      ctx.lineWidth = 2;
      const rw = Math.max(12, m.w * ts * 0.55) + Math.sin(elapsed * 6 + m.id) * 3;
      const ry = sy - Math.min(20, m.h * ts * 0.35);
      ctx.beginPath();
      ctx.moveTo(sx - rw, ry);
      ctx.lineTo(sx + rw, ry);
      ctx.stroke();
      if (m.headInWater) {
        for (let bi = 0; bi < 2; bi++) {
          const rise = (elapsed * 22 + m.id * 7 + bi * 14) % 30;
          const bx = sx + Math.sin(elapsed * 4 + m.id + bi * 2) * 9;
          const by = sy - m.h * ts * 0.68 - rise;
          ctx.fillStyle = 'rgba(198, 242, 255, 0.82)';
          ctx.fillRect(bx - 2, by - 2, 4, 4);
        }
      }
      ctx.restore();
    }

    if (m.deadTimer <= 0 && m.hp < m.maxHp) {
      const bw = 32;
      const bh = 5;
      const by = sy - m.h * ts - 12;
      ctx.fillStyle = '#1c1814';
      ctx.fillRect(sx - bw / 2 - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = m.kind === 'iron_golem' ? '#58c96b' : '#d9382e';
      ctx.fillRect(sx - bw / 2, by, Math.round(bw * Math.max(0, m.hp / m.maxHp)), bh);
    }

    // Minecraft-style blue oxygen bubbles above any mob losing breath underwater
    const maxOx = m.maxOxygen ?? 10;
    const ox = m.oxygen ?? maxOx;
    if (m.deadTimer <= 0 && (m.headInWater || ox < maxOx - 0.1)) {
      const pips = 5;
      const filled = Math.ceil((ox / maxOx) * pips);
      const totalW = pips * 7 - 1;
      const by = sy - m.h * ts - (m.hp < m.maxHp ? 22 : 13);
      for (let pi = 0; pi < pips; pi++) {
        const px = sx - totalW / 2 + pi * 7;
        ctx.fillStyle = pi < filled ? '#1b4f78' : 'rgba(20, 26, 36, 0.55)';
        ctx.fillRect(px, by, 6, 6);
        if (pi < filled) {
          ctx.fillStyle = '#6bd8ff';
          ctx.fillRect(px + 1, by + 1, 4, 4);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(px + 1, by + 1, 2, 2);
        }
      }
    }

    // Love-mode floating hearts for breeding animals
    if (m.deadTimer <= 0 && (m.loveTimer ?? 0) > 0) {
      const floatUp = ((elapsed * 18 + m.id * 5) % 16);
      const hy = sy - m.h * ts - 16 - floatUp;
      const hx = sx + Math.sin(elapsed * 4 + m.id) * 6;
      ctx.fillStyle = '#ff3b78';
      ctx.fillRect(hx - 4, hy, 3, 3);
      ctx.fillRect(hx + 1, hy, 3, 3);
      ctx.fillRect(hx - 3, hy + 2, 6, 3);
      ctx.fillRect(hx - 1, hy + 5, 2, 2);
    }

    // Tamed pet heart badge & nearby [F] interact/tame prompt
    if (m.deadTimer <= 0 && TAME_CONFIG[m.kind]) {
      if (m.tamed) {
        const hy = sy - m.h * ts - (m.hp < m.maxHp ? 24 : 16);
        ctx.fillStyle = '#ff4d79';
        ctx.fillRect(sx - 4, hy, 3, 3);
        ctx.fillRect(sx + 1, hy, 3, 3);
        ctx.fillRect(sx - 3, hy + 2, 6, 3);
        ctx.fillRect(sx - 1, hy + 5, 2, 2);
      }
      if (isNearbyTame) {
        ctx.save();
        ctx.font = 'bold 10px "Be Vietnam Pro", sans-serif';
        ctx.textAlign = 'center';
        const cfg = TAME_CONFIG[m.kind]!;
        const favNames = cfg.items
          .slice(0, 2)
          .map((id) => ITEM_DEFS[id]?.name ?? id)
          .join(' / ');
        const txt = m.tamed
          ? `Chạm / [F] ${m.sitting ? 'Đi theo' : 'Ngồi chờ'}`
          : `[F] / Chạm (${favNames}) thuần hoá ${getMobDisplayName(m.kind)}`;
        const tw = Math.max(96, Math.ceil(ctx.measureText(txt).width) + 14);
        const py = sy - m.h * ts - (m.tamed ? 38 : 26);
        ctx.fillStyle = 'rgba(24, 19, 15, 0.88)';
        ctx.fillRect(sx - tw / 2, py, tw, 18);
        ctx.strokeStyle = cfg.collar;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx - tw / 2, py, tw, 18);
        ctx.fillStyle = '#fff5cc';
        ctx.fillText(txt, sx, py + 12.5);
        ctx.restore();
      }
    }
  }

  renderMinimap(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    world: WorldData,
    player: PlayerState,
    mobs: MobEntity[],
    dimension: DimensionId = 'overworld'
  ) {
    ctx.fillStyle = dimension === 'nether' ? '#24090d' : '#161b26';
    ctx.fillRect(0, 0, w, h);

    const viewRangeX = 56;
    const viewRangeY = 30;
    const startX = Math.max(0, Math.min(world.width - viewRangeX * 2, Math.floor(player.x) - viewRangeX));
    const startY = Math.max(0, Math.min(WORLD_H - viewRangeY * 2, Math.floor(player.y) - viewRangeY));
    const sx = w / (viewRangeX * 2);
    const sy = h / (viewRangeY * 2);

    const tileColors: Partial<Record<BlockId, string>> = {
      [BlockId.GRASS]: '#5d9c3b',
      [BlockId.SNOW_GRASS]: '#dce6eb',
      [BlockId.FENCE]: '#9e723d',
      [BlockId.TNT]: '#c43227',
      [BlockId.IRON_BLOCK]: '#d4d8dc',
      [BlockId.GOLD_BLOCK]: '#f5c52b',
      [BlockId.DIAMOND_BLOCK]: '#35d9e3',
      [BlockId.EMERALD_BLOCK]: '#1bb859',
      [BlockId.COAL_BLOCK]: '#242629',
      [BlockId.COPPER_BLOCK]: '#c96b38',
      [BlockId.LAPIS_BLOCK]: '#244cb5',
      [BlockId.REDSTONE_BLOCK]: '#cf1f1f',
      [BlockId.DIRT]: '#7a5539',
      [BlockId.STONE]: '#757678',
      [BlockId.COBBLESTONE]: '#636468',
      [BlockId.BEDROCK]: '#1f1f1f',
      [BlockId.SAND]: '#d6c58f',
      [BlockId.WATER]: '#327ed1',
      [BlockId.LAVA]: '#eb6317',
      [BlockId.OAK_LOG]: '#694a2c',
      [BlockId.OAK_LEAVES]: '#3c7a26',
      [BlockId.BIRCH_LOG]: '#e6e2d5',
      [BlockId.BIRCH_LEAVES]: '#59a130',
      [BlockId.SPRUCE_LOG]: '#3d2714',
      [BlockId.SPRUCE_LEAVES]: '#1e4f2d',
      [BlockId.ACACIA_LOG]: '#69645d',
      [BlockId.ACACIA_LEAVES]: '#5c8526',
      [BlockId.BERRY_BUSH]: '#b82538',
      [BlockId.CARROT_CROP]: '#e6781c',
      [BlockId.POTATO_CROP]: '#82b546',
      [BlockId.MELON_BLOCK]: '#5ca82e',
      [BlockId.OAK_PLANKS]: '#b3864b',
      [BlockId.COAL_ORE]: '#2b2d30',
      [BlockId.IRON_ORE]: '#d4b292',
      [BlockId.GOLD_ORE]: '#f5c52b',
      [BlockId.DIAMOND_ORE]: '#28d7e0',
      [BlockId.EMERALD_ORE]: '#19b859',
      [BlockId.REDSTONE_ORE]: '#d91e1e',
      [BlockId.LAPIS_ORE]: '#2552b8',
      [BlockId.NETHER_PORTAL]: '#9b34eb',
      [BlockId.NETHERRACK]: '#6b2929',
      [BlockId.SOUL_SAND]: '#4a382c',
      [BlockId.GLOWSTONE]: '#f0c967',
      [BlockId.CRYING_OBSIDIAN]: '#6f29c7',
      [BlockId.MAGMA_BLOCK]: '#c44212',
      [BlockId.NETHER_BRICK]: '#3b2126',
      [BlockId.QUARTZ_BLOCK]: '#ede9e1',
      [BlockId.END_STONE]: '#dbdca6',
      [BlockId.END_PORTAL_FRAME]: '#2d6e61',
      [BlockId.END_PORTAL]: '#27d9b8',
      [BlockId.CHERRY_LOG]: '#472834',
      [BlockId.CHERRY_LEAVES]: '#f29bc1',
      [BlockId.DARK_OAK_LOG]: '#3b2714',
      [BlockId.DARK_OAK_LEAVES]: '#2d571e',
      [BlockId.MANGROVE_LOG]: '#5e3828',
      [BlockId.MANGROVE_LEAVES]: '#477829',
      [BlockId.TERRACOTTA]: '#995e43',
      [BlockId.RED_TERRACOTTA]: '#8f3d2e',
      [BlockId.ORANGE_TERRACOTTA]: '#a65428',
      [BlockId.YELLOW_TERRACOTTA]: '#b8892a',
      [BlockId.BLUE_TERRACOTTA]: '#4a527a',
      [BlockId.RED_SAND]: '#be6621',
      [BlockId.MYCELIUM]: '#6f626e',
      [BlockId.MUSHROOM_STEM]: '#cdc6b8',
      [BlockId.RED_MUSHROOM_BLOCK]: '#c42f29',
      [BlockId.BROWN_MUSHROOM_BLOCK]: '#8f6948',
      [BlockId.PACKED_ICE]: '#8bb8ed',
      [BlockId.SNOW_BLOCK]: '#edf4fa',
      [BlockId.PRISMARINE]: '#55948c',
      [BlockId.SEA_LANTERN]: '#b8ebe6',
      [BlockId.MOSSY_COBBLESTONE]: '#566948',
      [BlockId.STONE_BRICKS]: '#7d8082',
      [BlockId.DEEPSLATE]: '#383b40',
      [BlockId.SCULK]: '#0c3036',
      [BlockId.AMETHYST_BLOCK]: '#8655c7',
      [BlockId.BAMBOO]: '#6ca62e',
      [BlockId.MUD]: '#3b3636',
      [BlockId.CORAL_BLOCK]: '#e05380',
      [BlockId.PODZOL]: '#5c3b1e',
      [BlockId.CAULDRON]: '#3a3d40',
      [BlockId.RAIL]: '#9aa0a6',
      [BlockId.MELON_STEM]: '#6cd442',
    };

    for (let ty = startY; ty < startY + viewRangeY * 2; ty += 2) {
      for (let tx = startX; tx < startX + viewRangeX * 2; tx += 2) {
        if (!inBounds(tx, ty)) continue;
        const b = world.tiles[tileIndex(tx, ty)] as BlockId;
        const col = tileColors[b];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect((tx - startX) * sx, (ty - startY) * sy, sx * 2 + 0.5, sy * 2 + 0.5);
      }
    }

    // Villagers (green), hostiles (red)
    for (const m of mobs) {
      if (m.deadTimer > 0) continue;
      const mx = (m.x - startX) * sx;
      const my = (m.y - startY) * sy;
      if (mx < 0 || mx > w || my < 0 || my > h) continue;
      if (m.kind === 'villager') {
        ctx.fillStyle = '#4ef58e';
        ctx.fillRect(mx - 1.5, my - 2, 3, 3);
      } else if (m.kind === 'iron_golem') {
        ctx.fillStyle = '#e6eef5';
        ctx.fillRect(mx - 2, my - 3, 4, 4);
      } else if (m.hostile) {
        ctx.fillStyle = '#ff5247';
        ctx.fillRect(mx - 1.5, my - 2, 3, 3);
      }
    }

    // Village beacon in Overworld
    if (dimension === 'overworld') {
      const vx = Math.max(4, Math.min(w - 4, (world.villageX - startX) * sx));
      const vy = Math.max(4, Math.min(h - 4, (world.villageY - startY) * sy));
      ctx.strokeStyle = '#ffd659';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(vx - 3, vy - 3, 6, 6);
    }

    // Player marker
    const px = (player.x - startX) * sx;
    const py = (player.y - startY) * sy;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px - 2.5, py - 2.5, 5, 5);
    ctx.fillStyle = '#25878f';
    ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
  }
}
