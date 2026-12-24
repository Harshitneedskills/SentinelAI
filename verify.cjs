const assert=require('node:assert/strict'),fs=require('node:fs');
const {infer,measure,readCSV}=require('./engine.js');
const e=JSON.parse(fs.readFileSync('evidence.json','utf8'));
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-11,'probability mismatch');
let total=0;
for(const k of ['mixed','future']){
  const d=e[k],m=d.models.find(r=>r.name===d.winner),s=measure(d.hist,Math.round(100*d.threshold));
  assert.equal(d.train+d.val+d.test,e.valid);
  assert.deepEqual([s.tp,s.fp,s.fn,s.tn],m.test.cm);
  assert.equal(d.exclusive.n+d.overlap,d.test);
  assert.ok(m.validation.fpr<=.01);
  assert.equal(d.families.reduce((a,r)=>a+r[1],0),d.test);
  for(const [x,y,day,p] of d.sample){
    const z=infer(d.trees,x,true);
    close(z.score,p);
    close(z.base+z.effects.reduce((a,b)=>a+b,0),p);
    if(k==='future')assert.equal(day,'Friday');
    total++;
  }
}
assert.equal(e.mixed.overlap,0);
assert.equal(e.pilot.held+e.pilot.pool,e.future.test);
assert.ok(e.pilot.runs.every(r=>r.metrics.n===e.pilot.held));
const csv=fs.readFileSync('flows.csv','utf8'),out=readCSV(csv,e.fields);
assert.equal(out.rows.length,100);
assert.deepEqual(out.rows[0][0],e.mixed.sample[0][0]);
assert.throws(()=>readCSV('Bad,column',e.fields));
assert.throws(()=>readCSV(csv,e.fields,99));
const part=readCSV('A,B,Label\r\n1,2,"a,b"\r\nNaN,1,TEST\r\n1,-1,B',["A","B"]);
assert.equal(part.skipped,2);
assert.equal(part.rows[0][1],'a,b');
const html=fs.readFileSync('SentinelAI.html','utf8');
assert.ok(html.replace(/\r\n/g,'\n').includes(fs.readFileSync('engine.js','utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trim()));
assert.equal(JSON.parse(html.match(/<script id="bundle" type="application\/json">(.+?)<\/script>/)[1]).sha256,e.sha256);
console.log(total+' predictions and decompositions matched. Data checks passed.');

