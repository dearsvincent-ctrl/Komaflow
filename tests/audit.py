from playwright.sync_api import sync_playwright
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from tempfile import TemporaryDirectory
from io import BytesIO
from PIL import Image
import sys,json,subprocess

def png(name,color):
    buf=BytesIO()
    im=Image.new('RGB',(128,72),color)
    im.paste('green',(0,0,20,72))
    im.save(buf,'PNG')
    return dict(name=name,mimeType='image/png',buffer=buf.getvalue())

server=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}/'
baseline='--original' in sys.argv
url=base+('originals/komaflow-fixed.html' if baseline else 'docs/')
if '--live' in sys.argv:
    assert not baseline
    url='https://dearsvincent-ctrl.github.io/Komaflow/'
with TemporaryDirectory() as tmp,sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
    page=browser.new_page(is_mobile=True,has_touch=True,viewport={'width':360,'height':740})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    loc=page.locator
    def tab(name):loc('[data-tab='+name+']').tap()
    def upload(name,files):
        with page.expect_file_chooser(timeout=3000) as pick:loc('#'+name+'Input').tap()
        pick.value.set_files(files)
        page.wait_for_function("id=>!document.getElementById(id).value",arg=name+'Input')
    def paste(data):
        loc('#pasteManifest').fill('```json\n'+json.dumps(data)+'\n```')
        loc('#pasteManifestBtn').tap()
        page.wait_for_function("()=>!document.querySelector('.app').inert")
    def sources():return loc('.panel-card img').evaluate_all('els=>els.map(e=>e.src)')
    def backup():
        tab('export')
        with page.expect_download() as dl:loc('#exportJsonBtn').tap()
        return json.loads(dl.value.path().read_text())
    page.goto(url)
    page.wait_for_function("()=>!document.querySelector('.app').inert")
    upload('addImages',[png('a.png','red')])
    a=sources()[0]
    tab('import')
    upload('batchImages',[png('panel-10.png','blue'),png('panel-02.png','orange')])
    _,two,ten=sources()
    paste({'aspectRatio':'9:16','panels':[{'image':'dir/panel-10.png'},{'filename':'a.png'}]})
    print('filename mapping and retention',sources()==[ten,a],'main height',loc('main').evaluate('e=>e.clientHeight'))
    tab('edit')
    before=sources()
    upload('replaceImage',[dict(name='bad.png',mimeType='image/png',buffer=b'bad')])
    print('corrupt replacement protected',sources()==before)
    page.evaluate("localStorage.setItem('komaflow_project',JSON.stringify({panels:[{title:'STALE'}]}))")
    loc('#saveBtn').tap()
    page.wait_for_function("()=>document.querySelector('#toast').textContent.includes('Saved')")
    page.reload()
    page.wait_for_timeout(350)
    print('restored panel count',len(sources()),errors)
    if baseline:sys.exit()
    assert sources()==[ten,a] and before==sources()
    assert loc('main').evaluate('e=>e.clientHeight')>200
    assert page.evaluate("document.querySelector('#stageCanvas').height")==1280
    tab('edit')
    upload('replaceImage',[png('new.png','purple')])
    replaced=sources()[0]
    assert replaced!=ten
    snap=backup()
    assert snap['unassigned'][0]['image']==two
    assert snap['panels'][0]['assetPath']=='new.png'
    page.on('dialog',lambda d:d.accept())
    def restore(data):
        tab('export')
        upload('importBackup',[dict(name='episode.json',mimeType='application/json',buffer=json.dumps(data).encode())])
    restore({'panels':[]})
    assert sources()==[]
    restore(snap)
    assert backup()==snap
    restore({'panels':[{'image':'data:image/png;base64,bad'}]})
    assert backup()==snap
    tab('import')
    paste({'panels':[{'bubbles':[None]}]})
    assert sources()==[replaced,a]
    loc('#pasteManifest').fill('{')
    loc('#pasteManifestBtn').tap()
    assert 'Invalid JSON' in loc('#importSummary').inner_text()
    restore({'panels':[]})
    tab('import')
    data={'aspectRatio':'16:9','panels':[
        {'order':2,'filename':'folder/panel-10.png','durationSec':.6},
        {'order':1,'image':'panel-2.jpg','durationSec':.6,
         'camera':{'start':{'zoom':1},'end':{'zoom':1.25,'x':.1}},
         'bubbles':[{'text':'TEST','type':'shout'}],
         'fx':{'shake':True,'speedLines':True,'flash':True,'vignette':True}}]}
    upload('manifest',[dict(name='episode.json',mimeType='application/json',buffer=b'\xef\xbb\xbf'+json.dumps(data).encode())])
    tab('export')
    loc('#exportVideoBtn').tap()
    assert 'Add all' in loc('#exportStatus').inner_text()
    tab('import')
    upload('batchImages',[png('panel-10.png','blue'),png('panel-02.png','orange')])
    assert sources()==[two,ten]
    upload('subtitle',[dict(name='test.srt',mimeType='text/plain',buffer=b'1\n00:00:00,000 --> 00:00:01,000\nHi')])
    assert len(backup()['subtitles'])==1
    print('replacement, backup, validation, manifest-first and subtitles passed')
    page.evaluate("""()=>{
      window.ops=[];
      for(const method of ['translate','scale','ellipse','fillText','lineTo','createRadialGradient','fillRect']){
        const ctx=document.querySelector('canvas').getContext('2d'),original=ctx[method];
        ctx[method]=function(...args){ops.push([method,...args]);return original.apply(this,args)}
      }
    }""")
    def seek(value):
        return loc('#scrubRange').evaluate("""(e,n)=>{
          ops.length=0;e.value=n;e.dispatchEvent(new Event('input'));return ops
        }""",value)
    start,mid,end=seek(0),seek(50),seek(100)
    assert ['scale',1.25,1.25] in end and ['scale',1,1] in start
    assert any(op[0]=='translate' and abs(op[1]-704)>1 for op in mid)
    assert any(op[:2]==['fillText','TEST'] for op in mid)
    assert sum(op[0]=='lineTo' for op in mid)==24
    assert {'ellipse','createRadialGradient'}<=set(op[0] for op in mid)
    assert len(start)==len(mid)+1
    seek(0)
    loc('#playBtn').tap()
    page.wait_for_function("()=>Number(document.querySelector('#scrubRange').value)>15")
    loc('#playBtn').tap()
    paused=float(loc('#scrubRange').input_value())
    page.wait_for_timeout(100)
    assert float(loc('#scrubRange').input_value())==paused
    loc('#playBtn').tap()
    page.wait_for_function("()=>document.querySelector('#playBtn').textContent==='Play'",timeout=4000)
    assert loc('#statusBadge').inner_text()=='2 / 2'
    loc('#playBtn').tap()
    assert loc('#statusBadge').inner_text()=='1 / 2'
    loc('#playBtn').tap()
    print('camera, bubble, FX, seek, pause, resume and replay passed')
    tab('export')
    with page.expect_download(timeout=8000) as dl:loc('#exportVideoBtn').tap()
    clip=dl.value.path()
    probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-count_frames','-of','json',str(clip)]))['streams'][0]
    print(dl.value.suggested_filename,probe['codec_name'],probe['width'],probe['height'],probe['nb_read_frames'])
    assert int(probe['nb_read_frames'])>10 and probe['width']==1280
    frames=subprocess.check_output(['ffmpeg','-v','error','-i',str(clip),'-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','-'])
    pixels=list(zip(*[iter(frames)]*3))
    assert any(r>b+50 for r,g,b in pixels) and pixels[-1][2]>pixels[-1][0]+50
    assert not errors,errors
    print('video frame sequence passed')
    restore({'panels':[]})
    tab('import')
    paste({'panels':[{'filename':'a-01.png'},{'filename':'a1.jpg'}]})
    upload('batchImages',[png('a1.webp','red')])
    assert len(sources())==2
    upload('batchImages',[png('a1.jpg','blue'),png('a-01.png','orange')])
    assert sources()==[two,ten]
    loc('#appendExtras').tap()
    assert sources()==[two,ten,a]
    print('ambiguous alias retained, exact names matched')
    import zipfile,base64,copy,wave
    nexus=Path('episodes/NEXUS_EP001/episode.json')
    original=json.loads(nexus.read_text())
    restore({'panels':[]})
    tab('import')
    red,blue=png('698','red'),png('699','blue')
    red['mimeType']='application/octet-stream'
    upload('batchImages',[blue,red])
    assert sources()==[a,ten]
    upload('manifest',[nexus.resolve()])
    assert len(sources())==2 and loc('#choices select').count()==2
    pending=backup()
    assert pending['sourceManifest']==original and len(pending['unassigned'])==2
    restore(pending)
    loc('#byOrder').tap()
    assert loc('#choices select').first.input_value()=='0'
    assert a not in sources()
    loc('#applyMatches').tap()
    assert sources()==[a,ten]
    assigned=backup()
    assert assigned['width']==1920 and assigned['height']==1080
    for panel,src in zip(assigned['panels'],original['panels']):
        assert panel['assetPath']==src['image']
        for name,value in src.items():
            if name!='image':assert panel[name]==value,name
    tab('import')
    paste(original)
    assert sources()==[a,ten]
    restore({'panels':[]})
    tab('import')
    paste(original)
    upload('batchImages',[red,blue])
    picks=loc('#choices select')
    picks.first.select_option('1')
    picks.last.select_option('1')
    loc('#applyMatches').tap()
    assert a not in sources() and ten not in sources()
    picks.last.select_option('0')
    loc('#applyMatches').tap()
    assert sources()==[ten,a]
    print('NEXUS order preview, manual mapping, duplicate prevention and metadata passed')
    restore({'panels':[]})
    tab('import')
    scene=copy.deepcopy(original)
    scene['panels'][0]['narration'][0]['audioFile']='audio/voice.wav'
    scene['panels'][1]['audioCues'][0]['file']='audio/voice.wav'
    audio=BytesIO()
    with wave.open(audio,'wb') as out:
        out.setparams((1,2,8000,0,'NONE',''))
        out.writeframes(bytes(1600))
    def package(extra=None,method=zipfile.ZIP_DEFLATED):
        buf=BytesIO()
        with zipfile.ZipFile(buf,'w',compression=method) as z:
            z.writestr('demo/episode.json',json.dumps(scene))
            z.writestr('demo/panels/panel-02.png',blue['buffer'])
            z.writestr('demo/panels/panel-01.png',red['buffer'])
            z.writestr('demo/audio/voice.wav',audio.getvalue())
            z.writestr('demo/notes.txt',b'notes')
            if extra:z.writestr(extra,b'bad')
        return dict(name='episode.zip',mimeType='application/zip',buffer=buf.getvalue())
    upload('zip',[package()])
    assert sources()==[a,ten],loc('#importSummary').inner_text()
    assert loc('#extras audio').count()==1
    assert 'Panel 2 · dialogue · 0.5s' in loc('#extras').text_content()
    assert 'Panel 1 · narration · 0s' in loc('#extras').text_content()
    loc('#extras summary').tap()
    loc('#extras audio').evaluate("a=>a.play()")
    page.wait_for_function("()=>document.querySelector('#extras audio').ended",timeout=3000)
    snap=backup()
    assert snap['sourceManifest']==scene and len(snap['packageFiles'])==2
    assert base64.b64decode(snap['packageFiles'][0]['data'].split(',')[1])==audio.getvalue()
    restore({'panels':[]})
    restore(snap)
    assert backup()==snap
    tab('import')
    for extra in ['../escape','demo/panels/invalid.png','other/episode.json','demo/PANELS/panel-01.png']:
        upload('zip',[package(extra)])
        assert 'failed' in loc('#importSummary').inner_text()
        assert sources()==[a,ten]
    corrupt=package(method=zipfile.ZIP_STORED)
    corrupt['buffer']=corrupt['buffer'].replace(b'notes\x50\x4b',b'wrong\x50\x4b')
    upload('zip',[corrupt])
    assert 'failed' in loc('#importSummary').inner_text()
    upload('zip',[package(method=zipfile.ZIP_STORED)])
    assert backup()==snap
    incomplete=copy.deepcopy(snap)
    incomplete['packageFiles']=[]
    restore(incomplete)
    tab('import')
    assert '1 missing audio' in loc('#extras summary').inner_text()
    restore(snap)
    tab('edit')
    loc('#nextBtn').tap()
    assert not any(op[0]=='fillText' for op in seek(0))
    assert any(op[:2]==['fillText','OH MY GOD!'] for op in seek(50))
    assert not any(op[0]=='fillText' for op in seek(100))
    print('ZIP stored/deflated, wrapped folders, audio, backup, bad packages and timed dialogue passed')
    page.goto(url)
    page.set_content('<iframe sandbox="allow-scripts" src="'+url+'"></iframe>')
    frame=page.frames[-1]
    frame.locator('#addBlankBtn').click()
    frame.locator('#saveBtn').click()
    frame.wait_for_function("()=>document.querySelector('#toast').textContent.includes('backup')")
    assert frame.locator('.panel-card').count()==1 and not errors,errors
    print('sandbox startup and storage error passed')
    browser.close()
    for attempt in range(2):
        ctx=pw.chromium.launch_persistent_context(tmp,has_touch=True,executable_path='/usr/bin/chromium')
        page=ctx.new_page()
        loc=page.locator
        page.goto(url)
        page.wait_for_function("()=>!document.querySelector('.app').inert")
        manifest=page.evaluate("async()=>await (await fetch(document.querySelector('link[rel=manifest]').href)).json()")
        for icon in manifest['icons']:
            assert page.evaluate("async src=>{const i=new Image();i.src=src;await i.decode();return i.width}",icon['src'])==int(icon['sizes'].split('x')[0])
        if not attempt:
            upload('addImages',[png('p.png','red')])
            loc('#saveBtn').click()
            page.wait_for_function("()=>document.querySelector('#toast').textContent.includes('Saved')")
        else:
            assert sources()==[a]
        ctx.close()
    print('browser restart and manifest icon checks passed')
    server.shutdown()
