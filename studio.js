'use strict';
const el=id=>document.getElementById(id), E=JSON.parse(el('bundle').textContent);
const pages=['Forest','Threshold lab','Adaptation','Investigate','Score CSV','Method','Graph','Transfer'];
const titles=['Detection overview','Threshold lab','Learning from new labels','Flow investigations','Score your traffic','Experiment design','Graph detection','Cross-dataset validation'];
const paths=['M4 5h16v5H4zM4 14h16v5H4z','M5 13l4 4L19 6M22 12a10 10 0 1 1-10-10','M12 2v4M12 18v4M2 12h4M18 12h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0','M2 17h4l4-12 4 15 3-9 2 6h3'];
const icon=i=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[i%4]}"/></svg>`;
const num=v=>v.toLocaleString('en-US'),pct=(v,k=2)=>(100*v).toFixed(k)+'%',pp=v=>(v>0?'+':'')+(100*v).toFixed(2)+' pp';
const escapeText=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const chip=(text,c='')=>`<span class="chip ${c}">${text}</span>`;
const row=(a,b)=>`<div class="row">${a}${b}</div>`;
const tiles=(...items)=>'<div class="metrics">'+items.map(([a,b,c],i)=>`<div class="tile">${row(a,icon(i))}<div class="big">${b}</div><small>${c}</small></div>`).join('')+'</div>';
const table=(cols,rows)=>`<div class="scroll"><table><thead><tr>${cols.map(c=>'<th>'+c+'</th>').join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const tr=(values,attr='')=>`<tr ${attr}>${values.map(x=>'<td>'+x+'</td>').join('')}</tr>`;
const bar=(ratio,c='#416fe7')=>`<div class="track"><i style="width:${ratio*100}%;background:${c}"></i></div>`;
const pageBtn=(p,title)=>`<button class="link" data-page="${p}">${title} </button>`;
const splitBtn=(k,title)=>`<button class="link" data-split="${k}">${title} </button>`;
const realServer=['localhost','127.0.0.1'].includes(location.hostname) && (location.protocol==='http:'||location.protocol==='https:');
el('system').onclick=()=>{
  if(realServer){location.href='/operations';return}
  el('detail').innerHTML='<h2>Python lab</h2><p>The portable edition scores flows directly in your browser. To record live throughput, persist investigation notes or retrain the separate window model, extract the full project and run <b>Start.bat</b> on Windows or <b>python app.py</b> in the configured environment. Choose Python lab in the opened dashboard.</p>';
  el('modal').showModal()
};
el('tabs').innerHTML=[6,0,7,1,2,3,5].map(i=>`<button data-page="${i}">${pages[i]}</button>`).join('');
let page=6,split='mixed',chosen=1,cut=14,curveMode='scores',costFP=1,costFN=10;
let incoming=null,fileName='',offset=0,filter='all',q='',order='source',shown=[],current=-1;
let sessionNotes=new Map();
const exp=()=>E[split], champion=()=>exp().models.find(m=>m.name===exp().winner);
const baseline=()=>Math.round(exp().threshold*100);
const protocol=()=>split==='mixed'?'Mixed days':'Friday holdout';
const view=el('root');
function render(){
  el('heading').textContent=titles[page];
  document.title=titles[page]+' · SentinelAI';
  el('switch').style.display=[2,5,6,7].includes(page)?'none':'flex';
  document.querySelectorAll('#tabs button,.solid[data-page]').forEach(b=>b.classList.toggle('active',+b.dataset.page===page));
  document.querySelectorAll('#switch button').forEach(b=>b.classList.toggle('active',b.dataset.split===split));
  [overview,tuning,adaptation,investigate,upload,method,graphHome,cross][page]();
}
function go(n){
  if(el('modal').open)el('modal').close();
  page=n;render();window.scrollTo(0,0)
}
function changeSplit(key){
  split=key;cut=baseline();offset=0;filter='all';q='';order='source';
  if(incoming)incoming.rows.forEach(r=>r[3]=infer(exp().trees,r[0]).score);
  render();
}
function matrix(m){
  return `<div class="matrix">${[['hit','Detected attacks',m.tp],['miss','Missed attacks',m.fn],['alarm','False alarms',m.fp],['clean','Correct benign',m.tn]].map(([c,name,value])=>`<div class="${c}"><span>${name}</span><b>${num(value)}</b></div>`).join('')}</div>`;
}
function chartBox(){
  return `<section class="night"><div class="row"><h2 id="chartHead">Threshold response</h2><select aria-label="Plot" id="curve">${[['scores','By threshold'],['pr','Precision / recall'],['roc','ROC curve']].map(([k,n])=>`<option value="${k}" ${curveMode===k?'selected':''}>${n}</option>`).join('')}</select></div>
    <div id="lines"></div></section>`;
}
function plot(mark){
  const g=exp(),d=champion().test,scores=curveMode==='scores',roc=curveMode==='roc';
  el('chartHead').textContent=scores?'Threshold response':roc?'ROC curve':'Precision vs. recall';
  const compact=matchMedia("(max-width:540px)").matches;
  const W=compact?350:650,H=compact?180:205,L=compact?35:46,R=W-14,T=14,B=H-27;
  const sx=v=>L+(R-L)*v,sy=v=>B-(B-T)*v;
  const colors=['#50e4c4','#84adff','#ffc478'];
  const grid=[0,.25,.5,.75,1];
  const series=scores?['precision','recall','f1'].map((key,i)=>Array.from({length:101},(_,t)=>[t/100,measure(g.hist,t)[key]])):[g[curveMode]];
  const labels=scores?['Precision','Recall','F1 score']:[roc?'True positive rate':'Precision'];
  let svg=`<svg role="img" aria-label="${el('chartHead').textContent}" id="graph" class="plot" viewBox="0 0 ${W} ${H}">
    <defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#43dfc3" stop-opacity=".19"/><stop offset="1" stop-color="#43dfc3" stop-opacity=".01"/></linearGradient></defs>`;
  for(const v of grid){
    svg+=`<path d="M${L} ${sy(v)}H${R}" stroke="#38516c" stroke-dasharray="3 5"/>
    <g fill="#a9bfd8" font-size="${compact?10:12}"><text x="${L-6}" text-anchor="end" y="${sy(v)+4}">${pct(v,0)}</text>
    <text text-anchor="${v===1?'end':'middle'}" x="${sx(v)}" y="${H-6}">${pct(v,0)}</text></g>`;
  }
  if(!scores)svg+=`<path d="M${L} ${roc?B:sy(d.cm[0]/d.recall/d.n)} L${R} ${roc?T:sy(d.cm[0]/d.recall/d.n)}" stroke="#d7e6ff" stroke-dasharray="4 4" opacity=".65"/>`;
  series.forEach((pts,i)=>{
    const path='M'+pts.map(([x,y])=>sx(x).toFixed(2)+','+sy(y).toFixed(2)).join(' L');
    if(i===0)svg+=`<path d="${path} L${sx(pts.at(-1)[0])},${B} L${sx(pts[0][0])},${B}Z" fill="url(#fill)"/>`;
    svg+=`<path d="${path}" fill="none" stroke="${colors[i]}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`
  });
  el('lines').innerHTML='<div class="legend">'+labels.map((v,i)=>`<span><i style="background:${colors[i]}"></i>${v}</span>`).join('')+'</div>'+svg+'<g id="marker"></g></svg><div class="chartHint" id="values"></div>';
  function at(t){
    const m=measure(g.hist,t);
    const xv=scores?t/100:roc?m.fpr:m.recall;
    const ys=scores?[m.precision,m.recall,m.f1]:[roc?m.recall:m.precision];
    el('marker').innerHTML=`<path d="M${sx(xv)} ${T}V${B}" stroke="#d7eaff" stroke-dasharray="5 4" opacity=".8"/>`+
      ys.map((v,i)=>`<circle cx="${sx(xv)}" cy="${sy(v)}" r="4.1" fill="${colors[i]}" stroke="#0b2443" stroke-width="1.5"/>`).join('');
    el('values').innerHTML=scores?`<b>${t}% threshold${t===baseline()?' · validation':''}</b><span>Precision ${pct(m.precision,1)} &nbsp; Recall ${pct(m.recall,1)} &nbsp; F1 ${pct(m.f1,1)}</span>`:`<span>Horizontal axis · ${roc?'False positive rate':'Recall'}</span><b>${roc?'ROC-AUC '+d.auc.toFixed(4):'Avg. precision '+d.ap.toFixed(4)}</b>`;
  }
  at(mark);
  if(scores){
    el('graph').onpointermove=e=>{
      const box=e.currentTarget.getBoundingClientRect();
      at(Math.min(100,Math.max(0,Math.round(100*((e.clientX-box.left)*W/box.width-L)/(R-L)))));
    };
    el('graph').onpointerleave=()=>at(mark);
  }
  el('curve').onchange=e=>{curveMode=e.target.value;plot(mark)};
}
function familyRows(list){
  return table(['Attack family','Detected','Total','Recall'],list.filter(r=>r[0]!=='BENIGN').sort((a,b)=>b[1]-a[1]).map(([s,n,v])=>tr([escapeText(s),num(v),num(n),`<span class="progress">${bar(v/n,v/n<.5?'#e58d60':'#0ba28e')}</span>${pct(v/n,1)}`])));
}
function overview(){
  const g=exp(),m=champion().test,a=measure(g.hist,baseline()),fr=split==='future';
  view.innerHTML=tiles(['Test flows',num(g.test),fr?'Friday only':'Grouped by signature'],['Attack F1',pct(m.f1),g.winner],['Precision',pct(m.precision),'Alerts that were attacks'],['Recall',pct(m.recall),'Share of attacks detected'])+
  `<div class="grid">${chartBox()}<section>${row('<h2>Detection outcomes</h2>',chip(baseline()+'% cutoff'))}
    ${matrix(a)}${row('<small>False positive rate &nbsp; <b>'+pct(m.fpr)+'</b></small>',pageBtn(1,'Tune threshold'))}</section></div>
  <div class="row insight"><span>${fr?'<b>Friday exposed a blind spot.</b> Only 433 of 158,930 port scans were detected. Friday attack families were absent from training.':'<b>Will it generalize?</b> F1 fell from '+pct(m.f1)+' to '+pct(E.future.models.find(r=>r.name===E.future.winner).test.f1)+' when Friday was withheld from training and validation.'}</span>${fr?pageBtn(2,'Test new labels'):splitBtn('future','Explore Friday')}</div>
  <div class="grid even"><section><div class="row"><h2>Model comparison</h2>${chip('Test split')}</div>
    ${table(['Classifier','F1','ROC-AUC','Avg. precision'],g.models.slice().sort((a,b)=>b.validation.ap-a.validation.ap).map(r=>tr([r.name,pct(r.test.f1),r.test.auc.toFixed(4),r.test.ap.toFixed(4)],r.name===g.winner?'class="best"':'')))}
    <p>The highlighted forest had the highest validation average precision among tree ensembles. Each model uses its own validation cutoff.</p>
    <div class="rule">${row('<b>Validation → test</b>',pageBtn(5,'View method'))}<p>${num(g.fit)} sampled training rows · ${num(g.val)} validation rows. ${num(g.overlap)} test flows shared a measured signature with the development pool.</p><p>F1 on the ${num(g.exclusive.n)} test flows with new signatures: <b>${pct(g.exclusive.f1)}</b>.</p></div>
    </section><section>${row('<h2>Recall by attack family</h2>',pageBtn(3,'Review cases'))}<p>Binary detection, grouped by the recorded attack label.</p>${familyRows(g.families)}</section></div>`;
  plot(baseline());
}
function tuning(){
  view.innerHTML=`<div class="row insight"><span><b>What if the cutoff changed?</b> Simulate the trade-off on ${num(exp().test)} test flows. The saved model and benchmark stay fixed.</span>${chip(protocol())}</div>
  <div id="liveTiles"></div><div class="grid">${chartBox()}<section><div class="row"><h2>Decision threshold</h2><button class="link" data-act="reset">Reset to ${baseline()}%</button></div>
  <div class="leadValue" id="point"></div><input class="sl" aria-label="Decision threshold" id="slider" type="range" min="0" max="100" value="${cut}">
  ${row('<small>More alerts</small>','<small>Fewer alerts</small>')}<div id="changes" class="rule"></div></section></div>
  <div class="grid even"><section><h2>Estimated error cost</h2><p>Illustrative units per error. Change the weights to match your scenario.</p>
    <div class="tools rule"><label>False alarm <input id="fp" type="number" min="0" max="10000" style="width:90px" value="${costFP}"></label><label>Missed attack <input id="fn" type="number" min="0" max="10000" style="width:90px" value="${costFN}"></label></div>
    <div id="cost" class="rule"></div><p>The lowest cost on this test sample is descriptive. Using it for deployment would require fresh evaluation.</p>
  </section><section><h2>Simulated outcomes</h2><div id="matrix"></div></section></div>`;
  function update(){
    const h=exp().hist,m=measure(h,cut),b=measure(h,baseline());
    el('liveTiles').innerHTML=tiles(['Alerts',num(m.tp+m.fp),'Flagged flows'],['Attack F1',pct(m.f1),'At simulated cutoff'],['Precision',pct(m.precision),'True share of alerts'],['Recall',pct(m.recall),'Attacks found']);
    el('point').textContent=cut+'%';
    el('matrix').innerHTML=matrix(m);
    el('changes').innerHTML='<small>Change from validation cutoff</small>'+[['False alarms',m.fp-b.fp],['Missed attacks',m.fn-b.fn]].map(([name,d])=>row(name,chip((d>0?'+':'')+num(d),d>0?'bad':d<0?'good':''))).join('');
    const cost=z=>z.fp*costFP+z.fn*costFN;
    const values=Array.from({length:101},(_,i)=>cost(measure(h,i))),best=Math.min(...values);
    el('cost').innerHTML=row('Current cost','<b>'+num(cost(m))+'</b>')+row('Minimum observed','<b>'+num(best)+' at '+values.indexOf(best)+'%</b>');
    plot(cut);
  }
  el('slider').oninput=e=>{cut=+e.target.value;update()};
  for(const key of ['fp','fn'])el(key).oninput=e=>{
    const v=Math.max(0,Math.min(10000,+e.target.value||0));
    if(key==='fp')costFP=v;else costFN=v;
    update();
  };
  update();
}

