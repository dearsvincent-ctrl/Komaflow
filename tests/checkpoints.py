"""Legacy IDB migration, cancelled downloads and stale-tab protection."""
from performance import episode
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
import json,sys


def test(context,url):
    errors=[]
    def wait(p):
        p.wait_for_function("()=>!document.querySelector('.app').inert")
    def tab(p,name):
        p.locator('[data-tab='+name+']').click()
    def open_page():
        p=context.new_page()
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(url)
        wait(p)
        return p
    p=open_page()
    original=episode(6,None)
    original.update(custom=['\0!user','data:example','\0old/1'])
    p.evaluate("""data=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('komaflow',1);
      req.onsuccess=()=>{
        const db=req.result,t=db.transaction('projects','readwrite');
        t.objectStore('projects').put(data,'current');
        t.oncomplete=()=>{db.close();resolve()};
        t.onabort=()=>reject(t.error);
      }
    })""",original)
    p.reload()
    wait(p)
    assert p.locator('.panel-card').count()==6
    other=open_page()
    p.bring_to_front()
    tab(p,'export')
    downloads=[]
    p.on('download',lambda d:downloads.append(d))
    p.evaluate("""()=>{
      document.querySelector('#exportZipBtn').click();
      document.querySelector('#cancelRender').click();
    }""")
    wait(p)
    assert 'cancelled' in p.locator('#saveStatus').text_content()
    p.locator('#exportVideoBtn').tap()
    p.wait_for_function("()=>document.querySelector('#renderStats').textContent.includes('draws')")
    p.locator('#cancelRender').tap()
    wait(p)
    print(p.locator("#exportStatus").text_content(),len(downloads),p.locator("#renderStats").text_content())
    assert 'cancelled' in p.locator('#exportStatus').text_content() and not downloads
    tab(p,'edit')
    p.locator('#editTitle').fill('Committed in tab 1')
    p.locator('#saveBtn').tap()
    wait(p)
    tab(other,'edit')
    other.locator('#editTitle').fill('Stale overwrite')
    other.locator('#saveBtn').tap()
    wait(other)
    assert 'Another tab' in other.locator('#saveStatus').text_content()
    other.reload()
    wait(other)
    tab(other,'export')
    with other.expect_download() as d:other.locator('#exportJsonBtn').click()
    data=json.loads(d.value.path().read_text())
    assert data['custom']==original['custom']
    assert data['panels'][0]['title']=='Committed in tab 1'
    assert data['packageFiles']==original['packageFiles']
    assert not errors,errors
    print('Legacy IDB, custom fields, stale writer, ZIP and recorder cancellation passed')


if __name__=='__main__':
    with sync_playwright() as pw:
        server=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
        Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
        url='https://dearsvincent-ctrl.github.io/Komaflow/' if '--live' in sys.argv else f'http://127.0.0.1:{server.server_port}/docs/'
        test(browser.new_context(is_mobile=True,has_touch=True,viewport={'width':390,'height':844}),url)
        browser.close()
        server.shutdown()
