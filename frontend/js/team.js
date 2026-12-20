/* AssistGo Team: boss and virtual assistant workspace.
   Needs the backend (API in config.js) because the two people sign in on different devices. */
const ssg=k=>{try{return sessionStorage.getItem(k)}catch(e){return null}};
let ACCT=ssg('agc')||'solo',TEAMOK=ssg('agtm')=='1',MEID=0,TB='inbox',TP=0,OE=0,RM=null;
const TC={mem:[],ob:[],mt:{}};
const TA=()=>!!(API&&TOK&&!String(TOK).startsWith('demo'));
const nm=id=>id==MEID?'You':(TC.mem.find(m=>m.id==id)||{}).name||'Someone';
const dot=m=>`<span title="${m.online?'Online':'Offline'}" style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${m.online?'#2e9e5b':'#9aa'}"></span>`;
const ST={todo:'To do',doing:'In progress',done:'Done',blocked:'Blocked',cancelled:'Cancelled'};
const OS={draft:'Draft',pending:'Awaiting approval',approved:'Approved',rejected:'Sent back',sent:'Sent'};
const ICO={task_add:'clock',task_done:'check',task_reopen:'clock',note:'note',event_add:'cal',call:'phone',doc_sign:'pen',outbox:'doc',instr:'check',meeting:'video'};
const newest=a=>a.reduce((x,y)=>y.id>x.id?y:x,a[0]);
NAV.splice(9,0,['team',IC('users'),'Team']);NEED.team='Business';

/* ---------- Team page ---------- */
VW.team=()=>!TA()?`<h2>Team</h2><div class=card>${IC('users')} <b>Boss and assistant workspace</b><p class=mut>Messages, instructions, activity, outbox approvals and team meetings connect two or more people, so they need the AssistGo server. Set <code>API</code> in js/config.js, then sign up as a Boss or an Assistant. Demo mode and the offline file cannot link accounts.</p></div>`
:ACCT=='solo'?`<h2>Team</h2><div class=card><b>Work with a boss or an assistant</b><p class=mut>A boss invites assistants with a code. Assistants message their boss, receive instructions, send communications for approval and meet the team. Whatever a boss can see about an assistant is also shown to that assistant.</p><div class=row><button class=b onclick="tMode('boss')">I am a boss</button><button class=b onclick="tMode('assistant')">I am a virtual assistant</button></div></div>`
:`<h2>Team</h2><div id=tm><p class=mut>Loading…</p></div>`;
AF.team=()=>{if(TA()&&ACCT!='solo')tRender()};
async function tMode(a){try{await call('POST','/team/mode',{acct:a});ACCT=a;try{sessionStorage.setItem('agc',a)}catch(e){}await refreshMe();R()}catch(x){toast(x)}}
async function tRender(){const el=E('tm');if(!el)return;
let mem;try{mem=await call('GET','/team/members');TC.mem=mem}catch(x){el.innerHTML=`<div class=card>${esc(x)}</div>`;return}
const bs=ACCT=='boss',pr=mem.filter(m=>m.rel==(bs?'va':'boss'));if(!pr.some(m=>m.id==TP))TP=pr.length?pr[0].id:0;
if(!pr.length){el.innerHTML=bs?`<div class=card><b>Invite your first assistant</b><p class=mut>Create a code and send it to your assistant. They sign up as an Assistant and enter it under Team.</p><div class=row><button class=b onclick="tInvite()">Create invite code</button></div><div id=iv class=mut></div></div>`
:`<div class=card><b>Join your boss’s team</b><p class=mut>Ask your boss for an invite code. Your boss’s plan covers your Team features.</p><div class=row><input id=jc placeholder="Invite code"><button class=b onclick="tJoin()">Join</button></div></div>`;return}
const people=bs?`<div class=g>${pr.map(m=>`<div class=card>${dot(m)} <b>${esc(m.name)}</b><div class=mut>${esc(m.email)}</div><label class=mut><input type=checkbox ${m.approval?'checked':''} onchange="tAppr(${m.id},this.checked)"> Approve before they send</label><div class=row style="margin-top:6px"><button onclick="tMeetNow(${m.id})">${IC('video')} Meet now</button><button onclick="tUnlink(${m.id},this)">Remove</button></div></div>`).join('')}</div><div class=row><button class=b onclick="tInvite()">Invite another assistant</button><span id=iv class=mut></span></div>`
:`<div class=card>${pr.map(m=>`${dot(m)} <b>${esc(m.name)}</b> <span class=mut>your boss${m.approval?' · approves what you send':''}</span>`).join(' · ')}<button class=x onclick="tUnlink(${TP},this)">Leave team</button></div>`;
const TT=[['inbox','Messages'],['tasks','Instructions'],['act',bs?'Activity':'My activity'],['out','Outbox'],['meet','Meetings']];
el.innerHTML=people+`<div class=tabs style="margin-top:14px">${TT.map(t=>`<button class="${TB==t[0]?'on':''}" onclick="tGo('${t[0]}')">${t[1]}</button>`).join('')}${pr.length>1?`<select onchange="TP=+this.value;tGo(TB)">${pr.map(m=>`<option value=${m.id} ${m.id==TP?'selected':''}>${esc(m.name)}</option>`).join('')}</select>`:''}</div><div id=tx></div>`;
tTab()}
function tGo(k){TB=k;tRender()}
function tTab(){const b=E('tx');if(!b)return;({inbox:tInbox,tasks:tTasks,act:tAct,out:tOut,meet:tMeet})[TB](b);tList()}
async function tInvite(){try{const d=await call('POST','/team/invite');E('iv').innerHTML='Code <b style="font-size:18px;letter-spacing:.1em">'+esc(d.code)+'</b> · single use, valid '+d.days+' days'}catch(x){toast(x)}}
async function tJoin(){try{await call('POST','/team/join',{code:E('jc').value.trim()});toast('You joined the team');await refreshMe()}catch(x){toast(x)}}
async function tAppr(id,v){try{await call('PATCH','/team/members/'+id,{approval:v});toast(v?'They now need your approval before sending':'Approval no longer required')}catch(x){toast(x)}}
async function tUnlink(id,btn){if(!btn.dataset.s){btn.dataset.s=1;btn.textContent='Confirm';return}try{await call('DELETE','/team/members/'+id);TP=0;tRender()}catch(x){toast(x)}}

