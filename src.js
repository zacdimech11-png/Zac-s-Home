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
// MELK-OA10 interoperability: documented FFF0/FFF3 BLE protocol.
 // https://github.com/wporter82/lotus-lamp-python/blob/main/docs/PROTOCOL.md
 // https://github.com/Mayukh-D/lantern
 const bleService=0xfff0,bleWrite=0xfff3;
 const bleLights=new Map();
 let bleConnecting=false;
 async function scanLight(){
 if(bleConnecting)return;
 bleConnecting=true;
 try{
 if(!navigator.bluetooth)throw Error('Use Chrome or Edge with Bluetooth enabled on a supported device.');
 const device=await navigator.bluetooth.requestDevice({acceptAllDevices:true,optionalServices:[bleService]});
 if(!/^MELK-OA10(?:\s|$)/i.test(device.name||'')){notice.textContent='Discovered '+(device.name||'Unnamed device')+' — no matching driver yet.';return}
 const old=bleLights.get(device.id);
 if(old?.device.gatt.connected){tab='Dashboard';render();return}
 const server=await device.gatt.connect();
 try{
 const service=await server.getPrimaryService(bleService),characteristic=await service.getCharacteristic(bleWrite);
 if(!characteristic.properties.writeWithoutResponse&&!characteristic.properties.write)throw Error('Controller has no supported write characteristic.');
 const entry={device,characteristic,name:old?.name||device.name,busy:false,last:'No commands sent'};
 bleLights.set(device.id,entry);
 device.addEventListener('gattserverdisconnected',()=>{if(bleLights.get(device.id)===entry)render()},{once:true});
 tab='Dashboard';render();notice.textContent='Bluetooth connected. Test your light using the controls below.';
 }catch(e){device.gatt.disconnect();throw e}
 }catch(e){notice.textContent='Bluetooth: '+e.message}
 finally{bleConnecting=false}
 }
 async function lightCommand(entry,bytes,description){
 if(entry.busy)return;
 if(!entry.device.gatt.connected){notice.textContent='Disconnected. Scan again to reconnect.';return}
 entry.busy=true;render();
 try{
 const packet=Uint8Array.from(bytes);
 if(entry.characteristic.properties.writeWithoutResponse)await entry.characteristic.writeValueWithoutResponse(packet);
 else await entry.characteristic.writeValueWithResponse(packet);
 entry.last=description+' sent (physical response not verified)';
 log(entry.name+': '+entry.last);
 }catch(e){notice.textContent='Bluetooth write failed: '+e.message}
 finally{await new Promise(r=>setTimeout(r,150));entry.busy=false;render()}
 }
