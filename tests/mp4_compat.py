"""KomaFlow MP4 compatibility and lossless container repair. No production files."""
import base64, json, math, struct, subprocess, sys, time
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
import pages
from timing import fixture
from sync import encode_aac

# Linux Chromium lacks AAC encoding. Keep only non-silent blocks in transit.
# Repeated silent packets avoid holding 12 minutes of PCM in the test adapter.
def adapter(page):
    silence=encode_aac([base64.b64encode(bytes(8192*3))])[1]
    page.expose_function('encodeAAC',lambda data:encode_aac([s or base64.b64encode(bytes(8192)) for s in data]))
    page.add_init_script("""window.AudioEncoder=class {
      static async isConfigSupported(c){return {supported:c.codec==='mp4a.40.2'}}
      constructor({output}){this.output=output;this.parts=[];this.encodeQueueSize=0}
      configure(){}
      encode(d){
        const pcm=new Float32Array(2048);
        d.copyTo(pcm,{planeIndex:0,format:'f32'});
        this.parts.push(pcm.some(x=>x)?btoa(String.fromCharCode(...new Uint8Array(pcm.buffer))):null);
      }
      async flush(){
        const silent='SILENT_PACKET';
        for(let j=0;j<this.parts.length;j+=128){
          const block=this.parts.slice(j,j+128);
          const packets=block.some(Boolean)?await encodeAAC(block):block.map(()=>silent);
          packets.forEach((s,k)=>this.output(new EncodedAudioChunk({type:'key',
            timestamp:Math.round((j+k)*1024e6/48000),duration:21333,
            data:Uint8Array.from(atob(s),c=>c.charCodeAt(0))}),{}));
        }
      }
      close(){}
    }""".replace('SILENT_PACKET',silence))


def production(long,silent=False):
    def cut(n,seconds):
        p=fixture()
        p['panels']=[dict(p['panels'][i%2],id=f'p{i}',order=i+1,durationSec=seconds) for i in range(n)]
        p['audio']['clips']=[dict(p['audio']['clips'][0],id=f'c{i}',panelId=f'p{i}') for i in sorted({0,n//2,n-1})]
        if silent:
            del p['audio']
            del p['packageFiles']
        return p
    data=cut(241 if long else 4,3.125 if long else .5)
    data['komaflowSequences']=dict(version=1,intro=dict(enabled=True,fadeSec=.2,carry=False,content=cut(2,2.5)),
        outro=dict(enabled=True,fadeSec=0,carry=False,content=cut(2,2)))
    return data


def render(page,url,target,long,silent=False):
    page.goto(url)
    wait=lambda:page.wait_for_function("()=>!document.querySelector('.app').inert")
    wait()
    page.locator('[data-tab=export]').tap()
    page.locator('#importBackupInput').set_input_files(dict(name='production.json',mimeType='application/json',
        buffer=json.dumps(production(long,silent)).encode()))
    page.wait_for_function("()=>!importBackupInput.value")
    wait()
    page.locator('#fastFps').select_option('24')
    start=time.monotonic()
    with page.expect_download(timeout=600000) as d:page.locator('#fast2Video').tap()
    assert d.value.suggested_filename.endswith('.mp4')
    d.value.save_as(target)
    wait()
    print(target.name,round(time.monotonic()-start,2),'s',target.stat().st_size,'bytes',page.locator('#exportStatus').text_content())


def browser(pw):
    b=pw.chromium.launch(executable_path='/usr/bin/chromium')
    p=b.new_page(is_mobile=True,has_touch=True,viewport={'width':390,'height':844})
    p.on('dialog',lambda d:d.accept())
    p.on('pageerror',lambda e:print(str(e)))
    adapter(p)
    return b,p


def boxes(data):
    at=0
    while at<len(data):
        size,tag=struct.unpack_from('>I4s',data,at)
        assert 8<=size<=len(data)-at,(at,tag,size)
        yield tag,data[at+8:at+size]
        at+=size


def audit(path,legacy=False):
    # Standalone header reader, deliberately unaware of fragments for duration.
    top=list(boxes(path.read_bytes()))
    tags=[name for name,_ in top]
    assert tags[:2]==[b'ftyp',b'moov']
    assert (b'moof' in tags)==legacy
    if not legacy:assert tags in ([b'ftyp',b'moov',b'free',b'mdat'],[b'ftyp',b'moov',b'mdat'])
    moov=list(boxes(top[1][1]))
    assert (b'mvex' in dict(moov))==legacy
    movie_scale,movie_time=struct.unpack_from('>II',dict(moov)[b'mvhd'],12)
    assert movie_scale==1000
    durations=[]
    for name,body in moov:
        if name!=b'trak':continue
        trak=dict(boxes(body))
        tk_time=struct.unpack_from('>I',trak[b'tkhd'],20)[0]
        mdia=dict(boxes(trak[b'mdia']))
        scale,ticks=struct.unpack_from('>II',mdia[b'mdhd'],12)
        stbl=dict(boxes(dict(boxes(mdia[b'minf']))[b'stbl']))
        count=struct.unpack_from('>I',stbl[b'stsz'],8)[0]
        entries=struct.unpack_from('>I',stbl[b'stts'],4)[0]
        pairs=list(struct.iter_unpack('>II',stbl[b'stts'][8:]))
        assert len(pairs)==entries and sum(n for n,_ in pairs)==count
        assert sum(n*d for n,d in pairs)==ticks
        assert abs(ticks/scale-tk_time/movie_scale)<=.000501
        if not legacy:
            assert count and entries and tk_time and ticks
            assert struct.unpack_from('>I',stbl[b'stsc'],4)[0]
            assert struct.unpack_from('>I',stbl[b'stco'],4)[0]
        else:assert not (count or entries or tk_time or ticks)
        durations.append(tk_time)
        print(path.name,mdia[b'hdlr'][8:12],count,'samples',ticks,'ticks /',scale,'track ms',tk_time)
    assert movie_time==max(durations)
    print('mvhd ms',movie_time,'boxes',tags[:4])
    return movie_time


def packets(path,stream):
    return subprocess.check_output(['ffprobe','-v','error','-select_streams',stream,'-show_packets',
        '-show_entries','packet=pts,dts,duration,size,flags,data_hash','-show_data_hash','sha256','-of','csv',str(path)])


def metadata(path):
    return json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_entries',
        'stream=codec_name,profile,width,height,sample_rate,channels,r_frame_rate,time_base,start_time,duration',
        '-of','json',str(path)]))['streams']


