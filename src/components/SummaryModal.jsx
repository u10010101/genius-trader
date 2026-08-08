import React from 'react'
import { calculateResultSummary, evaluateTraderTitle } from '../game/result.js'
import ResultWaveform from './ResultWaveform.jsx'

const pct = v => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(2)}%`

export default function SummaryModal({ market, soldIndex, soldPrice, manualSold, onReplay }) {
  const bestPrice = market.prices[market.maxIndex]
  const s = calculateResultSummary({ startPrice: market.startPrice, principal: 10000, soldPrice, bestPrice })
  const title = evaluateTraderTitle({
    prices: market.prices,
    startPrice: market.startPrice,
    soldIndex,
    maxIndex: market.maxIndex,
    fps: market.fps,
    manualSold
  })

  return <main className="screen result-screen">
    <section className="result-card">
      <div className={`trader-title title-${title.key} ${title.hidden ? 'secret' : ''}`}>{title.label}</div>
      <div className="result-heading">
        <div className="result-metric">
          <span>我的收益</span>
          <strong className={s.actualReturn >= 0 ? 'up' : 'down'}>{pct(s.actualReturn)}</strong>
        </div>
        <div className="result-divider" />
        <div className="result-metric best">
          <span>最优收益</span>
          <strong>{pct(s.bestReturn)}</strong>
        </div>
      </div>
      <ResultWaveform market={market} soldIndex={soldIndex} />
      <div className="result-seed">SEED&nbsp;&nbsp;{market.seed}</div>
      <button className="again-btn" onClick={() => onReplay('new')}><span>再来一局</span><i>↗</i></button>
    </section>
  </main>
}
