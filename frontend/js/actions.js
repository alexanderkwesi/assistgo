const ts=s=>s?new Date(s).getTime():0;
function addEv(){if(lim('ev'))return;const t=E('et').value.trim(),a=ts(E('ed').value);if(!t||!a)return toast('Add a title and a date and time');S.ev.push({id:Date.now(),t,w:E('ew').value,at:a});save();R()}
function addTk(){if(lim('tk'))return;const t=E('tt').value.trim(),a=ts(E('td').value);if(!t||!a)return toast('Add a task and a due time');S.tk.push({id:Date.now(),t,at:a});save();R()}
function tg(id){const x=S.tk.find(z=>z.id==id);x.done=!x.done;save();R()}
function addNt(){if(lim('nt'))return;const t=E('nb').value.trim();if(!t)return;S.nt.unshift({id:Date.now(),t,at:Date.now()});save();R()}
function cp(){const p=E('cs');if(!p)return;if(M.inc)p.innerHTML=`<div class=card><b>Incoming: ${esc(M.inc)}</b><div class=row><button class=b onclick="let n=M.inc;M.inc=0;callStart(n)">Answer</button><button class=rd onclick="M.inc=0;cp()">Decline</button></div></div>`;
else if(M.call)p.innerHTML=`<div class=card><b>On call: ${esc(M.call.n)}</b> <span id=ct>0s</span>${M.call.rc?' <b style="color:var(--rd)">● REC</b>':''}<p class=mut>${esc(M.call.tx||'Listening…')}</p><button class=rd onclick="callEnd()">End call</button></div>`;else p.innerHTML=''}
function incoming(){M.inc='Unknown caller';cp()}
async function callStart(n){if(M.call)return;M.call={n:n||(E('cn')&&E('cn').value)||'Unknown',t0:Date.now(),tx:'',ch:[]};
if(S.auto){try{const s=await navigator.mediaDevices.getUserMedia({audio:true}),r=new MediaRecorder(s);M.call.rc=r;M.call.ms=s;r.ondataavailable=e=>M.call.ch.push(e.data);r.start()}catch(e){toast('Microphone blocked. Call is not recording')}}
const R2=window.SpeechRecognition||window.webkitSpeechRecognition;if(R2){try{const r=new R2();r.continuous=true;r.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal)M.call.tx+=e.results[i][0].transcript+' ';cp()};r.start();M.call.sr=r}catch(e){}}
M.ti=setInterval(()=>{const c=E('ct');if(c&&M.call)c.textContent=Math.round((Date.now()-M.call.t0)/1000)+'s'},1000);cp()}
function callEnd(){const c=M.call;M.call=null;clearInterval(M.ti);const id=Date.now(),fin=()=>{S.cl.unshift({id,n:c.n,at:c.t0,d:Math.round((Date.now()-c.t0)/1000),tx:c.tx.trim()});save();R()};try{c.sr&&c.sr.stop()}catch(e){}
if(c.rc){c.rc.onstop=()=>{M.aud[id]=URL.createObjectURL(new Blob(c.ch,{type:'audio/webm'}));c.ms.getTracks().forEach(t=>t.stop());fin()};c.rc.stop()}else fin()}
async function openF(f){if(!f)return;const n=f.name.toLowerCase(),ed=E('ed');E('dn').value=f.name;
try{if(/\.docx$/.test(n)&&window.mammoth)ed.innerHTML=(await mammoth.convertToHtml({arrayBuffer:await f.arrayBuffer()})).value;
else if(/\.html?$/.test(n)){const d=new DOMParser().parseFromString(await f.text(),'text/html');d.querySelectorAll('script,iframe,object').forEach(x=>x.remove());ed.innerHTML=d.body.innerHTML}
else if(/\.(txt|md|csv|json|xml)$/.test(n))ed.innerHTML='<pre style="white-space:pre-wrap">'+esc(await f.text())+'</pre>';
else if(f.type.startsWith('image/'))ed.innerHTML=`<img src="${URL.createObjectURL(f)}" style="max-width:100%">`;
else if(/\.pdf$/.test(n))ed.innerHTML=`<iframe src="${URL.createObjectURL(f)}" style="width:100%;height:60vh;border:0"></iframe>`;
else{M.att.push(f);attL();toast('Cannot preview this format, attached instead')}}catch(e){toast('Could not open file')}}
function attL(){const a=E('att');if(a)a.innerHTML=M.att.length?'Attachments: '+M.att.map(f=>'<svg class="ic"><use href="#i-clip"/></svg> '+esc(f.name)).join(', '):''}
function sign(){if(!can('docpro'))return need();const n=E('sg').value.trim();if(!n)return toast('Enter the sign-off name');E('ed').insertAdjacentHTML('beforeend',`<div class=sig>Signed off by ${esc(n)} on ${fmt(Date.now())}</div>`);S.doc=E('ed').innerHTML;save()}
function dl(){S.doc=E('ed').innerHTML;save();const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['<meta charset=utf-8>'+S.doc],{type:'text/html'}));a.download=(E('dn').value||'document')+'.html';a.click()}
function sendD(){if(!can('docpro'))return need();const to=E('to').value.trim();if(!to)return toast('Enter an email address');S.doc=E('ed').innerHTML;save();const b=E('ed').innerText+(M.att.length?'\n\nAttachments to add: '+M.att.map(f=>f.name).join(', '):'');location.href='mailto:'+encodeURIComponent(to)+'?subject='+encodeURIComponent(E('dn').value)+'&body='+encodeURIComponent(b.slice(0,1500))}
function wb(){let u=E('u').value.trim();if(!u)return;if(!/^https?:\/\//.test(u))u='https://'+u;E('wf').src=u}
async function recT(){if(M.rr){M.rr.stop();return}try{const d=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true});let tr=[...d.getVideoTracks(),...d.getAudioTracks()];
if(E('mic').checked){try{const m=await navigator.mediaDevices.getUserMedia({audio:true});M.mt=m;if(!d.getAudioTracks().length)tr.push(...m.getAudioTracks())}catch(e){}}
M.rs=new MediaStream(tr);const r=new MediaRecorder(M.rs),ch=[];M.rr=r;r.ondataavailable=e=>ch.push(e.data);r.onstop=()=>{M.recs.unshift({n:'Recording '+fmt(Date.now()),u:URL.createObjectURL(new Blob(ch,{type:'video/webm'}))});d.getTracks().forEach(t=>t.stop());M.mt&&M.mt.getTracks().forEach(t=>t.stop());M.rr=null;R()};r.start();d.getVideoTracks()[0].onended=()=>{if(M.rr)M.rr.stop()};R()}catch(e){toast('Screen recording was cancelled or blocked')}}
async function cam(){if(M.cs){M.cs.getTracks().forEach(t=>t.stop());M.cs=null;return R()}try{M.cs=await navigator.mediaDevices.getUserMedia({video:true,audio:true});R()}catch(e){toast('Camera or microphone blocked')}}
function mute(){M.mu=!M.mu;if(M.cs)M.cs.getAudioTracks().forEach(t=>t.enabled=!M.mu);R()}
async function shr(){try{const d=await navigator.mediaDevices.getDisplayMedia({video:true});const v=document.createElement('div');v.className='tile';v.innerHTML='<video autoplay muted></video><span>Your screen</span>';v.firstChild.srcObject=d;document.querySelector('.tiles').append(v)}catch(e){}}
function sm(){const i=E('mi'),t=i.value.trim();if(!t)return;S.ch.push({w:'You',t});save();R();E('mi').focus();const m=E('ms');m.scrollTop=1e9}
function when(s){let d=new Date(),l=s.toLowerCase();const iso=l.match(/\d{4}-\d{2}-\d{2}/);if(iso)d=new Date(iso[0]);if(/tomorrow/.test(l))d.setDate(d.getDate()+1);const t=l.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/);if(t){let h=+t[1]%12+(t[3]=='pm'?12:0);d.setHours(h,+(t[2]||0),0,0)}else if(!iso&&!/tomorrow/.test(l))d=new Date(Date.now()+3600000);else d.setHours(9,0,0,0);return d.getTime()}
function clean(s){return s.replace(/^(please )?(add |create |schedule |set )?(a |an )?(task|meeting|event|reminder|remind me to|note)[: ]*/i,'').replace(/\s*(tomorrow|today|at \d.*|\d{1,2}(:\d{2})?\s*(am|pm).*|\d{4}-\d{2}-\d{2}.*)$/i,'').trim()||s}
function local(q){const l=q.toLowerCase(),id=Date.now();if(/^(note|jot)/.test(l)){S.nt.unshift({id,t:q.replace(/^(note|jot)[: ]*/i,''),at:id});save();return 'Note posted.'}
if(/meeting|event|schedule|call with/.test(l)){const a=when(q);S.ev.push({id,t:clean(q),at:a});save();return 'Scheduled "'+clean(q)+'" for '+fmt(a)+'.'}
if(/task|remind|todo/.test(l)){const a=when(q);S.tk.push({id,t:clean(q),at:a});save();return 'Task set for '+fmt(a)+'. I will alert you then.'}
if(/summar|agenda|today|what/.test(l)){const e=nxt().slice(0,5).map(x=>fmt(x.at)+' '+x.t),t=S.tk.filter(x=>!x.done).slice(0,5).map(x=>fmt(x.at)+' '+x.t);return 'Events: '+(e.join('; ')||'none')+'. Tasks: '+(t.join('; ')||'none')+'.'}
return 'I can schedule events, set timed tasks and post notes. Connect your key for open-ended help.'}
async function ask(){const i=E('ai'),q=i.value.trim();if(!q)return;i.value='';M.ai.push({w:'You',t:q});let a;
if(S.key){try{const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':S.key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},body:JSON.stringify({model:'claude-sonnet-4-6',max_tokens:600,system:'You are AssistGo, an executive assistant. Be brief. Context: '+JSON.stringify({events:nxt().slice(0,8),tasks:S.tk.filter(x=>!x.done).slice(0,8),now:new Date().toString()}),messages:[{role:'user',content:q}]})});const d=await r.json();a=d.content&&d.content.map(c=>c.text||'').join('')}catch(e){a=null}}
const l=a?'':local(q);M.ai.push({w:'AssistGo',t:a?a:(S.key?'AI is unreachable from this page, so I used built-in commands. '+l:l)});R();const m=E('am');m.scrollTop=1e9}
