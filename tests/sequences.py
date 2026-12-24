"""Synthetic production only. Reuse local IDs and media paths in all three sequences."""
import json,math,subprocess,sys
from decimal import Decimal
import numpy as np
from playwright.sync_api import sync_playwright
from pages import site_url
from timing import fixture,starts

def episode():
    p=fixture()
    p["sequences"]=["legacy metadata"]
    for i in range(129,241):
        p['panels'].append(dict(p['panels'][i%2],id=f'p{i}',order=i+1))
    for i,panel in enumerate(p['panels']):
        panel['durationSec']=[.16111111,.212345678,.15000003][i%3]
    for i in (170,210,240):
        p['audio']['clips'].append(dict(p['audio']['clips'][0],id=f'voice{i}',panelId=f'p{i}'))
    return p

def verify(path,main):
    def stream(*args):
        return subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(path),*args,'-'])
    rgb=np.frombuffer(stream('-an','-vf','scale=2:2','-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo'),
                      dtype=np.uint8).reshape(-1,12)
    audio=np.frombuffer(stream('-vn','-ar','48000','-ac','1','-f','f32le'),dtype='<f4')
    times=starts(main)
    last=5+times[-1]
    end=float(last)+5
    assert len(rgb)==math.ceil(end*24)
    for n,t in enumerate(times[:-1]):
        frame=rgb[math.ceil((t+5)*24)]
        if n: assert frame[(n%2)*2]>120,(n,frame)
    assert rgb[120].max()<12 and rgb[119].max()<150 and rgb[121].max()<150
    assert rgb[math.ceil(last*24)][0]>160
    errors=[]
    onsets=[Decimal('.12345678'),last+Decimal('.12345678')]
    for c in main['audio']['clips']:
        base=times[int(c['panelId'][1:])] if c.get('panelId') else Decimal(0)
        onsets.append(5+base+Decimal(str(c['startSec'])))
    for onset in onsets:
        i=round(onset*48000)
        idx=np.flatnonzero(abs(audio[i-1200:i+1200])>.02)
        assert len(idx),(i,t)
        errors.append((int(idx[0])-1200)/48)
    assert max(map(abs,errors))<10,errors
    print(len(rgb),'frames, joins and 241 panel samples passed, audio onset errors ms',errors)

