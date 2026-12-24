"""Local analyst decisions, model diagnostics and threshold simulation."""
import sqlite3
import numpy as np
from sklearn.metrics import f1_score,roc_auc_score,average_precision_score
from model import FIELDS

class Ledger:
    def __init__(self,path):
        self.db=sqlite3.connect(path,check_same_thread=False)
        self.db.execute("""CREATE TABLE IF NOT EXISTS decisions(
            seq INTEGER PRIMARY KEY, key TEXT, state TEXT, note TEXT,
            label INTEGER, features TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP)""")
    def save(self,key,state,note,label,features):
        if state not in ("Open","Investigating","Resolved") or len(note)>500:
            raise ValueError("Invalid status or note")
        with self.db:
            self.db.execute("INSERT INTO decisions(key,state,note,label,features) VALUES(?,?,?,?,?)",
                            (key,state,note,label,features))
    def latest(self):
        return self.db.execute("""SELECT key,state,note,label,features,created FROM decisions
            WHERE seq IN (SELECT MAX(seq) FROM decisions GROUP BY key)""").fetchall()
    def history(self,key):
        return self.db.execute("SELECT created,state,note,label FROM decisions WHERE key=? ORDER BY seq DESC LIMIT 20",(key,)).fetchall()
    def close(self):
        self.db.close()

def diagnostics(model):
    actual=model.truth!=0
    rf=1-model.rf.predict_proba(model.test)[:,0]
    ae=model.errors(model.test).mean(1)/model.cut
    results=[]
    for name,score,flag in [
        ("Forest",rf,rf>=.5),("Autoencoder",ae,ae>1),
        ("Hybrid",np.maximum(rf,ae/(1+ae)),(rf>=.5)|(ae>1))]:
        results.append(dict(name=name,auc=roc_auc_score(actual,score),
            ap=average_precision_score(actual,score),f1=f1_score(actual,flag)))
    curve=[]
    for t in range(5,100,5):
        flag=rf>=t/100
        tp=int((flag & actual).sum())
        fp=int((flag & ~actual).sum())
        curve.append([t,tp,fp,int(actual.sum())-tp])
    return dict(models=results,curve=curve)

def drift(reference,batch):
    if len(batch)<100:
        return []
    result=[]
    for i,name in enumerate(FIELDS):
        cuts=np.unique(np.quantile(reference[:,i],np.arange(.1,1,.1)))
        edges=np.r_[-np.inf,cuts,np.inf]
        def dist(x):
            counts=np.histogram(x[:,i],bins=edges)[0]+.5
            return counts/counts.sum()
        a,b=dist(reference),dist(batch)
        result.append([name,float(((a-b)*np.log(a/b)).sum())])
    return sorted(result,key=lambda r:-r[1])
