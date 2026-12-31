/**
 * Identificador novo (UUID v4) usado pelo treino em andamento nas duas telas
 * (treino e aba Hoje), sem dependência nativa: usa `crypto.randomUUID` quando existe,
 * senão `crypto.getRandomValues`, senão `Math.random`. O formato é sempre UUID v4
 * válido (Adendo 12.5.2 / 13.1.1). O mesmo arquivo existe no App.
 */

type RandomSource = {
  randomUUID?: () => string;
  getRandomValues?: <T extends Uint8Array>(array: T) => T;
};

function randomSource(): RandomSource | undefined {
  const host = globalThis as unknown as { crypto?: RandomSource };
  return host.crypto;
}

function bytesToUuidV4(bytes: Uint8Array): string {
  // versão 4 e variante RFC 4122
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function bytesFromMath(): Uint8Array {
  const bytes = new Uint8Array(16);
  for (let index = 0; index < 16; index += 1) {
    bytes[index] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

export function newUuidV4(): string {
  let source: RandomSource | undefined;
  try {
    source = randomSource();
  } catch {
    source = undefined;
  }
  try {
    if (source && typeof source.randomUUID === "function") {
      return source.randomUUID();
    }
  } catch {
    // segue para a reserva
  }
  try {
    if (source && typeof source.getRandomValues === "function") {
      return bytesToUuidV4(source.getRandomValues(new Uint8Array(16)));
    }
  } catch {
    // segue para a reserva
  }
  return bytesToUuidV4(bytesFromMath());
}
