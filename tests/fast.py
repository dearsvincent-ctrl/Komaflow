"""WebCodecs acceptance checks. Run --long for 200 distinct 1080p source images."""
import base64,json,subprocess,sys,time
from io import BytesIO
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from PIL import Image
from playwright.sync_api import sync_playwright
import numpy as np


def panel(i):
    buf=BytesIO()
    image=Image.new('RGB',(1920,1080),(232,i,0) if i%2==0 else (0,i,232))
    image.paste('green',(0,0,300,1080))
    image.save(buf,'PNG')
    return dict(id=f'p{i}',durationSec=.5,image='data:image/png;base64,'+base64.b64encode(buf.getvalue()).decode(),
                camera={'start':{'zoom':1},'end':{'zoom':1.15}})


def check_movie(path,count,fps,w,h):
    info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_packets',
        '-select_streams','v:0','-show_entries','packet=pts_time','-of','json',str(path)]))
    stream=info['streams'][0]
    pts=[float(p['pts_time']) for p in info['packets']]
    print(stream['codec_name'],stream['width'],stream['height'],len(pts),'frames',path.stat().st_size,'bytes')
    assert (stream['width'],stream['height'])==(w,h)
    assert len(pts)==count
    assert np.max(np.abs(np.array(pts)-np.arange(count)/fps))<.0011
    return stream['codec_name']


def run(browser,url):
    page=browser.new_page(is_mobile=True,has_touch=True,viewport={'width':390,'height':844})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda d:d.accept())
    page.goto(url)
    page.set_default_timeout(15000)
    loc=page.locator
    button='fast2Video' if '--fast2' in sys.argv else 'fastVideo'
    def wait():page.wait_for_function("()=>!document.querySelector('.app').inert")
    wait()
    loc('[data-tab=export]').tap()
    def load(data):
        loc('#importBackupInput').set_input_files(dict(name='synthetic.json',mimeType='application/json',
            buffer=json.dumps(data).encode()))
        page.wait_for_function('()=>!document.querySelector("#importBackupInput").value')
        wait()
        assert loc('.panel-card').count()==len(data['panels'])
        loc('[data-tab=export]').tap()
    def download(id):
        start=time.monotonic()
        try:
            with page.expect_download(timeout=240000 if '--long' in sys.argv else 15000) as d:
                loc('#'+id).tap()
            wait()
            if id==button:print(loc('#exportStatus').text_content(),round(time.monotonic()-start,2),'s')
            return d.value.path()
        except Exception:
            print(errors,loc('#fastSupport').text_content(),loc('#exportStatus').text_content())
            raise
    def snapshot():return download('exportJsonBtn').read_bytes()
    panels=[panel(i) for i in range(4)]
    panels[1]['transition']={'type':'crossfade','durationSec':.2}
    panels[2]['bubbles']=[dict(text='KomaFlow',x=.5,y=.5,startSec=.1,endSec=.3)]
    panels[3]['fx']={'flash':True,'vignette':True}
    load(dict(panels=panels,subtitles=['1\n00:00:00,100 --> 00:00:00,300\nCaption']))
    before=snapshot()
    video=download(button)
    assert snapshot()==before
    codec=check_movie(video,60,30,1280,720)
    assert codec=='h264' if 'MP4' in loc('#fastSupport').text_content() else codec=='vp8'
    frames=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(video),'-vf','scale=320:180',
        '-pix_fmt','rgb24','-f','rawvideo','-']),dtype='uint8').reshape((-1,180,320,3))
    assert frames[0,90,160,0]>190 and frames[15,90,160,0]>190
    assert min(frames[18,90,160,[0,2]])>75 and frames[21,90,160,2]>190
    assert frames[29,90,160,2]>190 and frames[30,90,160,0]>190
    assert frames[0,90,41,0]<50 and frames[14,90,41,0]>180
    assert frames[5,158:170,130:190,1].max()>130 and frames[10,158:170,130:190,1].max()<80
    assert frames[35,85:95,145:175,1].max()>200 and frames[41,85:95,145:175,1].max()<50
    assert frames[45,90,160,0]>120 and frames[53,90,160,0]<50
    print('Cuts, motion, crossfade, subtitles, timed bubble, flash and unchanged backup passed')
    for ratio,w,h,fps in [('9:16',1080,1920,24),('1:1',960,960,60)]:
        load(dict(panels=panels[:1],aspectRatio=ratio))
        loc('#fastSize').select_option('1080' if fps==24 else '720')
        loc('#fastFps').select_option(str(fps))
        check_movie(download(button),fps//2,fps,w,h)
    n=200 if '--long' in sys.argv else 16
    load(dict(panels=[panel(i) for i in range(n)]))
    loc('#fastFps').select_option('24')
    before=snapshot()
    loc('#'+button).tap()
    page.wait_for_function("()=>document.querySelector('#renderMeter').value>0")
    print(loc('#renderStats').text_content())
    loc('#cancelRender').tap()
    wait()
    assert 'cancelled' in loc('#exportStatus').text_content()
    assert before==snapshot()
    check_movie(download(button),12*n,24,1280,720)
    assert before==snapshot()
    print('Cancellation, restart and project integrity passed for',n,'images')
    page.evaluate('window.VideoEncoder=undefined')
    loc('[data-tab=export]').tap()
    page.wait_for_function("()=>document.querySelector('#fastSupport').textContent.includes('unavailable')")
    assert loc('#'+button).is_disabled() and loc('#exportVideoBtn').is_enabled()
    assert not errors,errors
    page.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        server=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
        Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
        url='https://dearsvincent-ctrl.github.io/Komaflow/' if '--live' in sys.argv else f'http://127.0.0.1:{server.server_port}/docs/'
        run(browser,url)
        browser.close()
        server.shutdown()
