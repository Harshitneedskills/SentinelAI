/* Two-hop message passing. A batch is a single, completed minute. */
function graphPredict(model,b){
  const w=model.weights,n=b.x.length;
  function linear(x,key,relu=true){
    return w[key+'.weight'].map((row,j)=>{
      let v=w[key+'.bias'][j];
      for(let i=0;i<x.length;i++)v+=row[i]*x[i];
      return relu?Math.max(0,v):v;
    });
  }
  const edges=b.x.map(x=>linear(linear(x.map((v,i)=>Math.log1p(v)/model.scale[i]),'edge.0'),'edge.2'));
  const sources=new Map(),services=new Map(),span=new Map(),freq=new Map();
  function add(map,k,h){
    if(!map.has(k))map.set(k,{cnt:0,sum:Array(12).fill(0)});
    const z=map.get(k);z.cnt++;
    h.forEach((v,j)=>z.sum[j]+=v);
    return z;
  }
  const links=edges.map((h,i)=>{
    const pair=b.s[i]+'|'+b.d[i],port=b.p[i],service=b.d[i]+'|'+port;
    const signature=[pair,port,b.x[i][3],b.x[i][1]].join('|');
    if(!span.has(pair))span.set(pair,new Set());
    span.get(pair).add(port);
    freq.set(signature,(freq.get(signature)||0)+1);
    return [add(sources,b.s[i],h),add(services,service,h),pair,signature];
  });
  const mean=z=>z.sum.map(v=>v/z.cnt);
  return links.map(([s,d,p,k],i)=>{
    const width=span.get(p).size;
    const context=[s.cnt,d.cnt,width,freq.get(k)].map(x=>Math.log1p(x)/10);
    const hidden=linear([...edges[i],...mean(s),...mean(d),...context],'head.0');
    const prob=1/(1+Math.exp(-linear(hidden,'head.2',false)[0]));
    const guard=width>=32&&b.proto[i]===6&&b.x[i][1]<=3&&b.x[i][2]<=3;
    return {prob,guard,width,alert:guard||prob>=model.report.cut};
  });
}
if(typeof module!=='undefined')module.exports={graphPredict};
