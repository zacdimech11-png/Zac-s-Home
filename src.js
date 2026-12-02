import './style.css';
const main=document.querySelector('main'),nav=document.querySelector('nav'),notice=document.querySelector('#notice'),status=document.querySelector('#status');
const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}};
let demo=read('zh-demo-v2',[{id:'demo1',name:'Bedroom RGB',room:'Bedroom',on:true,brightness:75,color:'#8869ff'},{id:'demo2',name:'Desk light',room:'Bedroom',on:false,brightness:50,color:'#ffffff'}]),history=read('zh-history-v2',[]),tab='Dashboard';
const el=(tag,t,cls)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=t;if(cls)n.className=cls;return n};
const btn=(t,fn)=>{const n=el('button',t);n.type='button';n.onclick=fn;return n};
function save(){localStorage.setItem('zh-demo-v2',JSON.stringify(demo));localStorage.setItem('zh-history-v2',JSON.stringify(history))}
function log(t){history.unshift({text:t,time:new Date().toLocaleString()});history=history.slice(0,200);save();notice.textContent=t}
function section(t,body){const n=el('section');n.append(el('h3',t),el('p',body));main.append(n);return n}
function link(n,url,t){const a=el('a',t);a.href=url;a.target='_blank';a.rel='noopener noreferrer';n.append(a)}
// Live bridge credentials are held only in memory and never persisted.
let bridge=null,live=[],liveBusy=false;
async function requestHA(path,body,config=bridge){
 if(!config)throw Error('Connect Home Assistant first.');
 const res=await fetch(config.origin+'/api/'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error('Home Assistant returned HTTP '+res.status);
 return res.json();
}
async function refreshLive(config=bridge){
 const result=await requestHA('states',undefined,config);
 if(!Array.isArray(result))throw Error('Unexpected bridge response.');
 return result.filter(x=>typeof x.entity_id==='string'&&/^light\.[a-z0-9_]+$/.test(x.entity_id));
}
function bridgePanel(){
 const a=section('Connect a device bridge','Use your own Home Assistant instance to import lights from any compatible integration. The token stays in this tab only. Use a trusted HTTPS instance and an account authorised for your lights.');
 if(bridge){a.append(el('p','Connected: '+live.length+' light entities'),btn('Disconnect',()=>{bridge=null;live=[];status.textContent='Demo mode';render()}));return}
 const form=el('form'),url=el('input'),token=el('input'),submit=el('button','Connect and import lights');
 url.type='url';url.required=true;url.placeholder='https://your-home-assistant.example';url.setAttribute('aria-label','Home Assistant HTTPS address');
 token.type='password';token.required=true;token.autocomplete='off';token.placeholder='Access token';token.setAttribute('aria-label','Home Assistant access token');submit.type='submit';form.append(url,token,submit);a.append(form);
 form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;try{const u=new URL(url.value);if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Enter the trusted HTTPS origin only.');const config={origin:u.origin,token:token.value.trim()};const found=await refreshLive(config);bridge=config;live=found;token.value='';status.textContent='Bridge connected';tab='Dashboard';render();notice.textContent='Imported '+live.length+' light entities.'}catch(e){notice.textContent='Connection failed: '+e.message+' — check HTTPS, access permissions and the exact allowed browser origin.'}finally{submit.disabled=false}};
 a.append(el('p','Your Home Assistant administrator must allow this website origin in CORS. Do not share tokens or make your home server public just for this dashboard.'));link(a,'https://www.home-assistant.io/integrations/http/','Home Assistant connection documentation');
}
async function liveAction(id,action,params={}){
 if(liveBusy||!bridge)return;
 const config=bridge;liveBusy=true;render();
 try{await requestHA('services/light/'+action,{entity_id:id,...params},config);const found=await refreshLive(config);if(bridge===config){live=found;log('Live command accepted: '+id+' — '+action)}}
 catch(e){notice.textContent='Live command failed: '+e.message}
 finally{liveBusy=false;render()}
}
function liveDashboard(){
 if(!bridge)return;
 const a=section('Live lights','Imported from your bridge. These controls are separate from simulated devices.');
 a.append(btn('Refresh devices',async()=>{const config=bridge;try{const found=await refreshLive(config);if(bridge===config){live=found;render()}}catch(e){notice.textContent=e.message}}));
 const g=el('div',undefined,'grid');a.append(g);
 for(const d of live){const at=d.attributes||{},item=el('article');item.append(el('h3',at.friendly_name||d.entity_id),el('p',d.state));const unavailable=!['on','off'].includes(d.state);const b=btn(d.state==='on'?'Turn off':'Turn on',()=>liveAction(d.entity_id,d.state==='on'?'turn_off':'turn_on'));b.disabled=unavailable||liveBusy;item.append(b);
 const modes=at.supported_color_modes||[];
 if(modes.some(m=>!['onoff','unknown'].includes(m))){const label=el('label','Brightness'),s=el('input');s.type='range';s.min=1;s.max=100;s.value=Math.max(1,Math.round((at.brightness??128)*100/255));s.disabled=unavailable||liveBusy;s.onchange=()=>liveAction(d.entity_id,'turn_on',{brightness_pct:Number(s.value)});label.append(s);item.append(label)}
 if(modes.some(m=>['hs','xy','rgb','rgbw','rgbww'].includes(m))){const label=el('label','Colour'),c=el('input');c.type='color';if(Array.isArray(at.rgb_color))c.value='#'+at.rgb_color.map(v=>Math.max(0,Math.min(255,v)).toString(16).padStart(2,'0')).join('');c.disabled=unavailable||liveBusy;c.onchange=()=>liveAction(d.entity_id,'turn_on',{rgb_color:[1,3,5].map(i=>parseInt(c.value.slice(i,i+2),16))});label.append(c);item.append(label)}
 g.append(item)}
}
function appRegistry(){
const a=section('Connect via application','Register any app you choose. Registration does not grant device access; a compatible API or bridge is still required.');
let apps=read('zh-apps-v1',[]);if(!Array.isArray(apps))apps=[];
const persist=()=>localStorage.setItem('zh-apps-v1',JSON.stringify(apps));
const form=el('form'),name=el('input'),url=el('input');name.required=true;name.placeholder='Application name';name.setAttribute('aria-label','Application name');url.type='url';url.placeholder='App store or website link (optional)';url.setAttribute('aria-label','Application link');const submit=el('button','Add application');submit.type='submit';form.append(name,url,submit);a.append(form);
form.onsubmit=e=>{e.preventDefault();const n=name.value.trim();if(!n)return;let u='';if(url.value.trim()){try{const p=new URL(url.value.trim());if(p.protocol!=='https:')throw Error();u=p.href}catch{notice.textContent='Enter a valid HTTPS application link.';return}}if(apps.some(x=>x.name.toLowerCase()===n.toLowerCase())){notice.textContent='This application is already registered.';return}apps.push({id:crypto.randomUUID(),name:n,url:u});persist();log('Application registered: '+n+' (not connected)');render()};
for(const app of apps){const item=el('article');item.append(el('h3',app.name),el('p','Registered · Not connected · No device permissions granted'));if(app.url){try{const p=new URL(app.url);if(p.protocol==='https:')link(item,p.href,'Open application link')}catch{}}item.append(btn('Remove application',()=>{apps=apps.filter(x=>x.id!==app.id);persist();render()}));a.append(item)}
}
function render(){main.replaceChildren();nav.replaceChildren();for(const t of ['Dashboard','Connect','Google Home','History','Settings']){const b=btn(t,()=>{tab=t;render()});b.classList.toggle('active',t===tab);nav.append(b)}
if(tab==='Dashboard'){main.append(el('h2','My home'));liveDashboard();section('Demonstration mode',demo.length+' simulated devices · '+demo.filter(d=>d.on).length+' powered on. These are simulated devices only.');const g=el('div',undefined,'grid');main.append(g);for(const d of demo){const a=el('article');a.append(el('h3',d.name),el('p',d.room+' · '+(d.on?'On':'Off')),btn(d.on?'Turn off':'Turn on',()=>{d.on=!d.on;log('Demo: '+d.name+' '+(d.on?'on':'off'));render()}));const l=el('label','Brightness: '+d.brightness+'%'),s=el('input');s.type='range';s.min=1;s.max=100;s.value=d.brightness;s.oninput=()=>{l.firstChild.textContent='Brightness: '+s.value+'%'};s.onchange=()=>{d.brightness=Number(s.value);log('Demo brightness: '+d.name)};l.append(s);a.append(l);const c=el('input');c.type='color';c.value=d.color;c.onchange=()=>{d.color=c.value;log('Demo colour: '+d.name)};const cl=el('label','Colour ');cl.append(c);a.append(cl);const row=el('div',undefined,'row');row.append(btn('Edit',()=>{const name=prompt('Device name',d.name);if(!name?.trim())return;const room=prompt('Room',d.room);if(room===null)return;d.name=name.trim();d.room=room.trim()||'Unassigned';save();render()}),btn('Remove',()=>{if(confirm('Remove this demo device?')){demo=demo.filter(x=>x.id!==d.id);save();render()}}));a.append(row);g.append(a)}}
else if(tab==='Connect'){appRegistry();bridgePanel();const a=section('Add a demo device','Create a simulated RGB light.');const f=el('form'),n=el('input'),r=el('input');n.placeholder='Device name';n.required=true;r.placeholder='Room';const b=el('button','Add device');b.type='submit';f.append(n,r,b);f.onsubmit=e=>{e.preventDefault();demo.push({id:crypto.randomUUID(),name:n.value.trim()||'RGB light',room:r.value.trim()||'Unassigned',on:false,brightness:50,color:'#ffffff'});log('Demo device added');tab='Dashboard';render()};a.append(f);const bt=section('Bluetooth discovery','Requires a supported browser and HTTPS. Discovery alone does not grant control.');bt.append(btn('Scan Bluetooth',async()=>{try{if(!navigator.bluetooth)throw Error('Bluetooth discovery is unavailable in this browser');const d=await navigator.bluetooth.requestDevice({acceptAllDevices:true});log('Discovered '+(d.name||'Unnamed device')+' — control protocol not configured')}catch(e){notice.textContent=e.message}}));const ha=section('Wi-Fi and manufacturer apps','Use compatible Home Assistant integrations. Use the bridge connection above to import compatible lights.');link(ha,'https://www.home-assistant.io/integrations/','Browse supported integrations')}
else if(tab==='Google Home'){const a=section('Not linked','Google Assistant integration requires a configured Home Assistant instance and official account linking. This website cannot intercept arbitrary voice commands.');link(a,'https://www.home-assistant.io/integrations/google_assistant/','Official Google Assistant setup');section('Example command','Once your light is connected and exposed: Hey Google, set Bedroom RGB to blue.')}
else if(tab==='History'){section('Command history','Demo actions and discovery messages stored on this browser.');for(const h of history)section(h.text,h.time)}
else{section('Install Zac’ Home','Open the browser menu and choose Install app or Add to Home Screen where supported.');section('Privacy','Demo data stays in this browser. Never enter access tokens into a public repository.');section('Connection status',bridge?'Bridge connected for this tab.':'No live bridge configured.')}
}
if('serviceWorker' in navigator&&import.meta.env.PROD)navigator.serviceWorker.register('./sw.js').catch(()=>{});render();