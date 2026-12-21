"""Run from repo root. Optional --photo uses an existing high-detail JPEG for the NEXUS timing benchmark."""
import argparse,base64,copy,io,json,os,subprocess,threading,time,zipfile
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import psutil
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright
from audio import tone

def url(data,mime):
    return 'data:'+mime+';base64,'+base64.b64encode(data).decode()

def episode(n,photo):
    p=json.loads(Path('episodes/NEXUS_EP001/episode.json').read_text())
    panels=p['panels']
    p.update(schemaVersion='1.1',unassigned=[],panels=[],audio=dict(master=.9,ducking=True,tracks=[],clips=[]),packageFiles=[])
    if photo:
        art=Image.open(photo)
    for i in range(n):
        q=copy.deepcopy(panels[int(i%5==1)])
        buf=io.BytesIO()
        if photo:
            art.crop((i*350,i*480,3200+i*350,1800+i*480)).save(buf,'JPEG',quality=94)
            q['image']=url(buf.getvalue(),'image/jpeg')
        else:
            im=Image.new('P',(1920,1080),55+i%125)
            im.putpalette([v for j in range(256) for v in (j,255-j,j//2)])
            dr=ImageDraw.Draw(im)
            dr.polygon([(0,0),(90+i,350),(1920,560+i%520),(1920,0)],fill=225)
            dr.ellipse((240+i,120,820+i,700),fill=20)
            dr.text((700,850),'Scene '+str(i),fill=255,font_size=80)
            im.save(buf,'PNG',bits=8)
            q.update(image=url(buf.getvalue(),'image/png'),durationSec=.5)
            if i%5==1:
                q['camera']['end']['x']=.06
                q['bubbles'][0].update(startSec=.1,endSec=.42)
                q['transition']=dict(type='crossfade',durationSec=.12)
            else:q['camera']['end']['zoom']=1
            if i%10==3:q['fx'].update(shake=True,flash=True,speedLines=True,vignette=True)
            if i%10==4:p['subtitles'].append(dict(text='Episode '+str(i),startSec=i*.5,endSec=i*.5+.3))
        q.update(id='p'+str(i),order=i+1)
        p['panels'].append(q)
    duration=sum(q['durationSec'] for q in p['panels'])
    for kind,hz in [('music',210),('dialogue',870)]:
        f=kind+'.wav'
        p['packageFiles'].append(dict(path=f,data=url(tone(hz,5),'audio/wav')))
        p['audio']['tracks'].append(dict(id=kind,kind=kind,name=kind,volume=.65))
        for t in range(0,int(duration),5):
            voice=kind=='dialogue'
            p['audio']['clips'].append(dict(id=kind+str(t),trackId=kind,file=f,startSec=t+(.12 if voice else 0),
                durationSec=.6 if voice else 5,fadeIn=.02,fadeOut=.03))
    return p

def measure(page,p,mode,out):
    loc=page.locator
    def wait():page.wait_for_function("()=>!document.querySelector('.app').inert",timeout=300000)
    wait()
    loc('[data-tab=export]').click()
    raw=out/'input.json'
    raw.write_text(json.dumps(p))
    loc('#importBackupInput').set_input_files(raw)
    page.wait_for_function("()=>!document.querySelector('#importBackupInput').value",timeout=300000)
    wait()
    assert loc('.panel-card').count()==len(p['panels']),loc('#importSummary').text_content()
    loc('[data-tab=export]').click()
    loc('#fastFps').select_option('24')
    print('loaded',len(p['panels']),raw.stat().st_size,flush=True)
    def timed(id,file=None):
        peak=[0]
        end=threading.Event()
        def sample():
            while not end.is_set():
                mem=0
                for proc in psutil.Process().children(recursive=True):
                    try:
                        if 'chrom' in proc.name():mem+=proc.memory_full_info().pss
                    except (psutil.Error,AttributeError): pass
                peak[0]=max(peak[0],mem)
                end.wait(.5)
        threading.Thread(target=sample,daemon=True).start()
        start=time.monotonic()
        try:
            if file:
                with page.expect_download(timeout=900000) as d:loc('#'+id).click()
                d.value.save_as(out/file)
            else:loc('#'+id).click()
            wait()
        finally:end.set()
        print(id,file,round(time.monotonic()-start,3),'s',round(peak[0]/1048576),'MiB peak sampled PSS',flush=True)
    timed('saveBtn')
    if mode=='save':
        loc('[data-tab=edit]').click()
        loc('#editTitle').fill('Retimed scene — metadata only')
        loc('[data-tab=export]').click()
    timed('saveBtn')
    if len(p['panels'])<510 or mode!='before':
        timed('exportZipBtn','first.zip')
        timed('exportZipBtn','second.zip')
        with zipfile.ZipFile(out/'second.zip') as z:
            assert z.testzip() is None
    if mode=='save':
        def snapshot():
            with page.expect_download() as d:loc('#exportJsonBtn').click()
            return json.loads(d.value.path().read_text())
        saved=snapshot()
        assert saved['panels'][0]['title'].startswith('Retimed')
        page.reload()
        wait()
        loc('[data-tab=export]').click()
        assert snapshot()==saved
        page.on('dialog',lambda d:d.accept())
        loc('[data-tab=import]').click()
        loc('#zipInput').set_input_files(out/'second.zip')
        page.wait_for_function("()=>!document.querySelector('#zipInput').value",timeout=240000)
        wait()
        assert 'Restored' in loc('#importSummary').text_content()
        loc('[data-tab=export]').click()
        restored=snapshot()
        assert restored==saved,[(k,str(saved.get(k))[:80],str(restored.get(k))[:80]) for k in saved.keys()|restored.keys() if saved.get(k)!=restored.get(k)]
        print('Metadata edit, save, reload and ZIP restore identical')
        return
    timed('fastVideo' if mode=='before' else 'fast2Video','first.webm')
    if mode=='after':
        loc('[data-tab=edit]').click()
        loc('#editTitle').fill('small metadata change')
        loc('[data-tab=export]').click()
        timed('fast2Video','again.webm')

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('mode',choices=['before','after','save'])
    ap.add_argument('size',type=int)
    ap.add_argument('output',type=Path)
    ap.add_argument('--root',default='docs')
    ap.add_argument('--photo')
    args=ap.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    p=episode(args.size,args.photo)
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=args.root))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path='/usr/bin/chromium')
        page=b.new_page(is_mobile=True,has_touch=True,viewport={'width':390,'height':844})
        page.on('pageerror',lambda e:print('ERROR',e))
        page.on('console',lambda m:print(m.text) if m.type=='warning' or 'profile' in m.text else None)
        page.goto(f'http://127.0.0.1:{server.server_port}/')
        measure(page,p,args.mode,args.output)
        b.close()
    server.shutdown()
