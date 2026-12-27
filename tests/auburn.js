// usage: node aub.js <gamedir>; scripted beginners on city 1
const G=process.argv[2];global.Sim=require(G+'/sim.js');require(G+'/levels.js');
const M=require('module'),o=M._resolveFilename;M._resolveFilename=function(r,...a){return o.call(this,r.startsWith('../game/')?G+r.slice(7):r,...a)};
const {route,act}=require('./plan.js');
const users=S=>S.nodes.filter(Sim.isUser).sort((a,b)=>a.day-b.day),has=(S,n)=>S.lines.some(l=>l.a===n.id||l.b===n.id);
function add(S,f,t){const s={id:f.id},r=route(S,12,s,{id:t.id});return r.length?act.line(S,12,s,r):'no';}
function near(S,n,plantOk=true){let b=null;for(const f of S.nodes)if(f!==n&&(f.type==='plant'?plantOk:Sim.isUser(f)&&has(S,f))){const r=route(S,12,{id:f.id},{id:n.id});if(r.length&&(!b||r.length<b.l))b={l:r.length,f};}return b.f;}
const P={
 'plan ahead, straight from plant':{lead:1,from:(S)=>S.nodes[0]},
 'same day, straight from plant':{lead:0,from:(S)=>S.nodes[0]},
 'day late, straight from plant':{lead:-1,from:(S)=>S.nodes[0]},
 'plan ahead, nearest thing':{lead:1,from:(S,n)=>near(S,n)},
 'same day, nearest thing':{lead:0,from:(S,n)=>near(S,n)},
 'same day, nearest, slow repairs':{lead:0,from:(S,n)=>near(S,n),slow:1},
 'same day, nearest, adds relief line':{lead:0,from:(S,n)=>near(S,n),relief:1},
 'plan ahead, one long chain':{lead:1,from:(S,n)=>{const u=users(S).filter(q=>has(S,q)&&q!==n);return u[u.length-1]}},
 'does nothing':{lead:-99}};
for(const [k,p] of Object.entries(P)){const R=[];for(let s=1;s<=100;s++){const S=Sim.fresh('auburn',s*7919);
 while(!S.over){if(S.morning){for(const l of S.lines)if(l.broken&&!Sim.job(S,l.id,'repair'))act.repair(S,l,'first');
   for(const n of users(S))if(!has(S,n)&&n.day<=Sim.day(S)+p.lead)add(S,p.from(S,n),n);
   if(p.relief&&!S.jobs.length&&S.last&&S.last.peak>.85){const w=users(S).filter(n=>Sim.isOpen(S,n)&&!S.lines.some(l=>[l.a,l.b].includes(S.nodes[0].id)&&[l.a,l.b].includes(n.id)));const t=w[w.length-1];if(t)add(S,S.nodes[0],t);}
   act.begin(S);}
  Sim.step(S);for(const e of S.stop||[])if(!p.slow&&(e.kind==='fault'||e.kind==='burn'))act.repair(S,Sim.line(S,e.ref),'first');S.stop=[];}
 R.push(S);}
 const st=[0,1,2,3].map(i=>R.filter(S=>(S.over.stars||0)===i).length);
 console.log(k.padEnd(36),'wins',R.filter(S=>S.over.win).length,'taken',R.filter(S=>S.over.taken).length,'stars0-3',st.join('/'),'mood',Math.round(R.reduce((a,S)=>a+S.over.mood,0)/100),'dark h',Math.round(R.reduce((a,S)=>a+S.reports.reduce((x,r)=>x+r.dark,0),0)/100),'money',Math.round(R.reduce((a,S)=>a+S.money,0)/100),'min$',Math.round(Math.min(...R.map(S=>S.money))));}
