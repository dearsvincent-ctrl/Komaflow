"""Generated moving color bars, timed tones, mobile input and decoded render checks."""
import json,sys,subprocess,zipfile,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
import numpy as np
from pages import site_url
from audio import tone


def ff(*args):
    return subprocess.check_output(['ffmpeg','-v','error','-y',*args])


def generate(d):
    Image.new('RGB',(320,180),'lime').save(d/'still.png')
    (d/'voice.wav').write_bytes(tone(1825,4))
    for ext,video,audio,hz in [('mp4','libx264','aac',550),('webm','libvpx-vp9','libopus',720)]:
        ff('-f','lavfi','-i',"color=red:s=320x180:r=30:d=2,drawbox=x=0:y=0:w=iw:h=ih:c=blue:t=fill:enable='gte(t,1)',drawgrid=w=40:h=40:t=1:c=white@0.2",
           '-f','lavfi','-i',f"sine=f={hz}:d=2:r=48000,volume=0:enable='lt(t,1)'",
           '-c:v',video,'-c:a',audio,d/('movie.'+ext))


def check(path,real=False):
    probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',path]))['streams']
    assert [s['codec_type'] for s in probe]==['video','audio']
    assert (probe[0]['width'],probe[0]['height'])==(1280,720)
    frames=np.frombuffer(ff('-i',path,'-an','-vf','scale=1:1','-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo','-'),np.uint8).reshape(-1,3)
    pcm=np.frombuffer(ff('-i',path,'-vn','-ar','48000','-ac','1','-f','f32le','-'),'<f4')
    def power(start,hz,duration=.1):
        chunk=pcm[round(start*48000):round((start+duration)*48000)]
        return abs(np.sum(chunk*np.exp(-2j*np.pi*np.arange(len(chunk))*hz/48000)))*2/len(chunk)
    print('Decoded',probe[0]['codec_name'],probe[1]['codec_name'],len(frames),'frames',len(pcm)/48000,'s')
    if real:
        assert len(frames)>30 and {0,1,2}==set(frames.argmax(axis=1))
    else:
        assert len(frames)==120
        for i,channel in [(0,1),(14,1),(20,0),(29,0),(30,2),(44,2),(45,0),(74,0),(75,2),(104,2),(105,2),(110,1)]:
            assert frames[i].argmax()==channel,(i,frames[i])
        assert frames[15,1]>frames[15,0] and frames[17,0]>frames[17,1]
        assert frames[108,1]>60 and frames[108,2]>60
        onset=next(i/1000 for i in range(950,1100) if power(i/1000,825,.005)>.025)
        print('Source tone onset',onset,'picture cut 1.0 s')
        assert abs(onset-1)<.02
    print("tone levels",power(.75,825),power(1.2,825),power(1.2,1825),power(2.9,720))
    assert power(1.2,825)>.03 and power(1.2,1825)>.05
    assert power(.75,825)<.005 and power(2.9,720)<.005 and power(2.9,1825)>.05


