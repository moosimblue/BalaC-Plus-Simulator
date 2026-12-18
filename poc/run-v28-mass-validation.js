const fs = require('fs');
const vm = require('vm');
const assert = require('assert/strict');
const path = require('path');
// node poc/run-v28-mass-validation.js . (Node.js 18+, 외부 패키지 없음)
// 신뢰하는 로컬 HTML에서 동일한 물리/학습 코드를 추출하여 검증한다.
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
function load(file) {
  const h = fs.readFileSync(path.join(root, file), 'utf8');
  for (const b of h.matchAll(/<script(?:[^>]*)>([\s\S]*?)<\/script>/g))
    if (b[1].trim()) new vm.Script(b[1]);
  const code = ['balaConfig', 'balaEngine', 'balaEvaluation', 'balaLearnCore']
    .map(id => h.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)<\\/script>'))[1])
    .join('\n');
  const c = vm.createContext({ module: { exports: {} }, console });
  vm.runInContext(code, c);
  return { code, ...c.module.exports };
}
const old = load('versions/v27.html');
const a = load('index.html');
const poc = load('poc/BalaC-Plus-2D-PoC.html');
assert.equal(a.code, poc.code);
assert.equal(a.code, old.code.replace("['mass','전체 질량 (g)',60,250,1,1]", "['mass','전체 질량 (g)',60,500,1,1]"));
assert.equal(a.DEFAULTS.mass, 120);
function state(s) {
  return [s.x,s.y,s.th,s.v,s.vy,s.w,s.omL,s.omR,s.yaw,s.worldX,s.worldZ,s.est,s.gyro,
    s.command,s.torque,s.slip,s.normalForce,s.wheelNormal,s.bodyNormal];
}
for (const mass of [60, 120, 250, 500]) {
  const s = new a.BalaSim({ mass, startMode: 'upright', selfRight: false });
  const c = s.constants();
  assert.equal(c.M, mass / 1000);
  assert.ok(Math.abs(c.m + c.mw - c.M) < 1e-10);
  assert.ok(Math.abs(s.normalForce - c.M * a.G) < 1e-10);
  assert.ok(c.J > 0 && c.Jw > 0);
  for (const terrainMode of ['flat', 'ramp', 'step', 'bumps', 'trench', 'mixed', 'linear']) {
    const args = { mass, terrainMode, startMode: 'upright', selfRight: false, terrainStartCm: 13 };
    const t = new a.BalaSim(args), o = mass <= 250 ? new old.BalaSim(args) : null;
    t.setMotionInput(1, 0);
    o?.setMotionInput(1, 0);
    for (let i = 0; i < 1500; i++) {
      t.step();
      assert.ok(state(t).every(Number.isFinite), mass + 'g ' + terrainMode + ' ' + i);
      if (o) { o.step(); assert.equal(JSON.stringify(state(t)), JSON.stringify(state(o))); }
    }
  }
  console.log('PASS', mass + 'g', 'M=' + c.M, 'J=' + c.J, 'N=' + s.normalForce);
}
const r = a.evaluate({ ...a.DEFAULTS, mass: 500 }, {}, ['front'], [12345], 8, .05, 2);
assert.ok(Number.isFinite(r.score));
console.log('500g MLP evaluation score', r.score);
console.log('PASS: syntax, matching 2D/3D engine, unchanged 60–250g behavior, 500g terrain and trial evaluation');
