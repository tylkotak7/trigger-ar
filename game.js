const $=q=>document.querySelector(q),v=$('video'),c=$('canvas'),g=c.getContext('2d'),msg=$('#msg')
let w,h,play=false,solo=false,hp=100,enemy=100,ammo=8,last=-1000,hit=-1000,hurt=-1000,reloading=0,aim=false,peer,conn,model,scan=-1000,detected=false,audio,leader=false,ready=false,seq=0,received=0,ended=false
function resize(){w=c.width=innerWidth;h=c.height=innerHeight}
resize();onresize=resize
function tone(f,d=.12){if(!audio)return;let o=audio.createOscillator(),a=audio.createGain(),t=audio.currentTime;o.type='triangle';o.frequency.value=f;o.frequency.exponentialRampToValueAtTime(f/4,t+d);a.gain.value=.35;a.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(a).connect(audio.destination);o.start();o.stop(t+d)}
function init(){audio=new AudioContext();audio.resume();$('article').hidden=true;$('#cancel').hidden=false}
function start(){play=true;$('main').hidden=true;$('aside').hidden=false;tone(880)}
function finish(s){if(ended)return;ended=true;play=false;$('main').hidden=false;$('aside').hidden=true;$('#desc').textContent=s;msg.textContent='';$('#cancel').textContent='Powrót do menu';v.srcObject?.getTracks().forEach(t=>t.stop());v.srcObject=null;setTimeout(()=>peer?.destroy(),600)}
$('#cancel').onclick=$('#exit').onclick=()=>location.reload()
$('#solo').onclick=()=>{init();solo=true;start()}
$('#host').onclick=()=>room(true)
$('#join').onclick=()=>room(false)
async function room(create){
leader=create
let id=create?String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000):$('#code').value
if(!/^\d{6}$/.test(id)){msg.textContent='Wpisz 6 cyfr kodu.';return}
init()
try{
msg.textContent='Zezwól na dostęp do kamery…'
v.srcObject=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:640}},audio:false});await v.play()
msg.textContent='Wczytywanie wykrywania sylwetki…'
const base='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14'
const {FilesetResolver,PoseLandmarker}=await import(base+'/vision_bundle.mjs')
model=await PoseLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(base+'/wasm'),{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'},runningMode:'VIDEO'})
msg.textContent='Łączenie…'
await new Promise((ok,no)=>{let el=document.createElement('script');el.onload=ok;el.onerror=no;el.src='https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';document.head.append(el)})
let key='trigger-k7-'+id
peer=create?new Peer(key):new Peer()
peer.on('error',()=>finish('Błąd połączenia. Sprawdź kod lub spróbuj wspólnego Wi-Fi.'))
peer.on('open',()=>{if(create)msg.textContent='Kod pokoju  '+id+'\nCzekam na rywala…';else bind(peer.connect(key,{reliable:true}))})
peer.on('connection',x=>{if(create&&!conn)bind(x);else x.close()})
}catch(e){finish(v.srcObject?'Nie udało się załadować modułów gry. Sprawdź internet.':'Otwórz w Chrome lub Safari i zezwól na kamerę.')}
}
function bind(x){conn=x;x.on('close',()=>finish('Rywal się rozłączył.'));x.on('error',()=>finish('Utracono połączenie.'))
x.on('open',()=>{x.send('ready');msg.textContent='Rywal połączony…'})
x.on('data',d=>{
if(ended)return
if(d==='ready'&&!ready){ready=true;start();return}
if(!play)return
if(leader&&d===received+1){received++;damage(false)}
if(!leader&&Array.isArray(d)&&d.length===2&&d.every(n=>[0,25,50,75,100].includes(n)))state(d[1],d[0])
})}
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
