const E=id=>document.getElementById(id);
let S={ev:[],tk:[],nt:[],cl:[],ch:[{w:'Boss',t:'Welcome to the AssistGo room.'}],key:'',auto:true,doc:'',th:''};
try{Object.assign(S,JSON.parse(localStorage.getItem('ag')||'{}'))}catch(e){}
const save=()=>{if(TIER=='demo')return;try{localStorage.setItem('ag',JSON.stringify(S))}catch(e){}};
let V='dash',M={cm:new Date(),aud:{},att:[],recs:[],ai:[{w:'AssistGo',t:'Hi. Try: "meeting with Ade tomorrow 3pm", "task send invoice 5pm", or "note call back Chidi". Connect a key above for full AI.'}]};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt=d=>new Date(d).toLocaleString([],{dateStyle:'medium',timeStyle:'short'});
const dz=d=>new Date(d).toDateString();
function beep(){try{const a=new AudioContext(),o=a.createOscillator();o.connect(a.destination);o.frequency.value=880;o.start();o.stop(a.currentTime+.25)}catch(e){}}
function toast(m){const t=document.createElement('div');t.className='toast';t.textContent=m;E('toasts').append(t);setTimeout(()=>t.remove(),7000);try{if(Notification.permission==='granted')new Notification('AssistGo',{body:m})}catch(e){}beep()}
try{Notification.requestPermission()}catch(e){}
function dictate(btn,cb){const R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R)return toast('Voice to text is not supported in this browser');
if(btn._r){btn._r.stop();return}const r=new R();r.continuous=true;r.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal)cb(e.results[i][0].transcript+' ')};r.onend=()=>{btn._r=null;btn.classList.remove('rec')};btn._r=r;btn.classList.add('rec');try{r.start()}catch(e){}}
setInterval(()=>{const n=Date.now();let c=0;S.tk.forEach(x=>{if(!x.done&&!x.f&&x.at<=n){x.f=1;c=1;toast('Task due: '+x.t)}});S.ev.forEach(x=>{if(!x.f&&x.at-600000<=n){x.f=1;c=1;toast('Starting soon: '+x.t+' at '+new Date(x.at).toLocaleTimeString([],{timeStyle:'short'}))}});if(c){save();if(['dash','tk','cal'].includes(V))R()}},15000);
