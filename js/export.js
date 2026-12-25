// تصدير صورة الغرفة بدقة عالية 1408×1760 بصيغة PNG
import { stickerSrc } from "../data/rooms.js";

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to load " + src));
    img.src = src;
  });
}

export async function exportRoomPNG({ room, mode, guidedPlacedIds, freeItems }) {
  const W = 1408;
  const H = 1760;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  const bgImg = await loadImg(room.bg);
  ctx.drawImage(bgImg, 0, 0, W, H);

  let renderList = [];
  if (mode === "guided") {
    const set = new Set(guidedPlacedIds);
    renderList = room.pieces
      .filter((p) => set.has(p.id))
      .sort((a, b) => a.z - b.z)
      .map((p) => ({
        src: stickerSrc(room.id, p.id),
        x: p.x,
        y: p.y,
        w: p.w,
        flip: !!p.flip,
      }));
  } else {
    renderList = [...freeItems]
      .sort((a, b) => (a.z ?? 10) - (b.z ?? 10))
      .map((item) => ({
        src: stickerSrc(room.id, item.pieceId),
        x: item.x,
        y: item.y,
        w: item.w,
        flip: !!item.flip,
      }));
  }

  for (const item of renderList) {
    try {
      const img = await loadImg(item.src);
      const drawW = (item.w / 100) * W;
      const drawH = drawW * (img.naturalHeight / img.naturalWidth);
      const cx = (item.x / 100) * W;
      const cy = (item.y / 100) * H;
      ctx.save();
      ctx.translate(cx, cy);
      if (item.flip) ctx.scale(-1, 1);
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    } catch {
      // skip missing
    }
  }

  const dataUrl = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `malak-world-${room.id}-${mode}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return dataUrl;
}
