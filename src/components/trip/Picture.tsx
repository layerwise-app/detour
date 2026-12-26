import type { Photo } from '~/lib/trip/types';

export const SAMPLE_WIDTHS = [480, 960, 1600] as const;

/** A photo from public/photos in 3 sizes, or an uploaded one through the access check. */
export function Picture({ photo, sizes, eager, token }: { photo: Photo; sizes: string; eager?: boolean; token?: string }) {
  const sample = photo.key.startsWith('sample:') ? photo.key.slice(7) : null;
  const src = sample ? `/photos/${sample}-960.webp` : `/api/photo/${photo.id}${token ? `?r=${token}` : ''}`;
  return (
    <img
      src={src} srcSet={sample ? SAMPLE_WIDTHS.map((w) => `/photos/${sample}-${w}.webp ${w}w`).join(', ') : undefined}
      sizes={sample ? sizes : undefined} alt={photo.alt} width={photo.width} height={photo.height}
      loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : undefined} decoding='async'
      style={{ objectPosition: photo.focus }}
    />
  );
}
