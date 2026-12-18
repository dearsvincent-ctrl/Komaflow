"""Browser controls only. Requires Playwright, Chromium and ffprobe."""
from playwright.sync_api import sync_playwright
from pathlib import Path
from tempfile import TemporaryDirectory
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import subprocess, shutil, base64

html = """<!doctype html><meta name=viewport content="width=device-width">
<input type=file multiple accept="image/*"><input type=file accept=".json,application/json">
<canvas width=320 height=180></canvas>
<script>
for(const el of document.querySelectorAll("input")) el.onchange=async()=>{
 el.result=await Promise.all(Array.from(el.files,async f=>{
 if(f.name.endsWith('.json')) return JSON.parse(await f.text()).image;
 const bitmap=await createImageBitmap(f);return [f.name,bitmap.width,bitmap.height];
 }))
}
</script>"""
with TemporaryDirectory(dir='.') as directory, sync_playwright() as pw:
    root=Path(directory).resolve()
    (root/'control.html').write_text(html)
    server=ThreadingHTTPServer(('127.0.0.1',0),lambda *a:SimpleHTTPRequestHandler(*a,directory=root))
    Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/control.html'
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(is_mobile=True,has_touch=True,viewport={'width':390,'height':844})
    print(browser.version)
    for mode in ['localhost','iframe','sandbox','file']:
        try:
            page.goto((root/'control.html').as_uri() if mode=='file' else url)
        except Exception as error:
            print(mode,str(error).splitlines()[0]);continue
        frame=page.main_frame
        if mode in ('iframe','sandbox'):
            flags='sandbox="allow-scripts"' if mode=='sandbox' else ''
            page.set_content(f'<iframe {flags} src="{url}"></iframe>')
            frame=page.frames[-1]
        print(mode,frame.evaluate("""async()=>{
          let storage;try{localStorage.setItem('test','ok');storage=localStorage.getItem('test')}catch(e){storage=e.name}
          const db=await new Promise(resolve=>{try{const r=indexedDB.open('test');r.onsuccess=()=>{r.result.close();resolve('ok')};r.onerror=()=>resolve(r.error.name)}catch(e){resolve(e.name)}})
          return {storage,db}
        }"""))
        png=base64.b64decode(frame.evaluate("document.querySelector('canvas').toDataURL().split(',')[1]"))
        for names in [['a.png'],['b.png','a.png'],['c.png'],['scene.json']]:
            el=frame.locator('input').nth(int(names[0].endswith('json')))
            el.evaluate("e=>e.result=null")
            with page.expect_file_chooser(timeout=3000) as chooser:
                el.tap()
            chooser.value.set_files([dict(name=n,mimeType='image/png',buffer=png) if n.endswith('png') else dict(name=n,mimeType='application/json',buffer=b'{"image":"a.png"}') for n in names])
            frame.wait_for_function("e=>!!e.result",arg=el.element_handle(),timeout=3000)
            print(el.evaluate("e=>e.result"))
    page=browser.new_page()
    page.goto(url)
    for mime in ['video/webm;codecs=vp8','video/mp4;codecs=avc1.42E01E']:
        data=page.evaluate("""async mimeType=>{
          if(!MediaRecorder.isTypeSupported(mimeType))return null;
          const c=document.querySelector('canvas'),ctx=c.getContext('2d'),s=c.captureStream(24);
          const r=new MediaRecorder(s,{mimeType}),parts=[];
          r.ondataavailable=e=>parts.push(e.data);
          const stopped=new Promise(resolve=>r.onstop=resolve);
          r.start();
          for(let i=0;i<24;i++){ctx.fillRect(i*10,0,10,100);await new Promise(res=>setTimeout(res,42))}
          r.stop();await stopped;s.getTracks().forEach(t=>t.stop());
          return Array.from(new Uint8Array(await new Blob(parts).arrayBuffer()))
        }""",mime)
        if data is None:
            print(mime,'unsupported')
            continue
        target=root/'clip'
        target.write_bytes(bytes(data))
        print(mime,len(data),subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_entries','stream=codec_name,width,height,nb_read_frames',str(target)],text=True))
    browser.close()
    server.shutdown()
