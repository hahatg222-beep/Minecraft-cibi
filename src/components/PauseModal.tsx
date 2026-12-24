import { SEASON_LABELS, WEATHER_LABELS } from '../game/rules';
import { GameMode, HudSnapshot } from '../game/types';

interface PauseModalProps {
  snap: HudSnapshot;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onResume: () => void;
  onSave: () => void;
  onOpenMaps: () => void;
  onOpenRoom: () => void;
  onOpenCharacter: () => void;
  onOpenSettings: () => void;
  onSwitchMode: (mode: GameMode) => void;
  onTitle: () => void;
}

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function PauseModal({
  snap,
  isFullscreen,
  onToggleFullscreen,
  onResume,
  onSave,
  onOpenMaps,
  onOpenRoom,
  onOpenCharacter,
  onOpenSettings,
  onSwitchMode,
  onTitle,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-2.5 sm:p-4 bg-black/55">
      <div
        className="mc-panel w-full max-w-md p-4 sm:p-5 flex flex-col gap-3 max-h-[94dvh] overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label="Tạm dừng"
      >
        <div className="text-center">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1f1c17]">Tạm dừng</h2>
          <p className="text-xs font-medium text-[#4d4840] mt-0.5 tabular-nums">
            {snap.activeMapName} · Seed #{snap.seed} · Ngày {snap.day} · {SEASON_LABELS[snap.season]} · {WEATHER_LABELS[snap.weather]}
            {snap.peaceful ? ' · Bình yên' : ''}
          </p>
          <p className="text-[11px] font-semibold text-[#5a5347] mt-0.5 tabular-nums">
            Đổi mùa sau {formatTimer(snap.seasonTimeLeft)} (mỗi 15p) · Thời tiết theo mùa sau {formatTimer(snap.weatherTimeLeft)}
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleFullscreen}
          className={`py-2 px-3 text-xs font-bold cursor-pointer ${
            isFullscreen ? 'mc-btn-green' : 'mc-btn-amber'
          }`}
        >
          {isFullscreen ? 'Đang ẩn thanh điều hướng (Toàn màn hình)' : 'Ẩn thanh điều hướng / Toàn màn hình'}
        </button>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onResume}
            className="mc-btn-green font-display font-bold py-2.5 text-base cursor-pointer"
          >
            Tiếp tục chơi
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onSave}
              className="mc-btn font-semibold py-2 text-sm cursor-pointer"
            >
              Lưu nhanh map
            </button>
            <button
              type="button"
              onClick={onOpenMaps}
              className="mc-btn-amber font-semibold py-2 text-sm cursor-pointer"
            >
              Quản lý map
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenRoom}
            className={`font-semibold py-2 text-sm cursor-pointer ${
              snap.room.connected ? 'mc-btn-green' : 'mc-btn'
            }`}
          >
            {snap.room.connected && snap.room.roomCode
              ? `Phòng: ${snap.room.roomCode} (${snap.room.peers.length} người)`
              : 'Phòng chơi cùng bạn bè'}
          </button>
          <button
            type="button"
            onClick={onOpenCharacter}
            className="mc-btn font-semibold py-2 text-sm cursor-pointer"
          >
            Trang phục &amp; Nhân vật ({snap.appearance.gender === 'female' ? 'Nữ' : 'Nam'})
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="mc-btn font-semibold py-2 text-sm cursor-pointer"
          >
            Cài đặt
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode(snap.mode === 'survival' ? 'creative' : 'survival')}
            className="mc-btn font-semibold py-2 text-sm cursor-pointer"
          >
            Đổi sang {snap.mode === 'survival' ? 'Sáng tạo' : 'Sinh tồn'}
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="mc-btn font-semibold py-2 text-sm cursor-pointer"
          >
            Về màn hình chính
          </button>
        </div>
      </div>
    </div>
  );
}
