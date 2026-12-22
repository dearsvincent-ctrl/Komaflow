"""Recover a Blob-backed draft in another Chromium process without the original file."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from pages import site_url
import sys,zipfile,json


def reopen(pw,root,url):
    ctx=pw.chromium.launch_persistent_context(root/'profile',executable_path='/usr/bin/chromium',
        is_mobile=True,has_touch=True,viewport={'width':390,'height':844})
    p=ctx.pages[0]
    p.goto(url)
    p.wait_for_function("()=>!document.querySelector('.app').inert")
    return ctx,p


with TemporaryDirectory() as d,sync_playwright() as pw,site_url('--live' not in sys.argv) as url:
    root=Path(d)
    src=root/'draft.zip'
    original=bytes(range(256))*12288
    with zipfile.ZipFile(src,'w') as z:
        z.writestr('episode.json',json.dumps(dict(panels=[dict(id='x',durationSec=4.123456789)])))
        z.writestr('unassigned.bin',original)
    ctx,p=reopen(pw,root,url)
    p.locator('[data-tab=import]').tap()
    p.locator('#zipInput').set_input_files(src)
    p.wait_for_function("()=>!document.querySelector('#zipInput').value")
    p.locator('[data-tab=edit]').tap()
    p.locator('#editTitle').fill('Unsaved timing')
    p.wait_for_function("()=>document.querySelector('#saveStatus').textContent.includes('Draft saved')")
    ctx.close()
    src.rename(root/'source-moved.zip')
    ctx,p=reopen(pw,root,url)
    p.on('dialog',lambda dialog:dialog.accept())
    p.locator('[data-tab=export]').tap()
    assert 'draft' in p.locator('#saveStatus').text_content()
    p.locator('#open-draft').tap()
    p.wait_for_function("()=>!document.querySelector('.app').inert")
    with p.expect_download() as download:p.locator('#exportZipBtn').tap()
    with zipfile.ZipFile(download.value.path()) as z:
        assert z.read('unassigned.bin')==original
        panel=json.loads(z.read('episode.json'))['panels'][0]
        assert panel['title']=='Unsaved timing' and panel['durationSec']==4.123456789
    print('Draft restored after complete browser restart and source relocation. Exact binary and timing.')
    ctx.close()
