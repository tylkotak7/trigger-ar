const $=q=>document.querySelector(q),v=$('video'),c=$('canvas'),g=c.getContext('2d'),msg=$('#msg')
let w,h,play=false,solo=false,hp=100,enemy=100,ammo=12,last=-1000,hit=-1000,hurt=-1000,reloading=0,aim=false,peer,conn,model,scan=-1000,detected=false,audio,leader=false,ready=false,seq=0,received=0,ended=false
function resize(){w=c.width=innerWidth;h=c.height=innerHeight}
resize();onresize=resize
function tone(f,d=.12){if(!audio)return;let o=audio.createOscillator(),a=audio.createGain(),t=audio.currentTime;o.type='triangle';o.frequency.value=f;o.frequency.exponentialRampToValueAtTime(f/4,t+d);a.gain.value=.35;a.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(a).connect(audio.destination);o.start();o.stop(t+d)}
async function landscape(){
 try{if(!document.fullscreenElement)await document.documentElement.requestFullscreen?.({navigationUI:'hide'})}catch{}
 try{await screen.orientation.lock('landscape')}catch{}
}
function init(){landscape();try{audio=new AudioContext();audio.resume()}catch{}$('article').hidden=true;$('#cancel').hidden=false}
function start(){begin();$('main').hidden=true;$('aside').hidden=false;tone(880)}
function finish(s){if(ended)return;ended=true;$('#again').hidden=true;document.querySelector('#cameraStart')?.remove();clearInterval(pulse);clearTimeout(deadline);play=false;$('main').hidden=false;$('aside').hidden=true;$('#desc').textContent=s;msg.textContent='';$('#cancel').textContent='Powrót do menu';v.srcObject?.getTracks().forEach(t=>t.stop());v.srcObject=null;setTimeout(()=>peer?.destroy(),600)}
$('#cancel').onclick=$('#exit').onclick=()=>{if(connected&&!ended)conn.send('bye');location.reload()}
$('#solo').onclick=()=>{init();solo=true;start()}
$('#host').onclick=()=>room(true)
$('#join').onclick=()=>room(false)
let pulse,deadline,localReady=false,connected=false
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
if(!/^\d{6}$/.test(id)){msg.textContent='Wpisz kod 6 cyfr.';return}
init()
const hint='Sprawdź kod i połączenie z internetem.'
msg.textContent='Łączenie z serwerem…'
timeout(20000,'Serwer nie odpowiada. '+hint)
function waiting(){
clearTimeout(deadline)
if(create)msg.textContent='Kod pokoju  '+id+'\n'+'1 na 1'+' • czekam na rywala…'
else{msg.textContent='Szukam pokoju '+id+'…';timeout(20000,'Nie udało się połączyć z pokojem. '+hint)}
}
try{

await script('mqtt@5.10.3/dist/mqtt.min.js')
if(ended)return
const client=mqtt.connect('wss://broker.emqx.io:8084/mqtt',{reconnectPeriod:0,connectTimeout:14000})
peer={destroy:()=>client.end(true)}
const mine=crypto.randomUUID(),topic='trigger-ar/v3/'+id+'/',side=create?'a':'b'
let other
conn={send:d=>client.publish(topic+side,JSON.stringify([mine,other,d]),{qos:1})}
client.on('error',()=>finish('Błąd serwera. Sprawdź internet.'))
client.on('close',()=>finish('Przerwano połączenie z serwerem.'))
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
btn.onclick=()=>{landscape();btn.remove();audio?.resume();camera()}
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
model=await PoseLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(base+'/wasm'),{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'},numPoses:1,runningMode:'VIDEO'})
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
if(d==='bye')return finish('Rywal opuścił pokój.')
if(!Array.isArray(d)||d[1]!==round)return
const [kind,,n,x,y,z]=d
if(kind==='again'&&(over||next&&(wins===2||losses===2))){otherVote=true;if(over)review();return}
if(!play)return
if(leader&&kind==='shot'&&n===received+1&&[10,25].includes(x)){
received++;damage(false,x)
}
if(!leader&&kind==='hp'&&Number.isInteger(n)&&n>version&&[x,y].every(a=>Number.isInteger(a)&&a>=0&&a<=100)&&[10,25].includes(z)){
version=n;state(y,x,z)
}
}
let wins=0,losses=0,round=0,version=0,go=0,next=0,over=false,vote=false,otherVote=false
let shots=0,hits=0,heads=0,feedback='',banner='',ticks=4
function begin(){
round++;version=received=seq=0;hp=enemy=100;ammo=12;reloading=0
last=hit=hurt=scan=-1000;aim=0;go=performance.now()+3000;ticks=4;next=0;play=true
}
function damage(own,d){
const a=Math.max(0,hp-(own?0:d)),b=Math.max(0,enemy-(own?d:0))
if(!solo)conn.send(['hp',round,++version,a,b,d])
state(a,b,d)
}
function state(a,b,d){
if(a<hp){loss=hp-a;hurt=performance.now();navigator.vibrate?.(d===25?[80,40,130]:[55,30,65]);sound(.12,.34,1.9);tone(142,.28)}
if(b<enemy){hits++;if(d===25)heads++;feedback=d===25?'HEADSHOT  −25':'TRAFIENIE  −10';hit=performance.now();tone(d===25?2300:1500)}
hp=a;enemy=b
if(a&&b)return
play=false
if(a)wins++;else losses++
banner=a?'RUNDA DLA CIEBIE':'RUNDA DLA RYWALA'
next=performance.now()+2000
}
function result(){
next=0;over=true
$('aside').hidden=true;$('main').hidden=false
$('#desc').textContent=(solo?'Trening ukończony':wins===2?'Wygrywasz mecz':'Przegrywasz mecz')+'  •  '+wins+' : '+losses
msg.textContent='Celność '+Math.round(100*hits/Math.max(1,shots))+'%   •   Trafienia '+hits+'/'+shots+'\nTrafienia w głowę '+heads
$('#again').hidden=false;$('#again').textContent=solo?'Powtórz trening':otherVote?'Przyjmij rewanż':'Rewanż'
$('#cancel').textContent='Opuść grę'
tone(wins===2?1300:200,.45)
}
$('#again').onclick=()=>{if(!over||vote)return;vote=true;if(!solo)conn.send(['again',round]);review()}
function review(){
if(vote&&(solo||otherVote)){
over=vote=otherVote=false;wins=losses=shots=hits=heads=0;$('#again').hidden=true;start()
}else $('#again').textContent=vote?'Czekam na rywala…':'Przyjmij rewanż'
}
function reload(){if(!play||ammo===12||reloading)return;reloading=performance.now()+1150;tone(450);sound(.55,.14,.4);setTimeout(()=>{if(reloading)sound(.7,.19,.55)},730)}
$('#reload').onclick=reload
function fire(){
let t=performance.now()
if(!play||h>w||t<go||reloading||t-last<225)return
if(!ammo)return reload()
ammo--;shots++;last=t;sound(.8,.19,.85);tone(185,.16);if(t-hurt>260)navigator.vibrate?.(18)
if(aim&&(solo||t-scan<300)){
if(solo||leader)damage(true,aim);else conn.send(['shot',round,++seq,aim])
}
if(!ammo&&play)reload()
}
$('#fire').onpointerdown=fire
onkeydown=e=>{if(e.code==='Space')fire();if(e.code==='KeyR')reload()}
function zone(p){
if(!p)return 0
const ratio=(v.videoWidth||640)/(v.videoHeight||480)
const ok=i=>p[i]?.visibility>=.55
const dist=(a,b)=>Math.hypot((a.x-b.x)*ratio,a.y-b.y)
const center={x:.5,y:.5}
if(ok(0)&&ok(2)&&ok(5)){
const width=Math.max(dist(p[2],p[5])*1.15,ok(7)&&ok(8)?dist(p[7],p[8])*.56:0)
const x=(p[2].x+p[5].x+p[0].x)/3,y=(p[2].y+p[5].y)/2+width*.28
if(width>.008&&Math.hypot((x-.5)*ratio,(y-.5)/1.22)<=width)return 25
}
if(!ok(11)||!ok(12))return 0
const span=dist(p[11],p[12])
if(span<.015)return 0
for(const [i,j,r] of [[11,12,.16],[11,13,.14],[13,15,.11],[12,14,.14],[14,16,.11],[23,25,.19],[25,27,.13],[24,26,.19],[26,28,.13]]){
if(!ok(i)||!ok(j))continue
const a=p[i],b=p[j],dx=(b.x-a.x)*ratio,dy=b.y-a.y
const u=Math.max(0,Math.min(1,((.5-a.x)*ratio*dx+(.5-a.y)*dy)/(dx*dx+dy*dy||1)))
if(dist(center,{x:a.x+u*dx/ratio,y:a.y+u*dy})<span*r)return 10
}
return inside(p)?10:0
}
function inside(p){if(!p)return false;let pts=[11,12,24,23].map(i=>p[i]);if(pts.some(a=>a.visibility<.5))return false
let yes=false;pts.forEach((a,i)=>{let b=pts[(i+1)%4];if((a.y>.5)!=(b.y>.5)&&.5<(b.x-a.x)*(.5-a.y)/(b.y-a.y)+a.x)yes=!yes});return yes}
const green='#beff36'
function rect(x,y,a,b,col){g.fillStyle=col;g.fillRect(x,y,a,b)}
function ring(x,y,r,col,l=2){g.strokeStyle=col;g.lineWidth=l;g.beginPath();g.arc(x,y,r,0,7);g.stroke()}
function label(s,x,y,col='white'){g.fillStyle=col;g.font='bold 15px monospace';g.fillText(s,x,y)}
function frame(t){requestAnimationFrame(frame)
g.clearRect(0,0,w,h)
if(ended)next=0
if(play&&h>w){aim=0;rect(0,0,w,h,'#061116ec');g.save();g.textAlign='center';label('OBRÓĆ TELEFON POZIOMO',w/2,h/2,green);g.restore();return}
if(next){
if(t>=next){if(solo||wins===2||losses===2)result();else begin()}
else{
rect(0,0,w,h,'#031115cd');damageFX(t);g.save();g.textAlign='center'
label(feedback&&enemy===0?feedback:'KONIEC RUNDY',w/2,h/2-50,green)
label(banner,w/2,h/2-12)
g.font='bold 44px monospace';g.fillText(wins+' : '+losses,w/2,h/2+46);g.restore();return
}}
if(!play||solo){
let bg=g.createRadialGradient(w*.65,h*.25,0,w*.5,h*.3,h);bg.addColorStop(0,'#274848');bg.addColorStop(1,'#060d10');rect(0,0,w,h,bg)
for(let x=0;x<w;x+=36)rect(x,0,1,h,'#ffffff0b')
for(let y=0;y<h;y+=36)rect(0,y,w,1,'#ffffff0b')
if(!play){for(let r of [45,80,155,190])ring(w*.76,h*.18,r,'#c7ff4322');return}
let dx=Math.sin(t*.002)*w*.32,r=Math.min(48,w*.105)
for(let i=4;i;i--)ring(w/2+dx,h/2,r*i/4,i%2?green:'white',5)
aim=Math.abs(dx)<r/3?25:Math.abs(dx)<r?10:0
}else if(t-scan>95&&v.readyState>=2){scan=t;try{const poses=model.detectForVideo(v,t).landmarks;detected=poses.length>0
aim=zone(poses[0])}catch{finish('Błąd analizy obrazu.');return}}
if(reloading&&t>=reloading){ammo=12;reloading=0;tone(750)}
weapon(t);damageFX(t)
g.save()
const pad=Math.max(26,w*.065),bar=Math.min(232,w*.285)
let shade=g.createLinearGradient(0,0,0,90);shade.addColorStop(0,'#030912ed');shade.addColorStop(1,'#03091200');rect(0,0,w,90,shade)
g.shadowColor='#000';g.shadowBlur=4
label('TY   '+hp+' HP',pad,26,hp<=25?'#ff6464':green)
g.textAlign='right';label((solo?'TARCZA':'RYWAL')+'   '+enemy+' HP',w-pad,26)
for(let i=0;i<20;i++){
 const step=bar/20
 rect(pad+i*step,35,step-2,7,hp>5*i?(hp<=25?'#ff4357':green):'#ffffff36')
 rect(w-pad-(i+1)*step,35,step-2,7,enemy>5*i?'#ff795c':'#ffffff36')
}
g.textAlign='center';label(wins+' : '+losses,w/2,25)
label(solo?'TRENING':('RUNDA '+(wins+losses+1)),w/2,45,'#c9dfe0')
label(reloading?'↻':ammo+' / 12',w*.84,h-26,ammo<=3?'#ffac72':'white')
if(hp<=25)label('NISKIE HP',w/2,h-22,'#ffb3af')
g.translate(w/2,h/2)
if(t<go){
let n=Math.ceil((go-t)/1000)
if(n!==ticks){ticks=n;tone(660)}
rect(-100,-66,200,132,'#071115dc');label('PRZYGOTUJ SIĘ',0,-32,green)
g.font='bold 60px monospace';g.fillText(n,0,36);g.restore();return
}
if(ticks){ticks=0;tone(1250)}
if(t<go+550)label('START',0,-80,green)
if(reloading){rect(-52,62,104,4,'#102126');rect(-52,62,104*(1-(reloading-t)/1150),4,green);label('PRZEŁADOWANIE',0,53)}

for(let i=0;i<4;i++){g.rotate(Math.PI/2);rect(9+Math.max(0,1-(t-last)/180)*12,-1,12,2,aim?green:'white');if(t-hit<230){g.save();g.rotate(.785);rect(6,-2,14,4,feedback.startsWith("HEAD")?"#ffba43":green);g.restore()}}
ring(0,0,2,aim?green:'white')
g.textAlign='center';label(t-hit<350?feedback:aim===25?'GŁOWA':aim?'W CELU':solo?'Traf w tarczę':detected?'':'Szukam sylwetki',0,-44,aim?green:'white')
g.restore()}
requestAnimationFrame(frame)

let loss=0,heart=-1000
function sound(low,duration,volume){
 if(!audio||!audio.createBuffer)return
 const len=Math.floor(audio.sampleRate*duration),buf=audio.createBuffer(1,len,audio.sampleRate),data=buf.getChannelData(0)
 let n=0
 for(let i=0;i<len;i++){n+=low*(Math.random()*2-1-n);data[i]=n*volume*Math.exp(-5*i/len)}
 const src=audio.createBufferSource();src.buffer=buf;src.connect(audio.destination);src.start()
}
function damageFX(t){
 const age=t-hurt,k=Math.max(0,1-age/650),critical=hp<=25&&hp>0
 if(critical&&t-heart>950){heart=t;tone(95,.14);setTimeout(()=>{if(play&&hp<=25)tone(76,.12)},165)}
 if(!k&&!critical)return
 const edge=g.createRadialGradient(w/2,h/2,h*.14,w/2,h/2,w*.56)
 edge.addColorStop(0,'#ff171700');edge.addColorStop(.64,'#ac00186a');edge.addColorStop(1,'#ff1837')
 g.save();g.globalAlpha=Math.min(1,k*1.35+(critical?.34+.18*Math.cos(t*.0066):0))
 rect(0,0,w,h,edge)
 for(let i=0;i<2;i++){
 g.save();if(i){g.translate(w,h);g.rotate(Math.PI)}
 const grad=g.createLinearGradient(0,0,0,h*.22)
 grad.addColorStop(0,'#ff1434');grad.addColorStop(1,'#ff143400');rect(0,0,w,h*.22,grad);g.restore()
 }
 g.restore()
 if(k){g.save();g.textAlign='center';g.shadowBlur=6;g.shadowColor='black';g.globalAlpha=Math.min(1,k*3)
 label('−'+loss+' HP',w/2,h*.30-10*(1-k),'#ffb9b9');g.restore()}
}
function weapon(t){
 const dt=t-last,k=Math.max(0,1-dt/190)**2,slide=Math.max(0,1-Math.abs(dt-44)/64)
 const u=reloading?Math.max(0,1-(reloading-t)/1150):0,r=Math.sin(Math.PI*u)**2
 const shock=Math.max(0,1-(t-hurt)/310)
 const scale=Math.min(h/380,w/680)
 g.save();g.translate(w/2+shock*9*Math.sin(t*.1),h/2+shock*6*Math.cos(t*.08));g.scale(scale,scale)
 const yaw=-.19+r*.62+.012*Math.sin(t*.002),pitch=.105+k*.25-r*.38+.007*Math.cos(t*.003),roll=.04-r*.72+shock*.12
 const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll)
 function project(x,y,z){
 const a=x*cr-y*sr,b=x*sr+y*cr,d=z*cp+b*sp
 const f=365/(263+d*cy-a*sy-k*24)
 return [(76+a*cy+d*sy+Math.sin(t*.002)*2-r*35)*f,(107+b*cp-z*sp-k*18+r*38)*f]
 }
 function poly(color,...points){
 g.beginPath();for(const p of points)g.lineTo(...project(...p));g.closePath();g.fillStyle=color;g.fill();g.lineWidth=.55;g.strokeStyle=color;g.stroke()
 }
 const steel=['#364453','#83919b','#202c37','#536371'],dark=['#131b25','#374451','#09111a','#23303a'],accent=['#9fce28','#deff74','#689614','#beff36'],rubber=['#242326','#434348','#17181d','#2b3038']
 function box(x,y,z,X,Y,Z,p=steel){
 const a=[x,y,z],b=[X,y,z],c=[X,Y,z],d=[x,Y,z],e=[x,y,Z],f=[X,y,Z],l=[X,Y,Z],m=[x,Y,Z]
 poly(p[2],a,d,m,e);poly(p[3],b,c,l,f);poly(p[1],a,b,f,e);poly(p[0],a,b,c,d)
 }
 const muzzle=project(0,0,228)
 if(dt<80){
 g.save();g.translate(...muzzle);g.globalCompositeOperation='lighter'
 const halo=g.createRadialGradient(0,0,0,0,0,70);halo.addColorStop(0,'#fffebe');halo.addColorStop(.3,'#ff8e24b0');halo.addColorStop(1,'#fe6a0000');rect(-70,-70,140,140,halo)
 g.rotate(last%5);g.beginPath();for(let i=0;i<16;i++){g.rotate(Math.PI/8);g.lineTo(i%2?7:26+18*Math.sin(i+last),0)}g.fillStyle='#ffed9c';g.fill();g.restore()
 }
 if(dt<330){
 const f=dt/330;g.save();g.translate(60+178*f,70-350*f+405*f*f);g.rotate(15*f)
 rect(-10,-4,20,8,'#a76a24');rect(-10,-3,20,3,'#ffe799');rect(-10,-4,2,8,'#ffe0a2');g.restore()
 }
 // Grip, glove and receiver
 box(-27,20,-28,28,137,47,rubber)
 box(-39,54,-38,37,110,56,dark)
 for(let i=0;i<3;i++)box(-46,49+i*17,-31,-10,64+i*17,54,rubber)
 box(-22,8,2,22,32,213,dark)
 box(-24,17,5,24,21,202,accent)
 box(-27,16,-14,27,42,88,rubber)
 box(-21,-10,192,21,13,226,dark)
 const offset=-slide*27
 function part(x,y,z,X,Y,Z,p){box(x,y,z+offset,X,Y,Z+offset,p)}
 part(-24,-17,0,24,15,212,steel)
 part(-20,-21,0,20,-17,211,dark)
 part(-16,-23,10,16,-21,201,steel)
 part(-4,-32,185,4,-21,198,dark);part(-2,-30,184,2,-25,186,accent)
 for(let i=0;i<5;i++)part(-14,-24,119+i*10,14,-23,124+i*10,dark)
 part(-13,-24,62,18,-22,105,dark);part(-8,-25,68,16,-23,99,steel)
 for(let i=0;i<7;i++)part(-25,-15,8+i*7,-24,10,11+i*7,dark)
 part(-24,-17,-4,24,13,0,dark);part(-18,-12,-6,18,8,-4,steel)
 for(let i=0;i<4;i++)part(-14,-9+i*4,-7,14,-7+i*4,-6,dark)
 part(-25,-27,4,25,-20,32,dark)
 for(let i of [-16,16]){part(i-7,-37,1,i+7,-25,21,steel);part(i-4,-35,0,i+4,-30,1,accent)}
 g.restore()
}
