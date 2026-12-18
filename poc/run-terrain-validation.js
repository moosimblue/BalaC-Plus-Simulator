const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),path=require('path');
// node poc/run-terrain-validation.js [repository root] (no external dependencies)
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));
function load(ver){
 const h=fs.readFileSync(path.join(root,'versions','v'+ver+'.html'),'utf8');const c=vm.createContext({module:{exports:{}},console});vm.runInContext(['balaConfig','balaEngine','balaEvaluation','balaLearnCore'].map(id=>h.match(new RegExp('<script id="'+id+'">([\\s\\S]*?)<\\/script>'))[1]).join('\n'),c);return c.module.exports;
}
const a=load(22),b=load(23);
function state(s){return [s.x,s.y,s.th,s.v,s.vy,s.w,s.omL,s.omR,s.yaw,s.worldX,s.worldZ,s.est,s.gyro,s.command,s.torque,s.slip,s.recovery.phase,s.recovery.outcome,s.bodyContact,s.wheelNormal,s.bodyNormal]}
for(const params of [{startMode:'front',skidMm:40},{startMode:'back',skidMm:15},{startMode:'upright',selfRight:false}]){
 const old=new a.BalaSim(params),s=new b.BalaSim(params);for(let i=0;i<5000;i++){if(i===1000&&params.startMode==='upright'){old.setMotionInput(1,0);s.setMotionInput(1,0);}old.step();s.step();assert.equal(JSON.stringify(state(s)),JSON.stringify(state(old)),params.startMode+' '+i);}console.log('flat identical',params.startMode);
}
const {terrainProfile,terrainHeight,terrainGrade,terrainSegments,terrainSection,circleSupport,surfaceContacts,R}=b;
const step=terrainProfile({...b.DEFAULTS,terrainMode:'step',terrainDistance:20,terrainStepMm:30});
assert.equal(terrainHeight(step,.19),0);assert.equal(terrainHeight(step,.21),.03);
const secs=terrainSection(step,.18,1),segs=terrainSegments(secs);
const hit=surfaceContacts(segs,secs,0,.025,R,.008);console.log('step candidate',hit);
assert.ok(hit.some(h=>h.nx<-.99&&Math.abs(h.ny)<1e-8&&h.gap<0));assert.ok(hit.some(h=>h.ny>.99&&Math.abs(h.gap)<1e-9));
// 15 degree ramp: expected support height for .025 radius = ground + R/cos(slope)
const ramp=terrainProfile({...b.DEFAULTS,terrainMode:'ramp'}),x=.30,split=terrainSection(ramp,x,1),segments=terrainSegments(split);
assert.ok(Math.abs(circleSupport(segments,0,R)-(terrainHeight(ramp,x)+R/Math.cos(15*Math.PI/180)))<1e-7);
console.log('ramp geometry validated');
function test(p,run=2500){
 const s=new b.BalaSim({...b.DEFAULTS,startMode:'upright',selfRight:false,noise:false,...p});
 let maxY=s.y,minY=s.y,minGap=Infinity,wall=false,air=false,peakAy=0,maxCorr=0,maxLeft=0,maxRight=0,wasMoving=false;
 if(!p.manualMotors)s.setMotionInput(1,0);
 for(let i=0;i<run;i++){s.step();assert.ok(state(s).slice(0,17).filter(x=>typeof x==='number').every(Number.isFinite),p.terrainMode+' '+i);
   if(s.fallen)throw Error(s.reason);maxY=Math.max(maxY,s.y);minY=Math.min(minY,s.y);wall||=s.terrainWall;air||=s.wheelNormal<.0001;peakAy=Math.max(peakAy,Math.abs(s.ay));maxCorr=Math.max(maxCorr,s.correction);maxLeft=Math.max(maxLeft,s.wheelLoads[0]);maxRight=Math.max(maxRight,s.wheelLoads[1]);
   if(i%10===0){for(const k of s.terrainCandidates(.001))minGap=Math.min(minGap,k.gap);}
 }
 const info=s.terrainInfo();const o={mode:p.terrainMode,start:p.terrainStartCm,x:s.worldX,y:s.y,grade:info.grade,v:s.v,pitch:s.th/b.DEG,maxY,minY,minGap,wall,air,peakAy,maxCorr,maxLeft,maxRight,impacts:info.impacts,peak:info.impactPeak};console.log(JSON.stringify(o));return o;
}
test({terrainMode:'ramp',terrainStartCm:24,terrainSlope:15},1800);
test({terrainMode:'step',terrainStartCm:13,terrainStepMm:10},2500);
assert.ok(test({terrainMode:'step',terrainStartCm:13,terrainStepMm:40},2500).wall);
assert.ok(test({terrainMode:'bumps',terrainStartCm:16},2500).air);
test({terrainMode:'mixed',terrainStartCm:13},2500);
assert.ok(test({terrainMode:'trench',terrainStartCm:23,terrainStepMm:20,manualMotors:true,leftPWM:.12,rightPWM:.12},1800).minY < .01);
test({terrainMode:'ramp',terrainStartCm:43,terrainSlope:30,manualMotors:true,leftPWM:.10,rightPWM:.10},1000);
console.log('done');
