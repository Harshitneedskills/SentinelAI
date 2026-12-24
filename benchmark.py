"""Binary CICIDS2017 benchmark and exact empirical interventional SHAP."""
import csv, io, json, math, sys, urllib.request, zipfile
from pathlib import Path
import numpy as np
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import classification_report, average_precision_score, confusion_matrix
from model import ROOT

COLUMNS = ["Flow Duration","Total Fwd Packets","Total Backward Packets",
           "Total Length of Fwd Packets","Total Length of Bwd Packets","SYN Flag Count"]
CACHE = ROOT/"cic.npz"

def explain(forest,x,reference):
    n=len(x)
    masks=(np.arange(2**n)[:,None] >> np.arange(n)) & 1
    samples=np.where(masks[:,None,:],x,reference)
    values=(1-forest.predict_proba(samples.reshape(-1,n))[:,0]).reshape(len(masks),-1).mean(1)
    phi=[]
    for i in range(n):
        bit=1<<i
        phi.append(sum((values[m+bit]-values[m])/(n*math.comb(n-1,m.bit_count()))
                       for m in range(len(masks)) if not m&bit))
    return dict(base=float(values[0]),score=float(values[-1]),phi=phi)

def read_flows(stream):
    reader=csv.reader(stream)
    header=[k.strip().lower() for k in next(reader)]
    keys=[header.index(k.lower()) for k in COLUMNS]
    label=header.index("label")
    for row in reader:
        try:
            x=tuple(float(row[i]) for i in keys)
            name=row[label].strip().upper()
            if name and all(0<=v<=1e12 for v in x):
                yield x,int(name!="BENIGN")
        except (IndexError,ValueError):
            continue

def prepare(path,limit=20000):
    # Random reservoirs bound memory even for multi-million-row archives.
    rng=np.random.default_rng(42)
    buckets=[[],[]]
    counts=[0,0]
    def collect(stream):
        for x,y in read_flows(stream):
            counts[y]+=1
            if len(buckets[y])<limit:
                buckets[y].append(x)
            else:
                j=rng.integers(counts[y])
                if j<limit:
                    buckets[y][j]=x
    if path.is_dir():
        for file in sorted(path.rglob("*.csv")):
            with file.open(encoding="utf-8-sig",errors="replace") as f:
                collect(f)
    else:
        with zipfile.ZipFile(path) as archive:
            for file in archive.namelist():
                if file.lower().endswith(".csv") and "__MACOSX" not in file:
                    with io.TextIOWrapper(archive.open(file),encoding="utf-8-sig",errors="replace") as f:
                        collect(f)
    a,b=map(set,buckets)
    clean=[sorted(a-b),sorted(b-a)]
    if min(map(len,clean))<20:
        raise ValueError("Need at least 20 distinct unambiguous flows per class")
    x=np.array(clean[0]+clean[1])
    y=np.repeat([0,1],list(map(len,clean)))
    print("Valid rows by class",counts,"Unique sampled rows",len(x))
    return train_test_split(x,y,test_size=.2,stratify=y,random_state=42)

class Benchmark:
    def __init__(self,parts):
        self.x,self.test,y,self.truth=parts
        self.rf=RandomForestClassifier(n_estimators=80,min_samples_leaf=2,class_weight="balanced",
                                       random_state=42).fit(self.x,y)
        self.p=self.rf.predict_proba(self.test)[:,1]
        pred=self.p>=.5
        self.summary=dict(training=len(y),holdout=len(pred),ap=average_precision_score(self.truth,self.p),
            matrix=confusion_matrix(self.truth,pred).tolist(),
            report=classification_report(self.truth,pred,output_dict=True,zero_division=0))
    def case(self,i):
        if not 0<=i<len(self.test):
            raise ValueError("Outside holdout")
        return dict(self.summary,fields=COLUMNS,x=self.test[i].tolist(),actual=int(self.truth[i]),
                    **explain(self.rf,self.test[i],self.x[:32]))

if __name__=="__main__":
    path=Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/"MachineLearningCSV.zip"
    if not path.exists() and len(sys.argv)==1:
        api="https://huggingface.co/api/datasets/bencorn/CICIDS2017"
        with urllib.request.urlopen(api,timeout=45) as f:
            meta=json.load(f)
        name=next(i["rfilename"] for i in meta["siblings"] if i["rfilename"].endswith("MachineLearningCSV.zip"))
        url="https://huggingface.co/datasets/bencorn/CICIDS2017/resolve/"+meta["sha"]+"/"+urllib.parse.quote(name)
        print("Downloading",url,flush=True)
        tmp=path.with_suffix(".part")
        urllib.request.urlretrieve(url,tmp)
        if not zipfile.is_zipfile(tmp):
            raise ValueError("Download is not a valid ZIP")
        tmp.replace(path)
    parts=prepare(path)
    model=Benchmark(parts)
    np.savez_compressed(CACHE,*parts)
    report=json.dumps(model.summary,indent=2)
    (ROOT/"benchmark.json").write_text(report)
    print(report)
