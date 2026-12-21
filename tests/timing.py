"""Fractional timeline, update, clip selection, append and synchronization regression."""
from decimal import Decimal
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from io import BytesIO
import base64,copy,json,math,subprocess,sys,zipfile
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from audio import tone

def media(mime,data):
    return 'data:'+mime+';base64,'+base64.b64encode(data).decode()

def fixture():
    images=[]
    for color in ('red','blue'):
        out=BytesIO()
        Image.new('RGB',(160,90),color).save(out,'PNG')
        images.append(media('image/png',out.getvalue()))
    panels=[dict(id='p'+str(i),order=i+1,durationSec=[.6111111,1.12345678,.75000003][i%3],
                 image=images[i%2],camera=dict(start=dict(zoom=1),end=dict(zoom=1))) for i in range(129)]
    clips=[dict(id='voice'+str(i),file='tone.wav',trackId='voice',panelId='p'+str(i),
                startSec=.12345678,offsetSec=.0100123,durationSec=.218766) for i in (0,33,64,96,128)]
    clips.append(dict(id='absolute',file='tone.wav',trackId='music',startSec=4.03171234,
                      offsetSec=.0123456,durationSec=.17123))
    return dict(schemaVersion='1.1',panels=panels,unassigned=[],subtitles=[],
                packageFiles=[dict(path='tone.wav',data=media('audio/wav',tone(580,.5)))],
                audio=dict(tracks=[dict(id='voice',name='Voice',kind='narration'),
                                   dict(id='music',name='Score',kind='music')],clips=clips))

def starts(data):
    t=Decimal(0)
    times=[]
    for p in data['panels']:
        times.append(t)
        t+=Decimal(str(p['durationSec']))
    return times+[t]

def verify_video(path,project,fps):
    times=starts(project)
    def run(*args):
        return subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(path),*args,'-'])
    rgb=np.frombuffer(run('-an','-vf','scale=2:2','-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo'),
                      dtype=np.uint8).reshape(-1,12)
    cuts=np.where(np.diff((rgb[:,0]>rgb[:,2]).astype(int))!=0)[0]+1
    assert len(rgb)==math.ceil(times[-1]*fps)
    assert cuts.tolist()==[math.ceil(t*fps) for t in times[1:-1]]
    audio=np.frombuffer(run('-vn','-ar','48000','-ac','1','-f','f32le'),dtype='<f4')
    errors=[]
    for c in project['audio']['clips']:
        base=times[int(c['panelId'][1:])] if c.get('panelId') else Decimal(0)
        expected=round((base+Decimal(str(c['startSec'])))*48000)
        samples=np.flatnonzero(np.abs(audio[expected-2400:expected+2400])>.02)
        errors.append((int(samples[0])-2400)/48)
    assert max(map(abs,errors))<10,errors
    print(len(rgb),'frames, all',len(cuts),'cuts correct, onset errors ms',errors)
    return run('-map','0','-c','copy','-f','streamhash')

