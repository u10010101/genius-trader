const U32_MAX = 0x100000000;

export class PRNG {
  constructor(seed) {
    let mixed = (seed >>> 0) || 0x6d2b79f5;
    mixed ^= mixed >>> 16;
    mixed = Math.imul(mixed, 0x7feb352d);
    mixed ^= mixed >>> 15;
    mixed = Math.imul(mixed, 0x846ca68b);
    mixed ^= mixed >>> 16;
    this.s = mixed >>> 0;
    this.spare = null;
  }

  nextU32() {
    let x = this.s >>> 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.s = x >>> 0;
    return this.s;
  }

  float() { return this.nextU32() / U32_MAX; }
  int(min, max) { return Math.floor(this.float() * (max - min + 1)) + min; }
  range(min, max) { return min + (max - min) * this.float(); }
  pick(values) { return values[this.int(0, values.length - 1)]; }

  normal() {
    if (this.spare !== null) {
      const value = this.spare;
      this.spare = null;
      return value;
    }
    let u = 0;
    let v = 0;
    while (u === 0) u = this.float();
    while (v === 0) v = this.float();
    const magnitude = Math.sqrt(-2 * Math.log(u));
    this.spare = magnitude * Math.sin(2 * Math.PI * v);
    return magnitude * Math.cos(2 * Math.PI * v);
  }
}
