"""Run the actual pre-recovery build and the candidate on one isolated origin."""
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import base64,json,shutil,subprocess,zipfile
from playwright.sync_api import sync_playwright
from performance import episode


def test(page,origin,root):
    loc=page.locator
    def wait():page.wait_for_function("()=>!document.querySelector('.app').inert")
    def tap(id):
        loc('#'+id).click()
        wait()
    def tab(t):loc('[data-tab='+t+']').click()
    def upload(id,path):
        loc('#'+id).set_input_files(path)
        page.wait_for_function("id=>!document.getElementById(id).value",arg=id)
        wait()
    def download(id):
        tab('export')
        with page.expect_download() as d:tap(id)
        return d.value.path()
    def snapshot():return json.loads(download('exportJsonBtn').read_text())
    page.on('dialog',lambda d:d.accept())
    page.goto(origin+'/docs/')
    wait()
    tab('export')
    data=episode(6,None)
    data['panels'][3]['durationSec']=4.123456789
    original=bytes(range(256))*12288
    data['packageFiles'].append(dict(path='other.bin',data='data:application/octet-stream;base64,'+base64.b64encode(original).decode()))
    raw=root/'legacy.json'
    raw.write_text(json.dumps(data))
    upload('importBackupInput',raw)
    tap('saveBtn')
    manual=snapshot()
    archive=download('exportZipBtn')
    loc('#autoDraft').check()
    tab('edit')
    loc('#editTitle').fill('Newer than manual')
    page.wait_for_function("()=>document.querySelector('#saveStatus').textContent.includes('Draft saved')")
    draft=snapshot()
    page.goto(origin+'/candidate/')
    wait()
    assert snapshot()==manual
    tap('open-draft')
    assert snapshot()==draft
    tab('import')
    upload('zipInput',archive)
    assert 'Restored' in loc('#importSummary').text_content()
    restored=json.loads(download('timelineJsonBtn').read_text())
    assert [q['durationSec'] for q in restored['panels']]==[q['durationSec'] for q in manual['panels']]
    assert restored['audio']==manual['audio']
    assert restored['packageFiles'][-1]['data'] is None
    tap('versions')
    assert 'Date unavailable' in loc('#snapshots').inner_text()
    print('Previous 2103851 manual, draft, ZIP and unknown legacy timestamps passed')


def direct(page):
    # Exercise the browser-native writable using an isolated OPFS target in place of the picker.
    page.evaluate("""async()=>{
      const dir=await navigator.storage.getDirectory();
      window.showSaveFilePicker=()=>dir.getFileHandle('test.zip',{create:true});
    }""")
    page.locator('#streamZip').click()
    page.wait_for_function("()=>document.querySelector('#saveStatus').textContent.includes('ZIP written')")
    assert 'ZIP written' in page.locator('#saveStatus').text_content()
    assert page.evaluate("""async()=>{
      const file=await (await (await navigator.storage.getDirectory()).getFileHandle('test.zip')).getFile();
      const {files}=await readEpisodeZip(file);
      const binary=files.find(f=>f.path==='other.bin').file;
      return binary.size===3145728 && new Uint8Array(await binary.slice(-1).arrayBuffer())[0]===255;
    }""")
    print('Real OPFS direct ZIP write and range read passed with substituted picker')



def lost_batch(page):
    """Abort the safety transaction, then restore 129 and retrieve all 209."""
    loc=page.locator
    def wait():page.wait_for_function("()=>!document.querySelector('.app').inert")
    def tap(id):
        loc('#'+id).click()
        wait()
    def upload(n):
        data=dict(panels=[dict(id=str(i),title=f'Page {i}',durationSec=3.4444444+i/100000) for i in range(n)])
        loc('#importBackupInput').set_input_files(dict(name='episode.json',mimeType='application/json',
            buffer=json.dumps(data).encode()))
        page.wait_for_function("()=>!document.querySelector('#importBackupInput').value")
        wait()
        assert loc('.panel-card').count()==n
    loc('#autoDraft').uncheck()
    upload(129)
    tap('saveBtn')
    upload(209)
    page.evaluate("""()=>{
      const put=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function(...args) {
        const req=put.apply(this,args);
        if (args[1]==='checkpoints-v2') {
          IDBObjectStore.prototype.put=put;
          this.transaction.abort();
        }
        return req;
      };
    }""")
    def review(kind):
        tap('versions')
        box=loc('#snapshots details').filter(has_text=kind+' ·').first
        box.locator('summary').click()
        box.locator('button').click()
        wait()
    review('current')
    assert loc('.panel-card').count()==209
    assert 'failed' in loc('#importSummary').text_content()
    review('current')
    assert loc('.panel-card').count()==129
    page.reload()
    wait()
    loc('[data-tab=export]').click()
    assert not loc('#autoDraft').is_checked()
    review('safety')
    assert loc('.panel-card').count()==209
    with page.expect_download() as download:tap('timelineJsonBtn')
    data=json.loads(download.value.path().read_text())
    assert all(p['durationSec']==3.4444444+i/100000 for i,p in enumerate(data['panels']))
    print('Aborted pre-restore write protected all 209 panels, 129 restored, all 209 recovered after reload')


if __name__=='__main__':
    with TemporaryDirectory() as d,sync_playwright() as pw:
        root=Path(d)
        subprocess.run(['git','archive','-o',str(root/'stable.zip'),'2103851','docs'],check=True)
        with zipfile.ZipFile(root/'stable.zip') as z:z.extractall(root)
        shutil.copytree('docs',root/'candidate')
        server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=d))
        Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
        page=browser.new_page()
        page.add_init_script("window.showSaveFilePicker=async()=>{}")
        test(page,f'http://127.0.0.1:{server.server_port}',root)
        direct(page)
        lost_batch(page)
        browser.close()
        server.shutdown()
