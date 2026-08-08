import React, { useEffect, useRef } from 'react'
import { renderResultWaveform } from '../game/renderer.js'
export default function ResultWaveform({market, soldIndex}){
  const ref=useRef(null)
  useEffect(()=>{
    if(!market||!ref.current)return
    renderResultWaveform({canvas:ref.current,prices:market.prices,soldIndex,maxIndex:market.maxIndex,startPrice:market.startPrice})
  },[market,soldIndex])
  return <div className="result-chart"><canvas ref={ref}/></div>
}
