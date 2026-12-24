import { HudSnapshot } from '../game/types';

interface GameOverModalProps {
  snap: HudSnapshot;
  onRespawn: () => void;
  onNewWorld: () => void;
}

export function GameOverModal({ snap, onRespawn, onNewWorld }: GameOverModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#2e0c0c]/72">
      <div
        className="mc-panel w-full max-w-sm p-6 flex flex-col gap-5 text-center"
        role="dialog"
        aria-modal="true"
        aria-label="Bạn đã hy sinh"
      >
        <div>
          <h2 className="font-display text-2xl font-bold text-[#8c1d18]">Bạn đã ngã xuống!</h2>
          <p className="text-xs text-[#4d4840] mt-1">
            Thế giới của bạn vẫn được giữ nguyên.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center bg-[#d9d3c7] border-2 border-[#757068] p-3">
          <div>
            <div className="font-display text-xl font-bold text-[#1f1c17] tabular-nums">{snap.stats.day}</div>
            <div className="text-[11px] font-medium text-[#4d4840]">Số ngày</div>
          </div>
          <div>
            <div className="font-display text-xl font-bold text-[#1f1c17] tabular-nums">{snap.stats.oresMined}</div>
            <div className="text-[11px] font-medium text-[#4d4840]">Khoáng sản</div>
          </div>
          <div>
            <div className="font-display text-xl font-bold text-[#1f1c17] tabular-nums">{snap.stats.mobsDefeated}</div>
            <div className="text-[11px] font-medium text-[#4d4840]">Mob diệt</div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onRespawn}
            className="mc-btn-green font-display font-bold py-2.5 text-base cursor-pointer"
          >
            Hồi sinh ngay
          </button>
          <button
            type="button"
            onClick={onNewWorld}
            className="mc-btn font-semibold py-2 text-sm cursor-pointer"
          >
            Tạo thế giới mới
          </button>
        </div>
      </div>
    </div>
  );
}
