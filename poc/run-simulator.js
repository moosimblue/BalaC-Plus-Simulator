#!/usr/bin/env node
'use strict';
/**
 * 원본 HTML 엔진의 비렌더링 재현 시험. DOM/three.js/UI를 실행하지 않는다.
 * v6의 기존 runRecoveryTrial 및 v19의 실제 엔진/평가/MLP를 읽어 테스트한다.
 * Node 18+; node poc/run-simulator.js [repository-root] [output-dir]
 * HTML 스크립트를 실행하므로 신뢰하는 로컬 프로젝트 파일만 입력할 것.
 */
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const out=path.resolve(process.argv[3]||__dirname);
function locate(v){
 const candidates=[path.join(root,'versions',`v${v}.html`),path.join(root,`BalaC-Plus-Simulator-v${v}.html`)];
 if(v===19)candidates.push(path.join(root,'index.html'));
 const f=candidates.find(p=>fs.existsSync(p));if(!f)throw Error('Missing v'+v+' HTML');
 return f;
}
function load(v){
 const f=locate(v),html=fs.readFileSync(f,'utf8');
 let src;
 if(v>=15){
  src=['balaConfig','balaEngine','balaEvaluation','balaLearnCore'].map(id=>{
   const m=html.match(new RegExp('<script id="'+id+'">([\\s\\S]*?)<\\/script>'));if(!m)throw Error(id);return m[1];
  }).join('\n');
 }else{
  // v6 has a CommonJS export before any UI code.
  const start=html.indexOf("'use strict';"),stop=html.indexOf('module.exports={BalaSim');
  if(start<0||stop<0)throw Error('Legacy engine not found');
  src=html.slice(start,html.indexOf(';',stop)+1);
 }
 const context=vm.createContext({module:{exports:{}},console});
 vm.runInContext(src,context,{filename:path.basename(f)});
 return {api:context.module.exports,ctx:context,hash:crypto.createHash('sha256').update(html).digest('hex')};
}
const old=load(6),fresh=load(19),{BalaSim,BalaStepSession,DEFAULTS,DT,TS,DEG,R,G,trial,evaluate,floorMatrix,MLP,keysFor,toVector,rank}=fresh.api;
const tests=[];
function check(name,fn){fn();tests.push(name);}
check('물리 5틱 = MPU 표본 1개 추가',()=>{const s=new BalaStepSession({startMode:'upright'}),b=s.state(),a=s.stepControl();assert.equal(a.ticks-b.ticks,5);assert.equal(a.samples-b.samples,1);assert.equal(a.t-b.t,TS)});
check('시드 동일 시 궤적 재현',()=>{const a=new BalaStepSession(),b=new BalaStepSession();assert.deepEqual(a.stepControl(300),b.stepControl(300))});
check('기본 MLP 9-32-16-2, 882 파라미터, 출력 0~1',()=>{const n=new MLP(9,12345);assert.equal(n.sizes.join(','),'9,32,16,2');assert.equal(n.layers.reduce((v,l)=>v+l.w.length+l.b.length,0),882);assert.ok(n.predict(toVector(DEFAULTS,keysFor('joint'))).every(v=>v>=0&&v<=1))});
check('카메라/DOM 의존성 없이 20초 시험 실행',()=>{const a=trial(DEFAULTS,{},'front',12345,20,.05,2);assert.ok(Number.isFinite(a.score));if(a.success){assert.equal(a.duration,20);assert.ok(a.dwell>=2);assert.ok(a.tailMax<=.05+1e-9)}});
const oldStock=old.api.runRecoveryTrial({...old.api.DEFAULTS});
const oldDemo=old.api.runRecoveryTrial(vm.runInContext('({...DEFAULTS,...DEMO_PARAMS})',old.ctx));
const design=vm.runInContext('({...VERIFIED_BASE,...DESIGN_PARAMS})',fresh.ctx);
const stock=vm.runInContext('({...STOCK_DEFAULTS})',fresh.ctx);
const scenarios=[
 ['user-default',{}],
 ['stock-reference',stock],
 ['official-speed-only',{speed:83.3333333}],
 ['no-skid',{skidMm:0}],
 ['higher-com-56mm',{l:56}],
 ['lower-friction',{muK:.2}],
 ['high-friction-comparison',{muS:1.1,muK:1.1}],
 ['neutral-instead-of-reverse',{brakeMode:'neutral'}],
 ['v12-design',design],
];
const compact=r=>({mode:r.mode,seed:r.seed,initial:r.initial,minPitch:r.minPitch,standing:r.standing,uprightSuccess:r.uprightSuccess,success:r.success,score:r.score,confirmed:r.confirmed,settled:r.settled,tailRms:r.tailRms,tailMax:r.tailMax,finalSpeed:r.finalSpeed,dwell:r.dwell,duration:r.duration,gyroClips:r.gyroClips,slipTime:r.slipTime,slipDistance:r.slipDistance,reason:r.reason});
const comparisons=scenarios.map(([name,overrides])=>{const p={...DEFAULTS,...overrides};return {name,params:Object.fromEntries(['mass','l','bodyHeight','skidMm','speed','voltage','muS','muK','crr','driveMs','drivePower','brakePower','brakeMs','brakeMode','kp','ki','kd','catchAngle','catchRate'].map(k=>[k,p[k]])),results:['front','back'].map(m=>compact(trial(p,{},m,12345,20,.05,2)))}});
const floors=floorMatrix('both',DEFAULTS).validation;
const seeds=[112345,120264,128183],validation=evaluate(DEFAULTS,{},['front','back'],seeds,20,.05,2,floors);
const floorSummary=floors.map(f=>{const rr=validation.results.filter(r=>r.floorId===f.id);return {...f,trials:rr.length,successes:rr.filter(r=>r.success).length,standing:rr.filter(r=>r.standing).length,mean:rr.reduce((s,r)=>s+r.score,0)/rr.length,worst:Math.min(...rr.map(r=>r.score))}});
check('검증 환경 6개 × 2방향 × 3시드',()=>assert.equal(validation.results.length,36));
const traceSim=new BalaSim({...DEFAULTS,startMode:'front',seed:12345,retries:1,stopOnFall:false});
const trace=[],phases=[];let prev='';
function sample(){const s=traceSim;return {t:s.t,phase:s.recovery.phase,pitch:s.th/DEG,estimate:s.est/DEG,gyro:s.gyro/DEG,rate:s.w/DEG,v:s.v,y:s.y,x:s.x,u:s.command,torqueL:s.torqueL,torqueR:s.torqueR,normalWheel:s.wheelNormal,normalBody:s.bodyNormal,slip:s.slip,bodyContact:s.bodyContact?1:0};}
for(let i=0;i<=20000&&!traceSim.fallen;i++){
 if(i%20===0)trace.push(sample());
 if(traceSim.recovery.phase!==prev){prev=traceSim.recovery.phase;phases.push(sample());}
 if(i<20000)traceSim.step();
}
function geometry(p,mode){
 const s=new BalaSim({...p,startMode:mode});
 const energy=t=>G*s.constants().M*(s.supportHeight(t)+s.p.l/1000*Math.cos(t));
 const sign=mode==='front'?1:-1,initial=Math.abs(s.th),E0=energy(s.th);
 let top=E0,barrierAt=s.th;
 for(let d=0;d<=initial;d+=.1*DEG){let e=energy(sign*d);if(e>top){top=e;barrierAt=sign*d;}}
 return {mode,initial:s.naturalAngle,firstContact:s.supportAngle,axleHeight:s.y,barrierJ:top-E0,barrierAngle:barrierAt/DEG,gravityPotentialRiseJ:energy(0)-E0};
}
const geometryCases=[0,20,40,60].flatMap(skidMm=>[12,56].flatMap(l=>['front','back'].map(m=>({skidMm,comMm:l,...geometry({...DEFAULTS,skidMm,l},m)}))));
const result={schema:1,description:'재현 시험 결과 (실물 계측 아님)',versionHashes:{v6:old.hash,v19:fresh.hash},tests,dt:DT,ts:TS,defaults:DEFAULTS,legacy:{stock:oldStock,demo:oldDemo},comparisons,validation:{seeds,floors:floorSummary,successRate:validation.successRate,worstFloorRate:validation.worstFloorRate,uprightRate:validation.uprightRate,score:validation.score,results:validation.results.map(r=>({...compact(r),floorId:r.floorId,muS:r.muS,muK:r.muK,crr:r.crr}))},phases,geometryCases};
fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'simulator-results.json'),JSON.stringify(result,null,2)+'\n');
const keys=Object.keys(trace[0]);fs.writeFileSync(path.join(out,'trace.csv'),keys.join(',')+'\n'+trace.map(r=>keys.map(k=>typeof r[k]==='number'?+r[k].toFixed(7):r[k]).join(',')).join('\n')+'\n');
console.log(JSON.stringify({tests,legacy:result.legacy,comparison:comparisons.map(c=>({name:c.name,results:c.results.map(r=>({mode:r.mode,standing:r.standing,success:r.success,score:r.score,confirmed:r.confirmed,settled:r.settled,initial:r.initial,tailRms:r.tailRms,reason:r.reason}))})),validation:{successRate:validation.successRate,worstFloorRate:validation.worstFloorRate,score:validation.score,floors:floorSummary},phases:phases.map(p=>({t:p.t,phase:p.phase,pitch:p.pitch,v:p.v,u:p.u})),geometry:geometryCases.filter(r=>r.mode==='front')},null,2));