def run(page,url):
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda d:d.accept())
    page.on('console',lambda m:print(m.text[:200]) if m.type=='error' else None)
    page.goto(url)
    loc=page.locator
    def wait():page.wait_for_function("()=>!document.querySelector('.app').inert")
    def tab(t):loc('[data-tab='+t+']').tap()
    def tap(i):loc('#'+i).tap()
    def download(i):
        with page.expect_download(timeout=180000) as dl:tap(i)
        wait()
        return dl.value.path()
    def snapshot():
        tab('export')
        return json.loads(download('exportJsonBtn').read_text())
    def upload(i,data):
        tab('export' if i=='importBackupInput' else 'import')
        ext='json' if isinstance(data,dict) else 'zip'
        loc('#'+i).set_input_files(dict(name='episode.'+ext,mimeType='application/'+ext,
            buffer=json.dumps(data).encode() if ext=='json' else data))
        page.wait_for_function('i=>!document.getElementById(i).value',arg=i)
        wait()
    def switch(key):
        tap('sequencesBtn')
        loc('[data-section='+key+']').tap()
        wait()
    def duration(n):
        tab('edit')
        loc('#editDuration').fill(str(n))
        loc('#editDuration').blur()
    wait()
    upload('importBackupInput',episode())
    main=snapshot()
    assert 'komaflowSequences' not in main and len(main['panels'])==241
    tap('pinTiming')
    def check(offset):
        root=snapshot()
        assert page.evaluate('p=>Production.layout(p).offset',root)==offset
        sides=root.pop('komaflowSequences')
        assert root==main
        return sides
    switch('intro')
    intro=fixture()
    intro['panels']=intro['panels'][:2]
    for p in intro['panels']:p['durationSec']=2.5
    intro['audio']['clips']=intro['audio']['clips'][:1]
    upload('importBackupInput',intro)
    tap('sequencesBtn')
    tap('introOn')
    loc('#introFade').fill('0.2')
    loc('#introFade').blur()
    tap('copySide')
    wait()
    for n in [1.12345678,4.00001,2.5]*3:
        duration(n)
        check(float(Decimal(str(n))+Decimal('2.5')))
    tap('checkTiming')
    report=loc('#timingReport').text_content()
    assert 'No timing changes' in report and '0 → 5' in report,report
    tap('sequencesBtn')
    tap('outroOn')
    template=download('templateZip').read_bytes()
    switch('outro')
    duration(7.1)
    assert check(5)['intro']['content']['panels'][0]['durationSec']==2.5
    tap('sequencesBtn')
    tap('removeSide')
    wait()
    assert not check(5)['outro']['content']['panels']
    switch('outro')
    upload('zipInput',template)
    tap('sequencesBtn')
    tap('outroOn')
    tap('introOn')
    tap('closeMenu')
    check(0)
    tap('sequencesBtn')
    tap('introOn')
    page.set_viewport_size({'width':844,'height':390})
    tap('playAll')
    page.wait_for_function("()=>globalTime.textContent.includes('Intro')")
    loc('#globalSeek').evaluate("el=>{el.value=4.95;el.dispatchEvent(new Event('input'))}")
    page.wait_for_function("()=>globalTime.textContent.includes('Main')")
    tap('pauseAll')
    tap('stopAll')
    wait()
    page.set_viewport_size({'width':390,'height':844})
    root=snapshot()
    check(5)
    # Retained JS heap only. This excludes codec, compositor and device memory.
    cdp=page.context.new_cdp_session(page)
    heaps=[]
    for _ in range(3):
        page.evaluate("""root=>{
          const baseline=JSON.stringify(root);
          for (let i=0;i<100;i++) {
            const view=Production.compile(root);
            if (view.panels.length!==245 || view.panels[2].image!==root.panels[0].image ||
                EpisodeTime.build(view.panels).starts[2]!==5) throw Error('Compilation changed Main');
          }
          if (JSON.stringify(root)!==baseline) throw Error('Mutated project');
        }""",root)
        cdp.send('HeapProfiler.collectGarbage')
        heaps.append(cdp.send('Runtime.getHeapUsage')['usedSize'])
    assert heaps[-1]-heaps[0]<4*1024*1024,heaps
    print('Retained JS bytes after 100/200/300 compilations',heaps)
    cdp.detach()
    tap('saveBtn')
    wait()
    page.reload()
    wait()
    assert snapshot()==root
    timeline=json.loads(download('timelineJsonBtn').read_text())
    archive=download('exportZipBtn').read_bytes()
    switch('intro')
    duration(3)
    switch('main')
    upload('importBackupInput',timeline)
    assert snapshot()==root
    switch('intro')
    tap('sequencesBtn')
    tap('removeSide')
    wait()
    check(0)
    upload('zipInput',archive)
    assert snapshot()==root
    print('241 panels, repeated edits, independent copy, enable, removal, template, preview seek, save, reload, timeline and ZIP passed')
    if '--video' in sys.argv:
        loc('#fastFps').select_option('24')
        verify(download('fast2Video'),main)
        assert snapshot()==root
    # A marked template must never replace Main, even with automatic confirmation.
    upload('zipInput',template)
    assert snapshot()==root
    switch('intro')
    duration(3)
    page.wait_for_function("()=>saveStatus.textContent.includes('Draft saved')")
    page.reload()
    wait()
    assert snapshot()==root
    tap('open-draft')
    wait()
    check(5.5)
    print('Standalone template blocked in Main, draft recovery restored all sequences')
    # Exercise the same audio graph with and without a crossing tail.
    levels=page.evaluate("""async root=>{
      const intro=root.komaflowSequences.intro;
      const c=intro.content.audio.clips[0];
      Object.assign(c,{panelId:null,startSec:4.85,durationSec:.4});
      const results=[];
      for (const carry of [false,true]) {
        intro.carry=carry;
        const view=Production.compile(root);
        const mix=createMixer({project:()=>view,engineOnly:true});
        mix.rebuild();
        const block=await mix.offlineMix()(4.9*48000,9600,48000,new AbortController().signal);
        const samples=block.getChannelData(0);
        const peak=i=>Math.max(...samples.slice(i,i+480).map(Math.abs));
        results.push([peak(0),peak(4320),peak(6000)]);
      }
      return results;
    }""",root)
    assert levels[0][0]>.02 and levels[0][1]<levels[0][0]*.2 and levels[0][2]==0,levels
    assert levels[1][2]>.02,levels
    print('Cutoff, fade envelope and optional audio overlap passed',levels)
    if '--video' in sys.argv:
        from tempfile import TemporaryDirectory
        from pathlib import Path
        from mixed import generate
        with TemporaryDirectory() as d:
            generate(Path(d))
            switch('intro')
            tap('sequencesBtn')
            tap('removeSide')
            wait()
            switch('intro')
            loc('#videoFiles').set_input_files(str(Path(d)/'movie.mp4'))
            page.wait_for_function("()=>!videoFiles.value")
            wait()
            tap('sequencesBtn')
            tap('introOn')
            tap('copySide')
            wait()
            switch('main')
            single=fixture()
            single['panels']=single['panels'][:1]
            single['panels'][0]['durationSec']=1
            single['audio']['clips']=single['audio']['clips'][:1]
            upload('importBackupInput',single)
            tab('export')
            saved=json.loads(download('timelineJsonBtn').read_text())
            assert len(saved['komaflowSequences']['intro']['content']['panels'])==1
            upload('zipInput',download('exportZipBtn').read_bytes())
            assert 'Restored' in loc('#importSummary').text_content(),loc('#importSummary').text_content()
            tab('export')
            assert saved==json.loads(download('timelineJsonBtn').read_text())
            loc('#fastFps').select_option('24')
            for mode in ['fastVideo','fast2Video','exportVideoBtn']:
                video=download(mode)
                def stream(*args):
                    return subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(video),*args,'-'])
                audio=np.frombuffer(stream('-vn','-ar','48000','-ac','1','-f','f32le'),dtype='<f4')
                rgb=np.frombuffer(stream('-an','-vf','fps=24,scale=2:2','-pix_fmt','rgb24','-f','rawvideo'),
                                  dtype=np.uint8).reshape(-1,12)
                for t in (0,3):
                    assert rgb[t*24+8,0]>150 and rgb[t*24+34,2]>150
                    assert abs(audio[round((t+.4)*48000):round((t+.6)*48000)]).max()<.01
                    assert abs(audio[round((t+1.4)*48000):round((t+1.6)*48000)]).max()>.02
                assert rgb[56,0]>150 and abs(audio[round(2.18*48000):round(2.3*48000)]).max()>.02
                print(mode,'restored video and audio on both sides of still Main passed')
    # Also exercise a long-form timeline without stretching the encoded test.
    long_cut=episode()
    for i,panel in enumerate(long_cut['panels']):
        panel['durationSec']+=3
        panel['narration']=f'Cue {i+1}'
        panel['camera']['end']['zoom']=1.15
        panel['bubbles']=[dict(text='Test',x=.5,y=.3,startSec=.25,endSec=1.75)]
    long_cut['audio']['clips']=[dict(long_cut['audio']['clips'][0],id=f'cue{i}',panelId=p['id'])
                                for i,p in enumerate(long_cut['panels'])]+[long_cut['audio']['clips'][-1]]
    long_cut['komaflowSequences']=root['komaflowSequences']
    upload('importBackupInput',long_cut)
    baseline=snapshot()
    assert len(baseline['panels'])==241 and starts(baseline)[-1]>720
    switch('intro')
    duration(10.123456789)
    tap('saveBtn')
    wait()
    page.reload()
    wait()
    restored=snapshot()
    assert restored.pop('komaflowSequences')['intro']['content']['panels'][0]['durationSec']==10.123456789
    baseline.pop('komaflowSequences')
    assert restored==baseline
    print('Long-form metadata and local save passed',starts(restored)[-1],'s and',len(restored['audio']['clips']),'clips')
    assert not errors,errors

if __name__=='__main__':
    with site_url('--live' not in sys.argv) as url,sync_playwright() as pw:
        b=pw.chromium.launch(executable_path='/usr/bin/chromium')
        run(b.new_page(is_mobile=True,has_touch=True,viewport={'width':390,'height':844}),url)
        b.close()
