import {searchLocalCities} from './city-index.js';
// Independent provider adapter. No Tencent platform token or signing secret required.
export async function getJSON(url, signal, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) controller.abort();
  try {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!response.ok) throw new Error(`天气服务暂不可用 (${response.status})`);
    const data = await response.json();
    if (data.error) throw new Error(data.reason || '天气服务异常');
    return data;
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}
export async function searchCities(name, signal) {
  const text = name.trim();
  if (!text) return [];
  if(signal?.aborted)throw new DOMException('Search cancelled','AbortError');
  const local=searchLocalCities(text);
  if(local.length)return local;
  const chinese = /^[\u3400-\u9fff]+$/.test(text);
  const base = chinese ? text.replace(/[市县区]$/, '') : text.toLowerCase();
  const variants = chinese && base.length >= 2 ? [...new Set([text,base+'市',base+'县',base+'区'])] : [text];
  const responses = await Promise.allSettled(variants.map(async name => {
    const query = new URLSearchParams({ name, count: '20', language: 'zh', format: 'json' });
    return getJSON(`https://geocoding-api.open-meteo.com/v1/search?${query}`, signal);
  }));
  if(signal?.aborted)throw new DOMException('Search cancelled','AbortError');
  if(responses.every(r=>r.status==='rejected'))throw responses[0].reason;
  const unique = new Map();
  for(const r of responses) if(r.status==='fulfilled') for(const c of r.value.results || []) unique.set(String(c.id),c);
  const match = c => (chinese ? c.name.replace(/[市县区]$/, '') : c.name.toLowerCase()) === base ? 1 : 0;
  const level = c => ({PPLC:5,PPLA:4,PPLA2:3,PPLA3:2,PPLA4:1,ADM1:4,ADM2:3,ADM3:2,ADM4:1}[c.feature_code] || 0);
  return [...unique.values()].sort((a,b)=>match(b)-match(a)||level(b)-level(a)||(b.population||0)-(a.population||0))
    .slice(0,20).map(c => ({ id: String(c.id), name: c.name, countryCode: c.country_code, lat: c.latitude, lon: c.longitude,
      region: [...new Set([c.admin1,c.admin2,c.country].filter(Boolean))].join(' · ') }));
}
const cmaCountries = new Set('CN TW HK MO JP KR BN KH ID LA MY MM PH SG TH VN TL'.split(' '));
const cmaNames = new Set('中国 中国大陆 中国台湾 台湾 台湾省 中国香港 香港 香港特别行政区 中国澳门 澳门 澳门特别行政区 日本 韩国 大韩民国 文莱 文莱达鲁萨兰国 柬埔寨 印度尼西亚 老挝 马来西亚 缅甸 菲律宾 新加坡 泰国 越南 东帝汶'.split(' '));
const cmaZones = new Set('Shanghai Urumqi Taipei Hong_Kong Macau Tokyo Seoul Brunei Phnom_Penh Jakarta Makassar Jayapura Pontianak Vientiane Kuala_Lumpur Kuching Yangon Rangoon Manila Singapore Bangkok Ho_Chi_Minh Saigon Dili'.split(' ').map(z=>'Asia/'+z));

export function usesCma(city) {
  const key = city.regionKey?.split('/')[0];
  const code = city.countryCode || key;
  if (/^[a-z]{2}$/i.test(code)) return cmaCountries.has(code.toUpperCase());
  if (key === 'amap' || city.id?.startsWith('qw:')) return true;
  const country = city.country || city.region?.split(' · ').pop();
  if (cmaNames.has(country)) return true;
  return undefined; // Old city records or an unresolved GPS position.
}

const resolvedZones = new Map();
async function forecast(city, query, valid) {
  const key = city.lat+','+city.lon;
  const choice = usesCma(city) ?? resolvedZones.get(key);
  const request = async cma => {
    if (cma) query.set('models','cma_grapes_global');
    const data = await getJSON('https://api.open-meteo.com/v1/forecast?' + query);
    if (choice === undefined && !cma && data.timezone) {
      const inRegion=cmaZones.has(data.timezone);
      resolvedZones.set(key,inRegion);
      if(inRegion) return request(true);
    }
    if (!valid(data)) throw new Error('预报数据不完整，请稍后重试');
    return data;
  };
  return request(choice === true);
}

