const MIN_VISIBLE_RATIO = 0.08;
const RANGE_PADDING_RATIO = 0.12;

function finitePrice(value, fallback) {
  const price = Number(value);
  return Number.isFinite(price) && price > 0 ? price : fallback;
}

export function calculateLiveAxis(revealedPrices, startPrice = 100) {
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

export function liveAxisSequence(prices, startPrice = 100) {
  return prices.map((_, index) => calculateLiveAxis(prices.slice(0, index + 1), startPrice));
}

export const LIVE_AXIS_MIN_VISIBLE_RATIO = MIN_VISIBLE_RATIO;
export const LIVE_AXIS_PADDING_RATIO = RANGE_PADDING_RATIO;
