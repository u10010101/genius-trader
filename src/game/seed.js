const U32_MODULUS = 0x100000000n;
const INTEGER_PATTERN = /^[+-]?\d+$/;

export function stableTextHash(text) {
  let hash = 0x811c9dc5;
  const bytes = new TextEncoder().encode(text);
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function parseSeedInput(input) {
  const text = String(input ?? '').trim();
  if (!text) return { kind: 'random', seed: null, input: '' };
  if (INTEGER_PATTERN.test(text)) {
    const normalized = ((BigInt(text) % U32_MODULUS) + U32_MODULUS) % U32_MODULUS;
    return { kind: 'number', seed: Number(normalized), input: text };
  }
  return { kind: 'text', seed: stableTextHash(text), input: text };
}

export function seedFromCrypto() {
  const buffer = new Uint32Array(1);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(buffer);
    return buffer[0] >>> 0;
  }
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

export const SEED_RULE = '整数按 mod 2³² 归一；其他文本稳定映射。留空则安全随机。';
