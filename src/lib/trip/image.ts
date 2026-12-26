/** Reads the first bytes, not the file name. */
export function imageType(b: Uint8Array): 'jpeg' | 'png' | 'webp' | null {
  const has = (at: number, ...bytes: number[]) => bytes.every((v, i) => b[at + i] === v);
  if (has(0, 0xff, 0xd8, 0xff)) return 'jpeg';
  if (has(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  if (has(0, 0x52, 0x49, 0x46, 0x46) && has(8, 0x57, 0x45, 0x42, 0x50)) return 'webp';
  return null;
}

const join = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

/** Removes EXIF, XMP, IPTC, comments, and text chunks, which can hold a location. Pixels stay as they are. */
export function stripMetadata(b: Uint8Array): Uint8Array {
  const type = imageType(b);
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (type === 'jpeg') {
    const keep = [b.subarray(0, 2)];
    let at = 2;
    while (at + 4 <= b.length && b[at] === 0xff) {
      const marker = b[at + 1]!;
      if (marker === 0xff) {
        at++;
        continue;
      }
      if (marker === 0xda) break;
      const size = 2 + view.getUint16(at + 2);
      // Keep JFIF (E0), color profile (E2), and Adobe color info (EE).
      const app = marker >= 0xe0 && marker <= 0xef && ![0xe0, 0xe2, 0xee].includes(marker);
      if (!app && marker !== 0xfe) keep.push(b.subarray(at, at + size));
      at += size;
    }
    return join([...keep, b.subarray(at)]);
  }
  if (type === 'png') {
    const keep = [b.subarray(0, 8)];
    for (let at = 8; at + 12 <= b.length; ) {
      const size = 12 + view.getUint32(at);
      const name = String.fromCharCode(...b.subarray(at + 4, at + 8));
      if (!['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME'].includes(name)) keep.push(b.subarray(at, at + size));
      at += size;
      if (name === 'IEND') break;
    }
    return join(keep);
  }
  if (type === 'webp') {
    const keep: Uint8Array[] = [];
    for (let at = 12; at + 8 <= b.length; ) {
      const size = view.getUint32(at + 4, true);
      const end = Math.min(b.length, at + 8 + size + (size % 2));
      const name = String.fromCharCode(...b.subarray(at, at + 4));
      if (name !== 'EXIF' && name !== 'XMP ') {
        const chunk = b.slice(at, end);
        if (name === 'VP8X') chunk[8]! &= ~0b1100;
        keep.push(chunk);
      }
      at = end;
    }
    const body = join(keep);
    const head = b.slice(0, 12);
    new DataView(head.buffer).setUint32(4, body.length + 4, true);
    return join([head, body]);
  }
  return b;
}
