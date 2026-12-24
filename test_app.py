import unittest, threading, json
from urllib.request import Request,urlopen
from app import create_server
from model import load_csv,FIELDS

class TestApp(unittest.TestCase):
    def test_validation(self):
        for raw in ["bad",",".join(FIELDS)+"\n1,1,1,1,1,nan",",".join(FIELDS)+"\n1,1,-1,1,1,1"]:
            with self.assertRaises(ValueError):
                load_csv(raw)

    def test_session(self):
        with create_server() as s:
            threading.Thread(target=s.serve_forever,daemon=True).start()
            def post(**kw):
                req=Request(s.url+"/score",json.dumps(kw).encode(),
                            {"Origin":s.url,"Content-Type":"application/json"})
                return json.load(urlopen(req))
            self.assertIn(b"SentinelAI",urlopen(s.url).read())
            d=post()
            self.assertEqual(len(d["rows"]),300)
            self.assertGreater(d["metrics"]["f1"],.8)
            self.assertEqual(sum(map(sum,d["metrics"]["matrix"])),2500)
            raw=",".join(FIELDS)+"\n10,2,0,3,7,40"
            self.assertEqual(post(csv=raw,id=1,label=0)["rows"][0]["review"],0)
            self.assertEqual(post(csv=raw,id=1,label=1)["count"],1)
            s.shutdown()
