import { generateMarket, pickDecorativeStock } from './game/market.js'
import { parseSeedInput, seedFromCrypto } from './game/seed.js'
import { calculateLiveAxis } from './game/liveAxis.js'
import { renderChart, renderResultWaveform } from './game/renderer.js'
import { calculateResultSummary, evaluateTraderTitle } from './game/result.js'

const $ = s => document.querySelector(s)
const el = {
  startScreen: $('#startScreen'), playScreen: $('#playScreen'), resultScreen: $('#resultScreen'),
  seedForm: $('#seedForm'), seedInput: $('#seedInput'), stockName: $('#stockName'), stockCode: $('#stockCode'),
  countdown: $('#countdown'), timerRing: $('#timerRing'), displayPrice: $('#displayPrice'), currentReturn: $('#currentReturn'), priceDirection: $('#priceDirection'),
  chart: $('#chart'), chartCard: $('#chartCard'), sellBtn: $('#sellBtn'), sellMain: $('#sellMain'), sellFlash: $('#sellFlash'), captureWash: $('#captureWash'),
  resultTitle: $('#resultTitle'), resultActual: $('#resultActual'), resultBest: $('#resultBest'), resultChart: $('#resultChart'), resultSeed: $('#resultSeed'), newSeedBtn: $('#newSeedBtn')
}
let phase='start', market=null, t0=0, soldIndex=null, soldPrice=null, manualSold=false, freezeUntilMs=0, freezePrice=null, raf=0, audioCtx=null, lastTick={i:0,p:100}
const limit=(v,a,b)=>Math.max(a,Math.min(b,v))
const pct=v=>`${v>=0?'+':''}${(v*100).toFixed(2)}%`
const price=v=>Number(v).toFixed(2)