// MELK-OA10 effects based on documented controller commands, not vendor app code.
// https://github.com/wporter82/lotus-lamp-python/blob/main/docs/PROTOCOL.md
const effectGroups=[['Basic',[0,1,2,...range(77,88),...range(181,212)]],['Transitions',range(3,22)],['Tail',range(23,38)],['Water',range(39,56)],['Curtain',range(57,76)],['Forward run',[...range(89,141,2),...range(167,179,2)]],['Reverse run',[...range(90,142,2),...range(168,180,2)]],['Flow',range(143,166)]];
function range(a,b,step=1){return Array.from({length:Math.floor((b-a)/step)+1},(_,i)=>a+i*step)}
function effectPanel(d,item,connected){
 const box=el('details');box.open=!!d.effectsOpen;box.ontoggle=()=>{d.effectsOpen=box.open};box.append(el('summary','Lighting effects and speed'));
 box.append(el('p','Experimental modes for this controller family. Some effects flash; avoid them if anyone nearby is sensitive to flashing lights. Mode numbers may differ by firmware.'));
 const category=el('select'),mode=el('select');category.setAttribute('aria-label','Effect category');mode.setAttribute('aria-label','Effect');for(const [i,g] of effectGroups.entries()){const o=el('option',g[0]);o.value=i;category.append(o)}
 category.value=String(d.effectCategory??0);
 const populate=()=>{mode.replaceChildren();for(const id of effectGroups[Number(category.value)][1]){const o=el('option',id===0?'Auto play':id===1?'Magic forward':id===2?'Magic back':'Effect '+id);o.value=id;mode.append(o)}if([...mode.options].some(o=>o.value===String(d.effectId)))mode.value=String(d.effectId);else d.effectId=Number(mode.value)};
 populate();category.onchange=()=>{d.effectCategory=Number(category.value);populate()};mode.onchange=()=>{d.effectId=Number(mode.value)};
 const apply=btn('Apply effect',()=>{d.effectId=Number(mode.value);lightCommand(d,[0x7e,7,3,d.effectId,255,255,255,0,0xef],'Effect '+d.effectId)});
 apply.disabled=category.disabled=mode.disabled=!connected||d.busy;
 const speed=el('input');speed.type='range';speed.min=0;speed.max=100;speed.value=d.speed??50;speed.disabled=!connected||d.busy;const label=el('label','Effect speed: '+speed.value+'%');speed.oninput=()=>{label.firstChild.textContent='Effect speed: '+speed.value+'%'};speed.onchange=()=>{d.speed=Number(speed.value);lightCommand(d,[0x7e,4,2,d.speed,255,255,255,0,0xef],'Speed '+d.speed+'%')};label.append(speed);
 box.append(category,mode,apply,label);item.append(box);
}
 function bluetoothDashboard(){
 if(!bleLights.size)return;
 const a=section('Direct Bluetooth lights','Real controllers connected to this browser. Commands are not confirmed by the lamp; check the physical response.');
 for(const [id,d] of bleLights){
 const item=el('article'),connected=d.device.gatt.connected;
 item.append(el('h3',d.name),el('p',connected?'Bluetooth connected':'Disconnected'),el('p',d.last));
 const row=el('div',undefined,'row');
 const on=btn('Turn on',()=>lightCommand(d,[0x7e,4,4,1,255,255,255,0,0xef],'Power on'));
 const off=btn('Turn off',()=>lightCommand(d,[0x7e,4,4,0,0,0,255,0,0xef],'Power off'));
 on.disabled=off.disabled=!connected||d.busy;row.append(on,off);item.append(row);
 const l=el('label','Brightness (0–100%)'),s=el('input');s.type='range';s.min=0;s.max=100;s.value=d.brightness??50;s.disabled=!connected||d.busy;s.onchange=()=>{d.brightness=Number(s.value);lightCommand(d,[0x7e,7,1,d.brightness,255,255,255,0,0xef],'Brightness '+s.value+'%')};l.append(s);item.append(l);
 const cl=el('label','RGB colour'),c=el('input');c.type='color';c.value=d.color??'#ffffff';c.disabled=!connected||d.busy;c.onchange=()=>{d.color=c.value;lightCommand(d,[0x7e,7,5,3,...[1,3,5].map(i=>parseInt(c.value.slice(i,i+2),16)),16,0xef],'Colour '+c.value)};cl.append(c);item.append(cl);
 effectPanel(d,item,connected);
 item.append(btn('Rename',()=>{const n=prompt('Light name',d.name);if(n?.trim()){d.name=n.trim();render()}}),btn(connected?'Disconnect':'Reconnect',()=>{if(connected){d.device.gatt.disconnect();render()}else scanLight()}),btn('Remove',()=>{if(d.device.gatt.connected)d.device.gatt.disconnect();bleLights.delete(id);render()}));a.append(item)
 }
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
if(tab==='Dashboard'){main.append(el('h2','My home'));bluetoothDashboard();liveDashboard();section('Demonstration mode',demo.length+' simulated devices · '+demo.filter(d=>d.on).length+' powered on. These are simulated devices only.');const g=el('div',undefined,'grid');main.append(g);for(const d of demo){const a=el('article');a.append(el('h3',d.name),el('p',d.room+' · '+(d.on?'On':'Off')),btn(d.on?'Turn off':'Turn on',()=>{d.on=!d.on;log('Demo: '+d.name+' '+(d.on?'on':'off'));render()}));const l=el('label','Brightness: '+d.brightness+'%'),s=el('input');s.type='range';s.min=1;s.max=100;s.value=d.brightness;s.oninput=()=>{l.firstChild.textContent='Brightness: '+s.value+'%'};s.onchange=()=>{d.brightness=Number(s.value);log('Demo brightness: '+d.name)};l.append(s);a.append(l);const c=el('input');c.type='color';c.value=d.color;c.onchange=()=>{d.color=c.value;log('Demo colour: '+d.name)};const cl=el('label','Colour ');cl.append(c);a.append(cl);const row=el('div',undefined,'row');row.append(btn('Edit',()=>{const name=prompt('Device name',d.name);if(!name?.trim())return;const room=prompt('Room',d.room);if(room===null)return;d.name=name.trim();d.room=room.trim()||'Unassigned';save();render()}),btn('Remove',()=>{if(confirm('Remove this demo device?')){demo=demo.filter(x=>x.id!==d.id);save();render()}}));a.append(row);g.append(a)}}
else if(tab==='Connect'){appRegistry();bridgePanel();const a=section('Add a demo device','Create a simulated RGB light.');const f=el('form'),n=el('input'),r=el('input');n.placeholder='Device name';n.required=true;r.placeholder='Room';const b=el('button','Add device');b.type='submit';f.append(n,r,b);f.onsubmit=e=>{e.preventDefault();demo.push({id:crypto.randomUUID(),name:n.value.trim()||'RGB light',room:r.value.trim()||'Unassigned',on:false,brightness:50,color:'#ffffff'});log('Demo device added');tab='Dashboard';render()};a.append(f);const bt=section('Bluetooth discovery','Requires a supported browser and HTTPS. Discovery alone does not grant control.');bt.append(btn('Scan Bluetooth',scanLight));const ha=section('Wi-Fi and manufacturer apps','Use compatible Home Assistant integrations. Use the bridge connection above to import compatible lights.');link(ha,'https://www.home-assistant.io/integrations/','Browse supported integrations')}
else if(tab==='Google Home'){const a=section('Not linked','Google Assistant integration requires a configured Home Assistant instance and official account linking. This website cannot intercept arbitrary voice commands.');link(a,'https://www.home-assistant.io/integrations/google_assistant/','Official Google Assistant setup');section('Example command','Once your light is connected and exposed: Hey Google, set Bedroom RGB to blue.')}
else if(tab==='History'){section('Command history','Demo actions and discovery messages stored on this browser.');for(const h of history)section(h.text,h.time)}
else{section('Install Zac’ Home','Open the browser menu and choose Install app or Add to Home Screen where supported.');section('Privacy','Demo data stays in this browser. Never enter access tokens into a public repository.');section('Connection status',bridge?'Bridge connected for this tab.':'No live bridge configured.')}
}
if('serviceWorker' in navigator&&import.meta.env.PROD)navigator.serviceWorker.register('./sw.js').catch(()=>{});render();