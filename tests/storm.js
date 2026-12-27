// scripted players for the hurricane
const {act,route}=require('./plan.js');const NS=+process.argv[2]||40;
const ph=(S,l)=>{ // people hanging from this line
 const c=JSON.parse(JSON.stringify({level:S.level,k:S.k,nodes:S.nodes,lines:S.lines,flat:true}));Sim.solve(c);const a=c.nodes.filter(n=>n.load>0).map(n=>n.id);const q=c.lines.find(q=>q.id===l.id);q.broken=true;Sim.solve(c);return c.nodes.filter(n=>a.includes(n.id)&&!(n.load>0)).reduce((s,n)=>s+Sim.people(n)*(n.type==='hospital'?3:1),0);};
function link(S,a,b){const s={id:Sim.named(S,a).id},p=route(S,12,s,{id:Sim.named(S,b).id});return p.length?act.line(S,12,s,p):'no';}
function order(S,how){ // greedy: best people per hour over single fixes and chains
 const B=Sim.broken(S);for(const o of B)if(!S.jobs.some(j=>j.ref===o.id&&(j.kind==='repair'||j.kind==='dry'))){const e=o.flood?act.dry(S,o,'last'):act.repair(S,o,'last');if(e&&e!=='Not enough money')console.log(e);}
 const R=S.jobs.filter(j=>j.kind==='repair'||j.kind==='dry'),rest=S.jobs.filter(j=>!R.includes(j));
 if(how==='bad'){S.jobs=[...R.sort((a,b)=>b.left-a.left),...rest];return;}
 if(how==='smart'){const out=[];let left=[...R];const val=js=>{const c={...S,jobs:js};const r=Sim.restore(c);return js.reduce((s,j)=>s+(r[j.ref]||[]).reduce((q,i)=>{const n=Sim.node(S,i);return q+Sim.people(n)*(n.type==='hospital'?5:1);},0),0);};let base=0;
  while(left.length){let best=null;const try1=js=>{const v=val([...out,...js])-base,t=js.reduce((s,j)=>s+j.left,0);if(!best||v/t>best.r)best={r:v/t,js,v};};for(const a of left){try1([a]);for(const b of left)if(b!==a){try1([a,b]);}}if(best.v<=0)best={js:[left[0]],v:0};out.push(...best.js);left=left.filter(j=>!best.js.includes(j));base+=best.v;}S.jobs=[...out,...rest];}}
function play(seed,o,v){const S=Sim.fresh('hurricane',seed);let n=0,peak=0;
 while(!S.over&&n++<4000){if(S.morning){const d=Sim.day(S),P=Sim.phase(S);
   if(d>=2&&o.shelter!==0&&!S.lines.some(l=>l.b===Sim.named(S,'Storm shelter').id||l.a===Sim.named(S,'Storm shelter').id))link(S,'Robertsdale','Storm shelter');
   if(P==='before'){if(o.wall&&d>=2&&Sim.floodRisk(S,S.nodes[2])>0.3)act.wall(S,S.nodes[2]);if(o.fuel&&d>=2)for(let i=0;i<o.fuel;i++)act.tank(S,S.nodes.find(n=>n.type==='hospital'));
     if(o.tie&&d===2)link(S,'Spring Hill','University Hospital');
     if(o.hard){const q=S.lines.filter(l=>l.kv===12&&l.ready&&!l.hard&&!l.bury&&!Sim.job(S,l.id,'hard')).map(l=>({l,v:o.hard==='rand'?Math.random():(Sim.lineRisk(S,l)-Sim.lineRisk(S,l,{hard:1}))*ph(S,l)/act.hardCost(l)})).sort((a,b)=>b.v-a.v);for(const x of q){const keep=(o.aid||0)*6000*(d>1?1:0);if(S.jobs.reduce((s,j)=>s+j.left,0)>S.crews*(24*(4-d)+8))break;if(S.money-act.hardCost(x.l)>keep)act.toughen(S,x.l,'hard');}}
     if(d===4&&o.aid)for(let i=0;i<o.aid;i++)act.aid(S);}
   if(P==='after')order(S,o.order);
   S.stop=[];act.begin(S);}
  Sim.step(S);const st=S.stop||[];S.stop=[];if(st.some(s=>s.kind==='after')){peak=Sim.broken(S).length;S.dk=S.hur.outAt.length;order(S,o.order);}else if(st.some(s=>s.kind==='fault'||s.kind==='burn'))order(S,o.order);}
 S.pk=peak;if(v){for(const r of S.reports)console.log(r.day,'inc',Math.round(r.income),'dark',r.dark.toFixed(0),'mood',r.after.toFixed(0),'faults',r.faults);console.log(S.over,'eye',S.hur.x,'broken',peak,'money',S.money);}return S;}
module.exports={play,order,link,ph};
const sets={'bury smart':{hard:1,bury:1,wall:1,fuel:1,order:'smart'},'fuel, wall, aid 3':{wall:1,fuel:1,aid:3,order:'smart'},'fuel,wall,hard,badorder':{hard:1,wall:1,fuel:1,order:'bad'},'nothing, bad order':{order:'bad'},'nothing, list order':{},'nothing, smart order':{order:'smart'},'aid only':{aid:4,order:'smart'},'harden random':{hard:'rand',order:'smart'},'harden smart':{hard:1,order:'smart'},'harden, wall, fuel':{hard:1,wall:1,fuel:1,order:'smart'},'all + aid 2':{hard:1,wall:1,fuel:1,aid:2,order:'smart'},'all + aid, bad order':{hard:1,wall:1,fuel:1,aid:2,order:'bad'},'all, tie, aid 1':{hard:1,wall:1,tie:1,aid:1,order:'smart'}};
if(require.main===module){if(process.argv[3]){play(+process.argv[3]*7919,sets[process.argv[4]],1);process.exit();}
for(const[n,o]of Object.entries(sets)){const c=[0,0,0,0],R=[];for(let s=1;s<=NS;s++){const S=play(s*7919,o);c[S.over.stars||0]++;R.push(S);}const av=f=>(R.reduce((a,S)=>a+f(S),0)/NS).toFixed(1);console.log(n.padEnd(24),c.join('/'),'mood',av(S=>S.over.mood),'broken',av(S=>S.pk||0),'dark',av(S=>S.dk||0),'pph',av(S=>S.hur.out/40000),'hosp',R.filter(S=>S.over.hospital).length,'taken',R.filter(S=>S.over.taken).length,'money',av(S=>S.money/1000));}}
