import { useRef, useState } from 'react';
import { Download, FolderOpen, Save, Trash2, Upload, X } from 'lucide-react';
import { SEASON_LABELS, WEATHER_LABELS } from '../game/rules';
import { HudSnapshot } from '../game/types';

interface MapsModalProps {
  snap: HudSnapshot;
  canSaveCurrent: boolean;
  onClose: () => void;
  onSaveAs: (name: string) => void;
  onLoadMap: (id: string) => void | Promise<boolean>;
  onDeleteMap: (id: string) => void;
  onExportJson: () => void;
  onImportJson: (raw: string) => void;
}

export function MapsModal({
  snap,
  canSaveCurrent,
  onClose,
  onSaveAs,
  onLoadMap,
  onDeleteMap,
  onExportJson,
  onImportJson,
}: MapsModalProps) {
  const [nameInput, setNameInput] = useState(snap.activeMapName || 'Bản đồ của tôi');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const formatTime = (ts: number) => {
    try {
      return new Date(ts).toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
      });
    } catch {
      return '';
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-4 bg-black/60">
      <div
        className="mc-panel w-full max-w-xl max-h-[94dvh] flex flex-col overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Quản lý bản đồ đã lưu"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b-2 border-[#757068]">
          <h2 className="font-display text-lg font-bold text-[#1f1c17]">Quản lý & Lưu Map</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng quản lý map"
            className="mc-btn w-9 h-9 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-4 overflow-y-auto">
          {canSaveCurrent && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSaveAs(nameInput);
              }}
              className="flex flex-col gap-2 p-3 bg-[#dbd5c8] border-2 border-[#757068]"
            >
              <label htmlFor="map-name-input" className="text-xs font-bold text-[#2b2721]">
                Lưu map hiện tại với tên:
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="map-name-input"
                  type="text"
                  maxLength={32}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Ví dụ: Làng mùa đông"
                  className="flex-1 px-3 py-2 text-sm bg-[#f5f1e8] text-[#1f1c17] border-2 border-[#59554d] outline-none"
                />
                <button
                  type="submit"
                  className="mc-btn-green px-4 py-2 text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  <span>Lưu map</span>
                </button>
              </div>
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                <button
                  type="button"
                  onClick={onExportJson}
                  className="mc-btn px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Xuất file .json</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="mc-btn px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Nhập file .json</span>
                </button>
              </div>
            </form>
          )}

          {!canSaveCurrent && (
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-[#3d3932]">
                Chọn bản đồ đã lưu hoặc nhập file .json từ máy tính.
              </p>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="mc-btn px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Nhập .json</span>
              </button>
            </div>
          )}

          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-bold text-[#3d3932]">
              Bản đồ đã lưu ({snap.savedMaps.length} · Không giới hạn)
            </h3>
            {snap.savedMaps.length === 0 ? (
              <p className="text-xs text-[#57524a] text-center py-6 bg-[#dbd5c8] border-2 border-dashed border-[#8a8478]">
                Chưa có bản đồ nào được lưu. Bắt đầu chơi rồi bấm Lưu để tạo bản lưu!
              </p>
            ) : (
              snap.savedMaps.map((m) => (
                <div
                  key={m.id}
                  className={`flex items-center justify-between gap-3 p-2.5 border-2 ${
                    m.id === snap.activeMapId
                      ? 'bg-[#e6e0d2] border-[#4f7d32]'
                      : 'bg-[#d9d3c7] border-[#757068]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-[#1f1c17] truncate">
                      {m.name}
                      {m.id === snap.activeMapId && (
                        <span className="ml-1.5 text-[11px] font-semibold text-[#3f6e24]">(Đang mở)</span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#4a453d] tabular-nums">
                      Ngày {m.day} · {SEASON_LABELS[m.season]} · {WEATHER_LABELS[m.weather]} · {m.mode === 'creative' ? 'Sáng tạo' : 'Sinh tồn'}
                      {m.updatedAt ? ` · ${formatTime(m.updatedAt)}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onLoadMap(m.id)}
                      className="mc-btn-green px-2.5 py-1.5 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>Mở</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMap(m.id)}
                      aria-label={`Xóa map ${m.name}`}
                      className="mc-btn w-8 h-8 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-[#ffd1ce]" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
