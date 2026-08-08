import { buildEventLayer, planEvents } from './events.js'
import { expandRegimes, planAmplitudeProfile, planRegimes, regimeStep } from './regimes.js'
import { PRNG } from './prng.js'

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

export function fingerprintMarket({ prices, regimeSequence, events, amplitudeProfile }) {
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

export function generateMarket({ seed, durationSec = 30, fps = 60 } = {}) {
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
export function simulateSession(market, sellIndex = null) {
  const finalIndex = market.prices.length - 1
  const index = sellIndex === null ? finalIndex : Math.max(0, Math.min(finalIndex, sellIndex))
  return Object.freeze({ market, soldIndex: index, soldPrice: market.prices[index] })
}

export function pickDecorativeStock(seed) {
  return new PRNG((seed ^ 0x9e3779b9) >>> 0).pick(STOCKS)
}

export { PRNG }
export const MARKET_CONSTANTS = Object.freeze({ OPEN_PRICE, PRICE_FLOOR, PRICE_CAP })
