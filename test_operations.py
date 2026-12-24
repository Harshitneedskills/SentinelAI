import tempfile, unittest, threading, json
from pathlib import Path
from urllib.request import Request,urlopen
from app import create_server
from insights import drift
from model import simulate

class Operations(unittest.TestCase):
    def test_drift(self):
        x,_=simulate(200,1)
        self.assertEqual(drift(x,x[:99]),[])
        self.assertEqual(drift(x,x)[0][1],0)
        self.assertGreater(drift(x,x+1000)[0][1],1)

    def test_workflow(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/"test.db"
            for phase in range(2):
                with create_server(path) as s:
                    threading.Thread(target=s.serve_forever,daemon=True).start()
                    def post(route,**kw):
                        return json.load(urlopen(Request(s.url+route,json.dumps(kw).encode(),
                            {"Origin":s.url,"Content-Type":"application/json"})))
                    if not phase:
                        result=post("/score",id=1,state="Investigating",note="Check",label=0)
                        self.assertEqual(result["count"],1)
                        self.assertEqual(len(post("/lab")["curve"]),19)
                    else:
                        self.assertEqual(post("/history",id=1)[0][2],"Check")
                        self.assertEqual(post("/score")["rows"][0]["review"],0)
                        self.assertEqual(post("/score",id=1,label=-1)["count"],0)
                        self.assertEqual(len(post("/history",id=1)),2)
                    s.shutdown()
