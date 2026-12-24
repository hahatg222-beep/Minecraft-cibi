import { useEffect, useRef, useState } from 'react';
import { Sparkles, UserCheck, X } from 'lucide-react';
import { WorldRenderer } from '../game/renderer';
import {
  CharacterAccessory,
  CharacterAppearance,
  CharacterGender,
  CharacterHairStyle,
  CharacterOutfitStyle,
  normalizeCharacterAppearance,
} from '../game/types';

interface CharacterModalProps {
  initialAppearance: CharacterAppearance;
  onSave: (appearance: CharacterAppearance) => void;
  onClose: () => void;
}

const SKIN_TONES = [
  '#fde2c8',
  '#f1c29b',
  '#e0a97a',
  '#c68642',
  '#8d5524',
  '#5c3818',
];

const HAIR_COLORS = [
  '#1f1b18',
  '#4c3222',
  '#8b5a2b',
  '#d4a017',
  '#b91c1c',
  '#f472b6',
  '#38bdf8',
  '#f8fafc',
];

const EYE_COLORS = [
  '#2d68d8',
  '#15803d',
  '#78350f',
  '#7c3aed',
  '#be123c',
  '#0f172a',
];

const SHIRT_COLORS = [
  '#2ab7ca',
  '#ec4899',
  '#22c55e',
  '#f97316',
  '#8b5cf6',
  '#ef4444',
  '#f59e0b',
  '#f8fafc',
  '#334155',
];

const PANTS_COLORS = [
  '#3b4cca',
  '#1e293b',
  '#6b4423',
  '#7e22ce',
  '#0f766e',
  '#be185d',
];

const HAIR_OPTIONS: { id: CharacterHairStyle; label: string }[] = [
  { id: 'classic', label: 'Cổ điển' },
  { id: 'spiky', label: 'Nhọn cá tính' },
  { id: 'long', label: 'Tóc dài' },
  { id: 'ponytail', label: 'Đuôi ngựa' },
  { id: 'bob', label: 'Ngang vai' },
];

const OUTFIT_OPTIONS: { id: CharacterOutfitStyle; label: string }[] = [
  { id: 'classic', label: 'Áo phông' },
  { id: 'tunic', label: 'Tunic thắt đai' },
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'overall', label: 'Yếm thợ' },
  { id: 'royal', label: 'Hoàng gia' },
];

const ACCESSORY_OPTIONS: { id: CharacterAccessory; label: string }[] = [
  { id: 'none', label: 'Không' },
  { id: 'scarf', label: 'Khăn choàng' },
  { id: 'ribbon', label: 'Nơ cài' },
  { id: 'glasses', label: 'Kính' },
  { id: 'headband', label: 'Băng đô' },
  { id: 'crown', label: 'Vương miện' },
];

const PRESETS: { name: string; appearance: CharacterAppearance }[] = [
  {
    name: 'Steve',
    appearance: {
      gender: 'male',
      skinTone: '#e0a97a',
      hairStyle: 'classic',
      hairColor: '#4c3222',
      eyeColor: '#2d68d8',
      outfitStyle: 'classic',
      shirtColor: '#2ab7ca',
      pantsColor: '#3b4cca',
      accessory: 'none',
    },
  },
  {
    name: 'Alex',
    appearance: {
      gender: 'female',
      skinTone: '#fde2c8',
      hairStyle: 'ponytail',
      hairColor: '#f97316',
      eyeColor: '#15803d',
      outfitStyle: 'tunic',
      shirtColor: '#22c55e',
      pantsColor: '#6b4423',
      accessory: 'ribbon',
    },
  },
  {
    name: 'Thợ mỏ',
    appearance: {
      gender: 'male',
      skinTone: '#f1c29b',
      hairStyle: 'spiky',
      hairColor: '#1f1b18',
      eyeColor: '#78350f',
      outfitStyle: 'overall',
      shirtColor: '#f59e0b',
      pantsColor: '#1e293b',
      accessory: 'headband',
    },
  },
  {
    name: 'Công chúa',
    appearance: {
      gender: 'female',
      skinTone: '#fde2c8',
      hairStyle: 'long',
      hairColor: '#d4a017',
      eyeColor: '#7c3aed',
      outfitStyle: 'royal',
      shirtColor: '#ec4899',
      pantsColor: '#be185d',
      accessory: 'crown',
    },
  },
];

