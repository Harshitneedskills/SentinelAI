"""Portable, reproducible CICIDS2017 experiment. Run from this folder."""
import os
for var in ("OPENBLAS_NUM_THREADS","OMP_NUM_THREADS","MKL_NUM_THREADS"):
    os.environ[var]="2"
import hashlib, json, zipfile, urllib.request, sys, platform
from pathlib import Path
import numpy as np
import sklearn
from sklearn.ensemble import RandomForestClassifier, ExtraTreesClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from sklearn.metrics import roc_auc_score,average_precision_score,roc_curve,precision_recall_curve

ROOT=Path(__file__).resolve().parent
URL="https://huggingface.co/datasets/bencorn/CICIDS2017/resolve/811c007f08d693a8a8b4226c197c138391806ce6/csvs/MachineLearningCSV.zip"
SHA="c3f26274b36c837ccf28ffd2dbf4582941c30b3ee70a635c6e5b2f87c4727928"
FIELDS=["Flow Duration","Total Fwd Packets","Total Backward Packets","Total Length of Fwd Packets","Total Length of Bwd Packets","Fwd Packet Length Max","Bwd Packet Length Max","Flow IAT Max","Fwd IAT Max","SYN Flag Count","PSH Flag Count","ACK Flag Count"]
DAYS=["Monday","Tuesday","Wednesday","Thursday","Friday"]
SEED=2028
LIMIT=150000

def dataset():
    import pandas as pd
    path=ROOT/"MachineLearningCSV.zip"
    if not path.exists():
        tmp=path.with_suffix(".download")
        print("Fetching the pinned archive...",flush=True)
        urllib.request.urlretrieve(URL,tmp)
        with tmp.open('rb') as fh:
            if hashlib.file_digest(fh,'sha256').hexdigest()!=SHA:
                raise ValueError("Unexpected dataset digest")
        tmp.replace(path)
    with path.open('rb') as fh:
        if hashlib.file_digest(fh,'sha256').hexdigest()!=SHA:
            raise ValueError("Expected the pinned CICIDS2017 archive. Rename any other file first.")
    data=[]
    total=0
    with zipfile.ZipFile(path) as archive:
        for filename in sorted(archive.namelist()):
            if not filename.lower().endswith(".csv"): continue
            day=DAYS.index(Path(filename).name.split('-')[0])
            with archive.open(filename) as stream:
                for frame in pd.read_csv(stream,encoding="latin1",usecols=lambda c:c.strip() in FIELDS+["Label"],chunksize=80000):
                    total+=len(frame)
                    frame.columns=frame.columns.str.strip()
                    f=frame[FIELDS].apply(pd.to_numeric,errors='coerce').astype('float32')
                    f['category']=frame.Label.str.replace(r'Web Attack.*? (Brute Force|XSS|Sql Injection)',r'Web Attack - \1',regex=True).str.strip()
                    valid=f[FIELDS].ge(0).all(axis=1)&f[FIELDS].lt(1e12).all(axis=1)&f.category.notna()
                    f=f[valid].copy()
                    f["day"]=np.uint8(day)
                    data.append(f)
            print(filename,flush=True)
    df=pd.concat(data,ignore_index=True)
    del data
    # Assign signatures before sampling. Float32 matches the tree predictors.
    x=df[FIELDS].to_numpy(dtype='float32',copy=True)
    x[x==0]=0
    cats,names=pd.factorize(df.category,sort=True)
    assert names[0]=='BENIGN'
    days=df.day.to_numpy()
    names=names.tolist()
    del df
    h=pd.util.hash_pandas_object(pd.DataFrame(x),index=False).to_numpy()
    print(total,len(x),names,flush=True)
    return x,cats.astype('int16'),names,days,h,total

def partition(h,days,forward):
    bucket=h%100
    if forward:
        train=(days<4)&(bucket<80)
        val=(days<4)&(bucket>=80)
        test=days==4
    else:
        train=bucket<70
        val=(bucket>=70)&(bucket<85)
        test=bucket>=85
    return [np.flatnonzero(z) for z in (train,val,test)]

def counts(y,p,t):
    mask=p>=t
    tp=int((y&mask).sum())
    return [tp,int(mask.sum())-tp,int(y.sum())-tp,int((~mask&~y).sum())]

def metrics(y,p,t):
    tp,fp,fn,tn=counts(y,p,t)
    return dict(auc=float(roc_auc_score(y,p)),ap=float(average_precision_score(y,p)),
                f1=2*tp/max(1,2*tp+fp+fn),precision=tp/max(1,tp+fp),recall=tp/max(1,tp+fn),
                fpr=fp/max(1,fp+tn),n=len(y),cm=[tp,fp,fn,tn])

