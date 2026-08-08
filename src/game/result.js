export const TITLE_RULES = Object.freeze({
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

export function calculateResultSummary({ startPrice = 100, principal = 10000, soldPrice, bestPrice }) {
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
export function calculateNormalizedMiss({ startPrice = 100, soldPrice, bestPrice }) {
  const opportunityScale = Math.max(
    Math.max(0, bestPrice - startPrice),
    startPrice * TITLE_RULES.opportunityFloorRate
  )
  return clampResult((bestPrice - soldPrice) / opportunityScale, 0, 1)
}

export function classifyTraderTitle({ normalizedMiss, nearestMaxFrames = Infinity, fps = 60, manualSold = true }) {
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

export function evaluateTraderTitle({ prices, startPrice = 100, soldIndex, maxIndex, fps = 60, manualSold = true }) {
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
