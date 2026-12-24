'use strict'
const $=id=>document.getElementById(id)
const esc=x=>String(x).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const colors=['#54e1bd','#ffbf70','#ff8291','#ac94ff','#7daaff']
const pct=x=>(100*x).toFixed(1)+'%',num=x=>x.toLocaleString('en-US')
const badge=(s,c)=>`<span class="tag" style="color:`+c+';background:'+c+'17">'+esc(s)+'</span>'
const bar=(v,c=colors[0])=>'<div class="track"><div style="background:'+c+';width:'+Math.min(100,Math.abs(v)*100)+'%"></div></div>'
const card=(title,value,hint,c='#edf3ff')=>'<article><small>'+title+'</small><strong style="color:'+c+'">'+value+'</strong><small>'+hint+'</small></article>'
const cards=(...items)=>'<div class="cards">'+items.map(r=>card(...r)).join('')+'</div>'
const line=(a,b)=>'<div class="line"><span>'+a+'</span><b>'+b+'</b></div>'
const pages=['Overview','Investigations','Live traffic','Model lab','Data quality','CICIDS2017']
const icons=['M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z','M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6','M2 12h5l3-9 4 18 3-9h5','M9 3h6M10 3v7L4 20h16L14 10V3M8 14h8','M4 20V10M10 20V4M16 20v-7M22 20H2','M4 4h16v16H4zM4 10h16M10 10v10']
let data,raw='',name='Synthetic demo',page=0,busy=false,filter=-1,state='',search='',sort='error',offset=0,lab,caseToken=0
let samples=[],paused=false,telemetry='Collecting samples',spikes=[]
$('nav').innerHTML=pages.map((p,i)=>'<button data-page="'+i+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="'+icons[i]+'"/></svg>'+p+'</button>').join('')
async function request(path,body){
 const response=await fetch(path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 const d=await response.json()
 if(!response.ok)throw Error(d.error||'Request failed')
 return d
}
async function load(csv='',title='Synthetic demo',review={}){
 if(busy)return
 busy=true
 $('message').textContent=review.id?'Saving decision…':'Scoring batch…'
 try{
 const result=await request('/score',{csv,...review})
 data=result;raw=csv;name=title;lab=null
 $('source').textContent=name+'   ·   '+num(data.rows.length)+' windows   ·   '+data.count+' saved labels'
 $('message').textContent=review.id?'Decision saved':''
 if(!review.id){offset=0;filter=-1;state=search='';page=0}
 $('drawer').close();render()
 }catch(e){$('message').textContent=e.message;if($('caseError'))$('caseError').textContent=e.message}
 finally{busy=false}
}
function render(){
 if(!data)return
 $('title').textContent=$('crumb').textContent=pages[page]
 document.querySelectorAll('nav button').forEach((b,i)=>b.classList.toggle('on',i===page))
 $('export').hidden=page>1
 ;[overview,queue,live,modelLab,quality,cic][page]()
}
function navigate(i){page=i;render();window.scrollTo(0,0)}
function alerts(){return data.rows.filter(r=>r.label!==0)}
function overview(){
 const a=alerts(),n=data.rows.length,m=data.metrics,open=a.filter(r=>r.state!=='Resolved')
 let angle=0
 const count=data.labels.map((s,i)=>data.rows.filter(r=>r.label===i).length)
 const stops=count.map((v,i)=>colors[i]+' '+angle+'% '+(angle+=100*v/n)+'%')
 $('view').innerHTML=cards(['Flagged windows',num(a.length),pct(a.length/n)+' of batch',colors[2]],['Awaiting resolution',num(open.length),'Flagged and unresolved',colors[1]],['Unknown patterns',num(count[4]),'Autoencoder alerts',colors[4]],['Macro-F1',m.f1.toFixed(3),'Synthetic · known classes',colors[0]])+
 '<div class="pair"><section><div class="line"><h2>Interface activity</h2><button class="link" data-page="2">Live view ↗</button></div>'+trafficPanel()+'</section>'+
 '<section><h2>Prediction mix</h2><p>Select a class to inspect its windows.</p><div class="mix"><div class="ring" style="background:conic-gradient('+stops.join(',')+')"><div><strong>'+pct(a.length/n)+'</strong><small>flagged</small></div></div><div>'+
 count.map((v,i)=>'<button class="line" data-filter="'+i+'"><span style="color:'+colors[i]+'">● &nbsp;'+data.labels[i]+'</span><b>'+num(v)+'</b></button>').join('')+'</div></div></section></div>'+
 '<section><div class="line"><h2>Unresolved alerts</h2><button class="link" data-filter="-1">All alerts →</button></div><p>Highest reconstruction error first</p>'+table(open.sort((a,b)=>b.ratio-a.ratio).slice(0,6))+'</section>'
 plot()
}
function trafficPanel(){
 return '<div class="legend"><span style="color:#54e1bd" id="rx">Receive</span><span style="color:#7daaff" id="tx">Send</span></div><svg aria-label="Recent receive and send rates" class="chart" id="plot" viewBox="0 0 600 150" preserveAspectRatio="none"></svg><div class="line"><small id="status"></small><small id="scale"></small></div>'
}
function table(rows){
 if(!rows.length)return '<p class="empty">No matching windows.</p>'
 return '<div class="scroll"><table><thead><tr><th>Window</th><th>Prediction</th><th>RF threat</th><th>Error / limit</th><th>Largest residual</th><th>Status</th></tr></thead><tbody>'+rows.map(r=>'<tr tabindex="0" data-row="'+r.id+'"><td>#'+String(r.id).padStart(4,'0')+'</td><td>'+badge(data.labels[r.label],colors[r.label])+'</td><td>'+pct(r.vote)+'</td><td>'+r.ratio.toFixed(2)+'×</td><td>'+r.driver+'</td><td>'+r.state+' &nbsp; ›</td></tr>').join('')+'</tbody></table></div>'
}
function filtered(){
 return data.rows.filter(r=>(filter===-2||(filter===-1?r.label!==0:r.label===filter))&&(!state||state===r.state)&&[r.id,r.driver,r.note,data.labels[r.label]].join(' ').toLowerCase().includes(search.toLowerCase())).sort((a,b)=>sort==='error'?b.ratio-a.ratio:sort==='score'?b.vote-a.vote:a.id-b.id)
}
function options(values,selected){return values.map(([v,l])=>'<option value="'+v+'" '+(v===selected?'selected':'')+'>'+l+'</option>').join('')}
const states=['Open','Investigating','Resolved'].map(v=>[v,v])
function queue(){
 $('view').innerHTML='<section><div class="line"><input id="query" placeholder="Search ID, feature or note" value="'+esc(search)+'"><select id="type">'+options([[-1,'Alerts only'],[-2,'All windows'],...data.labels.map((s,i)=>[i,s])],filter)+'</select><select id="state">'+options([['','All statuses'],...states],state)+'</select><select id="sort">'+options([['error','Highest error'],['score','Highest RF threat'],['id','Window ID']],sort)+'</select></div><div id="results"></div></section>'
 $('query').oninput=e=>{search=e.target.value;offset=0;results()}
 $('type').onchange=e=>{filter=+e.target.value;offset=0;results()}
 $('state').onchange=e=>{state=e.target.value;offset=0;results()}
 $('sort').onchange=e=>{sort=e.target.value;offset=0;results()}
 results()
}
function results(){
 const rows=filtered()
 if(offset>=rows.length)offset=0
 $('results').innerHTML=table(rows.slice(offset,offset+15))+'<div class="line block"><small>'+ (rows.length?offset+1:0)+'–'+Math.min(rows.length,offset+15)+' of '+rows.length+'</small><div class="actions"><button id="prev" '+(!offset?'disabled':'')+'>Previous</button><button id="next" '+(offset+15>=rows.length?'disabled':'')+'>Next</button></div></div>'
 $('prev').onclick=()=>{offset-=15;results()};$('next').onclick=()=>{offset+=15;results()}
}
function attribution(d,fields){
 return '<h3>SHAP · forest score</h3><p>Baseline '+pct(d.base)+' → prediction '+pct(d.score)+'</p>'+d.phi.map((v,i)=>[v,i]).sort((a,b)=>Math.abs(b[0])-Math.abs(a[0])).map(([v,i])=>line(fields[i]+(d.x?' · '+d.x[i]:''),(v>0?'+':'')+(100*v).toFixed(2)+' pp')+bar(v,v>0?colors[2]:colors[0])).join('')+'<small>Contributions in percentage points relative to 32 training rows. The autoencoder is separate.</small>'
}
async function inspect(id){
 let r=data.rows[id-1],token=++caseToken
 $('case').innerHTML='<small>WINDOW #'+id+'</small><h1>'+data.labels[r.label]+'</h1><p>RF threat '+pct(r.vote)+' · Error '+r.ratio.toFixed(2)+'× threshold</p>'+data.fields.map((s,i)=>line(s===r.driver?'<em>'+s+' · largest residual</em>':s,r.x[i])).join('')+
 '<div class="block"><h2>Analyst decision</h2><p>Saved locally for all identical feature vectors. Removing a label also removes its training weight.</p><div class="line"><select id="decision">'+options(states,r.state)+'</select><select id="label">'+options([[-1,'No training label'],...data.labels.slice(0,4).map((s,i)=>[i,s])],r.review)+'</select></div><textarea maxlength="500" placeholder="Investigation notes" id="note">'+esc(r.note)+'</textarea><button class="primary" id="save">Save decision</button><p id="caseError"></p></div><div id="explanation">Computing contributions…</div><div class="block" id="history"></div>'
 $('drawer').showModal();$('drawer').scrollTop=0
 $('save').onclick=()=>{ $('save').textContent='Saving…';load(raw,name,{id,state:$('decision').value,label:+$('label').value,note:$('note').value}).finally(()=>{if(token===caseToken)$('save').textContent='Save decision'})}
 try{
 let [d,h]=await Promise.all(['/explain','/history'].map(path=>request(path,{id,csv:raw})))
 if(token!==caseToken)return
 $('explanation').innerHTML=attribution(d,data.fields)
 $('history').innerHTML='<h2>Decision history</h2>'+ (h.map(([date,s,n,k])=>'<p>'+date+' UTC · '+s+' · '+(data.labels[k]||'Unlabelled')+'</p>'+esc(n)).join('')||'<p>No previous decisions.</p>')
 }catch(e){if(token===caseToken)$('explanation').textContent=e.message}
}
async function packetStatus(){
 const panel=$('packetStatus')
 if(!panel)return
 try{
  const {sensor:s,training:t}=await request('/monitor')
  panel.innerHTML='<h2>Packet inference</h2>'+(s?'<p>'+esc(s.mode)+' · last update '+new Date(s.updated*1000).toLocaleString()+' · '+esc(s.model)+'</p>'+
   line('Packet updates',num(s.packets))+line('Flagged updates',num(s.flagged_updates))+line('Latest score',pct(s.latest_score))+line('Completed flows',num(s.closed_flows))+line('Graph alerts',num(s.graph_alerts))+line('Discarded updates',num(s.overflow)):'<p>Run python sensor.py for an offline check or use the optional live sensor.</p>')+
   '<div class="block"><h2>MLflow retraining</h2>'+(t?'<p>'+esc(t.id)+' · '+(t.accepted?'Promoted':'Retained existing model')+'</p>'+line('Validation F1',pct(t.validation.f1))+line('False positive rate',pct(t.validation.fpr)):'<p>No local retraining run recorded.</p>')+'</div>'
 }catch{panel.textContent='Monitor unavailable.'}
}
function live(){
 $('view').innerHTML='<section class="wide" id="packetStatus"></section><section class="wide"><div class="line"><h2>Network throughput</h2><button id="pause">'+(paused?'Resume':'Pause')+'</button></div><p>Host or container totals sampled every two seconds. Volume spikes are independent of batch threat scores.</p>'+trafficPanel()+'</section><section><h2>Recent spikes</h2><p>Trailing median plus six scaled median absolute deviations, with a minimum increase of 64 KiB/s.</p><div id="spikes"></div></section>'
 packetStatus();$('pause').onclick=()=>{paused=!paused;live()};plot()
}
function plot(){
 if(!$('plot'))return
 $('status').textContent=paused?'Paused':telemetry
 const max=Math.max(1,...samples.flat())
 $('scale').textContent='Peak scale '+max.toFixed(1)+' KiB/s'
 if(samples.length){
 let recent=samples.at(-1)
 $('rx').textContent='● Receive '+recent[0].toFixed(1)+' KiB/s'
 $('tx').textContent='● Send '+recent[1].toFixed(1)+' KiB/s'
 if(samples.length===1){$('plot').innerHTML='<text x="200" y="82" fill="#99abc0">Collecting traffic samples...</text>';return}
 $('plot').innerHTML=[0,1].map(i=>{
 const c=colors[i?4:0],start=0
 const points=samples.map((r,j)=>(start+j*600/Math.max(1,samples.length-1))+','+(148-r[i]*142/max)).join(' ')
 return '<polygon fill="'+c+'" fill-opacity=".08" points="'+start+',150 '+points+' 600,150"/><polyline stroke-width="2" fill="none" stroke="'+c+'" points="'+points+'"/>'
 }).join('')
 }
 if($('spikes'))$('spikes').innerHTML=spikes.map(r=>line(...r)).join('')||'<p>No spikes recorded this session.</p>'
}
async function tick(){
 try{
 if(!paused){
 const {rates}=await request('/live')
 if(rates){
 let med=x=>x.slice().sort((a,b)=>a-b)[Math.floor(x.length/2)]
 telemetry='Learning baseline · '+(samples.length+1)+'/15'
 if(samples.length>=15){
 const flags=['Receive','Send'].filter((s,i)=>{
 const vals=samples.map(v=>v[i]),mid=med(vals)
 return rates[i]>mid+Math.max(64,8.8956*med(vals.map(v=>Math.abs(v-mid))))
 })
 telemetry=flags.length?flags.join(' + ')+' spike':'Within recent range'
 if(flags.length){spikes.unshift([new Date().toLocaleTimeString()+' · '+telemetry,rates.map(v=>v.toFixed(1)).join(' / ')+' KiB/s']);spikes.length=Math.min(spikes.length,25)}
 }
 samples.push(rates);if(samples.length>60)samples.shift()
 }
 }
 }catch{telemetry='Interface counters unavailable'}
 plot();packetStatus();setTimeout(tick,2000)
}
async function modelLab(){
 let m=data.metrics
 $('view').innerHTML='<p>2,500 synthetic holdout windows · Imported batches do not change this evaluation. Saved training labels can change the forest.</p><div id="lab"></div>'
 const el=$('lab')
 try{
 const d=lab||await request('/lab',{})
 if(el!==$('lab'))return
 lab=d
 el.innerHTML='<div class="pair"><section><h2>Binary threat detection</h2><div class="scroll"><table><tr><th>Model</th><th>ROC-AUC</th><th>Avg precision</th><th>F1</th></tr>'+d.models.map(r=>'<tr><td>'+r.name+'</td><td>'+r.auc.toFixed(3)+'</td><td>'+r.ap.toFixed(3)+'</td><td>'+r.f1.toFixed(3)+'</td></tr>').join('')+'</table></div><p>Hybrid flags either a forest score ≥ 50% or an error above the anomaly limit. This binary rule differs from the multiclass queue.</p></section><section><h2>Forest threshold simulator</h2><p>Preview only · no changes to predictions</p><input aria-label="Threat threshold" id="threshold" type="range" min="5" max="95" step="5" value="50"><div id="impact"></div></section></div>'+
 '<section><div class="line"><h2>Multiclass confusion matrix</h2><button class="link" id="report">Export metrics ↓</button></div><p>Rows are actual classes. Columns are predictions. Unknown represents the withheld outbound pattern.</p><div class="scroll"><table><tr><th>Actual</th>'+data.labels.map(l=>'<th>'+l+'</th>').join('')+'</tr>'+m.matrix.map((row,i)=>'<tr><td>'+data.labels[i]+'</td>'+row.map((v,j)=>'<td style="background:rgba('+(i===j?'60,210,171':'255,120,135')+','+Math.sqrt(v/row.reduce((a,b)=>a+b))*.42+')">'+v+'</td>').join('')+'</tr>').join('')+'</table></div><p>False alarms '+pct(m.fp)+' · Withheld pattern flagged '+pct(m.recall)+' · Known-class macro-F1 '+m.f1.toFixed(3)+'</p></section>'
 $('threshold').oninput=()=>{
 let [t,tp,fp,fn]=d.curve[$('threshold').value/5-1]
 $('impact').innerHTML=line('Threshold',t+'%')+line('Detected attacks',tp)+line('False alarms',fp)+line('Missed attacks',fn)
 };$('threshold').oninput()
 $('report').onclick=()=>download('synthetic-metrics.json',JSON.stringify({source:'Synthetic holdout',...m,...d},null,2),'application/json')
 }catch(e){el.textContent=e.message}
}
function quality(){
 let n=data.rows.length,unique=new Set(data.rows.map(r=>r.x.join(','))).size
 $('view').innerHTML='<div class="pair"><section><h2>Feature drift</h2><p>Population stability index against synthetic training data. Higher values indicate a larger distribution change. Differences alone do not establish a threat.</p>'+
 (data.drift.map(([k,v])=>line(k,v.toFixed(3))+bar(v,v>=.25?colors[2]:v>=.1?colors[1]:colors[0])).join('')||'<p>At least 100 windows required.</p>')+
 '<small>Heuristic markers · amber ≥ 0.10 · red ≥ 0.25</small></section><section><h2>Batch validation</h2><p>Exact duplicates share analyst decisions.</p>'+line('Accepted rows',n)+line('Unique vectors',unique)+line('Repeated rows',n-unique)+line('Missing values',0)+'<h3>CSV requirements</h3><p>One row per source per five-minute window. Use nonnegative finite values. Maximum 5,000 rows and 1.9 MB.</p><a href="/sample.csv" download>Download template ↓</a></section></div><section><h2>Feature summary</h2><div class="scroll"><table><tr><th>Feature</th><th>Min</th><th>Median</th><th>P95</th><th>Max</th></tr>'+data.fields.map((k,i)=>{
 let a=data.rows.map(r=>r.x[i]).sort((a,b)=>a-b)
 return '<tr><td>'+k+'</td>'+[0,.5,.95,1].map(q=>'<td>'+num(a[Math.round((n-1)*q)])+'</td>').join('')+'</tr>'
 }).join('')+'</table></div></section>'
}
function cic(){
 $('view').innerHTML='<section><h2>Optional six-feature benchmark</h2><p><a href="/">Open the 12-feature benchmark</a> for the bundled results. Run Train-CIC.bat for this optional six-feature comparison. This binary classifier uses six CIC flow measurements and an 80/20 stratified split. The overview uses the separate window model.</p><div class="actions"><label>Holdout row &nbsp;<input id="index" type="number" min="1" step="1" value="1" style="width:110px"></label><button class="primary" id="inspect">Inspect flow</button></div><div id="bench"></div></section>'
 $('inspect').onclick=async()=>{
 const el=$('bench');el.textContent='Loading benchmark…'
 try{
 let d=await request('/benchmark',{index:+$('index').value-1})
 if(el!==$('bench'))return
 $('index').max=d.holdout
 const [[tn,fp],[fn,tp]]=d.matrix
 el.innerHTML='<div class="block">'+cards(['Training',num(d.training),'flows'],['Holdout',num(d.holdout),'flows'],['Average precision',d.ap.toFixed(3),'attack class'],['Macro-F1',d.report['macro avg']['f1-score'].toFixed(3),'binary'])+'<p>TN '+tn+' · FP '+fp+' · FN '+fn+' · TP '+tp+'</p>'+line('Actual '+(d.actual?'attack':'benign'),'Predicted '+(d.score>=.5?'attack':'benign'))+attribution(d,d.fields)+'</div>'
 }catch(e){el.textContent=e.message}
 }
}
function download(file,content,type){
 const a=document.createElement('a');a.download=file;a.href=URL.createObjectURL(new Blob([content],{type}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)
}
$('export').onclick=()=>{
 if(!data)return
 const rows=page===1?filtered():data.rows
 download('sentinel-windows.csv',['window,prediction,rf_threat,error_ratio,status,training_label,'+data.fields.join(','),...rows.map(r=>[r.id,data.labels[r.label],r.vote,r.ratio,r.state,data.labels[r.review]||'',...r.x].join(','))].join('\n'),'text/csv')
}
document.addEventListener('click',e=>{
 let b=e.target.closest('[data-page],[data-filter],[data-row]')
 if(!b||!data)return
 if(b.hasAttribute('data-page'))navigate(+b.dataset.page)
 if(b.hasAttribute('data-filter')){filter=+b.dataset.filter;offset=0;search=state='';navigate(1)}
 if(b.hasAttribute('data-row'))inspect(+b.dataset.row)
})
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('[data-row],#upload'))e.target.click()})
$('close').onclick=()=>$('drawer').close()
$('reset').onclick=()=>load()
$('file').onchange=async e=>{
 let f=e.target.files[0];if(!f)return
 e.target.value=''
 if(!f.size||f.size>1900000){$('message').textContent='Choose a nonempty CSV under 1.9 MB';return}
 load(await f.text(),f.name)
}
load();tick()
