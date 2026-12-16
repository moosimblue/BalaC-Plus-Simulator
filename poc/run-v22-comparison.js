#!/usr/bin/env node
'use strict';
// v19~v22 원본 HTML의 설정/물리/학습 블록으로 변경 및 재현 결과를 확인한다.
// Node.js 18+; node poc/run-v22-comparison.js [repository-root] [output-dir]
// 신뢰하는 로컬 소스에서만 실행한다. DOM, three.js, 외부 패키지를 사용하지 않는다.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const out=path.resolve(process.argv[3]||__dirname);
const scriptIds=['balaConfig','balaEngine','balaEvaluation','balaLearnCore'];
function load(v){
 const candidates=[path.join(root,'versions',`v${v}.html`),path.join(root,`BalaC-Plus-Simulator-v${v}.html`)];
 if(v===22)candidates.push(path.join(root,'index.html'));
 const file=candidates.find(f=>fs.existsSync(f));if(!file)throw Error('HTML not found: v'+v);
 const html=fs.readFileSync(file,'utf8'),blocks=Object.fromEntries(scriptIds.map(id=>{
  const match=html.match(new RegExp('<script id="'+id+'">([\\s\\S]*?)<\\/script>'));
  if(!match)throw Error('Missing '+id);return [id,match[1]];
 }));
 const ctx=vm.createContext({module:{exports:{}},console});
 vm.runInContext(scriptIds.map(id=>blocks[id]).join('\n'),ctx,{filename:path.basename(file)});
 return {api:ctx.module.exports,ctx,blocks,hash:crypto.createHash('sha256').update(html).digest('hex')};
}
const versions=Object.fromEntries([19,20,21,22].map(v=>[v,load(v)]));
const v19=versions[19].api,v21=versions[21].api,v22=versions[22].api;
const tests=[];function check(name,fn){fn();tests.push(name);}
const same=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
check('v20 독립 스크롤: v19 설정·물리·평가·신경망 블록 유지',()=>{for(const id of scriptIds)assert.equal(versions[19].blocks[id],versions[20].blocks[id]);});
check('v21~v22: v19 물리 엔진 동일',()=>{for(const v of [21,22])assert.equal(versions[19].blocks.balaEngine,versions[v].blocks.balaEngine);});
check('기본 돌출 및 가중치 설정',()=>{
 assert.equal(v22.DEFAULTS.skidMm,15);assert.equal(v19.DEFAULTS.skidMm,40);
 const p=v22.DEFAULT_SCORING.penalties;assert.equal(p.standTime,10);assert.equal(p.settleTime,10);assert.equal(p.energy,5);
 const defaults=JSON.parse(JSON.stringify(v22.DEFAULTS));defaults.skidMm=40;same(defaults,v19.DEFAULTS);
 const prior=vm.runInContext('LEGACY_SCORING',versions[22].ctx);same(prior,v21.DEFAULT_SCORING);
});
const args=[{},'front',12345,20,.05,2];
check('v21 기본 점수는 v19와 동일',()=>same(v21.trial(v21.DEFAULTS,...args),v19.trial(v19.DEFAULTS,...args)));
check('새 가중치의 기존 기록 재채점과 재시험의 점수가 동일',()=>{
 const floor=v22.floorMatrix('fixed',v22.DEFAULTS).train;
 const p={...v22.DEFAULTS,skidMm:40};
 const a=v22.evaluate(p,{},['front'],[12345],20,.05,2,floor,v21.DEFAULT_SCORING);
 const b=v22.evaluate(p,{},['front'],[12345],20,.05,2,floor,v22.DEFAULT_SCORING);
 assert.ok(a.results[0].success);same(v22.rescoreCandidate(a,v22.DEFAULT_SCORING),b);
});
check('성공 시험 가중치 총 40점, 평균/최저 점수, 후보 선택 모드',()=>{
 const cfg=v22.DEFAULT_SCORING;assert.ok(Math.abs(Object.values(v22.penaltyPoints(cfg)).reduce((a,b)=>a+b,0)-40)<1e-9);
 const row={score:90,success:true,standing:true,uprightSuccess:true,steps:1};
 const res=[row,{...row,score:50}];assert.equal(v22.aggregate(res,{...cfg,worstWeight:0}).score,70);assert.equal(v22.aggregate(res,{...cfg,worstWeight:100}).score,50);
 const good={successRate:1,worstFloorRate:1,uprightRate:1,score:60},other={successRate:.95,worstFloorRate:.9,uprightRate:1,score:90};
 assert.ok(v22.rank(good,other,cfg)<0);assert.ok(v22.rank(good,other,{...cfg,method:'weighted',successWeight:0})>0);
});
const seeds=[112345,120264,128183],modes=['front','back'],horizon=20,speedLimit=.05,hold=2;
function evaluate(v,geometry,scoring,seeds){
 const api=versions[v].api,base={...api.DEFAULTS,skidMm:geometry},floors=api.floorMatrix('both',base).validation;
 const result=api.evaluate(base,{},modes,seeds,horizon,speedLimit,hold,floors,...(scoring?[scoring]:[]));
 const byFloor=floors.map(f=>{const rows=result.results.filter(r=>r.floorId===f.id);return {id:f.id,label:f.label,muS:f.muS,muK:f.muK,crr:f.crr,trials:rows.length,successes:rows.filter(r=>r.success).length,standing:rows.filter(r=>r.standing).length,mean:rows.reduce((s,r)=>s+r.score,0)/rows.length,worst:Math.min(...rows.map(r=>r.score))};});
 const compact=r=>({floorId:r.floorId,mode:r.mode,seed:r.seed,initial:r.initial,minPitch:r.minPitch,standing:r.standing,uprightSuccess:r.uprightSuccess,success:r.success,score:r.score,confirmed:r.confirmed,settled:r.settled,tailRms:r.tailRms,dwell:r.dwell,duration:r.duration,reason:r.reason});
 return {version:v,skidMm:geometry,scoring:scoring??v21.DEFAULT_SCORING,params:base,initialFront:new api.BalaSim({...base,startMode:'front'}).naturalAngle,seeds,trials:result.results.length,successes:result.results.filter(r=>r.success).length,successRate:result.successRate,worstFloorRate:result.worstFloorRate,score:result.score,floors:byFloor,results:result.results.map(compact)};
}
const prior=evaluate(19,40,null,seeds),current=evaluate(22,15,v22.DEFAULT_SCORING,seeds),matched=evaluate(22,40,v22.DEFAULT_SCORING,seeds),quick=evaluate(22,15,v22.DEFAULT_SCORING,[12345]);
check('독립 비교의 바닥·방향·시드 수가 동일',()=>{assert.equal(prior.trials,36);assert.equal(current.trials,prior.trials);assert.equal(matched.trials,prior.trials);same(prior.results.map(r=>[r.floorId,r.mode,r.seed]),current.results.map(r=>[r.floorId,r.mode,r.seed]));});
check('40mm 신·구 스코어 비교: 같은 물리 조건의 성공 판정 유지',()=>{same(prior.results.map(r=>[r.success,r.initial,r.minPitch,r.tailRms]),matched.results.map(r=>[r.success,r.initial,r.minPitch,r.tailRms]));});
const doc={schema:1,description:'기존 제어값 고정 비교 — 실제 제품 실측 아님',hashes:Object.fromEntries(Object.entries(versions).map(([v,x])=>['v'+v,x.hash])),tests,criteria:{horizon,speedLimit,hold,modes},currentWeights:v22.DEFAULT_SCORING,points:v22.penaltyPoints(),conditions:{prior,current,matched,quick}};
fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'v22-comparison-results.json'),JSON.stringify(doc,null,2)+'\n');
console.log(JSON.stringify({tests,points:doc.points,conditions:Object.fromEntries(Object.entries(doc.conditions).map(([k,r])=>[k,{skidMm:r.skidMm,initial:r.initialFront,trials:r.trials,successes:r.successes,score:r.score,successRate:r.successRate,floors:r.floors}]))},null,2));
