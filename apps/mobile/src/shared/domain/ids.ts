/**
 * Offline-safe RFC 9562 UUID v7 generator (48-bit Unix epoch ms + 74 random bits).
 * Sortable by creation time and safe across disconnected devices (docs/DATABASE.md §2).
 */
function fillRandomBytes(buffer: Uint8Array<ArrayBuffer>): void {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(buffer);
    return;
  }
  for (let i = 0; i < buffer.length; i += 1) {
    buffer[i] = Math.floor(Math.random() * 256);
  }
}

const HEX: readonly string[] = Array.from({ length: 256 }, (_, index) =>
  index.toString(16).padStart(2, '0'),
);

export function createUuidV7(nowMs: number = Date.now()): string {
  const bytes = new Uint8Array(16);
  fillRandomBytes(bytes);

  const timestamp = BigInt(Math.max(0, Math.trunc(nowMs)));
  bytes[0] = Number((timestamp >> 40n) & 0xffn);
  bytes[1] = Number((timestamp >> 32n) & 0xffn);
  bytes[2] = Number((timestamp >> 24n) & 0xffn);
  bytes[3] = Number((timestamp >> 16n) & 0xffn);
  bytes[4] = Number((timestamp >> 8n) & 0xffn);
  bytes[5] = Number(timestamp & 0xffn);

  // Version 7 (0111xxxx) and RFC 4122/9562 variant (10xxxxxx)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  return (
    `${HEX[bytes[0] ?? 0]}${HEX[bytes[1] ?? 0]}${HEX[bytes[2] ?? 0]}${HEX[bytes[3] ?? 0]}-` +
    `${HEX[bytes[4] ?? 0]}${HEX[bytes[5] ?? 0]}-` +
    `${HEX[bytes[6] ?? 0]}${HEX[bytes[7] ?? 0]}-` +
    `${HEX[bytes[8] ?? 0]}${HEX[bytes[9] ?? 0]}-` +
    `${HEX[bytes[10] ?? 0]}${HEX[bytes[11] ?? 0]}${HEX[bytes[12] ?? 0]}${HEX[bytes[13] ?? 0]}${HEX[bytes[14] ?? 0]}${HEX[bytes[15] ?? 0]}`
  );
}
