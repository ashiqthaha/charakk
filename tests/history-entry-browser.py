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
        context=browser.new_context(viewport={'width':width,'height':844},is_mobile=width==360,has_touch=width==360)
        p=context.new_page()
        p.set_default_timeout(10000)
        calls=[]
        p.on('request',lambda r:calls.append((r.method,r.url)) if '/api/' in r.url else None)
        entry=p.get_by_role('region',name='Learn with historical sessions')
        with serve('on') as origin:
            p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
            p.goto(origin+'/signup')
            password=secrets.token_urlsafe();username='learner'+str(width)
            p.locator('#username').fill(username);p.locator('#password').fill(password)
            p.locator('form button').click();p.locator('.today').wait_for();p.goto(origin+'/#kalari');p.locator('.dayChart').wait_for()
            assert 'Synthetic archive & "demo"' in entry.inner_text() and 'simulated prices' in entry.inner_text()
            assert not history() and not p.get_by_role('region',name='Historical paper exercise').count()
            capture('landing')
            state=snapshot();stored=storage();calls.clear()
            click('Start guided drill')
            expect(p.get_by_label('Practice objective')).to_be_visible()
            p.get_by_text('No verified candle revealed yet.').wait_for()
            assert not history() and calls==[('POST',origin+'/api/history-blind')]*2
            assert snapshot()==state and storage()==stored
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
            click('New blind drill')
            p.get_by_text('No verified candle revealed yet.').wait_for()
            p.get_by_label('Practice objective').select_option('volume')
            for step in range(1,4):
                click('Reveal next 10 min')
                expect(p.get_by_role('table',name='Revealed historical intervals').get_by_role('row')).to_have_count(step+1)
                if step==2:click('Similar')
            p.get_by_label('What did you notice? (optional)').fill('Volume stayed steady.')
            click('Reveal instrument and date');click('Save observation')
            p.get_by_text('Saved to your practice notebook.').wait_for()
            p.get_by_role('link',name='Me',exact=True).click();p.get_by_role('heading',name='How you trade').wait_for()
            p.goto(origin+'/#simulator');p.locator('.terminal').wait_for()
            assert entry.is_visible()
            stored=storage()
            p.goto(origin+'/#me');p.locator('form[action="/logout"]').evaluate('form=>form.requestSubmit()')
            p.wait_for_url(origin+'/login')
            calls.clear()
            p.locator('#username').fill(username);p.locator('#password').fill(password)
            p.locator('form button').click();p.locator('.today').wait_for()
            p.goto(origin+'/#simulator');p.locator('.terminal').wait_for()
            assert not history() and storage()==stored
            state=snapshot();calls.clear()
            click('Practice notebook')
            entry.get_by_text('The candles overlapped.').wait_for()
            assert calls==[('POST',origin+'/api/academy/notebook')] and snapshot()==state
            book=entry.get_by_role('region',name='Private practice notebook')
            notes=book.get_by_role('article')
            expect(notes).to_have_count(2)
            original=notes.all_inner_texts()
            original_dates=book.locator('time').all_inner_texts()
            assert len(set(book.locator('time').all_inner_texts()))==2
            calls.clear()
            obj=book.get_by_role('combobox',name='Objective',exact=True)
            date=book.get_by_role('combobox',name='Session date',exact=True)
            query=book.get_by_label('Keyword')
            obj.select_option('volume')
            expect(notes).to_have_count(1)
            click('Select observation 1')
            date.select_option(original_dates[1])
            expect(notes).to_have_count(0)
            book.get_by_text('No observations match these filters.').wait_for()
            obj.select_option('')
            query.fill('  rANGing ')
            expect(notes).to_have_count(1)
            query.fill('OVERLAPPED')
            expect(notes).to_have_count(1)
            click('Select observation 1')
            click('Review pair')
            pair=book.get_by_role('region',name='Selected observations')
            expect(pair.get_by_role('article')).to_have_count(2)
            assert 'Similar' in pair.inner_text() and 'Ranging' in pair.inner_text()
            assert 'Volume stayed steady.' in pair.inner_text() and 'The candles overlapped.' in pair.inner_text()
            assert not pair.get_by_role('link').count() and not pair.get_by_text('Remove').count()
            a,b=[card.bounding_box() for card in notes.all()]
            assert (a['y']==b['y'])==(width>500)
            assert p.evaluate('document.documentElement.scrollWidth')==width
            if os.getenv('CAPTURES'):pair.screenshot(path=os.environ['CAPTURES']+f'/pair-{width}.png')
            click('Back to notes')
            assert query.input_value()=='OVERLAPPED'
            click('Clear filters');click('Clear selection')
            assert notes.all_inner_texts()==original
            assert not calls and snapshot()==state and stored==storage()
            capture('returning')
            click('Close notebook');click('Practice notebook')
            expect(notes).to_have_count(2)
            assert query.input_value()=='' and notes.all_inner_texts()==original
            # Simulate an independent tab making an intentional, revision-checked edit.
            other=p.context.new_page()
            other.goto(origin+'/#simulator');other.locator('.terminal').wait_for()
            for label in ['Practice notebook','Remove observation 1','Confirm removal']:
                other.get_by_role('button',name=label,exact=True).click()
            expect(other.locator('.practiceBook article')).to_have_count(1)
            other.close()
            state=snapshot()
            click('Remove observation 2');click('Confirm removal')
            book.get_by_text('Notebook changed.',exact=False).wait_for()
            assert not notes.count() and snapshot()==state and not history()
            click('Close notebook');click('Start guided drill')
            p.get_by_text('No verified candle revealed yet.').wait_for()
            assert not history() and calls[-2:]==[('POST',origin+'/api/history-blind')]*2
            assert stored==storage() and snapshot()==state
            # A reload leaves the drill closed. Reading history again takes a click.
            calls.clear()
            p.reload();p.locator('.dayChart').wait_for()
            assert p.url==origin+'/#kalari' and stored==storage() and not any('/api/history-' in u for m,u in calls)
            p.goto(origin+'/#simulator');p.locator('.terminal').wait_for()
        with serve('off'):
            calls.clear()
            p.reload();p.locator('.terminal').wait_for()
            assert not entry.count() and not history() and stored==storage()
            assert not p.get_by_role('button',name='Historical practice').count()
            assert not p.get_by_role('button',name='Practice notebook').count()
            assert not p.locator('[data-historical-label]').count()
            p.goto(origin+'/#kalari');p.locator('.dayChart').wait_for()
            assert not entry.count() and not history()
            context.close()
        print('PASS',width,'new Kalari, two dates, pair review, local filters, stale removal, returning simulator, inline notebook, unchanged storage and DB, chart off')
    browser.close()
