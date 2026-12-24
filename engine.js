/* Prediction works with no network, WebAssembly, CDN or server. */
function infer(trees,input,trace=false){
  const x=input.map(Math.fround),effects=trace?x.map(()=>0):null;
  let total=0,base=0;
  for(const tree of trees){
    let node=tree[0];
    base+=node[4];
    while(node[0]>=0){
      const k=node[0],next=tree[x[k]<=node[1]?node[2]:node[3]];
      if(trace)effects[k]+=(next[4]-node[4])/trees.length;
      node=next;
    }
    total+=node[4];
  }
  return {score:total/trees.length,base:base/trees.length,effects};
}

function readCSV(text,fields,limit=20000){
  // Quoted fields, doubled quotes, UTF-8 BOM and CRLF.
  let row=[],s='',quoted=false,cols=null,label,skipped=0,rows=[],number=0;
  function flush(){
    if(row.every(x=>!x.trim()))return;
    if(!cols){
      const header=row.map(x=>x.trim().toLowerCase());
      cols=fields.map(f=>header.indexOf(f.toLowerCase()));
      label=header.indexOf('label');
      if(cols.includes(-1))throw Error('Missing columns: '+fields.filter((f,i)=>cols[i]<0).join(', '));
      if(fields.some(f=>header.filter(v=>v===f.toLowerCase()).length>1))throw Error('Duplicate measurement column.');
      return;
    }
    if(++number>limit)throw Error('Use at most '+limit.toLocaleString()+' data rows.');
    let x=cols.map(k=>{
      const v=(row[k]||'').trim();
      if(!/^[+]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(v))return NaN;
      return Number(v);
    });
    if(!x.every(v=>v>=0&&v<1e12&&Math.fround(v)<1e12)){skipped++;return}
    rows.push([x,(row[label]||'').trim().slice(0,80),'CSV '+number]);
  }
  for(let i=0;i<text.length;i++){
    let c=text[i];
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){s+='"';i++}else quoted=!quoted;
    }else if(!quoted&&(c===','||c==='\n'||c==='\r')){
      row.push(s);s='';
      if(c!==','){flush();row=[];if(c==='\r'&&text[i+1]==='\n')i++}
    }else s+=c;
  }
  if(quoted)throw Error('Unclosed CSV quotation.');
  row.push(s);flush();
  if(!rows.length)throw Error('No valid flow records found.');
  return {rows,skipped};
}
function measure(h,t){
  const [neg,pos]=h,fp=neg[t],tp=pos[t],tn=neg[0]-fp,fn=pos[0]-tp;
  return {tp,fp,tn,fn,precision:tp/Math.max(1,tp+fp),recall:tp/Math.max(1,tp+fn),
    f1:2*tp/Math.max(1,2*tp+fp+fn),fpr:fp/Math.max(1,fp+tn)};
}
if(typeof module!=='undefined')module.exports={infer,readCSV,measure};
