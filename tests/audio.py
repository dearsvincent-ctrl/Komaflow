"""Exercise the editor and measure the encoded audio, using synthetic tones, never production art."""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import copy,json,subprocess,sys,wave,zipfile
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright


def tone(freq,duration):
    buf=BytesIO()
    with wave.open(buf,'wb') as f:
        f.setparams((1,2,24000,0,'NONE',''))
        f.writeframes((np.sin(2*np.pi*freq*np.arange(int(duration*24000))/24000)*3200).astype('<i2').tobytes())
    return buf.getvalue()


def fixture(path):
    demo=json.loads(Path('episodes/NEXUS_EP001/episode.json').read_text())
    template=demo['panels']
    demo.update(episodeId='synthetic_audio_test',title='10-panel audio test (synthetic)',panels=[])
    with zipfile.ZipFile(path,'w',zipfile.ZIP_DEFLATED) as z:
        for i in range(10):
            p=copy.deepcopy(template[i%2])
            p.update(id='p'+str(i),order=i+1,image=f'panels/{i}.png',durationSec=.6,
                     narration=[dict(text='Synthetic tone',audioFile=f'voice/{i}.wav',startSec=.04)],audioCues=[])
            if i==2:
                p['audioCues']=[dict(file='voice/dialogue.wav',startSec=.05,type='dialogue')]
            demo['panels'].append(p)
            buf=BytesIO()
            Image.new('RGB',(160,90),'red' if i%2==0 else 'blue').save(buf,'PNG')
            z.writestr(p['image'],buf.getvalue())
            z.writestr(f'voice/{i}.wav',tone(400+100*i,.44))
        z.writestr('voice/dialogue.wav',tone(1800,.95))
        z.writestr('episode.json',json.dumps(demo))


def probe(path):
    meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(path)]))
    print([(s['codec_type'],s['codec_name']) for s in meta['streams']])
    assert {s['codec_type'] for s in meta['streams']}=={'video','audio'}
    def extract(*args):
        return subprocess.check_output(['ffmpeg','-v','error','-i',str(path),*args,'-'])
    pcm=np.frombuffer(extract('-vn','-ac','1','-ar','24000','-f','f32le'),dtype='<f4')
    frames=np.frombuffer(extract('-an','-vf','fps=20,scale=1:1','-pix_fmt','rgb24','-f','rawvideo'),dtype=np.uint8).reshape(-1,3)
    print("Audio seconds and resampled frame count",len(pcm)/24000,len(frames))
    assert 5.8<len(pcm)/24000<6.4 and 115<len(frames)<130
    def power(at,freq,duration=.18):
        data=pcm[int(24000*at):int(24000*(at+duration))]
        return abs(np.mean(data*np.exp(-2j*np.pi*freq*np.arange(len(data))/24000)))
    for i in range(10):
        t=i*.6+.17
        assert power(t,400+i*100)>.009,(i,power(t,400+i*100))
        assert power(t,220)>.003 and power(t,2100)>.004
        rgb=frames[round((t+.1)*20)]
        assert rgb[2 if i%2 else 0]>120,(i,rgb)
    assert power(1.45,1800)>.01 and power(1.45,2700)>.01
    assert power(1.45,3100)<.001  # muted track
    assert power(.24,220)<power(.565,220,.035) or power(.24,220)<.02
    print('Verified 10 consecutive voice windows, alternating panels, music, ambience, dialogue, SFX, mute',
          round(len(pcm)/24000,3),'s, peak',np.max(abs(pcm)))


