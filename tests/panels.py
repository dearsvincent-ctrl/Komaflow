"""Check panel operations with distinct production fields and a synthetic 10-panel episode."""
from audio import fixture, tone
from pages import site_url
from playwright.sync_api import sync_playwright
from tempfile import TemporaryDirectory
from pathlib import Path
from PIL import Image
from io import BytesIO
from zipfile import ZipFile
import json, sys


def artwork(i):
    f=BytesIO()
    Image.new('RGB',(160,90),(i*15,130,30)).save(f,'PNG')
    return f.getvalue()


def episode(tmp):
    fixture(tmp/'base.zip')
    with ZipFile(tmp/'base.zip') as src,ZipFile(tmp/'ten.zip','w') as archive:
        data=json.loads(src.read('episode.json'))
        for i,p in enumerate(data['panels']):
            p.update(title='Scene '+str(i+1),durationSec=i+1,
                     transition={'type':'cut','durationSec':i/100},custom={'note':str(i)})
            p['camera']['end']['x']=i/100
            p['fx']['vignette']=i%2==0
            archive.writestr(p['image'],artwork(i))
        archive.writestr('episode.json',json.dumps(data))
        for path in src.namelist():
            if path.endswith('.wav'):archive.writestr(path,src.read(path))
        archive.writestr('bonus.png',artwork(11))
        archive.writestr('absolute.wav',tone(200,.4))
    return tmp/'ten.zip'


