const $=q=>document.querySelector(q),v=$('video'),c=$('canvas'),g=c.getContext('2d'),msg=$('#msg')
let w,h,play=false,solo=false,hp=100,enemy=100,ammo=12,last=-1000,hit=-1000,hurt=-1000,reloading=0,aim=false,peer,conn,model,scan=-1000,detected=false,audio,leader=false,ready=false,seq=0,received=0,ended=false
function resize(){w=c.width=innerWidth;h=c.height=innerHeight}
resize();onresize=resize
function tone(f,d=.12){if(!audio)return;let o=audio.createOscillator(),a=audio.createGain(),t=audio.currentTime;o.type='triangle';o.frequency.value=f;o.frequency.exponentialRampToValueAtTime(f/4,t+d);a.gain.value=.35;a.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(a).connect(audio.destination);o.start();o.stop(t+d)}
function init(){try{audio=new AudioContext();audio.resume()}catch{}$('article').hidden=true;$('#cancel').hidden=false}
function start(){begin();$('main').hidden=true;$('aside').hidden=false;tone(880)}
function finish(s){if(ended)return;ended=true;if($('#sample'))$('#sample').hidden=true;$('#again').hidden=true;document.querySelector('#cameraStart')?.remove();clearInterval(pulse);clearTimeout(deadline);play=false;$('main').hidden=false;$('aside').hidden=true;$('#desc').textContent=s;msg.textContent='';$('#cancel').textContent='Powrót do menu';v.srcObject?.getTracks().forEach(t=>t.stop());v.srcObject=null;setTimeout(()=>peer?.destroy(),600)}
$('#cancel').onclick=$('#exit').onclick=()=>{if(connected&&!ended)conn.send('bye');location.reload()}
$('#solo').onclick=()=>{init();solo=true;start()}
$('#host').onclick=()=>room(true)
if($('#trio'))$('#trio').onclick=()=>groupRoom(true,String(1000000+crypto.getRandomValues(new Uint32Array(1))[0]%9000000))
$('#join').onclick=()=>{let code=$('#code').value.trim();if(/^\d{7}$/.test(code))groupRoom(false,code);else room(false)}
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
if(!/^\d{6}$/.test(id)){msg.textContent='Wpisz kod 6 lub 7 cyfr.';return}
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
model=await PoseLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(base+'/wasm'),{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'},numPoses:trio?2:1,runningMode:'VIDEO'})
break
}catch(e){if(cdn.includes('unpkg'))throw e}
}
if(ended)return
clearTimeout(deadline)
if(trio)return calibrate()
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
if(a<hp){hurt=performance.now();navigator.vibrate?.(90);tone(120)}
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
function reload(){if(!play||ammo===12||reloading)return;reloading=performance.now()+1150;tone(450)}
$('#reload').onclick=reload
function fire(){
let t=performance.now()
if(!play||t<go||reloading||t-last<225)return
if(!ammo)return reload()
ammo--;shots++;last=t;tone(310);navigator.vibrate?.(18)
if(aim&&(solo||t-scan<(trio?200:300))){
if(trio)send3(['hit',matchRound,++seq,target,aim]);else if(solo||leader)damage(true,aim);else conn.send(['shot',round,++seq,aim])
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
if(calibrating&&!ended){ring(w/2,h/2,Math.min(w,h)*.1,'white',3);return}
if(ended)next=0
if(next){
if(t>=next){if(solo||wins===2||losses===2)result();else begin()}
else{
rect(0,0,w,h,'#031115cd');g.save();g.textAlign='center'
label(feedback&&enemy===0?feedback:'KONIEC RUNDY',w/2,h/2-50,green)
label(banner,w/2,h/2-12)
g.font='bold 44px monospace';g.fillText(wins+' : '+losses,w/2,h/2+46);g.restore();return
}}
if(!play||solo){
let bg=g.createRadialGradient(w*.65,h*.25,0,w*.5,h*.3,h);bg.addColorStop(0,'#274848');bg.addColorStop(1,'#060d10');rect(0,0,w,h,bg)
for(let x=0;x<w;x+=36)rect(x,0,1,h,'#ffffff0b')
for(let y=0;y<h;y+=36)rect(0,y,w,1,'#ffffff0b')
if(trio&&!ended&&phase==='fight'&&!hp){
 g.save();g.textAlign='center';label('ODPADASZ Z RUNDY',w/2,h/2,green);label('Czekaj na wynik rywali',w/2,h/2+32);g.restore();return
}
if(!play){for(let r of [45,80,155,190])ring(w*.76,h*.18,r,'#c7ff4322');return}
let dx=Math.sin(t*.002)*w*.32,r=Math.min(48,w*.105)
for(let i=4;i;i--)ring(w/2+dx,h/2,r*i/4,i%2?green:'white',5)
aim=Math.abs(dx)<r/3?25:Math.abs(dx)<r?10:0
}else if(t-scan>95&&v.readyState>=2){scan=t;try{const poses=model.detectForVideo(v,t).landmarks;detected=poses.length>0
if(trio){
 const old=target
 ;[target,aim]=poses.length?autoAim(poses,capture()):[-1,0]
 if(old!==target)targets()
}else aim=zone(poses[0])}catch{finish('Błąd analizy obrazu.');return}}
if(reloading&&t>=reloading){ammo=12;reloading=0;tone(750)}
if(t-hurt<400){g.strokeStyle='#ff3945';g.lineWidth=36;g.strokeRect(0,0,w,h)}
rect(0,0,w,78,'#061016cc');label((trio?tag(me)+'  ':'TY  ')+hp+' HP',18,35,green);label((trio?(target<0?'CEL':tag(target)):solo?'CEL':'RYWAL')+'  '+(trio&&target<0?'—':enemy),w-128,35)
rect(18,48,(w/2-32)*hp/100,6,green);rect(w/2+14,48,(w/2-32)*enemy/100,6,'#ff6855')
g.save();g.textAlign='center';label(trio?score[me]+' ★':wins+' : '+losses,w/2,34)
label(solo?'TRENING':('RUNDA '+(trio?score.reduce((a,b)=>a+b,1):wins+losses+1)),w/2,73,'#c9dfe0')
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
if(t-hurt<400){rect(-w/2,-h/2,w,h,'#ff33451c');label('OBRAŻENIA',0,-105,'#ff625e')}

for(let i=0;i<4;i++){g.rotate(Math.PI/2);rect(9,-1,12,2,aim?green:'white');if(t-hit<230){g.save();g.rotate(.785);rect(6,-2,14,4,green);g.restore()}}
ring(0,0,2,aim?green:'white')
g.textAlign='center';label(t-hit<350?feedback:aim===25?'GŁOWA':aim?'W CELU':solo?'Traf w tarczę':detected?'':'Szukam sylwetki',0,-44,aim?green:'white')
g.translate(0,h*.5);g.scale(Math.min(w/390,h/720),Math.min(w/390,h/720));g.translate(0,reloading?105:-Math.max(0,1-(t-last)/160)*32)
g.rotate(Math.sin(t*.002)*.018)
if(t-last<220){let a=(t-last)/220;g.save();g.translate(30+150*a,-125-100*Math.sin(a*3));g.rotate(a*9);rect(-9,-4,18,8,'#e1aa54');rect(-7,-3,14,2,'#ffea94');g.restore()}
if(t-last<75){ring(0,-195,23,'#fff688',16);rect(-6,-242,12,68,'white')}
for(let i=0;i<100;i++){let b=26+i*.29;rect(-b,-175+i*1.6,2*b,2,'#526169');rect(-b+5,-175+i*1.6,b*2-10,2,'#263039')}
for(let i=0;i<6;i++)rect(-32-i*2,-126+i*8,64+i*4,4,'#111f28')
rect(-17,-164,34,18,'#0c1519');rect(-12,-160,24,3,green)
rect(-57,-65,114,80,'#11191e');rect(-40,-83,80,24,'#0b1115');rect(-4,-186,8,13,green)
for(let x of [-32,24])rect(x,-79,8,8,green)
label(reloading?'…':ammo+' / 12',0,-28,ammo?green:'#ff6855');g.restore()}
requestAnimationFrame(frame)


let trio=false,me=-1,target=-1,send3,players=[],life=[100,100,100],score=[0,0,0],phase='',matchRound=0
const ids=[0,1,2],tag=i=>'G'+(i+1)

const sampler=document.createElement('canvas'),pixels=sampler.getContext('2d',{willReadFrequently:true})
let palette=[],ownColor=null,calibrating=false,conflict=false
function capture(){
 const width=160,height=Math.max(1,Math.round(width*v.videoHeight/v.videoWidth))
 if(sampler.width!==width||sampler.height!==height){sampler.width=width;sampler.height=height}
 pixels.drawImage(v,0,0,width,height)
 const data=pixels.getImageData(0,0,width,height).data
 return (x,y)=>{
 if(x<0||x>=1||y<0||y>=1)return null
 const i=4*(Math.floor(y*height)*width+Math.floor(x*width))
 return [data[i],data[i+1],data[i+2]]
 }
}
function medianColor(samples){
 const good=samples.filter(Boolean)
 if(good.length<5)return null
 return ids.map(i=>good.map(c=>c[i]).sort((a,b)=>a-b)[Math.floor(good.length/2)])
}
function difference(a,b){
 const mean=c=>(c[0]+c[1]+c[2])/3
 let x=mean(a),y=mean(b)
 return Math.hypot((x-y)*.48,...ids.map(i=>145*((a[i]-x)/(x+45)-(b[i]-y)/(y+45))))
}
function calibrate(){
 calibrating=true;localReady=false
 document.querySelector('#cameraStart')?.remove()
 $('main').hidden=true;$('#sample').hidden=false
 $('#sampleInfo').textContent=conflict?'Za podobny kolor. Zmień koszulkę lub spróbuj ponownie.':'Skieruj tylną kamerę na własną koszulkę. Wypełnij nią środek kadru.'
 $('#saveColor').onclick=()=>{
 const read=capture(),samples=[]
 for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++)samples.push(read(.5+.012*i,.5+.012*j))
 ownColor=medianColor(samples)
 if(!ownColor)return
 conflict=false;calibrating=false;localReady=true
 $('#sample').hidden=true;$('main').hidden=false
 msg.textContent='Kolor zapisany. Czekam na rywali…'
 send3(['ready',ownColor])
 }
}
function frontPose(poses){
 const ratio=v.videoWidth/v.videoHeight||1
 const size=p=>{
 const len=(i,j)=>Math.hypot((p[i].x-p[j].x)*ratio,p[i].y-p[j].y)
 const span=len(11,12)
 const torso=(len(11,23)+len(12,24))/2
 return p[23].visibility>.4&&p[24].visibility>.4?torso*.7+span*.45:span*1.45
 }
 return poses.map(p=>({p,damage:zone(p),scale:size(p)})).filter(a=>a.damage).sort((a,b)=>b.scale-a.scale)[0]
}
function autoAim(poses,read){
 const front=frontPose(poses)
 if(!front)return [-1,0]
 const {p,damage}=front
 if(![11,12].every(i=>p[i].visibility>.5))return [-1,0]
 const colors=[]
 for(let r of [.16,.24,.32,.4,.48]){
 for(let u of [.25,.375,.5,.625,.75]){
 const pos=k=>(p[11][k]*(1-u)+p[12][k]*u)*(1-r)+(p[23][k]*(1-u)+p[24][k]*u)*r
 colors.push(read(pos('x'),pos('y')))
 }}
 const color=medianColor(colors)
 if(!color)return [-1,0]
 const choices=ids.filter(i=>i!==me&&palette[i]).map(i=>[i,difference(color,palette[i])]).sort((a,b)=>a[1]-b[1])
 if(choices.length!==2)return [-1,0]
 const [i,d]=choices[0]
 if(!life[i]||d>78||choices[1][1]-d<13)return [-1,0]
 return [i,damage]
}
function targets(){
 if(!life[target]){target=-1;aim=0}
 enemy=life[target]||0
 ids.filter(i=>i!==me).forEach((i,j)=>{
 const b=$('#target'+j)
 b.textContent=tag(i)+' · '+life[i]+' HP · '+score[i]+' ★'
 b.style.borderLeft='6px solid rgb('+(palette[i]||[110,110,110]).join(',')+')'
 b.className=target===i?'lime':''
 })
 $('#targets').hidden=false
}