export async function fetchHourly(city) {
  const query = new URLSearchParams({latitude:city.lat, longitude:city.lon,
    timezone:'auto', hourly:'temperature_2m,weather_code', forecast_hours:'24'});
  const {hourly} = await forecast(city, query, ({hourly:h}) =>
    h?.time?.length === 24 && h.time.every((t,i) =>
      /^\d{4}-\d{2}-\d{2}T\d{2}:00$/.test(t) &&
      Number.isFinite(h.temperature_2m?.[i]) && Number.isFinite(h.weather_code?.[i])));
  return hourly.time.map((time,i)=>({time,temp:hourly.temperature_2m[i],code:hourly.weather_code[i]}));
}

export async function fetchWeather(city) {
  const query = new URLSearchParams({ latitude: city.lat, longitude: city.lon, current: 'temperature_2m,weather_code', daily: 'weather_code,temperature_2m_max,temperature_2m_min,rain_sum,showers_sum', timezone: 'auto', forecast_days: '5' });
  const data = await forecast(city, query, ({daily,current}) =>
    daily?.time?.length && Number.isFinite(current?.temperature_2m) && Number.isFinite(current?.weather_code));
  const today=data.current.time?.slice(0,10)||data.daily.time[0];
  const days=visibleDays({today,days:readDays(data.daily)});
  const gaps=days.filter(day=>day.missing);
  if(query.get('models')==='cma_grapes_global' && gaps.length){
    // One bounded daily request per city, even for non-adjacent gaps.
    const backup=new URLSearchParams(query);
    backup.delete('current');
    backup.delete('forecast_days');
    backup.set('models','ecmwf_ifs025');
    backup.set('start_date',gaps[0].date);
    backup.set('end_date',gaps[gaps.length-1].date);
    const extra=await getJSON('https://api.open-meteo.com/v1/forecast?'+backup,undefined,5000)
      .catch(()=>null); // Retain valid CMA days if the backup is unreachable.
    if(Array.isArray(extra?.daily?.time)){
      for(const day of readDays(extra.daily)){
        if(day.missing) continue;
        const index=days.findIndex(d=>d.missing && d.date===day.date);
        if(index>=0) days[index]={...day,model:'ecmwf_ifs025'};
      }
    }
  }
  if(days.every(day=>day.missing)) throw new Error('暂无天气数据');
  return {now:data.current,today,
    timezone:data.timezone,days,updated:Date.now()};
}

function readDays(d){
  return d.time.map((date,i)=>{
    const code=d.weather_code?.[i], max=d.temperature_2m_max?.[i], min=d.temperature_2m_min?.[i];
    if(![code,max,min].every(Number.isFinite)) return {date,missing:true};
    return {date,code,max,min,rainMm:dailyRainTotal(d.rain_sum?.[i],d.showers_sum?.[i])};
  });
}

// Use the destination's calendar even when the device is in another time zone.
export function localDay(zone, now=Date.now()){
  return new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}

