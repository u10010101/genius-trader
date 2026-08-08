import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import MarketHUD from './components/MarketHUD.jsx'
import SummaryModal from './components/SummaryModal.jsx'
import { generateMarket } from './game/market.js'
import { parseSeedInput, seedFromCrypto } from './game/seed.js'
import { useAudio } from './hooks/useAudio.js'

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)) }

export default function App() {
  const audio = useAudio()
  const [phase, setPhase] = useState('start')
  const [seedInput, setSeedInput] = useState('')
  const [market, setMarket] = useState(null)
  const [t0, setT0] = useState(0)
  const [nowMs, setNowMs] = useState(0)
  const [soldIndex, setSoldIndex] = useState(null)
  const [soldPrice, setSoldPrice] = useState(null)
  const [manualSold, setManualSold] = useState(false)
  const [freezeUntilMs, setFreezeUntilMs] = useState(0)
  const [freezePrice, setFreezePrice] = useState(null)
  const [priceDirection, setPriceDirection] = useState(0)
  const [flash, setFlash] = useState(false)
  const lastTickRef = useRef({ i: 0, p: 100 })

  const duration = market?.durationSec || 30
  const fps = market?.fps || 60
  const elapsed = useMemo(() => phase === 'play'
    ? clamp((nowMs - t0) / 1000, 0, duration)
    : phase === 'result' ? duration : 0, [phase, nowMs, t0, duration])
  const visibleIndex = market ? clamp(Math.floor(elapsed * fps), 0, market.prices.length - 1) : 0
  const currentPrice = market?.prices[visibleIndex] || 100
  const displayPrice = phase === 'play' && freezePrice !== null && nowMs < freezeUntilMs ? freezePrice : currentPrice

  useEffect(() => {
    if (phase !== 'play') return undefined
    let frame = requestAnimationFrame(function loop(time) {
      setNowMs(time)
      frame = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(frame)
  }, [phase])

  useEffect(() => {
    if (phase !== 'play' || !market) return
    const last = lastTickRef.current
    if (visibleIndex !== last.i) {
      const difference = currentPrice - last.p
      setPriceDirection(Math.sign(difference))
      lastTickRef.current = { i: visibleIndex, p: currentPrice }
    }
  }, [phase, market, visibleIndex, currentPrice, audio])

  useEffect(() => {
    if (phase !== 'play' || !market || elapsed < duration) return
    const finalIndex = market.prices.length - 1
    const settleIndex = soldIndex === null ? finalIndex : soldIndex
    const settlePrice = market.prices[settleIndex]
    setSoldIndex(settleIndex)
    setSoldPrice(settlePrice)
    setPhase('result')
  }, [phase, market, elapsed, duration, soldIndex, audio])

  const openMarket = useCallback((seed) => {
    const committedMarket = generateMarket({ seed, durationSec: 30, fps: 60 })
    setMarket(committedMarket)
    setSoldIndex(null); setSoldPrice(null); setManualSold(false); setFreezePrice(null); setFreezeUntilMs(0); setPriceDirection(0); setFlash(false)
    return committedMarket
  }, [])

  // 保留固定 Seed 自动化入口：?debug=1&seed=123&elapsed=12&sell=8
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (!params.get('debug')) return
    const parsedSeed = parseSeedInput(params.get('seed') || '123456789')
    const committedMarket = openMarket(parsedSeed.seed)
    const debugElapsed = clamp(Number(params.get('elapsed')) || 12, 0, 30)
    const sellSec = Number(params.get('sell'))
    if (Number.isFinite(sellSec) && sellSec >= 0 && sellSec <= debugElapsed) {
      const index = Math.floor(sellSec * committedMarket.fps)
      setSoldIndex(index); setSoldPrice(committedMarket.prices[index]); setManualSold(true)
    }
    const start = performance.now() - debugElapsed * 1000
    setT0(start); setNowMs(performance.now()); setPhase('play')
  }, [openMarket])

  const startGame = async (event) => {
    event?.preventDefault()
    await audio.prime()
    const parsed = parseSeedInput(seedInput)
    const seed = parsed.kind === 'random' ? seedFromCrypto() : parsed.seed
    openMarket(seed)
    const start = performance.now()
    setT0(start); setNowMs(start); setPhase('play')
    lastTickRef.current = { i: 0, p: 100 }
    audio.playClick()
    if (navigator.vibrate) navigator.vibrate([12, 16, 12])
  }

  const replay = () => { audio.playClick(); setPhase('start'); setMarket(null); setSeedInput('') }

  const sell = async () => {
    if (!market || soldIndex !== null) return
    await audio.prime()
    setSoldIndex(visibleIndex)
    setSoldPrice(market.prices[visibleIndex])
    setManualSold(true)
    setFreezePrice(market.prices[visibleIndex])
    setFreezeUntilMs(performance.now() + 280)
    setFlash(true); setTimeout(() => setFlash(false), 220)
    audio.playClick()
    if (navigator.vibrate) navigator.vibrate([20, 10, 20])
  }

  if (phase === 'start') {
    return <div className="shell"><main className="screen start-screen"><section className="start-card">
      <div className="start-symbol" aria-hidden="true"><span>30</span></div>
      <div className="start-kicker">NERVE / 30</div>
      <h1>天才交易员</h1>
      <p>开盘之后，只有一次卖出机会。</p>
      <form className="start-form" onSubmit={startGame}>
        <button className="start-btn" type="submit"><span>开始</span><i>↗</i></button>
        <details className="seed-fold"><summary>固定 Seed</summary><input value={seedInput} onChange={e=>setSeedInput(e.target.value)} placeholder="留空则随机" inputMode="text" autoComplete="off"/></details>
      </form>
    </section></main></div>
  }

  return <div className="shell">{phase === 'result'
    ? <SummaryModal market={market} soldIndex={soldIndex} soldPrice={soldPrice} manualSold={manualSold} onReplay={replay}/>
    : <MarketHUD market={market} countdown={clamp(duration-elapsed,0,duration)} visibleIndex={visibleIndex} soldIndex={soldIndex} soldPrice={soldPrice} displayPrice={displayPrice} priceDirection={priceDirection} flash={flash} onSell={sell}/>
  }</div>
}