/* ---------- Messages ---------- */
function tInbox(el){el.innerHTML=`<div class=msgs id=tl style="height:320px"></div><div class=row><input id=tmi style="flex:1" placeholder="Message ${esc(nm(TP))}" onkeydown="if(event.key=='Enter')tSend('chat')"><button onclick="dictate(this,s=>E('tmi').value+=s)">${IC('mic')}</button><button class=b onclick="tSend('chat')">Send</button>${ACCT=='assistant'?`<button onclick="tSend('report')">Send as report</button>`:''}</div>`}
async function tSend(kind){const i=E('tmi'),body=i.value.trim();if(!body||!TP)return;try{await call('POST','/team/messages',{to:TP,body,kind});i.value='';tList()}catch(x){toast(x)}}

/* ---------- Instructions ---------- */
function tTasks(el){el.innerHTML=(ACCT=='boss'?`<div class=card><b>Instruct ${esc(nm(TP))}</b><div class=row style="margin:8px 0"><input id=it placeholder="What needs doing" style="flex:1"><input id=idu type=datetime-local><select id=ip><option>normal</option><option>high</option><option>low</option></select></div><textarea id=idt placeholder="Details, links, who to contact (optional)"></textarea><div class=row style="margin-top:8px"><button onclick="dictate(this,s=>E('idt').value+=s)">${IC('mic')}</button><button class=b onclick="tIns()">Send instruction</button></div></div>`:'<p class=mut>Instructions from your boss also appear in your Tasks with an alert at the due time. Marking one done there updates your boss.</p>')+'<div id=tl></div>'}
async function tIns(){const t=E('it').value.trim();if(!t)return toast('Say what needs doing');try{await call('POST','/team/instructions',{va:TP,title:t,details:E('idt').value,due:ts(E('idu').value)||null,prio:E('ip').value});E('it').value=E('idt').value='';toast('Instruction sent');tList()}catch(x){toast(x)}}
async function iSet(id,status){const n=E('nt'+id),note=n&&n.value.trim();try{await call('PATCH','/team/instructions/'+id,{status,note:note||undefined});const x=S.tk.find(z=>z.iid==id);if(x){x.done=status=='done';save()}tList()}catch(e){toast(e)}}
function syncIns(r){let c=0;r.forEach(i=>{if(['done','cancelled'].includes(i.status)||S.tk.some(z=>z.iid==i.id))return;S.tk.push({id:Date.now()+i.id,t:'Boss: '+i.title,at:i.due||Date.now()+36e5,iid:i.id});c=1});if(c){save();if(V=='tk')R()}}

