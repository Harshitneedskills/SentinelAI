"""Exploratory label-budget experiment. The initial Friday result remains unchanged."""
from research import ROOT,SEED,LIMIT,forest,partition,metrics,score,dataset
import numpy as np
import json

def pilot(x,cats,names,days,h,total):
    train,val,test=partition(h,days,True)
    fit=np.random.default_rng(SEED).choice(train,min(len(train),LIMIT),replace=False)
    # Separate pilot signatures on Friday, then reveal a nested random subset of labels.
    pool=test[h[test]%10==0]
    held=test[h[test]%10!=0]
    draw=np.random.default_rng(101).choice(pool,2500,replace=False)
    assert not np.intersect1d(h[pool],h[held]).size
    y=cats>0
    report=json.loads((ROOT/'evidence.json').read_text())
    name=report["future"]["winner"]
    t=report["future"]["threshold"]
    runs=[]
    for n in [0,100,500,2500]:
        use=np.r_[fit,draw[:n]]
        weights=np.r_[np.ones(len(fit)),np.full(n,20.)]
        clf=forest(name).fit(x[use],y[use],sample_weight=weights)
        pr=score(clf,x[held])
        families=[]
        for j,label in enumerate(names):
            part=cats[held]==j
            if part.any():
                families.append([label,int(part.sum()),int((pr[part]>=t).sum())])
        item=dict(budget=n,positives=int(y[draw[:n]].sum()),metrics=metrics(y[held],pr,t),families=families)
        print(item,flush=True)
        runs.append(item)
    report['pilot']=dict(pool=len(pool),held=len(held),weight=20,seed=101,runs=runs)
    (ROOT/'evidence.json').write_text(json.dumps(report,separators=(',',':'),allow_nan=False),encoding='ascii')

if __name__=="__main__":pilot(*dataset())
