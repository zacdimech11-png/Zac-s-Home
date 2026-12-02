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
 let savedLights=read('zh-ble-v1',[]);
 if(!Array.isArray(savedLights))savedLights=[];
 function remember(d){savedLights=savedLights.filter(x=>x.id!==d.device.id);savedLights.push({id:d.device.id,name:d.name,hardwareName:d.device.name,auto:d.auto!==false});localStorage.setItem('zh-ble-v1',JSON.stringify(savedLights))}
 function forget(id){savedLights=savedLights.filter(x=>x.id!==id);localStorage.setItem('zh-ble-v1',JSON.stringify(savedLights))}
 async function attachLight(device,auto=true){
 const old=bleLights.get(device.id);
 if(old?.device?.gatt?.connected)return;
 const meta=savedLights.find(x=>x.id===device.id);
 const server=await device.gatt.connect();
 try{
 const service=await server.getPrimaryService(bleService),characteristic=await service.getCharacteristic(bleWrite);
 if(!characteristic.properties.writeWithoutResponse&&!characteristic.properties.write)throw Error('Controller has no supported write characteristic.');
 const entry={...old,device,characteristic,name:meta?.name||device.name,busy:false,last:'Connected — ready',auto,music:null};
 bleLights.set(device.id,entry);remember(entry);
 device.addEventListener('gattserverdisconnected',()=>{if(bleLights.get(device.id)===entry){stopMusic(entry);entry.last='Disconnected';render()}},{once:true});
 }catch(e){device.gatt.disconnect();throw e}
 }
 async function scanLight(){
 if(bleConnecting)return;bleConnecting=true;
 try{
 if(!navigator.bluetooth)throw Error('Use Chrome or Edge with Bluetooth enabled.');
 const device=await navigator.bluetooth.requestDevice({acceptAllDevices:true,optionalServices:[bleService]});
 if(!/^MELK-OA10(?:\s|$)/i.test(device.name||'')){notice.textContent='Discovered '+(device.name||'Unnamed device')+' — no matching driver yet.';return}
 await attachLight(device);tab='Dashboard';render();notice.textContent='Bluetooth connected and saved.';
 }catch(e){notice.textContent='Bluetooth: '+e.message}finally{bleConnecting=false}
 }
 async function restoreLights(){
 if(!navigator.bluetooth?.getDevices)return;
 try{const devices=await navigator.bluetooth.getDevices();
 for(const meta of savedLights){const device=devices.find(x=>x.id===meta.id);if(!device)continue;
 if(!bleLights.has(meta.id))bleLights.set(meta.id,{device,name:meta.name,auto:meta.auto,busy:false,last:'Saved — not connected'});
 render();
 if(meta.auto!==false)try{await attachLight(device)}catch(e){const entry=bleLights.get(meta.id);if(entry)entry.last='Saved — reconnect when in range';}
 render();
 }}catch(e){notice.textContent='Saved Bluetooth permissions unavailable. Reconnect using Scan Bluetooth.'}
 }
 function savedOfflinePanel(a){
 for(const meta of savedLights.filter(x=>!bleLights.has(x.id))){
 const item=el('article');item.append(el('h3',meta.name),el('p','Saved — browser permission not available'),btn('Reconnect',scanLight),btn('Forget',()=>{forget(meta.id);render()}));a.append(item)
 }}
 async function lightCommand(entry,bytes,description){
 if(entry.music){const m=entry.music;stopMusic(entry);while(m.writing)await new Promise(r=>setTimeout(r,30));}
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
// Functional mode labels and IDs: https://github.com/wporter82/lotus-lamp-python/blob/main/lotus_lamp/data/mode_names.json
const effectNames={"0":"Auto Play","1":"Magic Forward","2":"Magic Back","3":"7-Color Trans","4":"7-Color Trans Back","5":"R-G-B Trans","6":"R-G-B Trans Back","7":"Y-C-P Trans","8":"Y-C-P Trans Back","9":"6-Color to Red","10":"6-Color to Red Back","11":"6-Color to Green","12":"6-Color to Green Back","13":"6-Color to Blue","14":"6-Color to Blue Back","15":"6-Color to Cyan","16":"6-Color to Cyan Back","17":"6-Color to Yellow","18":"6-Color to Yellow Back","19":"6-Color to Purple","20":"6-Color to Purple Back","21":"6-Color to White","22":"6-Color to White Back","23":"7-Color Tail","24":"7-Color Tail Back","25":"Red Tail","26":"Red Tail Back","27":"Green Tail","28":"Green Tail Back","29":"Blue Tail","30":"Blue Tail Back","31":"Yellow Tail","32":"Yellow Tail Back","33":"Cyan Tail","34":"Cyan Tail Back","35":"Purple Tail","36":"Purple Tail Back","37":"White Tail","38":"White Tail Back","39":"7-Color Water","40":"7-Color Water Back","41":"R-G-B Water","42":"R-G-B Water Back","43":"Y-C-P Water","44":"Y-C-P Water Back","45":"R-G Water","46":"R-G Water Back","47":"G-B Water","48":"G-B Water Back","49":"Y-B Water","50":"Y-B Water Back","51":"Y-C Water","52":"Y-C Water Back","53":"C-P Water","54":"C-P Water Back","55":"White Water","56":"White Water Back","57":"7-Color Close","58":"7-Color Open","59":"R-G-B Close","60":"R-G-B Open","61":"Y-C-P Close","62":"Y-C-P Open","63":"Red Close","64":"Red Open","65":"Green Close","66":"Green Open","67":"Blue Close","68":"Blue Open","69":"Yellow Close","70":"Yellow Open","71":"Cyan Close","72":"Cyan Open","73":"Purple Close","74":"Purple Open","75":"White Close","76":"White Open","77":"7-Color Race","78":"7-Color Race Back","79":"R-G-B Race","80":"R-G-B Race Back","81":"Y-C-P Race","82":"Y-C-P Race Back","83":"7-Color Wave","84":"7-Color Wave Back","85":"R-G-B Wave","86":"R-G-B Wave Back","87":"Y-C-P Wave","88":"Y-C-P Wave Back","89":"Red Running","90":"Red Run Back","91":"Green Running","92":"Green Run Back","93":"Blue Running","94":"Blue Run Back","95":"Yellow Running","96":"Yellow Run Back","97":"Cyan Running","98":"Cyan Run Back","99":"Purple Running","100":"Purple Run Back","101":"White Running","102":"White Run Back","103":"7-Color Running","104":"7-Color Run Back","105":"R-G-B Running","106":"R-G-B Run Back","107":"Y-C-P Running","108":"Y-C-P Run Back","109":"B-P-C-Y Running","110":"B-P-C-Y Run Back","111":"B-G-C-Y Running","112":"B-G-C-Y Run Back","113":"Red-Dot in White Running","114":"Red-Dot in White Run Back","115":"Green-Dot in Red Running","116":"Green-Dot in Red Run Back","117":"Blue-Dot in Green Running","118":"Blue-Dot in Green Run Back","119":"Yellow-Dot in Blue Running","120":"Yellow-Dot in Blue Run Back","121":"Cyan-Dot in Yellow Running","122":"Cyan-Dot in Yellow Run Back","123":"Purple-Dot in Cyan Running","124":"Purple-Dot in Cyan Run Back","125":"White-Dot in Purple Running","126":"White-Dot in Purple Run Back","127":"White-Dot in Red Running","128":"White-Dot in Red Run Back","129":"7-Color in Red Running","130":"7-Color in Red Run Back","131":"7-Color in Green Running","132":"7-Color in Green Run Back","133":"7-Color in Blue Running","134":"7-Color in Blue Run Back","135":"7-Color in Yellow Running","136":"7-Color in Yellow Run Back","137":"7-Color in Cyan Running","138":"7-Color in Cyan Run Back","139":"7-Color in Purple Running","140":"7-Color in Purple Run Back","141":"7-Color in White Running","142":"7-Color in White Run Back","143":"W-R-W Flow","144":"W-R-W Flow Back","145":"W-G-W Flow","146":"W-G-W Flow Back","147":"W-B-W Flow","148":"W-B-W Flow Back","149":"W-Y-W Flow","150":"W-Y-W Flow Back","151":"W-C-W Flow","152":"W-C-W Flow Back","153":"W-P-W Flow","154":"W-P-W Flow Back","155":"R-W-R Flow","156":"R-W-R Flow Back","157":"G-W-G Flow","158":"G-W-G Flow Back","159":"B-W-B Flow","160":"B-W-B Flow Back","161":"Y-W-Y Flow","162":"Y-W-Y Flow Back","163":"C-W-C Flow","164":"C-W-C Flow Back","165":"P-W-P Flow","166":"P-W-P Flow Back","167":"Green-Dot in Blue Running","168":"Green-Dot in Blue Run Back","169":"Green-Dot in Red Running","170":"Green-Dot in Red Run Back","171":"Red-Dot in Blue Running","172":"Red-Dot in Blue Run Back","173":"Cyan-Dot in Yellow Running","174":"Cyan-Dot in Yellow Run Back","175":"Yellow-Dot in Purple Running","176":"Yellow-Dot in Purple Run Back","177":"White-Dot in Yellow Running","178":"Yellow-Dot in Purple Run Back","179":"Yellow-Dot in White Running","180":"White-Dot in Yellow Run Back","181":"7-Color Flush","182":"7-Color Flush Back","183":"R-G-B Flush","184":"R-G-B Flush Back","185":"Y-C-P Flush","186":"Y-C-P Flush Back","187":"7-Color Flush Close","188":"7-Color Flush Open","189":"R-G-B Flush Close","190":"R-G-B Flush Open","191":"Y-C-P Flush Close","192":"Y-C-P Flush Open","193":"7-Color Jump","194":"R-G-B Jump","195":"Y-C-P Jump","196":"7-Color Strobe","197":"R-G-B Strobe","198":"Y-C-P Strobe","199":"7-Color Gradual","200":"R-Y Gradual","201":"R-P Gradual","202":"G-C Gradual","203":"G-Y Gradual","204":"B-P Gradual","205":"Red Marquee","206":"Green Marquee","207":"Blue Marquee","208":"Yellow Marquee","209":"Cyan Marquee","210":"Purple Marquee","211":"White Marquee","212":"7-Color Energy"};
const effectGroups=[['Basic',[0,1,2,...range(77,88),...range(181,212)]],['Curtain',range(57,76)],['Trans',range(3,22)],['Water',range(39,56)],['Flow',range(143,166)],['Tail',range(23,38)],['Run',[...range(89,141,2),...range(167,179,2)]],['RunBack',[...range(90,142,2),...range(168,180,2)]]];
function range(a,b,step=1){return Array.from({length:Math.floor((b-a)/step)+1},(_,i)=>a+i*step)}
function effectPalette(name){
 const colors={red:'#ef4444',green:'#22c55e',blue:'#3b82f6',yellow:'#facc15',cyan:'#22d3ee',purple:'#a855f7',white:'#f8fafc',r:'#ef4444',g:'#22c55e',b:'#3b82f6',y:'#facc15',c:'#22d3ee',p:'#a855f7',w:'#f8fafc'};
 const found=name.toLowerCase().split(/[^a-z]+/).filter(x=>Object.hasOwn(colors,x)).map(x=>colors[x]);
 if(/7.color|magic|auto play/i.test(name))return ['#ef4444','#facc15','#22c55e','#22d3ee','#3b82f6','#a855f7','#f8fafc'];
 return found.length?found:['#60a5fa','#a78bfa','#22d3ee'];
}
function effectPanel(d,item,connected){
 const box=el('details');box.open=!!d.effectsOpen;box.ontoggle=()=>{d.effectsOpen=box.open};box.append(el('summary','Lighting effects and speed'));
 box.append(el('p','Tap a named mode to apply it. Illustrative colour previews, not live simulations. Some modes flash; avoid flashing effects around anyone sensitive to them.'));
 const tabs=el('div',undefined,'effect-tabs'),tiles=el('div',undefined,'effect-tiles');
 let category=d.effectTab||'Basic';
 if(!effectGroups.some(g=>g[0]===category))category='Basic';
 function populate(){
 tabs.replaceChildren();tiles.replaceChildren();
 for(const [name] of effectGroups){const b=btn(name,()=>{category=name;d.effectTab=name;populate()});b.className=name===category?'active':'';b.setAttribute('aria-pressed',String(name===category));tabs.append(b)}
 const ids=effectGroups.find(g=>g[0]===category)[1];
 for(const [i,id] of ids.entries()){
 const name=effectNames[id]||'Mode '+id;
 const tile=btn('',()=>{d.effectId=id;d.effectsOpen=true;lightCommand(d,[0x7e,7,3,id,255,255,255,0,0xef],name)});
 tile.className='effect-tile'+(d.effectId===id?' chosen':'');tile.disabled=!connected||d.busy;tile.setAttribute('aria-pressed',String(d.effectId===id));
 const preview=el('span',undefined,'effect-preview');preview.setAttribute('aria-hidden','true');
 const palette=effectPalette(name);for(let j=0;j<12;j++){const pixel=el('span');pixel.style.backgroundColor=palette[j%palette.length];preview.append(pixel)}
 tile.append(preview,el('span',String(i+1)+' · '+name,'effect-name'));tiles.append(tile)
 }}
 populate();box.append(tabs,tiles);
 const speed=el('input');speed.type='range';speed.min=0;speed.max=100;speed.value=d.speed??50;speed.disabled=!connected||d.busy;const label=el('label','Effect speed: '+speed.value+'%');speed.oninput=()=>{label.firstChild.textContent='Effect speed: '+speed.value+'%'};speed.onchange=()=>{d.speed=Number(speed.value);lightCommand(d,[0x7e,4,2,d.speed,255,255,255,0,0xef],'Speed '+d.speed+'%')};label.append(speed);
 box.append(label);item.append(box);
}
// Browser-side audio analysis; uses the already tested RGB command, not undocumented music packets.
function stopMusic(d){
 const m=d.music;if(!m)return;d.music=null;m.cancelled=true;
 clearInterval(m.timer);m.stream?.getTracks().forEach(t=>t.stop());
 if(m.audio){m.audio.pause();m.audio.removeAttribute('src');m.audio.load()}
 if(m.url)URL.revokeObjectURL(m.url);if(m.ctx)m.ctx.close().catch(()=>{});
}
async function startMusic(d,file){
 if(!d.device.gatt.connected||d.busy||d.music)return;
 const m={cancelled:false,level:0,hue:0,lastWrite:0};d.music=m;render();
 try{
 const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw Error('Audio analysis unavailable.');
 m.ctx=new Audio();await m.ctx.resume();if(m.cancelled)return;
 const analyser=m.ctx.createAnalyser();analyser.fftSize=1024;analyser.smoothingTimeConstant=.35;
 if(file){m.url=URL.createObjectURL(file);} 
 if(file){m.audio=document.createElement('audio');m.audio.src=m.url;m.audio.loop=false;
 const source=m.ctx.createMediaElementSource(m.audio);source.connect(analyser);analyser.connect(m.ctx.destination);
 m.audio.onended=()=>{stopMusic(d);render()};await m.audio.play();
 }else{
 const stream=await navigator.mediaDevices.getUserMedia({audio:true});if(m.cancelled){stream.getTracks().forEach(t=>t.stop());return}m.stream=stream;m.ctx.createMediaStreamSource(stream).connect(analyser);
 }
 if(m.cancelled)return;
 const data=new Uint8Array(analyser.frequencyBinCount);m.timer=setInterval(async()=>{
 if(m.cancelled||!d.device.gatt.connected||document.hidden){stopMusic(d);render();return}
 if(d.busy||m.writing)return;analyser.getByteFrequencyData(data);
 let total=0;const bins=Math.max(2,Math.floor(240/(m.ctx.sampleRate/analyser.fftSize)));for(let i=1;i<=bins;i++)total+=data[i];const gain=.5+((d.micSensitivity??50)/100)*2;const energy=Math.min(1,total/(bins*255)*gain);
 m.level=.45*m.level+.55*energy;m.hue=(m.hue+energy*9)%360;
 const light=.12+.65*m.level;
 const rgb=[0,120,240].map(offset=>Math.round(255*light*(.45+.55*(1+Math.cos((m.hue+offset)*Math.PI/180))/2)));
 const packet=Uint8Array.from([0x7e,7,5,3,...rgb,16,0xef]);m.writing=true;
 try{if(d.characteristic.properties.writeWithoutResponse)await d.characteristic.writeValueWithoutResponse(packet);else await d.characteristic.writeValueWithResponse(packet)}
 catch(e){stopMusic(d);notice.textContent='Music Match stopped: '+e.message;render()}finally{m.writing=false}
 },200);render();
 }catch(e){stopMusic(d);notice.textContent='Music Match: '+e.message;render()}
}
// Device microphone command IDs and frame format: https://github.com/l0lsec/LotusLampX/blob/main/cli/protocol.py
async function deviceMic(d,on){
 if(d.busy||!d.device.gatt.connected)return;
 const m=d.music;stopMusic(d);d.busy=true;render();
 try{
 while(m?.writing)await new Promise(r=>setTimeout(r,25));
 const packet=Uint8Array.from([0x7e,7,7,on?1:0,255,255,255,0,0xef]);
 if(d.characteristic.properties.writeWithoutResponse)await d.characteristic.writeValueWithoutResponse(packet);else await d.characteristic.writeValueWithResponse(packet);
 d.nativeMic=on;d.musicOpen=true;d.last='Device MIC '+(on?'enabled':'disabled')+' command sent — verify at lamp';log(d.name+': '+d.last);
 }catch(e){notice.textContent='Device MIC failed: '+e.message}finally{d.busy=false;render()}
}
function musicPanel(d,item,connected){
 const box=el('details');box.open=!!d.musicOpen||!!d.music||!!d.nativeMic;box.ontoggle=()=>{d.musicOpen=box.open};box.append(el('summary','Music Match'));
 const tabs=el('div',undefined,'row');const source=d.musicSource||'Device MIC';
 for(const name of ['Device MIC','Phone MIC','Music']){const b=btn(name,()=>{d.musicSource=name;d.musicOpen=true;render()});b.classList.toggle('active',name===source);tabs.append(b)}box.append(tabs);
 const sensitivity=el('input');sensitivity.type='range';sensitivity.min=0;sensitivity.max=100;sensitivity.value=d.micSensitivity??50;
 const label=el('label','Sensitivity: '+sensitivity.value+'%');label.append(sensitivity);
 sensitivity.oninput=()=>{d.micSensitivity=Number(sensitivity.value);label.firstChild.textContent='Sensitivity: '+sensitivity.value+'%'};
 sensitivity.onchange=()=>{if(source==='Device MIC'&&connected&&d.nativeMic)lightCommand(d,[0x7e,7,6,Math.round(d.micSensitivity*255/100),255,255,255,0,0xef],'Device MIC sensitivity '+d.micSensitivity+'%')};
 if(source==='Device MIC'){
 box.append(el('p','Uses the microphone inside a compatible light controller. No phone microphone permission needed. The lamp may continue reacting after disconnecting.'));
 const b=btn(d.nativeMic?'Stop Device MIC':'Start Device MIC',()=>deviceMic(d,!d.nativeMic));b.disabled=!connected||d.busy;box.append(b);
 if(d.nativeMic)box.append(el('p','Device MIC command sent. Check the physical light.'));
 }else{
 box.append(el('p','Audio is analysed locally while this page is open. Smooth colour response without strobe effects.'));
 if(d.music){box.append(el('p','Sound match active / starting'),btn('Stop Music Match',()=>{stopMusic(d);render()}))}
 else if(source==='Phone MIC'){const b=btn('Start Phone MIC',()=>{d.musicOpen=true;startMusic(d)});b.disabled=!connected||d.busy||!!d.nativeMic;box.append(b)}
 else{const l=el('label','Select a local audio file'),file=el('input');file.type='file';file.accept='audio/*';file.disabled=!connected||d.busy||!!d.nativeMic;file.onchange=()=>{if(file.files[0]){d.musicOpen=true;startMusic(d,file.files[0])}};l.append(file);box.append(l)}
 if(d.nativeMic)box.append(btn('Stop Device MIC first',()=>deviceMic(d,false)));
 }
 sensitivity.disabled=!connected||d.busy;box.append(label);item.append(box)
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){for(const d of bleLights.values())stopMusic(d);render()}});
 function bluetoothDashboard(){
 if(!bleLights.size&&!savedLights.length)return;
 const a=section('Direct Bluetooth lights','Real controllers connected to this browser. Commands are not confirmed by the lamp; check the physical response.');
 savedOfflinePanel(a);
 for(const [id,d] of bleLights){
 const item=el('article'),connected=d.device.gatt.connected;
 item.append(el('h3',d.name),el('p',connected?'Bluetooth connected':'Disconnected'),el('p',d.last));
 const row=el('div',undefined,'row');
 const on=btn('Turn on',()=>lightCommand(d,[0x7e,4,4,1,255,255,255,0,0xef],'Power on'));
 const off=btn('Turn off',()=>lightCommand(d,[0x7e,4,4,0,0,0,255,0,0xef],'Power off'));
 on.disabled=off.disabled=!connected||d.busy;row.append(on,off);item.append(row);
 const l=el('label','Brightness (0–100%)'),s=el('input');s.type='range';s.min=0;s.max=100;s.value=d.brightness??50;s.disabled=!connected||d.busy;s.onchange=()=>{d.brightness=Number(s.value);lightCommand(d,[0x7e,7,1,d.brightness,255,255,255,0,0xef],'Brightness '+s.value+'%')};l.append(s);item.append(l);
 const cl=el('label','RGB colour'),c=el('input');c.type='color';c.value=d.color??'#ffffff';c.disabled=!connected||d.busy;c.onchange=()=>{d.color=c.value;lightCommand(d,[0x7e,7,5,3,...[1,3,5].map(i=>parseInt(c.value.slice(i,i+2),16)),16,0xef],'Colour '+c.value)};cl.append(c);item.append(cl);
 effectPanel(d,item,connected);musicPanel(d,item,connected);
 item.append(btn('Rename',()=>{const n=prompt('Light name',d.name);if(n?.trim()){d.name=n.trim();remember(d);render()}}),btn(connected?'Disconnect':'Reconnect',()=>{if(connected){stopMusic(d);d.auto=false;remember(d);d.device.gatt.disconnect();render()}else{attachLight(d.device).then(render).catch(e=>{notice.textContent='Reconnect failed: '+e.message})}}),btn('Remove',()=>{stopMusic(d);if(d.device.gatt.connected)d.device.gatt.disconnect();bleLights.delete(id);forget(id);render()}));a.append(item)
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
if('serviceWorker' in navigator&&import.meta.env.PROD)navigator.serviceWorker.register('./sw.js').catch(()=>{});render();restoreLights();