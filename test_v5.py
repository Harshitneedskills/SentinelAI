import unittest, json, tempfile
from pathlib import Path
import numpy as np
from sensor import Sensor, graph_scores, ROOT

class ReleaseTests(unittest.TestCase):
    def test_graph_numpy_parity(self):
        d=json.loads((ROOT/'graph.json').read_text())
        for b in d['examples']:
            scores,decisions=graph_scores(d,b)
            np.testing.assert_allclose(scores,b['scores'],atol=1e-5)
            self.assertEqual(len(decisions),len(b['x']))

    def test_reverse_packet(self):
        s=Sensor()
        s.packet(0,'A','B',22000,80,6,1,2)
        s.packet(.2,'B','A',80,22000,6,16,16)
        self.assertEqual(len(s.flows),1)
        self.assertEqual(next(iter(s.flows.values()))[0][:5],[200000,1,1,1,16])
        s.packet(61,'C','D',22,99,6,0,0)
        self.assertEqual(s.counters['closed_flows'],1)
        s.close()
        with tempfile.TemporaryDirectory() as d:
            r=s.snapshot(Path(d))
            self.assertEqual(r['closed_flows'],2)
            self.assertEqual(r['packets'],3)
            self.assertNotIn('src',r)
            self.assertNotIn('dst',r)

    def test_graph_disjoint(self):
        d=json.loads((ROOT/'graph.json').read_text())['report']
        self.assertEqual(d['train']+d['val']+d['test'],d['n'])
        for name in ['final','gnn','forest','rules','fusion','guard']:
            self.assertEqual(sum(d[name]['cm']),703198)
        self.assertEqual(sum(i[1] for i in d['blocks']),703198)
        self.assertEqual(d['final']['cm'][0],sum(i[5] for i in d['families'][1:]))

    def test_transfer(self):
        d=json.loads((ROOT/'transfer.json').read_text())
        for k in ('cic18','unsw'):
            r=d[k]
            self.assertEqual(sum(r['cm']),r['raw'])
            self.assertEqual(r['local']['calibration']+r['local']['after']['n'],r['raw'])
            self.assertEqual(r['local']['before']['n'],r['local']['after']['n'])
        self.assertEqual(d['unsw']['cm'][0],0)

if __name__=='__main__':unittest.main()
