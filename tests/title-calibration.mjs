import { generateMarket } from '../src/game/market.js'
import { calculateNormalizedMiss, classifyTraderTitle } from '../src/game/result.js'

const seedCount = Number(process.env.SEEDS || 3000)
const counts = new Map([
  ['one-move', 0], ['genius', 0], ['stock-god', 0], ['skilled', 0], ['calm', 0], ['participant', 0]
])
const profileCounts = new Map()
let total = 0

for (let seed = 1; seed <= seedCount; seed++) {
  const market = generateMarket({ seed, durationSec: 30, fps: 60 })
  const bestPrice = market.prices[market.maxIndex]
  const exactMaxima = []
  for (let i = 0; i < market.prices.length; i++) if (market.prices[i] === bestPrice) exactMaxima.push(i)

  const profile = market.amplitudeProfile.type
  if (!profileCounts.has(profile)) profileCounts.set(profile, new Map([...counts].map(([key]) => [key, 0])))

  // 把每一帧都视为一次“均匀随机卖出”的候选时刻；这是称号稀有度基线，不是玩家行为模型。
  for (let soldIndex = 0; soldIndex < market.prices.length; soldIndex++) {
    const normalizedMiss = calculateNormalizedMiss({
      startPrice: market.startPrice,
      soldPrice: market.prices[soldIndex],
      bestPrice
    })
    let nearestMaxFrames = Infinity
    for (const index of exactMaxima) nearestMaxFrames = Math.min(nearestMaxFrames, Math.abs(index - soldIndex))
    const title = classifyTraderTitle({ normalizedMiss, nearestMaxFrames, fps: market.fps, manualSold: true })
    counts.set(title.key, counts.get(title.key) + 1)
    const pc = profileCounts.get(profile); pc.set(title.key, pc.get(title.key) + 1)
    total++
  }
}

const pct = n => `${(100 * n / total).toFixed(3)}%`
console.log(`Seeds: ${seedCount}; candidate sell frames: ${total}`)
for (const [key, count] of counts) console.log(`${key.padEnd(12)} ${pct(count)} (${count})`)
console.log('\nBy amplitude profile:')
for (const [profile, pc] of profileCounts) {
  const subtotal = [...pc.values()].reduce((a, b) => a + b, 0)
  const row = [...pc].map(([key, n]) => `${key}=${(100*n/subtotal).toFixed(2)}%`).join('  ')
  console.log(`${profile.padEnd(8)} ${row}`)
}
