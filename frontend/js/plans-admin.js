// ============================================================
// AssistGo — fixed full file
// API: https://assistgo.onrender.com
// ============================================================

// API base (Render). Set to '' to force demo/offline mode.
// ============================================================
// AssistGo — fixed full file
// API: https://assistgo.onrender.com
// ============================================================

const API_BASE = API.replace(/\/+$/, '');

const TIERS={demo:{n:'Demo',f:['dash','cal','tk','nt','doc','docpro','calls','web','meet','rec','ai','plans']},free:{n:'Free',f:['dash','cal','tk','nt','doc','plans'],lim:{ev:5,tk:10,nt:10}},business:{n:'Business',f:['dash','cal','tk','nt','doc','docpro','calls','web','meet','plans']},full:{n:'Full Access',f:['dash','cal','tk','nt','doc','docpro','calls','web','meet','rec','ai','plans']}};
const can=v=>v=='legal'?true:v=='admin'?ROLE!='member':v=='team'?(TIER=='demo'||TEAMOK||ACCT!='boss'):v=='room'?TEAMOK:ROLE=='admin'||(TIERS[TIER]||TIERS.free).f.includes(v);
const NEED={calls:'Business',web:'Business',meet:'Business',docpro:'Business',rec:'Full Access',ai:'Full Access'};
function lockV(v){if(v=='admin')return '<h2>Admin only</h2><div class=card>You do not have access to this area.</div>';const m=NEED[v]||'Business';return `<h2>${m} feature</h2><div class=card>${IC('lock')} This is not in your ${TIERS[TIER].n} plan. Upgrade to ${m} to unlock it.<div class=row style="margin-top:10px"><button class=b onclick="go('plans')">See plans</button></div></div>`}
function need(){toast('Sign-off, attachments and sending need the Business plan');go('plans')}
function lim(k){const L=(TIERS[TIER].lim||{})[k];if(L&&S[k].length>=L){toast('Free plan limit reached ('+L+'). Upgrade for unlimited.');go('plans');return 1}return 0}

async function call(m,path,b){
  const r=await fetch(API_BASE+path,{method:m,headers:{'content-type':'application/json',Authorization:'Bearer '+TOK},body:b?JSON.stringify(b):undefined});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw (typeof d.detail=='string'?d.detail:'Request failed');
  return d;
}

// Safely decode email from a demo.* token (no throw on real JWTs)
function demoEmail(tok){if(!tok||!tok.startsWith('demo.'))return '';try{return atob(tok.slice(5))}catch(e){return ''}}

let MYEM='';
async function refreshMe(){try{const d=await call('GET','/me');ROLE=d.role;TIER=d.tier;MYEM=d.email;TEAMOK=!!d.team;ACCT=d.acct||'solo';MEID=d.id;try{sessionStorage.setItem('agr',ROLE);sessionStorage.setItem('agp',TIER);sessionStorage.setItem('agc',ACCT);sessionStorage.setItem('agtm',TEAMOK?'1':'0')}catch(e){}R()}catch(e){if(e==='Invalid or expired token')logout()}}
if(API)fetch(API_BASE+'/billing/prices').then(r=>r.json()).then(d=>{NGN_RATE=d.rate}).catch(()=>{});
function startDemo(){const t=Date.now(),h=3600000;S.ev=[{id:1,t:'Board review',w:'Finance team',at:t+3*h},{id:2,t:'Call with supplier',w:'Chidi',at:t+28*h}];S.tk=[{id:1,t:'Send signed contract',at:t+2*h},{id:2,t:'Book travel to Lagos',at:t+26*h}];S.nt=[{id:1,t:'Boss prefers meetings after 10am.',at:t}];S.cl=[];sess('demo.guest','Guest','member','demo')}
function exitTo(x){logout();pg(x)}
const PL=[{id:'demo',n:'Demo',p:0,d:'Try everything first',f:['Every feature open','Sample data included','No sign-up needed','Nothing is saved or sent'],c:'Try the demo'},{id:'free',n:'Free',p:0,d:'Core desk tools',f:['Calendar: 5 events','Tasks with alerts: 10','Notes: 10','Basic document editor'],c:'Start free'},{id:'business',n:'Business',p:12.99,d:'For working assistants',f:['Unlimited calendar, tasks and notes','Call recording and transcripts','Document sign-off, attachments and send','Work browser and Meet chat','Team: boss and assistant messages, instructions, approvals and meetings'],c:'Choose Business'},{id:'full',n:'Full Access',p:24.99,d:'The complete desk',f:['Everything in Business','Screen recorder','AI assistant with one key','No limits'],c:'Choose Full Access',hot:1}];
const money=p=>CUR=='NGN'?'≈ ₦'+(Math.round(p*NGN_RATE/100)*100).toLocaleString():'£'+p.toFixed(2);
const rr=()=>TOK?R():pubR();
function cards(inApp){return `<div class=row><button class="${CUR=='GBP'?'b':''}" onclick="CUR='GBP';rr()">£ GBP</button><button class="${CUR=='NGN'?'b':''}" onclick="CUR='NGN';rr()">₦ NGN</button></div><div class=pgrid>${PL.filter(x=>!(inApp&&x.id=='demo')).map(x=>{const cur=inApp&&x.id==TIER;return `<div class="pc ${x.hot?'hot':''} ${cur?'cur':''}"><h3>${x.n}</h3><div class=pr>${x.p?money(x.p):'£0'}<small>${x.p?' /month':''}</small></div><span class=mut>${x.d}</span><ul>${x.f.map(f=>`<li>${IC('check')}${f}</li>`).join('')}</ul><button class="b" ${cur?'disabled':''} onclick="pick('${x.id}')">${cur?'Current plan':x.c}</button></div>`}).join('')}</div>`}
const pricing=()=>`<section class=pricing id=pricing><div class=in><h2 class=t2>Pick the plan that fits your desk</h2><p class=mut>Pay monthly in pounds or the Naira equivalent. Secure checkout by Flutterwave.</p>${cards(0)}</div></section>`;
VW.plans=()=>`<h2>Plans</h2><p class=mut>You are on <b>${TIERS[TIER].n}</b>. Payments are handled by Flutterwave.${API?'':' Demo mode: upgrades are simulated without payment.'}</p>${cards(1)}`;
function pick(id){if(id=='demo')return startDemo();if(!TOK)return pg('signup');if(id=='free')return;buy(id)}

