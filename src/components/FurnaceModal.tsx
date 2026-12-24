import { Flame, ArrowRight, X } from 'lucide-react';
import { ITEM_DEFS } from '../game/data';
import { getSmeltRecipe } from '../game/rules';
import { FurnaceState, HudSnapshot } from '../game/types';
import { ItemIcon } from './ItemIcon';

interface FurnaceModalProps {
  snap: HudSnapshot;
  furnace: FurnaceState;
  onClose: () => void;
  onTransfer: (kind: 'input' | 'fuel' | 'take_output', itemIdx?: number) => void;
}

export function FurnaceModal({ snap, furnace, onClose, onTransfer }: FurnaceModalProps) {
  const burnPct = furnace.maxBurnTime > 0 ? Math.min(100, (furnace.burnTime / furnace.maxBurnTime) * 100) : 0;
  const cookPct = furnace.cookTime > 0 ? Math.min(100, (furnace.cookProgress / furnace.cookTime) * 100) : 0;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55">
      <div
        className="mc-panel w-full max-w-xl flex flex-col overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Lò nung"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b-2 border-[#757068]">
          <h2 className="font-display text-lg font-bold text-[#1f1c17]">Lò nung</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng lò nung"
            className="mc-btn w-9 h-9 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-4">
          {/* Smelting area */}
          <div className="flex items-center justify-center gap-6 py-2">
            <div className="flex flex-col items-center gap-2">
              <div className="mc-slot w-14 h-14 flex items-center justify-center relative" title="Nguyên liệu nung">
                {furnace.input ? (
                  <>
                    <ItemIcon itemId={furnace.input.id} size={34} />
                    <span className="absolute bottom-0.5 right-1 text-xs font-display font-bold text-white hud-text-shadow tabular-nums">
                      {furnace.input.count}
                    </span>
                  </>
                ) : (
                  <span className="text-[10px] font-semibold text-[#3d3932]">Quặng</span>
                )}
              </div>

              <div className="flex items-center gap-1 text-xs font-bold text-[#4a351c]">
                <Flame
                  className={`w-5 h-5 ${furnace.burnTime > 0 ? 'text-[#e86317]' : 'text-[#666057]'}`}
                />
                <span className="tabular-nums">{Math.round(burnPct)}%</span>
              </div>

              <div className="mc-slot w-14 h-14 flex items-center justify-center relative" title="Nhiên liệu (Than/Gỗ)">
                {furnace.fuel ? (
                  <>
                    <ItemIcon itemId={furnace.fuel.id} size={34} />
                    <span className="absolute bottom-0.5 right-1 text-xs font-display font-bold text-white hud-text-shadow tabular-nums">
                      {furnace.fuel.count}
                    </span>
                  </>
                ) : (
                  <span className="text-[10px] font-semibold text-[#3d3932]">Than</span>
                )}
              </div>
            </div>

            {/* Arrow progress */}
            <div className="flex flex-col items-center gap-1 w-24">
              <ArrowRight className="w-7 h-7 text-[#454038]" />
              <div className="w-full h-3 bg-[#524e47] border border-[#2e2b26]">
                <div
                  className="h-full bg-[#e88b23] transition-all duration-100"
                  style={{ width: `${cookPct}%` }}
                />
              </div>
            </div>

            {/* Output slot */}
            <button
              type="button"
              onClick={() => onTransfer('take_output')}
              disabled={!furnace.output}
              aria-label="Lấy thành phẩm"
              className="mc-slot w-16 h-16 flex items-center justify-center relative cursor-pointer hover:brightness-110 disabled:cursor-default"
            >
              {furnace.output ? (
                <>
                  <ItemIcon itemId={furnace.output.id} size={38} />
                  <span className="absolute bottom-0.5 right-1 text-xs font-display font-bold text-white hud-text-shadow tabular-nums">
                    {furnace.output.count}
                  </span>
                </>
              ) : (
                <span className="text-[10px] font-semibold text-[#3d3932]">Kết quả</span>
              )}
            </button>
          </div>

          {/* Player smeltable / fuel items */}
          <div>
            <p className="text-xs font-bold text-[#3d3932] mb-2">
              Nhấp vật phẩm trong túi để nạp nhanh vào lò (quặng / thịt / cát / than / gỗ):
            </p>
            <div className="grid grid-cols-6 sm:grid-cols-9 gap-1">
              {snap.inventory.map((item, idx) => {
                if (!item) return null;
                const def = ITEM_DEFS[item.id];
                const smeltable = Boolean(getSmeltRecipe(item.id));
                const isFuel = Boolean(def?.fuelTime);
                if (!smeltable && !isFuel) return null;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onTransfer(smeltable ? 'input' : 'fuel', idx)}
                    title={`${def?.name ?? item.id} (${smeltable ? 'Nung' : 'Nhiên liệu'})`}
                    className={`mc-slot aspect-square flex flex-col items-center justify-center relative cursor-pointer hover:brightness-110 ${
                      smeltable ? 'ring-1 ring-[#3d7a36]' : 'ring-1 ring-[#b85a1c]'
                    }`}
                  >
                    <ItemIcon itemId={item.id} size={26} />
                    <span className="absolute bottom-0.5 right-0.5 text-[10px] font-display font-bold text-white hud-text-shadow tabular-nums leading-none">
                      {item.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
