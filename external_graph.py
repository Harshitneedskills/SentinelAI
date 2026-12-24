"""Fixed model test on a byte-stratified CSE-CIC-IDS2018 extract. Only aggregate results leave memory."""
from pathlib import Path
import concurrent.futures,urllib.request,hashlib,io,json
import numpy as np,pandas as pd
from sensor import graph_scores
URL='https://huggingface.co/datasets/c01dsnap/CIC-IDS2018/resolve/236baa10495af451de38485123a90f60e7632bbd/Thuesday-20-02-2018_TrafficForML_CICFlowMeter.csv'
SIZE=4054925350
LENGTH=12*1024*1024
N=8
FIELDS=['Flow Duration','Tot Fwd Pkts','Tot Bwd Pkts','TotLen Fwd Pkts','TotLen Bwd Pkts','Fwd Pkt Len Max','Bwd Pkt Len Max','Flow IAT Max','Fwd IAT Max','SYN Flag Cnt','PSH Flag Cnt','ACK Flag Cnt']
def read_range(start,n):
    end=start+n-1
    req=urllib.request.Request(URL,headers={'Range':f'bytes={start}-{end}'})
    with urllib.request.urlopen(req,timeout=80) as r:
        if r.status!=206 or r.headers.get('Content-Range')!=f'bytes {start}-{end}/{SIZE}':
            raise ValueError("Unexpected server byte range")
        data=r.read(n)
        if len(data)!=n:raise ValueError('Truncated download')
        return data
def extract(j):
    a=SIZE*(2*j+1)//(2*N)-LENGTH//2 if j<N else (0 if j==N else SIZE-3*LENGTH)
    raw=read_range(a,LENGTH if j<N else 3*LENGTH)
    digest=hashlib.sha256(raw).hexdigest()
    buf=io.BytesIO(header+raw[raw.index(b'\n')+1:raw.rindex(b'\n')+1])
    df=pd.read_csv(buf,usecols=FIELDS+['Src IP','Dst IP','Dst Port','Protocol','Timestamp','Label'],low_memory=False)
    print(j,len(df),flush=True)
    return df,digest
if __name__=='__main__':
    header=read_range(0,10240).split(b'\n')[0]+b'\n'
    with concurrent.futures.ThreadPoolExecutor(3) as exe:
        parts=list(exe.map(extract,range(N+2)))
    df=pd.concat([v[0] for v in parts],ignore_index=True)
    raw=len(df)
    for c in FIELDS+['Dst Port','Protocol']:df[c]=pd.to_numeric(df[c],errors='coerce')
    df=df.dropna()
    df=df[(df[FIELDS]>=0).all(axis=1)&(df[FIELDS]<1e12).all(axis=1)].copy()
    minute=df.Timestamp.str.extract(r'(\d+:\d+)',expand=False)
    g=json.loads(Path('graph.json').read_text())
    rows=[]
    for minute_id,f in df.groupby(minute):
        k=len(f)
        ids=pd.factorize(pd.concat((f['Src IP'],f['Dst IP'])))[0]
        b=dict(s=ids[:k],d=ids[k:],p=f['Dst Port'].to_numpy(),proto=f.Protocol.to_numpy(),x=f[FIELDS].to_numpy(dtype='float32'))
        pred,flag=graph_scores(g,b)
        y=f.Label.str.upper().ne('BENIGN').to_numpy()
        rows.append(np.column_stack([y,pred>=g['report']['cut'],flag]))
    y,net,flag=np.concatenate(rows).T
    def metric(p):
        tp=int((p&y).sum());fp=int((p&~y).sum());fn=int((~p&y).sum());tn=int((~p&~y).sum())
        return dict(cm=[tp,fp,fn,tn],f1=2*tp/max(1,2*tp+fp+fn),precision=tp/max(1,tp+fp),recall=tp/max(1,tp+fn),fpr=fp/max(1,fp+tn))
    d=dict(n=len(y),raw=raw,windows=len(rows),attacks=int(y.sum()),network=metric(net),combined=metric(flag),source=URL,parts=[p[1] for p in parts])
    print(d,flush=True)
    Path('external_graph.json').write_text(json.dumps(d,indent=2))
