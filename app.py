from threading import Lock
from http.server import ThreadingHTTPServer as HTTPServer, BaseHTTPRequestHandler
import json, webbrowser, hashlib, os, subprocess
import numpy as np
from benchmark import Benchmark, CACHE, explain
from meter import Meter
from insights import Ledger, diagnostics, drift
from model import ROOT, Detector, load_csv

class Handler(BaseHTTPRequestHandler):
    def respond(self,data,status=200,mime="application/json"):
        body = data if isinstance(data,bytes) else json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type",mime)
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path in ("/ui.js","/ui.css"):
            mime="text/javascript" if self.path.endswith("js") else "text/css"
            return self.respond((ROOT/self.path[1:]).read_bytes(),mime=mime+"; charset=utf-8")
        if self.path=="/monitor":
            packet=ROOT/"data"/"sensor.json"
            last=ROOT/"data"/"last-run.json"
            def optional(f):
                try:
                    return json.loads(f.read_text())
                except (OSError,ValueError):
                    return None
            return self.respond({"sensor":optional(packet),"training":optional(last)})
        if self.path=="/live":
            try:
                return self.respond(self.server.meter.sample())
            except (OSError,subprocess.SubprocessError):
                return self.respond({"error":"Interface counters unavailable"},503)
        if self.path=="/":
            return self.respond((ROOT/"SentinelAI.html").read_bytes(),mime="text/html; charset=utf-8")
        if self.path=="/operations":
            return self.respond((ROOT/"index.html").read_bytes(),mime="text/html; charset=utf-8")
        if self.path=="/sample.csv":
            return self.respond((ROOT/"sample.csv").read_bytes(),mime="text/csv")
        self.respond({},404)

    def do_POST(self):
        with self.server.model_lock:
            self.score()

    def score(self):
        if self.headers.get("Origin") != self.server.url or self.headers.get("Content-Type")!="application/json":
            return self.respond({},403)
        try:
            size=int(self.headers.get("Content-Length",0))
            if not 0<size<=2000000:
                raise ValueError("Maximum request size is 2 MB")
            data=json.loads(self.rfile.read(size))
            if not isinstance(data,dict):
                raise ValueError("Expected an object")
            if self.path=="/lab":
                return self.respond(diagnostics(self.server.detector))
            if self.path=="/benchmark":
                if not CACHE.exists():
                    return self.respond({"error":"Run Train-CIC.bat to prepare the CICIDS2017 benchmark."},404)
                stamp=CACHE.stat().st_mtime_ns
                if self.server.stamp!=stamp:
                    with np.load(CACHE,allow_pickle=False) as f:
                        self.server.bench=Benchmark([f["arr_"+str(i)] for i in range(4)])
                    self.server.stamp=stamp
                return self.respond(self.server.bench.case(int(data["index"])))
            x=load_csv(data.get("csv") or (ROOT/"sample.csv").read_text())
            if self.path=="/explain":
                i=int(data["id"])-1
                if not 0<=i<len(x):
                    raise ValueError("Invalid window")
                detector=self.server.detector
                return self.respond(explain(detector.rf,x[i],detector.x[:32]))
            ledger=self.server.ledger
            def key_of(v):
                return hashlib.sha256(v.tobytes()).hexdigest()
            if self.path=="/history":
                i=int(data["id"])-1
                if not 0<=i<len(x):
                    raise ValueError("Invalid window")
                return self.respond(ledger.history(key_of(x[i])))
            if self.path!="/score":
                return self.respond({},404)
            if "id" in data:
                i,k=int(data["id"])-1,int(data["label"])
                if not (0<=i<len(x) and -1<=k<4):
                    raise ValueError("Invalid review")
                key=key_of(x[i])
                ledger.save(key,data.get("state","Resolved"),str(data.get("note","")).strip(),k,
                            json.dumps(x[i].tolist()))
                old=self.server.reviews.pop(key,None)
                if k>=0:
                    self.server.reviews[key]=(x[i],k)
                if old or k>=0:
                    self.server.detector.fit(list(self.server.reviews.values()))
            result=self.server.detector.report(x)
            result["count"]=len(self.server.reviews)
            result["drift"]=drift(self.server.detector.x,x)
            records={r[0]:r for r in ledger.latest()}
            for row in result["rows"]:
                entry=records.get(key_of(x[row["id"]-1]))
                row.update(state=entry[1] if entry else "Open",note=entry[2] if entry else "",
                           review=entry[3] if entry else -1)
            self.respond(result)
        except (KeyError,ValueError,TypeError,OverflowError) as e:
            self.respond({"error":"Check CSV columns and values. "+str(e)[:100]},400)

class LocalServer(HTTPServer):
    def server_close(self):
        super().server_close()
        if hasattr(self,"ledger"):
            self.ledger.close()

def create_server(db_path=":memory:"):
    server=LocalServer(("0.0.0.0",8080) if os.getenv("SENTINEL_CONTAINER") else ("127.0.0.1",0),Handler)
    server.model_lock=Lock()
    server.meter=Meter()
    server.stamp=None
    server.url="http://127.0.0.1:"+str(server.server_port)
    server.detector=Detector()
    server.ledger=Ledger(db_path)
    server.reviews={r[0]:(np.array(json.loads(r[4])),r[3]) for r in server.ledger.latest() if r[3]>=0}
    if server.reviews:
        server.detector.fit(list(server.reviews.values()))
    return server

if __name__=="__main__":
    folder=ROOT/"data"
    folder.mkdir(exist_ok=True)
    with create_server(folder/"reviews.sqlite") as s:
        print(s.url,flush=True)
        if not os.getenv("SENTINEL_CONTAINER"): webbrowser.open(s.url)
        s.serve_forever()