/* ---------- Outbox ---------- */
function tOut(el){const am=TC.mem.find(m=>m.id==TP);el.innerHTML=(ACCT=='assistant'?`<div class=card><b id=oh>New communication</b><p class=mut>Write it here first. Your boss can see drafts and sent items${am&&am.approval?', and must approve before anything goes out':''}.</p><div class=row><select id=oc><option value=email>Email</option><option value=message>Message</option><option value=document>Document</option><option value=other>Other</option></select><input id=ot placeholder="To" style="flex:1"><input id=os placeholder="Subject" style="flex:1"></div><textarea id=ob placeholder="Write the message"></textarea><div class=row style="margin-top:8px"><button onclick="dictate(this,s=>E('ob').value+=s)">${IC('mic')}</button><button onclick="oSave(0)">Save draft</button><button class=b onclick="oSave(1)">Send</button></div></div>`:'<p class=mut>Everything your assistants plan to send, and have sent. Turn on “Approve before they send” for an assistant to review items first.</p>')+'<div id=tl></div>'}
function deliver(o){if(o.channel=='email'&&o.to)location.href='mailto:'+encodeURIComponent(o.to)+'?subject='+encodeURIComponent(o.subject||'')+'&body='+encodeURIComponent((o.body||'').slice(0,1500));else toast('Marked as sent')}
async function oSave(send){const b={boss:TP,channel:E('oc').value,to:E('ot').value.trim(),subject:E('os').value.trim(),body:E('ob').value.trim()};if(!b.body)return toast('Write the message first');
try{let r;if(OE){await call('PATCH','/team/outbox/'+OE,{action:'edit',...b});r=send?await call('PATCH','/team/outbox/'+OE,{action:'submit'}):{status:'draft'}}else r=await call('POST','/team/outbox',{...b,send:!!send});
OE=0;['ot','os','ob'].forEach(i=>E(i).value='');E('oh').textContent='New communication';
if(r.status=='sent')deliver(b);else toast(r.status=='pending'?'Sent to your boss for approval':'Draft saved');tList()}catch(x){toast(x)}}
async function oAct(id,action){const c=E('oc'+id);try{const r=await call('PATCH','/team/outbox/'+id,{action,comment:c?c.value.trim():''}),o=TC.ob.find(z=>z.id==id);
if(o&&((action=='submit'&&r.status=='sent')||action=='sent'))deliver(o);else if(action=='submit')toast('Sent to your boss for approval');tList()}catch(x){toast(x)}}
function oEdit(id){const o=TC.ob.find(z=>z.id==id);if(!o)return;OE=id;E('oc').value=o.channel;E('ot').value=o.to;E('os').value=o.subject;E('ob').value=o.body;E('oh').textContent='Editing “'+(o.subject||'draft')+'”';E('ob').focus()}
async function oDel(id){try{await call('DELETE','/team/outbox/'+id);tList()}catch(x){toast(x)}}

