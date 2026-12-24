import { BlockId, WallId } from './types';

function hash(x: number, y: number, s = 1): number {
  let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function makeCanvas(size = 16): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function fillNoise(
  ctx: CanvasRenderingContext2D,
  palette: string[],
  seed: number,
  x0 = 0,
  y0 = 0,
  w = 16,
  h = 16
) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const idx = Math.floor(hash(x, y, seed) * palette.length);
      ctx.fillStyle = palette[idx];
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

function drawOreSpecks(
  ctx: CanvasRenderingContext2D,
  primary: string,
  highlight: string,
  shadow: string,
  seed: number,
  crystalline = false
) {
  fillNoise(ctx, ['#7f8082', '#747578', '#898a8d', '#6b6c70', '#838488'], seed, 0, 0, 32, 32);
  // Subtle stratified stone rock seams in 32x32
  for (let i = 0; i < 6; i++) {
    const sx = Math.floor(hash(i, 4, seed) * 20);
    const sy = Math.floor(hash(i, 7, seed) * 28);
    ctx.fillStyle = 'rgba(20, 22, 26, 0.16)';
    ctx.fillRect(sx, sy, 8, 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(sx, sy - 1, 6, 1);
  }
  const spots: [number, number, number][] = [
    [5, 5, 5],
    [18, 6, 6],
    [11, 14, 5],
    [22, 19, 5],
    [5, 22, 6],
    [17, 25, 4],
  ];
  for (let i = 0; i < spots.length; i++) {
    const [bx, by, sz] = spots[i];
    const ox = bx + (hash(i, 1, seed) > 0.5 ? 1 : -1);
    const oy = by + (hash(i, 2, seed) > 0.5 ? 1 : -1);
    // Deep recessed socket shadow
    ctx.fillStyle = 'rgba(18, 20, 24, 0.48)';
    ctx.fillRect(ox - 1, oy - 1, sz + 2, sz + 1);
    ctx.fillStyle = shadow;
    ctx.fillRect(ox, oy, sz, sz - 1);
    // Faceted crystal body
    ctx.fillStyle = primary;
    ctx.fillRect(ox, oy, sz - 1, sz - 2);
    if (crystalline) {
      ctx.fillRect(ox + 1, oy - 1, sz - 2, sz);
    } else {
      ctx.fillRect(ox + 1, oy + 1, sz - 1, sz - 2);
    }
    // Crisp specular crystal glint
    ctx.fillStyle = highlight;
    ctx.fillRect(ox + 1, oy, Math.max(2, Math.floor(sz * 0.45)), 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ox + 1, oy, 1, 1);
  }
}

export class TextureAtlas {
  blocks = new Map<BlockId, HTMLCanvasElement>();
  walls = new Map<WallId, HTMLCanvasElement>();
  items = new Map<string, HTMLCanvasElement>();
  private initialized = false;

  init() {
    if (this.initialized || typeof document === 'undefined') return;
    this.initialized = true;
    this.buildBlocks();
    this.buildWalls();
    this.buildItems();
  }

  private buildBlocks() {
    const set = (id: BlockId, draw: (ctx: CanvasRenderingContext2D) => void) => {
      const [c, ctx] = makeCanvas(16);
      draw(ctx);
      this.blocks.set(id, c);
    };

    const setHD = (id: BlockId, draw: (ctx: CanvasRenderingContext2D) => void) => {
      const [c, ctx] = makeCanvas(32);
      draw(ctx);
      this.blocks.set(id, c);
    };

    // Dirt
    set(BlockId.DIRT, (ctx) => {
      fillNoise(ctx, ['#866043', '#7a5539', '#6f4c32', '#916a4a'], 2);
      ctx.fillStyle = '#5a3d27';
      ctx.fillRect(3, 7, 2, 1);
      ctx.fillRect(11, 12, 2, 1);
    });

    // Grass block
    set(BlockId.GRASS, (ctx) => {
      fillNoise(ctx, ['#866043', '#7a5539', '#6f4c32', '#916a4a'], 3);
      fillNoise(ctx, ['#5d9c3b', '#4d872f', '#6eb046', '#467a29'], 4, 0, 0, 16, 4);
      // Overhang blades
      for (let x = 0; x < 16; x++) {
        const len = 3 + Math.floor(hash(x, 9, 5) * 3);
        ctx.fillStyle = x % 2 === 0 ? '#4d872f' : '#5d9c3b';
        ctx.fillRect(x, 0, 1, len);
        ctx.fillStyle = '#73b84a';
        ctx.fillRect(x, 0, 1, 1);
      }
    });

    // Snow grass
    set(BlockId.SNOW_GRASS, (ctx) => {
      fillNoise(ctx, ['#866043', '#7a5539', '#6f4c32'], 31);
      for (let x = 0; x < 16; x++) {
        const len = 3 + Math.floor(hash(x, 3, 32) * 3);
        ctx.fillStyle = x % 2 === 0 ? '#e8f1f5' : '#d5e4eb';
        ctx.fillRect(x, 0, 1, len);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, 0, 1, 2);
      }
    });

    // Stone
    set(BlockId.STONE, (ctx) => {
      fillNoise(ctx, ['#7f8082', '#757678', '#8b8c8f', '#6d6e70'], 6);
      ctx.fillStyle = '#626366';
      ctx.fillRect(2, 4, 4, 1);
      ctx.fillRect(9, 10, 5, 1);
      ctx.fillStyle = '#97989c';
      ctx.fillRect(1, 3, 3, 1);
      ctx.fillRect(10, 9, 3, 1);
    });

    // Cobblestone (32x32 HD beveled masonry blocks)
    setHD(BlockId.COBBLESTONE, (ctx) => {
      ctx.fillStyle = '#47484c';
      ctx.fillRect(0, 0, 32, 32);
      const stones: [number, number, number, number][] = [
        [1, 1, 13, 8], [16, 1, 15, 10],
        [0, 11, 10, 9], [12, 13, 10, 9], [24, 13, 8, 9],
        [1, 22, 15, 9], [18, 24, 13, 7],
      ];
      stones.forEach(([x, y, w, h], i) => {
        ctx.fillStyle = i % 3 === 0 ? '#8c8d92' : i % 2 === 0 ? '#7d7e83' : '#6f7075';
        ctx.fillRect(x, y, w, h);
        // Inner stone grain
        fillNoise(
          ctx,
          ['rgba(255,255,255,0.06)', 'rgba(0,0,0,0.07)', 'rgba(255,255,255,0.02)'],
          80 + i,
          x,
          y,
          w,
          h
        );
        ctx.fillStyle = '#a5a6ac';
        ctx.fillRect(x, y, w - 1, 2);
        ctx.fillRect(x, y, 1, h - 1);
        ctx.fillStyle = '#57585d';
        ctx.fillRect(x, y + h - 2, w, 2);
      });
    });

    // Bedrock
    set(BlockId.BEDROCK, (ctx) => {
      fillNoise(ctx, ['#262626', '#3d3d3d', '#171717', '#4f4f4f', '#2f2f2f'], 9);
    });

    // Sand & Sandstone
    set(BlockId.SAND, (ctx) => {
      fillNoise(ctx, ['#dfd1a0', '#d6c58f', '#e7dbad', '#ccb87e'], 10);
    });
    set(BlockId.SANDSTONE, (ctx) => {
      fillNoise(ctx, ['#d8c78d', '#ccb97d', '#e1d19c'], 11);
      ctx.fillStyle = '#b9a366';
      ctx.fillRect(0, 5, 16, 1);
      ctx.fillRect(0, 11, 16, 1);
    });

    // Gravel
    set(BlockId.GRAVEL, (ctx) => {
      fillNoise(ctx, ['#7c7874', '#948f8a', '#64605c', '#a39e98', '#6e6b68'], 44);
    });

    // Water
    set(BlockId.WATER, (ctx) => {
      ctx.fillStyle = 'rgba(46, 126, 214, 0.78)';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = 'rgba(105, 180, 245, 0.65)';
      ctx.fillRect(0, 2, 7, 2);
      ctx.fillRect(9, 7, 6, 2);
      ctx.fillRect(2, 12, 8, 2);
    });

    // Lava
    set(BlockId.LAVA, (ctx) => {
      fillNoise(ctx, ['#e85b17', '#f5841f', '#cc3f0c', '#ffbb29'], 99);
      ctx.fillStyle = '#ffe169';
      ctx.fillRect(2, 3, 4, 2);
      ctx.fillRect(10, 9, 4, 2);
    });

    // Oak Log
    set(BlockId.OAK_LOG, (ctx) => {
      fillNoise(ctx, ['#6b4d2e', '#5e4226', '#765635', '#4f3720'], 12);
      for (let x = 2; x < 16; x += 4) {
        ctx.fillStyle = '#47301b';
        ctx.fillRect(x, 0, 1, 16);
        ctx.fillStyle = '#805f3c';
        ctx.fillRect(x + 1, 0, 1, 16);
      }
    });

    // Oak Leaves
    set(BlockId.OAK_LEAVES, (ctx) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = hash(x, y, 13);
          if (r < 0.14) continue;
          ctx.fillStyle = r < 0.42 ? '#346d22' : r < 0.72 ? '#44892d' : '#58a33a';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    });

    // Birch Log (32x32 HD creamy white bark with crisp dark horizontal lenticels)
    setHD(BlockId.BIRCH_LOG, (ctx) => {
      fillNoise(ctx, ['#ebe6da', '#e0dbd0', '#f5f1e6', '#d6d0c4'], 56, 0, 0, 32, 32);
      const knots: [number, number, number, number][] = [
        [3, 5, 9, 2], [18, 8, 11, 2], [6, 15, 7, 2],
        [20, 19, 8, 3], [2, 24, 10, 2], [14, 28, 9, 2],
      ];
      for (const [kx, ky, kw, kh] of knots) {
        ctx.fillStyle = '#36332e';
        ctx.fillRect(kx, ky, kw, kh);
        ctx.fillStyle = '#635e54';
        ctx.fillRect(kx + 1, ky, Math.max(2, kw - 3), 1);
      }
      ctx.fillStyle = 'rgba(130, 124, 112, 0.25)';
      ctx.fillRect(0, 0, 2, 32);
      ctx.fillRect(30, 0, 2, 32);
    });

    // Birch Leaves (32x32 HD vibrant sunlit lime-emerald foliage)
    setHD(BlockId.BIRCH_LEAVES, (ctx) => {
      for (let y = 0; y < 32; y += 2) {
        for (let x = 0; x < 32; x += 2) {
          const r = hash(x, y, 57);
          if (r < 0.1) continue;
          ctx.fillStyle = r < 0.36 ? '#49852b' : r < 0.7 ? '#63ab38' : '#80c44b';
          ctx.fillRect(x, y, 2, 2);
        }
      }
    });

    // Spruce Log (32x32 HD deep rich pine bark with vertical ridges)
    setHD(BlockId.SPRUCE_LOG, (ctx) => {
      fillNoise(ctx, ['#47301c', '#3d2817', '#523822', '#332012'], 58, 0, 0, 32, 32);
      for (let x = 2; x < 32; x += 6) {
        ctx.fillStyle = '#26170c';
        ctx.fillRect(x, 0, 2, 32);
        ctx.fillStyle = '#5e4229';
        ctx.fillRect(x + 2, 0, 1, 32);
      }
      ctx.fillStyle = '#2e1d10';
      ctx.fillRect(0, 10, 12, 2);
      ctx.fillRect(16, 22, 14, 2);
    });

    // Spruce Leaves (32x32 HD cool evergreen pine needles)
    setHD(BlockId.SPRUCE_LEAVES, (ctx) => {
      for (let y = 0; y < 32; y += 2) {
        for (let x = 0; x < 32; x += 2) {
          const r = hash(x, y, 59);
          if (r < 0.08) continue;
          ctx.fillStyle = r < 0.38 ? '#1b4728' : r < 0.72 ? '#275c36' : '#357344';
          ctx.fillRect(x, y, 2, 2);
        }
      }
    });

    // Acacia Log (32x32 HD warm grey-brown outer bark with subtle orange inner cracks)
    setHD(BlockId.ACACIA_LOG, (ctx) => {
      fillNoise(ctx, ['#6b655c', '#5e5850', '#787168', '#524c44'], 60, 0, 0, 32, 32);
      for (let x = 3; x < 32; x += 7) {
        ctx.fillStyle = '#403b34';
        ctx.fillRect(x, 0, 2, 32);
        ctx.fillStyle = '#877f75';
        ctx.fillRect(x + 2, 0, 1, 32);
      }
      ctx.fillStyle = '#a85a2c';
      ctx.fillRect(10, 6, 2, 6);
      ctx.fillRect(22, 18, 2, 7);
    });

    // Acacia Leaves (32x32 HD warm golden-olive savanna canopy)
    setHD(BlockId.ACACIA_LEAVES, (ctx) => {
      for (let y = 0; y < 32; y += 2) {
        for (let x = 0; x < 32; x += 2) {
          const r = hash(x, y, 61);
          if (r < 0.12) continue;
          ctx.fillStyle = r < 0.38 ? '#557d24' : r < 0.72 ? '#6e992f' : '#85b33d';
          ctx.fillRect(x, y, 2, 2);
        }
      }
    });

    // Oak Planks (32x32 HD beveled timber boards & subtle wood grain)
    setHD(BlockId.OAK_PLANKS, (ctx) => {
      fillNoise(ctx, ['#b98c52', '#af834a', '#c3975d', '#a67a42'], 14, 0, 0, 32, 32);
      for (const y of [0, 8, 16, 24]) {
        ctx.fillStyle = '#73512a';
        ctx.fillRect(0, y, 32, 2);
        ctx.fillStyle = '#d4a76a';
        ctx.fillRect(0, y + 2, 32, 1);
        ctx.fillStyle = 'rgba(255,236,198,0.12)';
        ctx.fillRect(0, y + 4, 32, 1);
      }
      ctx.fillStyle = '#73512a';
      ctx.fillRect(14, 0, 2, 8);
      ctx.fillRect(26, 8, 2, 8);
      ctx.fillRect(8, 16, 2, 8);
      ctx.fillRect(22, 24, 2, 8);
    });

    // Crafting Table (32x32 HD grid top + tool rack)
    setHD(BlockId.CRAFTING_TABLE, (ctx) => {
      fillNoise(ctx, ['#a67441', '#996838', '#b5824d'], 15, 0, 0, 32, 32);
      // Top checkered table edge
      ctx.fillStyle = '#cb965b';
      ctx.fillRect(0, 0, 32, 8);
      ctx.fillStyle = '#5c3c1e';
      ctx.fillRect(0, 8, 32, 2);
      ctx.fillRect(10, 0, 2, 8);
      ctx.fillRect(20, 0, 2, 8);
      ctx.fillRect(0, 4, 32, 1);
      // Hammer & saw silhouettes on side
      ctx.fillStyle = '#4e555e';
      ctx.fillRect(6, 13, 6, 4);
      ctx.fillStyle = '#d8dee6';
      ctx.fillRect(6, 13, 6, 1);
      ctx.fillStyle = '#3b2614';
      ctx.fillRect(8, 17, 2, 10);
      ctx.fillStyle = '#727b87';
      ctx.fillRect(20, 12, 4, 12);
      ctx.fillStyle = '#825529';
      ctx.fillRect(18, 22, 8, 4);
      // Outer trim frame
      ctx.strokeStyle = '#54371b';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, 30, 30);
    });

    // Furnace (32x32 HD stone oven with glowing embers)
    setHD(BlockId.FURNACE, (ctx) => {
      fillNoise(ctx, ['#7f8084', '#717276', '#8a8b90'], 16, 0, 0, 32, 32);
      ctx.fillStyle = '#4f5054';
      ctx.fillRect(0, 0, 32, 2);
      ctx.fillRect(0, 30, 32, 2);
      ctx.fillRect(0, 0, 2, 32);
      ctx.fillRect(30, 0, 2, 32);
      ctx.fillStyle = '#5d5e63';
      ctx.fillRect(2, 14, 28, 2);
      // Upper grill opening
      ctx.fillStyle = '#1e2024';
      ctx.fillRect(7, 6, 18, 6);
      ctx.fillStyle = '#383a40';
      ctx.fillRect(7, 6, 18, 1);
      // Glowing hearth firebox
      ctx.fillStyle = '#1b1817';
      ctx.fillRect(7, 18, 18, 10);
      ctx.fillStyle = '#e86f1c';
      ctx.fillRect(9, 23, 14, 4);
      ctx.fillStyle = '#ffd24d';
      ctx.fillRect(11, 24, 10, 2);
      ctx.fillStyle = '#fff5b8';
      ctx.fillRect(14, 24, 4, 1);
    });

    // Chest (32x32 HD iron-banded treasure chest)
    setHD(BlockId.CHEST, (ctx) => {
      fillNoise(ctx, ['#a6712e', '#996525', '#b57e38'], 17, 2, 4, 28, 26);
      ctx.fillStyle = '#3b250c';
      ctx.fillRect(2, 4, 28, 2);
      ctx.fillRect(2, 13, 28, 2);
      ctx.fillRect(2, 29, 28, 2);
      ctx.fillRect(2, 4, 2, 27);
      ctx.fillRect(28, 4, 2, 27);
      // Highlight bevel on lid
      ctx.fillStyle = '#cf964a';
      ctx.fillRect(4, 6, 24, 2);
      // Latch plate & keyhole
      ctx.fillStyle = '#eef2f5';
      ctx.fillRect(14, 11, 4, 8);
      ctx.fillStyle = '#d4a635';
      ctx.fillRect(14, 11, 4, 6);
      ctx.fillStyle = '#261b0c';
      ctx.fillRect(15, 14, 2, 2);
    });

    // Torch (32x32 HD carved wooden sconce & multi-tone flame)
    setHD(BlockId.TORCH, (ctx) => {
      ctx.fillStyle = '#6b4723';
      ctx.fillRect(14, 12, 4, 20);
      ctx.fillStyle = '#875c31';
      ctx.fillRect(14, 12, 2, 20);
      ctx.fillStyle = '#472d14';
      ctx.fillRect(14, 24, 4, 8);
      // Outer orange flame
      ctx.fillStyle = '#e86814';
      ctx.fillRect(12, 6, 8, 6);
      // Mid golden flame
      ctx.fillStyle = '#ffcb30';
      ctx.fillRect(13, 4, 6, 7);
      // Bright white-hot core
      ctx.fillStyle = '#fff6c2';
      ctx.fillRect(14, 7, 4, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(15, 8, 2, 2);
    });

    // All 8 Ores (32x32 HD crystalline veins)
    setHD(BlockId.COAL_ORE, (ctx) => drawOreSpecks(ctx, '#222326', '#46484e', '#0d0d0f', 101, false));
    setHD(BlockId.COPPER_ORE, (ctx) => drawOreSpecks(ctx, '#d47440', '#f5ab76', '#3d7d69', 102, false));
    setHD(BlockId.IRON_ORE, (ctx) => drawOreSpecks(ctx, '#d6b392', '#f2dec9', '#785a42', 103, false));
    setHD(BlockId.GOLD_ORE, (ctx) => drawOreSpecks(ctx, '#f5c52b', '#fff18c', '#9c6e0e', 104, true));
    setHD(BlockId.REDSTONE_ORE, (ctx) => drawOreSpecks(ctx, '#df2222', '#ff6e5e', '#750a0a', 105, true));
    setHD(BlockId.LAPIS_ORE, (ctx) => drawOreSpecks(ctx, '#2554bd', '#72a2ff', '#10275e', 106, true));
    setHD(BlockId.EMERALD_ORE, (ctx) => drawOreSpecks(ctx, '#18bd5b', '#7affb0', '#0a632e', 107, true));
    setHD(BlockId.DIAMOND_ORE, (ctx) => drawOreSpecks(ctx, '#28dce6', '#a8fcff', '#0f7980', 108, true));

    // Obsidian
    setHD(BlockId.OBSIDIAN, (ctx) => {
      fillNoise(ctx, ['#1b1429', '#120d1c', '#2a1f3d', '#0f0b17', '#3b2b54'], 109, 0, 0, 32, 32);
    });

    // Glass
    set(BlockId.GLASS, (ctx) => {
      ctx.fillStyle = 'rgba(205, 238, 250, 0.28)';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#c4eaf7';
      ctx.fillRect(0, 0, 16, 1);
      ctx.fillRect(0, 15, 16, 1);
      ctx.fillRect(0, 0, 1, 16);
      ctx.fillRect(15, 0, 1, 16);
      ctx.fillStyle = '#eefaff';
      ctx.fillRect(3, 3, 2, 1);
      ctx.fillRect(2, 4, 1, 2);
      ctx.fillRect(11, 11, 2, 1);
    });

    // Door closed & open (32x32 HD oak door with crisp panes & brass knob)
    setHD(BlockId.DOOR_CLOSED, (ctx) => {
      ctx.fillStyle = '#523417';
      ctx.fillRect(0, 0, 32, 32);
      fillNoise(ctx, ['#946230', '#875728', '#a16d38'], 27, 2, 2, 28, 28);
      // Top window panes with sky sheen
      ctx.fillStyle = '#b9dceb';
      ctx.fillRect(6, 5, 8, 8);
      ctx.fillRect(18, 5, 8, 8);
      ctx.fillStyle = '#eaf7fc';
      ctx.fillRect(7, 6, 3, 3);
      ctx.fillRect(19, 6, 3, 3);
      // Lower recessed panels
      ctx.fillStyle = '#523417';
      ctx.fillRect(6, 18, 8, 10);
      ctx.fillRect(18, 18, 8, 10);
      ctx.fillStyle = '#734a22';
      ctx.fillRect(8, 20, 4, 6);
      ctx.fillRect(20, 20, 4, 6);
      // Brass doorknob
      ctx.fillStyle = '#f0cc4f';
      ctx.fillRect(24, 15, 4, 4);
      ctx.fillStyle = '#b38a1b';
      ctx.fillRect(24, 18, 4, 1);
    });
    setHD(BlockId.DOOR_OPEN, (ctx) => {
      ctx.fillStyle = '#875728';
      ctx.fillRect(0, 0, 6, 32);
      ctx.fillStyle = '#523417';
      ctx.fillRect(4, 0, 2, 32);
      ctx.fillStyle = '#f0cc4f';
      ctx.fillRect(4, 15, 2, 4);
    });

    // Bed (32x32 HD wooden frame, quilted red blanket & plump white pillow)
    setHD(BlockId.BED, (ctx) => {
      ctx.fillStyle = '#6e4720';
      ctx.fillRect(0, 24, 32, 4);
      ctx.fillRect(0, 28, 4, 4);
      ctx.fillRect(28, 28, 4, 4);
      ctx.fillStyle = '#8c5d2c';
      ctx.fillRect(2, 24, 28, 2);
      // Red blanket
      ctx.fillStyle = '#b02626';
      ctx.fillRect(9, 16, 23, 8);
      ctx.fillStyle = '#d63b3b';
      ctx.fillRect(9, 16, 23, 4);
      ctx.fillStyle = '#eb5959';
      ctx.fillRect(10, 16, 20, 1);
      // Plump pillow
      ctx.fillStyle = '#f5f2ea';
      ctx.fillRect(0, 14, 10, 10);
      ctx.fillStyle = '#dad4c5';
      ctx.fillRect(0, 21, 10, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(2, 15, 6, 2);
    });

    // Ladder
    set(BlockId.LADDER, (ctx) => {
      ctx.fillStyle = '#9e723b';
      ctx.fillRect(2, 0, 2, 16);
      ctx.fillRect(12, 0, 2, 16);
      for (const y of [2, 6, 10, 14]) {
        ctx.fillStyle = '#b8884b';
        ctx.fillRect(2, y, 12, 2);
      }
    });

    // Farmland
    set(BlockId.FARMLAND, (ctx) => {
      fillNoise(ctx, ['#523621', '#452c1a', '#5e3e27'], 31);
      ctx.fillStyle = '#332012';
      ctx.fillRect(0, 0, 16, 2);
      ctx.fillRect(2, 1, 3, 1);
      ctx.fillRect(10, 1, 4, 1);
    });

    // Wheat stages
    const drawWheat = (ctx: CanvasRenderingContext2D, h: number, color: string, tip: string) => {
      for (const sx of [2, 5, 8, 11, 13]) {
        const sh = Math.max(2, h - (sx % 2));
        ctx.fillStyle = color;
        ctx.fillRect(sx, 16 - sh, 1, sh);
        if (sh >= 6) {
          ctx.fillStyle = tip;
          ctx.fillRect(sx, 16 - sh, 2, 2);
        }
      }
    };
    set(BlockId.WHEAT_0, (ctx) => drawWheat(ctx, 4, '#5fa832', '#7bc447'));
    set(BlockId.WHEAT_1, (ctx) => drawWheat(ctx, 7, '#67ab32', '#97c93e'));
    set(BlockId.WHEAT_2, (ctx) => drawWheat(ctx, 11, '#8fb835', '#cfc444'));
    set(BlockId.WHEAT_3, (ctx) => drawWheat(ctx, 14, '#c7a428', '#ffe159'));

    // Cactus
    set(BlockId.CACTUS, (ctx) => {
      fillNoise(ctx, ['#2e7828', '#256620', '#398c32'], 36, 2, 0, 12, 16);
      ctx.fillStyle = '#1b4717';
      ctx.fillRect(4, 0, 1, 16);
      ctx.fillRect(11, 0, 1, 16);
      ctx.fillStyle = '#dbe3c8';
      ctx.fillRect(1, 3, 1, 1);
      ctx.fillRect(14, 6, 1, 1);
      ctx.fillRect(1, 11, 1, 1);
      ctx.fillRect(14, 13, 1, 1);
    });

    // Wool
    set(BlockId.WOOL, (ctx) => {
      fillNoise(ctx, ['#eae6dc', '#f5f2eb', '#ded9cd', '#e3dfd3'], 38);
    });

    // Brick
    set(BlockId.BRICK, (ctx) => {
      ctx.fillStyle = '#c9bfb0';
      ctx.fillRect(0, 0, 16, 16);
      for (let row = 0; row < 4; row++) {
        const y = row * 4;
        const off = row % 2 === 0 ? 0 : -4;
        for (let bx = off; bx < 16; bx += 8) {
          ctx.fillStyle = row % 2 === 0 ? '#a64532' : '#943a29';
          ctx.fillRect(bx, y, 7, 3);
          ctx.fillStyle = '#bf5641';
          ctx.fillRect(bx, y, 7, 1);
        }
      }
    });

    // Bookshelf
    set(BlockId.BOOKSHELF, (ctx) => {
      ctx.fillStyle = '#a87c47';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#3d2814';
      ctx.fillRect(1, 2, 14, 5);
      ctx.fillRect(1, 9, 14, 5);
      const cols = ['#b83228', '#2a5ea8', '#338c40', '#d19e2e', '#7e3da3'];
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = cols[i % cols.length];
        ctx.fillRect(1 + i * 2 + (i > 2 ? 1 : 0), 2, 2, 5);
        ctx.fillStyle = cols[(i + 2) % cols.length];
        ctx.fillRect(1 + i * 2 + (i > 2 ? 1 : 0), 9, 2, 5);
      }
    });

    // Flowers, Grass, Sapling
    set(BlockId.FLOWER_RED, (ctx) => {
      ctx.fillStyle = '#3f8a2b';
      ctx.fillRect(7, 8, 2, 8);
      ctx.fillRect(5, 11, 2, 2);
      ctx.fillRect(9, 10, 2, 2);
      ctx.fillStyle = '#d92727';
      ctx.fillRect(5, 4, 6, 4);
      ctx.fillStyle = '#ff6b6b';
      ctx.fillRect(6, 5, 2, 2);
      ctx.fillStyle = '#ffd036';
      ctx.fillRect(7, 6, 2, 1);
    });
    set(BlockId.FLOWER_YELLOW, (ctx) => {
      ctx.fillStyle = '#3f8a2b';
      ctx.fillRect(7, 8, 2, 8);
      ctx.fillStyle = '#f5c22b';
      ctx.fillRect(5, 4, 6, 4);
      ctx.fillStyle = '#fff080';
      ctx.fillRect(6, 4, 4, 2);
      ctx.fillStyle = '#b57412';
      ctx.fillRect(7, 6, 2, 1);
    });
    set(BlockId.TALL_GRASS, (ctx) => {
      for (const [x, h] of [[2, 7], [5, 10], [8, 8], [11, 11], [13, 6]]) {
        ctx.fillStyle = x % 2 === 0 ? '#4e8f2f' : '#63ab3e';
        ctx.fillRect(x, 16 - h, 1, h);
        ctx.fillRect(x + 1, 16 - Math.max(2, h - 2), 1, Math.max(2, h - 2));
      }
    });
    set(BlockId.SAPLING, (ctx) => {
      ctx.fillStyle = '#6b4926';
      ctx.fillRect(7, 10, 2, 6);
      ctx.fillStyle = '#408c2b';
      ctx.fillRect(4, 5, 8, 5);
      ctx.fillStyle = '#63b545';
      ctx.fillRect(5, 4, 6, 4);
    });

    // Fence
    set(BlockId.FENCE, (ctx) => {
      ctx.fillStyle = '#8c6233';
      ctx.fillRect(6, 2, 4, 14);
      ctx.fillRect(0, 4, 16, 3);
      ctx.fillRect(0, 10, 16, 3);
      ctx.fillStyle = '#ad7c44';
      ctx.fillRect(6, 2, 2, 14);
      ctx.fillRect(0, 4, 16, 1);
      ctx.fillRect(0, 10, 16, 1);
    });

    // TNT
    set(BlockId.TNT, (ctx) => {
      ctx.fillStyle = '#b82a20';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#d43d32';
      for (let x = 0; x < 16; x += 4) ctx.fillRect(x, 0, 2, 16);
      ctx.fillStyle = '#f2ede4';
      ctx.fillRect(0, 5, 16, 6);
      ctx.fillStyle = '#241f1c';
      // T N T pixel letters
      ctx.fillRect(2, 6, 3, 1); ctx.fillRect(3, 6, 1, 4);
      ctx.fillRect(6, 6, 1, 4); ctx.fillRect(9, 6, 1, 4); ctx.fillRect(7, 7, 1, 1); ctx.fillRect(8, 8, 1, 1);
      ctx.fillRect(11, 6, 3, 1); ctx.fillRect(12, 6, 1, 4);
    });

    // Mineral blocks
    const drawMineralBlock = (base: string, light: string, dark: string, mid: string) => (ctx: CanvasRenderingContext2D) => {
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = base;
      ctx.fillRect(1, 1, 14, 14);
      ctx.fillStyle = light;
      ctx.fillRect(1, 1, 14, 2);
      ctx.fillRect(1, 1, 2, 14);
      ctx.fillStyle = mid;
      ctx.fillRect(3, 3, 10, 10);
      ctx.fillStyle = light;
      ctx.fillRect(4, 4, 4, 2);
      ctx.fillRect(4, 4, 2, 4);
    };
    set(BlockId.COAL_BLOCK, drawMineralBlock('#26282b', '#43464c', '#121314', '#1d1f21'));
    set(BlockId.COPPER_BLOCK, drawMineralBlock('#c96b38', '#f09e69', '#7d3a18', '#b55c2e'));
    set(BlockId.IRON_BLOCK, drawMineralBlock('#d8dce0', '#ffffff', '#8a9096', '#cfd4d8'));
    set(BlockId.GOLD_BLOCK, drawMineralBlock('#f5c52b', '#fff59c', '#9e6f0c', '#e6b41e'));
    set(BlockId.LAPIS_BLOCK, drawMineralBlock('#244cb5', '#6894ff', '#122966', '#1e429e'));
    set(BlockId.REDSTONE_BLOCK, drawMineralBlock('#cf1f1f', '#ff6e63', '#6e0d0d', '#b81818'));
    set(BlockId.EMERALD_BLOCK, drawMineralBlock('#1bb859', '#7affae', '#0b662f', '#149e4b'));
    set(BlockId.DIAMOND_BLOCK, drawMineralBlock('#35d9e3', '#c4fdff', '#117e85', '#27c5cf'));

    // Harvestable Foods (32x32 HD Berry Bush, Carrot, Potato, Melon Block)
    setHD(BlockId.BERRY_BUSH, (ctx) => {
      ctx.fillStyle = '#4f3318';
      ctx.fillRect(14, 24, 4, 8);
      ctx.fillStyle = '#20521a';
      ctx.beginPath(); ctx.arc(16, 18, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2f7525';
      ctx.beginPath(); ctx.arc(11, 20, 7, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(21, 20, 7, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(16, 13, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4ba63a';
      ctx.beginPath(); ctx.arc(15, 11, 4.5, 0, Math.PI * 2); ctx.fill();
      const berries: [number, number][] = [[10, 15], [19, 12], [22, 21], [13, 23], [16, 17]];
      for (const [bx, by] of berries) {
        ctx.fillStyle = '#991124';
        ctx.beginPath(); ctx.arc(bx, by + 0.5, 2.7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#e6223c';
        ctx.beginPath(); ctx.arc(bx, by, 2.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ff94a2';
        ctx.fillRect(bx - 1, by - 1, 1.5, 1.5);
      }
    });

    setHD(BlockId.CARROT_CROP, (ctx) => {
      for (const cx of [7, 16, 25]) {
        ctx.fillStyle = '#337a24';
        ctx.fillRect(cx - 1, 14, 2, 12);
        ctx.fillStyle = '#57b83c';
        ctx.fillRect(cx - 4, 10, 3, 6);
        ctx.fillRect(cx + 1, 11, 3, 5);
        ctx.fillStyle = '#7ce058';
        ctx.fillRect(cx - 2, 8, 3, 5);
        ctx.fillStyle = '#eb7717';
        ctx.fillRect(cx - 2, 24, 5, 8);
        ctx.fillStyle = '#ff9f38';
        ctx.fillRect(cx - 1, 24, 2, 6);
      }
    });

    setHD(BlockId.POTATO_CROP, (ctx) => {
      for (const px of [8, 16, 24]) {
        ctx.fillStyle = '#2d6e1d';
        ctx.fillRect(px - 2, 16, 4, 10);
        ctx.fillStyle = '#4ca634';
        ctx.beginPath(); ctx.arc(px, 16, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#76cf53';
        ctx.beginPath(); ctx.arc(px - 1, 14, 2.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c49654';
        ctx.fillRect(px - 3, 25, 6, 7);
        ctx.fillStyle = '#e3b874';
        ctx.fillRect(px - 2, 26, 3, 3);
      }
    });

    setHD(BlockId.MELON_BLOCK, (ctx) => {
      fillNoise(ctx, ['#55a32a', '#63b533', '#498f22', '#70c43d'], 65, 0, 0, 32, 32);
      for (const sx of [2, 9, 16, 23, 29]) {
        ctx.fillStyle = '#295e14';
        ctx.fillRect(sx, 0, 3, 32);
        ctx.fillStyle = '#387a1c';
        ctx.fillRect(sx + 1, 0, 1, 32);
      }
      ctx.fillStyle = 'rgba(230, 255, 190, 0.28)';
      ctx.fillRect(0, 0, 32, 4);
      ctx.fillStyle = '#473018';
      ctx.fillRect(14, 0, 4, 3);
    });

    // Nether & End blocks
    set(BlockId.NETHER_PORTAL, (ctx) => {
      fillNoise(ctx, ['#5e149c', '#7a1ec9', '#4a0d7d', '#9b34eb'], 66);
      ctx.fillStyle = 'rgba(220, 140, 255, 0.55)';
      ctx.fillRect(2, 3, 2, 9);
      ctx.fillRect(7, 1, 2, 12);
      ctx.fillRect(12, 4, 2, 8);
      ctx.fillStyle = '#f2b8ff';
      ctx.fillRect(7, 5, 1, 4);
      ctx.fillRect(3, 7, 1, 2);
    });

    set(BlockId.NETHERRACK, (ctx) => {
      fillNoise(ctx, ['#6b2929', '#5a2020', '#7a3333', '#4c1a1a'], 67);
      ctx.fillStyle = '#873939';
      ctx.fillRect(2, 4, 4, 2);
      ctx.fillRect(9, 10, 5, 2);
    });

    set(BlockId.SOUL_SAND, (ctx) => {
      fillNoise(ctx, ['#4a382c', '#574235', '#3d2e24', '#634d3f'], 68);
      ctx.fillStyle = '#291e17';
      ctx.fillRect(3, 4, 2, 2);
      ctx.fillRect(9, 5, 2, 2);
      ctx.fillRect(5, 9, 4, 2);
      ctx.fillRect(11, 11, 2, 2);
    });

    set(BlockId.GLOWSTONE, (ctx) => {
      fillNoise(ctx, ['#d9a648', '#f0c967', '#b57b28', '#ffeba1'], 69);
      ctx.fillStyle = '#7a4d12';
      ctx.fillRect(0, 0, 16, 1);
      ctx.fillRect(0, 15, 16, 1);
      ctx.fillRect(4, 5, 2, 4);
      ctx.fillRect(10, 8, 3, 2);
      ctx.fillStyle = '#fff9d6';
      ctx.fillRect(2, 2, 3, 3);
      ctx.fillRect(8, 2, 3, 2);
      ctx.fillRect(6, 10, 3, 3);
    });

    set(BlockId.CRYING_OBSIDIAN, (ctx) => {
      fillNoise(ctx, ['#14121d', '#1c1829', '#0e0c14', '#271e3d'], 70);
      ctx.fillStyle = '#9a36ff';
      ctx.fillRect(3, 2, 2, 6);
      ctx.fillRect(11, 4, 2, 5);
      ctx.fillRect(6, 9, 2, 5);
      ctx.fillStyle = '#e1a8ff';
      ctx.fillRect(3, 5, 1, 2);
      ctx.fillRect(11, 7, 1, 2);
      ctx.fillRect(6, 12, 1, 1);
    });

    set(BlockId.MAGMA_BLOCK, (ctx) => {
      fillNoise(ctx, ['#381f1b', '#47251e', '#2b1613'], 71);
      ctx.fillStyle = '#f25c16';
      ctx.fillRect(2, 3, 5, 2);
      ctx.fillRect(9, 6, 4, 3);
      ctx.fillRect(3, 10, 6, 2);
      ctx.fillStyle = '#ffb833';
      ctx.fillRect(4, 3, 2, 1);
      ctx.fillRect(10, 7, 2, 1);
      ctx.fillRect(5, 10, 2, 1);
    });

    set(BlockId.NETHER_BRICK, (ctx) => {
      ctx.fillStyle = '#1c1113';
      ctx.fillRect(0, 0, 16, 16);
      const drawBrick = (x: number, y: number, w: number, h: number) => {
        ctx.fillStyle = '#3b2126';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#4c2a30';
        ctx.fillRect(x, y, w, 1);
      };
      drawBrick(0, 0, 7, 3); drawBrick(8, 0, 8, 3);
      drawBrick(0, 4, 3, 3); drawBrick(4, 4, 7, 3); drawBrick(12, 4, 4, 3);
      drawBrick(0, 8, 7, 3); drawBrick(8, 8, 8, 3);
      drawBrick(0, 12, 3, 3); drawBrick(4, 12, 7, 3); drawBrick(12, 12, 4, 3);
    });

    set(BlockId.QUARTZ_BLOCK, (ctx) => {
      fillNoise(ctx, ['#ede9e1', '#e3ddd3', '#f5f2ec', '#d9d2c7'], 73);
      ctx.fillStyle = '#c4bbb0';
      ctx.fillRect(0, 15, 16, 1);
      ctx.fillRect(15, 0, 1, 16);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 16, 1);
      ctx.fillRect(0, 0, 1, 16);
    });

    set(BlockId.END_STONE, (ctx) => {
      fillNoise(ctx, ['#dbdca6', '#cdce95', '#e4e5b5', '#bcbd84'], 74);
      ctx.fillStyle = '#a5a66f';
      ctx.fillRect(3, 5, 3, 2);
      ctx.fillRect(10, 9, 3, 3);
      ctx.fillRect(2, 12, 4, 2);
    });

    set(BlockId.END_PORTAL_FRAME, (ctx) => {
      fillNoise(ctx, ['#dbdca6', '#cfcf97', '#c2c286'], 75);
      ctx.fillStyle = '#2d6e61';
      ctx.fillRect(0, 0, 16, 5);
      ctx.fillStyle = '#3c9481';
      ctx.fillRect(2, 1, 12, 3);
      ctx.fillStyle = '#183b34';
      ctx.fillRect(6, 1, 4, 3);
      // Glowing eye of ender inset
      ctx.fillStyle = '#39e0a6';
      ctx.fillRect(6, 1, 4, 2);
      ctx.fillStyle = '#092420';
      ctx.fillRect(7, 1, 2, 2);
    });

    set(BlockId.END_PORTAL, (ctx) => {
      fillNoise(ctx, ['#05080f', '#0a1220', '#020408'], 76);
      ctx.fillStyle = '#3be8c8';
      ctx.fillRect(3, 4, 1, 1);
      ctx.fillRect(11, 2, 1, 1);
      ctx.fillRect(7, 10, 1, 1);
      ctx.fillStyle = '#9b59ff';
      ctx.fillRect(12, 12, 1, 1);
      ctx.fillRect(4, 13, 1, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(8, 5, 1, 1);
    });

    // Cherry, Dark Oak, Mangrove woods & leaves
    set(BlockId.CHERRY_LOG, (ctx) => {
      fillNoise(ctx, ['#472834', '#3b202b', '#52303d'], 77);
      ctx.fillStyle = '#2b161f';
      ctx.fillRect(3, 0, 2, 16);
      ctx.fillRect(10, 0, 2, 16);
      ctx.fillStyle = '#6b3e4f';
      ctx.fillRect(6, 2, 2, 5);
      ctx.fillRect(13, 8, 2, 4);
    });

    set(BlockId.CHERRY_LEAVES, (ctx) => {
      ctx.fillStyle = '#f29bc1';
      ctx.fillRect(0, 0, 16, 16);
      fillNoise(ctx, ['#f7b2d0', '#e882ae', '#ffd4e6', '#d96a9a'], 78);
      ctx.fillStyle = '#ffeaf3';
      ctx.fillRect(3, 2, 2, 2);
      ctx.fillRect(10, 5, 3, 2);
      ctx.fillRect(4, 11, 2, 2);
    });

    set(BlockId.DARK_OAK_LOG, (ctx) => {
      fillNoise(ctx, ['#3b2714', '#2e1d0d', '#47301a'], 79);
      ctx.fillStyle = '#1f1308';
      ctx.fillRect(2, 0, 2, 16);
      ctx.fillRect(8, 0, 2, 16);
      ctx.fillRect(13, 0, 2, 16);
    });

    set(BlockId.DARK_OAK_LEAVES, (ctx) => {
      fillNoise(ctx, ['#2d571e', '#234516', '#386b26', '#1b3610'], 80);
      ctx.fillStyle = '#478231';
      ctx.fillRect(2, 2, 3, 2);
      ctx.fillRect(10, 9, 3, 2);
    });

    set(BlockId.MANGROVE_LOG, (ctx) => {
      fillNoise(ctx, ['#5e3828', '#4d2d20', '#6e4331'], 81);
      ctx.fillStyle = '#7c2e2e';
      ctx.fillRect(3, 0, 2, 16);
      ctx.fillRect(10, 0, 2, 16);
      ctx.fillStyle = '#3b2016';
      ctx.fillRect(6, 0, 1, 16);
    });

    set(BlockId.MANGROVE_LEAVES, (ctx) => {
      fillNoise(ctx, ['#477829', '#3b6621', '#5a8f34', '#2f5219'], 82);
      ctx.fillStyle = '#6da641';
      ctx.fillRect(3, 3, 3, 2);
      ctx.fillRect(9, 10, 2, 3);
    });

    // Terracotta & Red Sand
    set(BlockId.TERRACOTTA, (ctx) => fillNoise(ctx, ['#995e43', '#8f553c', '#a1664b'], 83));
    set(BlockId.RED_TERRACOTTA, (ctx) => fillNoise(ctx, ['#8f3d2e', '#7d3427', '#9e4737'], 84));
    set(BlockId.ORANGE_TERRACOTTA, (ctx) => fillNoise(ctx, ['#a65428', '#944921', '#b56032'], 85));
    set(BlockId.YELLOW_TERRACOTTA, (ctx) => fillNoise(ctx, ['#b8892a', '#a67923', '#c79734'], 86));
    set(BlockId.BLUE_TERRACOTTA, (ctx) => fillNoise(ctx, ['#4a527a', '#3d4569', '#57608c'], 87));
    set(BlockId.RED_SAND, (ctx) => fillNoise(ctx, ['#be6621', '#a85719', '#cc742d', '#9e4f16'], 88));

    // Mushroom Fields
    set(BlockId.MYCELIUM, (ctx) => {
      fillNoise(ctx, ['#866043', '#7a5539', '#6f4c32'], 89);
      fillNoise(ctx, ['#6f626e', '#7d6e7b', '#615460'], 90, 0, 0, 16, 4);
      ctx.fillStyle = '#8d7d8b';
      ctx.fillRect(2, 4, 2, 1);
      ctx.fillRect(8, 4, 3, 1);
      ctx.fillRect(13, 4, 2, 1);
    });

    set(BlockId.MUSHROOM_STEM, (ctx) => {
      fillNoise(ctx, ['#cdc6b8', '#c2baac', '#d6d0c3'], 90);
      ctx.fillStyle = '#b0a797';
      ctx.fillRect(4, 3, 2, 3);
      ctx.fillRect(10, 9, 2, 4);
    });

    set(BlockId.RED_MUSHROOM_BLOCK, (ctx) => {
      fillNoise(ctx, ['#c42f29', '#b32722', '#d43a33'], 91);
      ctx.fillStyle = '#f2ede4';
      ctx.fillRect(2, 2, 3, 3);
      ctx.fillRect(10, 4, 3, 2);
      ctx.fillRect(5, 10, 4, 3);
      ctx.fillRect(12, 11, 2, 2);
    });

    set(BlockId.BROWN_MUSHROOM_BLOCK, (ctx) => {
      fillNoise(ctx, ['#8f6948', '#7d5b3d', '#9e7653'], 92);
      ctx.fillStyle = '#69492f';
      ctx.fillRect(3, 5, 2, 2);
      ctx.fillRect(10, 9, 3, 2);
    });

    // Ice & Snow
    set(BlockId.PACKED_ICE, (ctx) => {
      fillNoise(ctx, ['#8bb8ed', '#7baae3', '#9ec7f5', '#6e9cd6'], 93);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillRect(2, 2, 5, 2);
      ctx.fillRect(8, 8, 6, 2);
      ctx.fillRect(4, 12, 4, 1);
    });

    set(BlockId.SNOW_BLOCK, (ctx) => {
      fillNoise(ctx, ['#f2f6fa', '#e5edf5', '#ffffff', '#dce6f0'], 94);
    });

    // Ocean Monument & Coral
    set(BlockId.PRISMARINE, (ctx) => {
      fillNoise(ctx, ['#55948c', '#4a857e', '#62a39b', '#3f736d'], 95);
      ctx.fillStyle = '#2d5752';
      ctx.fillRect(2, 4, 4, 2);
      ctx.fillRect(9, 8, 5, 2);
      ctx.fillStyle = '#85d1c6';
      ctx.fillRect(3, 2, 3, 1);
      ctx.fillRect(10, 12, 4, 1);
    });

    set(BlockId.SEA_LANTERN, (ctx) => {
      fillNoise(ctx, ['#a3dbd5', '#b8ebe6', '#8ec4be'], 96);
      ctx.fillStyle = '#e8ffff';
      ctx.fillRect(2, 2, 12, 12);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(4, 4, 8, 8);
      ctx.fillStyle = '#5e9c96';
      ctx.fillRect(0, 0, 16, 1);
      ctx.fillRect(0, 15, 16, 1);
      ctx.fillRect(0, 0, 1, 16);
      ctx.fillRect(15, 0, 1, 16);
    });

    // Dungeon / Stronghold / Ancient City / Geode
    set(BlockId.MOSSY_COBBLESTONE, (ctx) => {
      fillNoise(ctx, ['#7a7a7a', '#696969', '#8c8c8c', '#595959'], 97);
      ctx.fillStyle = '#3f6e28';
      ctx.fillRect(1, 2, 4, 3);
      ctx.fillRect(9, 6, 4, 4);
      ctx.fillRect(3, 10, 5, 3);
      ctx.fillStyle = '#5b9439';
      ctx.fillRect(2, 2, 2, 2);
      ctx.fillRect(10, 7, 2, 2);
    });

    set(BlockId.STONE_BRICKS, (ctx) => {
      ctx.fillStyle = '#505254';
      ctx.fillRect(0, 0, 16, 16);
      fillNoise(ctx, ['#808285', '#76787a', '#8c8e91'], 98, 0, 0, 15, 7);
      fillNoise(ctx, ['#808285', '#76787a', '#8c8e91'], 99, 0, 8, 7, 7);
      fillNoise(ctx, ['#808285', '#76787a', '#8c8e91'], 100, 8, 8, 8, 7);
      ctx.fillStyle = '#404244';
      ctx.fillRect(0, 7, 16, 1);
      ctx.fillRect(0, 15, 16, 1);
      ctx.fillRect(7, 8, 1, 7);
      ctx.fillRect(15, 0, 1, 7);
    });

    set(BlockId.DEEPSLATE, (ctx) => {
      fillNoise(ctx, ['#3d4045', '#33363b', '#494c52', '#2b2e33'], 99);
      ctx.fillStyle = '#545861';
      ctx.fillRect(1, 3, 6, 1);
      ctx.fillRect(8, 9, 6, 1);
    });

    set(BlockId.SCULK, (ctx) => {
      fillNoise(ctx, ['#07191d', '#0b2226', '#041012'], 100);
      ctx.fillStyle = '#0e7c86';
      ctx.fillRect(2, 3, 2, 2);
      ctx.fillRect(10, 6, 2, 2);
      ctx.fillRect(5, 11, 3, 2);
      ctx.fillStyle = '#29e3df';
      ctx.fillRect(3, 3, 1, 1);
      ctx.fillRect(11, 7, 1, 1);
      ctx.fillRect(6, 12, 1, 1);
    });

    set(BlockId.AMETHYST_BLOCK, (ctx) => {
      fillNoise(ctx, ['#8655c7', '#7344b0', '#9c68e0', '#5e3494'], 101);
      ctx.fillStyle = '#d3a8ff';
      ctx.fillRect(2, 2, 4, 2);
      ctx.fillRect(9, 6, 3, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(3, 2, 2, 1);
      ctx.fillRect(10, 7, 1, 2);
    });

    // Bamboo, Mud, Coral, Podzol, Cauldron, Rail, Melon Stem
    set(BlockId.BAMBOO, (ctx) => {
      ctx.fillStyle = '#4e7d20';
      ctx.fillRect(6, 0, 4, 16);
      ctx.fillStyle = '#73ab32';
      ctx.fillRect(7, 0, 2, 16);
      ctx.fillStyle = '#335412';
      ctx.fillRect(5, 4, 6, 1);
      ctx.fillRect(5, 10, 6, 1);
      ctx.fillStyle = '#89c43f';
      ctx.fillRect(10, 2, 4, 2);
      ctx.fillRect(2, 8, 4, 2);
    });

    set(BlockId.MUD, (ctx) => fillNoise(ctx, ['#3b3636', '#332e2e', '#454040', '#2e2929'], 103));

    set(BlockId.CORAL_BLOCK, (ctx) => {
      fillNoise(ctx, ['#e05380', '#d14370', '#f06c96', '#b83560'], 104);
      ctx.fillStyle = '#ff99ba';
      ctx.fillRect(2, 3, 3, 2);
      ctx.fillRect(9, 8, 3, 3);
      ctx.fillStyle = '#7d1e3d';
      ctx.fillRect(6, 5, 2, 2);
      ctx.fillRect(3, 11, 2, 2);
    });

    set(BlockId.PODZOL, (ctx) => {
      fillNoise(ctx, ['#866043', '#7a5539', '#6f4c32'], 105);
      fillNoise(ctx, ['#5c3b1e', '#4a2e16', '#6e4724'], 106, 0, 0, 16, 4);
      ctx.fillStyle = '#3b2410';
      ctx.fillRect(3, 4, 2, 1);
      ctx.fillRect(10, 4, 3, 1);
    });

    set(BlockId.CAULDRON, (ctx) => {
      ctx.fillStyle = '#3a3d40';
      ctx.fillRect(2, 3, 12, 11);
      ctx.fillStyle = '#525659';
      ctx.fillRect(2, 3, 12, 2);
      ctx.fillRect(3, 14, 3, 2);
      ctx.fillRect(10, 14, 3, 2);
      ctx.fillStyle = '#252729';
      ctx.fillRect(4, 5, 8, 4);
      // Bubbling witch potion surface inside cauldron
      ctx.fillStyle = '#68d43b';
      ctx.fillRect(4, 5, 8, 2);
      ctx.fillStyle = '#a8ff78';
      ctx.fillRect(6, 5, 2, 1);
    });

    set(BlockId.RAIL, (ctx) => {
      // Wooden sleepers
      ctx.fillStyle = '#7a522a';
      ctx.fillRect(2, 13, 3, 2);
      ctx.fillRect(7, 13, 3, 2);
      ctx.fillRect(12, 13, 3, 2);
      // Iron rail bar
      ctx.fillStyle = '#c4c9cf';
      ctx.fillRect(0, 11, 16, 2);
      ctx.fillStyle = '#eef2f5';
      ctx.fillRect(0, 11, 16, 1);
    });

    set(BlockId.MELON_STEM, (ctx) => {
      ctx.fillStyle = '#3e8c26';
      ctx.fillRect(7, 9, 2, 7);
      ctx.fillRect(5, 7, 3, 3);
      ctx.fillRect(8, 6, 3, 3);
      ctx.fillStyle = '#6cd442';
      ctx.fillRect(7, 6, 2, 6);
      ctx.fillRect(4, 9, 3, 2);
      ctx.fillRect(9, 8, 3, 2);
      ctx.fillStyle = '#e8cf48';
      ctx.fillRect(6, 5, 2, 1);
    });

    set(BlockId.CHAIR, (ctx) => {
      // Backrest & cushion wooden chair
      ctx.fillStyle = '#5c3b1e';
      ctx.fillRect(3, 2, 2, 14);
      ctx.fillRect(11, 9, 2, 7);
      ctx.fillStyle = '#9c6b38';
      ctx.fillRect(3, 3, 2, 6);
      ctx.fillRect(4, 9, 9, 2);
      ctx.fillStyle = '#d94848';
      ctx.fillRect(5, 8, 7, 2);
      ctx.fillStyle = '#b03434';
      ctx.fillRect(5, 9, 7, 1);
    });

    set(BlockId.TABLE, (ctx) => {
      // Oak banquet table
      ctx.fillStyle = '#6b4723';
      ctx.fillRect(1, 5, 14, 3);
      ctx.fillRect(2, 8, 2, 8);
      ctx.fillRect(12, 8, 2, 8);
      ctx.fillStyle = '#b5844a';
      ctx.fillRect(1, 5, 14, 2);
      ctx.fillStyle = '#d4a366';
      ctx.fillRect(2, 5, 12, 1);
      // Centerpiece coaster
      ctx.fillStyle = '#e8e4dc';
      ctx.fillRect(6, 4, 4, 1);
    });

    set(BlockId.LANTERN, (ctx) => {
      // Hanging iron lantern with warm amber core
      ctx.fillStyle = '#333740';
      ctx.fillRect(7, 0, 2, 3);
      ctx.fillRect(4, 3, 8, 2);
      ctx.fillRect(4, 13, 8, 2);
      ctx.fillRect(4, 5, 1, 8);
      ctx.fillRect(11, 5, 1, 8);
      ctx.fillStyle = '#ffb32e';
      ctx.fillRect(5, 5, 6, 8);
      ctx.fillStyle = '#ffe98a';
      ctx.fillRect(6, 6, 4, 5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(7, 7, 2, 3);
    });

    set(BlockId.FLOWER_POT, (ctx) => {
      // Terracotta pot + blooming rose
      ctx.fillStyle = '#8f4729';
      ctx.fillRect(5, 11, 6, 5);
      ctx.fillStyle = '#b85c35';
      ctx.fillRect(4, 10, 8, 2);
      ctx.fillRect(6, 12, 4, 3);
      ctx.fillStyle = '#3b8c2a';
      ctx.fillRect(7, 5, 2, 5);
      ctx.fillRect(5, 7, 2, 1);
      ctx.fillRect(9, 8, 2, 1);
      ctx.fillStyle = '#e6354d';
      ctx.fillRect(5, 2, 6, 4);
      ctx.fillStyle = '#ff8599';
      ctx.fillRect(6, 3, 3, 2);
    });

    set(BlockId.PAINTING, (ctx) => {
      // Gold/oak frame with landscape art
      ctx.fillStyle = '#6e4720';
      ctx.fillRect(1, 2, 14, 12);
      ctx.fillStyle = '#b8833e';
      ctx.fillRect(2, 3, 12, 10);
      ctx.fillStyle = '#7ec8f2';
      ctx.fillRect(3, 4, 10, 5);
      ctx.fillStyle = '#ffe066';
      ctx.fillRect(10, 5, 2, 2);
      ctx.fillStyle = '#3e8a38';
      ctx.fillRect(3, 9, 10, 3);
      ctx.fillStyle = '#613c1a';
      ctx.fillRect(4, 7, 2, 3);
    });

    set(BlockId.FIREPLACE, (ctx) => {
      // Brick hearth with warm flames
      fillNoise(ctx, ['#8c3c31', '#783026', '#9e483c'], 114);
      ctx.fillStyle = '#524e4b';
      ctx.fillRect(1, 1, 14, 2);
      ctx.fillStyle = '#1b1817';
      ctx.fillRect(3, 5, 10, 10);
      ctx.fillStyle = '#5e3c1e';
      ctx.fillRect(4, 13, 8, 2);
      ctx.fillStyle = '#ff6a1a';
      ctx.fillRect(4, 9, 8, 4);
      ctx.fillStyle = '#ffbd2e';
      ctx.fillRect(5, 7, 6, 5);
      ctx.fillStyle = '#fff59c';
      ctx.fillRect(7, 9, 2, 3);
    });

    set(BlockId.BARREL, (ctx) => {
      // Oak barrel with iron hoops
      fillNoise(ctx, ['#946936', '#825a2b', '#a87a42'], 115);
      ctx.fillStyle = '#4f3518';
      ctx.fillRect(0, 0, 1, 16);
      ctx.fillRect(15, 0, 1, 16);
      ctx.fillStyle = '#494e54';
      ctx.fillRect(0, 3, 16, 2);
      ctx.fillRect(0, 11, 16, 2);
      ctx.fillStyle = '#7b828c';
      ctx.fillRect(2, 3, 12, 1);
      ctx.fillRect(2, 11, 12, 1);
    });

    set(BlockId.JUKEBOX, (ctx) => {
      // Mahogany jukebox with glowing slot
      fillNoise(ctx, ['#733a24', '#63301c', '#85452c'], 116);
      ctx.fillStyle = '#4a2214';
      ctx.fillRect(0, 0, 16, 2);
      ctx.fillRect(0, 14, 16, 2);
      ctx.fillRect(0, 0, 2, 16);
      ctx.fillRect(14, 0, 2, 16);
      ctx.fillStyle = '#242933';
      ctx.fillRect(4, 3, 8, 2);
      ctx.fillStyle = '#38d9a9';
      ctx.fillRect(5, 3, 6, 1);
      ctx.fillStyle = '#f59f00';
      ctx.fillRect(4, 7, 8, 5);
      ctx.fillStyle = '#3d1d10';
      ctx.fillRect(5, 8, 6, 3);
    });
  }

  private buildWalls() {
    const set = (id: WallId, draw: (ctx: CanvasRenderingContext2D) => void) => {
      const [c, ctx] = makeCanvas(16);
      draw(ctx);
      this.walls.set(id, c);
    };
    set(WallId.DIRT, (ctx) => {
      fillNoise(ctx, ['#473324', '#3f2c1f', '#4f3928'], 51);
    });
    set(WallId.STONE, (ctx) => {
      fillNoise(ctx, ['#3b3c40', '#343538', '#424347'], 52);
    });
    set(WallId.PLANKS, (ctx) => {
      fillNoise(ctx, ['#6b4f2e', '#614628', '#755632'], 53);
      for (const y of [0, 4, 8, 12]) {
        ctx.fillStyle = '#47331c';
        ctx.fillRect(0, y, 16, 1);
      }
    });
    set(WallId.COBBLESTONE, (ctx) => {
      fillNoise(ctx, ['#47484d', '#3e3f44', '#525359'], 54);
    });
    set(WallId.SANDSTONE, (ctx) => {
      fillNoise(ctx, ['#7a6e4a', '#6e6342', '#877a53'], 55);
    });
  }

  private buildItems() {
    const set = (id: string, draw: (ctx: CanvasRenderingContext2D) => void) => {
      const [c, ctx] = makeCanvas(16);
      draw(ctx);
      this.items.set(id, c);
    };

    const drawIngot = (ctx: CanvasRenderingContext2D, base: string, light: string, dark: string) => {
      ctx.fillStyle = dark;
      ctx.fillRect(2, 6, 12, 6);
      ctx.fillStyle = base;
      ctx.fillRect(3, 5, 10, 5);
      ctx.fillStyle = light;
      ctx.fillRect(4, 5, 8, 2);
      ctx.fillStyle = '#1f1c18';
      ctx.fillRect(2, 12, 12, 1);
    };

    const drawGem = (ctx: CanvasRenderingContext2D, base: string, light: string, dark: string) => {
      ctx.fillStyle = dark;
      ctx.fillRect(5, 2, 6, 12);
      ctx.fillRect(3, 5, 10, 6);
      ctx.fillStyle = base;
      ctx.fillRect(5, 3, 6, 10);
      ctx.fillRect(4, 5, 8, 6);
      ctx.fillStyle = light;
      ctx.fillRect(5, 4, 3, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, 5, 1, 2);
    };

    const drawDust = (ctx: CanvasRenderingContext2D, base: string, light: string) => {
      ctx.fillStyle = base;
      ctx.fillRect(5, 5, 6, 6);
      ctx.fillRect(3, 7, 10, 4);
      ctx.fillRect(4, 11, 8, 2);
      ctx.fillStyle = light;
      ctx.fillRect(6, 6, 3, 2);
      ctx.fillRect(8, 9, 2, 2);
    };

    const drawRawOre = (ctx: CanvasRenderingContext2D, base: string, light: string, dark: string) => {
      ctx.fillStyle = dark;
      ctx.fillRect(4, 4, 8, 8);
      ctx.fillRect(3, 6, 10, 5);
      ctx.fillStyle = base;
      ctx.fillRect(5, 4, 6, 6);
      ctx.fillRect(4, 7, 8, 3);
      ctx.fillStyle = light;
      ctx.fillRect(5, 5, 2, 2);
      ctx.fillRect(9, 7, 2, 1);
    };

    const drawTool = (
      kind: 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'sword',
      head: string,
      hi: string,
      dark: string
    ) => (ctx: CanvasRenderingContext2D) => {
      if (kind === 'pickaxe') {
        // Diagonal stick
        ctx.fillStyle = '#6b4723';
        for (let i = 0; i < 9; i++) ctx.fillRect(3 + i, 12 - i, 2, 2);
        // Curved head
        ctx.fillStyle = dark;
        ctx.fillRect(4, 2, 9, 3);
        ctx.fillRect(11, 4, 3, 8);
        ctx.fillStyle = head;
        ctx.fillRect(5, 2, 7, 2);
        ctx.fillRect(11, 4, 2, 7);
        ctx.fillStyle = hi;
        ctx.fillRect(6, 2, 5, 1);
        ctx.fillRect(11, 4, 1, 5);
      } else if (kind === 'axe') {
        ctx.fillStyle = '#6b4723';
        for (let i = 0; i < 10; i++) ctx.fillRect(3 + i, 12 - i, 2, 2);
        ctx.fillStyle = dark;
        ctx.fillRect(5, 2, 7, 6);
        ctx.fillStyle = head;
        ctx.fillRect(6, 2, 6, 5);
        ctx.fillStyle = hi;
        ctx.fillRect(6, 2, 5, 2);
      } else if (kind === 'shovel') {
        ctx.fillStyle = '#6b4723';
        for (let i = 0; i < 8; i++) ctx.fillRect(3 + i, 12 - i, 2, 2);
        ctx.fillStyle = dark;
        ctx.fillRect(9, 2, 5, 5);
        ctx.fillStyle = head;
        ctx.fillRect(10, 2, 4, 4);
        ctx.fillStyle = hi;
        ctx.fillRect(10, 2, 2, 2);
      } else if (kind === 'hoe') {
        ctx.fillStyle = '#6b4723';
        for (let i = 0; i < 9; i++) ctx.fillRect(3 + i, 12 - i, 2, 2);
        ctx.fillStyle = dark;
        ctx.fillRect(5, 2, 7, 3);
        ctx.fillRect(5, 3, 3, 3);
        ctx.fillStyle = head;
        ctx.fillRect(6, 2, 6, 2);
        ctx.fillRect(6, 3, 2, 2);
        ctx.fillStyle = hi;
        ctx.fillRect(6, 2, 5, 1);
      } else {
        // Sword
        ctx.fillStyle = '#6b4723';
        ctx.fillRect(2, 12, 3, 2);
        ctx.fillRect(3, 11, 2, 2);
        ctx.fillStyle = dark;
        ctx.fillRect(3, 8, 5, 2);
        ctx.fillRect(5, 9, 2, 4);
        ctx.fillStyle = head;
        for (let i = 0; i < 8; i++) ctx.fillRect(6 + i, 9 - i, 2, 2);
        ctx.fillStyle = hi;
        for (let i = 0; i < 7; i++) ctx.fillRect(6 + i, 8 - i, 1, 1);
      }
    };

    const drawArmor = (
      slot: 'helmet' | 'chestplate' | 'leggings' | 'boots',
      base: string,
      hi: string,
      dark: string
    ) => (ctx: CanvasRenderingContext2D) => {
      ctx.fillStyle = dark;
      if (slot === 'helmet') {
        ctx.fillRect(3, 4, 10, 8);
        ctx.fillStyle = base;
        ctx.fillRect(4, 5, 8, 6);
        ctx.fillStyle = '#1f1c18';
        ctx.fillRect(5, 9, 6, 3);
        ctx.fillStyle = hi;
        ctx.fillRect(4, 5, 6, 2);
      } else if (slot === 'chestplate') {
        ctx.fillRect(2, 3, 12, 11);
        ctx.fillStyle = base;
        ctx.fillRect(3, 4, 10, 9);
        ctx.fillStyle = '#1f1c18';
        ctx.fillRect(6, 3, 4, 2);
        ctx.fillStyle = hi;
        ctx.fillRect(4, 4, 3, 5);
      } else if (slot === 'leggings') {
        ctx.fillRect(3, 2, 10, 12);
        ctx.fillStyle = base;
        ctx.fillRect(4, 3, 8, 10);
        ctx.fillStyle = '#1f1c18';
        ctx.fillRect(7, 7, 2, 7);
        ctx.fillStyle = hi;
        ctx.fillRect(4, 3, 2, 8);
      } else {
        ctx.fillRect(2, 7, 5, 7);
        ctx.fillRect(9, 7, 5, 7);
        ctx.fillStyle = base;
        ctx.fillRect(3, 8, 3, 5);
        ctx.fillRect(10, 8, 3, 5);
        ctx.fillStyle = hi;
        ctx.fillRect(3, 8, 2, 2);
        ctx.fillRect(10, 8, 2, 2);
      }
    };

    // Stick
    set('stick', (ctx) => {
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#7c552d' : '#966838';
        ctx.fillRect(3 + i, 12 - i, 2, 2);
      }
    });

    // Minerals
    set('coal', (ctx) => drawRawOre(ctx, '#2b2d30', '#4f5259', '#121314'));
    set('raw_copper', (ctx) => drawRawOre(ctx, '#cf6f3e', '#f0a26c', '#3c806c'));
    set('copper_ingot', (ctx) => drawIngot(ctx, '#d47440', '#f5a973', '#8c441e'));
    set('raw_iron', (ctx) => drawRawOre(ctx, '#c9a684', '#ebd2b7', '#75583f'));
    set('iron_ingot', (ctx) => drawIngot(ctx, '#d6d9db', '#ffffff', '#8b9096'));
    set('raw_gold', (ctx) => drawRawOre(ctx, '#e8b623', '#ffeb7a', '#8c620a'));
    set('gold_ingot', (ctx) => drawIngot(ctx, '#f5c52b', '#fff59c', '#9c6e0e'));
    set('redstone', (ctx) => drawDust(ctx, '#d91e1e', '#ff7066'));
    set('lapis', (ctx) => drawGem(ctx, '#2552b8', '#75a3ff', '#122963'));
    set('emerald', (ctx) => drawGem(ctx, '#19b859', '#7dffb3', '#0b662f'));
    set('diamond', (ctx) => drawGem(ctx, '#28d7e0', '#b8fdff', '#117b82'));
    set('ender_pearl', (ctx) => {
      ctx.fillStyle = '#0d3d35';
      ctx.fillRect(4, 3, 8, 10);
      ctx.fillRect(3, 4, 10, 8);
      ctx.fillStyle = '#187564';
      ctx.fillRect(4, 4, 8, 8);
      ctx.fillStyle = '#4be0c3';
      ctx.fillRect(5, 5, 3, 3);
    });

    // Organic & Drops
    set('wheat', (ctx) => {
      ctx.fillStyle = '#c49b21';
      ctx.fillRect(3, 10, 10, 4);
      ctx.fillStyle = '#ebcb4d';
      ctx.fillRect(4, 5, 2, 7);
      ctx.fillRect(7, 3, 2, 9);
      ctx.fillRect(10, 5, 2, 7);
    });
    set('leather', (ctx) => {
      ctx.fillStyle = '#854c24';
      ctx.fillRect(3, 3, 10, 10);
      ctx.fillStyle = '#a86534';
      ctx.fillRect(4, 4, 8, 8);
      ctx.fillStyle = '#633414';
      ctx.fillRect(6, 6, 4, 4);
    });
    set('string', (ctx) => {
      ctx.fillStyle = '#e8e8e8';
      ctx.fillRect(3, 4, 2, 8);
      ctx.fillRect(5, 10, 6, 2);
      ctx.fillRect(9, 4, 2, 6);
      ctx.fillRect(6, 4, 4, 2);
    });
    set('feather', (ctx) => {
      ctx.fillStyle = '#d9d9d9';
      ctx.fillRect(7, 2, 5, 6);
      ctx.fillRect(5, 5, 5, 5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(8, 3, 3, 4);
      ctx.fillStyle = '#807058';
      ctx.fillRect(3, 11, 4, 2);
    });
    set('bone', (ctx) => {
      ctx.fillStyle = '#e8e4d5';
      ctx.fillRect(3, 3, 3, 3);
      ctx.fillRect(10, 10, 3, 3);
      for (let i = 0; i < 8; i++) ctx.fillRect(4 + i, 5 + i, 2, 2);
    });
    set('gunpowder', (ctx) => drawDust(ctx, '#4f5254', '#8f9396'));

    // Food
    set('apple', (ctx) => {
      ctx.fillStyle = '#613c1a';
      ctx.fillRect(7, 2, 2, 3);
      ctx.fillStyle = '#47942d';
      ctx.fillRect(9, 2, 3, 2);
      ctx.fillStyle = '#d12626';
      ctx.fillRect(3, 5, 10, 8);
      ctx.fillRect(4, 4, 8, 10);
      ctx.fillStyle = '#ff6b6b';
      ctx.fillRect(5, 6, 2, 3);
    });
    set('sweet_berries', (ctx) => {
      ctx.fillStyle = '#398026';
      ctx.fillRect(6, 2, 4, 3);
      ctx.fillRect(4, 4, 8, 2);
      ctx.fillStyle = '#bd192f';
      ctx.fillRect(3, 6, 5, 5);
      ctx.fillRect(8, 7, 5, 5);
      ctx.fillRect(5, 9, 5, 5);
      ctx.fillStyle = '#ff6e82';
      ctx.fillRect(4, 7, 2, 2);
      ctx.fillRect(9, 8, 2, 2);
      ctx.fillRect(6, 10, 2, 2);
    });
    set('carrot', (ctx) => {
      ctx.fillStyle = '#3f992b';
      ctx.fillRect(10, 2, 4, 3);
      ctx.fillRect(11, 4, 3, 3);
      ctx.fillStyle = '#eb6e15';
      for (let i = 0; i < 8; i++) {
        ctx.fillRect(3 + i, 12 - i, Math.max(2, Math.floor(i * 0.55) + 1), Math.max(2, Math.floor(i * 0.55) + 1));
      }
      ctx.fillStyle = '#ffa640';
      ctx.fillRect(8, 5, 3, 2);
      ctx.fillRect(6, 7, 2, 2);
    });
    set('potato', (ctx) => {
      ctx.fillStyle = '#a87d43';
      ctx.fillRect(3, 5, 10, 7);
      ctx.fillRect(4, 4, 8, 9);
      ctx.fillStyle = '#cfa05d';
      ctx.fillRect(4, 5, 8, 6);
      ctx.fillStyle = '#edd093';
      ctx.fillRect(5, 6, 4, 2);
      ctx.fillStyle = '#7a5729';
      ctx.fillRect(9, 8, 2, 2);
    });
    set('baked_potato', (ctx) => {
      ctx.fillStyle = '#7d4d20';
      ctx.fillRect(3, 5, 10, 7);
      ctx.fillRect(4, 4, 8, 9);
      ctx.fillStyle = '#ab6d30';
      ctx.fillRect(4, 5, 8, 6);
      ctx.fillStyle = '#ffe580';
      ctx.fillRect(5, 6, 5, 3);
      ctx.fillStyle = '#fff9cc';
      ctx.fillRect(6, 7, 3, 1);
    });
    set('melon_slice', (ctx) => {
      ctx.fillStyle = '#2d7a22';
      ctx.fillRect(3, 10, 10, 3);
      ctx.fillStyle = '#a8e36d';
      ctx.fillRect(4, 9, 8, 2);
      ctx.fillStyle = '#e83c48';
      ctx.fillRect(4, 6, 8, 4);
      ctx.fillRect(6, 4, 4, 3);
      ctx.fillStyle = '#1f1918';
      ctx.fillRect(6, 7, 1, 1);
      ctx.fillRect(9, 7, 1, 1);
      ctx.fillRect(7, 5, 1, 1);
    });
    set('bread', (ctx) => {
      ctx.fillStyle = '#9e6821';
      ctx.fillRect(2, 6, 12, 6);
      ctx.fillStyle = '#d6993e';
      ctx.fillRect(3, 5, 10, 5);
      ctx.fillStyle = '#edc16d';
      ctx.fillRect(4, 5, 8, 2);
      ctx.fillStyle = '#754810';
      ctx.fillRect(5, 6, 2, 2);
      ctx.fillRect(9, 6, 2, 2);
    });
    const drawMeat = (id: string, body: string, hi: string, bone: string) =>
      set(id, (ctx) => {
        ctx.fillStyle = body;
        ctx.fillRect(3, 5, 10, 7);
        ctx.fillRect(4, 4, 8, 9);
        ctx.fillStyle = hi;
        ctx.fillRect(5, 6, 5, 3);
        ctx.fillStyle = bone;
        ctx.fillRect(9, 8, 3, 2);
      });
    drawMeat('raw_beef', '#bd2b2b', '#e66363', '#f2e8e8');
    drawMeat('cooked_beef', '#5e3319', '#8a502c', '#d1aa88');
    drawMeat('raw_pork', '#e88b8b', '#f7b5b5', '#ffdcdc');
    drawMeat('cooked_pork', '#8f5932', '#bd8053', '#e8c4a0');
    drawMeat('raw_chicken', '#ebbfa7', '#ffdcc9', '#ffffff');
    drawMeat('cooked_chicken', '#a86728', '#d48d44', '#f0dec9');
    drawMeat('rotten_flesh', '#5f7333', '#8c533e', '#a39d82');

    // Bow & Arrow
    set('bow', (ctx) => {
      ctx.fillStyle = '#7a4d22';
      ctx.fillRect(10, 2, 2, 3);
      ctx.fillRect(11, 5, 2, 6);
      ctx.fillRect(10, 11, 2, 3);
      ctx.fillRect(8, 2, 2, 2);
      ctx.fillRect(8, 12, 2, 2);
      ctx.fillStyle = '#dedede';
      ctx.fillRect(7, 3, 1, 10);
    });
    set('arrow', (ctx) => {
      ctx.fillStyle = '#7c552d';
      for (let i = 0; i < 9; i++) ctx.fillRect(3 + i, 12 - i, 1, 1);
      ctx.fillStyle = '#a8aeb5';
      ctx.fillRect(10, 2, 4, 2);
      ctx.fillRect(12, 2, 2, 4);
      ctx.fillStyle = '#f5f5f5';
      ctx.fillRect(2, 11, 3, 3);
    });

    // Tools by tier
    const tiers: { id: string; base: string; hi: string; dark: string }[] = [
      { id: 'wood', base: '#a3713a', hi: '#c99357', dark: '#5e3c18' },
      { id: 'stone', base: '#8c8d91', hi: '#babbc0', dark: '#4d4e52' },
      { id: 'iron', base: '#d4d8dc', hi: '#ffffff', dark: '#757a80' },
      { id: 'gold', base: '#f5c52b', hi: '#fff494', dark: '#9c6e0e' },
      { id: 'diamond', base: '#28d7e0', hi: '#b5fdff', dark: '#0e7880' },
    ];
    for (const t of tiers) {
      set(`${t.id}_pickaxe`, drawTool('pickaxe', t.base, t.hi, t.dark));
      set(`${t.id}_axe`, drawTool('axe', t.base, t.hi, t.dark));
      set(`${t.id}_shovel`, drawTool('shovel', t.base, t.hi, t.dark));
      set(`${t.id}_hoe`, drawTool('hoe', t.base, t.hi, t.dark));
      set(`${t.id}_sword`, drawTool('sword', t.base, t.hi, t.dark));
    }

    // Utility items & new basic recipes
    set('paper', (ctx) => {
      ctx.fillStyle = '#dedad0';
      ctx.fillRect(3, 4, 10, 9);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(4, 3, 9, 9);
      ctx.fillStyle = '#c4bfb3';
      ctx.fillRect(5, 6, 6, 1);
      ctx.fillRect(5, 8, 5, 1);
    });
    set('book', (ctx) => {
      ctx.fillStyle = '#733b19';
      ctx.fillRect(3, 3, 10, 11);
      ctx.fillStyle = '#995328';
      ctx.fillRect(4, 2, 9, 10);
      ctx.fillStyle = '#f2ede4';
      ctx.fillRect(5, 11, 8, 2);
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(4, 2, 1, 10);
    });
    set('bone_meal', (ctx) => drawDust(ctx, '#e8e4da', '#ffffff'));
    set('melon_seeds', (ctx) => {
      ctx.fillStyle = '#241a10';
      ctx.fillRect(4, 6, 2, 3);
      ctx.fillRect(8, 4, 2, 3);
      ctx.fillRect(10, 9, 2, 3);
      ctx.fillRect(5, 11, 2, 2);
      ctx.fillStyle = '#52402b';
      ctx.fillRect(4, 6, 1, 2);
      ctx.fillRect(8, 4, 1, 2);
      ctx.fillRect(10, 9, 1, 2);
    });
    set('golden_apple', (ctx) => {
      ctx.fillStyle = '#6b4723';
      ctx.fillRect(7, 2, 2, 3);
      ctx.fillStyle = '#b57f09';
      ctx.fillRect(3, 5, 10, 8);
      ctx.fillRect(4, 4, 8, 10);
      ctx.fillStyle = '#f5c52b';
      ctx.fillRect(4, 5, 8, 7);
      ctx.fillStyle = '#fff59c';
      ctx.fillRect(5, 6, 2, 3);
    });
    set('shears', (ctx) => {
      ctx.fillStyle = '#a3a8ad';
      ctx.fillRect(3, 9, 4, 4);
      ctx.fillRect(9, 9, 4, 4);
      ctx.fillStyle = '#d6d9db';
      ctx.fillRect(4, 5, 3, 5);
      ctx.fillRect(9, 5, 3, 5);
      ctx.fillRect(6, 3, 4, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, 4, 2, 1);
    });
    set('bucket', (ctx) => {
      ctx.fillStyle = '#6e7378';
      ctx.fillRect(3, 4, 10, 9);
      ctx.fillRect(4, 13, 8, 2);
      ctx.fillStyle = '#cfd4d8';
      ctx.fillRect(4, 5, 8, 8);
      ctx.fillStyle = '#2b2d30';
      ctx.fillRect(4, 5, 8, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(5, 7, 2, 5);
    });
    set('milk_bucket', (ctx) => {
      ctx.fillStyle = '#6e7378';
      ctx.fillRect(3, 4, 10, 9);
      ctx.fillRect(4, 13, 8, 2);
      ctx.fillStyle = '#cfd4d8';
      ctx.fillRect(4, 5, 8, 8);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(4, 5, 8, 3);
      ctx.fillRect(5, 8, 2, 4);
    });
    set('compass', (ctx) => {
      ctx.fillStyle = '#5c6166';
      ctx.fillRect(3, 4, 10, 8);
      ctx.fillRect(4, 3, 8, 10);
      ctx.fillStyle = '#d8dce0';
      ctx.fillRect(4, 4, 8, 8);
      ctx.fillStyle = '#1f2224';
      ctx.fillRect(5, 5, 6, 6);
      ctx.fillStyle = '#e02828';
      ctx.fillRect(7, 5, 2, 3);
      ctx.fillStyle = '#f2ede4';
      ctx.fillRect(7, 8, 2, 3);
    });
    set('clock', (ctx) => {
      ctx.fillStyle = '#9c6e0e';
      ctx.fillRect(3, 4, 10, 8);
      ctx.fillRect(4, 3, 8, 10);
      ctx.fillStyle = '#f5c52b';
      ctx.fillRect(4, 4, 8, 8);
      ctx.fillStyle = '#2e64b8';
      ctx.fillRect(5, 5, 6, 3);
      ctx.fillStyle = '#1c1d24';
      ctx.fillRect(5, 8, 6, 3);
      ctx.fillStyle = '#ffdf4d';
      ctx.fillRect(7, 5, 2, 2);
    });
    set('flint', (ctx) => {
      ctx.fillStyle = '#1b1d22';
      ctx.fillRect(4, 5, 8, 8);
      ctx.fillRect(6, 3, 5, 10);
      ctx.fillStyle = '#383c45';
      ctx.fillRect(5, 5, 6, 7);
      ctx.fillRect(7, 4, 3, 8);
      ctx.fillStyle = '#626875';
      ctx.fillRect(7, 4, 2, 4);
      ctx.fillRect(5, 7, 2, 3);
    });
    set('flint_and_steel', (ctx) => {
      // Curved iron striker (C-shape)
      ctx.fillStyle = '#5c626b';
      ctx.fillRect(7, 3, 6, 2);
      ctx.fillRect(11, 5, 2, 6);
      ctx.fillRect(8, 11, 5, 2);
      ctx.fillStyle = '#d8dee6';
      ctx.fillRect(8, 3, 4, 2);
      ctx.fillRect(11, 5, 2, 5);
      ctx.fillRect(9, 11, 3, 1);
      // Dark flint piece on left
      ctx.fillStyle = '#252830';
      ctx.fillRect(3, 6, 4, 6);
      ctx.fillRect(4, 5, 3, 7);
      ctx.fillStyle = '#575d69';
      ctx.fillRect(4, 6, 2, 4);
      // Warm orange spark highlight
      ctx.fillStyle = '#ff8c24';
      ctx.fillRect(7, 7, 2, 2);
      ctx.fillStyle = '#ffe56b';
      ctx.fillRect(7, 7, 1, 1);
    });

    // Armor by tier
    const armors: { id: string; base: string; hi: string; dark: string }[] = [
      { id: 'leather', base: '#9e5c2c', hi: '#c47b43', dark: '#542d12' },
      { id: 'iron', base: '#d4d8dc', hi: '#ffffff', dark: '#70757a' },
      { id: 'gold', base: '#f5c52b', hi: '#fff59c', dark: '#96680a' },
      { id: 'diamond', base: '#28d7e0', hi: '#b0fcff', dark: '#0f737a' },
    ];
    for (const a of armors) {
      set(`${a.id}_helmet`, drawArmor('helmet', a.base, a.hi, a.dark));
      set(`${a.id}_chestplate`, drawArmor('chestplate', a.base, a.hi, a.dark));
      set(`${a.id}_leggings`, drawArmor('leggings', a.base, a.hi, a.dark));
      set(`${a.id}_boots`, drawArmor('boots', a.base, a.hi, a.dark));
    }
  }

  getBlock(id: BlockId): HTMLCanvasElement | undefined {
    return this.blocks.get(id);
  }

  getWall(id: WallId): HTMLCanvasElement | undefined {
    return this.walls.get(id);
  }

  getItemCanvas(itemId: string, blockId?: BlockId): HTMLCanvasElement | undefined {
    const custom = this.items.get(itemId);
    if (custom) return custom;
    if (blockId !== undefined) return this.blocks.get(blockId);
    return undefined;
  }
}

export const textures = new TextureAtlas();
