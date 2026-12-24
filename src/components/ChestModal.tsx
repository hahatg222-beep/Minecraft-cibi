import { X } from 'lucide-react';
import { ITEM_DEFS } from '../game/data';
import { ChestState, HudSnapshot } from '../game/types';
import { ItemIcon } from './ItemIcon';

interface ChestModalProps {
  snap: HudSnapshot;
  chest: ChestState;
  onClose: () => void;
  onTransfer: (direction: 'to_chest' | 'to_player', idx: number) => void;
}

export function ChestModal({ snap, chest, onClose, onTransfer }: ChestModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55">
      <div
        className="mc-panel w-full max-w-2xl flex flex-col overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Rương gỗ"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b-2 border-[#757068]">
          <h2 className="font-display text-lg font-bold text-[#1f1c17]">Rương lưu trữ</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng rương"
            className="mc-btn w-9 h-9 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-4 max-h-[82vh] overflow-y-auto">
          <div>
            <p className="text-xs font-bold text-[#3d3932] mb-1.5">Trong rương (nhấp để lấy về túi)</p>
            <div className="grid grid-cols-6 sm:grid-cols-9 gap-1">
              {chest.items.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={!item}
                  onClick={() => onTransfer('to_player', idx)}
                  title={item ? `${ITEM_DEFS[item.id]?.name ?? item.id} (${item.count})` : 'Trống'}
                  className="mc-slot aspect-square flex items-center justify-center relative cursor-pointer hover:brightness-110 disabled:cursor-default"
                >
                  {item && (
                    <>
                      <ItemIcon itemId={item.id} size={28} />
                      {item.count > 1 && (
                        <span className="absolute bottom-0.5 right-0.5 text-[10px] font-display font-bold text-white hud-text-shadow tabular-nums leading-none">
                          {item.count}
                        </span>
                      )}
                    </>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-bold text-[#3d3932] mb-1.5">Túi đồ của bạn (nhấp để cất vào rương)</p>
            <div className="grid grid-cols-6 sm:grid-cols-9 gap-1">
              {snap.inventory.slice(0, 27).map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={!item}
                  onClick={() => onTransfer('to_chest', idx)}
                  title={item ? `${ITEM_DEFS[item.id]?.name ?? item.id} (${item.count})` : 'Trống'}
                  className="mc-slot aspect-square flex items-center justify-center relative cursor-pointer hover:brightness-110 disabled:cursor-default"
                >
                  {item && (
                    <>
                      <ItemIcon itemId={item.id} size={26} />
                      {item.count > 1 && (
                        <span className="absolute bottom-0.5 right-0.5 text-[10px] font-display font-bold text-white hud-text-shadow tabular-nums leading-none">
                          {item.count}
                        </span>
                      )}
                    </>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
