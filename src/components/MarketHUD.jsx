import React, { useEffect, useMemo, useRef } from 'react'
import { calculateLiveAxis } from '../game/liveAxis.js'
import { pickDecorativeStock } from '../game/market.js'
import { renderChart } from '../game/renderer.js'

const pct = v => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(2)}%`

export default function MarketHUD({ market, countdown, visibleIndex, soldIndex, displayPrice, priceDirection, flash, onSell }) {
  const canvasRef = useRef(null)
  const stock = useMemo(() => pickDecorativeStock(market?.seed ?? 0), [market?.seed])
  const currentPrice = market?.prices[visibleIndex] ?? 100
  const ret = currentPrice / (market?.startPrice ?? 100) - 1

  useEffect(() => {
    if (!market || !canvasRef.current) return
    const axis = calculateLiveAxis(market.prices.slice(0, visibleIndex + 1), market.startPrice)
    renderChart({
      canvas: canvasRef.current,
      prices: market.prices,
      volumes: market.volumes,
      startPrice: market.startPrice,
      visibleIndex,
      soldIndex,
      liveAxis: axis
    })
  }, [market, visibleIndex, soldIndex])

  if (!market) return null

  return <main className="screen play-screen">
    <section className="market-shell">
      <header className="market-head">
        <div className="market-identity">
          <div className="nerve-line">NERVE <span>/ 30</span></div>
          <div className="stock-line"><strong>{stock.name}</strong><span>{stock.code}</span></div>
        </div>
        <div className={`timer-ring ${countdown <= 5 ? 'urgent' : ''}`} aria-label={`剩余 ${countdown.toFixed(1)} 秒`}>
          <b>{countdown.toFixed(1)}</b>
        </div>
      </header>

      <div className={`chart-card ${flash ? 'capture' : ''}`}>
        <canvas ref={canvasRef} aria-label="实时价格走势" />
        <div className={`capture-wash ${flash ? 'show' : ''}`} aria-hidden="true" />
        <div className={`sell-flash ${flash ? 'show' : ''}`}>已卖出</div>
      </div>

      <div className="market-readout">
        <div className="price-block">
          <div className="price-line">
            <span className={`direction ${priceDirection > 0 ? 'up' : priceDirection < 0 ? 'down' : ''}`}>{priceDirection > 0 ? '▲' : priceDirection < 0 ? '▼' : '•'}</span>
            <strong className={ret >= 0 ? 'up' : 'down'}>{Number(displayPrice).toFixed(2)}</strong>
          </div>
          <span className="price-caption">开盘 100.00</span>
        </div>
        <b className={`market-return ${ret >= 0 ? 'up' : 'down'}`}>{pct(ret)}</b>
      </div>

      <button className="sell-btn" onClick={onSell} disabled={soldIndex !== null}>
        <span>{soldIndex === null ? '卖出' : '已卖出'}</span>
      </button>
    </section>
  </main>
}
