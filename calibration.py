"""Separate labelled-target calibration trial, grouped by the same five measurements."""
from prepare import ensure
import json,numpy as np,pandas as pd
from pathlib import Path
from graph_lab import saved_score
from sklearn.metrics import precision_recall_curve
from research import metrics

def recalibrate():
    model=json.loads(Path('portable_forest.json').read_text())
    data=json.loads(Path('transfer.json').read_text())
    for name,target,fields,key in [
        ('unsw.csv','label',['dur','spkts','dpkts','sbytes','dbytes'],'unsw'),
        ('cic18.csv','Label',['Flow Duration','Tot Fwd Pkts','Tot Bwd Pkts','TotLen Fwd Pkts','TotLen Bwd Pkts'],'cic18')]:
        df=pd.read_csv(ensure(name),usecols=fields+[target],low_memory=False)
        x=df[fields].to_numpy(dtype='float64',copy=True)
        if key=='unsw': x[:,0]*=1e6
        x=x.astype('float32')
        y=~df[target].astype(str).str.upper().isin(['BENIGN','0']).to_numpy()
        assert np.isfinite(x).all() and (x>=0).all()
        p=saved_score(x,model['trees'])
        assert metrics(y,p,model['cutoff'])['cm']==data[key]['cm']
        dev=(pd.util.hash_pandas_object(pd.DataFrame(x),index=False).to_numpy()%10)==0
        a,b,ts=precision_recall_curve(y[dev],p[dev])
        t=float(ts[np.argmax(2*a[:-1]*b[:-1]/np.maximum(1e-12,a[:-1]+b[:-1]))])
        test=~dev
        result=dict(threshold=t,calibration=int(dev.sum()),after=metrics(y[test],p[test],t),
                    before=metrics(y[test],p[test],model['cutoff']),always_positive=float(2*y[test].mean()/(1+y[test].mean())))
        print(key,result,flush=True)
        data[key]['local']=result
    Path('transfer.json').write_text(json.dumps(data,indent=2))
if __name__=='__main__':recalibrate()
