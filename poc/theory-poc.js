#!/usr/bin/env node
'use strict';
/**
 * BalaC-Plus 이론 검증 PoC (독립 재구성, 2026-12-16).
 * 실제 기립 접촉 문제 이전에 검증할 수 있는 평면·무미끄럼 차륜 역진자.
 * 외부 패키지/DOM/three.js 불필요. 실제 시뮬레이터 코드는 재사용하지 않는다.
 * 이 모델은 누운 본체의 지면 접촉을 처리하지 않으므로 완전한 기립 예측용이 아니다.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const G=9.80665, R=.025, DEG=Math.PI/180;
const cfg={mass:.120,wheelMass:.008,com:.012,k:.024,wheelInertiaFactor:.65,voltage:4.5,rpm:1000,torqueKgfCm:1.6,driveFactor:.85};
function constants(p=cfg){
  const M=p.mass,mw=2*p.wheelMass,m=M-mw,l=p.com*M/m;
  const J=m*(p.k*p.k+l*l), Jw=p.wheelInertiaFactor*mw*R*R;
  return {M,mw,m,l,J,Jw,A:M+Jw/R**2,stall:p.torqueKgfCm*.0980665*p.voltage/4.8*p.driveFactor,omega0:p.rpm*2*Math.PI/60*p.voltage/4.8};
}
// 상태 = [x, v, theta, thetaDot]; θ는 직립 0, 전방 양수.
// 두 모터 합 토크 τ는 바퀴에 +, 본체에 -; 구름 제약 φ=x/R.
function deriv(s,tau,p=constants()){
  const [,v,theta,w]=s,B=p.m*p.l*Math.cos(theta);
  const f=p.m*p.l*Math.sin(theta)*w*w+tau/R;
  const h=p.m*G*p.l*Math.sin(theta)-tau;
  const det=p.A*p.J-B*B;
  return [v,(p.J*f-B*h)/det,w,(p.A*h-B*f)/det];
}
function rk4(s,dt,tau,p){
  const add=(s,k,f)=>s.map((x,i)=>x+f*k[i]);
  const k1=deriv(s,tau,p),k2=deriv(add(s,k1,dt/2),tau,p),k3=deriv(add(s,k2,dt/2),tau,p),k4=deriv(add(s,k3,dt),tau,p);
  return s.map((x,i)=>x+dt*(k1[i]+2*k2[i]+2*k3[i]+k4[i])/6);
}
function energy(s,p){
  const [,v,theta,w]=s;
  return .5*p.A*v*v+p.m*p.l*Math.cos(theta)*v*w+.5*p.J*w*w+p.m*G*p.l*Math.cos(theta);
}
function motorTorque(u,relativeOmega,p=constants()){
  // 정상상태 근사, 1 모터 기준. 음의 토크도 허용(역제동).
  const raw=p.stall*(u-relativeOmega/p.omega0);
  return Math.max(-p.stall,Math.min(p.stall,raw));
}
// 순간 가해지는 합 모터 각충격량 H: 질량행렬의 속도 변화.
// 실제 접촉은 무시하므로 "제동이 언제 기립 방향 회전을 만드는가"의 부호 검증에 한정.
function motorImpulse(theta,H,p=constants()){
  const B=p.m*p.l*Math.cos(theta),det=p.A*p.J-B*B;
  return {dv:(p.J*H/R+B*H)/det,dw:(-p.A*H-B*H/R)/det};
}
function run(){
  const p=constants(), tests=[];
  function check(name,fn){fn();tests.push(name);}
  check('질량행렬 양의 정부호 (전 각도)',()=>{for(let d=-180;d<=180;d++)assert.ok(p.A*p.J-(p.m*p.l*Math.cos(d*DEG))**2>0)});
  check('직립 정지 평형 및 5° 중력 불안정성',()=>{assert.deepEqual(deriv([0,0,0,0],0,p),[0,0,0,0]);assert.ok(deriv([0,0,5*DEG,0],0,p)[3]>0)});
  check('전·후방 대칭',()=>{const a=deriv([0,.1,.3,.7],.01,p),b=deriv([0,-.1,-.3,-.7],-.01,p);a.forEach((v,i)=>assert.ok(Math.abs(v+b[i])<1e-10))});
  check('정지 토크, 무부하, 역제동 부호',()=>{assert.equal(motorTorque(1,0,p),p.stall);assert.ok(Math.abs(motorTorque(1,p.omega0,p))<1e-12);assert.ok(motorTorque(0,p.omega0*.2,p)<0)});
  const initial=[0,0,5*DEG,0],E0=energy(initial,p);let s=initial.slice(),maxErr=0;
  for(let i=0;i<500;i++){s=rk4(s,.001,0,p);maxErr=Math.max(maxErr,Math.abs(energy(s,p)-E0));}
  check('무마찰·무동력 RK4 에너지 보존 (0.5s)',()=>assert.ok(maxErr<1e-8));
  const impulse=[-110,-70,0,70,110].map(theta=>({theta,...motorImpulse(theta*DEG,.0001,p)}));
  check('전방 70°에서 양의 역제동 각충격량은 피치를 감소',()=>assert.ok(impulse.find(x=>x.theta===70).dw<0));
  const cases=[56,32,12].map(mm=>({comMm:mm,deltaU_horizontal_to_upright_J:cfg.mass*G*mm/1000}));
  const result={status:'PASS',tests,assumptions:cfg,derived:p,officialReferenceRpm:60/(.12*6),noLoadRimSpeedMps:p.omega0*R,energyCases:cases,maxEnergyErrorJ:maxErr,motorImpulse:HtoJSON(impulse)};
  return result;
}
function HtoJSON(rows){return {angularImpulse_Nms:.0001,rows};}
if(require.main===module){const result=run();const out=process.argv[2];if(out)fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));}
module.exports={constants,deriv,rk4,energy,motorImpulse,motorTorque,run};
