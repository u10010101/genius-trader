export const EVENT_TYPE = Object.freeze({
  LIQUIDITY_SWEEP: 'LIQUIDITY_SWEEP',
  BULL_TEST: 'BULL_TEST',
  BEAR_TEST: 'BEAR_TEST',
  COMPRESSION: 'COMPRESSION',
  SHORT_SQUEEZE: 'SHORT_SQUEEZE',
  PANIC_SELL: 'PANIC_SELL',
  DISTRIBUTION_TOP: 'DISTRIBUTION_TOP'
});

export const EVENT_TYPES = Object.values(EVENT_TYPE);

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

export function planEvents(prng, durationSec, fps, profile) {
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

export function buildEventLayer(events, totalSteps, prng) {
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
