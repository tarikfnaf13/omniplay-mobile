// Minimal "stored" (uncompressed) ZIP writer, used to keep a PS1 .cue sheet and its .bin tracks
// together as one library entry. EmulatorJS unpacks the zip and boots the .cue inside it.
// Files are referenced, not copied: the result is a Blob built from the original File slices.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

const CHUNK = 8 * 1024 * 1024;

/** CRC-32 of a File/Blob, read in chunks so large disc images never sit in memory at once. */
async function crc32(blob, onProgress) {
  let c = 0xFFFFFFFF;
  for (let off = 0; off < blob.size; off += CHUNK) {
    const b = new Uint8Array(await blob.slice(off, off + CHUNK).arrayBuffer());
    for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
    onProgress?.(Math.min(off + CHUNK, blob.size));
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

/**
 * Builds a stored ZIP from [{name, blob}]. Sizes must stay under 4 GB each (no ZIP64), which
 * covers every CD-based game. `onProgress(doneBytes, totalBytes)` reports the CRC pass.
 */
export async function storeZip(entries, onProgress) {
  const total = entries.reduce((n, e) => n + e.blob.size, 0);
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0, done = 0;
  for (const { name, blob } of entries) {
    if (blob.size >= 0xFFFFFFFF) throw new Error(`${name} is too large`);
    const crc = await crc32(blob, (d) => onProgress?.(done + d, total));
    done += blob.size;
    const fname = enc.encode(name);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034B50, true);
    local.setUint16(4, 10, true);                    // version needed
    local.setUint16(6, 0x0800, true);                // UTF-8 names
    local.setUint32(14, crc, true);
    local.setUint32(18, blob.size, true);
    local.setUint32(22, blob.size, true);
    local.setUint16(26, fname.length, true);
    parts.push(local.buffer, fname, blob);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014B50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 10, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, blob.size, true);
    cen.setUint32(24, blob.size, true);
    cen.setUint16(28, fname.length, true);
    cen.setUint32(42, offset, true);
    central.push(cen.buffer, fname);
    offset += 30 + fname.length + blob.size;
  }
  const cenSize = central.reduce((n, p) => n + (p.byteLength ?? p.length), 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054B50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, cenSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: "application/zip" });
}

/** File names a .cue sheet refers to (FILE "x.bin" BINARY). */
export function cueTracks(text) {
  return [...text.matchAll(/^\s*FILE\s+(?:"([^"]+)"|(\S+))/gim)].map((m) => (m[1] || m[2]).split(/[\\/]/).pop());
}
