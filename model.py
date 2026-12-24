import os
os.environ["OPENBLAS_NUM_THREADS"] = "1"
os.environ["OMP_NUM_THREADS"] = "1"
import csv, json
from pathlib import Path
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import f1_score, confusion_matrix, roc_auc_score

FIELDS = ["flows", "destinations", "failed_logins", "outbound_mb", "inbound_mb", "duration_s"]
LABELS = ["Normal", "Scan", "Login abuse", "Flood", "Unknown"]
ROOT = Path(__file__).resolve().parent

def simulate(n, seed):
    rng = np.random.default_rng(seed)
    y = rng.choice(5, n, p=[.74,.08,.07,.08,.03] if seed > 2 else [.79,.07,.07,.07,0])
    centers = np.array([[35,6,1,4,12,35],[130,80,1,2,3,6],
                        [60,4,28,2,3,12],[600,3,1,40,5,4],[30,3,1,460,2,220]])
    x = rng.lognormal(np.log(centers[y]), .85)
    x[:,:3] = np.round(x[:,:3])
    x[:,1] = np.minimum(x[:,0], x[:,1])
    return x.round(3), y

def load_csv(raw):
    import io
    rows = list(csv.DictReader(io.StringIO(raw.lstrip("\ufeff"))))
    if not 1 <= len(rows) <= 5000:
        raise ValueError("Use 1 to 5000 rows")
    x = np.array([[float(r[k]) for k in FIELDS] for r in rows])
    if not np.isfinite(x).all() or (x < 0).any() or (x > 1e12).any():
        raise ValueError("Expected finite nonnegative measurements up to 1e12")
    return x

class Detector:
    def __init__(self):
        self.x,self.y = simulate(5000,1)
        normal = np.log1p(self.x[self.y==0])
        self.scale = StandardScaler().fit(normal)
        z = self.scale.transform(normal)
        self.ae = MLPRegressor(hidden_layer_sizes=(12,3,12),activation="tanh",
                               random_state=7,max_iter=300,tol=.0005).fit(z,z)
        v,vy = simulate(1500,2)
        self.cut = float(np.quantile(self.errors(v[vy==0]).mean(1),.98))
        self.test,self.truth = simulate(2500,3)
        self.fit([])

    def errors(self,x):
        z = self.scale.transform(np.log1p(x))
        return (z-self.ae.predict(z))**2

    def fit(self,reviews):
        x,y = self.x,self.y
        if reviews:
            x = np.vstack([x,[r[0] for r in reviews]])
            y = np.r_[y,[r[1] for r in reviews]]
        self.rf = RandomForestClassifier(n_estimators=80,min_samples_leaf=2,
                random_state=42,class_weight="balanced").fit(x,y,
                sample_weight=np.r_[np.ones(len(self.x)),np.full(len(reviews),6.)])
        pred,_,err = self.predict(self.test)
        known = self.truth!=4
        self.metrics = dict(f1=f1_score(self.truth[known],pred[known],labels=range(4),average="macro"),
            auc=roc_auc_score(self.truth!=0,err.mean(1)),
            recall=float((pred[~known]!=0).mean()),fp=float((pred[self.truth==0]!=0).mean()),
            matrix=confusion_matrix(self.truth,pred,labels=range(5)).tolist())

    def predict(self,x):
        p = self.rf.predict_proba(x)
        err = self.errors(x)
        pred = p.argmax(1)
        pred[(pred==0)&(err.mean(1)>self.cut)] = 4
        return pred,p,err

    def report(self,x):
        pred,p,err = self.predict(x)
        rows = []
        for i,k in enumerate(pred):
            ratio = float(err[i].mean()/self.cut)
            rows.append(dict(id=i+1,x=x[i].tolist(),label=int(k),ratio=ratio,
                vote=float(1-p[i,0]),driver=FIELDS[int(err[i].argmax())]))
        return dict(rows=rows,metrics=self.metrics,labels=LABELS,fields=FIELDS)

if __name__ == "__main__":
    with (ROOT/"sample.csv").open("w",newline="") as f:
        w=csv.writer(f)
        w.writerow(FIELDS)
        w.writerows(simulate(300,10)[0])
    print(json.dumps(Detector().metrics,indent=2))
