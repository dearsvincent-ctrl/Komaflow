"""Compare elementary stream bytes and packet timing from performance.py runs."""
import subprocess,json,sys
from pathlib import Path
import numpy as np

def check(path):
    hashed=subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-map','0','-c','copy','-f','streamhash','-'])
    streams=json.loads(subprocess.check_output(['ffprobe','-loglevel','error','-show_entries','packet=stream_index,pts_time','-of','json',str(path)]))['packets']
    pts=[[float(p['pts_time']) for p in streams if p['stream_index']==j] for j in (0,1)]
    assert np.max(np.abs(np.arange(len(pts[0]))/24-pts[0]))<.0011
    return hashed,pts

for n in sys.argv[1:]:
    base=Path('../scratch/before'+n)/'first.webm'
    before,timestamps=check(base)
    for file in ['first','again']:
        path=Path('../scratch/after'+n)/(file+'.webm')
        now,times=check(path)
        print(n,file,len(times[0]),'frames. Identical timestamps, video, audio',timestamps==times,
              before.splitlines()[0]==now.splitlines()[0],before.splitlines()[1]==now.splitlines()[1])
        assert timestamps==times and before.splitlines()[1]==now.splitlines()[1]
        if file=='first':assert before==now
