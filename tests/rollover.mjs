import assert from 'node:assert/strict';
import {fetchWeather,visibleDays,localDay} from '../web/weather.js';
const now=Date.parse('2026-12-27T17:36:00Z');
assert.equal(localDay('America/Los_Angeles',now),'2026-12-27');
assert.equal(localDay('Asia/Shanghai',now),'2026-12-28');
const dates=['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01'];
globalThis.fetch=async()=>({ok:true,json:async()=>({
 timezone:'Asia/Shanghai',current:{time:'2026-12-28T01:30',temperature_2m:2.6,weather_code:0},
 daily:{time:dates,weather_code:[0,3,2,3,null],temperature_2m_max:[10,11,13,11,null],temperature_2m_min:[1,3,5,6,null]}
})});
const data=await fetchWeather({id:'bj',region:'中国',lat:39.9,lon:116.4});
assert.equal(data.now.temperature_2m,2.6);
const days=visibleDays(data,now);
assert.deepEqual(days.map(d=>d.date),dates);
assert.equal(days[4].missing,true);
assert.equal(days[0].max,10);
const next=visibleDays(data,now+86400000);
assert.equal(next[0].date,'2026-12-29');
assert.equal(next[0].max,11);
assert.equal(next[4].date,'2027-01-02');
console.log('PASS partial CMA response, local midnight, cached date shift and year boundary');

const primary=await (await fetch()).json();
const city={countryCode:'CN',lat:28.2,lon:113};
const calls=[];
let offline=false;
globalThis.fetch=async url=>{
  const params=new URL(url).searchParams;
  calls.push(params);
  if(params.get('models')!=='ecmwf_ifs025') return {ok:true,json:async()=>primary};
  if(offline)throw new Error('offline');
  return {ok:true,json:async()=>({daily:{time:[dates[4],dates[3],dates[1]],
    weather_code:[3,1,0],temperature_2m_max:[9,99,8],temperature_2m_min:[3,2,0]}})};
};
const filled=await fetchWeather(city);
assert.equal(calls.length,2);
for(const key of ['start_date','end_date'])assert.equal(calls[1].get(key),dates[4]);
for(const key of ['hourly','current','forecast_days'])assert.equal(calls[1].has(key),false);
assert.equal(filled.days[4].max,9);
assert.equal(filled.days[3].max,11);
assert.equal(filled.days[4].model,'ecmwf_ifs025');
primary.daily.time=dates.filter((_,i)=>i!==1);
primary.daily.weather_code=[0,2,3,null];
calls.length=0;
assert.equal((await fetchWeather(city)).days[1].min,0);
assert.equal(calls.length,2);
assert.equal(calls[1].get('start_date'),dates[1]);
offline=true;
assert.equal((await fetchWeather(city)).days[4].missing,true);
calls.length=0;
await fetchWeather({...city,countryCode:'US'});
assert.equal(calls.length,1);
primary.daily.time=dates;
primary.daily.weather_code=[0,2,3,1,0];
primary.daily.temperature_2m_max[4]=10;
primary.daily.temperature_2m_min[4]=0;
calls.length=0;
await fetchWeather(city);
assert.equal(calls.length,1);
console.log('PASS date-specific fallback, disjoint gaps, offline and no redundant requests');