/* ---------- Activity ---------- */
function tAct(el){el.innerHTML=(ACCT=='boss'?'<p class=mut>Activity comes from inside AssistGo. It does not record screens or keystrokes. To see an assistant’s screen, start a meeting and ask them to share it.</p>'
:`<div class=card>${IC('shield')} <b>What your boss can see</b><p class=mut>This is the same log your boss sees: tasks you add and finish, notes, events, calls you log (with transcript), documents you sign off, outbox items and meetings you join. Nothing else on your device is shared.</p></div>`)+'<div id=tl></div>'}

/* ---------- Meetings ---------- */
function tMeet(el){el.innerHTML=`<div class=card><b>Schedule or start a meeting</b><div class=row style="margin:8px 0"><input id=mt placeholder="Title" style="flex:1"><input id=md type=datetime-local></div><input id=mag placeholder="Agenda (optional)" style="width:100%;margin-bottom:8px"><div class=row>${TC.mem.map(m=>`<label><input type=checkbox class=ma value=${m.id} ${m.id==TP?'checked':''}> ${esc(m.name)} <span class=mut>${m.rel=='boss'?'(boss)':m.rel=='mate'?'(team)':''}</span></label>`).join('')}</div><div class=row><button class=b onclick="tMeetAdd(0)">Schedule</button><button onclick="tMeetAdd(1)">${IC('video')} Start now</button></div></div><div id=tl></div>`}
async function tMeetAdd(now){const att=[...document.querySelectorAll('.ma:checked')].map(x=>+x.value);if(!att.length)return toast('Pick who to invite');const at=now?Date.now():ts(E('md').value);if(!at)return toast('Pick a date and time');
const title=E('mt').value.trim()||'Team meeting';try{const r=await call('POST','/team/meetings',{title,start:at,agenda:E('mag').value,att});if(now)return openRoom(r.room,title);toast('Meeting scheduled');syncMeet();tList()}catch(x){toast(x)}}
async function tMeetNow(id){const title='Meeting with '+nm(id);try{const r=await call('POST','/team/meetings',{title,start:Date.now(),att:[id]});openRoom(r.room,title)}catch(x){toast(x)}}
async function tMeetDel(id,btn){if(!btn.dataset.s){btn.dataset.s=1;btn.textContent='Confirm';return}try{await call('DELETE','/team/meetings/'+id);syncMeet();tList()}catch(x){toast(x)}}
async function syncMeet(r){try{r=r||await call('GET','/team/meetings');let c=0;r.forEach(m=>{const id=9e12+m.id;if(!S.ev.some(z=>z.id==id)){S.ev.push({id,t:m.title,w:m.att.join(', '),at:m.start,mid:m.id});c=1}});
const n=S.ev.length;S.ev=S.ev.filter(e=>!e.mid||r.some(m=>m.id==e.mid)||e.at<Date.now()-36e5);if(c||n!=S.ev.length){save();if(V=='cal'||V=='dash')R()}}catch(e){}}

