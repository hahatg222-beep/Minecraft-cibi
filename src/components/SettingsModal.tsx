import { useRef, useState } from 'react';
import { Disc3, Move, Pause, Play, RotateCcw, SkipBack, SkipForward, Trash2, Upload, Volume2, VolumeX } from 'lucide-react';
import { audio, MUSIC_DISCS, MusicPlayerState } from '../game/audio';
import {
  clampTouchButtonPos,
  getEffectiveTouchButtonPositions,
  hasCustomButtonPositions,
} from '../game/rules';
import { ControlSettings, TouchButtonId } from '../game/types';

interface SettingsModalProps {
  isInGame: boolean;
  peaceful: boolean;
  controlSettings: ControlSettings;
  musicState: MusicPlayerState;
  onSelectMusicDisc: (index: number) => void;
  onToggleMusicPlay: () => void;
  onNextMusicDisc: () => void;
  onPrevMusicDisc: () => void;
  onSetMusicVolume: (volume: number) => void;
  onToggleMusicAutoNext: () => void;
  onTogglePeaceful: () => void;
  onUpdateControlSettings: (patch: Partial<ControlSettings>) => void;
  onResetControlSettings: () => void;
  onClose: () => void;
}

export function SettingsModal({
  isInGame,
  peaceful,
  controlSettings,
  musicState,
  onSelectMusicDisc,
  onToggleMusicPlay,
  onNextMusicDisc,
  onPrevMusicDisc,
  onSetMusicVolume,
  onToggleMusicAutoNext,
  onTogglePeaceful,
  onUpdateControlSettings,
  onResetControlSettings,
  onClose,
}: SettingsModalProps) {
  const currentDisc = MUSIC_DISCS[musicState.discIndex] ?? MUSIC_DISCS[0];
  const volumePct = Math.round(musicState.volume * 100);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const mp3InputRef = useRef<HTMLInputElement | null>(null);
  const [uploadTargetDisc, setUploadTargetDisc] = useState<number>(musicState.discIndex);
  const [, setCustomDiscRev] = useState(0);
  const [draggingBtn, setDraggingBtn] = useState<TouchButtonId | null>(null);
  const effectivePositions = getEffectiveTouchButtonPositions(controlSettings);
  const hasCustomLayout = hasCustomButtonPositions(controlSettings);
  const currentCustomName = audio.getCustomDiscName(musicState.discIndex);

  const dragItems: { id: TouchButtonId; label: string; bg: string }[] = [
    { id: 'left', label: '←', bg: 'mc-btn' },
    { id: 'right', label: '→', bg: 'mc-btn' },
    { id: 'crawl', label: 'Bò', bg: 'mc-btn' },
    { id: 'attack', label: 'Đánh', bg: 'mc-btn bg-[#a83228]' },
    { id: 'inventory', label: 'Balo', bg: 'mc-btn' },
    { id: 'jump', label: 'Nhảy', bg: 'mc-btn-green' },
  ];

  const updateDragPos = (btnId: TouchButtonId, clientX: number, clientY: number) => {
    const box = editorRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rawX = ((clientX - rect.left) / rect.width) * 100;
    const rawY = ((clientY - rect.top) / rect.height) * 100;
    const clamped = clampTouchButtonPos({ x: rawX, y: rawY });
    onUpdateControlSettings({
      buttonPositions: {
        ...(controlSettings.buttonPositions ?? {}),
        [btnId]: clamped,
      },
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-4 bg-black/60">
      <div
        className="mc-panel w-full max-w-md p-4 sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label="Cài đặt"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold text-[#1f1c17]">Cài đặt</h2>
          <button
            type="button"
            onClick={onClose}
            className="mc-btn px-3 py-1 text-xs font-bold cursor-pointer"
          >
            Đóng
          </button>
        </div>

        <div className="p-3 bg-[#dbd5c8] border-2 border-[#757068] flex flex-col gap-3">
          {isInGame ? (
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={onTogglePeaceful}
                aria-pressed={peaceful}
                className={`py-2.5 px-3 text-xs sm:text-sm font-bold flex items-center justify-between cursor-pointer ${
                  peaceful ? 'mc-btn-green' : 'mc-btn'
                }`}
              >
                <span>Chế độ bình yên</span>
                <span>{peaceful ? 'Bật' : 'Tắt'}</span>
              </button>
              <p className="text-[11px] font-medium text-[#464037] leading-relaxed">
                Khi bật, quái vật biến mất và không sinh thêm; thanh đói &amp; khát không tụt.
              </p>
            </div>
          ) : (
            <p className="text-xs font-medium text-[#464037] leading-relaxed">
              Chế độ bình yên có thể bật hoặc tắt trong Cài đặt khi đang chơi.
            </p>
          )}

          {/* 8-Disc Music Player */}
          <div className="pt-2 border-t-2 border-[#a8a092] flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-bold text-[#1f1c17] flex items-center gap-1.5">
                <Disc3
                  className={`w-4 h-4 ${musicState.playing ? 'animate-spin' : ''}`}
                  style={{ color: currentDisc.color }}
                  aria-hidden="true"
                />
                Đĩa nhạc ({MUSIC_DISCS.length} bài)
              </span>
              <button
                type="button"
                aria-pressed={musicState.autoNext}
                onClick={onToggleMusicAutoNext}
                className={`px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
                  musicState.autoNext ? 'mc-btn-green' : 'mc-btn'
                }`}
              >
                Tự chuyển: {musicState.autoNext ? 'Bật' : 'Tắt'}
              </button>
            </div>

            {/* Now playing strip + transport controls */}
            <div className="p-2 bg-[#c8c0b1] border-2 border-[#757068] flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[#574f43]">
                    {musicState.playing ? 'Đang phát' : musicState.enabled ? 'Sẵn sàng phát' : 'Đã tạm dừng'}
                  </div>
                  <div className="text-xs font-bold text-[#1f1c17] truncate">
                    Đĩa {musicState.discIndex + 1}: {currentDisc.title}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label="Bài trước"
                    onClick={onPrevMusicDisc}
                    className="mc-btn w-8 h-8 flex items-center justify-center cursor-pointer"
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={musicState.playing ? 'Tạm dừng nhạc' : 'Phát nhạc'}
                    onClick={onToggleMusicPlay}
                    className={`${musicState.playing ? 'mc-btn-green' : 'mc-btn'} w-9 h-8 flex items-center justify-center cursor-pointer`}
                  >
                    {musicState.playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    aria-label="Bài tiếp theo"
                    onClick={onNextMusicDisc}
                    className="mc-btn w-8 h-8 flex items-center justify-center cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Volume slider */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={volumePct === 0 ? 'Bật âm lượng' : 'Tắt âm lượng'}
                  onClick={() => onSetMusicVolume(volumePct === 0 ? 0.55 : 0)}
                  className="text-[#36312a] cursor-pointer"
                >
                  {volumePct === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={volumePct}
                  aria-label="Âm lượng đĩa nhạc"
                  onChange={(e) => onSetMusicVolume(Number(e.target.value) / 100)}
                  className="flex-1 accent-[#55a145] cursor-pointer"
                />
                <span className="text-[11px] font-bold text-[#1f1c17] tabular-nums w-8 text-right">
                  {volumePct}%
                </span>
              </div>
              {/* Optional Local MP3 Override for the selected disc (great for Moog City 2 / My Love Music) */}
              <input
                ref={mp3InputRef}
                type="file"
                accept=".mp3,audio/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  await audio.setCustomDiscFile(uploadTargetDisc, file);
                  setCustomDiscRev((v) => v + 1);
                }}
              />
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#a8a092]/70 flex-wrap">
                <span className="text-[10px] font-medium text-[#3b352d] truncate flex-1 min-w-0">
                  {currentCustomName
                    ? `MP3 riêng: ${currentCustomName}`
                    : currentDisc.synthMode
                      ? 'Đĩa tổng hợp (có thể nạp file .mp3)'
                      : 'Nhạc gốc C418'}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    data-testid="upload-disc-mp3-btn"
                    onClick={() => {
                      setUploadTargetDisc(musicState.discIndex);
                      mp3InputRef.current?.click();
                    }}
                    className="mc-btn px-2 py-1 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" aria-hidden="true" />
                    <span>Nạp MP3</span>
                  </button>
                  {currentCustomName && (
                    <button
                      type="button"
                      aria-label="Khôi phục âm thanh mặc định"
                      onClick={async () => {
                        await audio.clearCustomDiscFile(musicState.discIndex);
                        setCustomDiscRev((v) => v + 1);
                      }}
                      className="mc-btn px-2 py-1 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      <span>Mặc định</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* 8 Disc Selector Grid */}
            <div className="grid grid-cols-2 gap-1.5" data-testid="music-disc-grid">
              {MUSIC_DISCS.map((disc, idx) => {
                const selected = idx === musicState.discIndex;
                const customName = audio.getCustomDiscName(idx);
                return (
                  <button
                    key={disc.id}
                    type="button"
                    data-disc-id={disc.id}
                    aria-pressed={selected}
                    onClick={() => onSelectMusicDisc(idx)}
                    className={`px-2 py-1.5 text-left flex items-center gap-2 cursor-pointer ${
                      selected ? 'mc-btn-green' : 'mc-btn'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full border-2 border-[#1f1c17] shrink-0 flex items-center justify-center"
                      style={{ backgroundColor: '#1f1c17' }}
                      aria-hidden="true"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: disc.color }}
                      />
                    </span>
                    <span className="min-w-0 flex flex-col">
                      <span className="text-[11px] font-bold leading-tight truncate">
                        {disc.title}
                      </span>
                      <span className="text-[9px] opacity-80 leading-tight truncate">
                        Đĩa {idx + 1} · {customName ? 'MP3 riêng' : disc.artist}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* HUD & On-screen Button Position Customization */}
          <div className="pt-2 border-t-2 border-[#a8a092] flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-bold text-[#1f1c17]">Tùy chỉnh vị trí nút (HUD)</span>
              <button
                type="button"
                onClick={onResetControlSettings}
                className="mc-btn px-2 py-0.5 text-[11px] font-bold cursor-pointer"
              >
                Mặc định
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-[#464037]">Cụm nút Nhảy / Đánh</span>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    aria-pressed={controlSettings.actionSide === 'right'}
                    onClick={() => onUpdateControlSettings({ actionSide: 'right', buttonPositions: {} })}
                    className={`py-1.5 text-[11px] font-bold cursor-pointer ${
                      controlSettings.actionSide === 'right' ? 'mc-btn-green' : 'mc-btn'
                    }`}
                  >
                    Phải
                  </button>
                  <button
                    type="button"
                    aria-pressed={controlSettings.actionSide === 'left'}
                    onClick={() => onUpdateControlSettings({ actionSide: 'left', buttonPositions: {} })}
                    className={`py-1.5 text-[11px] font-bold cursor-pointer ${
                      controlSettings.actionSide === 'left' ? 'mc-btn-green' : 'mc-btn'
                    }`}
                  >
                    Trái
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-[#464037]">Bản đồ &amp; Tiện ích</span>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    aria-pressed={controlSettings.utilitySide === 'right'}
                    onClick={() => onUpdateControlSettings({ utilitySide: 'right' })}
                    className={`py-1.5 text-[11px] font-bold cursor-pointer ${
                      controlSettings.utilitySide === 'right' ? 'mc-btn-green' : 'mc-btn'
                    }`}
                  >
                    Góc phải
                  </button>
                  <button
                    type="button"
                    aria-pressed={controlSettings.utilitySide === 'left'}
                    onClick={() => onUpdateControlSettings({ utilitySide: 'left' })}
                    className={`py-1.5 text-[11px] font-bold cursor-pointer ${
                      controlSettings.utilitySide === 'left' ? 'mc-btn-green' : 'mc-btn'
                    }`}
                  >
                    Góc trái
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-[#464037]">Độ cao cụm nút dưới</span>
              <div className="grid grid-cols-4 gap-1">
                {[0, 16, 32, 48].map((offset) => (
                  <button
                    key={offset}
                    type="button"
                    aria-pressed={controlSettings.buttonBottomOffset === offset}
                    onClick={() => onUpdateControlSettings({ buttonBottomOffset: offset, buttonPositions: {} })}
                    className={`py-1.5 text-[11px] font-bold cursor-pointer ${
                      controlSettings.buttonBottomOffset === offset ? 'mc-btn-green' : 'mc-btn'
                    }`}
                  >
                    {offset === 0 ? 'Sát đáy' : `+${offset}px`}
                  </button>
                ))}
              </div>
            </div>

            {/* Free drag-and-drop HUD button position editor */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#464037] flex items-center gap-1">
                  <Move className="w-3.5 h-3.5" aria-hidden="true" />
                  Kéo thả đổi vị trí nút bấm
                </span>
                {hasCustomLayout && (
                  <button
                    type="button"
                    onClick={() => onUpdateControlSettings({ buttonPositions: {} })}
                    className="mc-btn px-2 py-0.5 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    Đặt lại vị trí nút
                  </button>
                )}
              </div>
              <div
                ref={editorRef}
                data-testid="button-position-editor"
                className="relative w-full aspect-[16/9] bg-gradient-to-b from-[#49759e] via-[#6ca0c9] to-[#4b6e35] border-2 border-[#3c362f] overflow-hidden touch-none select-none"
              >
                <div className="absolute inset-x-0 bottom-0 h-5 bg-black/25 border-t border-white/15 pointer-events-none flex items-center justify-center">
                  <span className="text-[9px] text-white/80 font-medium">Thanh vật phẩm</span>
                </div>
                {dragItems.map((item) => {
                  const pos = effectivePositions[item.id];
                  const active = draggingBtn === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-drag-btn={item.id}
                      aria-label={`Kéo nút ${item.label}`}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        try {
                          e.currentTarget.setPointerCapture(e.pointerId);
                        } catch {
                          // ignore synthetic pointer
                        }
                        setDraggingBtn(item.id);
                        updateDragPos(item.id, e.clientX, e.clientY);
                      }}
                      onPointerMove={(e) => {
                        if (draggingBtn !== item.id) return;
                        e.preventDefault();
                        updateDragPos(item.id, e.clientX, e.clientY);
                      }}
                      onPointerUp={() => setDraggingBtn(null)}
                      onPointerCancel={() => setDraggingBtn(null)}
                      style={{
                        left: `${pos.x}%`,
                        top: `${pos.y}%`,
                        transform: 'translate(-50%, -50%)',
                      }}
                      className={`absolute ${item.bg} min-w-[34px] h-[30px] px-1.5 text-[10px] font-bold flex items-center justify-center cursor-grab active:cursor-grabbing touch-none select-none ${
                        active ? 'ring-2 ring-[#ffe88a] scale-110 z-10' : ''
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] text-[#574f43]">
                Kéo từng nút (←, →, Bò, Đánh, Balo, Nhảy) tới vị trí mong muốn trên màn hình.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-[#464037]">Kích thước nút</span>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['sm', 'Nhỏ'],
                      ['md', 'Vừa'],
                      ['lg', 'Lớn'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={controlSettings.buttonSize === val}
                      onClick={() => onUpdateControlSettings({ buttonSize: val })}
                      className={`py-1.5 text-[11px] font-bold cursor-pointer ${
                        controlSettings.buttonSize === val ? 'mc-btn-green' : 'mc-btn'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-[#464037]">Độ rõ nút</span>
                <div className="grid grid-cols-3 gap-1">
                  {(['50', '75', '100'] as const).map((val) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={controlSettings.buttonOpacity === val}
                      onClick={() => onUpdateControlSettings({ buttonOpacity: val })}
                      className={`py-1.5 text-[11px] font-bold cursor-pointer ${
                        controlSettings.buttonOpacity === val ? 'mc-btn-green' : 'mc-btn'
                      }`}
                    >
                      {val}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              aria-pressed={controlSettings.alwaysShowButtons}
              onClick={() =>
                onUpdateControlSettings({ alwaysShowButtons: !controlSettings.alwaysShowButtons })
              }
              className={`py-2 px-3 text-xs font-bold flex items-center justify-between cursor-pointer ${
                controlSettings.alwaysShowButtons ? 'mc-btn-green' : 'mc-btn'
              }`}
            >
              <span>Hiện nút cảm ứng trên màn hình</span>
              <span>{controlSettings.alwaysShowButtons ? 'Luôn hiện' : 'Tự động'}</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mc-btn-green py-2 text-xs sm:text-sm font-bold cursor-pointer"
        >
          Xong
        </button>
      </div>
    </div>
  );
}
