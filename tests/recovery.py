"""Generated media and touch emulation. No production assets or hardware claims."""
import base64, hashlib, json, sys, tempfile, wave, zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from pages import site_url
from performance import episode


def fixture(root,n,large):
    p=episode(n,None)
    z=root/'input.zip'
    with zipfile.ZipFile(z,'w') as out:
        for i,q in enumerate(p['panels']):
            q['durationSec']=3.445012345+i/100000
            path=f'art/{i}.png'
            out.writestr(path,base64.b64decode(q['image'].split(',')[1]))
            q['image']=path
        for f in p.pop('packageFiles'):
            out.writestr(f['path'],base64.b64decode(f['data'].split(',')[1]))
        p['audio']['clips'][0].update(startSec=.123456789,panelId='p0')
        if large:
            with wave.open(str(root/'take.wav'),'wb') as w:
                w.setparams((2,2,48000,0,'NONE',''))
                for i in range(69):
                    w.writeframes(bytes([i])*1048576)
            out.write(root/'take.wav','take.wav')
            p['audio']['tracks'].append(dict(id='voice',kind='narration',name='Narration'))
            p['audio']['clips'].append(dict(id='take',trackId='voice',file='take.wav',
                panelId='p4',startSec=.23456789,offsetSec=12.3456789,durationSec=65.4321))
        out.writestr('episode.json',json.dumps(p))
    return z,p


def digest(z,name):
    with z.open(name) as f:
        return hashlib.file_digest(f,'sha256').digest()


def run(page,url,root,n):
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    accept=True
    def dialog(d):
        if accept:d.accept()
        else:d.dismiss()
    page.on('dialog',dialog)
    page.set_default_timeout(120000)
    loc=page.locator
    def wait():page.wait_for_function("()=>!document.querySelector('.app').inert")
    def tap(id):
        loc('#'+id).tap()
        wait()
    def tab(t):loc('[data-tab='+t+']').tap()
    def upload(id,path):
        loc('#'+id).set_input_files(path)
        page.wait_for_function("id=>!document.getElementById(id).value",arg=id)
        wait()
    def get(id,name):
        with page.expect_download() as d:tap(id)
        d.value.save_as(root/name)
        return root/name
    def snapshot():
        tab('export')
        raw=get('timelineJsonBtn','metadata.json').read_bytes()
        assert b';base64,' not in raw and b'blob:' not in raw
        return json.loads(raw)
    large=n==209
    src,p=fixture(root,n,large)
    page.goto(url)
    wait()
    tab('import')
    upload('zipInput',src)
    assert loc('.panel-card').count()==n,loc('#importSummary').text_content()
    original=snapshot()
    (root/'approved.json').write_text(json.dumps(original))
    assert [q['durationSec'] for q in original['panels']]==[q['durationSec'] for q in p['panels']]
    assert original['audio']['clips'][0]['startSec']==.123456789
    assert not errors,errors
    tap('saveBtn')
    assert 'Saved locally' in loc('#saveStatus').text_content()
    page.reload()
    wait()
    assert snapshot()==original
    archive=get('exportZipBtn','backup.zip')
    with zipfile.ZipFile(src) as a,zipfile.ZipFile(archive) as b:
        assert b.testzip() is None
        for i in range(n):
            assert digest(a,f'art/{i}.png')==digest(b,f'artwork/image-{i+1}.png')
        for f in original['packageFiles']:
            assert digest(a,f['path'])==digest(b,f['path'])
    tab('import')
    upload('zipInput',archive)
    assert 'Restored' in loc('#importSummary').text_content(),loc('#importSummary').text_content()
    assert snapshot()==original
    print(n,'panels,',archive.stat().st_size,'bytes, IDB reload, ZIP hashes, timeline and restore passed')
    if not large:return
    tap('exportJsonBtn')
    assert 'unsafe' in loc('#importSummary').text_content()
    loc('#parts').tap()
    parts=[]
    while True:
        btn=loc('#savePart')
        btn.wait_for(state='visible')
        last='final' in btn.inner_text()
        with page.expect_download() as d:btn.tap()
        parts.append(root/str(len(parts)))
        d.value.save_as(parts[-1])
        if last:break
    wait()
    assert len(parts)==3
    upload('restoreParts',parts[:-1])
    assert 'failed' in loc('#importSummary').text_content()
    assert snapshot()==original
    upload('restoreParts',parts[::-1])
    assert 'Restored' in loc('#importSummary').text_content()
    assert snapshot()==original
    print('Missing part rejected, reversed Android-style numeric names restored')
    tab('audio')
    assert not loc('#audioNotice').text_content(),loc('#audioNotice').text_content()
    def drag():
        el=loc('.wave').first
        el.scroll_into_view_if_needed()
        r=el.bounding_box()
        x,y=r['x']+12,r['y']+10
        session=page.context.new_cdp_session(page)
        for event,dx in [('touchStart',0),('touchMove',54),('touchEnd',0)]:
            session.send('Input.dispatchTouchEvent',dict(type=event,touchPoints=[] if event=='touchEnd' else [dict(x=x+dx,y=y)]))
        session.detach()
        page.wait_for_timeout(200)
    def start():return float(loc('#clipStart').input_value())
    initial=start()
    tap('lockClip')
    drag()
    assert start()==initial and loc('#deleteClip').is_disabled()
    tap('lockClip')
    drag()
    moved=start()
    assert moved!=initial,(initial,moved)
    loc('#tab-audio [data-undo]').tap()
    wait()
    assert start()==initial
    loc('#tab-audio [data-redo]').tap()
    wait()
    assert start()==moved
    tap('lockTrack')
    drag()
    assert start()==moved and loc('#clipStart').is_disabled()
    edited=snapshot()
    page.wait_for_function("()=>document.querySelector('#saveStatus').textContent.includes('Draft saved')")
    page.reload()
    wait()
    assert snapshot()==original
    tap('versions')
    assert '209 panels' in loc('#snapshots').inner_text()
    tap('open-draft')
    actual=snapshot()
    assert actual==edited,([k for k in edited if edited[k]!=actual.get(k)],actual['audio']['tracks'][0],actual['audio']['clips'][0],loc('#importSummary').text_content())
    tab('edit')
    loc('#editDuration').fill('7.777777777')
    loc('#editDuration').blur()
    before=snapshot()
    assert before!=edited
    tap('versions')
    box=loc('#snapshots details').filter(has_text='current ·').first
    box.locator('summary').tap()
    accept=False
    box.locator('button').tap()
    wait()
    assert snapshot()==before
    accept=True
    box.locator('button').tap()
    wait()
    assert snapshot()==original
    tap('versions')
    box=loc('#snapshots details').filter(has_text='safety ·').first
    box.locator('summary').tap()
    box.locator('button').tap()
    wait()
    assert snapshot()==before
    upload('importBackupInput',root/'approved.json')
    assert snapshot()==original
    assert not errors,errors
    print('Touch drag, locks, undo, redo, draft across reload, cancelled restore and safety snapshot passed')


if __name__=='__main__':
    with sync_playwright() as pw,site_url('--live' not in sys.argv) as url:
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--js-flags=--max-old-space-size=128'])
        print('Chromium',browser.version,'128 MiB V8 old space flag')
        for n in ([int(i) for i in sys.argv[1:] if i.isdigit()] or [209,500,1000]):
            with tempfile.TemporaryDirectory() as tmp:
                page=browser.new_page(is_mobile=True,has_touch=True,viewport={'width':390,'height':844})
                run(page,url,Path(tmp),n)
                page.close()
        browser.close()
