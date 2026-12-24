import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpDown, Scissors, Trash2, X } from 'lucide-react';
import { ITEM_DEFS, RECIPES } from '../game/data';
import { canCraft, countItem } from '../game/rules';
import { ArmorSlot, HudSnapshot, Recipe } from '../game/types';
import { ItemIcon } from './ItemIcon';

interface InventoryModalProps {
  snap: HudSnapshot;
  nearTable: boolean;
  onClose: () => void;
  onCraft: (recipeId: string) => void;
  onSlotClick: (slotIdx: number) => void;
  onMoveSlot: (fromIdx: number, toIdx: number, splitHalf?: boolean) => void;
  onSortBackpack: () => void;
  onDropSlot: (slotIdx: number, single?: boolean) => void;
  onUnequipArmor: (slot: ArmorSlot) => void;
}

const ARMOR_LABELS: { slot: ArmorSlot; label: string }[] = [
  { slot: 'helmet', label: 'Mũ' },
  { slot: 'chestplate', label: 'Áo' },
  { slot: 'leggings', label: 'Quần' },
  { slot: 'boots', label: 'Giày' },
];

const CAT_LABELS: { id: 'all' | Recipe['category']; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'tools', label: 'Công cụ' },
  { id: 'blocks', label: 'Khối' },
  { id: 'armor', label: 'Giáp' },
  { id: 'food', label: 'Thức ăn' },
  { id: 'misc', label: 'Khác' },
];

