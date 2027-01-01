import {refreshOpenHours,attachHours,forgetHours,forecastArrow} from './hourly.js';
import { createPullRefresh } from './refresh.js';
import {acquireLocation, canReuseLocation} from './location.js';
import {sameCity} from './city-index.js';
import { createCardSorter } from './sortable.js';
import { getJSON, searchCities, fetchWeather, localDay, visibleDays, condition, dailyCondition, icon } from './weather.js';
const $ = id => document.getElementById(id);
const CITY_LIMIT=15;
let noticeTimer;
function searchNotice(message){
  clearTimeout(noticeTimer);
  const notice=$('searchNotice');
  notice.textContent=message;
  notice.hidden=!message;
  if(message)noticeTimer=setTimeout(()=>searchNotice(''),3000);
}
function atCityLimit(){
  if(cities.length<CITY_LIMIT)return false;
  if($('searchDialog').open)$('searchDialog').close();
  toast('最多显示'+CITY_LIMIT+'个城市，当前已达数量上限','add');
  return true;
}
const CITY_KEY = 'travelweather-v1-cities';
const CACHE_KEY = 'travelweather-v1-cache';
const defaultCity = { id: '1816670', name: '北京', lat: 39.9042, lon: 116.4074, region: '中国' };
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key,value) => { try { localStorage.setItem(key,JSON.stringify(value)); } catch { toast('无法保存设置，请检查存储空间'); } };
const validCity = c => c && typeof c.id === 'string' && typeof c.name === 'string' && Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lon));
let cities = read(CITY_KEY,[defaultCity]);
if (!Array.isArray(cities) || !cities.length || !cities.every(validCity)) cities = [defaultCity];
cities = cities.slice(0,CITY_LIMIT);
let cache = read(CACHE_KEY,{}); if (!cache || typeof cache !== 'object' || Array.isArray(cache)) cache = {};
const states = new Map();
const LOCATION_KEY='travelweather-last-location';
let located=read(LOCATION_KEY,null);
if(!validCity(located)||!located.regionKey)located=null;
let locationProblem=false, locationHint='';
let refreshing = false, toastTimer, searchTimer, searchAbort, searchVersion = 0;
// Migrate the fallback label saved by earlier 0.11 test builds.
if(located?.name==='位置名称暂不可用'){
  located={...located,name:'当前位置'};
  write(LOCATION_KEY,located);
}
const escape = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const temp = n => n == null || !Number.isFinite(Number(n)) ? '—' : Math.round(n) + '°';
function toast(message,style='') {
  const notice=$('toast');
  notice.className=style;
  notice.textContent=message;
  notice.style.display='block';
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>notice.style.display='none',3000);
}
function applyTheme() { const dark=read('travelweather-theme','light') === 'dark'; document.documentElement.classList.toggle('dark',dark); $('theme').textContent=dark?'☀':'☾'; }
$('theme').onclick=()=>{write('travelweather-theme',document.documentElement.classList.contains('dark')?'light':'dark');applyTheme();};
const sorter = createCardSorter($('cards'), {
  onCommit(ids) {
    const byId=new Map(cities.map(c=>[c.id,c]));
    if(ids.length!==cities.length || new Set(ids).size!==ids.length || !ids.every(id=>byId.has(id)))return;
    cities=ids.map(id=>byId.get(id));
    write(CITY_KEY,cities);
  },
  onFinish(active) { if(active || deferredRender) render(); }
});
function renderCard(city) {
  const state=states.get(city.id)||{}; const data=state.data||cache[city.id];
  const article=document.createElement('article'); article.className='card'; article.dataset.city=city.id; article.draggable=false;
  const now=data?.now?`<div class="now">${icon(data.now.weather_code)}<span>${condition(data.now.weather_code)[0]}</span><strong>${temp(data.now.temperature_2m)}</strong></div>`:'';
  let body='';
  if (data?.days?.length) body=`<div class="days">${visibleDays(data).map((d,i)=>{
    const dateLabel=(i===0?'今天 ':'')+Number(d.date.slice(5,7))+'/'+Number(d.date.slice(8,10));
    const detail=d.missing
      ? '<span class="weather-icon"></span><span class="low">暂无</span><strong class="low">—</strong>'
      : `${icon(d.code,d.rainMm)}<span>${dailyCondition(d.code,d.rainMm)[0]}</span><strong>${temp(d.max)} <span class="low">${temp(d.min)}</span></strong>`;
    return `<div class="day"><span>${dateLabel}</span>${detail}</div>`;
  }).join('')}</div>`;
  else body=`<p class="message ${state.error?'error':''}">${state.loading?'正在获取天气…':escape(state.error||'暂无天气数据')}</p>`;
  article.innerHTML=`<div class="daily-front"><div class="card-head"><div class="city-title"><h2>${escape(city.name)}</h2></div>${now}</div>${body}<button class="hour-toggle" aria-label="查看${escape(city.name)}24小时预报">${forecastArrow}</button></div>`;
  attachHours(article,city);
  return article;
}
// Manual cards always have controls, even when a location has the same name.
function renderManualCard(city){
  const article=renderCard(city);
  article.dataset.sortable='true';
  const controls=document.createElement('div');
  controls.className='controls';
  const remove=document.createElement('button');
  remove.dataset.action='remove';
  remove.setAttribute('aria-label','删除'+city.name);
  remove.textContent='×';
  controls.append(remove);
  article.querySelector('.city-title').append(controls);
  remove.onclick=e=>{
    e.stopPropagation();
    if(cities.length===1)return toast('至少保留一个城市');
    cities=cities.filter(c=>c.id!==city.id);
    forgetHours(city.id);delete cache[city.id];
    write(CACHE_KEY,cache);write(CITY_KEY,cities);render();
  };
  return article;
}
function renderUpdateTime(){
  const visible=[...cities,...(located?[located]:[])];
  const times=visible.map(c=>(states.get(c.id)?.data||cache[c.id])?.updated).filter(t=>Number.isFinite(t)&&t>0);
  const latest=times.length?Math.max(...times):0;
  const partial=visible.some(c=>states.get(c.id)?.error);
  $('lastUpdated').textContent=latest?`天气更新时间：${new Date(latest).toLocaleString('zh-CN',{hour12:false})}${partial?'（部分城市更新失败）':''}`:'天气更新时间：暂无';
}
let deferredRender=false;
function render(){
  renderUpdateTime();
  if(sorter.isBusy()){deferredRender=true;return;}
  deferredRender=false;
  $('locationCard').replaceChildren(...(located?[renderCard(located)]:[]));
  $('cards').replaceChildren(...cities.map(renderManualCard));
}
const weatherRequests=new Map();
function load(city){
  if(weatherRequests.has(city.id))return weatherRequests.get(city.id);
  states.set(city.id,{...states.get(city.id),loading:true,error:''});render();
  const task=(async()=>{
    try{const data=await fetchWeather(city);states.set(city.id,{data,loading:false,error:''});if(cities.some(c=>c.id===city.id)||located?.id===city.id){cache[city.id]=data;write(CACHE_KEY,cache);}if(located?.id===city.id)renderLocation();}
    catch(error){if(cache[city.id])toast(`${city.name}更新失败，保留上次天气`);states.set(city.id,{...states.get(city.id),loading:false,error:error.name==='AbortError'?'请求超时，请检查网络后刷新':error.message||'获取天气失败'});}
    finally{weatherRequests.delete(city.id);render();}
  })();
  weatherRequests.set(city.id,task);return task;
}
async function refresh(){
  if(refreshing)return;refreshing=true;setRefreshing(true);
  try{
    const cachedWeatherPromise=located?load(located):null;
    await Promise.all([...cities.map(load),cachedWeatherPromise,locate({cachedWeatherPromise})]);
  }finally{
    nextRetry=Date.now()+5*60*1000;
    refreshing=false;setRefreshing(false);
  }
}
function setRefreshing(active){
  $('refresh').disabled=active;
  $('refresh').classList.toggle('refreshing',active);
  $('refresh').setAttribute('aria-busy',String(active));
  $('refresh').setAttribute('aria-label',active?'正在刷新天气':'刷新天气');
}
$('refresh').onclick=refresh;
createPullRefresh(document, {onRefresh:refresh, isRefreshing:()=>refreshing, isSorting:()=>document.body.classList.contains('sorting-cities')});
$('about').onclick=()=>$('aboutDialog').showModal();
$('aboutDialog').addEventListener('click',e=>{
  if(e.target!==$('aboutDialog'))return;
  const r=e.target.getBoundingClientRect();
  if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)e.target.close();
});
$('aboutDialog').addEventListener('close',()=>$('about').focus({preventScroll:true}));
$('add').onclick=()=>{
  if(atCityLimit())return;
  $('search').value='';
  $('results').textContent='输入城市名搜索';
  $('searchDialog').showModal();
  $('search').focus();
};
$('searchDialog').addEventListener('close',()=>{
  searchNotice('');
  clearTimeout(searchTimer);searchAbort?.abort();searchVersion++;
});
let composingCity = false;
$('search').addEventListener('compositionstart',()=>{composingCity=true;clearTimeout(searchTimer);searchAbort?.abort();searchVersion++;});
$('search').addEventListener('compositionend',()=>{composingCity=false;searchCityInput();});
$('search').addEventListener('input',e=>{if(!composingCity && !e.isComposing)searchCityInput();});
$('search').closest('form').addEventListener('submit',e=>{if(e.submitter?.tagName==='BUTTON')return;e.preventDefault();if(!composingCity)searchCityInput();});
function searchCityInput(){clearTimeout(searchTimer);searchAbort?.abort();const version=++searchVersion;const name=$('search').value.trim();if(!name){$('results').textContent='输入城市名搜索';return;}$('results').textContent='搜索中…';searchTimer=setTimeout(async()=>{searchAbort=new AbortController();try{const results=await searchCities(name,searchAbort.signal);if(version!==searchVersion)return;$('results').replaceChildren();if(!results.length)$('results').textContent='未找到相关城市，可尝试拼音或英文名';for(const city of results){const b=document.createElement('button');b.className='result';b.innerHTML=`<strong>${escape(city.name)}</strong><small>${escape(city.region)}</small>`;b.onclick=()=>{if(atCityLimit())return;if(cities.some(c=>sameCity(c,city)))return searchNotice('城市已存在');cities.push(city);write(CITY_KEY,cities);$('searchDialog').close();render();load(city);};$('results').append(b);}}catch(error){if(version===searchVersion)$('results').textContent='城市搜索失败，请检查网络后重试';}},300);};
let locating = false;
function renderLocation(){
  const data=located&&(states.get(located.id)?.data||cache[located.id]);
  if(located&&data?.now){
    $('location').innerHTML=`<p>⌖ ${escape(located.name)}</p><div class="hero"><div class="hero-condition">${icon(data.now.weather_code)}<p>${condition(data.now.weather_code)[0]}</p></div><strong>${temp(data.now.temperature_2m)}</strong></div>`;
    if(locationProblem){const retry=document.createElement('button');retry.textContent='点击重新定位';retry.onclick=()=>locate({fresh:true});$('location').append(retry);}
  } else if(locationProblem){$('location').innerHTML='<p>无法获取当前位置和天气</p><button id="locate">重新定位</button>';$('locate').onclick=()=>locate({fresh:true});}
  else $('location').innerHTML='<p>定位中…</p>';
  if(locationHint){const hint=document.createElement('small');hint.className='location-hint';hint.textContent=locationHint;$('location').append(hint);}
  if(locating){for(const b of $('location').querySelectorAll('button')){b.disabled=true;b.textContent='正在重新定位…';}}
}
async function locate({cachedWeatherPromise=null,fresh=false}={}){
  if(locating)return;
  locating=true;renderLocation();
  try{
    const pos=await acquireLocation(fresh);
    const lat=pos.coords.latitude,lon=pos.coords.longitude;
    if(canReuseLocation(located,lat,lon)){
      locationProblem=false;locationHint='';
      const moved=Number(located.lat)!==lat || Number(located.lon)!==lon;
      if(moved){
        // Keep the last name-confirmed anchor fixed while weather follows the latest coordinates.
        located={...located,anchorLat:located.anchorLat ?? located.lat,anchorLon:located.anchorLon ?? located.lon,lat,lon};
        write(LOCATION_KEY,located);
        await cachedWeatherPromise;
        await load(located);
      }else await (cachedWeatherPromise || load(located));
      renderLocation();return;
    }
    let address, addressFailed=false;
    try {
      address=await getJSON(`/reverse-geocode?${new URLSearchParams({lat,lon})}`, undefined, 28000);
      if(typeof address.name!=='string'||!address.name.trim())throw new Error('No district');
    } catch {
      // A new/distant position must never inherit the old city's name.
      address={name:'当前位置',key:`coordinates:${lat.toFixed(3)},${lon.toFixed(3)}`};
      addressFailed=true;
    }
    const regionKey=address.key||address.name;
    const unchanged=located?.regionKey===regionKey;
    locationProblem=addressFailed;
    locationHint=addressFailed?'已获取坐标，城市名称解析失败，可重试':pos.coords.approximate?'当前为大致位置，区县边界附近可开启精确位置后重试':'';
    if(unchanged && !addressFailed){
      // A successful address lookup confirms the new anchor, even within the same district.
      located={...located,name:address.name,lat,lon,anchorLat:lat,anchorLon:lon};
      write(LOCATION_KEY,located);
      // Finish the old-coordinate request before loading weather at the confirmed new coordinates.
      await cachedWeatherPromise;
      await load(located);
      renderLocation();
      return;
    }
    const city={id:'located:'+regionKey,name:address.name,regionKey,lat,lon,anchorLat:lat,anchorLon:lon};
    // Fetch before swapping so a moved/failed location cannot display the old area's weather.
    const data=await fetchWeather(city);
    const previous=located?.id;
    located=city;states.set(city.id,{data,loading:false,error:''});cache[city.id]=data;
    if(previous&&previous!==city.id){forgetHours(previous);delete cache[previous];states.delete(previous);}
    write(CACHE_KEY,cache);write(LOCATION_KEY,city);renderLocation();render();
  }catch(error){
    locationHint=error.message||'定位暂未成功，请检查系统定位与位置权限后重试';
    if(located)await (cachedWeatherPromise || load(located));
    locationProblem=true;renderLocation();
  }finally{locating=false;renderLocation();}
}
// Legacy entries lack the destination time zone and cannot be rolled over safely.
for(const id of Object.keys(cache)){
  const saved=cache[id];
  if(!saved?.timezone && saved?.today!==localDay(undefined))delete cache[id];
}
const rolloverAttempts=new Map();
const MAX_AGE=2*60*60*1000;
let nextRetry=0;
let started=false;
function foreground(){
  return !document.hidden && window.travelWeatherActive!==false;
}
async function refreshForecasts(list){
  // Refresh the displayed location at its saved coordinates without a new GPS request.
  refreshing=true;setRefreshing(true);
  try{
    await Promise.all([refreshOpenHours(),...list.map(load)]);
  }finally{
    nextRetry=Date.now()+5*60*1000;
    refreshing=false;setRefreshing(false);
  }
}
function checkWeather(){
  if(!foreground() || refreshing || locating)return;
  if(!started){started=true;refresh();return;}
  const list=located?[located,...cities]:cities;
  const now=Date.now();
  // A recently added city must not mask older forecasts.
  if(now>=nextRetry && list.some(c=>now-(cache[c.id]?.updated||0)>MAX_AGE)){
    refreshForecasts(list);
    return;
  }
  for(const city of list){
    const data=cache[city.id];
    if(!data?.timezone)continue;
    const today=localDay(data.timezone);
    if(data.today===today || rolloverAttempts.get(city.id)===today)continue;
    rolloverAttempts.set(city.id,today);
    load(city);
  }
}
setInterval(checkWeather,5*60*1000);
document.addEventListener('visibilitychange',checkWeather);
window.addEventListener('travelweather-resume',checkWeather);
applyTheme();render();renderLocation();checkWeather();
