import { generateMarket, pickDecorativeStock } from '../src/game/market.js'
import { parseSeedInput } from '../src/game/seed.js'
import { calculateLiveAxis } from '../src/game/liveAxis.js'
for (const seed of [0,1,42,123456789,0xffffffff]) {
  const a = generateMarket({ seed, durationSec: 30, fps: 60 })
  const b = generateMarket({ seed, durationSec: 30, fps: 60 })
  if (a.prices.length !== 1801) throw new Error(`bad length ${seed}`)
  if (a.pathFingerprint !== b.pathFingerprint) throw new Error(`not deterministic ${seed}`)
  if (a.prices.some(v => !Number.isFinite(v) || v < 8 || v > 320)) throw new Error(`bad price ${seed}`)
  calculateLiveAxis(a.prices.slice(0, 50), 100)
  pickDecorativeStock(seed)
}
if (parseSeedInput('abc').seed !== parseSeedInput('abc').seed) throw new Error('text seed unstable')
console.log('smoke ok')
