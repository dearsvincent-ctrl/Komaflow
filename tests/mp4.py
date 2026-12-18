from playwright.sync_api import sync_playwright
import subprocess, json
from http.server import HTTPServer, SimpleHTTPRequestHandler
import threading
server=HTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium')
    page=b.new_page()
    page.goto(f'http://127.0.0.1:{server.server_port}/docs/')
    page.locator('#addBlankBtn').click()
    page.locator('[data-tab=edit]').click()
    page.locator('#editDuration').fill('0.8')
    page.locator('[data-tab=export]').click()
    page.evaluate("""()=>{
      const supports=MediaRecorder.isTypeSupported.bind(MediaRecorder);
      MediaRecorder.isTypeSupported=type=>!type.includes('webm') && supports(type)
    }""")
    with page.expect_download(timeout=5000) as dl:page.locator('#exportVideoBtn').click()
    print(dl.value.suggested_filename)
    print(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_entries','stream=codec_name,width,height,nb_read_frames',str(dl.value.path())],text=True))
    page.evaluate("""()=>{window.MediaRecorder=undefined}""")
    page.locator('#exportVideoBtn').click()
    print(page.locator('#exportStatus').inner_text())
    b.close()
server.shutdown()