export function InventoryModal({
  snap,
  nearTable,
  onClose,
  onCraft,
  onSlotClick,
  onMoveSlot,
  onSortBackpack,
  onDropSlot,
  onUnequipArmor,
}: InventoryModalProps) {
  const [cat, setCat] = useState<'all' | Recipe['category']>('all');
  const [onlyCraftable, setOnlyCraftable] = useState(false);
  const [query, setQuery] = useState('');

  // Flexible item moving state: works for BOTH mobile touch drag AND click/tap-to-swap
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [splitMode, setSplitMode] = useState(false);
  const [dragState, setDragState] = useState<{
    fromIdx: number;
    x: number;
    y: number;
    moved: boolean;
    split: boolean;
  } | null>(null);
  const dragRef = useRef(dragState);
  dragRef.current = dragState;
  const lastTapRef = useRef<{ idx: number; at: number } | null>(null);

  // Global pointer move/up handlers so touch drag smoothly glides across all slots
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      const dist = Math.hypot(e.clientX - cur.x, e.clientY - cur.y);
      setDragState({
        ...cur,
        x: e.clientX,
        y: e.clientY,
        moved: cur.moved || dist > 6,
      });
    };

    const onUp = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      setDragState(null);

      if (cur.moved) {
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const slotEl = el?.closest('[data-inv-slot]') as HTMLElement | null;
        if (slotEl) {
          const toIdx = Number(slotEl.dataset.invSlot);
          if (!Number.isNaN(toIdx) && toIdx !== cur.fromIdx) {
            onMoveSlot(cur.fromIdx, toIdx, cur.split || splitMode);
            setSelectedSlot(null);
            return;
          }
        }
        return;
      }

      // Clean tap/click behavior:
      const idx = cur.fromIdx;
      const now = performance.now();
      const item = snap.inventory[idx];

      // Shift-click or double-tap => instant quick-move / equip armor
      const isDoubleTap =
        lastTapRef.current !== null &&
        lastTapRef.current.idx === idx &&
        now - lastTapRef.current.at < 320;
      if (e.shiftKey || isDoubleTap) {
        lastTapRef.current = null;
        setSelectedSlot(null);
        if (item) onSlotClick(idx);
        return;
      }
      lastTapRef.current = { idx, at: now };

      // Tap-to-select -> Tap-to-move/swap/merge/split
      if (selectedSlot === null) {
        if (item) setSelectedSlot(idx);
      } else if (selectedSlot === idx) {
        setSelectedSlot(null);
      } else {
        onMoveSlot(selectedSlot, idx, splitMode || cur.split);
        setSelectedSlot(null);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [onMoveSlot, onSlotClick, selectedSlot, snap.inventory, splitMode]);

  const tableAccess = nearTable || snap.mode === 'creative';
  const q = query.trim().toLowerCase();
  const visibleRecipes = RECIPES.filter((r) => {
    if (cat !== 'all' && r.category !== cat) return false;
    if (onlyCraftable && !canCraft(snap.inventory, r, tableAccess)) return false;
    if (q) {
      const outName = (ITEM_DEFS[r.output.id]?.name ?? r.output.id).toLowerCase();
      const ingMatch = r.ingredients.some((i) =>
        (ITEM_DEFS[i.id]?.name ?? i.id).toLowerCase().includes(q)
      );
      if (!outName.includes(q) && !ingMatch) return false;
    }
    return true;
  });

  const activeDragItem = dragState?.moved ? snap.inventory[dragState.fromIdx] : null;
  const selectedItem = selectedSlot !== null ? snap.inventory[selectedSlot] : null;

  const renderSlot = (slotIdx: number, isHotbar: boolean) => {
    const item = snap.inventory[slotIdx];
    const isSelected = selectedSlot === slotIdx;
    const isDraggingFrom = dragState?.moved && dragState.fromIdx === slotIdx;
    const isActiveHotbar = isHotbar && slotIdx === snap.selectedSlot;

    return (
      <button
        key={slotIdx}
        type="button"
        data-inv-slot={slotIdx}
        onPointerDown={(e) => {
          if (e.button === 2) {
            e.preventDefault();
            if (selectedSlot !== null && selectedSlot !== slotIdx) {
              onMoveSlot(selectedSlot, slotIdx, true);
              setSelectedSlot(null);
            } else if (item && item.count > 1) {
              setSelectedSlot(slotIdx);
              setSplitMode(true);
            }
            return;
          }
          if (!item && selectedSlot === null) return;
          e.preventDefault();
          setDragState({
            fromIdx: slotIdx,
            x: e.clientX,
            y: e.clientY,
            moved: false,
            split: false,
          });
        }}
        onContextMenu={(e) => e.preventDefault()}
        title={
          item
            ? `${ITEM_DEFS[item.id]?.name ?? item.id} (${item.count}) — Kéo thả / Chạm 2 ô để đổi chỗ`
            : isHotbar
              ? `Ô nhanh ${slotIdx + 1}`
              : 'Ô trống'
        }
        className={`aspect-square flex items-center justify-center relative cursor-pointer touch-none select-none transition-transform hover:brightness-110 ${
          isActiveHotbar ? 'mc-slot-active' : 'mc-slot'
        } ${isSelected ? 'ring-2 ring-[#ffe88a] brightness-125 scale-95 z-10' : ''} ${
          isDraggingFrom ? 'opacity-40' : ''
        }`}
      >
        {isHotbar && (
          <span className="absolute top-0.5 left-1 text-[8px] font-display font-bold text-[#f2ead9]/75 leading-none pointer-events-none">
            {slotIdx + 1}
          </span>
        )}
        {item && (
          <>
            <ItemIcon itemId={item.id} size={26} />
            {item.count > 1 && (
              <span className="absolute bottom-0.5 right-0.5 text-[10px] font-display font-bold text-white hud-text-shadow tabular-nums leading-none pointer-events-none">
                {item.count}
              </span>
            )}
          </>
        )}
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-2 sm:p-5 bg-black/55">
      <div
        className="mc-panel w-full max-w-4xl max-h-[94dvh] flex flex-col overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Túi đồ và chế tạo"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2 sm:px-4 sm:py-3 border-b-2 border-[#757068]">
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            <h2 className="font-display text-base sm:text-xl font-bold text-[#1f1c17]">
              Túi đồ & Chế tạo
            </h2>
            <span className="text-[11px] sm:text-xs font-medium text-[#4d4840]">
              {tableAccess
                ? 'Đang dùng Bàn chế tạo 3x3'
                : 'Chế tạo nhanh 2x2 (lại gần Bàn chế tạo để mở 3x3)'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng túi đồ"
            className="mc-btn w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-4 p-3 sm:p-4">
          {/* Left: Armor + Quick Tools + Backpack + Hotbar */}
          <div className="md:col-span-6 flex flex-col gap-2.5 sm:gap-3">
            {/* Armor row + action buttons */}
            <div className="flex items-end justify-between gap-2 flex-wrap">
              <div>
                <span className="block text-xs font-bold text-[#3d3932] mb-1">
                  Trang bị giáp · Phòng thủ {snap.defense}
                </span>
                <div className="flex items-center gap-1.5">
                  {ARMOR_LABELS.map(({ slot, label }) => {
                    const eq = snap.armor[slot];
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => onUnequipArmor(slot)}
                        disabled={!eq}
                        title={eq ? `Tháo ${ITEM_DEFS[eq.id]?.name}` : label}
                        className="mc-slot w-11 h-11 flex flex-col items-center justify-center cursor-pointer disabled:cursor-default relative"
                      >
                        {eq ? (
                          <ItemIcon itemId={eq.id} size={26} />
                        ) : (
                          <span className="text-[10px] font-semibold text-[#36322c]">{label}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setSplitMode((v) => !v)}
                  title="Bật chế độ chia đôi chồng đồ khi chuyển ô"
                  className={`px-2 py-1.5 text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                    splitMode ? 'mc-btn-green ring-1 ring-[#ffe88a]' : 'mc-btn'
                  }`}
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>{splitMode ? 'Đang chia đôi' : 'Chia đôi'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSlot(null);
                    onSortBackpack();
                  }}
                  title="Gộp và sắp xếp gọn ba lô"
                  className="mc-btn px-2 py-1.5 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  <span>Sắp xếp</span>
                </button>
              </div>
            </div>

            {/* Selected item quick action strip */}
            {selectedItem && selectedSlot !== null && (
              <div className="px-2.5 py-1.5 bg-[#e6dfd2] border-2 border-[#757068] flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 min-w-0">
                  <ItemIcon itemId={selectedItem.id} size={20} />
                  <span className="text-xs font-bold text-[#1f1c17] truncate">
                    {ITEM_DEFS[selectedItem.id]?.name ?? selectedItem.id} ×{selectedItem.count}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSlotClick(selectedSlot);
                      setSelectedSlot(null);
                    }}
                    className="mc-btn px-2 py-1 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowDownToLine className="w-3 h-3" />
                    <span>{ITEM_DEFS[selectedItem.id]?.armorSlot ? 'Mặc' : selectedSlot < 9 ? 'Cất' : 'Đưa tay'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDropSlot(selectedSlot, true);
                      if (selectedItem.count <= 1) setSelectedSlot(null);
                    }}
                    className="mc-btn px-2 py-1 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Vứt 1</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDropSlot(selectedSlot, false);
                      setSelectedSlot(null);
                    }}
                    className="mc-btn px-2 py-1 text-[10px] font-bold bg-[#9e352b] cursor-pointer"
                  >
                    Vứt hết
                  </button>
                </div>
              </div>
            )}

            {/* Backpack 27 slots */}
            <div>
              <p className="text-[11px] font-bold text-[#3d3932] mb-1">
                Ba lô · Kéo thả hoặc chạm 2 ô để di chuyển/gộp · Chạm đúp để chuyển nhanh
              </p>
              <div className="grid grid-cols-9 gap-1">
                {snap.inventory.slice(9, 36).map((_, i) => renderSlot(i + 9, false))}
              </div>
            </div>

            {/* Hotbar 9 slots */}
            <div>
              <p className="text-[11px] font-bold text-[#3d3932] mb-1">Thanh công cụ nhanh (1–9)</p>
              <div className="grid grid-cols-9 gap-1">
                {snap.inventory.slice(0, 9).map((_, idx) => renderSlot(idx, true))}
              </div>
            </div>
          </div>

          {/* Right: Crafting Recipes */}
          <div className="md:col-span-6 flex flex-col gap-2 min-h-0">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1 flex-wrap">
                {CAT_LABELS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCat(c.id)}
                    className={`px-2.5 py-1 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      cat === c.id ? 'mc-btn-green' : 'mc-btn'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#2d2922] cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyCraftable}
                  onChange={(e) => setOnlyCraftable(e.target.checked)}
                />
                Chỉ đồ đủ nguyên liệu
              </label>
            </div>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Tìm trong ${RECIPES.length} công thức (vd: cuốc, rào, táo vàng, xô, TNT...)`}
              className="w-full px-2.5 py-1.5 text-xs bg-[#f5f1e8] text-[#1f1c17] border-2 border-[#757068] outline-none"
            />

            <div className="flex-1 max-h-[340px] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
              {visibleRecipes.map((r) => {
                const ok = canCraft(snap.inventory, r, tableAccess);
                const outDef = ITEM_DEFS[r.output.id];
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onCraft(r.id)}
                    disabled={!ok}
                    className={`flex items-center gap-2 p-2 text-left transition-colors cursor-pointer disabled:cursor-not-allowed ${
                      ok
                        ? 'bg-[#e3ddd2] border-2 border-[#4f7d32] hover:bg-[#ede8df]'
                        : 'bg-[#a9a399] border-2 border-[#757068] opacity-70'
                    }`}
                  >
                    <ItemIcon itemId={r.output.id} size={28} />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[#1f1c17] truncate">
                        {outDef?.name ?? r.output.id}
                        {r.output.count > 1 ? ` ×${r.output.count}` : ''}
                      </div>
                      <div className="text-[11px] text-[#454038] truncate tabular-nums">
                        {r.ingredients
                          .map((ing) => {
                            const have = countItem(snap.inventory, ing.id);
                            return `${ITEM_DEFS[ing.id]?.name ?? ing.id} ${have}/${ing.count}`;
                          })
                          .join(' · ')}
                      </div>
                      {r.requiresTable && !tableAccess && (
                        <div className="text-[10px] font-semibold text-[#8c231c]">Cần Bàn chế tạo</div>
                      )}
                    </div>
                  </button>
                );
              })}
              {visibleRecipes.length === 0 && (
                <p className="text-xs text-[#454038] col-span-2 py-6 text-center">
                  Không có công thức nào phù hợp với bộ lọc hiện tại.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Floating dragged item ghost (works identically for touch & mouse) */}
      {activeDragItem && dragState && (
        <div
          className="fixed z-50 pointer-events-none -translate-x-1/2 -translate-y-1/2 flex items-center justify-center drop-shadow-lg"
          style={{ left: dragState.x, top: dragState.y }}
        >
          <ItemIcon itemId={activeDragItem.id} size={36} />
          {activeDragItem.count > 1 && (
            <span className="absolute -bottom-1 -right-1 text-xs font-display font-bold text-white hud-text-shadow tabular-nums">
              {splitMode ? Math.ceil(activeDragItem.count / 2) : activeDragItem.count}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
