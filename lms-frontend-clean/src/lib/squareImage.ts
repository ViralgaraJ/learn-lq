/** Image types the photo endpoints accept (the backend checks the bytes too). */
export const PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
/** Before resizing; what's uploaded is ~20–80 KB. */
export const MAX_PHOTO_SOURCE_BYTES = 10 * 1024 * 1024;

/** Centre-crops to a square and scales to `size` px, so the upload is small whatever the camera. */
export async function toSquare(file: File, size = 256): Promise<{ blob: Blob; preview: string }> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser could not process this image.');
  ctx.fillStyle = '#ffffff'; // transparent PNGs get a white background
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.88));
  if (!blob) throw new Error('Your browser could not process this image.');
  return { blob, preview: canvas.toDataURL('image/jpeg', 0.88) };
}