def threshold(y,p):
    # Grid operating point chosen only on validation.
    grid=np.arange(1,101)/100
    allowed=[t for t in grid if (p[~y]>=t).mean()<=.01]
    if not allowed:
        raise ValueError("No operating point meets the false positive constraint")
    return float(min(allowed))

def forest(name):
    cls=RandomForestClassifier if name=="Random forest" else ExtraTreesClassifier
    return cls(n_estimators=48,max_leaf_nodes=160,min_samples_leaf=3,n_jobs=2,random_state=SEED)

def curve(a,b):
    inds=np.linspace(0,len(a)-1,min(len(a),180)).astype(int)
    return np.column_stack([a[inds],b[inds]]).round(5).tolist()

def pack(clf):
    result=[]
    for estimator in clf.estimators_:
        t=estimator.tree_
        result.append([[int(t.feature[i]),float(t.threshold[i]),int(t.children_left[i]),
                       int(t.children_right[i]),float(t.value[i,0,1])] for i in range(t.node_count)])
    return result

def score(model,x):
    return np.concatenate([model.predict_proba(x[i:i+50000])[:,1] for i in range(0,len(x),50000)])

def experiment(x,cats,names,days,h,forward):
    rng=np.random.default_rng(SEED)
    train,val,test=partition(h,days,forward)
    fit=rng.choice(train,min(len(train),LIMIT),replace=False)
    y=cats>0
    models={}
    for name in ["Logistic regression","Extra trees","Random forest"]:
        if name.startswith("Logistic"):
            from sklearn.preprocessing import FunctionTransformer
            clf=make_pipeline(FunctionTransformer(np.log1p),StandardScaler(),LogisticRegression(max_iter=600))
        else:
            clf=forest(name)
        clf.fit(x[fit],y[fit])
        p=score(clf,x[val])
        t=threshold(y[val],p)
        measured=metrics(y[val],p,t)
        models[name]=(clf,t,measured)
        print(name,'validation',measured,flush=True)
    winner=max([k for k in models if k!="Logistic regression"],key=lambda k:models[k][2]["ap"])
    results=[]
    for name,(model,t,valid) in models.items():
        p=score(model,x[test])
        r=metrics(y[test],p,t)
        print(name,'test',r,flush=True)
        results.append(dict(name=name,threshold=t,validation=valid,test=r))
        if name==winner:
            prob=p
    clf,t,_=models[winner]
    truth=y[test]
    fpr,tpr,_=roc_curve(truth,prob)
    prec,rec,_=precision_recall_curve(truth,prob)
    reference=np.unique(h[np.r_[train,val]])
    unseen=~np.isin(h[test],reference)
    fam=[]
    for k,label in enumerate(names):
        rows=cats[test]==k
        if rows.any():
            fam.append([label,int(rows.sum()),int((prob[rows]>=t).sum())])
    hist=[]
    for label in (False,True):
        s=np.sort(prob[truth==label])
        hist.append((len(s)-np.searchsorted(s,np.arange(101)/100)).tolist())
    # Uniform case sample plus labelled error examples, never used in aggregate estimates.
    chosen=rng.choice(len(test),min(240,len(test)),replace=False).tolist()
    examples={}
    for title,condition in [('Missed attack',truth&(prob<t)),('False alarm',(~truth)&(prob>=t)),('Detected attack',truth&(prob>=t)),('Correct benign',(~truth)&(prob<t))]:
        ids=np.flatnonzero(condition)
        if len(ids):
            j=int(ids[np.argmin(abs(prob[ids]-t))])
            if j not in chosen:chosen.append(j)
            examples[title]=chosen.index(j)
    sample=[[x[test[i]].astype(int).tolist(),names[cats[test[i]]],DAYS[days[test[i]]],float(prob[i])] for i in chosen]
    assert all(np.array_equal(x[test[i]],r[0]) for i,r in zip(chosen,sample))
    return dict(winner=winner,models=results,fit=len(fit),train=len(train),val=len(val),
        test=len(test),threshold=t,roc=curve(fpr,tpr),pr=curve(rec,prec),hist=hist,
        families=fam,exclusive=metrics(truth[unseen],prob[unseen],t),
        overlap=int((~unseen).sum()),examples=examples,sample=sample,trees=pack(clf))

def main():
    x,cats,names,days,h,total=dataset()
    report=dict(source=URL,sha256=SHA,fields=FIELDS,raw=total,valid=len(x),seed=SEED,
        versions=dict(python=platform.python_version(),sklearn=sklearn.__version__,numpy=np.__version__),
        days=[[name,int((days==i).sum()),int(((days==i)&(cats>0)).sum())] for i,name in enumerate(DAYS)])
    for key in ['future','mixed']:
        report[key]=experiment(x,cats,names,days,h,key=='future')
    (ROOT/'evidence.json').write_text(json.dumps(report,separators=(',',':'),allow_nan=False),encoding='ascii')
    print('Saved evidence.json')
if __name__=='__main__':main()
