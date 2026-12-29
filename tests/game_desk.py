"""Shared by the game's browser tests: a disposable server on a clock the test moves, accounts and quick play.
Loopback only. Set DESK_STAGE to test an assembled release instead of this checkout, or WIDTHS to run one screen size."""
import json, os, secrets, sqlite3, subprocess, tempfile
from contextlib import contextmanager
from pathlib import Path
from playwright.sync_api import sync_playwright

repo=Path(__file__).resolve().parents[1]
# 17 December 2026, 10:00 UTC. The arena rests at 12:00 for ten minutes and closes at 23:50.
start_ms=1797501600000
password='a long practice phrase'
widths=[int(w) for w in os.getenv('WIDTHS','360,1366').split(',')]

class Desk:
    def __init__(self,browser,folder):
        self.browser,self.folder,self.proc,self.port,self.origin,self.errors=browser,Path(folder),None,'0',None,[]
        self.db=self.folder/'practice.sqlite'
        self.preload=self.folder/'clock.mjs'
        self.preload.write_text("import {readFileSync} from 'node:fs';Date.now=()=>Number(readFileSync(new URL('./now',import.meta.url),'utf8'));")
        self.at(0)
    def at(self,offset,*pages):
        """Move the server clock, and let open pages look again at once instead of at their next refresh."""
        self.now=start_ms+offset
        temp=self.folder/'now.new'
        # Written whole, so the server never reads half a number.
        temp.write_text(str(self.now));temp.replace(self.folder/'now')
        for p in pages:p.evaluate("dispatchEvent(new Event('online'))")
    def serve(self,stage=None,**settings):
        self.stop()
        env=dict(PATH=os.environ['PATH'],PORT=self.port,CHARAKK_DB=str(self.db),CHARAKK_SIGNUPS='open',
                 CHARAKK_MARKET_ENABLED='false',CHARAKK_SYNTHETIC_ARENA='paper')|settings
        self.proc=subprocess.Popen(['node','--import',str(self.preload),'vm/server.mjs'],cwd=stage or os.getenv('DESK_STAGE') or repo,
                                   env=env,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
        # A restart keeps the address, so the browser keeps what it remembers.
        self.port=self.proc.stdout.readline().decode().split()[-1]
        self.origin='http://127.0.0.1:'+self.port
    def stop(self):
        if not self.proc:return
        self.proc.terminate()
        try:self.proc.wait(timeout=3)
        except subprocess.TimeoutExpired:self.proc.kill();self.proc.wait()
        self.proc=None
    def page(self,width):
        phone=width<800
        p=self.browser.new_context(viewport=dict(width=width,height=844),is_mobile=phone,has_touch=phone,
            locale='en-US',timezone_id='Asia/Kolkata' if phone else 'UTC').new_page()
        p.set_default_timeout(9000)
        p.on('pageerror',lambda e:self.errors.append(str(e)))
        return p
    def signup(self,name,width=360,ready='.today'):
        p=self.page(width)
        assert p.request.get(self.origin+'/api/kalari').status==401
        p.goto(self.origin+'/signup')
        self.credentials(p,name,ready)
        return p
    def credentials(self,p,name,ready='.today'):
        p.fill('#username',name);p.fill('#password',password)
        p.locator('form button').click();p.locator(ready).wait_for()
    def open(self,p,place,wait):
        """Arrive at an address with a fresh page, as if from a bookmark."""
        p.goto('about:blank');p.goto(self.origin+'/#'+place);p.locator(wait).first.wait_for()
    def state(self,p,path=''):
        r=p.request.get(self.origin+'/api/kalari'+path)
        assert r.ok,r.text()
        return r.json()
    def post(self,p,kind,at=None,**extra):
        v=at or self.state(p)
        return p.request.post(self.origin+'/api/kalari',headers={'Origin':self.origin},data=dict(kind=kind,run=v['run'],rev=v['rev'],**extra))
    def act(self,p,kind,**extra):
        r=self.post(p,kind,**extra)
        assert r.ok,(kind,extra,r.text())
        return r.json()
    def day(self,p,symbol='KITE',shares=2,clean=True):
        """Play one whole day through the same requests the screens send."""
        v=self.state(p)
        if v.get('final'):v=self.act(p,'new')
        cents=next(q['cents'] for q in v['quotes'] if q['symbol']==symbol)
        v=self.act(p,'buy',symbol=symbol,shares=shares,why='trend',**(dict(exit=round(cents*.97)) if clean else {}))
        while not v.get('final'):
            hit=v['hit'][0] if v['hit'] else None
            v=self.act(p,'sell',symbol=hit,shares=v['positions'][hit]['units']//1000) if hit else self.act(p,'next')
        assert v['final']['clean']==clean
        return v['final']
    def tables(self):
        with sqlite3.connect(self.db) as con:return con.execute('SELECT sql FROM sqlite_master ORDER BY name').fetchall()
    def check(self,p,label=None):
        width=p.viewport_size['width']
        assert p.evaluate('document.documentElement.scrollWidth')<=width,(label,'wider than the screen')
        cut=p.evaluate("""()=>[...document.querySelectorAll('button,summary,legend,h1,h2,h3,dt,dd,td,.line>*,.time>*,.companies span,.chart figcaption>*,.receipt')]
            .filter(e=>e.clientWidth>1&&e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).overflowX!=='auto').map(e=>e.className+'|'+e.textContent.slice(0,50))""")
        assert not cut,(label,'cut off',cut)
        assert not self.errors,self.errors
        if label and os.getenv('CAPTURES'):p.screenshot(path=os.environ['CAPTURES']+f'/{label}-{width}.png',full_page=True)

def click(p,name):p.get_by_role('button',name=name,exact=True).click()
def tap(p,name):p.get_by_role('button',name=name).first.click()
def see(p,text,exact=False):p.get_by_text(text,exact=exact).first.wait_for()
def module(source):
    """Ask the published tapes what a day holds. Players only ever learn this from the clock."""
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',source],cwd=repo,stderr=subprocess.DEVNULL))

@contextmanager
def desk():
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-gpu'])
        d=Desk(browser,folder)
        try:yield d
        finally:
            d.stop();browser.close()