def run(page,url,d):
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda x:x.accept())
    page.goto(url)
    loc=page.locator
    def wait():page.wait_for_function("()=>!document.querySelector('.app').inert")
    def tap(id):
        loc('#'+id).tap()
        wait()
    def tab(name):loc('[data-tab='+name+']').tap()
    def enter(id,n):
        loc('#'+id).fill(str(n))
        loc('#'+id).blur()
    def upload(id,files):
        loc('#'+id).set_input_files(files)
        page.wait_for_function("id=>!document.getElementById(id).value",arg=id)
        wait()
    def download(id):
        tab('export')
        with page.expect_download(timeout=30000) as dl:tap(id)
        return dl.value.path()
    def snapshot():return json.loads(download('timelineJsonBtn').read_text())
    def select(i):
        tab('panels')
        loc('.panel-card').nth(i).tap()
        tab('edit')
    wait()
    upload('addImagesInput',d/'still.png')
    select(0)
    enter('editDuration',.5)
    tab('panels')
    upload('videoFiles',[d/'movie.mp4',d/'movie.webm'])
    assert loc('.panel-card').count()==3,loc('#importSummary').text_content()
    assert 'Source sound available' in loc('#videoInfo').text_content()
    assert loc('.panel-card img').nth(1).get_attribute('src').startswith('data:image/jpeg')
    upload('addImagesInput',d/'still.png')
    select(3)
    enter('editDuration',.5)
    initial=snapshot()
    assert [p['durationSec'] for p in initial['panels']]==[.5,2,2,.5]
    select(1)
    enter('videoIn',.25)
    enter('videoOut',1.75)
    enter('videoSpeed',1.5)
    enter('videoVolume',50)
    loc('#videoTransition').select_option('crossfade')
    enter('blendSeconds',.1)
    tap('applyVideo')
    enter('videoCut',.4)
    tap('splitVideo')
    assert loc('.panel-card').count()==5,loc('#importSummary').text_content()
    select(4)
    loc('#stillTransition').select_option('dissolve')
    enter('stillSeconds',.2)
    tap('applyBlend')
    select(3)
    loc('#videoMute').check()
    tap('applyVideo')
    tab('panels')
    tap('openActions')
    loc('#movePosition').select_option('2')
    tap('movePanel')
    assert snapshot()['panels'][1]['video']['file'].endswith('.webm')
    tab('panels')
    tap('undoOrder')
    tab('audio')
    enter('audioTime',0)
    upload('audioFiles',[d/'voice.wav'])
    enter('audioTime',1.23)
    page.wait_for_function("()=>document.querySelector('canvas').getContext('2d').getImageData(640,360,1,1).data[2]>180")
    tap('playBtn')
    page.wait_for_timeout(430)
    tap('playBtn')
    assert float(loc('#audioTime').input_value())>1.48,loc('#importSummary').text_content()
    saved=snapshot()
    panels=saved['panels']
    assert [p['durationSec'] for p in panels]==[.5,.4,.6,2,.5]
    assert panels[1]['video']['outSec']==panels[2]['video']['inSec']
    assert panels[3]['video']['mute']
    assert len({p['id'] for p in panels})==5
    tap('saveBtn')
    page.reload()
    wait()
    assert snapshot()==saved
    archive=download('exportZipBtn')
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None
        for f in ['movie.mp4','movie.webm']:assert z.read('video/'+f)==(d/f).read_bytes()
    tab('import')
    upload('zipInput',archive)
    assert 'Restored' in loc('#importSummary').text_content(),loc('#importSummary').text_content()
    after=snapshot()
    assert after==saved
    print('Import, thumbnails, trims, split, speed, levels, mute, move, seek, play, save, ZIP passed')
    for name in ['fast2Video','fastVideo','exportVideoBtn']:
        check(download(name),name=='exportVideoBtn')
        assert snapshot()==saved
    tab('import')
    upload('appendZipInput',archive)
    extra=snapshot()
    assert extra['panels'][:5]==panels and len(extra['panels'])==10
    assert extra['panels'][6]['video']['file']=='append-1/video/movie.mp4'
    with zipfile.ZipFile(d/'episode.zip','w') as z:
        z.write(d/'movie.webm','movie.webm')
        z.writestr('episode.json',json.dumps({'panels':[{'id':'v','video':{'file':'movie.webm','inSec':.5,'outSec':1.5}}]}))
    tab('import')
    upload('zipInput',d/'episode.zip')
    data=snapshot()
    assert len(data['panels'])==1 and data['panels'][0]['durationSec']==1
    pcm=np.frombuffer(ff('-i',download('fast2Video'),'-vn','-ac','1','-ar','48000','-f','f32le','-'),'<f4')
    assert np.max(np.abs(pcm[:20000]))<.01 and np.max(np.abs(pcm[30000:]))>.05
    tab('panels')
    upload('videoFiles',dict(name='broken.mp4',mimeType='video/mp4',buffer=b'bad'))
    assert 'failed' in loc('#importSummary').text_content()
    assert snapshot()==data
    assert not errors,errors
    print('Video append, external manifest, WebM source sound and invalid media rollback passed')


    # A portrait shot and a static panel, two overlapping external tracks, motion,
    # a timed bubble and a panel-relative cue after the split.
    ff('-f','lavfi','-i','testsrc2=size=270x480:rate=24:duration=2',
       '-an','-c:v','libx264',d/'silent.mp4')
    scene={'schemaVersion':'1.1','aspectRatio':'9:16','panels':[
        {'id':'movie','video':{'file':'silent.mp4','speed':2},
         'camera':{'start':{'zoom':1},'end':{'zoom':1.1}},'fx':{'vignette':True},
         'bubbles':[{'text':'Hybrid','startSec':.2,'endSec':.7}]},
        {'id':'image','image':'still.png','durationSec':.5}],
        'audio':{'tracks':[{'id':k,'kind':k,'name':k} for k in ['music','sfx']],
                 'clips':[{'id':'score','file':'voice.wav','trackId':'music','startSec':0,'durationSec':1.5},
                          {'id':'fx','file':'bell.wav','trackId':'sfx','panelId':'movie','startSec':.75,'durationSec':.2}]}}
    with zipfile.ZipFile(d/'portrait.zip','w',compression=zipfile.ZIP_DEFLATED) as z:
        for name in ['silent.mp4','still.png','voice.wav']:z.write(d/name,name)
        z.writestr('bell.wav',tone(1200,1))
        z.writestr('episode.json',json.dumps(scene))
    tab('import')
    upload('zipInput',d/'portrait.zip')
    old=snapshot()
    assert old['panels'][0]['id']=='movie',loc('#importSummary').text_content()
    select(0)
    enter('videoIn',2.5)
    tap('applyVideo')
    assert snapshot()==old
    select(0)
    enter('videoCut',.5)
    tap('splitVideo')
    split=snapshot()
    clip=split['audio']['clips'][1]
    assert split['sourceManifest']==scene
    assert clip['panelId']==split['panels'][1]['id'] and clip['startSec']==.25
    assert split['panels'][1]['bubbles'][0]['endSec']==.2
    tab('edit')
    loc('#tab-edit [data-undo]').tap()
    wait()
    assert snapshot()==old
    tab('edit')
    loc('#tab-edit [data-redo]').tap()
    wait()
    assert snapshot()==split
    loc('#fastFps').select_option('24')
    loc('#fastSize').select_option('1080')
    portrait=download('fast2Video')
    info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',portrait]))['streams'][0]
    assert (info['width'],info['height'])==(1080,1920)
    pictures=np.frombuffer(ff('-i',portrait,'-an','-vf','scale=32:32','-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo','-'),np.uint8).reshape(-1,32,32,3)
    assert len(pictures)==36
    assert all(np.any(pictures[i]!=pictures[i-1]) for i in range(1,24))
    assert pictures[30,14:18,:,1].mean()>220
    samples=np.frombuffer(ff('-i',portrait,'-vn','-ac','1','-ar','48000','-f','f32le','-'),'<f4')
    def magnitude(t,hz):
        section=samples[round(t*48000):round(t*48000)+4800]
        return abs(np.sum(section*np.exp(-2j*np.pi*np.arange(len(section))*hz/48000)))*2/len(section)
    assert magnitude(.8,1825)>.05 and magnitude(.8,1200)>.05 and magnitude(.4,1200)<.005
    assert snapshot()==split
    assert not errors,errors
    print('Portrait 1080x1920, 36 frames, moving footage, silent source, anchored SFX, music, undo/redo passed')


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as temp,site_url('--live' not in sys.argv) as url,sync_playwright() as pw:
        d=Path(temp)
        generate(d)
        b=pw.chromium.launch(executable_path='/usr/bin/chromium')
        run(b.new_page(is_mobile=True,has_touch=True,viewport={'width':390,'height':844}),url,d)
        b.close()