async function groupRoom(host,code){
 trio=true;leader=host;init()
 const mine=crypto.randomUUID(),topic='trigger-ar/trio5/'+code
 const present={},votes=new Set(),prepared=new Map(),lastShot=[0,0,0]
 let rev=0,applied=-1,server=host?mine:null,stage='lobby',num=0,points=[0,0,0],health=[100,100,100],until=0
 let roster=host?[mine]:[],ping=Date.now()
 msg.textContent='Łączenie…'
 timeout(20000,'Nie znaleziono pokoju. Sprawdź kod.')
 try{
 await script('mqtt@5.10.3/dist/mqtt.min.js')
 if(ended)return
 const client=mqtt.connect('wss://broker.emqx.io:8084/mqtt',{reconnectPeriod:0,connectTimeout:14000})
 peer={destroy:()=>client.end(true)}
 function publish(data){client.publish(topic,JSON.stringify([mine,data]),{qos:1})}
 function snapshot(event){
 const data=['sync',++rev,roster,stage,num,health,points,prepared.size,votes.size,event,roster.map(p=>prepared.get(p)||null)]
 publish(data);apply(data)
 }
 function advance(){
 stage='fight';num++;health=[100,100,100];lastShot.fill(0);until=Date.now()+2850;snapshot()
 }
 function command(from,d){
 if(ended)return
 if(!roster.includes(from)){
 if(d[0]!=='join')return
 if(roster.length===3){publish(['full',from]);return}
 roster.push(from);present[from]=Date.now();snapshot();return
 }
 const i=roster.indexOf(from)
 present[from]=Date.now()
 if(d[0]==='bye'){
 if(stage!=='lobby')return stop(tag(i)+' opuszcza mecz.')
 roster.splice(i,1);prepared.delete(from);snapshot();return
 }
 if(d[0]==='ready'&&stage==='lobby'){
 const color=d[1]
 if(!Array.isArray(color)||color.length!==3||!color.every(n=>Number.isInteger(n)&&n>=0&&n<=255))return
 if([...prepared.values()].some(c=>difference(c,color)<46)){
 snapshot(['conflict',from]);return
 }
 prepared.set(from,color)
 if(prepared.size===3)advance();else snapshot()
 }
 if(d[1]!==num)return
 if(d[0]==='again'&&stage==='final'){
 votes.add(from)
 if(votes.size===3){votes.clear();points=[0,0,0];advance()}else snapshot()
 }
 if(d[0]!=='hit'||stage!=='fight'||Date.now()<until)return
 const [,,n,j,value]=d
 if(!Number.isInteger(n)||n<=lastShot[i]||!ids.includes(j)||j===i||!health[i]||!health[j]||![10,25].includes(value))return
 lastShot[i]=n;health[j]=Math.max(0,health[j]-value)
 const alive=ids.filter(k=>health[k])
 if(alive.length===1){
 const winner=alive[0];points[winner]++;stage='break'
 setTimeout(()=>{if(ended)return;if(points[winner]===2){stage='final';snapshot()}else advance()},2300)
 }
 snapshot([i,j,value])
 }
 function stop(reason){publish(['stop',reason]);finish(reason)}
 function apply([,r,list,status,no,values,totals,count,rematches,event,colors]){
 if(ended||r<=applied||!list.includes(mine))return
 ping=Date.now();applied=r;players=list;me=list.indexOf(mine)
 if(!connected){connected=true;clearTimeout(deadline)}
 const changed=phase!==status||matchRound!==no
 phase=status;matchRound=no;palette=colors
 if(event?.[0]==='conflict'&&event[1]===mine){conflict=true;calibrate();return}
 if(status==='lobby'){
 msg.textContent='Kod '+code+'  •  '+list.length+'/3  •  Ty: '+tag(me)+'\nGotowi: '+count+'/3'+(list.length<3?' • czekamy na graczy':'')+'\nKażdy skanuje własną koszulkę. Użyjcie różnych kolorów.'
 if(!calibrating&&!localReady&&!document.querySelector('#cameraStart')){
 let btn=document.createElement('button');btn.id='cameraStart';btn.className='lime';btn.textContent='Włącz kamerę';msg.after(btn)
 btn.onclick=()=>{btn.disabled=true;btn.textContent='Uruchamianie…';audio?.resume();camera()}
 }
 return
 }
 score=totals.slice();life=values.slice()
 if(status==='fight'&&changed){
 if(!score.some(Boolean))shots=hits=heads=0
 $('#again').hidden=true;target=-1;start()
 }
 hp=life[me];targets()
 if(event){
 const [a,b,d]=event
 if(a===me){hits++;if(d===25)heads++;feedback=tag(b)+(d===25?' HEADSHOT −25':' −10');hit=performance.now();tone(1700)}
 if(b===me){hurt=performance.now();tone(120);navigator.vibrate?.(90)}
 }
 if(status==='fight'&&!hp){play=false;$('#fire').hidden=$('#reload').hidden=true}
 if(status==='fight'&&hp)$('#fire').hidden=$('#reload').hidden=false
 if(status==='break'||status==='final'){
 play=false;$('aside').hidden=true;$('main').hidden=false
 const winner=life.findIndex(x=>x>0)
 $('#desc').textContent=(winner===me?'Wygrywasz':tag(winner)+' wygrywa')+(status==='final'?' mecz!':' rundę!')
 msg.textContent=ids.map(i=>tag(i)+'  '+score[i]+' ★').join('   ')+'\nTy: '+tag(me)+' • Trafienia '+hits+'/'+shots+' • Głowa '+heads
 if(status==='final'){
 $('#again').hidden=false;$('#again').textContent='Rewanż • '+rematches+'/3'
 $('#again').onclick=()=>send3(['again',matchRound])
 }else msg.textContent+='\n'+(score[winner]===2?'Koniec meczu':'Za chwilę kolejna runda')
 }
 }
 send3=d=>host?command(mine,d):publish(d)
 conn={send:d=>{if(d==='ready')document.querySelector('#cameraStart')?.remove();if(host&&d==='bye')stop('Gospodarz opuścił pokój.');else send3([d])}}
 client.on('error',()=>finish('Błąd serwera gry.'))
 client.on('close',()=>finish('Utracono połączenie.'))
 client.on('message',(_,buf,packet)=>{
 if(ended||packet.retain||buf.length>900)return
 try{
 const [from,d]=JSON.parse(buf.toString())
 if(from===mine||typeof from!=='string'||!Array.isArray(d))return
 if(host){command(from,d);return}
 if(d[0]==='full'&&d[1]===mine&&!connected)return finish('Pokój jest pełny.')
 if(!server&&d[0]==='sync'&&d[2].includes(mine))server=from
 if(from!==server)return
 if(d[0]==='stop')finish('Gracz opuścił mecz.')
 if(d[0]==='sync')apply(d)
 }catch{}
 })
 client.on('connect',()=>client.subscribe(topic,{qos:1},(e,res)=>{
 if(e||res[0].qos===128)return finish('Nie udało się otworzyć pokoju.')
 if(host)snapshot();else publish(['join'])
 pulse=setInterval(()=>{
 if(!host){
 if(connected&&Date.now()-ping>30000)return finish('Utracono połączenie z gospodarzem.')
 publish([connected?'ping':'join']);return
 }
 for(const p of roster.slice(1))if(Date.now()-present[p]>30000){
 if(stage!=='lobby')return stop('Gracz stracił połączenie.')
 roster.splice(roster.indexOf(p),1);prepared.delete(p)
 }
 snapshot()
 },1800)
 }))
 }catch(e){finish('Błąd połączenia. '+e.message)}
}
