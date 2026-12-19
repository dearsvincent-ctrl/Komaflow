"""Regression for ZIP appending with reused IDs, asset paths and overlapping audio."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from playwright.sync_api import sync_playwright
from pages import site_url
from panels import artwork
from audio import fixture, tone
import base64, json, subprocess, sys
import numpy as np


def addition(path, invalid=False):
    panels=[
        dict(id='p0',order=1,image='panels/0.png',durationSec=1,
             narration=[dict(audioFile='voice/0.wav',startSec=.25,text='new cue')]),
        dict(id='p1',order=2,image='panels/1.png',durationSec=1,
             audioCues=[dict(file='voice/1.wav',startSec=.1,type='dialogue')])]
    audio=dict(master=.5,tracks=[dict(id='narration',name='Narration',kind='narration',solo=True)],
               clips=[dict(id='cue-0',trackId='narration',file='voice/0.wav',startSec=.25,durationSec=.45),
                      dict(id='cue-1',trackId='narration',file='voice/1.wav',startSec=.1,durationSec=.45,
                           panelId='missing' if invalid else 'p1')])
    data=dict(schemaVersion='1.1',title='Part B',panels=panels[::-1],audio=audio)
    with ZipFile(path,'w') as z:
        z.writestr('episode.json',json.dumps(data))
        for i in range(2):
            z.writestr(f'panels/{i}.png',artwork(i))
            z.writestr(f'voice/{i}.wav',tone(2400+i*100,.5))
        z.writestr('loose.png',artwork(3))
    return data


def verify_prefix(old,new):
    for key,value in old.items():
        if key in ['panels','packageFiles','unassigned','appendedEpisodes']:
            assert new[key][:len(value)]==value,key
        elif key=='audio':
            for field,setting in value.items():
                if field in ['tracks','clips']:
                    assert new[key][field][:len(setting)]==setting,field
                else:
                    assert new[key][field]==setting,field
        else:
            assert new[key]==value,key
    for group in [new['panels'],new['audio']['tracks']+new['audio']['clips']]:
        assert len(group)==len({p['id'] for p in group})
    assert len({f['path'].lower() for f in new['packageFiles']})==len(new['packageFiles'])


def run(page,url,tmp):
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.set_default_timeout(6000)
    page.goto(url)
    loc=page.locator
    def tab(name): loc('[data-tab='+name+']').tap()
    def wait(): page.wait_for_function("()=>!document.querySelector('.app').inert")
    def upload(path,append=True):
        tab('import')
        with page.expect_file_chooser() as fc: loc('#appendZipInput' if append else '#zipInput').tap()
        fc.value.set_files(path)
        wait()
        return loc('#importSummary').inner_text()
    def download(name):
        tab('export')
        with page.expect_download(timeout=18000) as dl:loc('#'+name).tap()
        return dl.value.path()
    def snapshot():return json.loads(download('exportJsonBtn').read_text())
    wait()
    fixture(tmp/'ten.zip')
    upload(tmp/'ten.zip',False)
    tab('edit')
    loc('#editTitle').fill('Unsaved production edit')
    original=snapshot()
    addition(tmp/'bad.zip',True)
    assert 'failed' in upload(tmp/'bad.zip')
    assert snapshot()==original
    data=addition(tmp/'part.zip')
    message=upload(tmp/'part.zip')
    assert 'Added 2 panels from 6s' in message,message
    combined=snapshot()
    verify_prefix(original,combined)
    assert len(combined['panels'])==12
    assert combined['appendedEpisodes'][0]['sourceManifest']['panels']==data['panels']
    p,q=combined['panels'][10:]
    assert p['order']==11 and q['order']==12
    assert base64.b64decode(p['image'].split(',')[1])==artwork(0)
    assert len(combined['unassigned'])==1
    absolute,relative=combined['audio']['clips'][-2:]
    assert abs(absolute['startSec']-6.25)<.00001
    assert relative['panelId']==q['id'] and relative['startSec']==.1
    assert p['narration'][0]['audioFile']==absolute['file']
    assert q['audioCues'][0]['file']==relative['file']
    assert relative['trackId']==combined['audio']['tracks'][-1]['id']
    assert not combined['audio']['tracks'][-1]['solo']
    assert combined['audio']['master']==original['audio']['master']
    print('10 + 2, unsaved edits, ID and path collisions, solo isolation and invalid rollback passed')
    loc('#saveBtn').tap()
    wait()
    page.reload()
    wait()
    assert snapshot()==combined
    video=download('exportVideoBtn')
    pcm=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(video),'-vn','-ac','1','-ar','24000','-f','f32le','-']),dtype='<f4')
    def power(at,freq):
        data=pcm[int(at*24000):int((at+.18)*24000)]
        return abs(np.mean(data*np.exp(-2j*np.pi*freq*np.arange(len(data))/24000)))
    assert power(.27,400)>.01 and power(.27,2400)<.001
    assert power(6.35,2400)>.01 and power(7.2,2500)>.01
    print('Decoded export has original voice, incoming absolute cue and incoming anchored cue at expected times')
    backup=download('exportZipBtn')
    assert 'Added 12 panels' in upload(backup)
    repeated=snapshot()
    verify_prefix(combined,repeated)
    assert len(repeated['panels'])==24
    assert abs(repeated['audio']['clips'][-2]['startSec']-14.25)<.0001
    assert repeated['audio']['clips'][-1]['panelId']==repeated['panels'][-1]['id']
    assert 'Added 10 panels' in upload(tmp/'ten.zip')
    legacy=snapshot()
    verify_prefix(repeated,legacy)
    assert legacy['audio']['clips'][-1]['panelId']==legacy['panels'][-1]['id']
    assert legacy['audio']['clips'][-1]['startSec']==.04
    page.on('dialog',lambda d:d.accept())
    assert 'Restored' in upload(backup,False)
    assert snapshot()==combined
    assert not errors,errors
    print('IndexedDB, repeated appends, legacy cue conversion and ZIP backup restoration passed')


if __name__=='__main__':
    with TemporaryDirectory() as tmp,site_url('--live' not in sys.argv) as url,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
        page=browser.new_page(viewport={'width':360,'height':740},is_mobile=True,has_touch=True)
        run(page,url,Path(tmp))
        browser.close()
