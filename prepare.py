"""Prepare public flow records locally. No identifiers are exported."""
from pathlib import Path
import zipfile,hashlib,urllib.request
import numpy as np
import pandas as pd
from research import FIELDS,DAYS

SOURCES={
"GeneratedLabelledFlows.zip":("bencorn/CICIDS2017/resolve/811c007f08d693a8a8b4226c197c138391806ce6/csvs/GeneratedLabelledFlows.zip","7bdbef286f8893f31c6db12105fa097fa5c2dcc6733179037a08129d150ea27a"),
"unsw.csv":("Mireu-Lab/UNSW-NB15/resolve/3eb02c4a0a29866b7abcb5ef77c45cf4fcc8f6b0/test.csv","bec7dd5ec88dc2a0ccc7a07879d338395ed7421750f675fd0339e07dfe0648fa"),
"cic18.csv":("c01dsnap/CIC-IDS2018/resolve/236baa10495af451de38485123a90f60e7632bbd/Wednesday-21-02-2018_TrafficForML_CICFlowMeter.csv","a5f4a1c2689e0aa6566c03a58466de9c407c0be0cbd3cc69306544026611be04")}
def ensure(name):
    path,digest=SOURCES[name]
    if not Path(name).exists():
        urllib.request.urlretrieve('https://huggingface.co/datasets/'+path,name+'.part')
        Path(name+'.part').replace(name)
    with open(name,'rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=digest:
            raise ValueError('Unexpected dataset hash for '+name)
    return name

def minute(times):
    # The source mixes HH:MM and HH:MM:SS and omits PM on afternoon captures.
    h,m=times.str.extract(r'(\d+):(\d+)').astype(int).to_numpy().T
    return np.where(h<7,h+12,h)*60+m

def load():
    frames=[]
    want=FIELDS+['Source IP','Destination IP','Destination Port','Protocol','Timestamp','Label']
    with zipfile.ZipFile(ensure("GeneratedLabelledFlows.zip")) as z:
        for file in sorted(z.namelist()):
            if not file.lower().endswith('.csv'):continue
            d=DAYS.index(Path(file).name.split('-')[0])
            print(file,flush=True)
            with z.open(file) as fh:
                for frame in pd.read_csv(fh,usecols=lambda c:c.strip() in want,encoding='latin1',chunksize=100000,low_memory=False):
                    frame.columns=frame.columns.str.strip()
                    frame=frame.dropna(subset=want)
                    f=frame[FIELDS].apply(pd.to_numeric,errors='coerce').astype('float32')
                    ok=f.ge(0).all(axis=1)&f.lt(1e12).all(axis=1)
                    if not ok.any(): continue
                    f=f[ok].copy()
                    f['minute']=minute(frame.loc[ok,'Timestamp'])+d*1440
                    for k,v in [('src','Source IP'),('dst','Destination IP'),('port','Destination Port'),('proto','Protocol'),('label','Label')]:
                        f[k]=frame.loc[ok,v]
                    frames.append(f)
    df=pd.concat(frames,ignore_index=True)
    del frames
    ids,_=pd.factorize(pd.concat([df.src,df.dst]))
    labels,names=pd.factorize(df.label.str.strip().str.replace(r'Web Attack.*? (Brute Force|XSS|Sql Injection)',r'Web Attack - \1',regex=True),sort=True)
    assert names[0]=='BENIGN'
    print(len(df),names,flush=True)
    np.savez('traffic.npz',x=df[FIELDS].to_numpy('float32'),src=ids[:len(df)].astype('int32'),
             dst=ids[len(df):].astype('int32'),port=df.port.to_numpy('int32'),proto=df.proto.to_numpy('int32'),
             minute=df.minute.to_numpy('int32'),label=labels.astype('int16'),names=np.asarray(names.tolist(),dtype='U'))
if __name__=='__main__':load()


