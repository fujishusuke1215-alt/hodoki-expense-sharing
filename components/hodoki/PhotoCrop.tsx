import { useLayoutEffect, useRef, useState } from "react";
import { iconSize } from "../../lib/avatars";

const maxBytes = 10 * 1024 * 1024;
const clamp = (value: number) => Math.max(0, Math.min(1, value));

export async function readPhoto(file: File) {
  if (file.size > maxBytes) throw new Error("10MB以下の画像を選んでください。");
  const prefix = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const matches = (...signature: number[]) => signature.every((n, i) => n === prefix[i]);
  const header = String.fromCharCode(...prefix);
  const type = matches(0xff, 0xd8, 0xff)
    ? "image/jpeg"
    : matches(137, 80, 78, 71, 13, 10, 26, 10)
      ? "image/png"
      : header.startsWith("RIFF") && header.endsWith("WEBP")
        ? "image/webp"
        : null;
  if (!type) throw new Error("JPEG、PNG、WebPの画像を選んでください。");
  const url = URL.createObjectURL(new Blob([file], { type }));
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
  } catch {
    throw new Error("画像を読み込めません。別の画像を選んでください。");
  } finally {
    URL.revokeObjectURL(url);
  }
  if (
    !image.naturalHeight ||
    !image.naturalWidth ||
    image.naturalHeight * image.naturalWidth > 50_000_000
  )
    throw new Error("画像の大きさを小さくして、もう一度選んでください。");
  return image;
}

function draw(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  x: number,
  y: number,
  side: number,
) {
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  const radius = canvas.width / 2;
  ctx.beginPath();
  ctx.arc(radius, radius, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, x, y, side, side, 0, 0, canvas.width, canvas.height);
  ctx.restore();
  return ctx;
}

export default function PhotoCrop({
  image,
  back,
  choose,
}: {
  image: HTMLImageElement;
  back: () => void;
  choose: (pixels: string) => void;
}) {
  const preview = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1);
  const [left, setLeft] = useState(0.5);
  const [top, setTop] = useState(0.5);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const side = Math.min(image.naturalWidth, image.naturalHeight) / zoom;
  const dx = image.naturalWidth - side;
  const dy = image.naturalHeight - side;
  const x = left * dx;
  const y = top * dy;

  useLayoutEffect(() => {
    draw(preview.current!, image, x, y, side);
  }, [image, x, y, side]);

  function confirm() {
    const cropped = document.createElement("canvas");
    cropped.width = cropped.height = iconSize;
    const ctx = draw(cropped, image, x, y, side);
    const pixels = ctx.getImageData(0, 0, iconSize, iconSize).data;
    choose(btoa(String.fromCharCode(...pixels)));
  }

  return (
    <>
      <div className="form-body crop-body">
        <canvas
          className="crop-preview"
          width={384}
          height={384}
          ref={preview}
          role="img"
          aria-label="切り抜く範囲のプレビュー"
          onPointerDown={(event) => {
            if (!event.isPrimary) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { x: event.clientX, y: event.clientY, left, top };
          }}
          onPointerMove={(event) => {
            const start = drag.current;
            if (!start || !event.isPrimary) return;
            const ratio = side / event.currentTarget.clientWidth;
            if (dx) setLeft(clamp(start.left - ((event.clientX - start.x) * ratio) / dx));
            if (dy) setTop(clamp(start.top - ((event.clientY - start.y) * ratio) / dy));
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        />
        <p className="hint">画像をドラッグするか、下のバーで位置と大きさを調整できます。</p>
        <label>
          拡大
          <input
            type="range"
            min="1"
            max="4"
            step="0.01"
            value={zoom}
            onChange={(e) => setZoom(e.target.valueAsNumber)}
          />
        </label>
        <label>
          左右
          <input
            type="range"
            min="0"
            max="1"
            step="0.001"
            value={left}
            disabled={!dx}
            onChange={(e) => setLeft(e.target.valueAsNumber)}
          />
        </label>
        <label>
          上下
          <input
            type="range"
            min="0"
            max="1"
            step="0.001"
            value={top}
            disabled={!dy}
            onChange={(e) => setTop(e.target.valueAsNumber)}
          />
        </label>
      </div>
      <div className="actions">
        <button type="button" className="btn ghost" onClick={back}>
          戻る
        </button>
        <button type="button" className="btn primary" onClick={confirm}>
          この画像を使う
        </button>
      </div>
    </>
  );
}
