"""Opt-in local header analysis. Never transmits packets or writes payloads."""
from pathlib import Path
import argparse,json,time,os
import numpy as np
from collections import defaultdict
from threading import Lock
ROOT=Path(__file__).resolve().parent

def forest_score(trees,x):
    total=0
    for tree in trees:
        n=tree[0]
        while n[0]>=0:
            n=tree[n[2] if x[n[0]]<=n[1] else n[3]]
        total+=n[4]
    return total/len(trees)

def graph_scores(data,b):
    """Source and destination-service mean aggregation within one closed minute."""
    x=np.asarray(b['x'],dtype='float32')
    if not len(x):return np.array([]),np.array([],dtype=bool)
    w={k:np.array(v,dtype='float32') for k,v in data['weights'].items()}
    def layer(v,name):
        return v@w[name+'.weight'].T+w[name+'.bias']
    src,ds,p=b['s'],b['d'],b['p']
    z=np.log1p(x)/np.array(data['scale'],dtype='float32')
    h=np.maximum(0,layer(np.maximum(0,layer(z,'edge.0')),'edge.2'))
    def mean(keys):
        _,index,n=np.unique(keys,return_inverse=True,return_counts=True,axis=0)
        index=index.reshape(-1)
        sums=np.zeros((len(n),12),dtype='float32')
        np.add.at(sums,index,h)
        return sums[index]/n[index,None],n[index]
    a,na=mean(np.array(src))
    d,nd=mean(np.column_stack([ds,p]))
    ports=defaultdict(set);sizes=defaultdict(int)
    rows=list(zip(src,ds,p,x[:,3],x[:,1]))
    for r in rows:
        ports[r[:2]].add(r[2]);sizes[r]+=1
    width=np.array([len(ports[r[:2]]) for r in rows])
    repeats=[sizes[r] for r in rows]
    c=np.log1p(np.column_stack([na,nd,width,repeats]))/10
    hidden=np.maximum(0,layer(np.hstack([h,a,d,c]).astype('float32'),'head.0'))
    pred=1/(1+np.exp(-np.clip(layer(hidden,'head.2').ravel(),-50,50)))
    scan=(width>=32)&(np.array(b['proto'])==6)&(x[:,1]<=3)&(x[:,2]<=3)
    return pred,(pred>=data['report']['cut'])|scan

class Sensor:
    def __init__(self,mode='demo'):
        self.graph=json.loads((ROOT/'graph.json').read_text())
        active=ROOT/'data'/'active.json'
        self.model=json.loads((active if active.exists() else ROOT/'portable_forest.json').read_text())
        self.counters=dict(mode=mode,packets=0,flagged_updates=0,graph_alerts=0,closed_flows=0,windows=0,
                           overflow=0,latest_score=0,model=self.model.get('run','bundled'))
        self.flows={};self.minute=None
        self.lock=Lock()
    def packet(self,ts,src,dst,sp,dp,proto,size,flags):
        with self.lock:
            minute=int(ts//60)
            if self.minute is not None and minute>self.minute:self.close()
            self.minute=minute
            key=(src,dst,sp,dp,proto);rev=(dst,src,dp,sp,proto)
            reverse=rev in self.flows
            if reverse:key=rev
            if key not in self.flows and len(self.flows)>=20000:
                self.counters['overflow']+=1;return
            rec=self.flows.setdefault(key,([0.]*12,ts,[None,None]))
            x,first,seen=rec
            i=int(reverse)
            x[0]=max(0,ts-first)*1e6
            x[1+i]+=1;x[3+i]+=size;x[5+i]=max(x[5+i],size)
            if seen[0]!=None:
                x[7]=max(x[7],(ts-seen[0])*1e6)
            seen[0]=ts
            if i==0:
                if seen[1]!=None:x[8]=max(x[8],(ts-seen[1])*1e6)
                seen[1]=ts
            for k,bit in enumerate([2,8,16]):x[9+k]=max(x[9+k],int(bool(flags&bit)))
            score=forest_score(self.model['trees'],np.asarray(x[:5],dtype='float32'))
            self.counters['packets']+=1
            self.counters['latest_score']=score
            self.counters['flagged_updates']+=int(score>=self.model['cutoff'])
    def close(self):
        if not self.flows:return
        ids={}
        b=dict(x=[],s=[],d=[],p=[],proto=[])
        for (s,d,sp,dp,proto),(x,_,_) in self.flows.items():
            b['s'].append(ids.setdefault(s,len(ids)));b['d'].append(ids.setdefault(d,len(ids)))
            b['p'].append(dp);b['proto'].append(proto);b['x'].append(x)
        _,flags=graph_scores(self.graph,b)
        self.counters['closed_flows']+=len(flags)
        self.counters['graph_alerts']+=int(flags.sum())
        self.counters['windows']+=1
        self.flows.clear()
    def snapshot(self,root):
        root.mkdir(parents=True,exist_ok=True)
        with self.lock:
            if self.minute is not None and self.minute<int(time.time()//60):self.close()
            status=dict(self.counters,updated=time.time(),open_flows=len(self.flows))
        f=root/'sensor.tmp'
        f.write_text(json.dumps(status))
        f.replace(root/'sensor.json')
        return status

def handle(sensor,packet):
    from scapy.layers.inet import IP,TCP,UDP
    if IP not in packet:return
    ip=packet[IP]
    if not isinstance(ip.payload,(TCP,UDP)):return
    seg=ip.payload
    sensor.packet(float(packet.time),str(ip.src),str(ip.dst),int(seg.sport),int(seg.dport),
                  int(ip.proto),len(seg.payload),int(seg.flags) if isinstance(seg,TCP) else 0)

def demo(sensor):
    from scapy.layers.inet import IP,UDP
    for i in range(60):
        p=IP(src='192.0.2.1',dst='192.0.2.2')/UDP(sport=50000+i%5,dport=53)
        p.time=120+i/3
        handle(sensor,p)
    sensor.close()

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('--live',action='store_true',help='Opt in to passive monitoring of your own machine')
    ap.add_argument('--iface',default=None)
    ap.add_argument('--seconds',type=int,default=60)
    args=ap.parse_args()
    sensor=Sensor('live' if args.live else 'demo')
    if args.live:
        from scapy.sendrecv import AsyncSniffer
        capture=AsyncSniffer(iface=args.iface,store=False,promisc=False,prn=lambda p:handle(sensor,p))
        capture.start()
        try:
            for _ in range(max(1,args.seconds)):
                time.sleep(1)
                if not capture.running: raise RuntimeError("Capture unavailable. Check the capture driver and permissions.")
                print(sensor.snapshot(ROOT/'data'),flush=True)
        finally:
            if capture.running:capture.stop()
    else:demo(sensor)
    print(sensor.snapshot(ROOT/'data'))