/* ---------- Lists (refresh without touching the forms) ---------- */
async function tList(){const l=E('tl');if(!l)return;const bs=ACCT=='boss';
try{
if(TB=='inbox'){const r=await call('GET','/team/messages?peer='+TP);l.innerHTML=r.map(m=>`<p><b>${esc(nm(m.frm))}</b> ${m.kind=='report'?'<span class=chip>Report</span> ':''}${esc(m.body)} <span class=mut>${fmt(m.ts)}</span></p>`).join('')||'<p class=mut>No messages yet. Say hello.</p>';l.scrollTop=1e9}
else if(TB=='tasks'){const r=await call('GET','/team/instructions');if(!bs)syncIns(r);
l.innerHTML=r.map(i=>{const open=!['done','cancelled'].includes(i.status);return `<div class=card><span class=chip>${ST[i.status]}</span> ${i.prio=='high'?'<span class=chip style="background:var(--rd);color:#fff">High</span> ':''}<b>${esc(i.title)}</b> <span class=mut>${bs?'for '+esc(nm(i.va)):'from '+esc(nm(i.boss))}</span><div class=mut>${i.due?'Due '+fmt(i.due)+' · ':''}Sent ${fmt(i.ts)}${i.upd>i.ts+1000?' · updated '+fmt(i.upd):''}</div>${i.details?`<p>${esc(i.details)}</p>`:''}${i.note?`<p class=mut>Note from assistant: ${esc(i.note)}</p>`:''}${bs?`<div class=row>${open?`<button onclick="iBoss(${i.id},'cancelled')">Cancel</button>`:`<button onclick="iBoss(${i.id},'todo')">Reopen</button>`}</div>`:open?`<div class=row><input id=nt${i.id} placeholder="Note for your boss" style="flex:1"><button onclick="iSet(${i.id},'doing')">Start</button><button onclick="iSet(${i.id},'blocked')">Blocked</button><button class=b onclick="iSet(${i.id},'done')">Done</button></div>`:''}</div>`}).join('')||'<p class=mut>No instructions yet.</p>'}
else if(TB=='act'){const r=await call('GET','/team/activity');l.innerHTML=r.map(a=>{const m=a.meta||{};return `<div class=card>${IC(ICO[a.kind]||'clock')} ${bs?'<b>'+esc(nm(a.uid))+'</b> · ':''}${esc(a.summary)} <span class=mut>${fmt(a.ts)}</span>${m.tx?`<details><summary class=mut>Call transcript</summary><p>${esc(m.tx)}</p></details>`:''}${m.body?`<details><summary class=mut>Details</summary><p style="white-space:pre-wrap">${esc(m.body)}</p></details>`:''}</div>`}).join('')||'<p class=mut>No activity yet.</p>'}
else if(TB=='out'){const r=TC.ob=await call('GET','/team/outbox');l.innerHTML=r.map(o=>`<div class=card><span class=chip>${OS[o.status]}</span> <b>${esc(o.subject||'(no subject)')}</b> <span class=mut>${esc(o.channel)} to ${esc(o.to||'—')}${bs?' · from '+esc(nm(o.va)):''} · ${fmt(o.upd)}</span><details ${o.status=='pending'&&bs?'open':''}><summary class=mut>Read</summary><p style="white-space:pre-wrap">${esc(o.body)}</p></details>${o.comment?`<p class=mut>Boss comment: ${esc(o.comment)}</p>`:''}${bs?(o.status=='pending'?`<div class=row><input id=oc${o.id} placeholder="Comment (optional)" style="flex:1"><button class=b onclick="oAct(${o.id},'approve')">Approve</button><button class=rd onclick="oAct(${o.id},'reject')">Send back</button></div>`:''):(['draft','rejected'].includes(o.status)?`<div class=row><button onclick="oEdit(${o.id})">Edit</button><button class=b onclick="oAct(${o.id},'submit')">Send</button><button onclick="oDel(${o.id})">Delete</button></div>`:o.status=='approved'?`<div class=row><button class=b onclick="oAct(${o.id},'sent')">Send now</button></div>`:'')}</div>`).join('')||'<p class=mut>Nothing here yet.</p>'}
else if(TB=='meet'){const r=await call('GET','/team/meetings');syncMeet(r);r.forEach(m=>TC.mt[m.room]=m.title);l.innerHTML=r.map(m=>`<div class=card>${m.start<=Date.now()+6e5?'<span class=chip>Open now</span> ':''}<b>${esc(m.title)}</b> <span class=mut>${fmt(m.start)} · host ${esc(m.host==MEID?'you':nm(m.host))}</span><div class=mut>With ${m.att.map(esc).join(', ')}</div>${m.agenda?`<p>${esc(m.agenda)}</p>`:''}<div class=row><button class=b onclick="openRoom('${m.room}')">${IC('video')} Join</button>${m.host==MEID?`<button class=rd onclick="tMeetDel(${m.id},this)">Cancel</button>`:''}</div></div>`).join('')||'<p class=mut>No meetings scheduled.</p>'}
}catch(x){if(x==='Invalid or expired token')logout();else l.innerHTML=`<p class=mut>${esc(x)}</p>`}}
async function iBoss(id,status){try{await call('PATCH','/team/instructions/'+id,{status});tList()}catch(x){toast(x)}}

