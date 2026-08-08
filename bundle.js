// ---- src/game/seed.js ----
const U32_MODULUS = 0x100000000n;
const INTEGER_PATTERN = /^[+-]?\d+$/;

function stableTextHash(text) {
  let hash = 0x811c9dc5;
  const bytes = new TextEncoder().encode(text);
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function parseSeedInput(input) {
  const text = String(input ?? '').trim();
  if (!text) return { kind: 'random', seed: null, input: '' };
  if (INTEGER_PATTERN.test(text)) {
    const normalized = ((BigInt(text) % U32_MODULUS) + U32_MODULUS) % U32_MODULUS;
    return { kind: 'number', seed: Number(normalized), input: text };
  }
  return { kind: 'text', seed: stableTextHash(text), input: text };
}

function seedFromCrypto() {
  const buffer = new Uint32Array(1);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(buffer);
    return buffer[0] >>> 0;
  }
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

const SEED_RULE = '整数按 mod 2³² 归一；其他文本稳定映射。留空则安全随机。';


// ---- src/game/prng.js ----
const U32_MAX = 0x100000000;

class PRNG {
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


// ---- src/game/regimes.js ----
const REGIME = Object.freeze({
  ACCUMULATION: 'ACCUMULATION',
  TREND: 'TREND',
  RANGE: 'RANGE',
  DISTRIBUTION: 'DISTRIBUTION',
  PANIC: 'PANIC'
});

const REGIME_LABELS = Object.freeze({
  ACCUMULATION: '吸筹',
  TREND: '趋势',
  RANGE: '震荡',
  DISTRIBUTION: '派发',
  PANIC: '恐慌'
});

const AMPLITUDE_PROFILE = Object.freeze({
  FLAT: 'FLAT',
  NORMAL: 'NORMAL',
  TREND: 'TREND',
  EXTREME: 'EXTREME'
});

const PROFILE_LABELS = Object.freeze({
  FLAT: '静水',
  NORMAL: '常规',
  TREND: '长风',
  EXTREME: '风暴'
});

// Values are reconstructed from the supplied code/document screenshots.
const PROFILE_SETTINGS = Object.freeze({
  FLAT:    { weight: 0.23, sigmaScale: 0.36, reversionScale: 4.8, eventScale: 0.24, driftRange: [0, 0.00008], eventCount: [1, 2] },
  NORMAL:  { weight: 0.42, sigmaScale: 1.00, reversionScale: 1.0, eventScale: 1.00, driftRange: [0, 0.00025], eventCount: [2, 4] },
  TREND:   { weight: 0.26, sigmaScale: 1.18, reversionScale: 0.32, eventScale: 1.35, driftRange: [0.00014, 0.00025], eventCount: [2, 3] },
  EXTREME: { weight: 0.09, sigmaScale: 1.75, reversionScale: 0.16, eventScale: 2.15, driftRange: [0.00031, 0.00048], eventCount: [2, 4] }
});

const TYPES = Object.values(REGIME);
const PARAMETERS = Object.freeze({
  ACCUMULATION: { sigma: 0.055, reversion: 0.0018, driftFactor: 0.72, volume: 0.72 },
  TREND:        { sigma: 0.075, reversion: 0.0022, driftFactor: 1.20, volume: 0.96 },
  RANGE:        { sigma: 0.068, reversion: 0.0032, driftFactor: 0.38, volume: 0.82 },
  DISTRIBUTION: { sigma: 0.090, reversion: 0.0017, driftFactor: 0.62, volume: 1.12 },
  PANIC:        { sigma: 0.130, reversion: 0.00035, driftFactor: 1.08, volume: 1.50 }
});

const TRANSITIONS = Object.freeze({
  ACCUMULATION: [REGIME.TREND, REGIME.RANGE, REGIME.DISTRIBUTION],
  TREND: [REGIME.RANGE, REGIME.DISTRIBUTION, REGIME.PANIC],
  RANGE: [REGIME.ACCUMULATION, REGIME.TREND, REGIME.DISTRIBUTION],
  DISTRIBUTION: [REGIME.RANGE, REGIME.PANIC, REGIME.ACCUMULATION],
  PANIC: [REGIME.RANGE, REGIME.ACCUMULATION, REGIME.TREND]
});

function planAmplitudeProfile(prng) {
  const roll = prng.float();
  let cumulative = 0;
  let type = AMPLITUDE_PROFILE.NORMAL;
  for (const candidate of Object.values(AMPLITUDE_PROFILE)) {
    cumulative += PROFILE_SETTINGS[candidate].weight;
    if (roll < cumulative) { type = candidate; break; }
  }
  const settings = PROFILE_SETTINGS[type];
  const direction = prng.float() < 0.5 ? -1 : 1;
  return {
    type,
    label: PROFILE_LABELS[type],
    direction,
    sigmaScale: settings.sigmaScale,
    reversionScale: settings.reversionScale,
    eventScale: settings.eventScale,
    persistentDrift: prng.range(...settings.driftRange),
    eventCount: prng.int(...settings.eventCount)
  };
}

function chooseDifferent(prng, previous) {
  return previous ? prng.pick(TRANSITIONS[previous]) : prng.pick(TYPES);
}

function planRegimes(prng, totalSteps, fps, profile) {
  const count = profile.type === AMPLITUDE_PROFILE.FLAT ? prng.int(2, 3) : prng.int(2, 4);
  const raw = Array.from({ length: count }, () => prng.range(0.75, 1.25));
  const totalWeight = raw.reduce((sum, value) => sum + value, 0);
  const segments = [];
  let cursor = 0;
  let previous = null;

  for (let i = 0; i < count; i++) {
    const remaining = totalSteps - cursor;
    const length = i === count - 1
      ? remaining
      : Math.max(fps * 4, Math.round(totalSteps * raw[i] / totalWeight));
    const type = profile.type === AMPLITUDE_PROFILE.FLAT && prng.float() < 0.65
      ? REGIME.RANGE
      : chooseDifferent(prng, previous);
    const endIndex = Math.min(totalSteps, cursor + length);
    segments.push({
      type,
      label: REGIME_LABELS[type],
      startIndex: cursor,
      endIndex,
      direction: profile.direction
    });
    previous = type;
    cursor = endIndex;
  }
  segments[segments.length - 1].endIndex = totalSteps;
  return segments;
}

function expandRegimes(segments, totalSteps) {
  const sequence = new Array(totalSteps + 1);
  for (const segment of segments) {
    for (let i = segment.startIndex; i <= segment.endIndex; i++) sequence[i] = segment.type;
  }
  return sequence;
}

function regimeStep({ segment, profile, logPrice, anchor, prng, volCluster, totalSteps }) {
  const p = PARAMETERS[segment.type];
  const z = prng.normal();
  const clustered = 0.94 * volCluster + 0.06 * (0.72 + Math.min(2.1, Math.abs(z)) * 0.48);
  const sigmaStep = p.sigma * profile.sigmaScale / Math.sqrt(totalSteps);
  const directional = profile.persistentDrift * profile.direction * p.driftFactor;
  const meanReversion = (anchor - logPrice) * p.reversion * profile.reversionScale;
  const logReturn = directional + meanReversion + sigmaStep * clustered * z;
  const volume = p.volume * clustered * (0.72 + Math.min(2.4, Math.abs(z)) * 0.42);
  return { logReturn, volume, volCluster: clustered };
}

function parametersFor(type) { return PARAMETERS[type]; }


// ---- src/game/events.js ----
const EVENT_TYPE = Object.freeze({
  LIQUIDITY_SWEEP: 'LIQUIDITY_SWEEP',
  BULL_TEST: 'BULL_TEST',
  BEAR_TEST: 'BEAR_TEST',
  COMPRESSION: 'COMPRESSION',
  SHORT_SQUEEZE: 'SHORT_SQUEEZE',
  PANIC_SELL: 'PANIC_SELL',
  DISTRIBUTION_TOP: 'DISTRIBUTION_TOP'
});

const EVENT_TYPES = Object.values(EVENT_TYPE);

const BASE_NAMES = Object.freeze({
  LIQUIDITY_SWEEP: '流动性扫描',
  BULL_TEST: '突破测试',
  BEAR_TEST: '破位测试',
  COMPRESSION: '波动压缩',
  SHORT_SQUEEZE: '逼空',
  PANIC_SELL: '恐慌抛售',
  DISTRIBUTION_TOP: '派发见顶'
});

const EVENT_HINTS = Object.freeze({
  LIQUIDITY_SWEEP: '短暂冲击，随后可能快速回收，也可能确认方向',
  BULL_TEST: '突破前高后回踩：陷阱还是延续？',
  BEAR_TEST: '跌破前低后反抽：假跌破还是续跌？',
  COMPRESSION: '波动和成交量正在收缩，方向即将选择',
  SHORT_SQUEEZE: '价格快速拉升并伴随放量',
  PANIC_SELL: '价格快速下跌并伴随放量',
  DISTRIBUTION_TOP: '多次冲高，边际动能正在减弱'
});

function addRamp(impact, start, end, total) {
  const length = Math.max(1, end - start);
  const weights = new Array(length);
  let sum = 0;
  for (let i = 0; i < length; i++) {
    const x = (i + 0.5) / length;
    weights[i] = 0.28 + Math.sin(Math.PI * x) ** 2;
    sum += weights[i];
  }
  for (let i = 0; i < length; i++) impact[start + i + 1] += total * weights[i] / sum;
}

function stage(impact, start, duration, fractions, totals) {
  let cursor = start;
  for (let i = 0; i < fractions.length; i++) {
    const end = i === fractions.length - 1
      ? start + duration
      : start + Math.max(1, Math.round(duration * fractions[i]));
    addRamp(impact, cursor, end, totals[i]);
    cursor = end;
  }
}

function outcomeFor(event) {
  if (event.type === EVENT_TYPE.LIQUIDITY_SWEEP) return event.continues ? '确认' : '回收';
  if (event.type === EVENT_TYPE.BULL_TEST || event.type === EVENT_TYPE.BEAR_TEST) return event.continues ? '延续' : '陷阱';
  if (event.type === EVENT_TYPE.COMPRESSION) return event.continues ? '突破延续' : '突破失败';
  if (event.type === EVENT_TYPE.SHORT_SQUEEZE) return event.continues ? '继续逼空' : '派发回落';
  if (event.type === EVENT_TYPE.PANIC_SELL) return event.continues ? '弱反弹续跌' : 'V 形修复';
  return event.continues ? '下破' : '重新收筹';
}

function planEvents(prng, durationSec, fps, profile) {
  const count = profile.eventCount;
  const slotWidth = durationSec / count;
  const events = [];
  for (let slot = 0; slot < count; slot++) {
    const type = prng.pick(EVENT_TYPES);
    const duration = prng.range(2.8, Math.min(4.8, slotWidth * 0.7));
    const slotStart = slot * slotWidth;
    const latest = (slot + 1) * slotWidth - duration - 0.25;
    const start = prng.range(slotStart + 0.3, Math.max(slotStart + 0.31, latest));
    const strength = prng.range(0.012, 0.032) * profile.eventScale;
    events.push({
      type,
      start,
      duration,
      startIndex: Math.round(start * fps),
      durationSteps: Math.max(4, Math.round(duration * fps)),
      direction: prng.float() < 0.5 ? -1 : 1,
      continues: prng.float() < 0.5,
      strength,
      name: BASE_NAMES[type],
      hint: EVENT_HINTS[type],
      outcome: ''
    });
  }
  return events;
}

function buildEventLayer(events, totalSteps, prng) {
  const impact = new Array(totalSteps + 1).fill(0);
  const volumeBoost = new Array(totalSteps + 1).fill(0);
  const volatilityScale = new Array(totalSteps + 1).fill(1);

  for (const event of events) {
    const s = event.startIndex;
    const d = Math.min(event.durationSteps, totalSteps - s);
    const k = event.strength;
    const dir = event.direction;
    event.outcome = outcomeFor(event);

    if (event.type === EVENT_TYPE.LIQUIDITY_SWEEP) {
      stage(impact, s, d, [0.34, 0.68, 1], [dir * k, -dir * k * 0.22, event.continues ? dir * k * 0.85 : -dir * k * 1.08]);
    } else if (event.type === EVENT_TYPE.BULL_TEST) {
      stage(impact, s, d, [0.42, 0.7, 1], [k, -k * 0.38, event.continues ? k * 0.72 : -k * 1.08]);
    } else if (event.type === EVENT_TYPE.BEAR_TEST) {
      stage(impact, s, d, [0.42, 0.7, 1], [-k, k * 0.38, event.continues ? -k * 0.72 : k * 1.08]);
    } else if (event.type === EVENT_TYPE.COMPRESSION) {
      stage(impact, s, d, [0.56, 0.76, 1], [0, dir * k * 0.7, event.continues ? dir * k * 0.85 : -dir * k * 0.28]);
      for (let i = s; i < s + Math.round(d * 0.56); i++) volatilityScale[i] = 0.34 + 0.6 * (i - s) / d;
    } else if (event.type === EVENT_TYPE.SHORT_SQUEEZE) {
      stage(impact, s, d, [0.46, 0.7, 1], [k * 1.25, -k * 0.18, event.continues ? k * 0.72 : -k * 1.32]);
    } else if (event.type === EVENT_TYPE.PANIC_SELL) {
      stage(impact, s, d, [0.46, 0.7, 1], [-k * 1.25, k * 0.26, event.continues ? -k * 0.7 : k * 1.3]);
    } else {
      stage(impact, s, d, [0.28, 0.52, 0.74, 1], [k * 0.58, -k * 0.3, k * 0.32, event.continues ? -k * 1.05 : k * 0.68]);
    }

    for (let i = s; i <= Math.min(totalSteps, s + d); i++) {
      const phase = (i - s) / Math.max(1, d);
      volumeBoost[i] += (0.32 + Math.sin(Math.PI * phase) * 0.9) * (0.75 + prng.float() * 0.22);
    }
  }

  return { impact, volumeBoost, volatilityScale, events };
}


// ---- src/game/liveAxis.js ----
const MIN_VISIBLE_RATIO = 0.08;
const RANGE_PADDING_RATIO = 0.12;

function finitePrice(value, fallback) {
  const price = Number(value);
  return Number.isFinite(price) && price > 0 ? price : fallback;
}

function calculateLiveAxis(revealedPrices, startPrice = 100) {
  const anchor = finitePrice(startPrice, 100);
  const safePrices = revealedPrices
    .map(value => finitePrice(value, anchor))
    .filter(Number.isFinite);
  const prices = safePrices.length > 0 ? safePrices : [anchor];
  const rawMin = Math.min(...prices);
  const rawMax = Math.max(...prices);
  const rawRange = rawMax - rawMin;
  const minimumSpan = Math.max(anchor * MIN_VISIBLE_RATIO, 0.01);
  const halfMinimum = minimumSpan / 2;
  const padding = rawRange * RANGE_PADDING_RATIO;
  const min = Math.max(0, Math.min(anchor - halfMinimum, rawMin - padding));
  const max = Math.max(anchor + halfMinimum, rawMax + padding);
  return Number.isFinite(min) && Number.isFinite(max) && max > min
    ? Object.freeze({ min, max, span: max - min })
    : Object.freeze({ min: anchor - halfMinimum, max: anchor + halfMinimum, span: minimumSpan });
}

function liveAxisSequence(prices, startPrice = 100) {
  return prices.map((_, index) => calculateLiveAxis(prices.slice(0, index + 1), startPrice));
}

const LIVE_AXIS_MIN_VISIBLE_RATIO = MIN_VISIBLE_RATIO;
const LIVE_AXIS_PADDING_RATIO = RANGE_PADDING_RATIO;


// ---- src/game/result.js ----
const TITLE_RULES = Object.freeze({
  opportunityFloorRate: 0.01,
  hiddenMiss: 0.005,
  hiddenWindowSec: 0.2,
  tiers: Object.freeze([
    Object.freeze({ maxMiss: 0.05, key: 'genius', label: '天才交易员' }),
    Object.freeze({ maxMiss: 0.18, key: 'stock-god', label: '股神' }),
    Object.freeze({ maxMiss: 0.40, key: 'skilled', label: '盘感高手' }),
    Object.freeze({ maxMiss: 0.70, key: 'calm', label: '冷静交易员' }),
    Object.freeze({ maxMiss: Infinity, key: 'participant', label: '市场参与者' })
  ])
})

const clampResult = (value, min, max) => Math.max(min, Math.min(max, value))

function calculateResultSummary({ startPrice = 100, principal = 10000, soldPrice, bestPrice }) {
  const shares = principal / startPrice
  const actualReturn = soldPrice / startPrice - 1
  const bestReturn = bestPrice / startPrice - 1
  const priceGap = Math.max(0, bestPrice - soldPrice)
  return {
    shares,
    actualReturn,
    bestReturn,
    priceGap,
    returnGapPoints: Math.max(0, (bestReturn - actualReturn) * 100),
    amountGap: priceGap * shares,
    pnl: actualReturn * principal
  }
}

// 以开盘价为基准衡量“错过了本局可获得上涨机会的多少”。
// 对几乎横盘的行情，用 1% 开盘价作为最小机会尺度，避免极小分母放大噪声。
function calculateNormalizedMiss({ startPrice = 100, soldPrice, bestPrice }) {
  const opportunityScale = Math.max(
    Math.max(0, bestPrice - startPrice),
    startPrice * TITLE_RULES.opportunityFloorRate
  )
  return clampResult((bestPrice - soldPrice) / opportunityScale, 0, 1)
}

function classifyTraderTitle({ normalizedMiss, nearestMaxFrames = Infinity, fps = 60, manualSold = true }) {
  if (!manualSold) {
    return Object.freeze({ key: 'holder', label: '长期主义者', hidden: false, normalizedMiss })
  }

  const hiddenWindowFrames = Math.round(TITLE_RULES.hiddenWindowSec * fps)
  if (normalizedMiss <= TITLE_RULES.hiddenMiss && nearestMaxFrames <= hiddenWindowFrames) {
    return Object.freeze({ key: 'one-move', label: '神之一手', hidden: true, normalizedMiss })
  }

  const tier = TITLE_RULES.tiers.find(item => normalizedMiss <= item.maxMiss) || TITLE_RULES.tiers.at(-1)
  return Object.freeze({ ...tier, hidden: false, normalizedMiss })
}

function evaluateTraderTitle({ prices, startPrice = 100, soldIndex, maxIndex, fps = 60, manualSold = true }) {
  const safeSoldIndex = Math.max(0, Math.min(prices.length - 1, soldIndex ?? prices.length - 1))
  const resolvedMaxIndex = maxIndex ?? prices.reduce((best, value, index, array) => value > array[best] ? index : best, 0)
  const bestPrice = prices[resolvedMaxIndex]
  const soldPrice = prices[safeSoldIndex]
  const normalizedMiss = calculateNormalizedMiss({ startPrice, soldPrice, bestPrice })

  // 若行情因价格上限等原因形成真正的平台，允许平台上的任一最高点作为时间基准。
  let nearestMaxFrames = Infinity
  for (let i = 0; i < prices.length; i++) {
    if (prices[i] === bestPrice) nearestMaxFrames = Math.min(nearestMaxFrames, Math.abs(i - safeSoldIndex))
  }

  return classifyTraderTitle({ normalizedMiss, nearestMaxFrames, fps, manualSold })
}


// ---- src/game/market.js ----




const OPEN_PRICE = 100
const PRICE_FLOOR = 8
const PRICE_CAP = 320

const STOCKS = Object.freeze([
  { code: '600519', name: '澄海智造' },
  { code: '000858', name: '白龙科技' },
  { code: '300758', name: '银星星河' },
  { code: '688111', name: '曜子引擎' },
  { code: '002415', name: '海风智造' },
  { code: '601318', name: '平安未来' },
  { code: '300059', name: '东方算法' },
  { code: '603986', name: '光芯材料' }
])

function fnv1a(text) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0').slice(0, 6).toUpperCase()
}

function fingerprintMarket({ prices, regimeSequence, events, amplitudeProfile }) {
  const priceText = prices.map(price => price.toFixed(6)).join(',')
  const eventText = events.map(event => [event.type, event.startIndex, event.durationSteps, event.direction, event.continues].join(':')).join('|')
  const profileText = amplitudeProfile ? JSON.stringify(amplitudeProfile) : ''
  return fnv1a(`${priceText}#${regimeSequence.join(',')}#${eventText}#${profileText}`)
}

function freezeMarket(market) {
  market.amplitudeProfile && Object.freeze(market.amplitudeProfile)
  market.regimeSegments.forEach(Object.freeze)
  market.events.forEach(Object.freeze)
  Object.freeze(market.prices)
  Object.freeze(market.volumes)
  Object.freeze(market.volatility)
  Object.freeze(market.regimeSequence)
  Object.freeze(market.regimeSegments)
  Object.freeze(market.events)
  return Object.freeze(market)
}

function generateMarket({ seed, durationSec = 30, fps = 60 } = {}) {
  const resolvedSeed = Number.isFinite(seed) ? seed >>> 0 : 0
  const startPrice = OPEN_PRICE
  const prng = new PRNG(resolvedSeed)
  const totalSteps = Math.floor(durationSec * fps)
  const amplitudeProfile = planAmplitudeProfile(prng)
  const regimeSegments = planRegimes(prng, totalSteps, fps, amplitudeProfile)
  const regimeSequence = expandRegimes(regimeSegments, totalSteps)
  const events = planEvents(prng, durationSec, fps, amplitudeProfile)
  const eventLayer = buildEventLayer(events, totalSteps, prng)
  const prices = new Array(totalSteps + 1)
  const volumes = new Array(totalSteps + 1).fill(0)
  const volatility = new Array(totalSteps + 1).fill(0)
  prices[0] = OPEN_PRICE

  let segmentIndex = 0
  let anchor = Math.log(OPEN_PRICE)
  let logPrice = anchor
  let volCluster = 1
  let lastReturn = 0
  let clampCount = 0

  for (let i = 1; i <= totalSteps; i++) {
    if (i > regimeSegments[segmentIndex].endIndex && segmentIndex < regimeSegments.length - 1) {
      segmentIndex += 1
      anchor = amplitudeProfile.type === 'FLAT' ? Math.log(OPEN_PRICE) : logPrice
    }
    const segment = regimeSegments[segmentIndex]
    const base = regimeStep({ segment, profile: amplitudeProfile, logPrice, anchor, prng, volCluster, totalSteps })
    volCluster = base.volCluster
    const micro = prng.normal() * 0.0016 * volCluster * amplitudeProfile.sigmaScale
    const logReturn = base.logReturn + eventLayer.impact[i] + micro
    logPrice += logReturn
    let price = Math.exp(logPrice)
    if (!Number.isFinite(price) || price < PRICE_FLOOR || price > PRICE_CAP) {
      price = Math.max(PRICE_FLOOR, Math.min(PRICE_CAP, Number.isFinite(price) ? price : OPEN_PRICE))
      logPrice = Math.log(price)
      clampCount += 1
    }
    prices[i] = price
    volumes[i] = base.volume + eventLayer.volumeBoost[i]
    volatility[i] = Math.abs(logReturn) * 100 + Math.abs(lastReturn) * 45
    lastReturn = logReturn
  }

  let maxIndex = 0
  let minIndex = 0
  for (let i = 1; i < prices.length; i++) {
    if (prices[i] > prices[maxIndex]) maxIndex = i
    if (prices[i] < prices[minIndex]) minIndex = i
  }

  const partial = { prices, regimeSequence, events: eventLayer.events, amplitudeProfile }
  return freezeMarket({
    seed: resolvedSeed,
    durationSec,
    fps,
    startPrice,
    prices,
    volumes,
    volatility,
    regimeSequence,
    regimeSegments,
    events: eventLayer.events,
    amplitudeProfile,
    pathFingerprint: fingerprintMarket(partial),
    maxIndex,
    minIndex,
    clampCount,
    floorHits: prices.filter(price => price === PRICE_FLOOR).length
  })
}

// 卖出只记录不可变市场中的成交点，绝不生成或改写后续行情。
function simulateSession(market, sellIndex = null) {
  const finalIndex = market.prices.length - 1
  const index = sellIndex === null ? finalIndex : Math.max(0, Math.min(finalIndex, sellIndex))
  return Object.freeze({ market, soldIndex: index, soldPrice: market.prices[index] })
}

function pickDecorativeStock(seed) {
  return new PRNG((seed ^ 0x9e3779b9) >>> 0).pick(STOCKS)
}

const MARKET_CONSTANTS = Object.freeze({ OPEN_PRICE, PRICE_FLOOR, PRICE_CAP })


// ---- src/game/renderer.js ----
function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

function resizeCanvasToDisplaySize(canvas) {
  const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  const { width, height } = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.floor(width * dpr));
  const h = Math.max(1, Math.floor(height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return { w, h, dpr };
}
function mapX(index, count, width, left, right) { return count <= 1 ? left : left + (index / (count - 1)) * (width - left - right); }
function mapY(price, min, max, height, top, bottom = top) { return top + (1 - (price - min) / (max - min)) * (height - top - bottom); }

function drawGridAndAxes(ctx, width, height, left, right, top, bottom, min, max, dpr, fullDuration = 30) {
  ctx.save();
  ctx.strokeStyle = 'rgba(183, 198, 229, .07)';
  ctx.lineWidth = Math.max(1, .65 * dpr);
  ctx.font = `${Math.max(8, 8.5*dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = 'rgba(151, 166, 195, .46)';
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const rows = 4;
  for (let i = 0; i <= rows; i++) {
    const ratio = i / rows, y = top + (height - top - bottom) * ratio;
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(width - right, y); ctx.stroke();
    const value = max - (max - min) * ratio;
    ctx.fillText(value.toFixed(1), 7*dpr, y);
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  const cols = 3;
  for (let i = 0; i <= cols; i++) {
    const ratio = i / cols, x = left + (width - left - right) * ratio;
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, height - bottom); ctx.stroke();
    ctx.fillText(`${Math.round(fullDuration*ratio)}s`, x, height - 5*dpr);
  }
  ctx.restore();
}

function drawVolumes(ctx, values, visibleIndex, width, height, left, right, bottom, color, dpr) {
  const revealed = values.slice(0, visibleIndex + 1), max = Math.max(1, ...revealed), stride = Math.max(1, Math.floor(values.length / 88)), chartWidth = width - left - right;
  ctx.save();
  for (let i = 0; i <= visibleIndex; i += stride) {
    const barHeight = (values[i] / max) * height * .07, age = Math.max(0, visibleIndex - i) / Math.max(1, visibleIndex), alpha = .018 + (1 - age) * .042;
    ctx.fillStyle = color.replace('ALPHA', alpha.toFixed(3));
    ctx.fillRect(mapX(i, values.length, width, left, right), height - bottom - barHeight, Math.max(1, chartWidth / 96), barHeight);
  }
  ctx.restore();
}
function drawDot(ctx, x, y, color, dpr) { ctx.save();ctx.shadowColor=color;ctx.shadowBlur=9*dpr;ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,3.1*dpr,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;ctx.fillStyle='rgba(255,255,255,.92)';ctx.beginPath();ctx.arc(x,y,1.05*dpr,0,Math.PI*2);ctx.fill();ctx.restore(); }
function drawSellMarker(ctx, x, y, dpr) { ctx.save();ctx.strokeStyle='rgba(244,216,120,.8)';ctx.fillStyle='rgba(244,216,120,.12)';ctx.lineWidth=Math.max(1,dpr);ctx.shadowColor='rgba(244,216,120,.45)';ctx.shadowBlur=8*dpr;ctx.beginPath();ctx.arc(x,y,5.8*dpr,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.restore(); }
function tracePath(ctx, prices, end, width, height, left, right, top, bottom, min, max, start=0) { ctx.beginPath();for(let i=start;i<=end;i++){const x=mapX(i,prices.length,width,left,right),y=mapY(prices[i],min,max,height,top,bottom);if(i===start)ctx.moveTo(x,y);else ctx.lineTo(x,y);} }

function renderChart({ canvas, prices, volumes, startPrice = 100, visibleIndex, soldIndex = null, liveAxis }) {
  if (!canvas) return;
  const ctx=canvas.getContext('2d'),{w,h,dpr}=resizeCanvasToDisplaySize(canvas),left=Math.floor(37*dpr),right=Math.floor(13*dpr),top=Math.floor(18*dpr),bottom=Math.floor(27*dpr),v=clamp(visibleIndex,0,prices.length-1);
  let min=liveAxis?.min,max=liveAxis?.max;
  if(!Number.isFinite(min)||!Number.isFinite(max)||max<=min){const shown=prices.slice(0,v+1);min=Math.min(...shown);max=Math.max(...shown);const rangePad=Math.max(4,(max-min)*.14);min-=rangePad;max+=rangePad;}
  const background=ctx.createLinearGradient(0,0,0,h);background.addColorStop(0,'rgb(11, 19, 41)');background.addColorStop(1,'rgb(7, 13, 29)');ctx.fillStyle=background;ctx.fillRect(0,0,w,h);
  drawGridAndAxes(ctx,w,h,left,right,top,bottom,min,max,dpr,30);
  const isUp=prices[v]>=startPrice,lineColor=isUp?'rgb(255, 90, 98)':'rgb(43, 197, 132)';
  drawVolumes(ctx,volumes,v,w,h,left,right,bottom,isUp?'rgba(255,90,98,ALPHA)':'rgba(43,197,132,ALPHA)',dpr);
  const openY=mapY(startPrice,min,max,h,top,bottom);ctx.save();ctx.setLineDash([3*dpr,5*dpr]);ctx.strokeStyle='rgba(230,235,248,.14)';ctx.lineWidth=Math.max(1,.75*dpr);ctx.beginPath();ctx.moveTo(left,openY);ctx.lineTo(w-right,openY);ctx.stroke();ctx.restore();
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=Math.max(1.35,1.42*dpr);ctx.strokeStyle=lineColor;ctx.shadowColor=lineColor;ctx.shadowBlur=4*dpr;tracePath(ctx,prices,v,w,h,left,right,top,bottom,min,max);ctx.stroke();ctx.restore();
  const cx=mapX(v,prices.length,w,left,right),cy=mapY(prices[v],min,max,h,top,bottom);drawDot(ctx,cx,cy,lineColor,dpr);
  if(soldIndex!=null&&soldIndex<=v){const sx=mapX(soldIndex,prices.length,w,left,right),sy=mapY(prices[soldIndex],min,max,h,top,bottom);drawSellMarker(ctx,sx,sy,dpr);}
}

function renderResultWaveform({ canvas, prices, soldIndex, maxIndex, startPrice = 100 }) {
  if(!canvas||!prices?.length)return;
  const ctx=canvas.getContext('2d'),{w,h,dpr}=resizeCanvasToDisplaySize(canvas),left=38*dpr,right=14*dpr,top=20*dpr,bottom=28*dpr,rawMin=Math.min(...prices),rawMax=Math.max(...prices),span=Math.max(.001,rawMax-rawMin),min=rawMin-span*.13,max=rawMax+span*.13;
  const bg=ctx.createLinearGradient(0,0,0,h);bg.addColorStop(0,'rgb(11,19,41)');bg.addColorStop(1,'rgb(7,13,29)');ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);drawGridAndAxes(ctx,w,h,left,right,top,bottom,min,max,dpr,30);
  ctx.save();ctx.lineWidth=Math.max(1.4,1.5*dpr);ctx.lineJoin='round';ctx.lineCap='round';
  for(let i=1;i<prices.length;i++){
    const x0=mapX(i-1,prices.length,w,left,right),y0=mapY(prices[i-1],min,max,h,top,bottom),x1=mapX(i,prices.length,w,left,right),y1=mapY(prices[i],min,max,h,top,bottom),mid=(prices[i-1]+prices[i])/2;
    ctx.strokeStyle=mid>=startPrice?'#ff5a62':'#2bc584';ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=2*dpr;ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();
  }
  ctx.restore();
  function point(index,color,text,diamond=false){if(index==null)return;const x=mapX(index,prices.length,w,left,right),y=mapY(prices[index],min,max,h,top,bottom);ctx.save();ctx.shadowColor=color;ctx.shadowBlur=8*dpr;ctx.fillStyle=color;if(diamond){const r=6*dpr;ctx.translate(x,y);ctx.rotate(Math.PI/4);ctx.fillRect(-r/2,-r/2,r,r)}else{ctx.beginPath();ctx.arc(x,y,3.8*dpr,0,Math.PI*2);ctx.fill()}ctx.restore();ctx.save();ctx.font=`700 ${Math.floor(9*dpr)}px ui-sans-serif,system-ui`;ctx.textAlign=x>w*.78?'right':'left';ctx.textBaseline='bottom';ctx.fillStyle=color;ctx.fillText(text,x+(x>w*.78?-8:8)*dpr,y-5*dpr);ctx.restore();}
  point(soldIndex,'#f4f7fb','我');point(maxIndex,'#f4d878','优',true);
}


// ---- src/app.js ----






const $ = s => document.querySelector(s)
const el = {
  startScreen: $('#startScreen'), playScreen: $('#playScreen'), resultScreen: $('#resultScreen'),
  seedForm: $('#seedForm'), seedInput: $('#seedInput'), stockName: $('#stockName'), stockCode: $('#stockCode'),
  countdown: $('#countdown'), timerRing: $('#timerRing'), displayPrice: $('#displayPrice'), currentReturn: $('#currentReturn'), priceDirection: $('#priceDirection'),
  chart: $('#chart'), chartCard: $('#chartCard'), sellBtn: $('#sellBtn'), sellMain: $('#sellMain'), sellFlash: $('#sellFlash'), captureWash: $('#captureWash'),
  resultTitle: $('#resultTitle'), resultActual: $('#resultActual'), resultBest: $('#resultBest'), resultChart: $('#resultChart'), resultSeed: $('#resultSeed'), newSeedBtn: $('#newSeedBtn')
}
let phase='start', market=null, t0=0, soldIndex=null, soldPrice=null, manualSold=false, freezeUntilMs=0, freezePrice=null, raf=0, audioCtx=null, lastTick={i:0,p:100}
const limit=(v,a,b)=>Math.max(a,Math.min(b,v))
const pct=v=>`${v>=0?'+':''}${(v*100).toFixed(2)}%`
const price=v=>Number(v).toFixed(2)

function show(name){
  phase=name
  el.startScreen.hidden=name!=='start'
  el.playScreen.hidden=name!=='play'
  el.resultScreen.hidden=name!=='result'
  document.body.dataset.phase=name
  window.scrollTo({top:0,behavior:'auto'})
}
function primeAudio(){try{audioCtx ||= new(window.AudioContext||window.webkitAudioContext)();if(audioCtx.state==='suspended')audioCtx.resume()}catch{}}
function playClick(){try{primeAudio();const osc=audioCtx.createOscillator(),amp=audioCtx.createGain();osc.type='triangle';osc.frequency.setValueAtTime(720,audioCtx.currentTime);osc.frequency.exponentialRampToValueAtTime(520,audioCtx.currentTime+.025);amp.gain.setValueAtTime(.012,audioCtx.currentTime);amp.gain.exponentialRampToValueAtTime(.0001,audioCtx.currentTime+.032);osc.connect(amp).connect(audioCtx.destination);osc.start();osc.stop(audioCtx.currentTime+.035)}catch{}}
function openMarket(seed){
  market=generateMarket({seed,durationSec:30,fps:60})
  soldIndex=null;soldPrice=null;manualSold=false;freezePrice=null;freezeUntilMs=0;lastTick={i:0,p:100}
  const stock=pickDecorativeStock(seed)
  el.stockName.textContent=stock.name
  el.stockCode.textContent=stock.code
  return market
}
function startGame(event){
  event?.preventDefault?.();primeAudio()
  const parsed=parseSeedInput(el.seedInput.value), seed=parsed.kind==='random'?seedFromCrypto():parsed.seed
  openMarket(seed);t0=performance.now();el.sellBtn.disabled=false;el.sellMain.textContent='卖出';el.sellFlash.classList.remove('show');el.captureWash.classList.remove('show');el.chartCard.classList.remove('capture')
  show('play');playClick();if(navigator.vibrate)navigator.vibrate([12,16,12]);cancelAnimationFrame(raf);raf=requestAnimationFrame(loop)
}
function sell(){
  if(!market||soldIndex!==null||phase!=='play')return
  primeAudio();const elapsed=limit((performance.now()-t0)/1000,0,market.durationSec),visibleIndex=limit(Math.floor(elapsed*market.fps),0,market.prices.length-1)
  soldIndex=visibleIndex;soldPrice=market.prices[visibleIndex];manualSold=true;freezePrice=soldPrice;freezeUntilMs=performance.now()+280
  el.sellBtn.disabled=true;el.sellMain.textContent='已卖出';el.sellFlash.classList.add('show');el.captureWash.classList.add('show');el.chartCard.classList.add('capture')
  setTimeout(()=>el.captureWash.classList.remove('show'),150)
  setTimeout(()=>{el.sellFlash.classList.remove('show');el.chartCard.classList.remove('capture')},430)
  playClick();if(navigator.vibrate)navigator.vibrate([20,10,20])
}
function loop(time){
  if(phase!=='play'||!market)return
  const elapsed=limit((time-t0)/1000,0,market.durationSec),visibleIndex=limit(Math.floor(elapsed*market.fps),0,market.prices.length-1),currentPrice=market.prices[visibleIndex]||100,display=freezePrice!==null&&time<freezeUntilMs?freezePrice:currentPrice,ret=currentPrice/market.startPrice-1
  if(visibleIndex!==lastTick.i){const d=currentPrice-lastTick.p;lastTick={i:visibleIndex,p:currentPrice};el.priceDirection.textContent=d>0?'▲':d<0?'▼':'•';el.priceDirection.className=`direction ${d>0?'up':d<0?'down':''}`}
  el.displayPrice.textContent=price(display);el.displayPrice.className=ret>=0?'up':'down';el.currentReturn.textContent=pct(ret);el.currentReturn.className=`market-return ${ret>=0?'up':'down'}`
  const remain=Math.max(0,market.durationSec-elapsed);el.countdown.textContent=remain.toFixed(1);el.timerRing.classList.toggle('urgent',remain<=5)
  const axis=calculateLiveAxis(market.prices.slice(0,visibleIndex+1),market.startPrice)
  renderChart({canvas:el.chart,prices:market.prices,volumes:market.volumes,startPrice:market.startPrice,visibleIndex,soldIndex,liveAxis:axis})
  if(elapsed>=market.durationSec){settle();return}
  raf=requestAnimationFrame(loop)
}
function settle(){const finalIndex=market.prices.length-1,settleIndex=soldIndex===null?finalIndex:soldIndex;soldIndex=settleIndex;soldPrice=market.prices[settleIndex];showResult()}
function showResult(){cancelAnimationFrame(raf);const bestPrice=market.prices[market.maxIndex],s=calculateResultSummary({startPrice:market.startPrice,principal:10000,soldPrice,bestPrice}),title=evaluateTraderTitle({prices:market.prices,startPrice:market.startPrice,soldIndex,maxIndex:market.maxIndex,fps:market.fps,manualSold});el.resultTitle.textContent=title.label;el.resultTitle.className=`trader-title title-${title.key} ${title.hidden?'secret':''}`;el.resultActual.textContent=pct(s.actualReturn);el.resultActual.className=s.actualReturn>=0?'up':'down';el.resultBest.textContent=pct(s.bestReturn);el.resultSeed.textContent=`SEED  ${market.seed}`;show('result');requestAnimationFrame(()=>renderResultWaveform({canvas:el.resultChart,prices:market.prices,soldIndex,maxIndex:market.maxIndex,startPrice:market.startPrice}))}
function newGame(){playClick();el.seedInput.value='';show('start')}
el.seedForm.addEventListener('submit',startGame);el.sellBtn.addEventListener('click',sell);el.newSeedBtn.addEventListener('click',newGame);window.addEventListener('resize',()=>{if(phase==='result'&&market)renderResultWaveform({canvas:el.resultChart,prices:market.prices,soldIndex,maxIndex:market.maxIndex,startPrice:market.startPrice})})

function startDebug(){
  const params=new URLSearchParams(window.location.search)
  if(!params.get('debug')){show('start');return}
  const parsed=parseSeedInput(params.get('seed')||'123456789'), committed=openMarket(parsed.seed), debugElapsed=limit(Number(params.get('elapsed'))||12,0,30), sellSec=Number(params.get('sell'))
  if(Number.isFinite(sellSec)&&sellSec>=0&&sellSec<=debugElapsed){soldIndex=Math.floor(sellSec*committed.fps);soldPrice=committed.prices[soldIndex];manualSold=true;el.sellBtn.disabled=true;el.sellMain.textContent='已卖出'}else{el.sellBtn.disabled=false;el.sellMain.textContent='卖出'}
  t0=performance.now()-debugElapsed*1000;show('play');cancelAnimationFrame(raf);raf=requestAnimationFrame(loop)
}
startDebug()