def run(page,url):
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda d:d.accept())
    page.goto(url+"previous/" if "--upgrade" in sys.argv else url)
    loc=page.locator
    def wait():page.wait_for_function("()=>!document.querySelector('.app').inert")
    def tab(t):loc('[data-tab='+t+']').tap()
    def tap(id):loc('#'+id).tap()
    def download(id):
        with page.expect_download(timeout=300000) as dl:tap(id)
        wait()
        return dl.value.path()
    def snapshot():
        tab('export')
        return json.loads(download('exportJsonBtn').read_text())
    def upload(id,data):
        tab('export' if id=='importBackupInput' else 'import')
        is_json=isinstance(data,dict)
        ext='json' if is_json else 'zip'
        loc('#'+id).set_input_files(dict(name='episode.'+ext,mimeType='application/'+ext,
            buffer=json.dumps(data).encode() if is_json else data))
        page.wait_for_function('id=>!document.getElementById(id).value',arg=id)
        wait()
    def reload():
        tap('saveBtn')
        wait()
        assert 'Saved locally' in loc('#saveStatus').text_content()
        page.reload()
        wait()
    wait()
    source=fixture()
    # Start in the original legacy storage slot, as on an application update.
    page.evaluate("p=>localStorage.setItem('komaflow_project',JSON.stringify(p))",source)
    page.reload()
    wait()
    original=snapshot()
    assert starts(source)==starts(original)
    for a,b in zip(source['audio']['clips'],original['audio']['clips'],strict=True):
        assert all(b[k]==v for k,v in a.items())
    if '--upgrade' in sys.argv:
        tap('saveBtn')
        wait()
        page.goto(url)
        wait()
        assert snapshot()==original
        print('Prior release checkpoint reopened unchanged')
    tap('pinTiming')
    for _ in range(4):
        reload()
        assert snapshot()==original
    assert page.evaluate("JSON.parse(localStorage.getItem('komaflow_project'))")==source
    for _ in range(3):
        upload('zipInput',download('exportZipBtn').read_bytes())
        assert 'Restored' in loc('#importSummary').text_content()
        assert snapshot()==original
    tap('checkTiming')
    assert 'No timing changes' in loc('#timingReport').text_content()
    print('129 fractional panels, 6 clips, 4 saves and reloads, 3 ZIP round trips, zero change')
    tab('audio')
    assert float(loc('#clipStart').input_value())==.12345678
    loc('.wave').first.tap()
    page.wait_for_timeout(100)
    assert snapshot()==original
    tab('edit')
    loc('#editDuration').fill('')
    loc('#editDuration').blur()
    assert snapshot()==original
    timeline=page.evaluate("""panels=>{
      const t=EpisodeTime.build(panels);
      return [t.starts,t.frames(24),t.starts.slice(1,-1).every((v,i)=>
        t.locate(v)[0]===i+1 && t.locate(v-1e-10)[0]===i)];
    }""",source['panels'])
    assert timeline==[list(map(float,starts(source))),math.ceil(starts(source)[-1]*24),True]
    assert page.evaluate("""()=>{
      const t=EpisodeTime.build(Array.from({length:1000},(_,id)=>({id,durationSec:.1})));
      const u=EpisodeTime.build([{id:1,durationSec:1.0000000001}]);
      return [t.end,t.frames(30),u.frames(30)];
    }""")==[100,3000,31]
    if '--video' in sys.argv:
        loc('#fastFps').select_option('24')
        fast=verify_video(download('fastVideo'),original,24)
        optimized=verify_video(download('fast2Video'),original,24)
        assert fast==optimized and snapshot()==original
        print('Identical compressed picture and audio streams across offline modes')
    small=copy.deepcopy(original)
    small['panels']=small['panels'][:2]
    small['audio']['clips']=[small['audio']['clips'][0],small['audio']['clips'][-1]]
    small['audio']['clips'][-1]['startSec']=.72173456
    upload('importBackupInput',small)
    tab('export')
    batch=download('exportZipBtn').read_bytes()
    upload('importBackupInput',original)
    for _ in range(3):
        before=snapshot()
        upload('appendZipInput',batch)
        after=snapshot()
        assert after['panels'][:len(before['panels'])]==before['panels']
        assert after['audio']['clips'][:-2]==before['audio']['clips']
        relative,absolute=after['audio']['clips'][-2:]
        assert relative['startSec']==.12345678 and relative['panelId']==after['panels'][-2]['id']
        assert absolute['startSec']==float(starts(before)[-1]+Decimal('.72173456'))
    reload()
    assert snapshot()==after
    tap('checkTiming')
    assert 'Cumulative change across original panels 0 s' in loc('#timingReport').text_content()
    tab('edit')
    loc('#editDuration').fill('0.6211111')
    loc('#editDuration').blur()
    change=snapshot()
    assert change['audio']==after['audio']
    tap('checkTiming')
    report=loc('#timingReport').text_content()
    for part in ('Panel p0 duration','Panel p1 episode start','Audio voice33 episode start','+0.01 s'):
        assert part in report,part
    assert 'Audio absolute episode start' not in report
    assert snapshot()==change
    modified=copy.deepcopy(change)
    modified['audio']['clips'][0]['offsetSec']=.019
    upload('importBackupInput',modified)
    tap('checkTiming')
    assert 'Audio voice0 source offset' in loc('#timingReport').text_content()
    print('3 appends, independent anchors, absolute timing, explicit ripple and read-only comparison passed')
    old=copy.deepcopy(source)
    old.pop('audio')
    old['schemaVersion']='1.0'
    old['panels'][0]['durationSec']=.489
    old['panels'][1]['durationSec']=60.003
    old['panels'][2]['narration']=[dict(audioFile='tone.wav',startSec=.12345678,offsetSec=.01456,durationSec=.22222)]
    upload('importBackupInput',old)
    migrated=snapshot()
    assert starts(migrated)==starts(old)
    c=migrated['audio']['clips'][0]
    assert (c['panelId'],c['startSec'],c['offsetSec'],c['durationSec'])==('p2',.12345678,.01456,.22222)
    reload()
    assert snapshot()==migrated
    tap('checkTiming')
    assert 'source offset' in loc('#timingReport').text_content() or 'removed' in loc('#timingReport').text_content()
    print('Legacy cue migration and durations outside old editor limits survived reload')
    assert not errors,errors

if __name__=='__main__':
    with sync_playwright() as pw:
        class Handler(SimpleHTTPRequestHandler):
            def translate_path(self,path):
                if path.startswith('/docs/previous/'):
                    from pathlib import Path
                    root=Path('../scratch/t0/docs').resolve()
                    return str(root/Path(super().translate_path(path)).relative_to(Path('docs/previous').resolve()))
                return super().translate_path(path)
        server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
        Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
        url='https://dearsvincent-ctrl.github.io/Komaflow/' if '--live' in sys.argv else f'http://127.0.0.1:{server.server_port}/docs/'
        run(browser.new_page(is_mobile=True,has_touch=True,viewport={'width':390,'height':844}),url)
        browser.close()
        server.shutdown()
