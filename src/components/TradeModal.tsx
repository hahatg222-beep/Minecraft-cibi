import { ArrowRight, X } from 'lucide-react';
import { ITEM_DEFS, VILLAGER_PROFESSION_LABELS } from '../game/data';
import { canExecuteTrade, countItem } from '../game/rules';
import { HudSnapshot, VillagerProfession, VillagerTrade } from '../game/types';
import { ItemIcon } from './ItemIcon';

interface TradeModalProps {
  snap: HudSnapshot;
  villager: {
    id: number;
    name: string;
    profession: VillagerProfession;
    trades: VillagerTrade[];
  };
  onClose: () => void;
  onTrade: (tradeId: string) => void;
}

export function TradeModal({ snap, villager, onClose, onTrade }: TradeModalProps) {
  const emeralds = countItem(snap.inventory, 'emerald');

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-2.5 sm:p-4 bg-black/55">
      <div
        className="mc-panel w-full max-w-xl max-h-[94dvh] flex flex-col overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label={`Giao dịch với ${villager.name}`}
      >
        <div className="flex items-center justify-between px-3 py-2 sm:px-4 sm:py-3 border-b-2 border-[#757068]">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-[#1f1c17]">
              {villager.name} · {VILLAGER_PROFESSION_LABELS[villager.profession]}
            </h2>
            <p className="text-xs font-semibold text-[#1c6e3b] flex items-center gap-1.5 mt-0.5 tabular-nums">
              <ItemIcon itemId="emerald" size={16} />
              <span>Bạn đang có {emeralds} Ngọc lục bảo</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng giao dịch"
            className="mc-btn w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        <div className="p-3 sm:p-4 flex flex-col gap-2 overflow-y-auto flex-1">
          {villager.trades.map((t) => {
            const ok = canExecuteTrade(snap.inventory, t);
            const giveHave = countItem(snap.inventory, t.give.id);
            const soldOut = t.uses >= t.maxUses;
            return (
              <div
                key={t.id}
                className="flex items-center justify-between gap-3 p-2.5 bg-[#dfd8cb] border-2 border-[#757068]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <ItemIcon itemId={t.give.id} size={28} />
                    <div className="text-xs">
                      <div className="font-bold text-[#1f1c17]">
                        {ITEM_DEFS[t.give.id]?.name ?? t.give.id}
                      </div>
                      <div className={`tabular-nums ${giveHave >= t.give.count ? 'text-[#246b32]' : 'text-[#8c231c]'}`}>
                        Cần {t.give.count} (có {giveHave})
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-5 h-5 text-[#4d4840] shrink-0" />
                  <div className="flex items-center gap-1.5">
                    <ItemIcon itemId={t.receive.id} size={28} />
                    <div className="text-xs">
                      <div className="font-bold text-[#1f1c17]">
                        {ITEM_DEFS[t.receive.id]?.name ?? t.receive.id} ×{t.receive.count}
                      </div>
                      <div className="text-[#524d45] tabular-nums">
                        Còn {t.maxUses - t.uses} lượt
                      </div>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!ok}
                  onClick={() => onTrade(t.id)}
                  className="mc-btn-green px-3.5 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {soldOut ? 'Hết hàng' : 'Trao đổi'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
