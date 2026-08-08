import React from 'react'
export default function ResultPanel({market}){
  return <details className="autopsy"><summary>展开这局市场结构</summary><div className="autopsy-head"><span>波幅</span><b>{market.amplitudeProfile.label} / {market.amplitudeProfile.type}</b></div><div className="regime-list">{market.regimeSegments.map((seg,i)=><span key={i}>{(seg.startIndex/market.fps).toFixed(1)}–{(seg.endIndex/market.fps).toFixed(1)}s · {seg.label}</span>)}</div><div className="event-list">{market.events.map((e,i)=><div className="event-row" key={i}><time>{e.start.toFixed(1)}s</time><b>{e.name}</b><em>{e.outcome||'—'}</em></div>)}</div><div className="fingerprint">PATH <b>{market.pathFingerprint}</b></div></details>
}
