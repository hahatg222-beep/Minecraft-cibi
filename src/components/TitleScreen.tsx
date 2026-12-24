import { useState } from 'react';
import { Maximize2, Minimize2, Sparkles } from 'lucide-react';
import { CharacterAppearance, GameMode } from '../game/types';

interface TitleScreenProps {
  hasSave: boolean;
  savedCount: number;
  appearance: CharacterAppearance;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onStart: (mode: GameMode, continueSave: boolean, seedInput?: string) => void;
  onOpenCharacter: () => void;
  onOpenMaps: () => void;
  onOpenRoom: () => void;
  onOpenSettings: () => void;
}

export function TitleScreen({
  hasSave,
  savedCount,
  appearance,
  isFullscreen,
  onToggleFullscreen,
  onStart,
  onOpenCharacter,
  onOpenMaps,
  onOpenRoom,
  onOpenSettings,
}: TitleScreenProps) {
  const [selectedMode, setSelectedMode] = useState<GameMode>('survival');
  const [seedInput, setSeedInput] = useState('');

  return (
    <div className="fixed inset-0 z-20 flex flex-col items-center justify-between px-4 sm:px-6 py-4 sm:py-7 landscape-title-wrap pointer-events-none overflow-y-auto">
      {/* Corner fullscreen / hide-navigation-bar button */}
      <button
        type="button"
        onClick={onToggleFullscreen}
        aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình & ẩn thanh điều hướng'}
        title={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình & ẩn thanh điều hướng'}
        className="pointer-events-auto fixed top-3 right-3 mc-btn w-9 h-9 flex items-center justify-center cursor-pointer"
      >
        {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
      </button>

      {/* Upper title lockup positioned over calm sky negative space */}
      <div className="w-full max-w-2xl flex flex-col items-center gap-3.5 sm:gap-4 mt-1 sm:mt-2 landscape-title-stack pointer-events-auto">
        <div className="flex flex-col items-center">
          <svg
            viewBox="0 0 500 128"
            className="w-[290px] sm:w-[440px] md:w-[500px] landscape-title-svg h-auto mb-1"
            role="img"
            aria-label="Minecraft 2D"
          >
            {/* Beveled grass + diamond emblem crest */}
            <g transform="translate(218, 4)">
              <rect x="0" y="0" width="64" height="30" fill="#1c1612" />
              <rect x="2" y="2" width="60" height="26" fill="#866043" />
              <rect x="2" y="2" width="60" height="10" fill="#5d9c3b" />
              <rect x="2" y="2" width="60" height="4" fill="#80c752" />
              <rect x="10" y="12" width="8" height="4" fill="#4d852e" />
              <rect x="28" y="12" width="12" height="5" fill="#4d852e" />
              <rect x="48" y="12" width="8" height="4" fill="#4d852e" />
              <rect x="15" y="18" width="6" height="5" fill="#28d7e0" />
              <rect x="41" y="19" width="5" height="4" fill="#f5c52b" />
            </g>
            {/* Main block title */}
            <text
              x="252"
              y="84"
              textAnchor="middle"
              fill="#1b1612"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="700"
              fontSize="50"
              letterSpacing="3"
            >
              MINECRAFT CIBI
            </text>
            <text
              x="250"
              y="80"
              textAnchor="middle"
              fill="#faf3e0"
              stroke="#1b1612"
              strokeWidth="8"
              paintOrder="stroke fill"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="700"
              fontSize="50"
              letterSpacing="3"
            >
              MINECRAFT 2D
            </text>
            <text
              x="250"
              y="108"
              textAnchor="middle"
              fill="#ffe070"
              stroke="#1b1612"
              strokeWidth="3.5"
              paintOrder="stroke fill"
              fontFamily="Be Vietnam Pro, sans-serif"
              fontWeight="700"
              fontSize="13.5"
              letterSpacing="1.1"
            >
              QUẦN XÃ NGẪU NHIÊN · LÀNG · MOB · 4 MÙA
            </text>
          </svg>
        </div>

        {/* Mode selector */}
        <div
          className="flex items-center gap-1 p-1 mc-panel-dark"
          role="group"
          aria-label="Chọn chế độ chơi"
        >
          <button
            type="button"
            onClick={() => setSelectedMode('survival')}
            className={`px-4 py-1.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              selectedMode === 'survival'
                ? 'bg-[#4f7d32] text-[#f8ffef]'
                : 'text-[#d9d2c3] hover:text-white'
            }`}
          >
            Sinh tồn (Tay trắng)
          </button>
          <button
            type="button"
            onClick={() => setSelectedMode('creative')}
            className={`px-4 py-1.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              selectedMode === 'creative'
                ? 'bg-[#9b6b21] text-[#fff8e7]'
                : 'text-[#d9d2c3] hover:text-white'
            }`}
          >
            Sáng tạo
          </button>
        </div>

        {/* Optional Seed input for reproducible or random terrain */}
        <div className="flex items-center gap-2 w-full max-w-sm">
          <input
            type="text"
            value={seedInput}
            onChange={(e) => setSeedInput(e.target.value)}
            maxLength={24}
            aria-label="Hạt giống thế giới"
            placeholder="Hạt giống (bỏ trống = ngẫu nhiên)"
            className="flex-1 px-3 py-1.5 text-xs font-medium bg-[#1f1c18]/85 border-2 border-[#756a58] text-[#faf5e8] placeholder:text-[#bfb6a4] focus:outline-none focus:border-[#ffd966]"
          />
        </div>

        {/* Lobby CTAs wrapping neatly across desktop and 390px mobile */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap landscape-title-cta items-center gap-2 sm:gap-2.5 w-full max-w-2xl justify-center">
          <button
            type="button"
            data-start="true"
            onClick={() => onStart(selectedMode, false, seedInput)}
            className="mc-btn-green font-display text-lg font-bold px-7 py-2.5 sm:py-3 landscape-title-btn whitespace-nowrap shrink-0 cursor-pointer w-full sm:w-auto"
          >
            Thế giới mới
          </button>
          {hasSave && (
            <button
              type="button"
              onClick={() => onStart(selectedMode, true)}
              className="mc-btn-amber font-display text-base font-bold px-6 py-2.5 sm:py-3 landscape-title-btn whitespace-nowrap shrink-0 cursor-pointer w-full sm:w-auto"
            >
              Chơi tiếp
            </button>
          )}
          <button
            type="button"
            data-testid="title-character-btn"
            onClick={onOpenCharacter}
            className="mc-btn font-display text-base font-bold px-5 py-2.5 sm:py-3 landscape-title-btn whitespace-nowrap shrink-0 cursor-pointer w-full sm:w-auto flex items-center justify-center gap-2"
          >
            <span
              className="w-3.5 h-3.5 border border-[#1f1c17] shrink-0"
              style={{ backgroundColor: appearance.shirtColor }}
              aria-hidden="true"
            />
            <Sparkles className="w-4 h-4 text-[#ffe070]" aria-hidden="true" />
            <span>Trang phục ({appearance.gender === 'female' ? 'Nữ' : 'Nam'})</span>
          </button>
          <button
            type="button"
            onClick={onOpenMaps}
            className="mc-btn font-display text-base font-bold px-5 py-2.5 sm:py-3 landscape-title-btn whitespace-nowrap shrink-0 cursor-pointer w-full sm:w-auto"
          >
            Map đã lưu ({savedCount})
          </button>
          <button
            type="button"
            data-testid="title-room-btn"
            onClick={onOpenRoom}
            className="mc-btn font-display text-base font-bold px-5 py-2.5 sm:py-3 landscape-title-btn whitespace-nowrap shrink-0 cursor-pointer w-full sm:w-auto"
          >
            Chơi cùng bạn bè
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="mc-btn font-display text-base font-bold px-5 py-2.5 sm:py-3 landscape-title-btn whitespace-nowrap shrink-0 cursor-pointer w-full sm:w-auto"
          >
            Cài đặt
          </button>
        </div>
      </div>

      {/* Single flat borderless control hint in bottom safe margin */}
      <p className="text-[11px] sm:text-sm landscape-hide font-medium text-[#faf5e8] hud-text-shadow text-center tracking-wide">
        A/D Di chuyển · Space Nhảy (2× bay Sáng tạo) · Giữ khối Đào · Chạm mục tiêu Tương tác · Chạm trống Đặt 360° · Giữ đồ ăn Ăn · E Balo
      </p>
    </div>
  );
}
