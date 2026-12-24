import {
  doesBlockWeather,
  getWeatherWindVector,
  isPointExposedToWeather,
  stepWeatherDropSubsteps,
} from './rules';
import { BlockId, WeatherType } from './types';

interface PooledWeatherDrop {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  size: number;
  layer: number; // 0 = far soft haze, 1 = mid crisp shaft, 2 = near bright streak
  phase: number;
  isSnow: boolean;
}

interface PooledWeatherSplash {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  kind: 'drop' | 'ripple' | 'snow';
}

const DROP_POOL_SIZE = 320;
const SPLASH_POOL_SIZE = 220;

/**
 * Zero-allocation object-pooled weather system strictly scoped to the active camera viewport.
 * - Multi-depth parallax rain streaks (far haze / mid crisp shafts / foreground highlights).
 * - Expanding elliptical water ripples + crisp crown splash droplets on exposed outer surfaces.
 * - Uses sub-stepped raycasting along wind velocity so drops never tunnel through thin roofs or corners.
 * - Strictly checks dedicated blocksWeather flag (separate from solid) so ZERO drops enter houses.
 */
export class WeatherParticleSystem {
  private drops: PooledWeatherDrop[];
  private splashes: PooledWeatherSplash[];
  private dropCursor = 0;
  private splashCursor = 0;
  private lastWeather: WeatherType = 'clear';