def run(page,url,tmp):
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda dlg:dlg.accept())
    page.set_default_timeout(6000)
    page.goto(url)
    loc=page.locator
    def tab(name):loc('[data-tab='+name+']').tap()
    def tap(name):loc('#'+name).tap()
    def wait():page.wait_for_function("()=>!document.querySelector('.app').inert")
    def upload(name,files):
        with page.expect_file_chooser() as fc:tap(name)
        fc.value.set_files(files)
        wait()
    def download(name):
        with page.expect_download() as dl:tap(name)
        return dl.value.path()
    def snapshot():
        tab('export')
        data=json.loads(download('exportJsonBtn').read_text())
        tab('panels')
        return data
    def grip(i):loc('.grip').nth(i-1).tap()
    def advance(n):
        loc('#audioTime').fill(str(n))
        loc('#audioTime').blur()
    wait()
    tab('import')
    upload('zipInput',episode(tmp))
    tab('audio')
    advance(11)
    loc('#trackPick').select_option(index=2)
    loc('#library').select_option('absolute.wav')
    tap('addExisting')
    wait()
    original=snapshot()
    ids=[p['id'] for p in original['panels']]
    def check(data,expected):
        assert [p['id'] for p in data['panels']]==expected
        assert [p['order'] for p in data['panels']]==list(range(1,len(expected)+1))
        for panel in original['panels']:
            index=expected.index(panel['id'])
            assert data['panels'][index]==dict(panel,order=index+1)
        for field in ['audio','packageFiles','sourceManifest','subtitles']:
            assert data[field]==original[field],field
    tab('import')
    loc('#poolPosition').select_option('5')
    tap('approveInsert')
    assert loc('#syncAlert').is_visible()
    assert 'absolute.wav' in loc('#syncMessage').inner_text()
    assert loc('#statusBadge').inner_text()=='5 / 11'
    inserted=snapshot()
    new=inserted['panels'][4]
    assert not inserted['unassigned'] and new['image']==original['unassigned'][0]['image']
    assert new['id'] not in ids
    check(inserted,ids[:4]+[new['id']]+ids[4:])
    tab('audio')
    assert loc('#episodeEnd').inner_text()=='/ 58.5s'
    loc('#clipPick').select_option('cue-5')
    assert float(loc('#clipStart').input_value())==13.54
    loc('#clipPick').select_option(original['audio']['clips'][-1]['id'])
    assert float(loc('#clipStart').input_value())==11
    advance(12)
    assert loc('#statusBadge').inner_text()=='5 / 11'
    advance(14)
    assert loc('#statusBadge').inner_text()=='6 / 11'
    tab('panels')
    tap('undoOrder')
    reverted=snapshot()
    check(reverted,ids)
    assert reverted['unassigned'][0]['image']==new['image']
    print('Direct approval at 5, full metadata, cue anchors, absolute clip, seek, undo passed')
    # Recreate the old append-at-11 workflow, then place it at 5.
    tab('import')
    tap('appendExtras')
    tab('panels')
    grip(11)
    loc('#movePosition').select_option('5')
    tap('movePanel')
    check(snapshot(),ids[:4]+[new['id']]+ids[4:])
    tap('undoOrder')
    check(snapshot(),ids+[new['id']])
    grip(4)
    upload('afterInput',[dict(name='after.png',mimeType='image/png',buffer=artwork(12))])
    after=snapshot()
    assert after['panels'][4]['assetPath']=='after.png'
    check(after,ids[:4]+[after['panels'][4]['id']]+ids[4:]+[new['id']])
    tap('undoOrder')
    grip(5)
    upload('beforeInput',[dict(name='before.png',mimeType='image/png',buffer=artwork(13))])
    before=snapshot()
    assert before['panels'][4]['assetPath']=='before.png'
    check(before,ids[:4]+[before['panels'][4]['id']]+ids[4:]+[new['id']])
    tap('undoOrder')
    print('11 to 5 and both file-picker insertion directions passed')
    # Inject a real touch stream through Chromium, including a held edge scroll.
    tab('panels')
    page.set_viewport_size({'width':390,'height':844})
    touch=page.context.new_cdp_session(page)
    def send(event,x=0,y=0):
        touch.send('Input.dispatchTouchEvent',{'type':event,'touchPoints':[] if event in ('touchEnd','touchCancel') else [{'x':x,'y':y}]})
    def center(item):
        box=item.bounding_box()
        return box['x']+box['width']/2,box['y']+box['height']/2
    send('touchStart',*center(loc('.grip').first))
    send('touchMove',*center(loc('.panel-card').nth(1)))
    send('touchCancel')
    assert loc('#dropHint').is_hidden()
    assert 'Scene 1 ' in loc('.panel-meta').first.inner_text()
    send('touchStart',*center(loc('.grip').first))
    area=loc('main').bounding_box()
    send('touchMove',area['x']+80,area['y']+area['height']-4)
    page.wait_for_function("()=>document.querySelector('main').scrollTop>220")
    send('touchMove',*center(loc('.panel-card').nth(6)))
    page.wait_for_timeout(50)
    send('touchEnd')
    page.wait_for_timeout(200)
    check(snapshot(),ids[1:7]+[ids[0]]+ids[7:]+[new['id']])
    assert loc('#syncAlert').is_visible()
    tap('saveBtn')
    wait()
    tab('export')
    archive=download('exportZipBtn')
    page.reload()
    wait()
    reloaded=snapshot()
    check(reloaded,ids[1:7]+[ids[0]]+ids[7:]+[new['id']])
    assert loc('#undoOrder').is_hidden()
    tab('import')
    upload('zipInput',[dict(name='check.zip',mimeType='application/zip',buffer=archive.read_bytes())])
    assert snapshot()==reloaded
    page.set_viewport_size({'width':740,'height':360})
    grip(11)
    loc('#movePosition').select_option('10')
    tap('movePanel')
    assert loc('#syncAlert').is_hidden()
    assert loc('main').evaluate('e=>e.clientHeight>200 && e.clientWidth>=e.scrollWidth')
    tap('undoOrder')
    assert snapshot()==reloaded
    print('Landscape exact move, unaffected absolute sound and undo passed')
    assert not errors,errors
    print('Touch cancel, long drag with scrolling, save, reload, ZIP round trip passed')


if __name__=='__main__':
    with TemporaryDirectory() as tmp,site_url('--live' not in sys.argv) as url,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
        page=browser.new_page(viewport={'width':360,'height':740},has_touch=True,is_mobile=True)
        run(page,url,Path(tmp))
        browser.close()
