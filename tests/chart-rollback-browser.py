import sqlite3, os, json, hashlib, secrets, sys, tempfile, subprocess
from pathlib import Path
from contextlib import contextmanager
from playwright.sync_api import sync_playwright, expect

if not __debug__: raise SystemExit('Assertions required')
def sha(b): return hashlib.sha256(b).hexdigest()
def packed(d): return json.dumps(d,separators=(',',':')).encode()
import runpy
reader=runpy.run_path(str(Path(__file__).resolve().parents[1]/'ops/chart-runtime.py'))
entry, fallback = map(Path,sys.argv[1:])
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
    for tree,kit in [('entry',entry),('fallback',fallback)]:
        files=reader['load_kit'](kit,rollback=tree=='fallback')
        for name,data in files.items():
            file=root/tree/name
            file.parent.mkdir(parents=True,exist_ok=True)
            file.write_bytes(data)
        reader['verify'](root/tree,files)
    port='0'
    @contextmanager
    def serve(tree):
        global port
        env=dict(PATH=os.environ['PATH'],PORT=port,CHARAKK_DB=str(root/'fixture.sqlite'),CHARAKK_SIGNUPS='open',
            CHARAKK_MARKET_ENABLED='false',CHARAKK_HISTORICAL_CHART='on',
            CHARAKK_HISTORICAL_DISPLAY_APPROVED='yes',CHARAKK_HISTORICAL_SOURCE='hf-iex-raw',
            CHARAKK_HISTORICAL_MANIFEST_SHA256=sha(manifest),CHARAKK_HISTORICAL_DIR=str(directory))
        proc=subprocess.Popen(['node','vm/server.mjs'],cwd=root/tree,env=env,stdout=subprocess.PIPE)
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
    def absent():
        assert not wallet.count()
        assert 'Try $50' not in p.locator('body').inner_text()
    def credit(opaque=False):
        notice=p.get_by_role('group',name='Historical source and terms')
        assert 'Data provided for free by IEX. By accessing or using IEX Historical Data, you agree to the IEX Historical Data Terms of Use.' in notice.inner_text()
        assert 'Single exchange' in notice.inner_text()
        assert ('Fictional data' in notice.inner_text()) == (not opaque)
        assert 'Elkassabgi, A. (2026), HF Data Library, DOI: 10.5281/zenodo.19501604' in notice.inner_text()
        assert notice.locator('a').evaluate_all('a=>a.map(x=>x.href)')==['https://www.iex.io/legal/hist-data-terms','https://doi.org/10.5281/zenodo.19501604','https://hfdatalibrary.com/pages/terms']
        assert p.evaluate('document.documentElement.scrollWidth')==width
        return notice
    def books():
        return (p.request.get(origin+'/api/lab?mode=replay').json()['account'],
                p.request.get(origin+'/api/kalari').json())
    for width in (360,1366):
        p=browser.new_page(viewport={'width':width,'height':844},is_mobile=width==360,has_touch=width==360)
        p.set_default_timeout(8000)
        wallet=p.get_by_role('region',name='Historical paper exercise')
        book=p.get_by_role('region',name='Private practice notebook')
        p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
        for i,tree in enumerate(('fallback','entry','fallback','entry')):
            with serve(tree) as origin:
                if i==0:
                    p.goto(origin+'/signup')
                    p.locator('#username').fill('learner'+str(width))
                    p.locator('#password').fill(secrets.token_urlsafe())
                    p.locator('form button').click()
                    p.locator('.kalari .plot').wait_for()
                    initial=books()
                    click('Simulator')
                    p.locator('.terminal').wait_for()
                    saved=snapshot()
                page=p.goto(origin+'/')
                p.locator('.terminal').wait_for()
                assert snapshot()==saved and books()==initial
                assert 'data-historical-exercise' not in page.text()
                assert p.request.get(origin+'/assets/exercise-client.js').status==404
                assert 'Try $50 paper exercise' not in p.request.get(origin+'/assets/client.js').text()
                catalog=p.request.get(origin+'/api/history-reference',headers={'X-Charakk-History':'2'})
                assert catalog.status==200 and 'x-charakk-exercise' not in catalog.headers
                click('Historical practice')
                p.get_by_text('No verified candle revealed yet.').wait_for()
                absent();credit()
                click('Practice notebook')
                if i:
                    expect(book.get_by_role('article')).to_have_count(i)
                    for n in range(i):
                        book.get_by_text(f'Observation {width} round {n}',exact=True).wait_for()
                else:
                    book.get_by_text('No saved observations yet.',exact=False).wait_for()
                click('Close notebook')
                assert snapshot()==saved
                if i<3:
                    click('Start blind drill')
                    p.get_by_text('Instrument and date hidden · USD',exact=True).wait_for()
                    for step in range(1,4):
                        click('Reveal next 10 min')
                        expect(p.get_by_role('table',name='Revealed historical intervals').get_by_role('row')).to_have_count(step+1)
                        if step==2:click('Ranging')
                    p.get_by_label('What did you notice? (optional)').fill(f'Observation {width} round {i}')
                    click('Reveal instrument and date');click('Save observation')
                    p.get_by_text('Saved to your practice notebook.').wait_for()
                    absent();credit(opaque=tree=='entry')
                    after=snapshot()
                    assert {k for k in after if after[k]!=saved.get(k)}=={'academy_account'} and saved.keys()<=after.keys()
                    saved=after
                assert books()==initial and snapshot()==saved
                print('PASS',width,tree,'prior notes',i,'session, books, attribution, wallet absent')
        p.close()
    browser.close()
