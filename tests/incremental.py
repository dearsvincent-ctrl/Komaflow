"""Check incremental caches and IDB recovery, including an interrupted transaction."""
from performance import episode
from fast import check_movie
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
import json,sys,subprocess,zipfile


def test(page,url):
    loc=page.locator
    def wait():page.wait_for_function("()=>!document.querySelector('.app').inert")
    def tab(t):loc('[data-tab='+t+']').tap()
    def tap(id):loc('#'+id).tap()
    def download(id):
        with page.expect_download(timeout=30000) as d:tap(id)
        wait()
        return d.value.path()
    def snapshot():return json.loads(download('exportJsonBtn').read_text())
    def save():
        tap('saveBtn')
        wait()
        assert 'Saved locally' in loc('#saveStatus').text_content()
    def edit(id,value):
        tab('edit')
        loc('#'+id).fill(value)
        loc('#'+id).blur()
        tab('export')
    def render(hits):
        path=download('fast2Video')
        check_movie(path,180,30,1280,720)
        assert loc('#cacheStatus').text_content().startswith(str(hits)+' cached'),loc('#cacheStatus').text_content()
        return path
    def video(path):
        return subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(path),'-map','0:v','-c','copy','-f','hash','-'])
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda d:d.accept())
    page.goto(url)
    wait()
    tab('export')
    data=episode(12,None)
    data['panels'][4]['transition']={'type':'dissolve','durationSec':.2}
    loc('#importBackupInput').set_input_files(dict(name='test.json',mimeType='application/json',buffer=json.dumps(data).encode()))
    page.wait_for_function("()=>!document.querySelector('#importBackupInput').value")
    wait()
    first=snapshot()
    save()
    initial=video(render(0))
    assert video(render(180))==initial
    assert first==snapshot()
    edit('camEndZoom','1.3')
    changed=render(120)
    assert video(changed)!=initial
    tap('clearCache')
    render(0)
    for _ in range(3):tap('nextBtn')
    edit('camEndZoom','1.2')
    render(60) # edited last pose also changes the next group's transition
    tab('import')
    loc('#subtitleInput').set_input_files(dict(name='a.srt',mimeType='text/plain',
        buffer=b'1\n00:00:05,100 --> 00:00:05,800\nLate caption'))
    page.wait_for_function("()=>!document.querySelector('#subtitleInput').value")
    tab('export')
    render(60) # replacing the list removes the 2.0 second caption and adds one at 5.1
    print('Full/partial video hit, pose dependency, caption change, clear and JSON identity passed')
    edit('editTitle','Second manual')
    second=snapshot()
    save()
    loc('#autoDraft').check()
    edit('editTitle','Recovery draft')
    draft=snapshot()
    page.wait_for_function("()=>document.querySelector('#saveStatus').textContent.includes('Draft saved')")
    page.reload()
    wait()
    tab('export')
    assert snapshot()==second
    tap('open-draft')
    wait()
    assert snapshot()==draft
    tap('open-previous')
    wait()
    assert snapshot()==first
    path=download('exportZipBtn')
    with zipfile.ZipFile(path) as z:assert z.testzip() is None
    tab('import')
    loc('#zipInput').set_input_files(dict(name='round.zip',mimeType='application/zip',buffer=path.read_bytes()))
    page.wait_for_function("()=>!document.querySelector('#zipInput').value")
    wait()
    tab('export')
    assert snapshot()==first
    page.evaluate("""()=>{
      const orig=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function(...args){
        const r=orig.apply(this,args);
        if(args[1]==='checkpoints-v2')document.querySelector('#cancelRender').click();
        return r;
      };
    }""")
    tap('saveBtn')
    wait()
    assert 'cancelled' in loc('#saveStatus').text_content()
    page.reload()
    wait()
    tab('export')
    assert snapshot()==second
    assert not errors,errors
    print('Save, previous, draft, ZIP recovery and aborted local transaction passed')


if __name__=='__main__':
    with sync_playwright() as pw:
        server=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
        Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
        url='https://dearsvincent-ctrl.github.io/Komaflow/' if '--live' in sys.argv else f'http://127.0.0.1:{server.server_port}/docs/'
        test(browser.new_page(is_mobile=True,has_touch=True,viewport={'width':390,'height':844}),url)
        browser.close()
        server.shutdown()
