import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Backpack,
  Pause,
  Save,
  Sun,
  Moon,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CloudRain,
  CloudLightning,
  Snowflake,
  Sword,
  Maximize2,
  Minimize2,
  ArrowDownToLine,
  Users,
} from 'lucide-react';
import { ITEM_DEFS } from '../game/data';
import {
  getEffectiveTouchButtonPositions,
  hasCustomButtonPositions,
  BIOME_LABELS,
  SEASON_LABELS,
  WEATHER_LABELS,
} from '../game/rules';
import { HudSnapshot, TouchButtonId } from '../game/types';
import { ItemIcon } from './ItemIcon';

interface HudProps {
  snap: HudSnapshot;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onSelectSlot: (idx: number) => void;
  onOpenInventory: () => void;
  onOpenMaps: () => void;
  onOpenRoom: () => void;
  onTogglePause: () => void;
  onMountMinimap: (canvas: HTMLCanvasElement | null) => void;
  onTouch: (control: 'left' | 'right' | 'jump' | 'attack' | 'crawl', active: boolean) => void;
}

type HoldControl = 'left' | 'right' | 'attack' | 'jump';

export function Hud({
  snap,
  isFullscreen,
  onToggleFullscreen,
  onSelectSlot,
  onOpenInventory,
  onOpenMaps,
  onOpenRoom,
  onTogglePause,
  onMountMinimap,
  onTouch,
}: HudProps) {
  const miniRef = useRef<HTMLCanvasElement | null>(null);
  const activePointersRef = useRef<Map<number, HoldControl>>(new Map());
  const activeStateRef = useRef<Record<HoldControl, boolean>>({
    left: false,
    right: false,
    attack: false,
    jump: false,
  });
  const [activeMoveDir, setActiveMoveDir] = useState<'left' | 'right' | null>(null);
  const [attackPressed, setAttackPressed] = useState(false);
  const [jumpPressed, setJumpPressed] = useState(false);

  const vibrateLight = useCallback(() => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(8);
      }
    } catch {
      // ignore unsupported vibration API
    }
  }, []);

  const onTouchRef = useRef(onTouch);
  onTouchRef.current = onTouch;

  const syncHeldControls = useCallback(() => {
    const next: Record<HoldControl, boolean> = {
      left: false,
      right: false,
      attack: false,
      jump: false,
    };
    for (const ctrl of activePointersRef.current.values()) {
      next[ctrl] = true;
    }
    const prev = activeStateRef.current;
    for (const key of ['left', 'right', 'attack', 'jump'] as const) {
      if (prev[key] !== next[key]) {
        onTouchRef.current(key, next[key]);
      }
    }
    activeStateRef.current = next;
    setActiveMoveDir(next.left && !next.right ? 'left' : next.right && !next.left ? 'right' : next.left ? 'left' : null);
    setAttackPressed(next.attack);
    setJumpPressed(next.jump);
  }, []);

  const pressControl = useCallback(
    (pointerId: number, ctrl: HoldControl) => {
      if (activePointersRef.current.get(pointerId) !== ctrl) {
        activePointersRef.current.set(pointerId, ctrl);
        vibrateLight();
        syncHeldControls();
      }
    },
    [syncHeldControls, vibrateLight]
  );

  const releasePointer = useCallback(
    (pointerId: number) => {
      if (activePointersRef.current.delete(pointerId)) {
        syncHeldControls();
      }
    },
    [syncHeldControls]
  );

  useEffect(() => {
    onMountMinimap(miniRef.current);
    return () => {
      onMountMinimap(null);
    };
  }, [onMountMinimap]);

  useEffect(() => {
    const onGlobalPointerUp = (e: PointerEvent) => {
      releasePointer(e.pointerId);
    };
    const onGlobalPointerMove = (e: PointerEvent) => {
      const held = activePointersRef.current.get(e.pointerId);
      if (held !== 'left' && held !== 'right') return;
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-move-dir]');
      const dir = hit?.getAttribute('data-move-dir');
      if (dir === 'left' || dir === 'right') {
        if (dir !== held) {
          activePointersRef.current.set(e.pointerId, dir);
          vibrateLight();
          syncHeldControls();
        }
      }
    };
    const onWindowBlur = () => {
      if (activePointersRef.current.size > 0) {
        activePointersRef.current.clear();
        syncHeldControls();
      }
    };

    window.addEventListener('pointerup', onGlobalPointerUp);
    window.addEventListener('pointercancel', onGlobalPointerUp);
    window.addEventListener('pointermove', onGlobalPointerMove);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('pointerup', onGlobalPointerUp);
      window.removeEventListener('pointercancel', onGlobalPointerUp);
      window.removeEventListener('pointermove', onGlobalPointerMove);
      window.removeEventListener('blur', onWindowBlur);
      activePointersRef.current.clear();
      const release = onTouchRef.current;
      release('left', false);
      release('right', false);
      release('attack', false);
      release('jump', false);
    };
  }, [releasePointer, syncHeldControls, vibrateLight]);

  const hearts = 10;
  const drumsticks = 10;
  const droplets = 10;
  const activeItem = snap.inventory[snap.selectedSlot];
  const activeName = activeItem ? ITEM_DEFS[activeItem.id]?.name : null;
  const ctrl = snap.controlSettings;
  const btnSizeClass =
    ctrl.buttonSize === 'sm'
      ? 'w-12 h-12 min-w-[48px] min-h-[48px]'
      : ctrl.buttonSize === 'lg'
        ? 'w-16 h-16 min-w-[64px] min-h-[64px]'
        : 'w-14 h-14 min-w-[54px] min-h-[54px]';
  const btnOpacityClass =
    ctrl.buttonOpacity === '50'
      ? 'opacity-50'
      : ctrl.buttonOpacity === '75'
        ? 'opacity-75'
        : 'opacity-100';
  const controlsVisClass = ctrl.alwaysShowButtons ? 'flex' : 'touch-controls-auto';
  const iconSizeClass = ctrl.buttonSize === 'lg' ? 'w-7 h-7' : 'w-6 h-6';
  const bottomOffsetClass =
    ctrl.buttonBottomOffset >= 48
      ? 'mb-12'
      : ctrl.buttonBottomOffset >= 32
        ? 'mb-8'
        : ctrl.buttonBottomOffset >= 16
          ? 'mb-4'
          : 'mb-0';
  const topRowReverse = ctrl.utilitySide === 'left';
  const actionsOnLeft = ctrl.actionSide === 'left';
  const usingCustomLayout = hasCustomButtonPositions(ctrl);
  const customPositions = usingCustomLayout ? getEffectiveTouchButtonPositions(ctrl) : null;

  const renderTouchButton = (id: TouchButtonId, customStyle?: React.CSSProperties) => {
    if (id === 'left') {
      return (
        <button
          key="left"
          type="button"
          tabIndex={-1}
          data-touch-btn="left"
          data-move-dir="left"
          aria-label="Đi trái"
          aria-pressed={activeMoveDir === 'left'}
          style={customStyle}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            e.preventDefault();
            pressControl(e.pointerId, 'left');
          }}
          onPointerUp={(e) => releasePointer(e.pointerId)}
          onPointerCancel={(e) => releasePointer(e.pointerId)}
          className={`mc-btn ${btnSizeClass} flex items-center justify-center cursor-pointer pointer-events-auto touch-none select-none transition-transform duration-75 ${
            activeMoveDir === 'left' ? 'scale-95 brightness-125 ring-2 ring-[#ffe88a]' : ''
          }`}
        >
          <ArrowLeft className={iconSizeClass} />
        </button>
      );
    }
    if (id === 'right') {
      return (
        <button
          key="right"
          type="button"
          tabIndex={-1}
          data-touch-btn="right"
          data-move-dir="right"
          aria-label="Đi phải"
          aria-pressed={activeMoveDir === 'right'}
          style={customStyle}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            e.preventDefault();
            pressControl(e.pointerId, 'right');
          }}
          onPointerUp={(e) => releasePointer(e.pointerId)}
          onPointerCancel={(e) => releasePointer(e.pointerId)}
          className={`mc-btn ${btnSizeClass} flex items-center justify-center cursor-pointer pointer-events-auto touch-none select-none transition-transform duration-75 ${
            activeMoveDir === 'right' ? 'scale-95 brightness-125 ring-2 ring-[#ffe88a]' : ''
          }`}
        >
          <ArrowRight className={iconSizeClass} />
        </button>
      );
    }
    if (id === 'crawl') {
      return (
        <button
          key="crawl"
          type="button"
          tabIndex={-1}
          data-touch-btn="crawl"
          aria-label={snap.isCrawling ? 'Đứng dậy (C)' : 'Nằm bò (C)'}
          aria-pressed={snap.isCrawling}
          title={snap.isCrawling ? 'Đứng dậy (C)' : 'Nằm bò (C)'}
          style={customStyle}
          onContextMenu={(e) => e.preventDefault()}
          onClick={(e) => {
            e.currentTarget.blur();
            vibrateLight();
            onTouch('crawl', !snap.isCrawling);
          }}
          className={`mc-btn ${btnSizeClass} flex flex-col items-center justify-center gap-0.5 cursor-pointer pointer-events-auto touch-none select-none transition-transform duration-75 ${
            snap.isCrawling
              ? 'bg-[#3b6e8c] ring-2 ring-[#8be6ff] scale-95 brightness-115'
              : 'active:scale-95'
          }`}
        >
          <ArrowDownToLine className="w-4 h-4 sm:w-5 sm:h-5" />
          <span className="text-[9px] font-bold leading-none">{snap.isCrawling ? 'Đứng' : 'Bò'}</span>
        </button>
      );
    }
    if (id === 'attack') {
      return (
        <button
          key="attack"
          type="button"
          tabIndex={-1}
          data-touch-btn="attack"
          aria-label="Đánh"
          aria-pressed={attackPressed}
          style={customStyle}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            e.preventDefault();
            pressControl(e.pointerId, 'attack');
          }}
          onPointerUp={(e) => releasePointer(e.pointerId)}
          onPointerCancel={(e) => releasePointer(e.pointerId)}
          className={`mc-btn ${btnSizeClass} flex items-center justify-center bg-[#a83228] cursor-pointer pointer-events-auto touch-none select-none transition-transform duration-75 ${
            attackPressed ? 'scale-95 brightness-125 ring-2 ring-[#ffe88a]' : 'active:scale-95'
          }`}
        >
          <Sword className={iconSizeClass} />
        </button>
      );
    }
    if (id === 'inventory') {
      return (
        <button
          key="inventory"
          type="button"
          tabIndex={-1}
          data-touch-btn="inventory"
          aria-label="Balo"
          style={customStyle}
          onContextMenu={(e) => e.preventDefault()}
          onClick={(e) => {
            e.currentTarget.blur();
            vibrateLight();
            onOpenInventory();
          }}
          className={`mc-btn ${btnSizeClass} flex items-center justify-center cursor-pointer pointer-events-auto touch-none select-none transition-transform duration-75 active:scale-95`}
        >
          <Backpack className={iconSizeClass} />
        </button>
      );
    }
    return (
      <button
        key="jump"
        type="button"
        tabIndex={-1}
        data-touch-btn="jump"
        aria-label="Nhảy"
        aria-pressed={jumpPressed}
        style={customStyle}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          e.preventDefault();
          pressControl(e.pointerId, 'jump');
        }}
        onPointerUp={(e) => releasePointer(e.pointerId)}
        onPointerCancel={(e) => releasePointer(e.pointerId)}
        className={`mc-btn-green ${btnSizeClass} flex items-center justify-center cursor-pointer pointer-events-auto touch-none select-none transition-transform duration-75 ${
          jumpPressed ? 'scale-95 brightness-125 ring-2 ring-[#fff5b8]' : 'active:scale-95'
        }`}
      >
        <ArrowUp className={iconSizeClass} />
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-10 flex flex-col justify-between hud-safe-pad pointer-events-none">
      {/* Top Row: Vital cluster & Utility + Minimap (customizable left/right) */}
      <div
        className={`flex items-start justify-between gap-2 sm:gap-4 ${
          topRowReverse ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        {/* Vitals: Health, Hunger, Thirst, Armor, Oxygen, Day/Time */}
        <div className={`flex flex-col gap-1 ${topRowReverse ? 'items-end' : 'items-start'}`}>
          {snap.mode === 'survival' ? (
            <>
              {/* Health hearts */}
              <div
                className="flex items-center gap-0.5"
                aria-label={`Máu ${snap.hp}/${snap.maxHp}`}
              >
                {Array.from({ length: hearts }).map((_, i) => {
                  const full = snap.hp >= (i + 1) * 2;
                  const half = !full && snap.hp === i * 2 + 1;
                  return (
                    <svg key={i} viewBox="0 0 12 12" className="w-5 h-5 drop-shadow-[1px_1px_0_#1a1410]" aria-hidden="true">
                      <path d="M2 2h3v1h2V2h3v1h1v4h-1v1H9v1H8v1H7v1H5v-1H4V9H3V8H2V7H1V3h1V2z" fill="#1b1411" />
                      <path
                        d="M2 3h3v1h2V3h3v4H9v1H8v1H7v1H5V9H4V8H3V7H2V3z"
                        fill={full ? '#d92727' : half ? '#822222' : '#3a3430'}
                      />
                      {half && <path d="M2 3h3v1h1v5H5V8H4V7H3V6H2V3z" fill="#d92727" />}
                      {(full || half) && <rect x="3" y="4" width="2" height="1" fill="#ff9494" />}
                    </svg>
                  );
                })}
                <span className="ml-1.5 text-sm font-display font-bold hud-text-shadow tabular-nums text-[#faf4e8]">
                  {snap.hp}
                </span>
              </div>

              {/* Hunger drumsticks */}
              <div className="flex items-center gap-0.5" aria-label={`Đói ${snap.hunger}/${snap.maxHunger}`}>
                {Array.from({ length: drumsticks }).map((_, i) => {
                  const full = snap.hunger >= (i + 1) * 2;
                  const half = !full && snap.hunger === i * 2 + 1;
                  return (
                    <svg key={i} viewBox="0 0 12 12" className="w-4 h-4 drop-shadow-[1px_1px_0_#1a1410]" aria-hidden="true">
                      <path d="M4 2h5v4H8v1H6v1H5v1H3v1H2V8h1V7h1V5h0V2z" fill="#1b1411" />
                      <path d="M5 3h3v3H7v1H5V3z" fill={full ? '#c47431' : half ? '#7d4a1f' : '#3a3430'} />
                      <rect x="2" y="8" width="2" height="2" fill={full || half ? '#e8e0cf' : '#524b46'} />
                    </svg>
                  );
                })}
              </div>

              {/* Thirst droplets */}
              <div className="flex items-center gap-0.5" aria-label={`Khát ${snap.thirst}/${snap.maxThirst}`}>
                {Array.from({ length: droplets }).map((_, i) => {
                  const full = snap.thirst >= (i + 1) * 2;
                  const half = !full && snap.thirst === i * 2 + 1;
                  return (
                    <svg key={i} viewBox="0 0 12 12" className="w-4 h-4 drop-shadow-[1px_1px_0_#11202e]" aria-hidden="true">
                      <path d="M5 1h2v2h1v2h1v4H8v1H4V9H3V5h1V3h1V1z" fill="#121c26" />
                      <path
                        d="M5 2h2v2h1v4H7v1H5V8H4V4h1V2z"
                        fill={full ? '#24a8f0' : half ? '#15628f' : '#323a42'}
                      />
                      {(full || half) && <rect x="5" y="4" width="1" height="2" fill="#a8ebff" />}
                    </svg>
                  );
                })}
                <span className="ml-1.5 text-[11px] font-display font-bold text-[#a6e6ff] hud-text-shadow tabular-nums">
                  {snap.thirst}
                </span>
              </div>

              {/* Armor, Sprint & Oxygen compact row */}
              <div className="flex items-center gap-3 text-xs font-semibold text-[#f5efe2] hud-text-shadow tabular-nums">
                {snap.defense > 0 && <span>Giáp {snap.defense}</span>}
                {snap.isSprinting && <span className="text-[#ffe27a]">Chạy nhanh</span>}
                {snap.oxygen < snap.maxOxygen && (
                  <span className="text-[#78dcff]">Oxy {snap.oxygen}/{snap.maxOxygen}</span>
                )}
              </div>
            </>
          ) : (
            <div className="text-sm font-display font-bold text-[#ffd966] hud-text-shadow">
              {snap.isFlying ? 'Chế độ Sáng tạo · Đang bay (Shift/S xuống)' : 'Chế độ Sáng tạo (2× Space để bay)'}
            </div>
          )}

          {/* Day / Season / Weather readout */}
          <div className="flex items-center flex-wrap gap-1.5 text-xs sm:text-sm font-display font-semibold text-[#faf5e8] hud-text-shadow tabular-nums">
            {snap.weather === 'thunder' ? (
              <CloudLightning className="w-4 h-4 text-[#ffe366]" aria-hidden="true" />
            ) : snap.weather === 'rain' ? (
              <CloudRain className="w-4 h-4 text-[#8cc8ff]" aria-hidden="true" />
            ) : snap.weather === 'snow' ? (
              <Snowflake className="w-4 h-4 text-[#e8f5ff]" aria-hidden="true" />
            ) : snap.isNight ? (
              <Moon className="w-4 h-4 text-[#b8ccff]" aria-hidden="true" />
            ) : (
              <Sun className="w-4 h-4 text-[#ffd952]" aria-hidden="true" />
            )}
            <span>Ngày {snap.day}</span>
            <span aria-hidden="true">·</span>
            <span>Mùa {SEASON_LABELS[snap.season]}</span>
            <span aria-hidden="true">·</span>
            <span>{WEATHER_LABELS[snap.weather]}</span>
            <span aria-hidden="true">·</span>
            <span>{snap.dimension === 'nether' ? 'Địa ngục' : BIOME_LABELS[snap.currentBiome] ?? snap.currentBiome}</span>
            <span aria-hidden="true">·</span>
            <span>Sâu {Math.max(0, snap.playerTileY - snap.surfaceTileY)}m</span>
          </div>
          {snap.nearestStructure && (
            <div className="text-[11px] font-semibold text-[#ffe27a] hud-text-shadow">
              {snap.nearestStructure}
            </div>
          )}
        </div>

        {/* Compact utility buttons + live Minimap */}
        <div className={`flex flex-col gap-1.5 ${topRowReverse ? 'items-start' : 'items-end'}`}>
          <div className="flex items-center gap-1 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleFullscreen();
              }}
              aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình & ẩn thanh điều hướng'}
              title={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình & ẩn thanh điều hướng'}
              className="mc-btn w-9 h-9 sm:w-10 sm:h-10 landscape-compact-util flex items-center justify-center cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenRoom();
              }}
              aria-label="Phòng chơi cùng bạn bè"
              title={
                snap.room.connected && snap.room.roomCode
                  ? `Phòng ${snap.room.roomCode} (${snap.room.peers.length} người)`
                  : 'Chơi cùng bạn bè'
              }
              className={`relative w-9 h-9 sm:w-10 sm:h-10 landscape-compact-util flex items-center justify-center cursor-pointer ${
                snap.room.connected ? 'mc-btn-green' : 'mc-btn'
              }`}
            >
              <Users className="w-4 h-4" />
              {snap.room.connected && (
                <span className="absolute -bottom-1 -right-1 px-1 min-w-[16px] h-4 bg-[#1d1a16] border border-[#ffd966] text-[9px] font-display font-bold text-[#ffe27a] flex items-center justify-center leading-none">
                  {snap.room.peers.length}
                </span>
              )}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenMaps();
              }}
              aria-label="Lưu và quản lý map"
              title="Lưu & Quản lý map"
              className="mc-btn w-9 h-9 sm:w-10 sm:h-10 landscape-compact-util flex items-center justify-center cursor-pointer"
            >
              <Save className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              aria-label="Tạm dừng (Esc)"
              title="Tạm dừng (Esc)"
              className="mc-btn w-9 h-9 sm:w-10 sm:h-10 landscape-compact-util flex items-center justify-center cursor-pointer"
            >
              <Pause className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>

          {/* Live 2D Terrain Minimap */}
          <div className={`hidden sm:flex flex-col gap-0.5 ${topRowReverse ? 'items-start' : 'items-end'}`}>
            <canvas
              ref={miniRef}
              width={136}
              height={74}
              className="mc-panel-dark pixelated w-[136px] h-[74px] landscape-compact-mini"
              aria-label="Bản đồ nhỏ"
            />
            <span className="text-[10px] sm:text-[11px] font-medium text-[#f2eadc] hud-text-shadow tabular-nums">
              X:{snap.playerTileX} · Làng:{snap.villageTileX}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom area: Toast, Interact prompt, Progress bars, Hotbar & customizable touch controls */}
      <div className="flex flex-col items-center gap-2">
        {snap.toast && (
          <div className="px-3.5 py-1.5 mc-panel-dark text-xs sm:text-sm font-medium text-[#fff4c2] text-center max-w-md">
            {snap.toast}
          </div>
        )}

        {snap.interactHint && !snap.modal && (
          <div className="pointer-events-none text-xs sm:text-sm font-semibold text-[#ffe88a] hud-text-shadow text-center">
            {snap.interactHint}
          </div>
        )}

        {snap.eatProgress > 0 && !snap.modal && (
          <div
            className="px-3 py-1 mc-panel-dark flex items-center gap-2"
            role="progressbar"
            aria-label="Đang ăn thực phẩm"
            aria-valuenow={Math.round(snap.eatProgress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span className="text-[11px] font-bold text-[#ffe680] whitespace-nowrap">Đang ăn...</span>
            <div className="w-24 h-2.5 bg-[#2a231d] border border-[#6e5d48] overflow-hidden">
              <div
                className="h-full bg-[#7be06b]"
                style={{ width: `${Math.min(100, Math.round(snap.eatProgress * 100))}%` }}
              />
            </div>
          </div>
        )}

        {snap.drinkProgress > 0 && snap.eatProgress <= 0 && !snap.modal && (
          <div
            className="px-3 py-1 mc-panel-dark flex items-center gap-2"
            role="progressbar"
            aria-label="Đang uống nước"
            aria-valuenow={Math.round(Math.min(1, snap.drinkProgress) * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span className="text-[11px] font-bold text-[#8be6ff] whitespace-nowrap">Đang uống nước...</span>
            <div className="w-24 h-2.5 bg-[#1b242c] border border-[#447594] overflow-hidden">
              <div
                className="h-full bg-[#3ec4ff]"
                style={{ width: `${Math.min(100, Math.round(Math.min(1, snap.drinkProgress) * 100))}%` }}
              />
            </div>
          </div>
        )}

        {activeName && !snap.modal && (
          <div className="text-xs sm:text-sm font-display font-bold text-[#fff8e0] hud-text-shadow">
            {activeName}
          </div>
        )}

        {/* 9-Slot Hotbar */}
        <div
          className="flex items-center gap-1 p-1 landscape-compact-bar mc-panel-dark pointer-events-auto z-20"
          role="toolbar"
          aria-label="Thanh vật phẩm"
        >
          {snap.inventory.slice(0, 9).map((slot, idx) => {
            const active = idx === snap.selectedSlot;
            return (
              <button
                key={idx}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectSlot(idx);
                }}
                aria-label={`Ô ${idx + 1}: ${slot ? `${ITEM_DEFS[slot.id]?.name ?? slot.id} x${slot.count}` : 'Trống'}`}
                className={`relative w-10 h-10 sm:w-12 sm:h-12 landscape-compact-slot flex items-center justify-center cursor-pointer ${
                  active ? 'mc-slot-active' : 'mc-slot'
                }`}
              >
                <span className="absolute top-0.5 left-1 text-[9px] sm:text-[10px] font-display font-bold text-[#f2ead9]/80 leading-none">
                  {idx + 1}
                </span>
                {slot && (
                  <>
                    <ItemIcon itemId={slot.id} size={24} />
                    {slot.count > 1 && (
                      <span className="absolute bottom-0.5 right-1 text-[10px] sm:text-[11px] font-display font-bold text-white hud-text-shadow tabular-nums leading-none">
                        {slot.count}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </div>

        {/* Customizable on-screen controls: custom free drag-and-drop coordinates OR side-preset clusters */}
        {usingCustomLayout && customPositions ? (
          <div
            className={`${controlsVisClass} fixed inset-0 z-20 landscape-side-controls pointer-events-none ${btnOpacityClass}`}
            data-testid="touch-controls"
            data-custom-pos="true"
          >
            {(['left', 'right', 'crawl', 'attack', 'inventory', 'jump'] as TouchButtonId[]).map((id) =>
              renderTouchButton(id, {
                position: 'fixed',
                left: `${customPositions[id].x}%`,
                top: `${customPositions[id].y}%`,
                transform: 'translate(-50%, -50%)',
              })
            )}
          </div>
        ) : (
          <div
            className={`${controlsVisClass} ${
              actionsOnLeft ? 'flex-row-reverse' : 'flex-row'
            } ${bottomOffsetClass} items-end justify-between w-full px-1 landscape-side-controls pointer-events-none ${btnOpacityClass}`}
            data-testid="touch-controls"
          >
            <div
              role="group"
              aria-label="Điều khiển di chuyển trái phải"
              className="flex gap-2 p-1.5 rounded-sm pointer-events-none touch-none select-none"
            >
              {renderTouchButton('left')}
              {renderTouchButton('right')}
            </div>
            <div className="flex gap-2 p-1.5 pointer-events-none touch-none select-none">
              {renderTouchButton('crawl')}
              {renderTouchButton('attack')}
              {renderTouchButton('inventory')}
              {renderTouchButton('jump')}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
