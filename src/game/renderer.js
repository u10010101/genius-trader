function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

export function resizeCanvasToDisplaySize(canvas) {
  const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  const { width, height } = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.floor(width * dpr));
  const h = Math.max(1, Math.floor(height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return { w, h, dpr };
}
function mapX(index, count, width, left, right) { return count <= 1 ? left : left + (index / (count - 1)) * (width - left - right); }
function mapY(price, min, max, height, top, bottom = top) { return top + (1 - (price - min) / (max - min)) * (height - top - bottom); }

function drawGridAndAxes(ctx, width, height, left, right, top, bottom, min, max, dpr, fullDuration = 30) {
  ctx.save();
  ctx.strokeStyle = 'rgba(183, 198, 229, .07)';
  ctx.lineWidth = Math.max(1, .65 * dpr);
  ctx.font = `${Math.max(8, 8.5*dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = 'rgba(151, 166, 195, .46)';
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const rows = 4;
  for (let i = 0; i <= rows; i++) {
    const ratio = i / rows, y = top + (height - top - bottom) * ratio;
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(width - right, y); ctx.stroke();
    const value = max - (max - min) * ratio;
    ctx.fillText(value.toFixed(1), 7*dpr, y);
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  const cols = 3;
  for (let i = 0; i <= cols; i++) {
    const ratio = i / cols, x = left + (width - left - right) * ratio;
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, height - bottom); ctx.stroke();
    ctx.fillText(`${Math.round(fullDuration*ratio)}s`, x, height - 5*dpr);
  }
  ctx.restore();
}

function drawVolumes(ctx, values, visibleIndex, width, height, left, right, bottom, color, dpr) {
  const revealed = values.slice(0, visibleIndex + 1), max = Math.max(1, ...revealed), stride = Math.max(1, Math.floor(values.length / 88)), chartWidth = width - left - right;
  ctx.save();
  for (let i = 0; i <= visibleIndex; i += stride) {
    const barHeight = (values[i] / max) * height * .07, age = Math.max(0, visibleIndex - i) / Math.max(1, visibleIndex), alpha = .018 + (1 - age) * .042;
    ctx.fillStyle = color.replace('ALPHA', alpha.toFixed(3));
    ctx.fillRect(mapX(i, values.length, width, left, right), height - bottom - barHeight, Math.max(1, chartWidth / 96), barHeight);
  }
  ctx.restore();
}
function drawDot(ctx, x, y, color, dpr) { ctx.save();ctx.shadowColor=color;ctx.shadowBlur=9*dpr;ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,3.1*dpr,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;ctx.fillStyle='rgba(255,255,255,.92)';ctx.beginPath();ctx.arc(x,y,1.05*dpr,0,Math.PI*2);ctx.fill();ctx.restore(); }
function drawSellMarker(ctx, x, y, dpr) { ctx.save();ctx.strokeStyle='rgba(244,216,120,.8)';ctx.fillStyle='rgba(244,216,120,.12)';ctx.lineWidth=Math.max(1,dpr);ctx.shadowColor='rgba(244,216,120,.45)';ctx.shadowBlur=8*dpr;ctx.beginPath();ctx.arc(x,y,5.8*dpr,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.restore(); }
function tracePath(ctx, prices, end, width, height, left, right, top, bottom, min, max, start=0) { ctx.beginPath();for(let i=start;i<=end;i++){const x=mapX(i,prices.length,width,left,right),y=mapY(prices[i],min,max,height,top,bottom);if(i===start)ctx.moveTo(x,y);else ctx.lineTo(x,y);} }

export function renderChart({ canvas, prices, volumes, startPrice = 100, visibleIndex, soldIndex = null, liveAxis }) {
  if (!canvas) return;
  const ctx=canvas.getContext('2d'),{w,h,dpr}=resizeCanvasToDisplaySize(canvas),left=Math.floor(37*dpr),right=Math.floor(13*dpr),top=Math.floor(18*dpr),bottom=Math.floor(27*dpr),v=clamp(visibleIndex,0,prices.length-1);
  let min=liveAxis?.min,max=liveAxis?.max;
  if(!Number.isFinite(min)||!Number.isFinite(max)||max<=min){const shown=prices.slice(0,v+1);min=Math.min(...shown);max=Math.max(...shown);const rangePad=Math.max(4,(max-min)*.14);min-=rangePad;max+=rangePad;}
  const background=ctx.createLinearGradient(0,0,0,h);background.addColorStop(0,'rgb(11, 19, 41)');background.addColorStop(1,'rgb(7, 13, 29)');ctx.fillStyle=background;ctx.fillRect(0,0,w,h);
  drawGridAndAxes(ctx,w,h,left,right,top,bottom,min,max,dpr,30);
  const isUp=prices[v]>=startPrice,lineColor=isUp?'rgb(255, 90, 98)':'rgb(43, 197, 132)';
  drawVolumes(ctx,volumes,v,w,h,left,right,bottom,isUp?'rgba(255,90,98,ALPHA)':'rgba(43,197,132,ALPHA)',dpr);
  const openY=mapY(startPrice,min,max,h,top,bottom);ctx.save();ctx.setLineDash([3*dpr,5*dpr]);ctx.strokeStyle='rgba(230,235,248,.14)';ctx.lineWidth=Math.max(1,.75*dpr);ctx.beginPath();ctx.moveTo(left,openY);ctx.lineTo(w-right,openY);ctx.stroke();ctx.restore();
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=Math.max(1.35,1.42*dpr);ctx.strokeStyle=lineColor;ctx.shadowColor=lineColor;ctx.shadowBlur=4*dpr;tracePath(ctx,prices,v,w,h,left,right,top,bottom,min,max);ctx.stroke();ctx.restore();
  const cx=mapX(v,prices.length,w,left,right),cy=mapY(prices[v],min,max,h,top,bottom);drawDot(ctx,cx,cy,lineColor,dpr);
  if(soldIndex!=null&&soldIndex<=v){const sx=mapX(soldIndex,prices.length,w,left,right),sy=mapY(prices[soldIndex],min,max,h,top,bottom);drawSellMarker(ctx,sx,sy,dpr);}
}

export function renderResultWaveform({ canvas, prices, soldIndex, maxIndex, startPrice = 100 }) {
  if(!canvas||!prices?.length)return;
  const ctx=canvas.getContext('2d'),{w,h,dpr}=resizeCanvasToDisplaySize(canvas),left=38*dpr,right=14*dpr,top=20*dpr,bottom=28*dpr,rawMin=Math.min(...prices),rawMax=Math.max(...prices),span=Math.max(.001,rawMax-rawMin),min=rawMin-span*.13,max=rawMax+span*.13;
  const bg=ctx.createLinearGradient(0,0,0,h);bg.addColorStop(0,'rgb(11,19,41)');bg.addColorStop(1,'rgb(7,13,29)');ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);drawGridAndAxes(ctx,w,h,left,right,top,bottom,min,max,dpr,30);
  ctx.save();ctx.lineWidth=Math.max(1.4,1.5*dpr);ctx.lineJoin='round';ctx.lineCap='round';
  for(let i=1;i<prices.length;i++){
    const x0=mapX(i-1,prices.length,w,left,right),y0=mapY(prices[i-1],min,max,h,top,bottom),x1=mapX(i,prices.length,w,left,right),y1=mapY(prices[i],min,max,h,top,bottom),mid=(prices[i-1]+prices[i])/2;
    ctx.strokeStyle=mid>=startPrice?'#ff5a62':'#2bc584';ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=2*dpr;ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();
  }
  ctx.restore();
  function point(index,color,text,diamond=false){if(index==null)return;const x=mapX(index,prices.length,w,left,right),y=mapY(prices[index],min,max,h,top,bottom);ctx.save();ctx.shadowColor=color;ctx.shadowBlur=8*dpr;ctx.fillStyle=color;if(diamond){const r=6*dpr;ctx.translate(x,y);ctx.rotate(Math.PI/4);ctx.fillRect(-r/2,-r/2,r,r)}else{ctx.beginPath();ctx.arc(x,y,3.8*dpr,0,Math.PI*2);ctx.fill()}ctx.restore();ctx.save();ctx.font=`700 ${Math.floor(9*dpr)}px ui-sans-serif,system-ui`;ctx.textAlign=x>w*.78?'right':'left';ctx.textBaseline='bottom';ctx.fillStyle=color;ctx.fillText(text,x+(x>w*.78?-8:8)*dpr,y-5*dpr);ctx.restore();}
  point(soldIndex,'#f4f7fb','我');point(maxIndex,'#f4d878','优',true);
}