async function buy(id){
  if(TIER=='demo'){toast('Create an account to subscribe');return exitTo('signup')}
  if(API){
    try{const d=await call('POST','/billing/checkout',{tier:id,currency:CUR});window.open(d.link,'_blank')}
    catch(x){toast(x)}
    return;
  }
  const em=demoEmail(TOK),U=ls('agusers');
  if(U[em]){U[em].tier=id;sv('agusers',U)}
  TIER=id;
  try{sessionStorage.setItem('agp',id)}catch(e){}
  toast('Demo mode: plan switched without payment');
  R();
}

const mAdm=()=>API?MYEM:demoEmail(TOK);
VW.admin=()=>`<h2>Admin console</h2><div class=g id=ast></div><div class=card style="overflow:auto"><table class=tb id=at><tr><td>Loading…</td></tr></table></div><p class=mut>${ROLE=='admin'?'Admins can change roles and plans, suspend or delete members.':'Managers can view members. Only admins can change them.'}</p>`;

AF.admin=async()=>{
  let U;
  try{
    U=API?await call('GET','/admin/users'):Object.entries(ls('agusers')).map(([e,u])=>({id:e,email:e,name:u.name,role:u.role||'member',tier:u.tier||'free',suspended:u.sus?1:0}))
  }catch(x){return toast(x)}
  M.au=U;
  const ed=ROLE=='admin',me=mAdm(),ct=t=>U.filter(u=>u.tier==t).length;
  E('ast').innerHTML=[['Members',U.length],['Business',ct('business')],['Full Access',ct('full')],['Suspended',U.filter(u=>u.suspended).length]].map(x=>`<div class=card><div class=big>${x[1]}</div>${x[0]}</div>`).join('');
  const sel=(i,k,opts,v,dis)=>`<select ${dis?'disabled':''} onchange="aSet(${i},{${k}:this.value})">${opts.map(o=>`<option ${o==v?'selected':''}>${o}</option>`).join('')}</select>`;
  E('at').innerHTML='<tr><th>Member</th><th>Role</th><th>Plan</th><th></th></tr>'+(U.map((u,i)=>{const self=u.email==me;return `<tr><td>${esc(u.name)}<div class=mut>${esc(u.email)}</div></td><td>${sel(i,'role',['member','manager','admin'],u.role,!ed||self)}</td><td>${sel(i,'tier',['free','business','full'],u.tier,!ed)}</td><td>${ed&&!self?`<button onclick="aSet(${i},{suspended:${!u.suspended}})">${u.suspended?'Restore':'Suspend'}</button> <button class=rd onclick="aDel(${i},this)">Delete</button>`:''}</td></tr>`}).join('')||'<tr><td>No members yet.</td></tr>');
};

async function aSet(i,b){const u=M.au[i];try{if(API)await call('PATCH','/admin/users/'+u.id,b);else{const L=ls('agusers');if(L[u.id]){if(b.role)L[u.id].role=b.role;if(b.tier)L[u.id].tier=b.tier;if('suspended' in b)L[u.id].sus=b.suspended;sv('agusers',L)}}AF.admin()}catch(x){toast(x)}}

