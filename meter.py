import sys, subprocess, re, time
from pathlib import Path

def counters():
    if sys.platform=="win32":
        raw=subprocess.check_output(["netstat.exe","-e"],timeout=3)
        for row in raw.splitlines():
            match=re.search(rb"\s+(\d+)\s+(\d+)\s*$",row)
            if match:
                return tuple(map(int,match.groups()))
    elif sys.platform.startswith("linux"):
        rows=[s.split(":")[1].split() for s in Path("/proc/net/dev").read_text().splitlines()[2:]
              if s.split(":")[0].strip()!="lo"]
        return tuple(sum(int(r[i]) for r in rows) for i in (0,8))
    raise OSError("No supported interface counters")

class Meter:
    def __init__(self):
        self.last=None
    def sample(self):
        values=counters()
        now=time.monotonic()
        last=self.last
        self.last=(now,values)
        if not last:
            return {"rates":None}
        return {"rates":[max(0,v-old)/max(.001,now-last[0])/1024 for v,old in zip(values,last[1])]}
