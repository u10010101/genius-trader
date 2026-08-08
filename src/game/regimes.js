export const REGIME = Object.freeze({
  ACCUMULATION: 'ACCUMULATION',
  TREND: 'TREND',
  RANGE: 'RANGE',
  DISTRIBUTION: 'DISTRIBUTION',
  PANIC: 'PANIC'
});

export const REGIME_LABELS = Object.freeze({
  ACCUMULATION: '吸筹',
  TREND: '趋势',
  RANGE: '震荡',
  DISTRIBUTION: '派发',
  PANIC: '恐慌'
});

export const AMPLITUDE_PROFILE = Object.freeze({
  FLAT: 'FLAT',
  NORMAL: 'NORMAL',
  TREND: 'TREND',
  EXTREME: 'EXTREME'
});

export const PROFILE_LABELS = Object.freeze({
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

export function planAmplitudeProfile(prng) {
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

export function planRegimes(prng, totalSteps, fps, profile) {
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

export function expandRegimes(segments, totalSteps) {
  const sequence = new Array(totalSteps + 1);
  for (const segment of segments) {
    for (let i = segment.startIndex; i <= segment.endIndex; i++) sequence[i] = segment.type;
  }
  return sequence;
}

export function regimeStep({ segment, profile, logPrice, anchor, prng, volCluster, totalSteps }) {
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

export function parametersFor(type) { return PARAMETERS[type]; }
