"""Local MLflow tracking and scheduled challenger training. No packet records logged."""
import os
os.environ.update(MLFLOW_ALLOW_FILE_STORE="true",MLFLOW_DISABLE_AGENT_HINT="1",MLFLOW_ENABLE_SYSTEM_METRICS_LOGGING="false")
from pathlib import Path
import json,hashlib,time,argparse
from research import SEED,metrics,threshold,forest,pack,score
import mlflow
import numpy as np
import pandas as pd
from prepare import ensure

HOME=Path(__file__).resolve().parent
TARGET=HOME/'data'
def configure(root=TARGET):
    root.mkdir(parents=True,exist_ok=True)
    mlflow.set_tracking_uri((root/'mlruns').as_uri())
    mlflow.set_experiment("SentinelAI")
def track_reports():
    configure()
    g=json.loads((HOME/'graph.json').read_text())['report']
    d=json.loads((HOME/'transfer.json').read_text())
    with mlflow.start_run(run_name="Graph and transfer evaluation") as run:
        mlflow.log_params(dict(seed=SEED,minutes=1,graph_train=g['train'],graph_validation=g['val'],friday=g['test']))
        for name,obj in [('graph',g['gnn']),('graph_rule',g['final']),('original',g['forest']),('cic18',d['cic18']),('unsw',d['unsw'])]:
            mlflow.log_metrics({name+'_'+k:obj[k] for k in ['precision','recall','f1','fpr']})
        mlflow.log_dict(g,'metrics.json')
        mlflow.log_artifact(str(HOME/'gnn.pt'))
        return run.info.run_id

def train(X,y,Xv,yv,root,signature,baseline):
    from graph_lab import saved_score
    configure(root)
    with mlflow.start_run(run_name='Portable detector challenger') as run:
        clf=forest('Random forest').fit(X,y)
        pred=score(clf,Xv)
        cut=threshold(yv,pred)
        m=metrics(yv,pred,cut)
        prev=metrics(yv,saved_score(Xv,baseline['trees']),baseline['cutoff'])
        accept=bool(m['fpr']<=.01 and m['f1']>=prev['f1']+0.001)
        mlflow.log_params(dict(seed=SEED,input_hash=signature,training=len(X),validation=len(yv),accepted=accept))
        mlflow.log_metrics(dict(threshold=cut,validation_f1=m['f1'],incumbent_f1=prev['f1'],validation_fpr=m['fpr']))
        candidate=dict(trees=pack(clf),cutoff=cut,run=run.info.run_id)
        mlflow.log_dict(candidate,'candidate.json')
        info=dict(id=run.info.run_id,hash=signature,accepted=accept,validation=m,previous=prev)
        if accept:
            new=root/'challenger.tmp'
            new.write_text(json.dumps(candidate))
            new.replace(root/'active.json')
        (root/'last-run.json').write_text(json.dumps(info))
        return info

def cycle(initial=False):
    """Inputs are independently verified new flows only. Fixed validation is never fitted."""
    folder=TARGET/'reviewed'
    folder.mkdir(parents=True,exist_ok=True)
    files=sorted(folder.glob('*.csv'))
    if not files and not initial:
        return 'Waiting for reviewed CSV files.'
    signature=hashlib.sha256(b''.join(hashlib.sha256(f.read_bytes()).digest() for f in files)).hexdigest()
    log=TARGET/'last-run.json'
    if log.exists() and json.loads(log.read_text())['hash']==signature:
        return 'Training inputs unchanged.'
    z=np.load(HOME/'traffic.npz')
    times=z['minute']
    src=z['x'][:,:5];targets=z['label']>0
    fit_indices=np.random.default_rng(SEED).choice(np.flatnonzero((times<5760)&(times%5!=0)),150000,replace=False)
    valid=(times<5760)&(times%5==0)
    x,y=src[fit_indices],targets[fit_indices]
    if files:
        from research import FIELDS
        cols=FIELDS[:5]
        df=pd.concat([pd.read_csv(f,usecols=cols+['Label']) for f in files])
        df['Label']=df.Label.str.strip().str.upper()
        if not df.Label.isin(['BENIGN','ATTACK']).all():
            raise ValueError("Reviewed labels must be BENIGN or ATTACK.")
        if (df.groupby(cols).Label.nunique()>1).any():
            raise ValueError("Contradictory labels in reviewed CSV.")
        df=df.drop_duplicates(cols)
        extra=df[cols].to_numpy('float32')
        if not np.isfinite(extra).all() or (extra<0).any() or (extra>=1e12).any():
            raise ValueError("Invalid measurement")
        def hashes(v):return pd.util.hash_pandas_object(pd.DataFrame(v),index=False)
        keep=~hashes(extra).isin(hashes(src[valid|(times>=5760)])).to_numpy()
        if keep.sum()<100:return 'Need at least 100 distinct new rows outside validation and Friday.'
        x=np.vstack([x,extra[keep]])
        y=np.r_[y,(df.Label.to_numpy()[keep]=='ATTACK')]
    path=TARGET/'active.json'
    if not path.exists():path=HOME/'portable_forest.json'
    return train(x,y,src[valid],targets[valid],TARGET,signature,json.loads(path.read_text()))

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--watch',action='store_true')
    p.add_argument('--initial',action='store_true')
    p.add_argument('--reports',action='store_true')
    args=p.parse_args()
    if args.reports: print(track_reports())
    while True:
        try:
            print(cycle(args.initial),flush=True)
        except Exception as exc:
            if not args.watch:raise
            print('Skipped cycle:',str(exc),flush=True)
        if not args.watch:break
        time.sleep(300)
