"""Real local HTTP/browser navigation and paper accounts; no live data."""
import os, secrets, subprocess, tempfile, uuid
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    proc = subprocess.Popen(['node','vm/server.mjs'], stdout=subprocess.PIPE,
        env=dict(PATH=os.environ['PATH'], PORT='0', CHARAKK_DB=tmp+'/fixture.sqlite',
            CHARAKK_SIGNUPS='open', CHARAKK_KALARI_V2='on',
            CHARAKK_MARKET_ENABLED='false', CHARAKK_SYNTHETIC_ARENA='paper'))
    try:
        origin='http://127.0.0.1:'+proc.stdout.readline().decode().split()[-1]
        for width in (360,1366):
            browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),
                args=['--no-sandbox','--disable-gpu','--single-process'])
            p=browser.new_page(viewport={'width':width,'height':844}, has_touch=width<500,
                is_mobile=width<500)
            p.set_default_timeout(10000)
            def click(name):p.get_by_role('button',name=name,exact=True).click()
            def read(path):return p.request.get(origin+path).json()
            def post(path,body):
                r=p.request.post(origin+path,headers={'Origin':origin},data=body)
                assert r.ok,r.text()
                return r.json()
            p.goto(origin+'/')
            p.get_by_role('link',name='Create account').click()
            p.locator('#username').fill('modes'+str(width))
            p.locator('#password').fill(secrets.token_urlsafe())
            p.locator('form button').click()
            p.locator('.kalari .plot').wait_for()
            state=read('/api/kalari')
            post('/api/kalari',dict(kind='buy',run=state['run'],rev=state['rev'],symbol='KITE',shares=1))
            legacy=post('/api/lab?mode=replay',dict(kind='buy',id=str(uuid.uuid4()),symbol='JOLT',quantity='0.5',quoteCents=next(q['cents'] for q in read('/api/lab?mode=replay')['quotes'] if q['symbol']=='JOLT')))['account']
            assert legacy['positions']['JOLT']['units']==500
            p.reload();p.locator('.kalari .plot').wait_for()
            click('Portfolio')
            p.get_by_role('heading',name='Kalari Thara portfolio').wait_for()
            p.get_by_text('KITE · 1 share',exact=True).wait_for()
            assert not p.get_by_text('JOLT',exact=True).count()
            p.get_by_role('heading',name='Arena unlock').wait_for()
            assert p.evaluate('document.documentElement.scrollWidth')==width
            click('Markets');p.locator('.kalari .plot').wait_for()
            p.reload();p.locator('.kalari .plot').wait_for()
            click('Simulator');p.get_by_role('heading',name='Watchlist').wait_for()
            click('Portfolio')
            p.locator('.holdings [aria-label="JOLT holding"]').wait_for()
            assert not p.get_by_text('KITE · 1 share',exact=True).count()
            p.reload();p.get_by_role('heading',name='Watchlist').wait_for()
            click('Kalari');p.locator('.kalari .plot').wait_for()
            # Drive the funded-Arena path using only the ordinary synthetic APIs.
            state=read('/api/kalari')
            state=post('/api/kalari',dict(kind='restart',run=state['run'],rev=state['rev']))
            state=post('/api/kalari',dict(kind='buy',run=state['run'],rev=state['rev'],symbol='COVE',shares=12))
            while state['step']<state['length']:
                state=post('/api/kalari',dict(kind='next',run=state['run'],rev=state['rev']))
            history=read('/api/kalari/rounds')['rounds']
            state=post('/api/kalari',dict(kind='arena',action=dict(kind='claim',choice='settle',run=state['run'],rev=state['arena']['rev'])))
            p.reload();click('Open Ankathattu')
            click('Portfolio')
            p.get_by_role('heading',name='Ankathattu portfolio').wait_for()
            p.get_by_text('Ankathattu funded. Its paper balance is separate.',exact=True).wait_for()
            click('Markets')
            p.get_by_role('heading',name='Arena portfolio').wait_for()
            p.reload();p.get_by_role('heading',name='Arena portfolio').wait_for()
            assert read('/api/lab?mode=replay')['account']==legacy
            assert read('/api/kalari/rounds')['rounds']==history
            assert read('/api/kalari')['arena']==state['arena']
            print(f'{width}px: Kalari, Simulator, and funded Arena navigation passed')
            browser.close()
    finally:
        proc.terminate();proc.wait()
