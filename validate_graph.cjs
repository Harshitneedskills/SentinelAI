const {graphPredict}=require('./message.js');
const assert=require('node:assert/strict');
const data=require('./graph.json'),report=data.report;
let n=0,worst=0;
for(const example of data.examples){
  const z=graphPredict(data,example);
  for(let i=0;i<z.length;i++){
    const diff=Math.abs(z[i].prob-example.scores[i]);
    worst=Math.max(worst,diff);n++;
    assert.ok(diff<.0001);
  }
}
assert.equal(report.test,703198);
assert.equal(report.final.cm.reduce((a,b)=>a+b),report.test);
assert.equal(report.forest.cm.join(),require('./evidence.json').future.models.find(m=>m.name==='Random forest').test.cm.join());
assert.ok(report.final.f1>report.forest.f1);
assert.equal(report.families.reduce((a,b)=>a+b[5],0),report.final.cm[0]+report.final.cm[1]);
const sample={s:[],d:[],x:[],p:[],proto:[]};
for(let i=0;i<32;i++){
  sample.s.push(0);sample.d.push(1);sample.p.push(i);sample.proto.push(6);sample.x.push(Array(12).fill(1));
}
assert.ok(graphPredict(data,sample).every(v=>v.guard));
console.log('Graph parity:',n,'flows. Max absolute error',worst);