export function CharacterModal({ initialAppearance, onSave, onClose }: CharacterModalProps) {
  const [draft, setDraft] = useState<CharacterAppearance>(() =>
    normalizeCharacterAppearance(initialAppearance)
  );
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<WorldRenderer | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  useEffect(() => {
    const renderer = new WorldRenderer();
    rendererRef.current = renderer;
    let raf = 0;
    const start = performance.now();

    const loop = (now: number) => {
      const canvas = previewCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          renderer.drawCharacterPreview(
            ctx,
            draftRef.current,
            canvas.width,
            canvas.height,
            (now - start) / 1000
          );
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      rendererRef.current = null;
    };
  }, []);

  const handleGenderChange = (gender: CharacterGender) => {
    setDraft((prev) => {
      const nextHair =
        gender === 'female' && prev.hairStyle === 'classic'
          ? 'long'
          : gender === 'male' && (prev.hairStyle === 'long' || prev.hairStyle === 'ponytail')
            ? 'classic'
            : prev.hairStyle;
      const nextShirt =
        gender === 'female' && prev.shirtColor === '#2ab7ca'
          ? '#ec4899'
          : gender === 'male' && prev.shirtColor === '#ec4899'
            ? '#2ab7ca'
            : prev.shirtColor;
      return {
        ...prev,
        gender,
        hairStyle: nextHair,
        shirtColor: nextShirt,
      };
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-4 bg-black/65">
      <div
        className="mc-panel w-full max-w-2xl max-h-[94dvh] flex flex-col overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Trang phục & Nhân vật"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b-2 border-[#757068]">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#9b6b21]" aria-hidden="true" />
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#1f1c17]">
              Trang phục &amp; Nhân vật
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chỉnh trang phục"
            className="mc-btn w-9 h-9 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3 sm:p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-4">
          {/* Left: Live Chibi Preview + Presets */}
          <div className="flex flex-col items-center gap-2.5">
            <div className="w-full max-w-[200px] aspect-[5/6] bg-gradient-to-b from-[#6ca0c9] via-[#9cc5e2] to-[#5d9c3b] border-2 border-[#3c362f] shadow-inner flex items-center justify-center overflow-hidden">
              <canvas
                ref={previewCanvasRef}
                width={200}
                height={240}
                data-testid="character-preview-canvas"
                className="w-full h-full block"
              />
            </div>

            <div className="w-full flex flex-col gap-1.5">
              <span className="text-[11px] font-bold text-[#464037] uppercase tracking-wide">
                Mẫu nhanh
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => setDraft({ ...p.appearance })}
                    className="mc-btn py-1.5 px-2 text-xs font-bold cursor-pointer truncate"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Customization Sections */}
          <div className="flex flex-col gap-3 min-w-0">
            {/* Gender */}
            <div className="flex flex-col gap-1">
              <span className="text-xs font-bold text-[#2b2721]">Giới tính nhân vật</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="gender-male-btn"
                  aria-pressed={draft.gender === 'male'}
                  onClick={() => handleGenderChange('male')}
                  className={`py-2 text-xs sm:text-sm font-bold cursor-pointer ${
                    draft.gender === 'male' ? 'mc-btn-green' : 'mc-btn'
                  }`}
                >
                  Nam
                </button>
                <button
                  type="button"
                  data-testid="gender-female-btn"
                  aria-pressed={draft.gender === 'female'}
                  onClick={() => handleGenderChange('female')}
                  className={`py-2 text-xs sm:text-sm font-bold cursor-pointer ${
                    draft.gender === 'female' ? 'mc-btn-green' : 'mc-btn'
                  }`}
                >
                  Nữ
                </button>
              </div>
            </div>

            {/* Skin Tone & Eye Color */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#2b2721]">Màu da</span>
                <div className="flex flex-wrap gap-1.5">
                  {SKIN_TONES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Màu da ${c}`}
                      aria-pressed={draft.skinTone === c}
                      onClick={() => setDraft((prev) => ({ ...prev, skinTone: c }))}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 border-2 cursor-pointer ${
                        draft.skinTone === c ? 'border-[#1f1c17] ring-2 ring-[#ffe070] scale-110' : 'border-[#4a453d]'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#2b2721]">Màu mắt</span>
                <div className="flex flex-wrap gap-1.5">
                  {EYE_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Màu mắt ${c}`}
                      aria-pressed={draft.eyeColor === c}
                      onClick={() => setDraft((prev) => ({ ...prev, eyeColor: c }))}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 border-2 cursor-pointer ${
                        draft.eyeColor === c ? 'border-[#1f1c17] ring-2 ring-[#ffe070] scale-110' : 'border-[#4a453d]'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Hair Style + Hair Color */}
            <div className="flex flex-col gap-1.5 pt-1 border-t border-[#a8a092]">
              <span className="text-xs font-bold text-[#2b2721]">Kiểu tóc</span>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1">
                {HAIR_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={draft.hairStyle === opt.id}
                    onClick={() => setDraft((prev) => ({ ...prev, hairStyle: opt.id }))}
                    className={`py-1.5 px-1 text-[11px] font-bold cursor-pointer truncate ${
                      draft.hairStyle === opt.id ? 'mc-btn-green' : 'mc-btn'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] font-semibold text-[#464037] mr-1">Màu tóc:</span>
                {HAIR_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Màu tóc ${c}`}
                    aria-pressed={draft.hairColor === c}
                    onClick={() => setDraft((prev) => ({ ...prev, hairColor: c }))}
                    style={{ backgroundColor: c }}
                    className={`w-6 h-6 border-2 cursor-pointer ${
                      draft.hairColor === c ? 'border-[#1f1c17] ring-2 ring-[#ffe070] scale-110' : 'border-[#4a453d]'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Outfit Style + Shirt & Pants Colors */}
            <div className="flex flex-col gap-1.5 pt-1 border-t border-[#a8a092]">
              <span className="text-xs font-bold text-[#2b2721]">Kiểu trang phục</span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
                {OUTFIT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={draft.outfitStyle === opt.id}
                    onClick={() => setDraft((prev) => ({ ...prev, outfitStyle: opt.id }))}
                    className={`py-1.5 px-2 text-[11px] font-bold cursor-pointer truncate ${
                      draft.outfitStyle === opt.id ? 'mc-btn-green' : 'mc-btn'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] font-semibold text-[#464037] mr-1">Màu áo:</span>
                {SHIRT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Màu áo ${c}`}
                    aria-pressed={draft.shirtColor === c}
                    onClick={() => setDraft((prev) => ({ ...prev, shirtColor: c }))}
                    style={{ backgroundColor: c }}
                    className={`w-6 h-6 border-2 cursor-pointer ${
                      draft.shirtColor === c ? 'border-[#1f1c17] ring-2 ring-[#ffe070] scale-110' : 'border-[#4a453d]'
                    }`}
                  />
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] font-semibold text-[#464037] mr-1">Màu quần:</span>
                {PANTS_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Màu quần ${c}`}
                    aria-pressed={draft.pantsColor === c}
                    onClick={() => setDraft((prev) => ({ ...prev, pantsColor: c }))}
                    style={{ backgroundColor: c }}
                    className={`w-6 h-6 border-2 cursor-pointer ${
                      draft.pantsColor === c ? 'border-[#1f1c17] ring-2 ring-[#ffe070] scale-110' : 'border-[#4a453d]'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Accessories */}
            <div className="flex flex-col gap-1.5 pt-1 border-t border-[#a8a092]">
              <span className="text-xs font-bold text-[#2b2721]">Phụ kiện</span>
              <div className="grid grid-cols-3 gap-1">
                {ACCESSORY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={draft.accessory === opt.id}
                    onClick={() => setDraft((prev) => ({ ...prev, accessory: opt.id }))}
                    className={`py-1.5 px-1.5 text-[11px] font-bold cursor-pointer truncate ${
                      draft.accessory === opt.id ? 'mc-btn-green' : 'mc-btn'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t-2 border-[#757068] bg-[#d9d3c7]">
          <button
            type="button"
            onClick={onClose}
            className="mc-btn px-4 py-2 text-xs sm:text-sm font-bold cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            data-testid="save-character-btn"
            onClick={() => onSave(draft)}
            className="mc-btn-green px-5 py-2 text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <UserCheck className="w-4 h-4" aria-hidden="true" />
            <span>Lưu nhân vật</span>
          </button>
        </div>
      </div>
    </div>
  );
}
