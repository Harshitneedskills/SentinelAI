"""Out-of-domain evaluation. The target labels are used for metrics only."""
from research import SEED,forest,metrics,threshold,pack,score
from prepare import ensure,SOURCES
import pandas as pd
import numpy as np
import json
from pathlib import Path

def external(source,model,cut):
    cols=['Flow Duration','Tot Fwd Pkts','Tot Bwd Pkts','TotLen Fwd Pkts','TotLen Bwd Pkts'] if source=='cic18.csv' else ['dur','spkts','dpkts','sbytes','dbytes']
    target='Label' if source=='cic18.csv' else 'label'
    df=pd.read_csv(ensure(source),usecols=cols+[target],low_memory=False)
    x=df[cols].apply(pd.to_numeric,errors='coerce').to_numpy(dtype='float64',copy=True)
    if target=='label':x[:,0]*=1e6
    valid=np.isfinite(x).all(1)&(x>=0).all(1)&(x<1e12).all(1)&df[target].notna().to_numpy()
    labels=df[target][valid].astype(str).str.upper()
    y=~labels.isin(['0','BENIGN']).to_numpy()
    p=score(model,x[valid])
    return dict(**metrics(y,p,cut),raw=len(df),attacks=int(y.sum()),hash=SOURCES[source][1],source=SOURCES[source][0])
def run():
    data=np.load('traffic.npz')
    t=data['minute']
    x=data['x'][:,:5];y=data['label']>0
    val=(t<5760)&(t%5==0)
    fit=np.random.default_rng(SEED).choice(np.flatnonzero((t<5760)&~val),150000,replace=False)
    model=forest('Random forest').fit(x[fit],y[fit])
    cut=threshold(y[val],score(model,x[val]))
    friday=t>=5760
    result=dict(cutoff=cut,friday=metrics(y[friday],score(model,x[friday]),cut))
    for name,key in [('cic18.csv','cic18'),('unsw.csv','unsw')]:
        result[key]=external(name,model,cut)
    print(result)
    Path("transfer.json").write_text(json.dumps(result,indent=2))
    Path("portable_forest.json").write_text(json.dumps(dict(trees=pack(model),cutoff=cut),separators=(',',':')))
if __name__=='__main__':run()
