"""Inductive graph classification on closed one-minute snapshots."""
from research import SEED,metrics,threshold,FIELDS
import pandas as pd
import numpy as np
import torch,json
from torch import nn
from pathlib import Path

torch.set_num_threads(3)
torch.manual_seed(SEED)

class FlowGNN(nn.Module):
    """Flow -> source and service nodes -> flow. Host identity is never a feature."""
    def __init__(self):
        super().__init__()
        self.edge=nn.Sequential(nn.Linear(12,16),nn.ReLU(),nn.Linear(16,12),nn.ReLU())
        self.head=nn.Sequential(nn.Linear(40,24),nn.ReLU(),nn.Linear(24,1))
    def forward(self,x,src,service,context):
        z=self.edge(x)
        def pool(key):
            n=torch.bincount(key)
            total=z.new_zeros((len(n),z.shape[1])).index_add_(0,key,z)
            return (total/n.clamp_min(1)[:,None])[key]
        return self.head(torch.cat([z,pool(src),pool(service),context],axis=1)).flatten()

def features(source,dest,port,minute,x):
    df=pd.DataFrame({'s':source,'d':dest,'p':port,'t':minute,'size':x[:,3],'pkts':x[:,1]})
    groups=[['s','t'],['d','p','t'],['s','d','t'],['s','d','p','size','pkts','t']]
    g=[df.groupby(k,sort=False) for k in groups]
    context=np.stack([g[0].p.transform('size'),g[1].p.transform('size'),
                g[2].p.transform('nunique'),g[3].p.transform('size')],axis=1)
    return context,g[0].ngroup().to_numpy(),g[1].ngroup().to_numpy()

def batch(i,xx,src,svc,ctx):
    def idx(v):
        return torch.from_numpy(pd.factorize(v[i])[0].astype('int64'))
    return torch.from_numpy(xx[i]),idx(src),idx(svc),torch.from_numpy(ctx[i])

def predict_batches(net,idx,xx,src,svc,ctx,times):
    order=np.argsort(times[idx])
    i=idx[order]
    ts=times[i]
    starts=np.flatnonzero(np.r_[True,ts[1:]!=ts[:-1]])
    for b in np.split(i,starts[16::16]):
        yield b,batch(b,xx,src,svc,ctx)

def saved_score(x,trees):
    out=np.zeros(len(x))
    for tree in trees:
        nodes=np.asarray(tree)
        k=nodes[:,0].astype(int)
        pos=np.zeros(len(x),dtype='int32')
        ids=np.arange(len(x))
        while len(ids):
            ids=ids[k[pos[ids]]>=0]
            p=pos[ids]
            pos[ids]=np.where(x[ids,k[p]]<=nodes[p,1],nodes[p,2],nodes[p,3])
        out+=nodes[pos,4]
    return out/len(trees)

def policy(rf,gnn,ctx,cut):
    # Frozen closed-window defenses for breadth and repeated request bursts.
    breadth=ctx[:,2]>=32
    repeated=ctx[:,3]>=120
    consensus=(gnn>=cut)&(rf>=.5)
    return breadth,repeated,consensus,(breadth|repeated|consensus|(rf>=.95))

def evaluate():
    z=np.load('traffic.npz')
    x=z['x'];t=z['minute'];y=z['label']>0
    dev=t<5760
    # A full minute is assigned to a single partition.
    val=dev&((t%5)==0)
    train=dev&~val
    test=~dev
    keys=[z['src'],z['dst'],z['port']]
    ctx,src,svc=features(*keys,t,x)
    print("Features ready",len(x),train.sum(),val.sum(),test.sum(),flush=True)
    scale=np.array([18,6,6,12,12,8,8,18,18,1,1,1],dtype='float32')
    xx=np.log1p(x)/scale
    cc=np.log1p(ctx.astype('float32'))/10
    net=FlowGNN()
    optimizer=torch.optim.AdamW(net.parameters(),lr=.005)
    loss=nn.BCEWithLogitsLoss(pos_weight=torch.tensor([2.]))
    rng=np.random.default_rng(SEED)
    lookup=np.flatnonzero(train)
    lookup=lookup[np.argsort(t[lookup])]
    groups=np.split(lookup,np.flatnonzero(np.diff(t[lookup]))+1)
    for epoch in range(6):
        net.train()
        for indices in np.array_split(rng.permutation(len(groups)),100):
            b=np.concatenate([groups[j] for j in indices])
            optimizer.zero_grad()
            logits=net(*batch(b,xx,src,svc,cc))
            err=loss(logits,torch.from_numpy(y[b].astype('float32')))
            err.backward()
            optimizer.step()
        print("Epoch",epoch+1,flush=True)
    net.eval()
    score=np.zeros(len(x))
    with torch.no_grad():
        for ids,inputs in predict_batches(net,np.flatnonzero(~train),xx,src,svc,cc,t):
            score[ids]=torch.sigmoid(net(*inputs)).numpy()
    cut=threshold(y[val],score[val])
    print("GNN threshold",cut,flush=True)
    d=json.loads(Path('evidence.json').read_text())['future']
    testx=x[test]
    rf=saved_score(testx,d['trees'])
    label=y[test]; c=ctx[test]; s=score[test]
    breadth,burst,vote,flag=policy(rf,s,c,cut)
    def summary(pred):
        tp=int((pred&label).sum());fp=int((pred&~label).sum())
        fn=int((~pred&label).sum());tn=len(label)-tp-fp-fn
        return dict(cm=[tp,fp,fn,tn],n=len(label),precision=tp/max(1,tp+fp),recall=tp/max(1,tp+fn),
                    f1=2*tp/max(1,2*tp+fp+fn),fpr=fp/max(1,fp+tn))
    report=dict(n=len(x),train=int(train.sum()),val=int(val.sum()),test=int(test.sum()),cut=cut,
      forest=summary(rf>=d['threshold']),gnn=metrics(label,s,cut),
      rules=summary(breadth|burst),fusion=summary(flag),families=[])
    actual=z['label'][test]
    for j,name in enumerate(z['names']):
        m=actual==j
        if m.any():
            report['families'].append([str(name),int(m.sum()),int((rf[m]>=d['threshold']).sum()),int((s[m]>=cut).sum()),int(flag[m].sum())])
    print(report,flush=True)
    torch.save(net.state_dict(),'gnn.pt')
    np.savez('friday_features.npz',rf=rf,score=s,ctx=c)
    weights={k:v.detach().tolist() for k,v in net.state_dict().items()}
    Path('graph.json').write_text(json.dumps(dict(report=report,weights=weights,scale=scale.tolist())))
if __name__=='__main__':evaluate()
