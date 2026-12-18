const $=x=>document.getElementById(x),film=$('film'),board=$('board'),screenEl=$('screen'),fields=['Prime suspect','Best detective','Best dressed','Best actor'],rand=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join(''),esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const [mode,session,secret]=location.hash.slice(1).split('/'),phone=mode==='phone',base=location.href.split('#')[0].split('?')[0]
let key=secret,id=session||rand(),poll,urls={},cues,names,i=0,win,paused=false,live=false,hold=false,deadline=0,freeze=0,remote=false,last='',notice='',startTime=0,activeClock=false,voteReady=false
const jazz=new Audio(),signal=new Audio();jazz.loop=true;jazz.volume=.3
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
function clock(s){deadline=s?Date.now()+s*1000:0;freeze=paused?Date.now():0}
function fmt(n){n=Math.ceil(Math.max(n,0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')}
const after={3:['Introductions','Page 5 · Around the room'],4:['Meet the guests','Pages 5–7 · Mingle and compare notes'],5:['First enquiries','Page 8 · Open Round Two'],12:['Follow the leads','Page 8 · Living room and both kitchens'],13:['Three minutes left','Finish your conversations'],14:['Fact or gossip?','What did you see for yourself?'],15:['Compare stories','Page 9 · Open Round Three'],18:['Compare stories','Page 9 · Follow the new evidence'],19:['Four minutes left','One final conversation'],20:['Whose story changed?','Compare what you heard'],21:['The interval','Ten minutes off duty · Keep page 10 closed'],22:['The stakes are raised','Page 10 · Open Round Four'],26:['Private enquiries','Page 10 · Ask your final questions'],27:['Final questions','Seven witnesses · One at a time'],36:['Prepare your case','Pages 11–12 · A suspect and one reason'],37:['The floor is open','Name your suspect and give one reason'],38:['The floor is open','Who will go first?'],40:['Who killed Johnny McGraw?','The truth, in his own words.']}
const guides={0:'Move the audience window to the projector and double-click it. Start the opening at eight.',1:'Take questions. Explain the labelled envelopes.',3:'Wait for everyone to introduce themselves.',4:'Ten minutes. Summon everyone before the next cue.',12:'Use the warning at three minutes remaining.',13:'Summon everyone when time runs out.',14:'Hear two or three replies.',18:'Use the warning at four minutes remaining.',19:'Summon everyone at zero.',21:'Take a break. Summon everyone before Round Four.',26:'Summon everyone when the ten minutes end.',37:'Allow every accusation and reply. Jump to 38 only if needed.',39:'Review the tally privately, then reveal suspect and awards. Next starts the final silence.',40:'Wait for quiet.',41:'Wait for quiet before the reveal.',42:'Let the reaction settle.',43:'Make sure everyone has a glass.',44:'End of show. Restart the party playlist.'}
const next=()=>i===1?3:i===37?39:i+1
function state(){return {list:cues,guests:names,i,now:cues[i],next:cues[next()]||'End',live,paused,poll,last,time:Date.now()}}
function status(a){
 $('now').textContent=String(a.i).padStart(2,'0')+' · '+a.now
 $('next').textContent='Play next · '+a.next;$('next').disabled=a.live||a.i===44
 $('pause').textContent=a.paused?'Resume':'Pause'
 if(phone){
 if(!$('target').options.length)a.list.forEach((s,k)=>{if(s)$('target').add(new Option(k+' · '+s,k))})
 poll=a.poll;$('role').textContent=Date.now()-a.time>18000?'Connection stale':'Host remote'}
}
function publish(){if(remote)api('state',state()).catch(error)}
function update(){status(state());$('guide').textContent=guides[i]||'Allow the room to respond before continuing.';$('list').value=i;publish()}
function stop(){
 film.pause();jazz.pause();signal.pause();paused=false;live=false;hold=false;freeze=0
}
function closed(){
 voteReady=false;if(poll)api('close',null,poll).catch(error)
}
function play(n){
 film.onended=finish;if(!urls[n]||!cues[n])return
 if(i===39&&voteReady)closed()
 if(paused&&deadline)deadline+=Date.now()-freeze
 stop();i=n;activeClock=false;board.hidden=true;$('error').textContent=''
 if(![7,8,9,10,11,12,13,17,18,19].includes(i))clock(0)
 if(i===0){film.loop=true;film.muted=!document.body.classList.contains('stage')}else{film.loop=false;film.muted=false;live=true}
 $('unlock').hidden=true;film.src=urls[i];film.play().catch(e=>{if(e.name!=='AbortError'){live=false;$('unlock').hidden=false;error(e);update()}})
 if(i===39){
  poll=rand();$('results').textContent='';fields.forEach((_,k)=>$('w'+k).value='');let here=poll;title('Opening the ballot…')
  api('open',names,poll).then(()=>{if(i!==39||here!==poll||!live)return;voteReady=true;title('The verdict',qr(base+'#vote/'+poll));update()}).catch(e=>{title('The verdict','Please wait for your hosts');error(e)})
 }
 update()
}
film.onended=()=>{
 live=false;paused=false
 let t=({4:600,5:120,15:120,22:120,26:600,36:120})[i];if(t)clock(t)
 if(after[i])title(...after[i])
 else if(i===39){closed();board.hidden=true;film.src=urls.ballot;film.muted=true;film.onended=finished;film.play();update();return}
 else if(i===1)title('Any questions?','Keep your envelope closed.')
 else if(i===41)title('Who killed Johnny McGraw?')
 else if(i===42)title('How was it done?')
 else if(i===43)title('A birthday toast','Charge your glasses')
 else if(i!==44){let who=cues[i].split(' · ');title(who[0],who[1]||'')}
 if([4,12,13,18,19,26].includes(i))jazz.play().catch(error)
 update()
}
const clockEl=$("clock"),finish=film.onended
function finished(){film.onended=finish;title('The votes are in')}
function tick(){
 let t=film.currentTime||0
 if(live&&!activeClock&&((i===6&&t>=18.62)||(i===16&&t>=.6)||(i===21&&t>=29))){clock(i===21?600:1200);activeClock=true}
 if(i===21&&t>29&&board.hidden)title(...after[21])
 if(i===39&&live&&t>=327.6&&voteReady){closed();title('Voting closed')}
 clockEl.textContent=i===39&&live?(t>=27.6&&t<327.6?fmt(327.6-t):''):deadline?fmt((deadline-(freeze||Date.now()))/1000):''
 $('out').textContent=(paused?'Paused':live?'On air':'Standing by')+'  ·  '+fmt(t)+' / '+fmt(film.duration||0)
 $('progress').value=t/(film.duration||1)
}
function action(cmd,v){
 if(cmd==='jump'&&Number.isInteger(v))play(v)
 if(cmd==='next'&&!live&&i<44)play(next())
 if(cmd==='replay')play(i)
 if(cmd==='pause'){
  if(paused){if(deadline)deadline+=Date.now()-freeze;freeze=0;paused=false;if(live||!i)film.play();if(hold)jazz.play()}
  else{paused=true;freeze=Date.now();hold=!jazz.paused;film.pause();jazz.pause();signal.pause()}
 }
 if(cmd==='stop'){stop();clock(0);if(i===39)closed();title('The Velvet Cellar')}
 if(cmd==='call'&&!live){jazz.pause();signal.currentTime=0;signal.play();title('Back to the living room','Johnny is on the wireless');clock(0)}
 if(cmd==='warn'&&!live){title('One minute left','Finish your conversation');clock(60)}
 if(cmd==='early'&&i===39&&live&&film.currentTime>27.6&&film.currentTime<327.6)film.currentTime=327.6
 if(cmd==='jazz'){if(jazz.paused)jazz.play();else jazz.pause()}
 if(cmd==='timer')clock(+v)
 if((cmd==='sus'||cmd==='aw')&&i===39&&!live){
  film.pause();film.onended=finish
  if(cmd==='sus')title('The room suspects',esc(v[0]))
  else title('The Cellar Awards',fields.slice(1).map((f,k)=>'<div><small>'+f+'</small>　'+esc(v[k+1])+'</div>').join(''))
 }
 update()
}
let sent=0,pending
async function send(c,v){
 if(!phone)return action(c,v)
 if(pending&&Date.now()-sent<12000)return;sent=Date.now()
 pending=rand();$('error').textContent='Sending…'
 try{await api('send',{c,v,nonce:pending,at:Date.now()})}catch(e){pending=null;error(e)}
}
async function connect(){
 if(remote)return
 remote=true
 await api('state',state()).catch(e=>{remote=false;throw e})
 $('pair').innerHTML=qr(base+'#phone/'+id+'/'+key)
 let beat=0
 async function listen(){
 try{
 let m=await api('read')
 if(m)$('paired').textContent='Phone command received';if(m&&m.nonce!==last&&Math.abs(Date.now()-m.at)<12000){last=m.nonce;action(m.c,m.v)}
 if(++beat%8===0)publish()
 }catch(e){error(e)}
 setTimeout(listen,1050)
 }listen()
}
async function watch(){
 try{let a=await api('status');if(a){
 status(a);if(a.last===pending){pending=null;$('error').textContent='Received'}
 }}catch(e){error(e)}
 setTimeout(watch,1500)
}
function controls(){
 $('extra').hidden=false
 $('controls').innerHTML='<small>Wireless control</small><h2 id=now></h2><div class=row><button class=gold id=next>Play next</button></div><div class=row><button id=pause>Pause</button><button id=replay>Replay</button><button id=stop>Stop</button></div><div class=row><button id=call>Summon guests</button><button id=warn>One minute</button><button id=early>End vote early</button></div>'
 for(let c of ['pause','replay','next','call','warn','stop','early'])$(c).onclick=()=>{
 if(['stop','replay','early'].includes(c)&&!confirm($(c).textContent+'?'))return
 send(c)}
 for(let m of [0,2,4,10,20,'Music']){let b=document.createElement('button');b.textContent=typeof m==='string'?'Toggle jazz':m?m+' min':'Clear';b.onclick=()=>m==='Music'?send('jazz'):send('timer',m*60);$('timers').append(b)}
 $('fields').innerHTML=fields.map((f,k)=>'<label>'+f+'<input id="w'+k+'" maxlength=70></label>').join('')
 $('count').onclick=async()=>{
 if(!poll){error('Start the ballot first.');return}
 let votes=await api('count',null,poll),ns=phone?(await api('status')).guests:names
 if(!ns)return
 let lines=[votes.length+' ballots']
 fields.forEach((f,k)=>{
 let order=ns.map((name,j)=>({name,n:votes.filter(x=>x&&x[k]===j).length})).filter(x=>x.n).sort((a,b)=>b.n-a.n)
 lines.push(f+' — '+order.map(x=>x.name+' ('+x.n+')').join(', '))
 $('w'+k).value=order.filter(x=>x.n===order[0]?.n).map(x=>x.name.split(' · ')[k?0:1]).join(' / ')
 });$('results').textContent=lines.join('\n')
 }
 for(let c of ['sus','aw'])$(c).onclick=()=>{let v=fields.map((_,k)=>$('w'+k).value.trim());if(c==='sus'?!v[0]:v.slice(1).some(s=>!s))return error('Fill in the winner names first.');send(c,v)}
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
 for(let [name,size] of h.files){urls[name.split('.')[0]]=URL.createObjectURL(file.slice(at,at+size,name.endsWith('mp3')?'audio/mpeg':'video/mp4'));at+=size}
 if(at!==file.size||!urls[44])throw Error('Incomplete file. Finish downloading first.')
 names=h.guests;key=h.key;cues=h.cues
 $('host').hidden=false;$('load').hidden=true
 jazz.src=urls.Jazz;signal.src=urls.Recall
 controls();cues.forEach((s,k)=>{if(s)$('list').add(new Option(k+' · '+s,k))})
 $('jump').onclick=()=>{if(!live||confirm('Interrupt playback and jump?'))play(+$('list').value)}
 $('tv').onclick=openTV;$('unlock').onclick=async()=>{await film.play();live=i!==0;$('unlock').hidden=true;update()}
 film.onplaying=()=>{$('unlock').hidden=true}
 const leave=()=>{document.body.classList.remove('stage');if(document.fullscreenElement)document.exitFullscreen();wake?.release()}
 let wake
 $('full').onclick=()=>{
 document.body.classList.add('stage')
 if(i===0){film.muted=false;film.play().catch(()=>$('unlock').hidden=false)}
 screenEl.requestFullscreen?.().catch(()=>{})
 navigator.wakeLock?.request('screen').then(x=>wake=x).catch(()=>{})
 }
 let tapped=0
 screenEl.onclick=e=>{if(e.target===$('unlock'))return
 let t=Date.now();if(t-tapped<520)leave();tapped=t}
 document.onkeydown=e=>{if(e.key==='Escape')leave()}
 document.onfullscreenchange=()=>{if(!document.fullscreenElement)leave()}
 $('link').onclick=connect;setInterval(tick,180);play(0)
}
if(mode==='vote')guest()
else if(phone){
 $('phone').hidden=false;$('load').hidden=true;$('phone').append($('controls'));controls()
 const menu=document.createElement('details')
 menu.innerHTML='<summary>Jump to a cue</summary><select id=target></select><button id=go>Play selection</button>'
 $('phone').append(menu);$('go').onclick=()=>{if(confirm('Play the selected cue now?'))send('jump',+$('target').value)}
 watch()
}else $('file').onchange=e=>load(e.target.files[0]).catch(error)
