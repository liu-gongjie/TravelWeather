const {chromium}=require(process.env.PLAYWRIGHT_PATH||'/opt/homebrew/lib/node_modules/@playwright/cli/node_modules/playwright');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
    p.setDefaultTimeout(5000);
    await p.addInitScript(()=>{
      const start=Date.parse('2026-12-28T02:00:00Z');
      Date.now=()=>start;
      const interval=window.setInterval;
      window.setInterval=(fn,ms,...args)=>{
        if(ms===300000){window.tick=fn;return 0;}
        return interval(fn,ms,...args);
      };
      if(!localStorage.length){
        const cities=Array.from({length:14},(_,i)=>({id:String(i),name:'测试'+i,lat:20+i,lon:112,countryCode:'CN'}));
        localStorage.setItem('travelweather-v1-cities',JSON.stringify(cities));
        localStorage.setItem('travelweather-last-location',JSON.stringify({id:'located:CN/test',regionKey:'CN/test',name:'定位',lat:39,lon:112}));
      }
      Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(ok,err){err({code:1,message:'test'});}}});
    });
    let daily=0;
    const hours=[];
    await p.route('https://api.open-meteo.com/**',r=>{
      const q=new URL(r.request().url()).searchParams;
      if(q.has('hourly')){
        hours.push(q.get('latitude'));
        const time=Array.from({length:24},(_,i)=>new Date(Date.UTC(2026,11,28,10+i)).toISOString().slice(0,16));
        return r.fulfill({json:{hourly:{time,weather_code:time.map(()=>1),temperature_2m:time.map(()=>22)}}});
      }
      daily++;
      const time=['28','29','30','31'].map(d=>'2026-12-'+d).concat('2027-01-01');
      return r.fulfill({json:{timezone:'Asia/Shanghai',current:{time:time[0]+'T10:00',temperature_2m:22,weather_code:1},
        daily:{time,weather_code:time.map(()=>1),temperature_2m_max:time.map(()=>26),temperature_2m_min:time.map(()=>18)}}});
    });
    const ready=()=>p.waitForFunction(()=>!document.querySelector('#refresh').disabled);
    await p.goto(process.env.TEST_BASE_URL||'http://127.0.0.1:8765');
    await ready();assert.equal(daily,15);
    await p.locator('#add').click();await p.fill('#search','长沙');await p.locator('.result').first().click();
    await p.waitForFunction(()=>document.querySelectorAll('.days').length===16);
    await p.click('#add');
    const notice=p.locator('#searchDialog[open] #searchNotice');
    assert.equal(await p.locator('#searchDialog[open]').count(),0);
    assert(await p.locator('#toast').isVisible());
    assert.equal(await p.textContent('#toast'),'最多显示15个城市，当前已达数量上限');
    const appearance=el=>{
      const s=getComputedStyle(el);
      return [s.backgroundColor,s.color,s.borderRadius,s.borderStyle,s.borderColor,s.fontSize];
    };
    assert.deepEqual(await p.locator('#toast').evaluate(appearance),await p.locator('#add').evaluate(appearance));
    assert.equal(await p.locator('#cards .card').count(),15);
    await p.reload();await ready();assert.equal(daily,32);
    assert.equal(await p.locator('#cards .card').count(),15);
    assert.deepEqual(hours,[]);
    for(const sel of ['#locationCard','#cards']){
      await p.locator(sel+' .hour-toggle').first().click();
      await p.locator(sel+' .hour-track').first().waitFor();
    }
    const step=(ms,active,hidden)=>p.evaluate(({ms,active,hidden})=>{
      const time=Date.parse('2026-12-28T02:00:00Z')+ms;
      Date.now=()=>time;
      window.travelWeatherActive=active;
      Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
      window.tick();
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('travelweather-resume'));
    },{ms,active,hidden});
    await step(7200000,true,false);await ready();assert.equal(daily,32);
    await step(7200001,true,false);await ready();assert.equal(daily,48);
    assert.deepEqual(hours.sort(),['20','20','39','39']);
    await p.locator('#cards .hour-head button').first().click();
    await step(18000000,false,false);await step(18000000,true,true);await ready();
    assert.equal(daily,48);assert.equal(hours.length,4);
    await step(18000000,true,false);await ready();assert.equal(daily,64);
    assert.equal(hours.length,5);assert.equal(hours[4],'39');
    await p.locator('#cards [data-action=remove]').first().click();await p.click('#add');
    assert.equal(await p.locator('#searchDialog[open]').count(),1);
    assert.equal(await notice.isVisible(),false);
    await p.fill('#search','长沙');await p.locator('.result').first().click();
    await notice.waitFor();
    assert.equal(await notice.textContent(),'城市已存在');
    console.log('PASS 15+location, limit warning, reload, two-hour boundary, foreground only, open charts');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
