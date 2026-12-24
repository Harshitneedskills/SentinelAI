"""Recheck the frozen detector and quantify cross-domain threshold transfer."""
import json,numpy as np,pandas as pd
from pathlib import Path
from research import metrics
from prepare import ensure
from graph_lab import FlowGNN,batch,features,torch
from sklearn.metrics import precision_recall_curve
from sklearn.ensemble import RandomForestClassifier

def guard(context,x,proto):
    return (context[:,2]>=32)&(proto==6)&(x[:,1]<=3)&(x[:,2]<=3)

def counts(y,flag):
    tp=int((y&flag).sum());fp=int((~y&flag).sum())
    fn=int((y&~flag).sum());tn=int((~y&~flag).sum())
    return dict(n=len(y),cm=[tp,fp,fn,tn],precision=tp/max(1,tp+fp),recall=tp/max(1,tp+fn),
                f1=2*tp/max(1,2*tp+fp+fn),fpr=fp/max(1,tn+fp))

def verify():
    z=np.load('traffic.npz')
    data=json.loads(Path("graph.json").read_text())
    report=data['report']
    out=np.load('friday_features.npz')
    times=z['minute']
    friday=times>=5760
    cats=z['label'][friday];y=cats>0
    x=z['x'][friday];ctx=out['ctx'];pr=z['proto'][friday]
    rule=guard(ctx,x,pr)
    gnn=out['score']>=report['cut']
    flags=rule|gnn
    report['final']=counts(y,flags)
    report['guard']=counts(y,rule)
    for r in report['families']:
        mask=cats==list(z['names']).index(r[0])
        r[5:]=[int(flags[mask].sum())]
    report['blocks']=[]
    for minute in np.unique(times[friday]//15):
        k=(times[friday]//15)==minute
        report['blocks'].append([int(minute%96)*15,int(k.sum()),int(y[k].sum()),int(flags[k].sum()),int((flags[k]&~y[k]).sum())])
    # Cluster bootstrap of 15-minute blocks. This captures within-day uncertainty only.
    b=np.array(report['blocks'])
    matrix=np.array([[a-f,f,y1-a+f,n-y1-f] for _,n,y1,a,f in b])
    draw=np.random.default_rng(2028).integers(0,len(b),size=(2000,len(b)))
    tp,fp,fn,tn=matrix[draw].sum(1).T
    report['interval']=np.quantile(2*tp/np.maximum(1,2*tp+fp+fn),[.025,.975]).tolist()
    dev=times<5760
    report['guard_dev']=counts(z['label'][dev]>0,guard(features(z['src'][dev],z['dst'][dev],z['port'][dev],times[dev],z['x'][dev])[0],z['x'][dev],z['proto'][dev]))
    print(report['final'],report['guard_dev'],report['families'],flush=True)
    # Small closed-window examples for independent browser inference verification.
    examples=[]
    for m in np.unique(times[friday]):
        mask=times[friday]==m
        if 60<=mask.sum()<=500 and len(examples)<3:
            ids=np.flatnonzero(mask)
            pairs=np.r_[z['src'][friday][ids],z['dst'][friday][ids]]
            src,dst=np.split(pd.factorize(pairs)[0],2)
            ports=pd.factorize(z['port'][friday][ids])[0]
            examples.append(dict(x=x[ids].astype(int).tolist(),s=src.tolist(),d=dst.tolist(),p=ports.tolist(),proto=pr[ids].tolist(),scores=out['score'][ids].tolist()))
    data['examples']=examples
    Path('graph.json').write_text(json.dumps(data))
if __name__=='__main__':verify()
