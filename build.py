"""Build the portable HTML without any third-party build tools."""
from pathlib import Path
import json
import csv

ROOT=Path(__file__).resolve().parent

def build():
    def read(name):return (ROOT/name).read_text(encoding='utf-8-sig')
    evidence=json.loads(read("evidence.json"))
    if "pilot" not in evidence:
        raise ValueError("Run adapt.py before packaging the experiment.")
    evidence['graph']=json.loads(read("graph.json"))
    evidence['transfer']=json.loads(read("transfer.json"))
    evidence['external']=json.loads(read('external_graph.json'))
    page=read("studio.html")
    for token,value in (("@@STYLE@@",read("studio.css")),("@@ENGINE@@",read("engine.js")+"\n"+read("message.js")),
                        ("@@BUNDLE@@",json.dumps(evidence,separators=(',',':')).replace('<','\\u003c')),
                        ("@@APP@@",read("studio.js").replace("cut=baseline();render();",read("next.js")+"\ncut=baseline();render();"))):
        assert page.count(token)==1
        page=page.replace(token,value)
    (ROOT/"SentinelAI.html").write_text(page,encoding="utf-8")
    with (ROOT/"flows.csv").open("w",newline="") as f:
        w=csv.writer(f)
        w.writerow(evidence["fields"]+["Label"])
        for x,label,*_ in evidence["mixed"]["sample"][:100]:
            w.writerow(x+[label])

if __name__=="__main__":build()