function show(name){
  phase=name
  el.startScreen.hidden=name!=='start'
  el.playScreen.hidden=name!=='play'
  el.resultScreen.hidden=name!=='result'
  document.body.dataset.phase=name
  window.scrollTo({top:0,behavior:'auto'})
}
function primeAudio(){try{audioCtx ||= new(window.AudioContext||window.webkitAudioContext)();if(audioCtx.state==='suspended')audioCtx.resume()}catch{}}
function playClick(){try{primeAudio();const osc=audioCtx.createOscillator(),amp=audioCtx.createGain();osc.type='triangle';osc.frequency.setValueAtTime(720,audioCtx.currentTime);osc.frequency.exponentialRampToValueAtTime(520,audioCtx.currentTime+.025);amp.gain.setValueAtTime(.012,audioCtx.currentTime);amp.gain.exponentialRampToValueAtTime(.0001,audioCtx.currentTime+.032);osc.connect(amp).connect(audioCtx.destination);osc.start();osc.stop(audioCtx.currentTime+.035)}catch{}}
function openMarket(seed){
  market=generateMarket({seed,durationSec:30,fps:60})
  soldIndex=null;soldPrice=null;manualSold=false;freezePrice=null;freezeUntilMs=0;lastTick={i:0,p:100}
  const stock=pickDecorativeStock(seed)
  el.stockName.textContent=stock.name
  el.stockCode.textContent=stock.code
  return market
}
function startGame(event){
  event?.preventDefault?.();primeAudio()
  const parsed=parseSeedInput(el.seedInput.value), seed=parsed.kind==='random'?seedFromCrypto():parsed.seed
  openMarket(seed);t0=performance.now();el.sellBtn.disabled=false;el.sellMain.textContent='卖出';el.sellFlash.classList.remove('show');el.captureWash.classList.remove('show');el.chartCard.classList.remove('capture')
  show('play');playClick();if(navigator.vibrate)navigator.vibrate([12,16,12]);cancelAnimationFrame(raf);raf=requestAnimationFrame(loop)
}
function sell(){
  if(!market||soldIndex!==null||phase!=='play')return
  primeAudio();const elapsed=limit((performance.now()-t0)/1000,0,market.durationSec),visibleIndex=limit(Math.floor(elapsed*market.fps),0,market.prices.length-1)
  soldIndex=visibleIndex;soldPrice=market.prices[visibleIndex];manualSold=true;freezePrice=soldPrice;freezeUntilMs=performance.now()+280
  el.sellBtn.disabled=true;el.sellMain.textContent='已卖出';el.sellFlash.classList.add('show');el.captureWash.classList.add('show');el.chartCard.classList.add('capture')
  setTimeout(()=>el.captureWash.classList.remove('show'),150)
  setTimeout(()=>{el.sellFlash.classList.remove('show');el.chartCard.classList.remove('capture')},430)
  playClick();if(navigator.vibrate)navigator.vibrate([20,10,20])
}
function loop(time){
  if(phase!=='play'||!market)return
  const elapsed=limit((time-t0)/1000,0,market.durationSec),visibleIndex=limit(Math.floor(elapsed*market.fps),0,market.prices.length-1),currentPrice=market.prices[visibleIndex]||100,display=freezePrice!==null&&time<freezeUntilMs?freezePrice:currentPrice,ret=currentPrice/market.startPrice-1
  if(visibleIndex!==lastTick.i){const d=currentPrice-lastTick.p;lastTick={i:visibleIndex,p:currentPrice};el.priceDirection.textContent=d>0?'▲':d<0?'▼':'•';el.priceDirection.className=`direction ${d>0?'up':d<0?'down':''}`}
  el.displayPrice.textContent=price(display);el.displayPrice.className=ret>=0?'up':'down';el.currentReturn.textContent=pct(ret);el.currentReturn.className=`market-return ${ret>=0?'up':'down'}`
  const remain=Math.max(0,market.durationSec-elapsed);el.countdown.textContent=remain.toFixed(1);el.timerRing.classList.toggle('urgent',remain<=5)
  const axis=calculateLiveAxis(market.prices.slice(0,visibleIndex+1),market.startPrice)
  renderChart({canvas:el.chart,prices:market.prices,volumes:market.volumes,startPrice:market.startPrice,visibleIndex,soldIndex,liveAxis:axis})
  if(elapsed>=market.durationSec){settle();return}
  raf=requestAnimationFrame(loop)
}
function settle(){const finalIndex=market.prices.length-1,settleIndex=soldIndex===null?finalIndex:soldIndex;soldIndex=settleIndex;soldPrice=market.prices[settleIndex];showResult()}
function showResult(){cancelAnimationFrame(raf);const bestPrice=market.prices[market.maxIndex],s=calculateResultSummary({startPrice:market.startPrice,principal:10000,soldPrice,bestPrice}),title=evaluateTraderTitle({prices:market.prices,startPrice:market.startPrice,soldIndex,maxIndex:market.maxIndex,fps:market.fps,manualSold});el.resultTitle.textContent=title.label;el.resultTitle.className=`trader-title title-${title.key} ${title.hidden?'secret':''}`;el.resultActual.textContent=pct(s.actualReturn);el.resultActual.className=s.actualReturn>=0?'up':'down';el.resultBest.textContent=pct(s.bestReturn);el.resultSeed.textContent=`SEED  ${market.seed}`;show('result');requestAnimationFrame(()=>renderResultWaveform({canvas:el.resultChart,prices:market.prices,soldIndex,maxIndex:market.maxIndex,startPrice:market.startPrice}))}
function newGame(){playClick();el.seedInput.value='';show('start')}
el.seedForm.addEventListener('submit',startGame);el.sellBtn.addEventListener('click',sell);el.newSeedBtn.addEventListener('click',newGame);window.addEventListener('resize',()=>{if(phase==='result'&&market)renderResultWaveform({canvas:el.resultChart,prices:market.prices,soldIndex,maxIndex:market.maxIndex,startPrice:market.startPrice})})

function startDebug(){
  const params=new URLSearchParams(window.location.search)
  if(!params.get('debug')){show('start');return}
  const parsed=parseSeedInput(params.get('seed')||'123456789'), committed=openMarket(parsed.seed), debugElapsed=limit(Number(params.get('elapsed'))||12,0,30), sellSec=Number(params.get('sell'))
  if(Number.isFinite(sellSec)&&sellSec>=0&&sellSec<=debugElapsed){soldIndex=Math.floor(sellSec*committed.fps);soldPrice=committed.prices[soldIndex];manualSold=true;el.sellBtn.disabled=true;el.sellMain.textContent='已卖出'}else{el.sellBtn.disabled=false;el.sellMain.textContent='卖出'}
  t0=performance.now()-debugElapsed*1000;show('play');cancelAnimationFrame(raf);raf=requestAnimationFrame(loop)
}
startDebug()