export function visibleDays(data,now=Date.now()){
  const today=data.timezone ? localDay(data.timezone,now) : data.today;
  const start=Date.parse(today+'T00:00:00Z');
  return Array.from({length:5},(_,i)=>{
    const date=new Date(start+i*86400000).toISOString().slice(0,10);
    return data.days.find(day=>day.date===date) || {date,missing:true};
  });
}
export function condition(code) {
  if (code === 0) return ['晴','sun'];
  if (code === 1 || code === 2) return ['多云','partly'];
  if (code === 3) return ['阴','cloud'];
  if (code === 45 || code === 48) return ['雾','fog'];
  if ([71,73,75,77,85,86].includes(code)) return ['雪','snow'];
  if ([95,96,97,99].includes(code)) return ['雷雨','storm'];
  const rainLabels = {51:'毛毛雨',53:'毛毛雨',55:'毛毛雨',56:'冻毛毛雨',57:'冻毛毛雨',61:'小雨',63:'中雨',65:'大雨',66:'小冻雨',67:'大冻雨',80:'小阵雨',81:'中阵雨',82:'强阵雨'};
  if (rainLabels[code]) return [rainLabels[code],'rain'];
  return ['未知','unknown'];
}
// Open-Meteo separates large-scale rain from convective showers. Missing is not zero.
export function dailyRainTotal(rain, showers) {
  return [rain,showers].every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0) ? rain + showers : null;
}
// Day totals use destination-local calendar days; these are forecast classifications, not alerts.
export function dailyCondition(code, rainMm) {
  const original = condition(code);
  const rainCodes = [51,53,55,61,63,65,80,81,82];
  const thunderCodes = [95,96,97,99];
  if ((!rainCodes.includes(code) && !thunderCodes.includes(code)) || typeof rainMm !== 'number' || !Number.isFinite(rainMm) || rainMm <= 0) return original;
  let label = rainMm >= 250 ? '特大暴雨' : rainMm >= 100 ? '大暴雨' : rainMm >= 50 ? '暴雨' : rainMm >= 25 ? '大雨' : rainMm >= 10 ? '中雨' : '小雨';
  if (thunderCodes.includes(code) && rainMm < 50) label = '雷雨';
  return [label,original[1]];
}
export function icon(code, rainMm) {
  const [label, type] = dailyCondition(code, rainMm);
  const rainLines = label.includes('暴雨') ? 4 : ['大雨','大冻雨','强阵雨'].includes(label) ? 3 : ['中雨','中阵雨'].includes(label) ? 2 : 1;
  const sun = '<circle cx="32" cy="30" r="12" fill="#FBBF24" stroke="#D97706" stroke-width="2.5"/><path d="M32 8v5m0 34v5M10 30h5m34 0h5M16 14l4 4m24 24 4 4m0-32-4 4M20 42l-4 4" stroke="#D97706" stroke-width="2.5"/>';
  const cloud = '<path d="M16 44a10 10 0 0 1-1-20 15 15 0 0 1 28-3 12 12 0 1 1 5 23Z" fill="#CBD5E0" stroke="#64748B" stroke-width="2.5"/>';
  const partly = `<g transform="translate(-4 -2) scale(.88)">${sun}</g>
    <g transform="translate(12 18) scale(.79)">${cloud}</g>`;
  let content = type === 'sun' ? sun : type === 'partly' ? partly : cloud;
  // Keep the slanted drops centered under the cloud, with a fixed spacing.
  // A thunderstorm graded as a rainstorm uses the same four drops plus its lightning.
  if (type === 'rain' || (type === 'storm' && label.includes('暴雨'))) {
    const lines = Array.from({length: rainLines}, (_,i) => {
      const x = 33.5 + (i - (rainLines - 1) / 2) * 10;
      return `<path class="rain-line" d="M${x} 49l-3 7" stroke="#6366F1" stroke-width="3" stroke-linecap="round"/>`;
    }).join('');
    content += lines;
  }
  if (type === 'storm') content += '<path d="m34 36-9 15h8l-5 11 16-19h-9l5-7" fill="#FBBF24"/>';
  if (type === 'snow') content += '<path d="M20 49v10m-5-5h10m16-5v10m-5-5h10" stroke="#60A5FA" stroke-width="2.5"/>';
  if (type === 'fog') content += '<path d="M14 50h36M18 56h28" stroke="#94A3B8" stroke-width="3"/>';
  if (type === 'unknown') content = '<text x="25" y="43" font-size="32" fill="#94A3B8">?</text>';
  return `<svg class="weather-icon" viewBox="0 0 64 64" aria-hidden="true">${content}</svg>`;
}
