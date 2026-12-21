"""Independent switches on the same renderer. Use --live only against an approved release."""
from performance import episode
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
import json,sys,subprocess


def run(page,url):
    def log(m):
        if 'profile {' in m.text:print(m.text)
    page.on('console',log)
    page.goto(url)
    print(page.evaluate("""async()=>{
        const canvas=document.createElement('canvas');
        const gl=canvas.getContext('webgl2');
        const ext=gl?.getExtension('WEBGL_debug_renderer_info');
        const adapter=await navigator.gpu?.requestAdapter();
        const probe={cpu:navigator.hardwareConcurrency,memory:navigator.deviceMemory,
          webgl:!!gl,renderer:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
          webgpu:!!adapter,gpu:adapter?.info?.description,offscreen:!!window.OffscreenCanvas};
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
        const original=FastExport.render;
        FastExport.render=async options=>{
          const create=document.createElement.bind(document);
          if (window.flags.offscreen) document.createElement=(name,...args)=>
            name==='canvas'?new OffscreenCanvas(1,1):create(name,...args);
          try {return await original({...options,features:window.flags});}
          finally {document.createElement=create;}
        };
        return probe;
    }"""))
    page.wait_for_function("()=>!document.querySelector('.app').inert")
    page.locator('[data-tab=export]').click()
    page.locator('#importBackupInput').set_input_files(dict(name='test.json',mimeType='application/json',
        buffer=json.dumps(episode(24,None)).encode()))
    page.wait_for_function("()=>!document.querySelector('#importBackupInput').value")
    page.locator('#fastFps').select_option('24')
    print(page.locator('#fastSupport').text_content())
    cases=('warmup','poll','noReuse','serial','optimized','cached','serial','noReuse','poll','optimized','cached')
    if '--surface' in sys.argv:cases=['warmup','offscreen','original','original','offscreen']
    for feature in cases:
        if feature!='cached':page.locator('#clearCache').click()
        page.evaluate('f=>window.flags={[f]:true}',feature)
        print(feature)
        with page.expect_download() as dl:page.locator('#fast2Video').click()
        if '--surface' in sys.argv:
            print(subprocess.check_output(['ffmpeg','-v','error','-i',str(dl.value.path()),'-map','0:v','-c','copy','-f','hash','-']).decode().strip())
        dl.value.delete()


if __name__=='__main__':
    with sync_playwright() as pw:
        server=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
        Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
        url='https://dearsvincent-ctrl.github.io/Komaflow/' if '--live' in sys.argv else f'http://127.0.0.1:{server.server_port}/docs/'
        run(browser.new_page(is_mobile=True,has_touch=True,viewport={'width':390,'height':844}),url)
        browser.close()
        server.shutdown()
