"""Exercise >4 GiB logical offsets without a 4 GiB fixture on disk."""
from pages import site_url
from playwright.sync_api import sync_playwright
import sys

with site_url('--live' not in sys.argv) as url,sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--js-flags=--max-old-space-size=128'])
    page=browser.new_page()
    page.goto(url)
    print(page.evaluate("""async()=>{
      const piece=new Blob([new Uint8Array(1048576)]);
      const input=new Blob([...Array(4096).fill(piece),'end'],{type:'application/octet-stream'});
      const project={panels:[{id:'p',durationSec:1.1111111}],packageFiles:[
        {path:'source.bin',data:MediaStore.link(input)},{path:'last.txt',data:'data:text/plain;base64,T0s='}]};
      const zip=await episodeBackup(project);
      const {files,text}=await readEpisodeZip(zip);
      const [first,last]=files;
      if(first.file.size!==input.size || await first.file.slice(-3).text()!=='end' ||
         await last.file.text()!=='OK' || JSON.parse(text).panels[0].durationSec!==1.1111111) throw Error('ZIP64 mismatch');
      return [zip.size,'ZIP64 size, directory, offsets, CRCs and tail verified'];
    }"""))
    browser.close()
