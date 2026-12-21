"""Measure onset against PTS. --aac-adapter uses FFmpeg instead of native AAC for a muxer-only check."""
from audio import tone
from fast import panel,check_movie
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright
import numpy as np
import base64,json,subprocess,sys


def encode_aac(chunks):
    raw=b''.join(base64.b64decode(c) for c in chunks)
    adts=subprocess.check_output(['ffmpeg','-v','error','-f','f32le','-ar','48000','-ac','2','-i','-',
        '-c:a','aac','-f','adts','-'],input=raw)
    packets=[]
    while adts:
        size=((adts[3]&3)<<11)+(adts[4]<<3)+(adts[5]>>5)
        assert 7<size<=len(adts)
        packets.append(base64.b64encode(adts[7:size]).decode())
        adts=adts[size:]
    return packets[1:] # discard FFmpeg encoder priming


def test(page,url):
    if '--aac-adapter' in sys.argv:
        print('Test adapter for AAC via FFmpeg. Native WebCodecs video.')
        page.expose_function('encodeAAC',encode_aac)
        page.add_init_script("""window.AudioEncoder=class {
          static async isConfigSupported(c){return {supported:c.codec==='mp4a.40.2'}}
          constructor({output}){this.output=output;this.parts=[];this.encodeQueueSize=0}
          configure(){}
          encode(d){
            const pcm=new Float32Array(d.numberOfFrames*2);
            d.copyTo(pcm,{planeIndex:0,format:'f32'});
            this.parts.push(btoa(String.fromCharCode(...new Uint8Array(pcm.buffer))));
          }
          async flush(){
            const packets=await window.encodeAAC(this.parts);
            packets.forEach((s,i)=>this.output(new EncodedAudioChunk({type:'key',
              timestamp:Math.round(i*1024e6/48000),duration:21333,
              data:Uint8Array.from(atob(s),c=>c.charCodeAt(0))}),{}));
          }
          close(){}
        }""")
    page.goto(url)
    page.wait_for_function("()=>!document.querySelector('.app').inert")
    page.locator('[data-tab=export]').tap()
    times=[.1,1,2.975,4.51,5.75]
    clips=[dict(id=str(i),trackId='voice',file='tone.wav',offsetSec=.15,startSec=t,durationSec=.18,
                fadeIn=.003,fadeOut=.025) for i,t in enumerate(times)]
    data=dict(panels=[panel(i) for i in range(12)],audio=dict(
        tracks=[dict(id='voice',name='Test',kind='narration')],clips=clips),
        packageFiles=[dict(path='tone.wav',data='data:audio/wav;base64,'+base64.b64encode(tone(600,.5)).decode())])
    page.locator('#importBackupInput').set_input_files(dict(name='sync.json',mimeType='application/json',buffer=json.dumps(data).encode()))
    page.wait_for_function("()=>!document.querySelector('#importBackupInput').value")
    with page.expect_download(timeout=20000) as d:page.locator('#fast2Video' if '--fast2' in sys.argv else '#fastVideo').tap()
    path=d.value.path()
    print(page.locator('#exportStatus').text_content())
    check_movie(path,180,30,1280,720)
    pcm=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-vn','-ar','48000','-ac','1','-f','f32le','-']),dtype='<f4')
    for t in times:
        start=round((t-.08)*48000)
        above=np.flatnonzero(abs(pcm[start:start+14400])>.02)
        drift=above[0]/48-80
        print(t,'onset error (ms)',round(drift,2))
        assert abs(drift)<33 and abs(above[-1]/48-260)<33
    if '--aac-adapter' in sys.argv:assert 'AAC' in page.locator('#exportStatus').text_content()


if __name__=='__main__':
    with sync_playwright() as pw:
        server=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
        Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
        url='https://dearsvincent-ctrl.github.io/Komaflow/' if '--live' in sys.argv else f'http://127.0.0.1:{server.server_port}/docs/'
        test(browser.new_page(is_mobile=True,has_touch=True,viewport={'width':390,'height':844}),url)
        browser.close()
        server.shutdown()