def run(browser,url,tmp):
    page=browser.new_page(is_mobile=True,has_touch=True,viewport={'width':390,'height':844})
    page.set_default_timeout(6000)
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto(url)
    loc=page.locator
    def tap(id):loc('#'+id).tap()
    def tab(name):loc('[data-tab='+name+']').tap()
    def wait():page.wait_for_function("()=>!document.querySelector('.app').inert")
    def enter(id,n):
        f=loc('#'+id)
        f.fill(str(n))
        f.blur()
    def upload(id,paths):
        with page.expect_file_chooser() as picker:tap(id)
        picker.value.set_files(paths)
        wait()
    def download(id):
        with page.expect_download(timeout=15000) as result:tap(id)
        return result.value.path()
    def snapshot():
        tab('export')
        data=json.loads(download('exportJsonBtn').read_text())
        tab('audio')
        return data
    def add(track,paths):
        loc('#trackPick').select_option(index=track)
        upload('audioFiles',paths)
    def wav(name,hz,duration):
        path=tmp/(name+'.wav')
        path.write_bytes(tone(hz,duration))
        return path
    wait()
    tab('import')
    package=tmp/'fixture.zip'
    fixture(package)
    upload('zipInput',package)
    assert loc('.panel-card').count()==10,loc('#importSummary').text_content()
    tab('audio')
    assert loc('.wave canvas').count()==11,errors
    add(2,[wav('music',220,3.4),wav('end',220,3.4)])
    tap('crossfade')
    enter('trackVolume',85)
    enter('masterVolume',90)
    tap('duckMusic')
    add(4,[wav('ambience',2100,6.1)])
    enter('audioTime',1.2)
    add(3,[wav('impact',2700,.85)])
    enter('fadeIn',.05)
    enter('fadeOut',.1)
    tap('newTrack')
    enter('trackName','Muted test')
    upload('audioFiles',[wav('mute',3100,1.4)])
    loc('[aria-label="mute Muted test"]').tap()
    assert loc('.lane[data-track]').count()==6
    enter('audioTime',1.55)
    tap('splitClip')
    tap('duplicateClip')
    tap('deleteClip')
    loc('#clipPick').select_option(index=15)
    upload('replaceClip',[wav('replacement',3100,1.3)])
    enter('trimIn',.1)
    enter('trimOut',.32)
    enter('clipVolume',75)
    loc('[aria-label="solo Muted test"]').tap()
    assert loc('[aria-label="solo Muted test"]').get_attribute('aria-pressed')=='true'
    loc('[aria-label="solo Muted test"]').tap()
    data=snapshot()
    a=data['audio']
    assert len(a['clips'])==17 and a['ducking'] and a['master']==.9,a
    assert a['clips'][11]['fadeOut']==a['clips'][12]['fadeIn']==.25
    assert a['clips'][15]['offsetSec']==.1 and abs(a['clips'][15]['durationSec']-.22)<.001
    assert a['clips'][15]['volume']==.75 and a['tracks'][5]['mute']
    enter('audioTime',2.2)
    page.evaluate("""()=>{
      window.scheduled=[];
      const orig=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){scheduled.push(args);return orig.apply(this,args)}
    }""")
    tap('playBtn')
    page.wait_for_timeout(180)
    tap('playBtn')
    assert any(abs(offset-2.2)<.002 for when,offset,duration in page.evaluate('scheduled'))
    paused=float(loc('#audioTime').input_value())
    assert 2.2<paused<3
    tap('playBtn')
    page.wait_for_timeout(120)
    tap('playBtn')
    assert float(loc('#audioTime').input_value())>paused
    tap('rewind')
    tab('edit')
    enter('editDuration',1.2)
    tab('audio')
    loc('#clipPick').select_option(index=1)
    assert abs(float(loc('#clipStart').input_value())-1.24)<.01
    loc('#clipPick').select_option(index=14)
    assert float(loc('#clipStart').input_value())==1.2
    tab('edit')
    enter('editDuration',.6)
    tab('audio')
    print('Clip operations, playback offsets, pause/resume, crossfade and duration anchors passed')
    tap('saveBtn')
    wait()
    page.reload()
    wait()
    assert snapshot()['audio']==a
    tab('export')
    archive=download('exportZipBtn')
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None and 'audio/music.wav' in z.namelist()
        assert json.loads(z.read('episode.json'))['audio']==a
    page.on('dialog',lambda d:d.accept())
    tab('import')
    upload('zipInput',[dict(name='episode.zip',mimeType='application/zip',buffer=archive.read_bytes())])
    assert 'Restored' in loc('#importSummary').text_content(),loc('#importSummary').text_content()
    assert snapshot()['audio']==a
    tab('export')
    video=download('fast2Video' if '--fast2' in sys.argv else 'fastVideo' if '--fast' in sys.argv else 'exportVideoBtn')
    probe(video)
    if '--sample' in sys.argv:
        Path('../KomaFlow-audio-check.zip').write_bytes(archive.read_bytes())
        Path('../KomaFlow-audio-check.webm').write_bytes(video.read_bytes())
    tab('audio')
    for size in [(390,844),(844,390),(360,740)]:
        page.set_viewport_size(dict(width=size[0],height=size[1]))
        assert loc('main').evaluate('el=>el.scrollWidth<=el.clientWidth+1'),size
    assert not errors,errors
    print('IndexedDB, ZIP round trip and portrait/landscape checks passed')
    page.set_viewport_size({'width':390,'height':844})
    tab('audio')
    tap('rewind')
    tap('zoomIn')
    first=loc('.wave').first
    first.scroll_into_view_if_needed()
    rect=first.bounding_box()
    x,y=rect['x']+10,rect['y']+15
    touch=page.context.new_cdp_session(page)
    for event,dx,dy in [('touchStart',0,0),('touchMove',65,76),('touchEnd',0,0)]:
        touch.send('Input.dispatchTouchEvent',{'type':event,'touchPoints':[] if event=='touchEnd' else [{'x':x+dx,'y':y+dy}]})
    touch.detach()
    page.wait_for_timeout(450)
    assert loc('#clipTrack').input_value()=='dialogue'
    data=snapshot()
    moved=data['audio']['clips'][0]
    assert moved['trackId']=='dialogue' and moved['startSec']>.7,moved
    loc('#clipTrack').select_option(index=0)
    loc('#anchor').select_option(index=0)
    enter('clipStart',.125)
    assert snapshot()['audio']['clips'][0]['panelId'] is None
    loc('#clipPick').select_option(index=1)
    tap('fitNarration')
    assert snapshot()['panels'][1]['durationSec']==.5
    enter('audioTime',.17)
    tap('playBtn')
    enter('audioTime',2.61)
    page.wait_for_timeout(180)
    assert loc('#playBtn').inner_text()=='Pause'
    tap('playBtn')
    assert 2.61<float(loc('#audioTime').input_value())<3.5
    print('Touch drag, absolute entry, explicit fit and playing seek passed')
    formats=[]
    for suffix in ['mp3','ogg','m4a']:
        target=tmp/('format.'+suffix)
        subprocess.run(['ffmpeg','-v','error','-i',str(tmp/'impact.wav'),str(target)],check=True)
        formats.append(target)
    add(0,formats)
    print('Decode report',loc('#audioNotice').inner_text())
    assert len(snapshot()['audio']['clips'])>=19
    assert not errors,errors
    # A separately authored 1.1 arrangement takes precedence over v1 cue migration.
    mix={'master':1,'ducking':True,'tracks':[
        dict(id=k,name=k,kind=k) for k in ('music','narration','sfx')
    ],'clips':[
        dict(id='bed',file='bed.wav',trackId='music',startSec=0,durationSec=3),
        dict(id='voice',file='voice.wav',trackId='narration',startSec=.7,durationSec=.65),
        *[dict(id=f'fx{i}',file='voice.wav',trackId='sfx',startSec=2.25,durationSec=.5,volume=2) for i in range(9)]
    ]}
    manifest=dict(schemaVersion='1.1',audio=mix,panels=[dict(id='p',image='test.png',durationSec=3,
        narration=[{'text':'keep only','audioFile':'not-in-zip.wav'}])])
    pack=tmp/'stress.zip'
    with zipfile.ZipFile(pack,'w') as z:
        z.writestr('episode.json',json.dumps(manifest))
        z.writestr('bed.wav',tone(300,3.1))
        z.writestr('voice.wav',tone(900,.8))
        z.writestr('test.png',zipfile.ZipFile(package).read('panels/0.png'))
    tab('import')
    upload('zipInput',pack)
    assert len(snapshot()['audio']['clips'])==11
    tab('export')
    video=download('fast2Video' if '--fast2' in sys.argv else 'fastVideo' if '--fast' in sys.argv else 'exportVideoBtn')
    pcm=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(video),'-vn','-f','f32le','-']),dtype='<f4')
    channels,rate=map(int,subprocess.check_output(['ffprobe','-v','error','-select_streams','a:0','-show_entries','stream=channels,sample_rate','-of','csv=p=0',str(video)]).decode().strip().split(',')[::-1])
    peak=float(np.max(np.abs(pcm)))
    pcm=pcm.reshape(-1,channels).mean(axis=1)
    def level(t):
        window=pcm[int(t*rate):int((t+.2)*rate)]
        return abs(np.mean(window*np.exp(-2j*np.pi*300*np.arange(len(window))/rate)))
    ratio=level(.9)/level(.25)
    recovered=level(1.9)/level(.25)

    print('Ducking, recovery and decoded peak',ratio,recovered,peak)
    assert .18<ratio<.4 and .9<recovered<1.1
    assert .7<peak<1.0
    assert not errors,errors
    page.close()


if __name__=='__main__':
    with TemporaryDirectory() as folder,sync_playwright() as pw:
        server=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
        Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
        url='https://dearsvincent-ctrl.github.io/Komaflow/' if '--live' in sys.argv else f'http://127.0.0.1:{server.server_port}/docs/'
        run(browser,url,Path(folder))
        browser.close()
        server.shutdown()