  constructor() {
    this.drops = Array.from({ length: DROP_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      len: 0.6,
      size: 1.5,
      layer: 1,
      phase: 0,
      isSnow: false,
    }));
    this.splashes = Array.from({ length: SPLASH_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 0.3,
      size: 2,
      kind: 'drop',
    }));
  }

  clear() {
    for (let i = 0; i < this.drops.length; i++) this.drops[i].active = false;
    for (let i = 0; i < this.splashes.length; i++) this.splashes[i].active = false;
  }

  private allocDrop(): PooledWeatherDrop | null {
    for (let i = 0; i < this.drops.length; i++) {
      const idx = (this.dropCursor + i) % this.drops.length;
      if (!this.drops[idx].active) {
        this.dropCursor = (idx + 1) % this.drops.length;
        return this.drops[idx];
      }
    }
    return null;
  }

  private allocSplash(): PooledWeatherSplash | null {
    for (let i = 0; i < this.splashes.length; i++) {
      const idx = (this.splashCursor + i) % this.splashes.length;
      if (!this.splashes[idx].active) {
        this.splashCursor = (idx + 1) % this.splashes.length;
        return this.splashes[idx];
      }
    }
    return null;
  }

  private spawnImpact(
    x: number,
    y: number,
    isSnow: boolean,
    windVx: number,
    hitBlock: BlockId = BlockId.AIR
  ) {
    if (isSnow) {
      const s = this.allocSplash();
      if (!s) return;
      s.active = true;
      s.x = x + (Math.random() - 0.5) * 0.22;
      s.y = y - 0.03;
      s.vx = (Math.random() - 0.5) * 0.7 + windVx * 0.08;
      s.vy = -0.35 - Math.random() * 0.45;
      s.life = 0.55 + Math.random() * 0.35;
      s.maxLife = s.life;
      s.size = 2.6 + Math.random() * 2.1;
      s.kind = 'snow';
      return;
    }

    // Expanding surface ripple ring (crisper & wider on water!)
    const ring = this.allocSplash();
    if (ring) {
      ring.active = true;
      ring.x = x;
      ring.y = y - 0.02;
      ring.vx = 0;
      ring.vy = 0;
      ring.life = hitBlock === BlockId.WATER ? 0.38 : 0.24;
      ring.maxLife = ring.life;
      ring.size = hitBlock === BlockId.WATER ? 11 : 7;
      ring.kind = 'ripple';
    }

    // Crown splash droplets bursting outward
    const count = hitBlock === BlockId.WATER ? 2 : 3;
    for (let i = 0; i < count; i++) {
      const s = this.allocSplash();
      if (!s) return;
      s.active = true;
      s.x = x + (Math.random() - 0.5) * 0.16;
      s.y = y - 0.04;
      const side = i === 0 ? -1 : i === 1 ? 1 : (Math.random() - 0.5) * 0.6;
      s.vx = side * (0.7 + Math.random() * 1.15) + windVx * 0.05;
      s.vy = -1.75 - Math.random() * 1.65;
      s.life = 0.18 + Math.random() * 0.14;
      s.maxLife = s.life;
      s.size = 1.6 + Math.random() * 1.1;
      s.kind = 'drop';
    }
  }

  update(input: {
    weather: WeatherType;
    dt: number;
    elapsed: number;
    camMinX: number;
    camMaxX: number;
    camMinY: number;
    camMaxY: number;
    shelterFactor: number;
    getBlock: (tx: number, ty: number) => BlockId;
  }) {
    const dt = Math.max(0, Math.min(0.05, input.dt));
    const { weather, elapsed, camMinX, camMaxX, camMinY, camMaxY, getBlock } = input;

    if (weather !== this.lastWeather) {
      if (weather === 'clear') this.clear();
      this.lastWeather = weather;
    }

    const activeWeather = weather === 'rain' || weather === 'thunder' || weather === 'snow';
    const isSnow = weather === 'snow';
    const wind = getWeatherWindVector(weather, elapsed);

    const pad = 5;
    const minX = camMinX - pad;
    const maxX = camMaxX + pad;
    const minY = camMinY - 6;
    const maxY = camMaxY + 2;

    // 1. Update active drops strictly within camera window
    let activeCount = 0;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      if (!d.active) continue;

      if (d.x < minX - 2 || d.x > maxX + 2 || d.y > maxY + 2 || d.y < minY - 6 || !activeWeather) {
        d.active = false;
        continue;
      }

      const layerParallax = d.layer === 0 ? 0.72 : d.layer === 1 ? 1.0 : 1.24;
      const wobble = d.isSnow ? Math.sin(elapsed * 2.2 + d.phase) * 1.45 : 0;
      const vx = wind.vx * layerParallax + wobble;
      const vy = d.vy;

      const res = stepWeatherDropSubsteps({
        x: d.x,
        y: d.y,
        vx,
        vy,
        dt,
        maxSubstepDist: 0.3,
        getBlock,
      });

      if (res.hit) {
        d.active = false;
        this.spawnImpact(res.hitX, res.hitY, d.isSnow, wind.vx, res.hitBlock);
        continue;
      }

      d.x = res.x;
      d.y = res.y;
      d.vx = vx;
      activeCount++;
    }

    // 2. Spawn lush multi-depth camera-space drops ONLY in exposed sky columns
    if (activeWeather) {
      const targetDrops = weather === 'thunder' ? 255 : weather === 'rain' ? 195 : 130;
      const spawnCap = Math.min(targetDrops - activeCount, weather === 'thunder' ? 46 : 32);
      const spanX = Math.max(8, maxX - minX + Math.abs(wind.vx) * 0.65);
      const startXOffset = wind.vx < 0 ? 0 : -Math.abs(wind.vx) * 0.65;

      for (let s = 0; s < spawnCap; s++) {
        const d = this.allocDrop();
        if (!d) break;
        const sx = minX + startXOffset + Math.random() * spanX;
        const sy = camMinY - 0.5 - Math.random() * 4.5;

        if (doesBlockWeather(getBlock(Math.floor(sx), Math.floor(sy)))) continue;

        const exposed = isPointExposedToWeather({
          x: sx,
          y: sy,
          windVx: wind.vx,
          windVy: wind.vy,
          maxDist: 28,
          stepSize: 0.4,
          getBlock,
        }).exposed;
        if (!exposed) continue;

        const rLayer = Math.random();
        const layer = rLayer < 0.36 ? 0 : rLayer < 0.8 ? 1 : 2;
        const speedMul = layer === 0 ? 0.78 : layer === 1 ? 1.0 : 1.28;

        d.active = true;
        d.x = sx;
        d.y = sy;
        d.layer = layer;
        d.isSnow = isSnow;
        d.phase = Math.random() * Math.PI * 2;
        d.vx = wind.vx * speedMul;
        d.vy = isSnow
          ? wind.vy * (0.68 + Math.random() * 0.5) * speedMul
          : wind.vy * (0.88 + Math.random() * 0.25) * speedMul;
        d.len = isSnow
          ? 0
          : weather === 'thunder'
            ? (layer === 2 ? 1.05 : layer === 1 ? 0.78 : 0.52)
            : layer === 2
              ? 0.86
              : layer === 1
                ? 0.62
                : 0.42;
        d.size = isSnow
          ? layer === 2
            ? 3.8
            : layer === 1
              ? 2.8
              : 2.0
          : layer === 2
            ? 2.0
            : layer === 1
              ? 1.45
              : 1.0;
      }

      // 3. Seed crisp outer-surface ripples/splashes/snowPuffs on exposed roofs, leaves, ground & water
      const roofPuffs = weather === 'thunder' ? 6 : weather === 'rain' ? 4 : 2;
      for (let r = 0; r < roofPuffs; r++) {
        const tx = Math.floor(camMinX + Math.random() * Math.max(1, camMaxX - camMinX));
        const y0 = Math.max(1, Math.floor(camMinY));
        const y1 = Math.floor(camMaxY);
        for (let ty = y0; ty <= y1; ty++) {
          const blk = getBlock(tx, ty);
          if (doesBlockWeather(blk) || blk === BlockId.WATER) {
            if (
              isPointExposedToWeather({
                x: tx + 0.5,
                y: ty - 0.15,
                windVx: wind.vx,
                windVy: wind.vy,
                maxDist: 26,
                stepSize: 0.4,
                getBlock,
              }).exposed
            ) {
              this.spawnImpact(tx + Math.random(), ty + 0.02, isSnow, wind.vx, blk);
            }
            break;
          }
        }
      }
    }

    // 4. Update pooled splash, ripple & snowPuff particles
    for (let i = 0; i < this.splashes.length; i++) {
      const s = this.splashes[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        continue;
      }
      if (s.kind === 'ripple') continue;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.kind === 'snow') {
        s.vx *= Math.max(0, 1 - dt * 2.5);
        s.vy += 1.5 * dt;
      } else {
        s.vy += 11.8 * dt;
      }
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    ox: number,
    oy: number,
    ts: number,
    weather: WeatherType,
    elapsed: number,
    getBlock: (tx: number, ty: number) => BlockId
  ) {
    const isRain = weather === 'rain' || weather === 'thunder';
    const isSnow = weather === 'snow';
    const wind = getWeatherWindVector(weather, elapsed);

    if (isRain) {
      // Draw 3 clean depth-layered passes (single stroke per pass for maximum smoothness!)
      const styles = [
        {
          color: weather === 'thunder' ? 'rgba(165, 204, 244, 0.28)' : 'rgba(158, 202, 245, 0.24)',
          width: 1.0,
        },
        {
          color: weather === 'thunder' ? 'rgba(196, 228, 255, 0.56)' : 'rgba(182, 220, 255, 0.48)',
          width: weather === 'thunder' ? 1.65 : 1.4,
        },
        {
          color: weather === 'thunder' ? 'rgba(232, 246, 255, 0.78)' : 'rgba(224, 243, 255, 0.7)',
          width: weather === 'thunder' ? 2.2 : 1.9,
        },
      ];

      ctx.save();
      ctx.lineCap = 'round';
      for (let layer = 0; layer < 3; layer++) {
        ctx.strokeStyle = styles[layer].color;
        ctx.lineWidth = styles[layer].width;
        ctx.beginPath();
        for (let i = 0; i < this.drops.length; i++) {
          const d = this.drops[i];
          if (!d.active || d.isSnow || d.layer !== layer) continue;
          // Strict interior guard: NEVER draw a rain streak inside a weather-blocking block
          if (doesBlockWeather(getBlock(Math.floor(d.x), Math.floor(d.y)))) continue;
          const speedLen = Math.max(0.01, Math.hypot(d.vx, d.vy));
          const dx = (d.vx / speedLen) * d.len * ts;
          const dy = (d.vy / speedLen) * d.len * ts;
          const sx = ox + d.x * ts;
          const sy = oy + d.y * ts;
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx - dx, sy - dy);
        }
        ctx.stroke();
      }
      ctx.restore();
    } else if (isSnow) {
      ctx.save();
      for (let i = 0; i < this.drops.length; i++) {
        const d = this.drops[i];
        if (!d.active || !d.isSnow) continue;
        if (doesBlockWeather(getBlock(Math.floor(d.x), Math.floor(d.y)))) continue;
        const sx = ox + d.x * ts;
        const sy = oy + d.y * ts;
        const alpha = d.layer === 0 ? 0.52 : d.layer === 1 ? 0.78 : 0.94;
        const half = d.size * 0.5;
        ctx.fillStyle = `rgba(246, 251, 255, ${alpha})`;
        ctx.fillRect(sx - half, sy - half, d.size, d.size);
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.65})`;
        ctx.fillRect(sx - half - 1, sy - 0.5, d.size + 2, 1);
      }
      ctx.restore();
    }

    // Outer-surface ripples, crown splash droplets & snowPuff particles
    ctx.save();
    for (let i = 0; i < this.splashes.length; i++) {
      const s = this.splashes[i];
      if (!s.active) continue;
      const t = 1 - Math.max(0, s.life / s.maxLife);
      const alpha = Math.max(0, 1 - t);
      const sx = ox + s.x * ts;
      const sy = oy + s.y * ts;
      if (s.kind === 'ripple') {
        const rw = (2.5 + t * s.size);
        const rh = Math.max(1.2, rw * 0.28);
        ctx.strokeStyle = `rgba(218, 242, 255, ${(alpha * 0.76).toFixed(2)})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.ellipse(sx, sy, rw, rh, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (s.kind === 'snow') {
        ctx.fillStyle = `rgba(248, 252, 255, ${(alpha * 0.85).toFixed(2)})`;
        ctx.fillRect(sx - s.size * 0.5, sy - s.size * 0.5, s.size, s.size * 0.7);
      } else {
        ctx.fillStyle = `rgba(220, 243, 255, ${(alpha * 0.92).toFixed(2)})`;
        ctx.fillRect(sx - s.size * 0.5, sy - s.size * 0.5, s.size, s.size * 1.15);
      }
    }
    ctx.restore();

    void wind;
  }
}
