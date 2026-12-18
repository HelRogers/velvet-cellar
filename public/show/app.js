const $=x=>document.getElementById(x),film=$('film'),board=$('board'),screenEl=$('screen'),fields=['Prime suspect','Best detective','Best dressed','Best actor'],rand=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join(''),esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const [mode,session,secret]=location.hash.slice(1).split('/'),phone=mode==='phone',base=location.origin+'/show/'
window.addEventListener("hashchange",()=>location.reload())
let key=secret,id=session||rand(),poll,urls={},cues,names,i=0,win,paused=false,live=false,hold=false,deadline=0,freeze=0,remote=false,last='',notice='',startTime=0,activeClock=false,voteReady=false

async function api(op,v,room=id,token){
 let r=await fetch('/.netlify/functions/booth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:room,key,op,v,token}),signal:AbortSignal.timeout(6500)})
 if(!r.ok)throw Error('Connection unavailable. Check the network and retry.')
 return r.json()
}
function error(e){$('error').textContent=e.message||String(e)}
window.onunhandledrejection=e=>error(e.reason)
function qr(s){const code=qrcode(0,'M');code.addData(s);code.make();return code.createSvgTag(5,20)}
async function guest(){
 $('load').hidden=true;$('guest').hidden=false;$('role').textContent='The verdict'
 let a=await api('guest'),g=$('guest')
 if(a.closed||localStorage['done'+id]){g.textContent=a.closed?'Voting is closed.':'Your vote is in.';return}
 const options=a.names.map((n,k)=>'<option value="'+k+'">'+esc(n)+'</option>').join('')
 g.innerHTML='<form>'+fields.map(f=>'<label>'+f+'<select required><option value="">Choose a guest</option>'+options+'</select></label>').join('')+'<button class=gold>Seal my ballot</button></form>'
 g.firstChild.onsubmit=async e=>{e.preventDefault();g.querySelector('button').disabled=true
 try{let token=localStorage['vote'+id]||rand();localStorage['vote'+id]=token
 let r=await api('vote',Array.from(g.querySelectorAll('select'),s=>+s.value),id,token)
 if(r.saved)localStorage['done'+id]='yes';g.textContent=r.saved?'Ballot sealed. Enjoy the reveal.':'Voting has closed.'}
 catch(e){error(e);g.querySelector('button').disabled=false}}
}
function title(line,body=''){board.hidden=false;board.innerHTML='<small>The Velvet Cellar</small><strong>'+esc(line)+'</strong>'+body}
function clock(s){if(!paused)freeze=0;deadline=s?(freeze||Date.now())+s*1000:0}
function fmt(n){n=Math.ceil(Math.max(n,0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')}
const after={3:['Introductions','Page 5 · Around the room'],4:['Meet the guests','Pages 5–7 · Mingle and compare notes'],5:['First enquiries','Page 8 · Open Round Two'],12:['Follow the leads','Page 8 · Living room and both kitchens'],13:['Three minutes left','Finish your conversations'],14:['Fact or gossip?','What did you see for yourself?'],15:['Compare stories','Page 9 · Open Round Three'],18:['Compare stories','Page 9 · Follow the new evidence'],19:['Four minutes left','One final conversation'],20:['Whose story changed?','Compare what you heard'],21:['The interval','Ten minutes off duty · Keep page 10 closed'],22:['The stakes are raised','Page 10 · Open Round Four'],26:['Private enquiries','Page 10 · Ask your final questions'],27:['Final questions','Seven witnesses · One at a time'],36:['Prepare your case','Pages 11–12 · A suspect and one reason'],37:['The floor is open','Name your suspect and give one reason'],38:['The floor is open','Who will go first?'],40:['Who killed Johnny McGraw?','The truth, in his own words.']}
const guides={0:'Move the audience window to the projector and double-click it. Start the opening at eight.',1:'Take questions. Explain the labelled envelopes.',3:'Wait for everyone to introduce themselves.',4:'Ten minutes. Summon everyone before the next cue.',12:'Use the warning at three minutes remaining.',13:'Summon everyone when time runs out.',14:'Hear two or three replies.',18:'Use the warning at four minutes remaining.',19:'Summon everyone at zero.',21:'Take a break. Summon everyone before Round Four.',26:'Summon everyone when the ten minutes end.',37:'Allow every accusation and reply. Jump to 38 only if needed.',39:'Review the tally privately, then reveal suspect and awards. Next starts the final silence.',40:'Wait for quiet.',41:'Wait for quiet before the reveal.',42:'Let the reaction settle.',43:'Make sure everyone has a glass.',44:'End of show. Restart the party playlist.'}
const waits={4:600,5:120,15:120,22:120,26:600,36:120}
const witnesses=[6,7,8,9,10,11,16,17,23,24,25,28,29,30,31,32,33,34]
const room=n=>[4,12,13,18,19,21,26].includes(n)
const next=(n=i)=>({1:3,12:14,18:20,37:39}[n]||n+1)
const stamps=[0,297,0,25,53,34,35,27,22,25,21,29,27,16,34,36,21,23,38,23,35,205,46,18,19,20,31,30,12,14,17,16,16,14,15,24,49,24,16,339,30,191,30,280,98]
const budget={1:60,3:420,4:600,5:120,6:1219,14:120,15:120,16:1201,20:120,21:629,22:120,26:600,36:120,37:420,39:120,43:30}
for(let j=28;j<=34;j++)budget[j]=60
const stages={1:'Opening',5:'Round two',15:'Round three',21:'Interval',22:'Round four',27:'Final questions',36:'Prepare accusations',37:'Open floor',39:'Voting',40:'Final reveal',44:'Birthday toast',45:'Finish'}
const span=n=>[7,8,9,10,11,12,17,18].includes(n)?0:[6,16,21].includes(n)?budget[n]:stamps[n]+(budget[n]||0)
const planAt=n=>{let t=0;for(let j=1;j<n;j=next(j))t+=span(j);return t}
const hh=t=>new Date(t).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})
let started=0,entered=0,called=false,warned=false,minute=false,blocked=false,memo='',result='',aView,autoMusic=true,tallyCount=0,ack=[],storageKey,stopped=false
const left=()=>deadline?Math.max(0,(deadline-(freeze||Date.now()))/1000):0
const round=n=>n<5?'One':n<15?'Two':n<22?'Three':n<27?'Four':n<40?'Five':'Six'
const tip=n=>({0:'Start when everyone is ready.',12:'Three-minute warning and bell are automatic.',13:'Wait for the bell, then gather the room.',18:'Four-minute warning and bell are automatic.',19:'Wait for the bell, then gather the room.',37:'Let each guest accuse and reply. Prompt only if the room goes quiet.',38:'Wait for the last reply before opening voting.',35:'Preparation follows automatically.',40:'The last memory follows automatically.',41:'The accusation follows automatically.',42:'Reconstruction follows automatically.'}[n]||guides[n]||(witnesses.includes(n)?'Let the guest answer before continuing.':'Continue when the room is ready.'))
function estimate(a){
 let n=a.i||1,now=Date.now(),run=a.paused?a.time:now
 let rem=a.deadline?Math.max(0,(a.deadline-(a.freeze||run))/1000):0
 let secs=a.live?Math.max(0,stamps[n]-a.pos-(run-a.time)/1000):0
 let remain=secs+(budget[n]||0)
 if(!a.live&&a.i)remain=Math.max(0,(budget[n]||0)-(run-a.entered)/1000)
 if(a.deadline)remain=Math.max(rem,secs)
 if(a.called)remain=0
 if(n>=6&&n<=13&&a.deadline)n=12
 if(n>=16&&n<=19&&a.deadline)n=18
 if(n===38)n=37
 if(a.live&&[12,18].includes(n)&&!a.deadline)remain=secs+1200
 if(a.i===0||([6,16,21].includes(n)&&!a.deadline&&a.live))remain=span(n)-(a.i?a.pos:0)
 if(a.deadline&&[5,15,22,36].includes(n))remain=rem
 let start=a.started||now
 let drift=now+remain*1000-start-planAt(next(n))*1000
 if(!a.i)drift=0
 if(a.i===44&&!a.live)drift=now-start-planAt(45)*1000
 let rows=Object.entries(stages).filter(([j])=>+j>a.i).map(([j,label])=>[label,hh(start+planAt(+j)*1000+drift)])
 if(a.deadline&&(room(a.i)||[6,7,8,9,10,11,16,17].includes(a.i))&&!a.called){
 rows.unshift(['Summon guests',hh(now+rem*1000)])
 let w=n===12&&!a.warned?180:n===18&&!a.warned?240:60
 if(rem>w&&!a.minute)rows.unshift(['Warning',hh(now+(rem-w)*1000)])
 }
 $('schedule').innerHTML=rows.map(([x,t])=>'<div>'+x+'<b>'+t+'</b></div>').join('')
 let dm=Math.round(drift/60000)
 $('shift').textContent=(!a.i?'If you begin now':dm?Math.abs(dm)+' min '+(dm>0?'behind':'ahead')+' · started '+hh(start):'On schedule')+' · Estimates include time for replies.'
}
let ctx,musicGain,source,fx,boost,clip,fadeID,bellBuffer,bed,bedStart=0,offset=0,musicOn=false,level=.32
const apple=/iPad|iPhone|iPod/.test(window.navigator?.userAgent||'')||(window.navigator?.platform==='MacIntel'&&window.navigator.maxTouchPoints>1)
const chime=new Audio()
let chimeTimer,chimeReady=false
function warm(){
 try{arm().catch(()=>{})}catch{}
}
function arm(){
 if(!ctx){
 ctx=new (window.AudioContext||window.webkitAudioContext)()
 musicGain=ctx.createGain();musicGain.gain.value=0;musicGain.connect(ctx.destination)
 if(!apple){
 source=ctx.createMediaElementSource(film)
 const dry=ctx.createGain();source.connect(dry);dry.connect(ctx.destination);boost=dry
 clip=ctx.createWaveShaper();clip.curve=Float32Array.from({length:4097},(_,k)=>.94*Math.tanh(2.45*(k/2048-1)))
 fx=ctx.createGain();fx.gain.value=0;source.connect(clip);clip.connect(fx);fx.connect(ctx.destination)
 }
 }
 return ctx.resume()
}
function shape(){
 if(!fx)return
 const t=film.currentTime
 const v=i===42?Math.max(0,Math.min(1,(t-9.75)*6,(15.98-t)*9)):0
 fx.gain.setTargetAtTime(v,ctx.currentTime,.012);boost.gain.setTargetAtTime(1-v,ctx.currentTime,.012)
}
const buffers={}
async function buffer(name){
 if(!buffers[name])buffers[name]=fetch(urls[name]).then(r=>r.arrayBuffer()).then(b=>ctx.decodeAudioData(b)).catch(e=>{delete buffers[name];throw e})
 return buffers[name]
}
function soundOK(){if(ctx?.state!=='running')throw Error('Tap Enable sound & test bell on the playback device.')}
let bell,version=0
async function ring(short=false){
 if(apple){
  clearTimeout(chimeTimer)
  chime.currentTime=0
  try{await Promise.race([chime.play(),new Promise((_,reject)=>setTimeout(()=>reject(Error('Bell timeout')),4000))])}
  catch(e){chime.pause();chimeReady=false;throw Error('Bell unavailable. Tap Test bell directly on the iPad. '+e.message)}
  chimeReady=true
  if(short)chimeTimer=setTimeout(()=>chime.pause(),1000)
  return
 }
 soundOK()
 const buf=await buffer('Recall');soundOK()
 bell?.stop();bell=ctx.createBufferSource();bell.buffer=buf;bell.connect(ctx.destination);bell.start(0,0,short?1:buf.duration)
}
function gain(v,seconds=.6){
 if(!ctx)return
 const g=musicGain.gain;g.cancelScheduledValues(ctx.currentTime);g.setValueAtTime(g.value,ctx.currentTime);g.linearRampToValueAtTime(v,ctx.currentTime+seconds)
}
async function music(on,fade=.65){
 const seq=++version
 clearTimeout(fadeID)
 if(!on){
 musicOn=false;gain(0,fade)
 const halt=()=>{if(bed){offset=(ctx.currentTime-bedStart)%bed.buffer.duration;bed.stop();bed=null}}
 if(!fade)halt();else fadeID=setTimeout(halt,fade*1000+25)
 return
 }
 soundOK()
 const b=await buffer('Jazz')
 if(seq!==version)return
 soundOK()
 if(!bed){bed=ctx.createBufferSource();bed.loop=true;bed.buffer=b;bed.connect(musicGain);bed.start(0,offset);bedStart=ctx.currentTime-offset}
 musicOn=true;gain(level,fade)
}
function fail(e){notice=e.message||String(e);error(notice);if(!phone&&cues)update()}
function roomMusic(){if(autoMusic&&!paused&&!called)music(true).then(update).catch(fail)}
function state(){return {list:cues,guests:names,i,now:cues[i],live,paused,poll,last,time:Date.now(),called,deadline,freeze,warned,minute,entered,started,blocked,notice,ack,musicOn,level,armed:apple?chimeReady:ctx?.state==='running',pos:film.currentTime||0,tallyCount,voteReady,stopped}}
let publishing=false,dirty=false
async function publish(){
 if(!remote)return
 dirty=true;if(publishing)return
 publishing=true
 try{while(dirty){dirty=false;await api('state',state())}$('paired').textContent='Connected · '+hh(Date.now())}
 catch(e){$('paired').textContent='Reconnecting…';error(e)}finally{publishing=false}
}
function save(){
 try{sessionStorage.setItem(storageKey,JSON.stringify({i,started,entered,deadline,called,live,pos:film.currentTime,warned,minute,poll,id,time:Date.now(),last,freeze}))}catch{}
}
function update(){if(!cues)return;status(state());$('guide').textContent=tip(i);if(document.activeElement!==$('list'))$('list').value=i;save();publish()}
function closed(){voteReady=false;if(poll)api('close',null,poll).catch(fail)}
function stop(){film.pause();music(false,.25);chime.pause();bell?.stop();paused=false;live=false;hold=false;freeze=0}
let generation=0
function play(n,jump=false,resume=0){
 if(!urls[n]||!cues[n])throw Error('This cue is unavailable in this file.')
 if(i===39&&voteReady)closed()
 const prev=i,tag=++generation
 const preserve=!jump&&((n>=7&&n<=13&&prev>=6&&prev<=13)||(n>=17&&n<=19&&prev>=16&&prev<=19))
 if(paused&&deadline)deadline+=Date.now()-freeze
 stop();i=n;entered=Date.now();called=blocked=stopped=false;notice='';activeClock=false;board.hidden=true;$('error').textContent=''
 if(!preserve){clock(0);minute=warned=false;autoMusic=true}
 if(n===0)started=0
 else if(!started||n===1||jump)started=Date.now()-1000*planAt(n)
 if(jump&&[12,18].includes(n))started+=1000*(1200+stamps[n])
 if([13,19].includes(n)){warned=true;if(!deadline)clock(n===13?180:240)}
 film.loop=i===0;film.muted=i===0;live=i!==0;film.onended=finish
 $('unlock').hidden=true;film.src=urls[i];if(resume)film.currentTime=resume
 shape()
 film.play().then(()=>{if(tag===generation)update()}).catch(e=>{if(tag===generation&&e.name!=='AbortError'){blocked=true;$('unlock').hidden=false;fail(Error('Tap to enable playback on the show screen.'))}})
 if(i===39){
 poll=rand();tallyCount=0;$('results').textContent='';fields.forEach((_,k)=>$('w'+k).value='');let here=poll;title('Opening the ballot…')
 api('open',names,poll).then(()=>{if(i!==39||here!==poll||!live)return;voteReady=true;title('The verdict',qr(base+'vote/#vote/'+poll));update()}).catch(e=>{title('The verdict','Please wait for your hosts');fail(e)})
 }
 update()
}
const clockEl=$('clock')
function artwork(k=i){
 const card=urls['hold'+({13:12,19:18,38:37,39:'ballot'}[k]||k)]
 if(!card)return false
 const content='<img class="artwork" src="'+card+'" alt="">'
 if(board.innerHTML!==content)board.innerHTML=content
 board.hidden=false
 return true
}
function finish(){
 live=false;paused=false;entered=Date.now()
 if([35,40,41,42].includes(i)&&urls[next()]){play(next());return}
 if(waits[i]&&!deadline)clock(waits[i])
 if([12,18].includes(i)&&!deadline)clock(1200)
 if(i!==39&&artwork()){ /* keep the designed card */ }
 else if(after[i])title(...after[i])
 else if(i===39){
 closed();board.hidden=true;film.muted=true;film.src=urls.ballot
 film.onended=()=>{film.onended=finish;artwork()||title('The votes are in')}
 film.play().catch(()=>artwork()||title('The votes are in'))
 }else if(i===1)title('Any questions?','Keep your envelope closed.')
 else if(i===43)title('A birthday toast','Charge your glasses')
 if(room(i))roomMusic()
 update()
}
function summon(){
 if(live&&i!==21)throw Error('Wait for Johnny to finish.')
 if(live){generation++;film.pause();live=false}
 called=true;paused=false;clock(0);music(false,.35)
 title('Back to the living room','Johnny is on the wireless')
 ring().catch(fail);update()
}
function one(){
 minute=true;if(!artwork())title('One minute left','Finish your conversation')
 if(musicOn){gain(.05,.12);setTimeout(()=>{if(musicOn)gain(level)},1450)}
 ring(true).catch(fail);update()
}
function warning(){
 if(i===12||i===18){play(i+1);return}
 one()
}
function auto(){
 if(paused||blocked||!deadline||called||stopped)return
 const s=left()
 if(live&&i!==21)return
 if(!s){
 if(room(i))summon()
 else if(witnesses.includes(i)){clock(0);notice='Time is up · Finish the current reply, then continue.';update()}
 else{clock(0);ring().catch(fail);notice='Time is up · Waiting for you.';update()}
 return
 }
 if(!room(i))return
 if(!warned&&((i===12&&s<=180)||(i===18&&s<=240))&&s>60){warning();return}
 if(!minute&&s<=60)one()
}
let counting=false
async function countLive(){
 if(!voteReady||counting)return
 counting=true;let p=poll
 try{let r=await api('count',null,p);if(p===poll&&r.length!==tallyCount){tallyCount=r.length;update()}}catch(e){error(e)}finally{counting=false}
}
function tick(){
 const t=film.currentTime||0
 if(live&&!activeClock&&((i===6&&t>=18.62)||(i===16&&t>=.6)||(i===21&&t>=29))){if(!deadline)clock(i===21?600:1200);activeClock=true;update()}
 if(live&&i===21&&t>=29&&board.hidden){artwork()||title(...after[21]);update()}
 if(i===39&&live&&t>=327.6&&voteReady){closed();title('Voting closed');update()}
 auto()
 const positioned=urls.hold12&&([4,12,13,18,19,21,26].includes(i)||(!live&&[5,15,22,36].includes(i)))
 clockEl.className=(positioned?'brass':'')+(deadline&&left()<=60?' urgent':'')
 clockEl.textContent=i===39&&live?(t>=27.6&&t<327.6?fmt(327.6-t):''):deadline?fmt(left()):''
 $('out').textContent=(paused?'Paused':live?'On air':'Waiting for host')+' · '+fmt(t)+' / '+fmt(film.duration||0)
 $('progress').value=t/(film.duration||1)
}
function resetTime(s){
 if(i===39)throw Error('Voting uses the recorded countdown.')
 if(called){called=false;artwork()||title(...(after[i]||['Investigation']));roomMusic()}
 clock(Math.max(0,s));if(s>60)minute=false
 if((i===12&&s>180)||(i===18&&s>240))warned=false
 if(i===21||i===6||i===16)activeClock=true
 if(!live&&room(i)&&!called&&s>0)artwork()||title(...(i===13?after[12]:i===19?after[18]:after[i]))
}
async function action(cmd,v){
 notice=''
 if(cmd==='jump'&&Number.isInteger(v))play(v,true)
 else if(cmd==='next'&&!live&&i<44&&!paused)play(next())
 else if(cmd==='prompt'&&!live&&i===37)play(38)
 else if(cmd==='replay')play(i)
 else if(cmd==='pause'){
  if(paused){if(deadline)deadline+=Date.now()-freeze;entered+=Date.now()-freeze;freeze=0;paused=false;if(live||!i)await film.play();if(hold)await music(true)}
  else{paused=true;freeze=Date.now();hold=musicOn;film.pause();music(false,0);chime.pause();bell?.stop()}
 }
 else if(cmd==='stop'){generation++;stop();clock(0);if(i===39)closed();stopped=true;title('Intermission','Please stand by')}
 else if(cmd==='call')summon()
 else if(cmd==='warn'&&!live&&[12,18].includes(i)){resetTime(i===12?180:240);warning()}
 else if(cmd==='one'&&!live){resetTime(60);one()}
 else if(cmd==='early'&&i===39&&live&&film.currentTime>=27.6&&film.currentTime<327.6)film.currentTime=327.6
 else if(cmd==='jazz'&&!paused){autoMusic=!musicOn;await music(autoMusic)}
 else if(cmd==='bell')await ring()
 else if(cmd==='volume'){level=Math.max(.05,Math.min(.8,level+v));if(musicOn)gain(level,.25)}
 else if(cmd==='timer'){resetTime(+v);if(!live&&((i===12&&+v===180)||(i===18&&+v===240)))warning()}
 else if(cmd==='add'&&deadline){const s=left()+v;if(s<=0)throw Error('Use Summon guests to end now.');resetTime(s)}
 else if((cmd==='sus'||cmd==='aw')&&i===39&&!live){
  film.pause();film.onended=finish
  if(cmd==='sus')title('The room suspects',esc(v[0]))
  else title('The Cellar Awards',fields.slice(1).map((f,k)=>'<div><small>'+f+'</small>　'+esc(v[k+1])+'</div>').join(''))
 }
 else throw Error('Action unavailable at this point. Check the current scene.')
 update()
}
let pending,sent=0
async function send(c,v){
 if(!phone){try{if(ctx?.state!=='running')warm();await action(c,v)}catch(e){fail(e)}return}
 if(!aView||Date.now()-aView.time>16000)return error('Player offline. Open the show on the iPad and scan its current private QR.')
 if(pending&&Date.now()-sent<12000)return error('Waiting for the previous command…')
 sent=Date.now();pending=rand();error('Sending…')
 try{await api('send',{c,v,nonce:pending,at:Date.now(),scene:aView.i})}catch(e){pending=null;error(e)}
}
async function connect(){
 if(remote){publish();return}
 warm()
 remote=true
 await api('state',state()).catch(e=>{remote=false;throw e})
 $('pair').innerHTML=qr(base+'remote/?v=6#phone/'+id+'/'+key)
 $('paired').textContent='Ready · scan on your phone'
 let beat=0
 async function listen(){
 try{
 let m=await api('read')
 if(m&&m.nonce!==last&&(m.ageMs??Math.abs(Date.now()-m.at))<12000){
 last=m.nonce;let reply=''
 try{if(m.scene!==undefined&&m.scene!==i&&m.c!=='jump')throw Error('Scene changed. Check before retrying.');await action(m.c,m.v)}
 catch(e){reply=e.message;fail(e)}
 ack=[...ack.slice(-4),[last,reply]];publish()
 }
 if(++beat%3===0)publish()
 }catch(e){$('paired').textContent='Connection lost · retrying';error(e)}
 setTimeout(listen,850)
 }listen()
}
async function watch(){
 try{let a=await api('status');if(a){
 if(Number.isFinite(a.ageMs)){
 const delta=Date.now()-a.ageMs-a.time
 for(const k of ['time','deadline','freeze','entered','started'])if(a[k])a[k]+=delta
 }
 status(a);const answer=a.ack?.find(([k])=>k===pending)
 if(answer){pending=null;error(answer[1]||'Received by player')}
 else if(pending&&Date.now()-sent>12000){pending=null;error('No reply. Check the iPad screen first. Keep Safari open there and scan its current private QR again.')}
 }}catch(e){$('role').textContent='Reconnecting…';error(e)}
 setTimeout(watch,1150)
}
const button=(k,label,cls='')=>'<button class="'+cls+'" id="'+k+'">'+esc(label)+'</button>'
function status(a){
 if(phone){
 if(!$('target').options.length)a.list.forEach((s,k)=>{if(s)$('target').add(new Option(k+' · '+s,k))})
 if(poll!==a.poll){$('results').textContent='';fields.forEach((_,k)=>$('w'+k).value='')}
 poll=a.poll
 }
 aView=a
 const n=a.i,on=a.live,free=!on&&!a.paused,group=room(n)&&(!on||n===21&&a.pos>=29),vote=n===39
 $('now').textContent=a.now
 $('hint').textContent=a.notice|| (a.called?'Wait until everyone is back, then continue.':tip(n))
 $('phase').textContent='Round '+round(n)+' · '+(a.blocked?'Playback blocked':a.paused?'Paused':on?'On air':a.called?'Guests summoned':a.deadline?'Timer running':'Waiting for host')
 $('audioState').textContent=(a.armed?'Sound enabled':'Enable sound on playback device')+' · Jazz '+(a.musicOn?'playing':'off')+' · '+Math.round(a.level*100)+'%'
 $('tally').hidden=!vote
 for(let k of ['sus','aw'])$(k).disabled=on
 $('count').disabled=on
 $('ballots').textContent=vote&&on?a.tallyCount+(a.tallyCount===1?' ballot received':' ballots received'):''
 let html=''
 if(free&&n===37)html+=button('prompt','Prompt the room')
 if(free&&n<44&&a.list[next(n)]){
 let label=({0:'Begin the mystery',1:'Begin introductions',3:'Start mingling',4:'Begin round two',12:'Begin discussion',13:'Begin discussion',18:'Begin discussion',19:'Begin discussion',21:'Begin round four',26:'Begin final questions',36:'Open the floor',37:'Open voting',38:'Open voting',39:'Continue to the finale',43:'Play birthday toast'})[n]||'Next · '+a.list[next(n)]
 html+=button('next',label,group&&!a.called?'':'gold')
 }
 if(group&&!a.paused&&!a.called)html+=button('call','Summon guests','gold')
 if(vote&&on&&a.pos>=27.6&&a.pos<327.6)html+=button('early','End vote early')
 if(!vote&&(on||a.deadline||!n||a.musicOn||a.paused))html+=button('pause',a.paused?'Resume':'Pause')
 if((!vote||!on)&&!a.paused)html+=button('replay',vote?'New ballot':'Replay')
 if(a.deadline&&!vote)html+='<div style="width:100%;display:flex;gap:5px">'+[-5,-1,1,5].map(m=>'<button style="flex:1" data-add="'+m+'">'+(m>0?'+':'')+m+' min</button>').join('')+'</div>'
 if(group&&free&&!a.called){
 if(n===12||n===18)html+=button('warn','Start '+(n===12?3:4)+'-minute warning')
 html+=button('one','Last minute')
 }
 if(!vote&&!a.paused&&!on)html+=button('jazz',a.musicOn?'Fade out jazz':'Start jazz')
 if(a.called)html+=button('bell','Ring again')
 if(memo!==html){memo=html;$('actions').innerHTML=html}
 if(!phone)$('arm').textContent=a.armed?'Test bell':'Enable sound & test bell'
 refreshClock()
}
function refreshClock(){
 const a=aView;if(!a)return
 const dt=a.paused?0:(Date.now()-a.time)/1000
 $('time').textContent=a.deadline?fmt((a.deadline-(a.freeze||Date.now()))/1000):a.live?fmt(a.pos+dt)+' / '+fmt(stamps[a.i]):''
 if(phone)$('role').textContent=Date.now()-a.time>16000?'Connection stale · check player':'Host remote · connected'
 estimate(a)
}
function controls(){
 $('extra').hidden=false
 $('controls').innerHTML='<small id=phase></small><h2 id=now></h2><div id=time></div><div id=hint></div><div id=ballots></div><div class=row id=actions></div><div id=audioState></div>'
 $('actions').onclick=e=>{
 let b=e.target.closest('button');if(!b)return
 if(b.dataset.add)return send('add',+b.dataset.add*60)
 if(['call','replay','early'].includes(b.id)&&!confirm(b.textContent+'?'))return
 if(b.id==='next'&&([37,38,39,40,43].includes(aView.i)||room(aView.i)&&!aView.called)&&!confirm('Continue now? '+b.textContent))return
 send(b.id)
 }
 for(let m of [0,2,3,4,10,20]){let b=document.createElement('button');b.textContent=m?m+' min':'Clear';b.onclick=()=>send('timer',m*60);$('timers').append(b)}
 for(let [k,label,v] of [['volume','Jazz −',-.1],['volume','Jazz +',.1],['bell','Test bell'],['stop','Stop playback']]){
 let b=document.createElement('button');b.textContent=label;b.onclick=()=>{if(k!=='stop'||confirm('Stop this scene?'))send(k,v)};$('timers').append(b)
 }
 setInterval(refreshClock,500)
 $('fields').innerHTML=fields.map((f,k)=>'<label>'+f+'<input id="w'+k+'" maxlength=70></label>').join('')
 $('count').onclick=async()=>{
 if(!poll){error('Start the ballot first.');return}
 let votes=await api('count',null,poll),ns=phone?(await api('status')).guests:names
 if(!ns)return
 let lines=[votes.length+(votes.length===1?' ballot':' ballots')]
 fields.forEach((f,k)=>{
 let order=ns.map((name,j)=>({name,n:votes.filter(x=>x&&x[k]===j).length})).filter(x=>x.n).sort((a,b)=>b.n-a.n)
 lines.push(f+' — '+order.map(x=>x.name+' ('+x.n+')').join(', '))
 $('w'+k).value=order.filter(x=>x.n===order[0]?.n).map(x=>x.name.split(' · ')[k?0:1]).join(' / ')
 });$('results').textContent=lines.join('\n')
 }
 for(let c of ['sus','aw'])$(c).onclick=()=>{let v=fields.map((_,k)=>$('w'+k).value.trim());if(c==='sus'?!v[0]:v.slice(1).some(s=>!s))return error('Fill in the winner names first.');if(confirm("Display on the audience screen now?"))send(c,v)}
}
function openTV(){
 if(win&&!win.closed){win.focus();return}
 win=window.open('','cellarTV','width=1120,height=660')
 if(!win)return error('Allow pop-ups, then try again.')
 const doc=win.document;doc.title='The Velvet Cellar';doc.head.append(document.querySelector('style').cloneNode(true));doc.body.className='tv'
 const mirror=screenEl.cloneNode(false),canvas=doc.createElement('canvas'),b=board.cloneNode(false),timer=clockEl.cloneNode(false)
 canvas.width=1280;canvas.height=720;canvas.style.width='100%'
 mirror.append(canvas,b,timer);doc.body.replaceChildren(mirror)
 doc.ondblclick=()=>doc.documentElement.requestFullscreen()
 let ctx=canvas.getContext('2d'),prev='',time=-1
 function refresh(){
  if(!win||win.closed||win.document!==doc)return
  b.hidden=board.hidden
  if(!b.hidden&&prev!==board.innerHTML)b.innerHTML=prev=board.innerHTML
  timer.className=clockEl.className
  if(timer.textContent!==clockEl.textContent)timer.textContent=clockEl.textContent
  if(b.hidden&&film.readyState>=2&&time!==film.currentTime){ctx.drawImage(film,0,0,1280,720);time=film.currentTime}
  win.requestAnimationFrame(refresh)
 }
 refresh()
}
async function load(file){
 const len=new DataView(await file.slice(0,4).arrayBuffer()).getUint32(0,true)
 if(len>100000)throw Error('Choose Cellar-Private.vc')
 let at=len+4,h=JSON.parse(await file.slice(4,at).text())
 for(let [name,size] of h.files){urls[name.split('.')[0]]=URL.createObjectURL(file.slice(at,at+size,name.endsWith('mp3')?'audio/mpeg':name.endsWith('.jpg')?'image/jpeg':'video/mp4'));at+=size}
 if(at!==file.size||!urls[44])throw Error('Incomplete file. Finish downloading first.')
 chime.src=urls.Recall;chime.preload='auto'
 $('role').textContent=urls.hold12?'Private broadcast · Final':'Private broadcast · Earlier file';names=h.guests;key=h.key;cues=h.cues
 $('host').hidden=false;$('load').hidden=true

 controls();cues.forEach((s,k)=>{if(s)$('list').add(new Option(k+' · '+s,k))})
 $('jump').onclick=()=>{if(confirm('Jump now? This replaces the current scene.'))send("jump",+$('list').value)}
 $('tv').onclick=()=>{warm();openTV()};$('unlock').onclick=async()=>{warm();await film.play();live=i!==0;blocked=false;$('unlock').hidden=true;update()}
 film.onplaying=()=>{$('unlock').hidden=true}
 const leave=()=>{document.body.classList.remove('stage');if(document.fullscreenElement)document.exitFullscreen();wake?.release()}
 let wake
 $('full').onclick=()=>{
 document.body.classList.add('stage')
 warm();if(i===0){film.muted=false;film.play().catch(()=>$('unlock').hidden=false)}
 screenEl.requestFullscreen?.().catch(()=>{})
 navigator.wakeLock?.request('screen').then(x=>wake=x).catch(()=>{})
 }
 let tapped=0
 screenEl.onclick=e=>{if(e.target===$('unlock'))return
 let t=Date.now();if(t-tapped<520)leave();tapped=t}
 document.onkeydown=e=>{if(e.key==='Escape')leave()}
 document.onfullscreenchange=()=>{if(!document.fullscreenElement)leave()}
 $('arm').onclick=async()=>{try{if(apple)warm();else await arm();await ring();notice='Bell playing · check TV volume';error('');update()}catch(e){fail(e)}}
 $('link').onclick=()=>connect().catch(fail)
 film.ontimeupdate=shape;setInterval(()=>{if(i===42)shape()},30)
 film.onplaying=()=>{blocked=false;notice='';$('unlock').hidden=true;update()}
 film.onerror=()=>{blocked=true;fail(Error('Media unavailable · reload the show file.'))}
 storageKey='vc-night-'+file.size
 let rec
 try{rec=JSON.parse(sessionStorage.getItem(storageKey))}catch{}
 if(rec&&rec.i&&Date.now()-rec.time<6*3600000&&cues[rec.i]&&confirm('Recover '+cues[rec.i]+'? Cancel for a fresh show.')){
 id=rec.id;last=rec.last;poll=rec.poll
 if(rec.live&&rec.i===39){i=39;live=false;title('Voting interrupted','Please wait for your hosts');notice='Retrieve existing totals or replay for a new ballot.';closed()}
 else if(rec.live)play(rec.i,true,Math.max(0,rec.pos-1))
 else{i=rec.i;called=rec.called;warned=rec.warned;minute=rec.minute
 if(called)title('Back to the living room')
 else if(artwork()){}
 else if(after[i])title(...after[i])
 else title(cues[i].split(' · ')[0],i===39?'Voting closed':'')
 }
 started=rec.started;entered=rec.entered;deadline=rec.deadline?Date.now()+Math.max(1000,rec.deadline-(rec.freeze||rec.time)):0
 update()
 }else play(0)
 setInterval(tick,100);setInterval(countLive,4000);setInterval(save,2000)
 window.addEventListener('pagehide',save)
}
if(mode==='vote')guest()
else if(phone){
 $('phone').hidden=false;$('load').hidden=true;$('phone').append($('controls'));controls()
 const menu=document.createElement('details')
 menu.innerHTML='<summary>Advanced · Jump to a cue</summary><select id=target></select><button id=go>Play selection</button>'
 $('phone').append(menu);$('go').onclick=()=>{if(confirm('Play the selected cue now?'))send('jump',+$('target').value)}
 watch()
}else if(/\/(vote|remote)\/?$/.test(location.pathname))$('load').textContent='Scan the current QR code to join.'
else $('file').onchange=e=>load(e.target.files[0]).catch(error)
