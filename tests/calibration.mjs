import { generateMarket } from '../src/game/market.js'
const N = Number(process.argv[2] || 5000)
const profiles = {}
let clampSeeds = 0
for (let seed = 1; seed <= N; seed++) {
  const market = generateMarket({ seed, durationSec: 30, fps: 60 })
  profiles[market.amplitudeProfile.type] = (profiles[market.amplitudeProfile.type] || 0) + 1
  if (market.clampCount > 0) clampSeeds++
}
console.log(Object.fromEntries(Object.entries(profiles).map(([k,v]) => [k, `${(100*v/N).toFixed(2)}%`])))
console.log({ clampSeeds })