async function aDel(i,btn){if(!btn.dataset.s){btn.dataset.s=1;btn.textContent='Confirm';return}const u=M.au[i];try{if(API)await call('DELETE','/admin/users/'+u.id);else{const L=ls('agusers');delete L[u.id];sv('agusers',L)}AF.admin()}catch(x){toast(x)}}

const alogin=()=>shell('Admin console','Manage members, roles and plans.',`<form class=fm onsubmit="doLogin(event)"><h3>Admin sign in</h3>${fl('le','Email','email','autocomplete=email')}${fl('lp','Password','password','autocomplete=current-password')}<button class=b>Sign in</button><div class=lk><a onclick="pg('asignup')">Create admin account</a><a onclick="pg('login')">Member sign in</a></div><p class=mut>Same 5-try lock applies.</p></form>`);
const asignup=()=>shell('Set up an admin','Admin accounts need an invite code.',`<form class=fm onsubmit="doAdminSignup(event)"><h3>Create admin account</h3>${fl('sn','Full name','text','autocomplete=name')}${fl('se','Email','email','autocomplete=email')}${fl('sp','Password','password','autocomplete=new-password')}${fl('sc','Confirm password','password','autocomplete=new-password')}${fl('ac','Admin invite code','password')}<button class=b>Create admin</button><div class=lk><a onclick="pg('alogin')">Admin sign in</a></div>${API?'':'<p class=mut>Demo mode invite code: ASSISTGO-ADMIN. In production the code is set on the server.</p>'}</form>`);

async function doAdminSignup(e){
  e.preventDefault();
  const n=E('sn').value.trim(),em=E('se').value.trim().toLowerCase(),p=E('sp').value,c=E('ac').value;
  if(p!==E('sc').value)return msg('Passwords do not match');
  if(!PWR.test(p))return msg(PWM);
  try{
    if(API){
      await post('/auth/register-admin',{name:n,email:em,password:p,code:c});
      const d=await post('/auth/login',{email:em,password:p});
      sess(d.access_token,n,d.role,d.tier);
    }else{
      if(c!=='ASSISTGO-ADMIN')return msg('Invalid admin invite code');
      const U=ls('agusers');
      if(U[em])return msg('An account with this email already exists');
      const s=crypto.getRandomValues(new Uint8Array(8)).join('');
      U[em]={name:n,s,h:await hp(p,s),role:'admin',tier:'full'};
      sv('agusers',U);
      sess('demo.'+btoa(em),n,'admin','full');
    }
  }catch(x){msg(x)}
}

if(location.hash=='#billing-ok'&&TOK){toast('Payment received. Your plan is updating.');if(API)refreshMe()}

const qa=()=>`<div class="qa corn"><b>Quick actions</b><div class=row>${[['cal','cal','New event'],['tk','clock','Add task'],['nt','note','Post note'],['calls','phone','Start a call'],['doc','doc','Open a document']].map(a=>`<button onclick="go('${a[0]}')">${IC(a[1])} ${a[2]}</button>`).join('')}</div></div>`;

const gs=()=>{
  const L=[[S.ev.length,'Add your first event','cal'],[S.tk.length,'Set a timed task','tk'],[S.nt.length,'Post a note','nt'],[S.cl.length,'Make a call','calls'],[TIER=='free'||TIER=='demo'?0:1,'Choose a plan for calls and sign-off','plans']];
  return `<h3>Getting started</h3><div class="gs plant"><div class=gsi>${L.map(l=>`<a onclick="go('${l[2]}')" class="${l[0]?'ok':''}">${IC(l[0]?'check':'clock')} ${l[1]}</a>`).join('')}</div></div><div class=tips><div class=card><b>Speak, do not type</b><br><span class=mut>Tap the microphone on Notes or Tasks to dictate.</span></div><div class=card><b>Timely alerts</b><br><span class=mut>Events alert 10 minutes before. Tasks alert when due.</span></div><div class=card><b>Sign off fast</b><br><span class=mut>In Documents, type a name and press Sign off, then Send.</span></div></div>`;
};

VW.legal=()=>{const d=T[tab];return `<h2>${d[0]}</h2><div class=tabs>${Object.keys(T).map(k=>`<button class="${k==tab?'on':''}" onclick="leg('${k}')">${T[k][0]}</button>`).join('')}</div>${d[1].map(x=>`<h3>${x[0]}</h3><p>${x[1]}</p>`).join('')}`};
function leg(t){tab=t;V='legal';R()}

const legalBar=()=>`<div class=lb><b>Terms and policies</b><a onclick="leg('terms')">Terms of Service</a><a onclick="leg('privacy')">Privacy Policy</a><a onclick="leg('security')">Security</a><span>© 2026 AssistGo</span></div>`;