function adaptation(){
  const p=E.pilot,b=p.runs[0].metrics,r=p.runs[chosen],m=r.metrics;
  view.innerHTML=`<div class="row insight"><span><b>Follow-up experiment.</b> We reserved ${num(p.pool)} Friday flows for labelling and scored all four models on the same ${num(p.held)} remaining flows.</span>${chip('Exploratory')}</div>
  <div class="grid"><section class="night"><h2>Attack F1 by label budget</h2>
  <p>Each bar represents a separate random forest fit. Choose a run to inspect its results.</p>
  ${p.runs.map((z,i)=>`<div class="row block"><button class="link" data-budget="${i}" aria-pressed="${i===chosen}">${i===chosen?'● ':''}${num(z.budget)} labels</button><b>${pct(z.metrics.f1)}</b></div>${bar(z.metrics.f1,i===chosen?'#50e4c4':'#789ce8')}`).join('')}
  </section><section><div class="row"><h2>${num(r.budget)} new labels</h2>${chip('Friday pilot')}</div><div class="leadValue good">${pp(m.f1-b.f1)}</div>
  <p>F1 change from the zero-label baseline. ${num(r.positives)} of the additional examples were attacks.</p>
  <div class="rule">${row('Precision','<b>'+pct(m.precision)+'</b>')}${row('Recall','<b>'+pct(m.recall)+'</b>')}${row('False positive rate','<b>'+pct(m.fpr)+'</b>')}${row('Additional attacks found','<b>'+num(m.cm[0]-b.cm[0])+'</b>')}</div>
  <p>The cutoff stayed at ${pct(E.future.threshold,0)} across runs.</p></section></div>
  <div class="grid even"><section><h2>Which attacks improved?</h2>${familyRows(r.families)}
  <p>With 100 labels the model detected 113,794 of 115,152 DDoS flows. It still missed most port scans. Aggregate gains can hide an unresolved weakness.</p></section>
  <section><h2>How to read the experiment</h2><p>We split Friday by measured signature before sampling the labels. The 100, 500 and 2,500 examples are nested samples. Each new row has a training weight of 20. The evaluation pool shares no signature with the Friday pilot pool.</p>
  <p>These are existing dataset labels, used to simulate analyst feedback after the original Friday results were known. This retrospective test uses one seed and one day. It cannot establish performance on another network.</p><div class="rule">${pageBtn(5,'Review the protocol')}</div></section></div>`;
}
const cases=()=>page===4?incoming.rows:exp().sample;
const isAttack=r=>r[1].toUpperCase()!=='BENIGN';
const alertFor=r=>r[3]>=exp().threshold;
function verdict(r){
  if(!r[1])return alertFor(r)?'Flagged':'Below cutoff';
  return alertFor(r)?(isAttack(r)?'Detected attack':'False alarm'):(isAttack(r)?'Missed attack':'Correct benign');
}
function outcome(r){
  const v=verdict(r);
  return chip(v,['False alarm','Missed attack'].includes(v)?'bad':r[1]?'good':'')
}
function controls(){
  return `<div class="row"><div class="tools"><input id="query" aria-label="Search labels" placeholder="Search label or source" value="${escapeText(q)}">
  <select id="filter" aria-label="Outcome">${['all','Missed attack','False alarm','Detected attack','Correct benign','Flagged','Below cutoff'].map(s=>`<option value="${s}" ${s===filter?'selected':''}>${s==='all'?'All outcomes':s}</option>`).join('')}</select>
  <select id="order" aria-label="Sort">${[['source','Source order'],['high','Highest score'],['low','Lowest score'],['near','Closest to cutoff']].map(([v,l])=>`<option value="${v}" ${v===order?'selected':''}>${l}</option>`).join('')}</select></div>
  <button data-act="export">Export filtered CSV</button></div><div id="queue"></div>`;
}
function activate(){
  el('filter').onchange=e=>{filter=e.target.value;offset=0;list()};
  el('order').onchange=e=>{order=e.target.value;offset=0;list()};
  el('query').oninput=e=>{q=e.target.value;offset=0;list()};
  list();
}
function list(){
  const a=cases();
  shown=a.map((r,i)=>i).filter(i=>(filter==='all'||verdict(a[i])===filter)&&(a[i][1]+' '+a[i][2]).toLowerCase().includes(q.toLowerCase()));
  const delta=i=>Math.abs(a[i][3]-exp().threshold);
  if(order!=='source')shown.sort((i,j)=>order==='near'?delta(i)-delta(j):(a[i][3]-a[j][3])*(order==='low'?1:-1));
  if(offset>=shown.length)offset=0;
  const n=shown.length;
  el('queue').innerHTML=(n?table(['Flow','Source','Recorded label','Forest score','Outcome',''],shown.slice(offset,offset+12).map(i=>{
    const r=a[i];
    return tr(['#'+(i+1),r[2],escapeText(r[1]||'Unlabelled'),'<span class="progress">'+bar(r[3])+'</span>'+pct(r[3]),outcome(r),'<button class="link" data-case="'+i+'">Explain </button>'],'data-case="'+i+'"');
  })):'<p class="rule">No matching records. Try another filter.</p>')+
    `<div class="row rule"><small>${n?offset+1:0}–${Math.min(offset+12,n)} of ${num(n)}</small><div class="tools"><button data-act="prev" ${offset===0?'disabled':''}>Previous</button><button data-act="next" ${offset+12>=n?'disabled':''}>Next</button></div></div>`;
}
function investigate(){
  view.innerHTML=`<section><div class="row"><h2>Inspect a decision</h2>${chip(protocol()+' · '+baseline()+'% cutoff')}</div>
  <p>Review a real holdout example near the threshold. This gallery combines 240 randomly sampled flows with selected cases. Only the full test set determines benchmark metrics.</p>
  <div class="choice">${Object.entries(exp().examples).map(([s,i])=>`<button data-case="${i}">${s}</button>`).join('')}</div></section><section>${controls()}</section>`;
  activate();
}
function showCase(i){
  current=i;
  const r=cases()[i],z=infer(exp().trees,r[0],true);
  const mx=Math.max(1e-8,...z.effects.map(Math.abs));
  const key=JSON.stringify(r[0]);
  el('detail').innerHTML=`<div class="cap">${protocol()} · Flow #${i+1} · ${r[2]}</div>
    <h2 style="font-size:26px;margin:9px 0">${escapeText(r[1]||'Unlabelled flow')}</h2>
    <div class="row">${outcome(r)}<b>${pct(z.score)} score &nbsp; / &nbsp; ${baseline()}% cutoff</b></div>
    <div class="rule"><h3>What moved the forest score?</h3>
    <p>Each split changes the attack share along a tree path. The average changes add up from the root score of ${pct(z.base)} to ${pct(z.score)}. Orange raises the score and blue lowers it.</p></div>
    ${z.effects.map((v,k)=>[v,k]).sort((a,b)=>Math.abs(b[0])-Math.abs(a[0])).map(([v,k])=>`<div class="impactRow"><span>${E.fields[k]} <b>${num(r[0][k])}</b></span><div class="effect"><i style="background:${v>0?'#ec8859':'#4274e5'};width:${48*Math.abs(v)/mx}%;margin-left:${v>0?50:50-48*Math.abs(v)/mx}%"></i></div><b>${pp(v)}</b></div>`).join('')}
    <small>Path contributions depend on split order. They describe the fitted model and do not establish causation. Durations and interarrival times are in microseconds.</small>
    <div class="rule"><label for="note"><b>Session note</b></label><textarea id="note" placeholder="What evidence would confirm this decision?" maxlength="1000">${escapeText(sessionNotes.get(key)||'')}</textarea>
    <div class="row"><small>Cleared when the page reloads.</small><button data-act="caseReport">Save case JSON</button></div></div>`;
  el('note').oninput=e=>sessionNotes.set(key,e.target.value);
  el('modal').showModal();el('modal').scrollTop=0;
}
function upload(){
  view.innerHTML=`<section><div class="row"><h2>Local batch inference</h2>${chip(exp().winner+' · '+baseline()+'% cutoff')}</div>
  <p>Use CICFlowMeter columns. The browser applies 48 decision trees to every row. Files stay on this device.</p>
  <div id="drop" class="drop"><h3>Drop a CSV here</h3><p>Up to 20,000 flows or 20 MB. Optional Label column. Extra columns are ignored.</p><div class="tools"><button class="solid" data-act="choose">Choose file</button><button data-act="sample">Try 100 flows</button><button data-act="template">Download example</button></div>
    <input hidden type="file" id="file" accept=".csv,text/csv"><p id="status" role="status"></p></div>
    <details><summary>Required columns and units</summary><p>${E.fields.join(' · ')}</p><p>Use counts, bytes and microseconds. Labels other than BENIGN are treated as attack labels. Leave the label blank for unknown traffic. All 12 features must be finite nonnegative measurements below 10¹².</p></details></section>
    <div id="scored"></div>`;
  const d=el('drop');
  d.ondragover=e=>{e.preventDefault();d.classList.add('over')};
  d.ondragleave=()=>d.classList.remove('over');
  d.ondrop=e=>{e.preventDefault();d.classList.remove('over');loadFile(e.dataTransfer.files[0])};
  el('file').onchange=e=>loadFile(e.target.files[0]);
  if(incoming)batch();
}
async function loadFile(file){
  if(!file)return;
  const status=el('status');
  try{
    if(file.size>20000000)throw Error('Maximum size is 20 MB.');
    status.textContent='Reading CSV…';
    const text=await file.text();
    if(status!==el('status'))return;
    scoreCSV(text,file.name);
  }catch(e){status.textContent=e.message+(incoming?' Previous results remain below.':'')}
}
function scoreCSV(text,name){
  const next=readCSV(text,E.fields);
  for(const r of next.rows)r[3]=infer(exp().trees,r[0]).score;
  incoming=next;fileName=name;offset=0;filter='all';q='';order='source';
  el('status').textContent='Scoring complete.';
  batch();
}
function batch(){
  let rows=incoming.rows;
  const labelled=rows.filter(r=>r[1]),correct=labelled.filter(r=>isAttack(r)===alertFor(r));
  el('scored').innerHTML=tiles(['Scored',num(rows.length),'Accepted rows'],['Flagged',num(rows.filter(alertFor).length),'At '+baseline()+'% cutoff'],['Skipped',num(incoming.skipped),'Invalid measurements'],['Agreement',labelled.length?pct(correct.length/labelled.length):'—',num(labelled.length)+' recorded labels'])+
  `<section><h2>${escapeText(fileName)}</h2><p style="margin-bottom:16px">${protocol()} forest · Scores are tree averages, not calibrated probabilities.</p>${controls()}</section>`;
  activate();
}
function method(){
  view.innerHTML=tiles(['Source records',num(E.raw),'Eight CSV files'],['Usable flows',num(E.valid),num(E.raw-E.valid)+' rows excluded'],['Measurements','12','No IP, port or timestamp'],['Recorded classes','15','Binary prediction target'])+
    `<div class="grid even"><section><h2>Two ways to test detection</h2>
    <h3 class="rule">01 &nbsp; Mixed days</h3><p>All five days contribute. A hash of the twelve float32 measurements groups matching vectors before the 70 / 15 / 15 bucket split. Duplicate signatures stay together, but related sessions can still span partitions.</p>
    <h3 class="rule">02 &nbsp; Friday holdout</h3><p>Monday through Thursday use 80 / 20 training and validation buckets. All valid Friday flows form the test set, including repeated patterns. The overview also reports performance after excluding flows seen by signature during earlier days.</p>
    <h3 class="rule">03 &nbsp; Model selection</h3><p>Both experiments draw 150,000 training rows without replacement. Logistic regression uses log-transformed, standardized measurements. The two forests use 48 trees and up to 160 leaves per tree. We select the forest with higher validation average precision.</p>
    <p>Each model uses the lowest integer percentage cutoff from 1 to 100 giving at most 1% false positives on validation. Neither this bound nor performance is guaranteed on a later day.</p></section>
    <section><h2>Capture inventory</h2>${table(['Day','Valid flows','Attacks','Prevalence'],E.days.map(([s,n,a])=>tr([s,num(n),num(a),pct(a/n)])))}
    <h3 class="rule">What the scores mean</h3><p>Every non-BENIGN dataset label counts as an attack. Precision is the fraction of alerts that are correct. Recall is the fraction of attacks caught. F1 is their harmonic mean. The binary target does not identify the attack family.</p>
    <p>The benchmark uses labelled 2017 lab traffic. It does not establish safety on a production network. Browser inference is separate from the Python lab’s synthetic window detector and interface counters.</p></section></div>
    <section><h2>Reproducibility</h2>${table(['Protocol','Estimator','Cutoff','Validation AP','Validation FPR','Test F1','Test FPR'],['mixed','future'].flatMap(k=>E[k].models.map(m=>tr([k==='mixed'?'Mixed days':'Friday',m.name,pct(m.threshold,0),m.validation.ap.toFixed(4),pct(m.validation.fpr),pct(m.test.f1),pct(m.test.fpr)]))))}
    <p>Python ${E.versions.python} · scikit-learn ${E.versions.sklearn} · NumPy ${E.versions.numpy} · seed ${E.seed}. See research.py and adapt.py for the reproducible runs.</p>
    <p>Source: <a href="https://www.unb.ca/cic/datasets/ids-2017.html" target="_blank" rel="noopener noreferrer">Canadian Institute for Cybersecurity, UNB</a>. I. Sharafaldin, A. H. Lashkari and A. A. Ghorbani, “Toward Generating a New Intrusion Detection Dataset and Intrusion Traffic Characterization,” ICISSP, 2018.</p>
    <p>Archive SHA-256 &nbsp; <code>${E.sha256}</code></p></section>`;
}
function download(name,text,type='text/csv'){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
function jsonFile(name,data){download(name,JSON.stringify(data,null,2),'application/json')}
function csvText(rows){
  return rows.map(r=>r.map(v=>{
    if(typeof v==='number')return String(v);
    const s=String(v);
    return '"'+(/^[\s\x00-\x1f]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'
  }).join(',')).join('\r\n')
}
const exampleCSV=()=>csvText([[...E.fields,'Label'],...E.mixed.sample.slice(0,100).map(([x,s])=>[...x,s])]);
const commands={
  close:()=>el('modal').close(),
  reset:()=>{cut=baseline();tuning()},
  next:()=>{offset+=12;list()},prev:()=>{offset-=12;list()},
  choose:()=>{el('file').value='';el('file').click()},
  sample:()=>scoreCSV(exampleCSV(),'Example · 100 mixed-day test flows'),
  template:()=>download('flows.csv',exampleCSV()),
  print:()=>window.print(),
  metrics:()=>jsonFile('SentinelAI-results.json',JSON.parse(JSON.stringify(E,(k,v)=>['trees','sample','examples','weights'].includes(k)?undefined:v))),
  export:()=>download('SentinelAI-'+split+'.csv',csvText([['flow','score','cutoff','outcome','Label',...E.fields],...shown.map(i=>{
    const r=cases()[i];return [i+1,r[3],exp().threshold,verdict(r),r[1],...r[0]]
  })])),
  caseReport:()=>{
    const [x,label,source]=cases()[current];
    jsonFile('SentinelAI-case-'+(current+1)+'.json',{split,model:exp().winner,source,recordedLabel:label,threshold:exp().threshold,fields:E.fields,x,...infer(exp().trees,x,true),note:el('note').value})
  }
};
document.addEventListener('click',e=>{
  const target=e.target.closest('button,[data-case]');
  if(!target)return;
  const d=target.dataset;
  if('page' in d){offset=0;q='';filter='all';order='source';go(+d.page)}
  else if(d.split)changeSplit(d.split);
  else if('budget' in d){chosen=+d.budget;adaptation()}
  else if('case' in d)showCase(+d.case);
  else if(d.act)commands[d.act]();
});
matchMedia('(max-width:540px)').addEventListener('change',()=>{if(page<2)plot(page===0?baseline():cut)});
cut=baseline();render();
