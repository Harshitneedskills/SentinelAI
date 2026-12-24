const G=E.graph.report, R=E.transfer;
const latency={checks:0,failures:0,ms:0,flows:0,time:'Pending',ok:false};
function health(){
  const t=performance.now();
  latency.checks++;
  try{
    const a=E.graph.examples[0];
    const results=graphPredict(E.graph,a);
    latency.ok=results.every((r,i)=>Math.abs(r.prob-a.scores[i])<.0001);
    latency.flows=results.length;
  }catch{latency.ok=false}
  if(!latency.ok)latency.failures++;
  latency.ms=performance.now()-t;
  latency.time=new Date().toLocaleTimeString();
  if(el('healthText'))el('healthText').innerHTML=healthText();
}
function healthText(){
  return row(chip(latency.ok?'Inference healthy':'Check failed',latency.ok?'good':'bad'),'<small>'+latency.time+'</small>')+
   '<p>'+latency.flows+' scores checked in '+latency.ms.toFixed(1)+' ms. '+latency.checks+(latency.checks===1?' check, ':' checks, ')+latency.failures+' failures in this browser session. Rechecked every minute while open.</p><p>'+(latency.host||'Local inference')+'</p>';
}
function metricRow(name,m,highlight=false){
  return tr([name,pct(m.f1),pct(m.precision),pct(m.recall),pct(m.fpr)],highlight?'class="best"':'')
}
function timeline(){
  const blocks=G.blocks;
  const w=650,h=207,step=580/blocks.length,y=v=>165-136*v/Math.max(...blocks.map(r=>Math.max(r[2],r[3])),1);
  let html=`<svg class="plot" viewBox="0 0 ${w} ${h}" role="img" aria-label="Actual and flagged flows by 15 minute period">`;
  for(const t of [29,63,97,131,165])html+=`<path d="M30 ${t}H628" stroke="#41617d" stroke-dasharray="3 5"/>`;
  blocks.forEach(([minute,n,a,p,fp],i)=>{
    const x=35+i*step;
    const label=String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
    html+=`<g><title>${label} · ${num(n)} flows · ${num(a)} attacks · ${num(p)} alerts · ${num(fp)} false alarms</title>
      <rect x="${x}" y="${y(a)}" width="${step*.38}" height="${165-y(a)}" fill="#85afff" rx="1"/>
      <rect x="${x+step*.4}" y="${y(p)}" width="${step*.38}" height="${165-y(p)}" fill="#4ce7bc" rx="1"/>
      ${minute%60===0?`<text y="190" x="${x}" font-size="13" text-anchor="middle" fill="#cad9ed">${label}</text>`:''}</g>`;
  });
  return html+'</svg>'
}
function graphHome(){
  const m=G.final;
  view.innerHTML=`<div class="row insight"><span><b>Friday replay</b> · Train Monday through Thursday, then replay Friday flows grouped by start minute. The replay uses complete flow summaries that may arrive after the minute ends.</span>${chip('Retrospective test')}</div>`+
  tiles(['Friday flows',num(G.test),'All valid Friday records'],['Combined F1',pct(m.f1),'Graph network + rule'],['Graph alone',pct(G.gnn.f1),'Without the scan rule'],['False positive rate',pct(m.fpr),num(m.cm[1])+' benign flows flagged'])+
  `<div class="grid"><section class="night"><div class="row"><h2>Friday activity</h2>${chip('15-minute totals')}</div>
  <div class="legend"><span><i style="background:#85afff"></i>Recorded attacks</span><span><i style="background:#4ce7bc"></i>Combined alerts</span></div>
  ${timeline()}<div class="chartHint"><span>Peak window · ${num(Math.max(...G.blocks.map(r=>r[2])))} recorded attacks</span><b>Capture time</b></div></section>
  <section><h2>Combined detector</h2>${matrix({tp:m.cm[0],fp:m.cm[1],fn:m.cm[2],tn:m.cm[3]})}
  ${row('<small>Precision <b>'+pct(m.precision)+'</b></small>','<small>Recall <b>'+pct(m.recall)+'</b></small>')}<p>Approximate 95% F1 interval across resampled time blocks: ${G.interval.map(x=>pct(x)).join(' to ')}.</p></section></div>
  <div class="grid even"><section><h2>What changed?</h2>
    ${table(['Detector','F1','Precision','Recall','FPR'],[metricRow('Original forest',G.forest),metricRow('Graph network',G.gnn),metricRow('TCP rule alone',G.guard),metricRow('First combination',G.fusion),metricRow('Revised combination',m,true)])}
    <p>The first combination caught broad bursts but flagged ${pct(G.fusion.fpr)} of benign traffic. We replaced the burst rule with a narrower TCP test after seeing Friday’s results. A new capture is needed to estimate future performance.</p>
    <div class="rule">${pageBtn(7,'Check other datasets')}</div></section>
  <section><h2>Attack coverage</h2>${table(['Family','Total','Graph hits','Combined hits','Recall'],G.families.slice(1).map(r=>tr([r[0],num(r[1]),num(r[3]),num(r[5]),pct(r[5]/r[1],3)])))}
    <p><b>Bot traffic remains a weakness.</b> The detector missed ${num(G.families[1][1]-G.families[1][5])} of ${num(G.families[1][1])} bot flows. Most scan detections came from the rule. It flagged ${pct(G.guard_dev.fpr)} of earlier benign flows by itself.</p>
    <div class="rule">${pageBtn(0,'Inspect original forest')}</div></section></div>
  <section><div class="row"><div><h2>Run the graph model</h2><p>Use the included pseudonymized windows or your own one-minute CSV. Predictions run locally.</p></div>
    <div class="tools"><button id="graphTemplate">Example CSV</button><button id="graphFile">Load minute</button><input hidden type="file" accept=".csv" id="ginput"></div></div>
    <div class="choice">${E.graph.examples.map((a,i)=>`<button data-window="${i}">Snapshot ${i+1} · ${a.x.length} flows</button>`).join('')}</div>
    <p id="gerror" role="status"></p><div id="gresult"></div>
    <details><summary>Input format and architecture</summary><p>Use numeric anonymous Source, Destination, Port and Protocol columns plus the twelve flow fields from Score CSV. Keep host identifiers consistent within a minute. The graph groups each source and destination service, learns a message for each flow and pools messages at both nodes. Each flow receives the two means, the source and service flow counts, distinct ports for the pair, and repeated request count. The neural cutoff is ${pct(G.cut,0)}. A separate rule flags short TCP exchanges spanning at least 32 ports on a source-destination pair with at most three packets in each direction per flow. The final score is the union of these decisions.</p></details></section>
  <div class="grid even"><section><h2>Inference monitor</h2><div id="healthText" class="rule">${healthText()}</div></section>
  <section><h2>Local sensor & training</h2><p>Packet capture and MLflow run only in the Python project. No device data is sent to the hosted studio.</p><button class="link" id="labInfo">Python setup</button></section></div>`;
  const fields=['Source','Destination','Port','Protocol',...E.fields];
  el('labInfo').onclick=()=>el('system').click();
  el('graphTemplate').onclick=()=>{
    const b=E.graph.examples[0];
    download('snapshot.csv',csvText([fields,...b.x.map((x,i)=>[b.s[i],b.d[i],b.p[i],b.proto[i],...x])]))
  };
  el('graphFile').onclick=()=>{el('ginput').value='';el('ginput').click()};
  el('ginput').onchange=async e=>{
    const f=e.target.files[0];if(!f)return;
    try{
      if(f.size>10000000)throw Error('Maximum file size is 10 MB.');
      const {rows,skipped}=readCSV(await f.text(),fields,20000);
      if(skipped||rows.some(([v])=>v.slice(0,4).some(a=>!Number.isInteger(a))||v[2]>65535||v[3]>255))throw Error('Invalid or missing values. Use the example header and numeric identifiers.');
      const cols=i=>rows.map(([r])=>r[i]);
      previewGraph({s:cols(0),d:cols(1),p:cols(2),proto:cols(3),x:rows.map(([x])=>x.slice(4))})
    }catch(e){if(el('gerror'))el('gerror').textContent=e.message}
  };
  document.querySelectorAll('[data-window]').forEach(b=>b.onclick=()=>previewGraph(E.graph.examples[+b.dataset.window]));
  previewGraph(E.graph.examples[0]);
}
function previewGraph(b){
  const scores=graphPredict(E.graph,b);
  el('gerror').textContent='';
  const list=scores.map((z,i)=>[i+1,b.s[i],b.d[i],b.p[i],z.width,z.prob,z.guard,z.alert]).sort((a,b)=>+b[7]-a[7]||b[5]-a[5]);
  const cols=['Flow','Source','Destination','Port','Ports in pair','GNN','TCP rule','Alert'];
  el('gresult').innerHTML=row('<b>'+scores.filter(z=>z.alert).length+(scores.filter(z=>z.alert).length===1?' alert across ':' alerts across ')+num(scores.length)+' flows</b>','<button id="graphOut">Export predictions</button>')+
     '<p>Top five flows by decision and graph score.</p>'+table(cols,list.slice(0,5).map(r=>tr([...r.slice(0,5),pct(r[5]),r[6]?'Yes':'No',chip(r[7]?'Alert':'Clear',r[7]?'bad':'good')])));
  el('graphOut').onclick=()=>download('graph-predictions.csv',csvText([cols,...list]))
}
function cross(){
  const sets=[['CICIDS2018 · 21 Feb',R.cic18],['UNSW-NB15 · test.csv',R.unsw]];
  view.innerHTML=`<section><div class="row"><h2>Frozen graph detector · CICIDS2018</h2>${chip('20 February · partial windows')}</div>
  <p>${num(E.external.n)} flows from ten file segments, including ${num(E.external.attacks)} attacks. The same neural weights, cutoff and rule were used without training on the new capture.</p>
  ${table(['Detector','F1','Precision','Recall','FPR'],[metricRow('Graph network',E.external.network),metricRow('Graph + TCP rule',E.external.combined,true)])}
  <p>The detector caught ${num(E.external.combined.cm[0])} attacks and raised ${num(E.external.combined.cm[1])} false alarms. Eight evenly spaced extracts were benign only. We added the start and end of the capture for attack coverage. The resulting sample has incomplete neighborhoods and does not represent the full day.</p></section>
  <div class="row insight"><span><b>Five-feature transfer test.</b> For a second comparison across two sources without the graph schema, a separate forest uses only the shared measurements.</span></div>
  <section><h2>Frozen cutoff · ${pct(R.cutoff,0)}</h2><p>Only CICIDS2017 validation labels set this threshold. No external labels were used for this first test.</p>
  ${table(['Evaluation','Flows','Attacks','ROC-AUC','Avg. precision','F1','Recall','False alarms'],[['CICIDS2017 · Friday',R.friday],...sets].map(([name,m])=>tr([name,num(m.n),num(m.cm[0]+m.cm[2]),m.auc.toFixed(4),m.ap.toFixed(4),pct(m.f1),pct(m.recall),num(m.cm[1])])))}
  <p>The model raised no alerts on UNSW-NB15 at the original cutoff. Flow duration, forward and reverse packet counts and byte totals can differ in meaning between exporters. UNSW duration was converted to microseconds.</p></section>
  <div class="grid even">${sets.map(([name,m])=>{
     const c=m.local;
     return `<section><h2>${name}</h2><p>${num(c.calibration)} local calibration rows · ${num(c.after.n)} evaluation rows</p>
     ${[['Frozen F1',c.before.f1],['Recalibrated F1',c.after.f1],['Always flag F1',c.always_positive],['Recalibrated false positive rate',c.after.fpr]].map(([name,value],i)=>`<div class="row block"><span>${name}</span><b>${pct(value)}</b></div>${bar(value,i===3?'#db794f':'#3165df')}`).join('')}
     <p>Local cutoff ${pct(c.threshold,4)}. Identical five-feature signatures stay together during the split.</p></section>`
  }).join('')}</div>
  <section><h2>What local labels change</h2><p>For a separate experiment, we chose the cutoff maximizing F1 on a labelled signature bucket, then measured the rest of each file. The CICIDS2018 result improves sharply. On UNSW-NB15 the higher F1 hides an 87% false alarm rate and barely beats flagging everything. Neither test establishes deployment readiness.</p>
  <p>The datasets used are one Wednesday capture from CSE-CIC-IDS2018 and a 175,341-row UNSW-NB15 mirror file. Full provenance and digests are included in Export results.</p></section>`;
}
async function checkSite(){
  if(location.protocol!=='https:')return;
  const t=performance.now();
  try{
    const res=await fetch(location.pathname,{method:'HEAD',cache:'no-store',redirect:'error'});
    latency.host='Site HTTP '+res.status+' · '+Math.round(performance.now()-t)+' ms';
  }catch{latency.host='Site availability check failed'}
  if(el('healthText'))el('healthText').innerHTML=healthText();
}
health();checkSite();
setInterval(()=>{health();checkSite()},60000);
