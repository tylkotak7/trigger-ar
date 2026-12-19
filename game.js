const $=q=>document.querySelector(q),v=$('video'),c=$('canvas'),g=c.getContext('2d'),msg=$('#msg')
let w,h,play=false,solo=false,hp=100,enemy=100,ammo=8,last=-1000,hit=-1000,hurt=-1000,reloading=0,aim=false,peer,conn,model,scan=-1000,detected=false,audio,leader=false,ready=false,seq=0,received=0,ended=false
function resize(){w=c.width=innerWidth;h=c.height=innerHeight}
resize();onresize=resize
function tone(f,d=.12){if(!audio)return;let o=audio.createOscillator(),a=audio.createGain(),t=audio.currentTime;o.type='triangle';o.frequency.value=f;o.frequency.exponentialRampToValueAtTime(f/4,t+d);a.gain.value=.35;a.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(a).connect(audio.destination);o.start();o.stop(t+d)}
function init(){try{audio=new AudioContext();audio.resume()}catch{}$('article').hidden=true;$('#cancel').hidden=false}
function start(){play=true;$('main').hidden=true;$('aside').hidden=false;tone(880)}
function finish(s){if(ended)return;ended=true;document.querySelector('#cameraStart')?.remove();clearInterval(pulse);clearTimeout(deadline);play=false;$('main').hidden=false;$('aside').hidden=true;$('#desc').textContent=s;msg.textContent='';$('#cancel').textContent='Powrót do menu';v.srcObject?.getTracks().forEach(t=>t.stop());v.srcObject=null;setTimeout(()=>peer?.destroy(),600)}
$('#cancel').onclick=$('#exit').onclick=()=>location.reload()
$('#solo').onclick=()=>{init();solo=true;start()}
$('#host').onclick=()=>room(true)
$('#join').onclick=()=>room(false)
let pulse,deadline,localReady=false,connected=false
const relay=document.createElement('label')
relay.innerHTML='<input style="width:auto" type="checkbox"> Tryb zapasowy na obu telefonach<br><small>Publiczny serwer EMQX • bez obrazu</small>'
$('article').append(relay)
function timeout(ms,message){clearTimeout(deadline);deadline=setTimeout(()=>finish(message),ms)}
async function script(path){
for(const url of ['https://cdn.jsdelivr.net/npm/','https://unpkg.com/']){
try{await new Promise((ok,no)=>{let el=document.createElement('script');el.onload=ok;el.onerror=no;el.src=url+path;document.head.append(el)});return}catch{}
}
throw Error('Nie udało się pobrać biblioteki sieciowej. Sprawdź blokowanie skryptów.')
}
async function room(create){
leader=create
let id=create?String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000):$('#code').value.trim()
if(!/^\d{6}$/.test(id)){msg.textContent='Wpisz 6 cyfr kodu.';return}
init()
const backup=relay.firstChild.checked
const hint=backup?'Sprawdź kod i tryb zapasowy na obu telefonach.':'Spróbuj trybu zapasowego na obu telefonach.'
msg.textContent='Łączenie z serwerem…'
timeout(20000,'Serwer nie odpowiada. '+hint)
function waiting(){
clearTimeout(deadline)
if(create)msg.textContent='Kod pokoju  '+id+'\n'+(backup?'Tryb zapasowy':'Tryb zwykły')+' • czekam na rywala…'
else{msg.textContent='Szukam pokoju '+id+'…';timeout(20000,'Nie udało się połączyć z pokojem. '+hint)}
}
try{
let key='trigger-v2-'+id
if(backup){
await script('mqtt@5.10.3/dist/mqtt.min.js')
if(ended)return
const client=mqtt.connect('wss://broker.emqx.io:8084/mqtt',{reconnectPeriod:0,connectTimeout:14000})
peer={destroy:()=>client.end(true)}
const mine=crypto.randomUUID(),topic='trigger-ar/v2/'+id+'/',side=create?'a':'b'
let other
conn={send:d=>client.publish(topic+side,JSON.stringify([mine,other,d]),{qos:1})}
client.on('error',()=>finish('Błąd serwera zapasowego. Sprawdź internet.'))
client.on('close',()=>finish('Przerwano połączenie z serwerem zapasowym.'))
client.on('connect',()=>client.subscribe(topic+(create?'b':'a'),{qos:1},(e,res)=>{
if(e||res[0].qos===128)return finish('Serwer odrzucił pokój.')
waiting()
if(!create){conn.send('hello');pulse=setInterval(()=>conn.send('hello'),900)}
}))
client.on('message',(_,buf,packet)=>{
if(ended||packet.retain||buf.length>256)return
try{
const [from,to,data]=JSON.parse(buf.toString())
if(typeof from!=='string'||(other&&other!==from)||(to!==mine&&!(create&&data==='hello'&&!to)))return
if(create&&data==='hello'){other=from;conn.send('welcome');return}
if(!create&&data==='welcome'){other=from;conn.send('joined');openChannel();return}
if(!other)return
if(create&&data==='joined')openChannel()
else receive(data)
}catch{}
})
return
}
await script('peerjs@1.5.4/dist/peerjs.min.js')
if(ended)return
peer=create?new Peer(key):new Peer()
peer.on('error',e=>finish(e.type==='peer-unavailable'?'Nie znaleziono pokoju. Sprawdź kod i tryb na obu telefonach.':'Błąd sieci ('+e.type+'). '+hint))
peer.on('open',()=>{waiting();if(!create)bind(peer.connect(key,{reliable:true}))})
peer.on('connection',x=>{if(create&&!conn)bind(x);else x.close()})
function bind(x){
conn=x
timeout(18000,'Telefony nie nawiązały połączenia. '+hint)
x.on('close',()=>finish('Rywal się rozłączył.'))
x.on('error',()=>finish('Błąd połączenia. '+hint))
x.on('data',receive)
x.on('open',openChannel)
if(x.open)openChannel()
}
}catch(e){finish(e.message+' '+hint)}
}
let seen=0
function openChannel(){
if(connected||ended)return
connected=true;clearInterval(pulse);clearTimeout(deadline)
seen=Date.now()
pulse=setInterval(()=>{
if(Date.now()-seen>30000)return finish('Brak odpowiedzi rywala.')
conn.send(localReady?'ready':'loading')
},1500)
msg.textContent='Połączono! Zezwól na kamerę.'
let btn=document.createElement('button');btn.id='cameraStart';btn.className='lime';btn.textContent='Włącz kamerę'
msg.after(btn)
btn.onclick=()=>{btn.remove();audio?.resume();camera()}
}
async function camera(){
let stage='kamera'
timeout(90000,'Przekroczono czas uruchamiania kamery lub modelu.')
try{
v.srcObject=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:640}},audio:false})
if(ended){v.srcObject.getTracks().forEach(t=>t.stop());return}
await v.play()
stage='model sylwetki'
msg.textContent='Połączono • pobieranie modelu sylwetki…'
for(const cdn of ['https://cdn.jsdelivr.net/npm/','https://unpkg.com/']){
try{
const base=cdn+'@mediapipe/tasks-vision@0.10.14'
const {FilesetResolver,PoseLandmarker}=await import(base+'/vision_bundle.mjs')
model=await PoseLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(base+'/wasm'),{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'},runningMode:'VIDEO'})
break
}catch(e){if(cdn.includes('unpkg'))throw e}
}
if(ended)return
clearTimeout(deadline)
localReady=true;msg.textContent='Kamera działa. Czekam na kamerę rywala…'
conn.send('ready')
if(ready)start()
}catch(e){finish(stage==='kamera'?'Kamera ('+e.name+'). Zezwól na dostęp w Chrome lub Safari.':'Błąd modelu sylwetki: '+e.message.slice(0,100))}
}
function receive(d){
if(ended)return
seen=Date.now()
if(d==='ready'){if(!ready){ready=true;if(localReady){conn.send('ready');start()}}return}
if(!play)return
if(leader&&d===received+1){received++;damage(false)}
if(!leader&&Array.isArray(d)&&d.length===2&&d.every(n=>[0,25,50,75,100].includes(n)))state(d[1],d[0])
}
function damage(own){let a=hp-(own?0:25),b=enemy-(own?25:0);if(!solo)conn.send([a,b]);state(a,b)}
function state(a,b){if(a<hp){hurt=performance.now();navigator.vibrate?.(90);tone(120)}if(b<enemy){hit=performance.now();tone(1700)}hp=a;enemy=b;if(!a||!b)finish(a?'Wygrana!  '+a+' HP pozostało.':'Przegrana. Rywalowi zostało '+b+' HP.')}
function reload(){if(!play||ammo===8||reloading)return;reloading=performance.now()+1200;tone(450)}
$('#reload').onclick=reload
function fire(){let t=performance.now();if(!play||reloading||t-last<225)return;if(!ammo)return reload();ammo--;last=t;tone(310);navigator.vibrate?.(18)
if(aim&&(solo||t-scan<300)){if(solo||leader)damage(true);else conn.send(++seq)}}
$('#fire').onpointerdown=fire
onkeydown=e=>{if(e.code==='Space')fire();if(e.code==='KeyR')reload()}
function inside(p){if(!p)return false;let pts=[11,12,24,23].map(i=>p[i]);if(pts.some(a=>a.visibility<.5))return false
let yes=false;pts.forEach((a,i)=>{let b=pts[(i+1)%4];if((a.y>.5)!=(b.y>.5)&&.5<(b.x-a.x)*(.5-a.y)/(b.y-a.y)+a.x)yes=!yes});return yes}
const green='#beff36'
function rect(x,y,a,b,col){g.fillStyle=col;g.fillRect(x,y,a,b)}
function ring(x,y,r,col,l=2){g.strokeStyle=col;g.lineWidth=l;g.beginPath();g.arc(x,y,r,0,7);g.stroke()}
function label(s,x,y,col='white'){g.fillStyle=col;g.font='bold 15px monospace';g.fillText(s,x,y)}
function frame(t){requestAnimationFrame(frame)
g.clearRect(0,0,w,h)
if(!play||solo){
let bg=g.createRadialGradient(w*.65,h*.25,0,w*.5,h*.3,h);bg.addColorStop(0,'#274848');bg.addColorStop(1,'#060d10');rect(0,0,w,h,bg)
for(let x=0;x<w;x+=36)rect(x,0,1,h,'#ffffff0b')
for(let y=0;y<h;y+=36)rect(0,y,w,1,'#ffffff0b')
if(!play){for(let r of [45,80,155,190])ring(w*.76,h*.18,r,'#c7ff4322');return}
let dx=Math.sin(t*.002)*w*.32,r=Math.min(48,w*.105)
for(let i=4;i;i--)ring(w/2+dx,h/2,r*i/4,i%2?green:'white',5)
aim=Math.abs(dx)<r
}else if(t-scan>95&&v.readyState>=2){scan=t;try{let p=model.detectForVideo(v,t).landmarks[0];detected=!!p;aim=inside(p)}catch{finish('Błąd analizy obrazu.');return}}
if(reloading&&t>=reloading){ammo=8;reloading=0;tone(750)}
if(t-hurt<400){g.strokeStyle='#ff3945';g.lineWidth=36;g.strokeRect(0,0,w,h)}
rect(0,0,w,78,'#061016cc');label('TY  '+hp+' HP',18,35,green);label((solo?'CEL':'RYWAL')+'  '+enemy,w-128,35)
rect(18,48,(w/2-32)*hp/100,6,green);rect(w/2+14,48,(w/2-32)*enemy/100,6,'#ff6855')
g.save();g.translate(w/2,h/2)
for(let i=0;i<4;i++){g.rotate(Math.PI/2);rect(9,-1,12,2,aim?green:'white');if(t-hit<230){g.save();g.rotate(.785);rect(6,-2,14,4,green);g.restore()}}
ring(0,0,2,aim?green:'white')
g.textAlign='center';label(t-hit<240?'−25':aim?'W CELU':solo?'Traf w tarczę':detected?'':'Szukam sylwetki',0,-44,aim?green:'white')
g.translate(0,h*.5);g.scale(Math.min(w/390,h/720),Math.min(w/390,h/720));g.translate(0,reloading?105:-Math.max(0,1-(t-last)/160)*32)
if(t-last<75){ring(0,-195,23,'#fff688',16);rect(-6,-242,12,68,'white')}
for(let i=0;i<100;i++){let b=26+i*.29;rect(-b,-175+i*1.6,2*b,2,'#526169');rect(-b+5,-175+i*1.6,b*2-10,2,'#263039')}
rect(-57,-65,114,80,'#11191e');rect(-40,-83,80,24,'#0b1115');rect(-4,-186,8,13,green)
for(let x of [-32,24])rect(x,-79,8,8,green)
label(reloading?'…':ammo+' / 8',0,-28,ammo?green:'#ff6855');g.restore()}
requestAnimationFrame(frame)

