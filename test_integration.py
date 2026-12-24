import unittest, tempfile, zipfile, json, threading
from pathlib import Path
from urllib.request import Request,urlopen
from unittest.mock import patch
import numpy as np
from benchmark import COLUMNS,prepare,Benchmark,explain
from app import create_server
from meter import Meter

class Integration(unittest.TestCase):
    def test_rates(self):
        with patch("meter.counters",side_effect=[(100,200),(2148,100)]),patch("meter.time.monotonic",side_effect=[1,3]):
            m=Meter()
            self.assertIsNone(m.sample()["rates"])
            self.assertEqual(m.sample()["rates"],[1.,0.])

    def test_archive(self):
        with tempfile.TemporaryDirectory() as d:
            file=Path(d)/"fixture.zip"
            rows=[", ".join(COLUMNS+["Label"])]
            for i in range(100):
                rows.append(f"{i},4,2,900,100,0,"+("BENIGN" if i<50 else "DDoS"))
            with zipfile.ZipFile(file,"w") as z:
                z.writestr("day.csv","\n".join(rows+[rows[1],"invalid"]))
            parts=prepare(file)
            self.assertEqual(len(parts[0]),80)
            self.assertFalse(set(map(tuple,parts[0])) & set(map(tuple,parts[1])))
            b=Benchmark(parts)
            case=b.case(0)
            self.assertAlmostEqual(case["base"]+sum(case["phi"]),b.p[0])
            self.assertAlmostEqual(case["phi"][1],0)
            cache=Path(d)/"cic.npz"
            np.savez_compressed(cache,*parts)
            with patch("app.CACHE",cache),create_server() as s:
                threading.Thread(target=s.serve_forever,daemon=True).start()
                def post(route,data):
                    return json.load(urlopen(Request(s.url+route,json.dumps(data).encode(),
                        {"Origin":s.url,"Content-Type":"application/json"})))
                self.assertEqual(post("/benchmark",{"index":0})["holdout"],20)
                a=post("/explain",{"id":1})
                self.assertAlmostEqual(a["base"]+sum(a["phi"]),post("/score",{})["rows"][0]["vote"])
                s.shutdown()
