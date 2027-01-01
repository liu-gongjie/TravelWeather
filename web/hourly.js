import {fetchHourly,condition,icon} from './weather.js';

export const forecastArrow = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m5-3-5 3 5 3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const panels = new Map();
const keyOf = c => JSON.stringify([c.id,c.lat,c.lon]);
const hour = () => Math.floor(Date.now()/3600000);

function chart(rows) {
  const temperatures = rows.map(r=>r.temp);
  const min = Math.min(...temperatures), max = Math.max(...temperatures);
  const scale = 42 / Math.max(4,max-min);
  const points = rows.map(({temp},i)=>[28+28*i,47+((max+min)/2-temp)*scale]);
  let path = 'M'+points[0];
  points.slice(1).forEach(([x,y],i)=>{
    path += ' C'+(x-14)+','+points[i][1]+' '+(x-14)+','+y+' '+x+','+y;
  });
  const plot = document.createElement('div');
  plot.className='hour-track';
  plot.innerHTML = `<svg width="672" height="84" aria-hidden="true">
    <path d="${path} V84 H28 Z" fill="currentColor" opacity=".07"/>
    <path d="${path}" fill="none" stroke="currentColor" stroke-width="1"/>
    ${points.map(([x,y],i)=>i%2 ? "" : `<circle cx="${x}" cy="${y}" r=".5" fill="currentColor"/>
      <text x="${x}" y="${y-10}" text-anchor="middle">${Math.round(rows[i].temp)}°</text>`).join('')}
    </svg>` + rows.filter((_,i)=>i%2===0).map(({time,code,temp},i)=>{
      const h=time.slice(11,13), label=condition(code)[0];
      const day = i && time.slice(0,10)!==rows[2*i-2].time.slice(0,10);
      return `<div class="hour" aria-label="${time} ${label} ${Math.round(temp)}度">
        ${icon(code)}<span>${label}</span><time>${day?'明天'+Number(h)+'时':h+'时'}</time></div>`;
    }).join('');
  return plot;
}

function paint(card,entry) {
  const pane = card.querySelector('.hour-pane');
  if(entry.rows){
    pane.replaceChildren(chart(entry.rows));
    if(card.isConnected) pane.scrollLeft=entry.offset;
    else requestAnimationFrame(()=>{if(card.isConnected) pane.scrollLeft=entry.offset;});
    pane.onscroll=()=>{if(card.isConnected && entry.open) entry.offset=pane.scrollLeft;};
  } else if(entry.failed){
    pane.innerHTML='<button class="hour-retry">逐小时预报加载失败，点击重试</button>';
    pane.firstChild.onclick=e=>{e.stopPropagation();load(entry);};
  } else pane.textContent='正在获取逐小时预报…';
}

async function load(entry) {
  entry.failed=false;
  entry.pending=true;
  const update=()=>{
    if(panels.get(entry.city.id)===entry && entry.card?.isConnected && entry.open)
      paint(entry.card,entry);
  };
  update();
  try {
    const requestedHour=hour();
    entry.rows=await fetchHourly(entry.city);
    entry.hour=requestedHour;
    entry.loaded=Date.now();
  } catch { entry.failed=true; }
  finally {entry.pending=false;update();}
}

export function refreshOpenHours(){
  const jobs=[];
  for(const entry of panels.values()){
    if(entry.open && !entry.pending && entry.card?.isConnected)jobs.push(load(entry));
  }
  return Promise.all(jobs);
}

export function forgetHours(id){ panels.delete(id); }

// Let the page handle vertical gestures. Drag anywhere on the back to pan the chart.
function enablePan(back,entry){
  const pane=back.querySelector('.hour-pane');
  let drag=null, moved=false;
  back.addEventListener('pointerdown',e=>{
    if(!e.isPrimary || e.button!==0)return;
    moved=false;
    if(e.target.closest('button') || !entry.rows)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:pane.scrollLeft};
  });
  back.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!moved){
      if(Math.hypot(dx,dy)<6)return;
      if(Math.abs(dy)>Math.abs(dx)){drag=null;return;}
      moved=true;
      back.setPointerCapture(e.pointerId);
    }
    pane.scrollLeft=drag.left-dx;
    entry.offset=pane.scrollLeft;
  });
  const finish=e=>{if(drag?.id===e.pointerId)drag=null;};
  back.addEventListener('pointerup',finish);
  back.addEventListener('pointercancel',finish);
  back.addEventListener('click',e=>{
    if(moved && e.detail){e.stopPropagation();moved=false;}
  },true);
}

export function attachHours(card,city) {
  let entry=panels.get(city.id);
  if(!entry || keyOf(entry.city)!==keyOf(city)){
    entry={city,open:false,offset:0};
    panels.set(city.id,entry);
  }
  entry.card=card;
  const front=card.firstElementChild;
  const back=document.createElement('div');
  back.className='hour-back';
  back.innerHTML=`<div class="hour-head"><strong></strong><span>24小时 · 当地时间</span><button aria-label="返回五日预报">${forecastArrow}</button></div><div class="hour-pane" tabindex="0" aria-live="polite"></div>`;
  back.querySelector('strong').textContent=city.name;
  card.append(back);
  enablePan(back,entry);
  const toggle=front.querySelector('.hour-toggle');
  function show(){
    front.hidden=entry.open;
    back.hidden=!entry.open;
    if(entry.open) paint(card,entry);
  }
  show();
  card.addEventListener('click',e=>{
    if(e.target.closest('[data-action]'))return;
    const animate=!matchMedia('(prefers-reduced-motion: reduce)').matches;
    const old=entry.open?back:front;
    entry.open=!entry.open;
    if(entry.open && !entry.pending && (!entry.rows || entry.hour!==hour() || Date.now()-entry.loaded>900000)){
      entry.hour=hour();entry.rows=null;entry.offset=0;
      load(entry);
    }
    show();
    if(e.detail===0)(entry.open?back.querySelector('button'):toggle).focus({preventScroll:true});
    if(animate){
      const next=entry.open?back:front;
      const angle=entry.open?90:-90;
      for(const face of [old,next])face.getAnimations().forEach(a=>a.cancel());
      old.hidden=false;
      old.inert=true;
      next.inert=false;
      const turn=deg=>'perspective(900px) rotateY('+deg+'deg)';
      const out=old.animate([{transform:turn(0)},{transform:turn(angle)}],
        {duration:290,easing:'ease-in',fill:'forwards'});
      out.onfinish=()=>{if(old.inert)old.hidden=true;out.cancel();};
      next.animate([{transform:turn(-angle)},{transform:turn(0)}],
        {delay:290,duration:350,easing:'ease-out',fill:'backwards'});
    }
  });
}
