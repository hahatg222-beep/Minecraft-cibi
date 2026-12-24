import { useEffect, useRef } from 'react';
import { ITEM_DEFS } from '../game/data';
import { textures } from '../game/textures';

interface ItemIconProps {
  itemId: string;
  size?: number;
  className?: string;
}

export function ItemIcon({ itemId, size = 32, className = '' }: ItemIconProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    textures.init();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    const def = ITEM_DEFS[itemId];
    const src = textures.getItemCanvas(itemId, def?.blockId);
    if (src) {
      ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    }
  }, [itemId]);

  return (
    <canvas
      ref={ref}
      width={16}
      height={16}
      style={{ width: size, height: size }}
      className={`pixelated pointer-events-none shrink-0 ${className}`}
      aria-hidden="true"
    />
  );
}