def verify(original,fixed,new,long):
    assert audit(original,True)==0
    assert audit(fixed)==audit(new)
    expected=762.125 if long else 11
    for file in [original,fixed,new]:
        v,a=metadata(file)
        assert (v['codec_name'],v['width'],v['height'],v['r_frame_rate'])==('h264',1280,720,'24/1')
        assert (a['codec_name'],a['profile'],a['sample_rate'],a['channels'])==('aac','LC','48000',2)
        assert float(v['duration'])==expected and abs(float(a['duration'])-expected)<1024/48000
        assert float(v['start_time'])==float(a['start_time'])==0
    assert metadata(original)==metadata(fixed)
    for stream,count in [('v',round(expected*24)),('a',math.ceil(expected*48000/1024))]:
        old=packets(original,stream)
        assert len(old.splitlines())==count and old==packets(fixed,stream)
        assert len(packets(new,stream).splitlines())==count
        print(stream,count,'packet hashes, PTS, DTS, durations and flags identical after repair')


def repair(page,url,original,fixed):
    page.goto(url+'repair.html')
    def choose(file):
        page.locator('#repairFile').set_input_files(file)
        page.wait_for_function('()=>!document.getElementById("choose").hidden')
    choose(original)
    assert page.locator('#save').is_visible(),page.locator('#status').inner_text()
    info=page.evaluate("""async()=>{
        const a=document.getElementById('save');
        const v=document.createElement('video');
        const url=a.href;
        v.preload='metadata';
        await new Promise((ok,bad)=>{v.onloadedmetadata=ok;v.onerror=bad;v.src=url});
        return [v.duration,v.videoWidth,v.videoHeight,(await fetch(url)).headers.get('Content-Type')];
    }""")
    assert info[1:]==[1280,720,'video/mp4'] and info[0]>0
    print('Chromium video metadata',info)
    with page.expect_download() as d:page.locator('#save').tap()
    assert d.value.suggested_filename.endswith('-repaired.mp4')
    d.value.save_as(fixed)
    choose(fixed)
    assert not page.locator('#save').is_visible()
    choose(dict(name='short.mp4',mimeType='video/mp4',buffer=original.read_bytes()[:-24]))
    assert not page.locator('#save').is_visible()
    if original.stat().st_size>1000000:
        page.locator('#repairFile').set_input_files(original)
        page.locator('#cancel').click(timeout=4000)
        page.wait_for_function('()=>!document.getElementById("choose").hidden')
        assert 'Cancelled' in page.locator('#status').inner_text()


if __name__=='__main__':
    long='--long' in sys.argv
    with TemporaryDirectory() as tmp,pages.site_url('--live' not in sys.argv) as url,sync_playwright() as pw:
        folder=Path(tmp)
        old,fixed,new=[folder/(name+'.mp4') for name in ['legacy','fixed','new']]
        b,p=browser(pw)
        # Use the exact pre-fix renderer only for the legacy fixture.
        legacy=subprocess.check_output(['git','show','692a301:docs/fast-export.js'])
        p.route('**/fast-export.js',lambda route:route.fulfill(body=legacy,content_type='application/javascript'))
        render(p,url,old,long)
        p.unroute('**/fast-export.js')
        repair(p,url,old,fixed)
        render(p,url,new,long)
        verify(old,fixed,new,long)
        p.route('**/fast-export.js',lambda route:route.fulfill(body=legacy,content_type='application/javascript'))
        render(p,url,old,False,True)
        p.unroute('**/fast-export.js')
        repair(p,url,old,fixed)
        render(p,url,new,False,True)
        assert audit(old,True)==0 and audit(fixed)==audit(new)==11000
        assert len(metadata(old))==1 and metadata(old)==metadata(fixed)
        assert packets(old,'v')==packets(fixed,'v')
        print('Silent MP4 repair and new export passed')
        b.close()
