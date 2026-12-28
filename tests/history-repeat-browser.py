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
    older=json.loads(tape)
    for key in ('openMs','closeMs','availableMs'):older[key]-=86400000
    for bar in older['bars']:bar['startMs']-=86400000
    prior=packed(older)
    (directory/(sha(prior)+'.json')).write_bytes(prior)
    manifest=packed(dict(version=1,sourceId='hf-iex-raw',sourceLabel='Synthetic archive & "demo"',
        attribution='Fictional data for testing only.',minDelayMs=86400000,sessions=[dict(**meta,sha256=sha(tape)),dict({k:older[k] for k in meta},sha256=sha(prior))]))
    (directory/'manifest.json').write_bytes(manifest)
    port='0'
    @contextmanager
    def serve(chart,changed=False):
        current=manifest+(b" " if changed else b"")
        (directory/"manifest.json").write_bytes(current)
        global port
        env=dict(PATH=os.environ['PATH'],PORT=port,CHARAKK_DB=str(root/'fixture.sqlite'),CHARAKK_SIGNUPS='open',
            CHARAKK_MARKET_ENABLED='false',CHARAKK_HISTORICAL_CHART=chart,
            CHARAKK_HISTORICAL_DISPLAY_APPROVED='yes',CHARAKK_HISTORICAL_SOURCE='hf-iex-raw',
            CHARAKK_HISTORICAL_MANIFEST_SHA256=sha(current),CHARAKK_HISTORICAL_DIR=str(directory))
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
        context=browser.new_context(viewport={'width':width,'height':844},is_mobile=width==360,has_touch=width==360)
        p=context.new_page()
        p.set_default_timeout(10000)
        calls=[]
        p.on('request',lambda r:calls.append((r.method,r.url)) if '/api/' in r.url else None)
        entry=p.get_by_role('region',name='Learn with historical sessions')
        with serve('on') as origin:
            p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
            p.goto(origin+'/signup')
            password=secrets.token_urlsafe();username='repeat'+str(width)
            p.locator('#username').fill(username);p.locator('#password').fill(password)
            p.locator('form button').click();p.locator('.today').wait_for();p.goto(origin+'/#kalari');p.locator('.dayChart').wait_for()
            assert 'Synthetic archive & "demo"' in entry.inner_text() and 'simulated prices' in entry.inner_text()
            assert not history() and not p.get_by_role('region',name='Historical paper exercise').count()
            saved=storage()
            before=snapshot()
            click('Start guided drill')
            p.get_by_text('No verified candle revealed yet.').wait_for()
            keep='Keep session for repeat practice'
            assert not p.get_by_text(keep).count()
            with p.expect_response(lambda r:r.url.endswith('/api/history-blind')) as result:
                click('Reveal instrument and date')
            chosen=result.value.json()['identity']
            tape,prior=(prior,tape) if chosen['sha256']==sha(prior) else (tape,prior)
            start=json.loads(tape)['openMs']
            assert chosen['sha256']==sha(tape)
            assert snapshot()==before
            click(keep)
            p.get_by_text('Kept in your practice notebook.').wait_for()
            with sqlite3.connect(root/'fixture.sqlite') as c:
                notebook=json.loads(c.execute('select saved from academy_account join users on owner=users.id where username=?',(username,)).fetchone()[0])
                assert notebook['notebookRevision']==1
                assert notebook['keptSessions']==[dict(sha256=sha(tape),manifest=sha(manifest),
                    sourceId='hf-iex-raw',symbol='DEMO',exchange='XTEST',openMs=start,closeMs=start+1800000)]
            after=snapshot()
            assert {k for k in after if after[k]!=before[k]}=={'academy_account'}
            assert storage()==saved
            headers={'Origin':origin,'X-Practice-Notebook':p.locator('#root').get_attribute('data-notebook')}
            for action in ('keep-session','forget-session'):
                stale=p.request.post(origin+'/api/academy/notebook',headers=headers,
                    data=dict(action=action,revision=0,sha256=sha(tape),manifest=sha(manifest)))
                assert stale.status==409 and snapshot()==after
            assert not any('steps=' in u and not u.endswith('steps=0') for u in history())
            def reopen():
                click('Practice notebook')
                p.get_by_role('region',name='Kept sessions').get_by_text('DEMO · '+('2025-01-02' if start==1735828200000 else '2025-01-01'),exact=False).wait_for()
                calls.clear()
                click('Reopen session')
            def zero():
                p.get_by_text('No verified candle revealed yet.').wait_for()
                assert 'Repeat practice · Known session · DEMO' in p.locator('body').inner_text()
                assert not p.get_by_text('Reveal instrument and date').count()
                assert not p.get_by_role('region',name='Historical paper exercise').count()
                assert p.get_by_role('group',name='Historical source and terms').is_visible()
                assert p.evaluate('document.documentElement.scrollWidth')==width
                assert [u for u in history() if 'steps=' in u]==[origin+'/api/history-reference?sha='+sha(tape)+'&steps=0&repeat=1']
            p.reload();p.locator('.dayChart').wait_for()
            assert not p.get_by_text('Reopen session').count()
            reopen();zero()
            assert snapshot()==after
            p.get_by_text('Repeat practice · Known session · DEMO').evaluate("el=>el.scrollIntoView()")
            capture('repeat')
            click('Reveal next 10 min')
            expect(p.get_by_role('table',name='Revealed historical intervals').get_by_role('row')).to_have_count(2)
            assert history()[-1].endswith('steps=1&repeat=1')
            reopen();zero()
            assert snapshot()==after
            # A valid pin on a different account cannot open this user's bookmark.
            secondary=browser.new_context()
            q=secondary.new_page()
            q.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
            q.goto(origin+'/signup')
            q.locator('#username').fill('other'+str(width));q.locator('#password').fill(secrets.token_urlsafe())
            q.locator('form button').click();q.locator('.today').wait_for();q.goto(origin+'/#kalari');q.locator('.dayChart').wait_for()
            q.get_by_role('button',name='Practice notebook').click()
            q.get_by_text('No saved observations yet.',exact=False).wait_for()
            assert not q.get_by_text('Reopen session').count()
            def read(page):
                return page.request.get(origin+'/api/history-reference?sha='+sha(tape)+'&steps=0&repeat=1',
                  headers={'X-Charakk-History':'2','X-Repeat-Manifest':sha(manifest),
                           'X-Practice-Notebook':page.locator('#root').get_attribute('data-notebook')})
            assert not read(q).ok
            stale=q.request.post(origin+'/api/academy/notebook',headers=headers,data={'action':'notebook-list'})
            assert stale.status==403
            secondary.close()
            # A removed or corrupted tape cannot fall back to the other date.
            file=directory/(sha(tape)+'.json')
            file.write_bytes(prior)
            reopen()
            p.get_by_text('Kept session unavailable.',exact=False).wait_for()
            assert not p.get_by_text('Reveal next 10 min').count()
            assert len(history())==1
            file.write_bytes(tape)
            reopen();zero()
            # Logout in another tab while this page is still open.
            other=context.new_page()
            other.goto(origin+'/#me');other.locator('form[action="/logout"]').evaluate('form=>form.requestSubmit()')
            other.wait_for_url(origin+'/login');other.close()
            click('Reveal next 10 min')
            p.get_by_text('Kept session unavailable.',exact=False).wait_for()
            assert read(p).status==401
            p.goto(origin+'/login')
            p.locator('#username').fill(username);p.locator('#password').fill(password)
            p.locator('form button').click();p.locator('.today').wait_for();p.goto(origin+'/#kalari');p.locator('.dayChart').wait_for()
        with serve('on',True):
            # Same tape and same labels, new manifest digest.
            p.reload();p.locator('.dayChart').wait_for()
            reopen()
            p.get_by_text('Kept session unavailable in this archive.',exact=False).wait_for()
            assert history()==[origin+'/api/history-reference']
            assert not read(p).ok
        with serve('off'):
            p.reload();p.locator('.dayChart').wait_for()
            assert not p.get_by_text('Practice notebook').count() and read(p).status==404
        with serve('on'):
            p.reload();p.locator('.dayChart').wait_for()
            reopen();zero()
            click('Practice notebook');click('Forget');click('Cancel')
            click('Forget');click('Confirm forget')
            expect(p.get_by_text('Reopen session')).to_have_count(0)
            assert not read(p).ok
            context.close()
        print('PASS',width,'explicit reveal and keep, exact zero, manual step, reset, isolation, corrupt tape, logout, manifest replacement, off, restore and forget')
    browser.close()
