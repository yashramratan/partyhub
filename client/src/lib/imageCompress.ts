/**
 * Resize and compress a user-selected image file client-side so it fits comfortably
 * inside the Socket.IO 500 KB payload limit (< 150 KB target).
 */
export async function compressImageFile(
  file: File,
  maxWidth = 800,
  maxBytes = 145_000
): Promise<string> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Kan afbeelding niet laden."));
      el.src = bitmapUrl;
    });

    const scale = Math.min(1, maxWidth / Math.max(1, img.width));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context niet beschikbaar.");
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Try WebP first, fall back to JPEG if needed
    for (const mime of ["image/webp", "image/jpeg"]) {
      for (const quality of [0.78, 0.62, 0.45, 0.3]) {
        const dataUrl = canvas.toDataURL(mime, quality);
        if (dataUrl.startsWith(`data:${mime}`) && dataUrl.length <= maxBytes * 1.37) {
          return dataUrl;
        }
      }
    }

    // Final fallback at smaller resolution
    canvas.width = Math.round(targetW * 0.65);
    canvas.height = Math.round(targetH * 0.65);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.5);
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
