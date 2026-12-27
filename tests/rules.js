global.Sim=require('../game/sim.js');require('../game/levels.js');const {act}=Sim,A=require('assert');
const run=(S,h)=>{if(S.morning)act.begin(S);for(let i=0;i<h*10;i++){if(S.morning)act.begin(S);Sim.step(S);}};
// open end: stops on open ground, carries nothing, then is finished and becomes one line
let S=Sim.fresh('wire',1),P=S.nodes[0],W=Sim.named(S,'Wire Road');S.crews=2;
A.equal(act.line(S,12,{id:P.id},[[4,5],[5,5],[6,5]]),'');let E=S.nodes.find(n=>n.loose);A(E);run(S,10);A.equal(S.lines[0].p,0);A.equal(S.now.lit,0);
A.equal(act.line(S,12,{id:E.id},[[7,5],[8,5],[9,5],[9,4],[10,4]]),'');run(S,12);A.equal(S.lines.length,1);A(!S.nodes.some(n=>n.type==='pole'));A.equal(S.lines[0].path.length,7);A(S.now.lit>=1);
// backwards: from the homes to nowhere, then plant to the open end
S=Sim.fresh('wire',1);S.crews=2;P=S.nodes[0];W=Sim.named(S,'Wire Road');A.equal(act.line(S,12,{id:W.id},[[9,4],[8,4],[7,4]]),'');E=S.nodes.find(n=>n.loose);A.equal(act.line(S,12,{id:P.id},[[4,4],[5,4],[6,4],[7,4]]),'');run(S,14);A.equal(S.lines.length,1);A.equal(S.lines[0].path.length,6);A(S.now.lit===1);
for(let i=1,f=Sim.full(S.lines[0]);i<f.length;i++)A.equal(Math.abs(f[i][0]-f[i-1][0])+Math.abs(f[i][1]-f[i-1][1]),1);
// open end next to the homes: join for free
S=Sim.fresh('wire',1);P=S.nodes[0];W=Sim.named(S,'Wire Road');act.line(S,12,{id:P.id},[[4,4],[5,4],[6,4],[7,4],[8,4],[9,4]]);E=S.nodes.find(n=>n.loose);let m=S.money;A.equal(act.line(S,12,{id:E.id},[[10,4]]),'');A.equal(S.money,m);A.equal(S.lines.length,1);run(S,12);A.equal(S.now.lit,1);
// removing half leaves a tidy map
S=Sim.fresh('wire',1);P=S.nodes[0];act.line(S,12,{id:P.id},[[4,5],[5,5],[6,5]]);act.remove(S,S.lines[0]);A.equal(S.nodes.length,3);A.equal(S.money,30000);
// three lines at an open end make it a real split
S=Sim.fresh('wire',1);S.money=1e6;P=S.nodes[0];act.line(S,12,{id:P.id},[[4,5],[5,5],[6,5]]);E=S.nodes.find(n=>n.loose);act.line(S,12,{id:E.id},[[7,5],[8,5]]);act.line(S,12,{id:E.id},[[6,6],[6,7]]);A(!E.loose);
// river stop is refused
A(/water/.test(Sim.check(S,12,{id:P.id},[[2,7],[2,8],[2,9],[2,10]]).err));
// substation sides
S=Sim.fresh('mobile',1);S.money=1e6;S.crews=5;P=S.nodes[0];const r=(y,a,b)=>{const o=[];for(let x=a;a<=b?x<=b:x>=b;x+=a<=b?1:-1)o.push([x,y]);return o;};
act.sub(S,14,8);let n=S.nodes.find(n=>n.type==='sub');A.equal(n.side,2);
A.equal(Sim.check(S,69,{id:P.id},r(8,4,14)).err,'');A(/HV side/.test(Sim.check(S,12,{id:P.id},r(8,4,14)).err));A(/blue/.test(Sim.check(S,69,{id:n.id},r(8,16,17)).err));
A.equal(act.line(S,69,{id:P.id},r(8,4,14)),'');A.equal(act.line(S,69,{id:P.id},r(9,4,14)),'');A.equal(act.line(S,12,{id:n.id},r(8,16,18)),'');A(/already|Lines|cross|connects/.test(Sim.check(S,12,{id:n.id},[[16,8],[16,7],[17,7]]).err));
// line first, substation afterwards at its open end
S=Sim.fresh('mobile',1);S.money=1e6;P=S.nodes[0];act.line(S,69,{id:P.id},r(8,4,13));A.equal(act.sub(S,14,8),'');A(!S.nodes.some(n=>n.loose));A.equal(S.lines[0].b,S.nodes.find(n=>n.type==='sub').id);A.equal(S.lines[0].path.length,10);
console.log('rules ok');