/* ---------- Meeting room (WebRTC, one connection per participant) ---------- */
async function openRoom(room,title){if(RM)return go('room');
RM={room,title:title||TC.mt[room]||'Meeting',pcs:{},ms:{},names:{},mu:0,cv:1,ch:[]};
try{RM.ls=await navigator.mediaDevices.getUserMedia({video:true,audio:true})}catch(e){try{RM.ls=await navigator.mediaDevices.getUserMedia({audio:true})}catch(e2){RM.ls=null;toast('No camera or microphone available. You can still watch and chat.')}}
RM.cv=RM.ls&&RM.ls.getVideoTracks().length?1:0;
const ws=RM.ws=new WebSocket(API.replace(/^http/,'ws')+'/ws/meet/'+room);
ws.onopen=()=>ws.send(JSON.stringify({token:TOK}));
ws.onmessage=e=>rMsg(JSON.parse(e.data));
ws.onclose=ev=>{if(RM&&RM.ws===ws){toast(ev.code==4401?'You are not invited to this meeting':ev.code==4000?'You joined from another tab':'Meeting connection closed');rLeave(1)}};
go('room')}
const rSend=o=>RM&&RM.ws&&RM.ws.readyState==1&&RM.ws.send(JSON.stringify(o));
async function rMsg(m){if(!RM)return;
if(m.t=='peers'){MEID=m.me;RM.ch=m.hist||[];m.peers.forEach(p=>RM.names[p.id]=p.name);for(const p of m.peers)await mkPeer(p.id,1);rTiles();rChat()}
else if(m.t=='join'){RM.names[m.id]=m.name;rTiles();toast(m.name+' joined the meeting')}
else if(m.t=='leave'){toast((RM.names[m.id]||'Someone')+' left the meeting');killPeer(m.id)}
else if(m.t=='sig')await onSig(m.from,m.data);
else if(m.t=='chat'){RM.ch.push(m);rChat();if(V!='room')toast(m.name+': '+m.body.slice(0,60))}}
async function mkPeer(id,init){if(RM.pcs[id])return RM.pcs[id];const pc=new RTCPeerConnection({iceServers:ICE}),p=RM.pcs[id]={pc,q:[]};
const at=RM.ls&&RM.ls.getAudioTracks()[0],vt=(RM.sc&&RM.sc.getVideoTracks()[0])||(RM.ls&&RM.ls.getVideoTracks()[0]);
pc.addTransceiver(at||'audio',{direction:'sendrecv'});p.tv=pc.addTransceiver(vt||'video',{direction:'sendrecv'});
pc.onicecandidate=e=>e.candidate&&rSend({t:'sig',to:+id,data:{c:e.candidate}});
pc.ontrack=e=>{const s=RM.ms[id]||(RM.ms[id]=new MediaStream());s.addTrack(e.track);e.track.onmute=e.track.onunmute=rTiles;rTiles()};
pc.onconnectionstatechange=()=>{if(pc.connectionState=='failed')toast('Could not connect to '+(RM&&RM.names[id]||'a participant')+'. A TURN server may be needed (see ICE in config.js).')};
if(init){await pc.setLocalDescription(await pc.createOffer());rSend({t:'sig',to:+id,data:{d:pc.localDescription}})}return p}
async function onSig(from,d){if(!RM)return;const p=RM.pcs[from]||await mkPeer(from,0),pc=p.pc;
if(d.d){await pc.setRemoteDescription(d.d);for(const c of p.q.splice(0))await pc.addIceCandidate(c).catch(()=>{});if(d.d.type=='offer'){await pc.setLocalDescription(await pc.createAnswer());rSend({t:'sig',to:+from,data:{d:pc.localDescription}})}}
else if(d.c){if(pc.remoteDescription)await pc.addIceCandidate(d.c).catch(()=>{});else p.q.push(d.c)}}
function killPeer(id){const p=RM.pcs[id];if(p)p.pc.close();delete RM.pcs[id];delete RM.ms[id];delete RM.names[id];rTiles()}
function rTiles(){const g=E('rt');if(!g||!RM)return;g.innerHTML='';
const add=(label,st,mine,show)=>{const d=document.createElement('div');d.className='tile';d.innerHTML=`<div class=av>${esc((label[0]||'?').toUpperCase())}</div><span>${esc(label)}</span>`;if(st){const v=document.createElement('video');v.autoplay=v.playsInline=true;v.muted=mine;v.srcObject=st;if(!show)v.style.display='none';d.prepend(v)}g.append(d)};
add('You'+(RM.mu?' (muted)':''),RM.sc||RM.ls,true,!!RM.sc||!!(RM.cv&&RM.ls&&RM.ls.getVideoTracks().length));
Object.keys(RM.names).forEach(id=>{const st=RM.ms[id];add(RM.names[id],st,false,!!(st&&st.getVideoTracks().some(t=>t.readyState=='live'&&!t.muted)))})}
function rChat(){const c=E('rc');if(!c||!RM)return;c.innerHTML=RM.ch.map(m=>`<p><b>${esc(m.from==MEID?'You':m.name)}</b> ${esc(m.body)}</p>`).join('');c.scrollTop=1e9}
function rChatSend(){const i=E('rci'),b=i.value.trim();if(!b)return;rSend({t:'chat',body:b});i.value=''}
function rMic(){RM.mu=!RM.mu;RM.ls&&RM.ls.getAudioTracks().forEach(t=>t.enabled=!RM.mu);R()}
function rCam(){RM.cv=!RM.cv;RM.ls&&RM.ls.getVideoTracks().forEach(t=>t.enabled=!!RM.cv);R()}
async function rShare(){if(RM.sc)return rUnshare();try{const d=await navigator.mediaDevices.getDisplayMedia({video:true}),t=d.getVideoTracks()[0];RM.sc=d;t.onended=rUnshare;Object.values(RM.pcs).forEach(p=>p.tv.sender.replaceTrack(t));R()}catch(e){}}
function rUnshare(){if(!RM||!RM.sc)return;RM.sc.getTracks().forEach(t=>t.stop());RM.sc=null;const v=(RM.ls&&RM.ls.getVideoTracks()[0])||null;Object.values(RM.pcs).forEach(p=>p.tv.sender.replaceTrack(v));R()}
function rLeave(silent){if(!RM)return;const r=RM;RM=null;try{r.ws.close()}catch(e){}Object.values(r.pcs).forEach(p=>p.pc.close());[r.ls,r.sc].forEach(s=>s&&s.getTracks().forEach(t=>t.stop()));if(silent){if(V=='room')R()}else go('team')}
VW.room=()=>!RM?'<h2>Meeting</h2><div class=card>You are not in a meeting. Join one from Team › Meetings.</div>':`<h2>${esc(RM.title)}</h2><div class=row><button class="${RM.mu?'rd':''}" onclick="rMic()">${IC('mic')} ${RM.mu?'Unmute':'Mute'}</button><button onclick="rCam()">${IC('video')} ${RM.cv?'Camera off':'Camera on'}</button><button onclick="rShare()">${RM.sc?'Stop sharing':'Share screen'}</button><button class=rd onclick="rLeave()">Leave</button></div><div class=tiles id=rt></div><h3>Meeting chat</h3><div class=msgs id=rc></div><div class=row><input id=rci style="flex:1" placeholder="Message everyone" onkeydown="if(event.key=='Enter')rChatSend()"><button class=b onclick="rChatSend()">Send</button></div>`;
AF.room=()=>{rTiles();rChat()};
const _R=R;R=function(){_R();const b=E('mbar');if(RM&&V!='room'){if(!b){const d=document.createElement('button');d.id='mbar';d.className='b';d.style.cssText='position:fixed;right:16px;bottom:16px;z-index:20';d.textContent='● In meeting · Return';d.onclick=()=>go('room');document.body.append(d)}}else if(b)b.remove()};
const _sess=sess;sess=function(t,n,r,ti){_sess(t,n,r,ti);if(API&&!String(t).startsWith('demo'))refreshMe()};
const _lo=logout;logout=function(){rLeave(1);ACCT='solo';TEAMOK=false;MEID=0;TC.mem=[];_lo()};

