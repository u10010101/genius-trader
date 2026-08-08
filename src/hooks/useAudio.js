import { useCallback, useRef } from 'react'

export function useAudio() {
  const ctxRef = useRef(null)

  const prime = useCallback(async () => {
    try {
      ctxRef.current ||= new (window.AudioContext || window.webkitAudioContext)()
      if (ctxRef.current.state === 'suspended') await ctxRef.current.resume()
      return ctxRef.current
    } catch { return null }
  }, [])

  const playClick = useCallback(() => {
    try {
      const ctx = ctxRef.current
      if (!ctx) return
      const osc = ctx.createOscillator()
      const amp = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(720, ctx.currentTime)
      osc.frequency.exponentialRampToValueAtTime(520, ctx.currentTime + 0.025)
      amp.gain.setValueAtTime(0.012, ctx.currentTime)
      amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.032)
      osc.connect(amp).connect(ctx.destination)
      osc.start()
      osc.stop(ctx.currentTime + 0.035)
    } catch {}
  }, [])

  return { prime, playClick }
}
