global.Sim=require('../game/sim.js');require('../game/levels.js');const {act}=Sim;
// cheapest route helper for scripted players
function route(S,kv,start,goal){const L=Sim.LV(S),sn=start.line?{type:'pole',x:start.x,y:start.y,w:1,h:1,kv}:Sim.node(S,start.id),gn=Sim.node(S,goal.id),D=[[1,0],[-1,0],[0,1],[0,-1]],done={},prev={},Q=[];
 for(let x=0;x<L.w;x++)for(let y=0;y<L.h;y++)if(Sim.touches(sn,x,y))D.forEach((d,i)=>{if(Sim.covers(sn,x-d[0],y-d[1])&&!Sim.faceError(S,sn,kv,x,y))Q.push([0,x,y,i,null]);});
 while(Q.length){Q.sort((a,b)=>a[0]-b[0]);const[c,x,y,d,p]=Q.shift(),k=x+','+y+','+d;if(done[k]||!Sim.inMap(L,x,y))continue;const g=Sim.covers(gn,x,y),n=Sim.nodeAt(S,x,y),ls=Sim.linesAt(S,x,y);if(!g&&n)continue;let only=-1,ex=0;
  if(!g&&ls.length){if(ls.length>1)continue;const f=Sim.full(ls[0]),j=f.findIndex(q=>q[0]===x&&q[1]===y),A=f[j-1],B=f[j+1];if(!(A[0]===B[0]||A[1]===B[1])||(A[1]===B[1])===(d<2))continue;only=d;ex=1500;if(!p)continue;}
  if(g&&p){const q=p.split(',').map(Number);if(Sim.faceError(S,gn,kv,q[0],q[1]))continue;}done[k]=1;prev[k]=p;if(g){const r=[];let q=k;while(q){r.unshift(q.split(',').slice(0,2).map(Number));q=prev[q];}return r;}
  D.forEach((e,i)=>{if(only>=0&&i!==only)return;if((i^1)===d)return;Q.push([c+Sim.LAND[L.terrain(x,y)]+ex,x+e[0],y+e[1],i,k]);});}return [];}
const N=(S,s)=>s==='P'?S.nodes[0]:s==='sub'?S.nodes.find(n=>n.type==='sub'):Sim.named(S,s);
const go=(a,b,kv=12)=>S=>{if(!N(S,a)||!N(S,b))return 'Wait';const s={id:N(S,a)?.id},r=route(S,kv,s,{id:N(S,b).id});return r.length?act.line(S,kv,s,r):'no route '+a+' '+b;};
const wire=(a,b)=>S=>{const l=S.lines.find(l=>Sim.lineName(S,l)===a+' to '+b);return l?act.wire(S,l):'no line '+a+b;};
function play(id,seed,plan,verbose){const S=Sim.fresh(id,seed);let q=plan.map(p=>[...p]),n=0;
 while(!S.over&&n++<4000){if(S.morning){for(let i=0;i<q.length;){if(q[i][0]>Sim.day(S)){i++;continue;}const e=q[i][1](S);if(!e){q.splice(i,1);continue;}if(e!=='Not enough money'&&!/Wait|crew/.test(e)){console.log('ERR',id,Sim.day(S),e);q.splice(i,1);continue;}break;}S.stop=[];act.begin(S);}
  Sim.step(S);if(S.stop&&S.stop.length){for(const s of S.stop)if(s.kind==='fault'||s.kind==='burn'){act.repair(S,Sim.line(S,s.ref),'first');}S.stop=[];}}
 if(verbose)for(const r of S.reports)console.log('  d'+r.day,'income',Math.round(r.income),'dark h',r.dark.toFixed(1),'mood',r.after.toFixed(0),'peak',(r.peak*100).toFixed(0)+'%',r.peakLine,'faults',r.faults);
 return S;}
module.exports={route,go,wire,play,N,act};
if(require.main===module){
 const G=[[1,go('The Quad','Toomer’s Corner')],[2,go('P','Magnolia Avenue')],[3,go('P','Samford Avenue')],[4,go('Magnolia Avenue','Gay Street')],[4,go('Gay Street','Opelika Road')],[5,go('P','Dean Road')],[6,go('Samford Avenue','Chewacla')],[7,go('Dean Road','Moores Mill')],[7,S=>act.hire(S)]];
 const chain=[[1,go('The Quad','Toomer’s Corner')],[2,go('The Quad','Magnolia Avenue')],[3,go('The Quad','Samford Avenue')],[4,go('Magnolia Avenue','Gay Street')],[5,go('Gay Street','Opelika Road')],[6,go('Toomer’s Corner','Dean Road')],[7,go('Samford Avenue','Chewacla')],[8,go('Chewacla','Moores Mill')]];
 const three=[[1,go('The Quad','Toomer’s Corner')],[2,go('P','Magnolia Avenue')],[3,go('P','Samford Avenue')],[4,go('Magnolia Avenue','Gay Street')],[5,go('Gay Street','Opelika Road')],[6,go('Toomer’s Corner','Dean Road')],[7,go('Samford Avenue','Chewacla')],[8,go('Chewacla','Moores Mill')]];
 for(const [n,p] of [['four trunks',G],['three trunks',three],['one chain',chain],['nothing',[]]]){console.log('==',n);const R=[];for(let s=1;s<=30;s++)R.push(play('auburn',s*7919,p,s===1));const w=R.filter(S=>S.over.win);console.log('wins',w.length+'/30','taken',R.filter(S=>S.over.taken).length,'mood',Math.round(R.reduce((a,S)=>a+S.over.mood,0)/30),'stars',R.map(S=>S.over.stars||0).join(''),'money',Math.round(R.reduce((a,S)=>a+S.money,0)/30));}
}
