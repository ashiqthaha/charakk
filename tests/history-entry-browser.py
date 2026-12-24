import sqlite3, os, json, hashlib, secrets, sys, tempfile, subprocess
from pathlib import Path
from contextlib import contextmanager
from playwright.sync_api import sync_playwright, expect

if not __debug__: raise SystemExit('Assertions required')
def sha(b): return hashlib.sha256(b).hexdigest()
def packed(d): return json.dumps(d,separators=(',',':')).encode()
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    root=Path(tmp);directory=root/'history';directory.mkdir()
    start=1735828200000
    meta=dict(issuerId='fictional.DEMO',symbol='DEMO',exchange='XTEST',currency='USD',
              openMs=start,closeMs=start+1800000,availableMs=start+1800000+86400000)
    tape=packed(dict(version=1,sourceId='hf-iex-raw',**meta,verifiedEmptyMinutes=[],
        bars=[dict(startMs=start+i*60000,open=5,high=6,low=4,close=5,volume=1) for i in range(30)]))
    (directory/(sha(tape)+'.json')).write_bytes(tape)
    manifest=packed(dict(version=1,sourceId='hf-iex-raw',sourceLabel='Synthetic archive & "demo"',
        attribution='Fictional data for testing only.',minDelayMs=86400000,sessions=[dict(**meta,sha256=sha(tape))]))
    (directory/'manifest.json').write_bytes(manifest)
    port='0'
    @contextmanager
    def serve(chart):
        global port
        env=dict(PATH=os.environ['PATH'],PORT=port,CHARAKK_DB=str(root/'fixture.sqlite'),CHARAKK_SIGNUPS='open',
            CHARAKK_MARKET_ENABLED='false',CHARAKK_HISTORICAL_CHART=chart,
            CHARAKK_HISTORICAL_DISPLAY_APPROVED='yes',CHARAKK_HISTORICAL_SOURCE='hf-iex-raw',
            CHARAKK_HISTORICAL_MANIFEST_SHA256=sha(manifest),CHARAKK_HISTORICAL_DIR=str(directory))
        proc=subprocess.Popen(['node','vm/server.mjs'],env=env,stdout=subprocess.PIPE)
        try:
            port=proc.stdout.readline().decode().split()[-1]
            yield 'http://127.0.0.1:'+port
        finally:
            proc.terminate()
            try:proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                # Chromium may leave an idle speculative connection to this disposable child.
                proc.kill();proc.wait()
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    def snapshot():
        with sqlite3.connect(root/'fixture.sqlite') as c:
            return {name:sha(repr(c.execute('SELECT * FROM "'+name+'"').fetchall()).encode())
                    for name, in c.execute("select name from sqlite_master where type='table'")}
    def click(name):p.get_by_role('button',name=name,exact=True).click()
    def storage():return p.evaluate('JSON.stringify(localStorage)')
    def capture(label):
        assert p.evaluate('document.documentElement.scrollWidth')==width
        if os.getenv('CAPTURES'):p.screenshot(path=os.environ['CAPTURES']+f'/{label}-{width}.png')
    def history():return [u for m,u in calls if '/api/history-reference' in u]
    for width in (360,1366):
        p=browser.new_page(viewport={'width':width,'height':844},is_mobile=width==360,has_touch=width==360)
        p.set_default_timeout(10000)
        calls=[]
        p.on('request',lambda r:calls.append((r.method,r.url)) if '/api/' in r.url else None)
        entry=p.get_by_role('region',name='Learn with historical sessions')
        with serve('on') as origin:
            p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
            p.goto(origin+'/signup')
            password=secrets.token_urlsafe();username='learner'+str(width)
            p.locator('#username').fill(username);p.locator('#password').fill(password)
            p.locator('form button').click();p.locator('.kalari .plot').wait_for()
            assert 'Synthetic archive & "demo"' in entry.inner_text() and 'simulated prices' in entry.inner_text()
            assert not history() and not p.get_by_role('region',name='Historical paper exercise').count()
            capture('landing')
            state=snapshot();stored=storage();calls.clear()
            click('Start guided drill')
            expect(p.get_by_label('Practice objective')).to_be_visible()
            p.get_by_text('No verified candle revealed yet.').wait_for()
            base=origin+'/api/history-reference'
            assert history()==[base,base+'?symbol=DEMO',base+'?sha='+sha(tape)+'&steps=0']
            assert all(m=='GET' for m,u in calls) and snapshot()==state and storage()==stored
            assert p.get_by_label('US instrument').count()==0 and p.get_by_label('Session date').count()==0
            assert p.get_by_role('group',name='Historical source and terms').is_visible()
            assert 'Instrument and date hidden' in p.locator('body').inner_text()
            assert not p.get_by_role('region',name='Historical paper exercise').count()
            capture('guided')
            for step in range(1,4):
                click('Reveal next 10 min')
                expect(p.get_by_role('table',name='Revealed historical intervals').get_by_role('row')).to_have_count(step+1)
                if step==2:click('Ranging')
            p.get_by_label('What did you notice? (optional)').fill('The candles overlapped.')
            assert snapshot()==state
            click('Reveal instrument and date');click('Save observation')
            p.get_by_text('Saved to your practice notebook.').wait_for()
            click('Portfolio');p.get_by_role('heading',name='Kalari Thara portfolio').wait_for()
            click('Markets');click('Simulator');p.locator('.terminal').wait_for()
            assert p.evaluate("localStorage.getItem('charakk.trading-desk.v1')")=='desk'
            stored=storage()
            p.locator('form[action="/logout"]').evaluate('form=>form.requestSubmit()')
            p.wait_for_url(origin+'/login')
            calls.clear()
            p.locator('#username').fill(username);p.locator('#password').fill(password)
            p.locator('form button').click();p.locator('.terminal').wait_for()
            assert not history() and storage()==stored
            state=snapshot();calls.clear()
            click('Practice notebook')
            entry.get_by_text('The candles overlapped.').wait_for()
            assert calls==[('POST',origin+'/api/academy/notebook')] and snapshot()==state
            capture('returning')
            click('Close notebook');click('Start guided drill')
            p.get_by_text('No verified candle revealed yet.').wait_for()
            assert len(history())==3 and history()[-1].endswith('&steps=0')
            assert stored==storage() and snapshot()==state
            p.reload();p.locator('.terminal').wait_for()
            assert stored==storage()
        with serve('off'):
            calls.clear()
            p.reload();p.locator('.terminal').wait_for()
            assert not entry.count() and not history() and stored==storage()
            assert not p.get_by_role('button',name='Historical practice').count()
            assert not p.get_by_role('button',name='Practice notebook').count()
            assert not p.locator('[data-historical-label]').count()
            click('Kalari');p.locator('.kalari .plot').wait_for()
            assert not entry.count() and not history()
            p.close()
        print('PASS',width,'new Kalari, single blind draw, explicit save, returning simulator, inline notebook, unchanged storage and DB, chart off')
    browser.close()