/* ---------- Tell the boss what the assistant does (only when linked to a boss) ---------- */
const trk=(kind,summary,meta)=>{if(ACCT=='assistant'&&TA())call('POST','/team/activity',{kind,summary,meta}).catch(()=>{})};
const _addTk=addTk;addTk=function(){const n=S.tk.length;_addTk();if(S.tk.length>n){const x=newest(S.tk);trk('task_add','Added task: '+x.t+' (due '+fmt(x.at)+')')}};
const _addEv=addEv;addEv=function(){const n=S.ev.length;_addEv();if(S.ev.length>n){const x=newest(S.ev);trk('event_add','Added event: '+x.t+' at '+fmt(x.at))}};
const _addNt=addNt;addNt=function(){const n=S.nt.length;_addNt();if(S.nt.length>n)trk('note','Posted a note',{body:S.nt[0].t.slice(0,500)})};
const _tg=tg;tg=function(id){_tg(id);const x=S.tk.find(z=>z.id==id);if(!x)return;trk(x.done?'task_done':'task_reopen',(x.done?'Completed task: ':'Reopened task: ')+x.t);if(x.iid&&TA())call('PATCH','/team/instructions/'+x.iid,{status:x.done?'done':'todo'}).catch(()=>{})};
const _callEnd=callEnd;callEnd=function(){const c=M.call;_callEnd();if(c)trk('call','Call with '+c.n+' ('+Math.round((Date.now()-c.t0)/1000)+'s)',{tx:(c.tx||'').trim().slice(0,1500)})};
const _sign=sign;sign=function(){const b=S.doc;_sign();if(S.doc!==b)trk('doc_sign','Signed off “'+E('dn').value+'” as '+E('sg').value.trim())};
/* an assistant's Send goes through the outbox so the boss can see it, or approve it first */
const _sendD=sendD;sendD=async function(){if(ACCT!='assistant'||!TA()||!can('docpro'))return _sendD();const to=E('to').value.trim();if(!to)return toast('Enter an email address');
try{const m=TC.mem.length?TC.mem:await call('GET','/team/members'),bs=m.filter(z=>z.rel=='boss');if(!bs.length)return _sendD();TC.mem=m;
const r=await call('POST','/team/outbox',{boss:bs.length==1?bs[0].id:(TP||undefined),channel:'document',to,subject:E('dn').value,body:E('ed').innerText+(M.att.length?'\n\nAttachments: '+M.att.map(f=>f.name).join(', '):''),send:true});
if(r.status=='sent')_sendD();else toast('Your boss must approve this first. See Team › Outbox.')}catch(x){toast(x)}};

/* ---------- Notifications and refresh ---------- */
setInterval(async()=>{if(!TA()||!TEAMOK||ACCT=='solo')return;try{const n=await call('GET','/team/poll');let ins=0,mt=0;n.forEach(x=>{toast(x.text);if(x.k=='instr')ins=1;if(x.k=='meet')mt=1});
if(ins&&ACCT=='assistant')call('GET','/team/instructions').then(syncIns).catch(()=>{});if(mt)syncMeet();if(n.length&&V=='team'&&E('tl'))tList()}catch(x){if(x==='Invalid or expired token')logout()}},12000);
setInterval(()=>{const l=E('tl');if(V=='team'&&l&&!l.contains(document.activeElement)&&document.visibilityState=='visible')tList()},20000);
