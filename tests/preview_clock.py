"""Inject an 80 ms audio sink delay, then measure a short actual MediaRecorder file."""
import sys,json,subprocess
from threading import Thread
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import numpy as np
from playwright.sync_api import sync_playwright
from timing import fixture,starts

def test(page,url):
    page.goto(url)
    page.wait_for_function("()=>!document.querySelector('.app').inert")
    data=fixture()
    data['panels']=data['panels'][:3]
    clip=data['audio']['clips'][0]
    clip['startSec']=0
    data['audio']['clips']=[clip,dict(clip,id='second',panelId='p1'),dict(clip,id='third',panelId='p2')]
    loc=page.locator
    loc('[data-tab=export]').tap()
    loc('#importBackupInput').set_input_files(dict(name='clock.json',mimeType='application/json',
        buffer=json.dumps(data).encode()))
    page.wait_for_function("()=>!document.querySelector('#importBackupInput').value")
    loc('[data-tab=audio]').tap()
    page.evaluate("""()=>{
      window.samples=[];
      const schedule=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){
        if(!window.clockContext) {
          window.originSec=args[0];
          window.clockContext=this.context;
        }
        return schedule.apply(this,args);
      };
      AudioContext.prototype.getOutputTimestamp=function(){
        return {contextTime:Math.max(0,this.currentTime-.08),performanceTime:performance.now()};
      };
      const desc=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
      Object.defineProperty(document.querySelector('#audioTime'),'value',{...desc,set(t){
        if(window.clockContext && Number(t)>.1)
          samples.push((Number(t)-(clockContext.currentTime-.08-originSec))*1000);
        desc.set.call(this,t);
      }});
    }""")
    loc('#playBtn').tap()
    page.wait_for_timeout(1400)
    loc('#playBtn').tap()
    samples=page.evaluate('samples')
    assert len(samples)>5
    error=float(np.median(samples))
    print('Injected 80 ms sink delay, median displayed playhead error (ms)',round(error,3))
    if '--baseline' not in sys.argv:assert abs(error)<5
    loc('[data-tab=export]').tap()
    with page.expect_download(timeout=14000) as d:loc('#exportVideoBtn').tap()
    file=str(d.value.path())
    pts=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_packets',
        '-show_entries','packet=stream_index,pts_time','-of','json',file]))['packets']
    frames=[float(p['pts_time']) for p in pts if p['stream_index']==0]
    audio=next(float(p['pts_time']) for p in pts if p['stream_index']==1)
    def run(*args):
        return subprocess.check_output(['ffmpeg','-v','error','-i',file,*args,'-'])
    rgb=np.frombuffer(run('-an','-vf','scale=2:2','-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo'),
                      dtype=np.uint8).reshape(-1,12)
    cuts=np.where(np.diff((rgb[:,0]>rgb[:,2]).astype(int))!=0)[0]+1
    pcm=np.frombuffer(run('-vn','-ar','48000','-ac','1','-f','f32le'),dtype='<f4')
    assert len(cuts)==2
    first=np.flatnonzero(abs(pcm)>.02)[0]/48000+audio
    print('First frame, audio PTS, tone onset, cuts (s)',frames[0],audio,first,[frames[i] for i in cuts])
    for i,idx in enumerate(cuts,1):
        expected=float(starts(data)[i])
        start=int((expected-.15)*48000)
        voice=audio+(start+np.flatnonzero(abs(pcm[start:start+18000])>.02)[0])/48000
        print('Real-time cut',i,'visual minus audio onset (ms)',round((frames[idx]-voice)*1000,2))

if __name__=='__main__':
    with sync_playwright() as pw:
        from functools import partial
        folder='../scratch/t0/docs' if '--baseline' in sys.argv else 'docs'
        server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=folder))
        Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
        url='https://dearsvincent-ctrl.github.io/Komaflow/' if '--live' in sys.argv else f'http://127.0.0.1:{server.server_port}/'
        test(browser.new_page(is_mobile=True,has_touch=True,viewport={'width':390,'height':844}),url)
        browser.close()
        server.shutdown()
