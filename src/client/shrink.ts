import { config } from '~/config';

/**
 * Redraws a photo at a sensible size. Drawing it again also leaves behind
 * everything that was hidden in the file, including where it was taken.
 */
export async function shrink(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Use a JPEG, PNG, or WebP photo.');
  if (file.size > config.limits.photoBytes) throw new Error('Photos can be up to 10 MB.');
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('That file could not be read as a photo.');
  });
  const scale = Math.min(1, config.limits.photoEdge / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const make = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.86));
  // Browsers that cannot write WebP answer with PNG; JPEG is smaller for photos.
  let blob = await make('image/webp');
  if (blob?.type !== 'image/webp') blob = await make('image/jpeg');
  if (!blob) throw new Error('That photo could not be resized.');
  return { blob, width: canvas.width, height: canvas.height };
}
