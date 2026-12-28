"""Comparison workflow through actual isolated signed-in VM; optional genuine private archive, never exported."""
import os, secrets, subprocess, tempfile, json, hashlib, datetime, sqlite3
from pathlib import Path
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    path=Path(tmp); data=path/'reference'; data.mkdir()
    now=int(datetime.datetime.now(datetime.timezone.utc).timestamp()*1000)
    start=int(datetime.datetime(2026,12,1,14,30,tzinfo=datetime.timezone.utc).timestamp()*1000)
    minute=60000; close=start+70*minute; day=86400000
    def packed(obj):return json.dumps(obj,separators=(',',':')).encode()
    def sha(b):return hashlib.sha256(b).hexdigest()
    entries=[]
    # One full synthetic calendar year of weekdays. No exchange calendar assumptions.
    weekdays=[i for i in range(365) if (datetime.date(2025,1,1)+datetime.timedelta(days=i)).weekday()<5]
    year_start=int(datetime.datetime(2025,1,1,14,30,tzinfo=datetime.timezone.utc).timestamp()*1000)
    rows=[('DEMO',100,year_start+i*day-start) for i in weekdays]+[('TEST',10,0),('TEST',50,day)]
    for symbol,num,offset in rows:
        op=start+offset;cl=close+offset
        meta=dict(issuerId='fictional.'+symbol,symbol=symbol,exchange='XTEST',currency='USD',openMs=op,closeMs=cl,availableMs=cl+day)
        tape=packed(dict(version=1,sourceId='test.synthetic',**meta,bars=[dict(startMs=op+i*minute,open=num+i,high=num+i+1,low=num+i-1,close=num+i+.5,volume=2) for i in [*range(30),*range(50,70)]],verifiedEmptyMinutes=[op+i*minute for i in range(30,40)]))
        h=sha(tape);(data/(h+'.json')).write_bytes(tape);entries.append(dict(**meta,sha256=h))
    manifest=packed(dict(version=1,sourceId='test.synthetic',sourceLabel='Synthetic fixture only',attribution='No genuine market data in this test',minDelayMs=day,sessions=entries))
    (data/'manifest.json').write_bytes(manifest)
    genuine=bool(os.environ.get('HISTORY_TEST_DIR'))
    source='test.synthetic'
    if genuine:
        data=Path(os.environ['HISTORY_TEST_DIR']).resolve();manifest=(data/'manifest.json').read_bytes()
        entries=json.loads(manifest)['sessions'];source='hf-iex-raw'
    first='AAPL' if genuine else 'DEMO'
    second='MSFT' if genuine else 'TEST'
    db=tmp+'/fixture.sqlite'
    env=dict(PATH=os.environ['PATH'],PORT='0',CHARAKK_DB=db,CHARAKK_SIGNUPS='open',CHARAKK_MARKET_ENABLED='false',CHARAKK_SYNTHETIC_ARENA='paper',CHARAKK_KALARI_V2='on', CHARAKK_HISTORICAL_CHART='on', CHARAKK_HISTORICAL_DISPLAY_APPROVED='yes', CHARAKK_HISTORICAL_SOURCE=source, CHARAKK_HISTORICAL_MANIFEST_SHA256=sha(manifest),CHARAKK_HISTORICAL_DIR=str(data))
    proc=subprocess.Popen(['node','vm/server.mjs'],env=env,stdout=subprocess.PIPE)
    try:
        origin='http://127.0.0.1:'+proc.stdout.readline().decode().split()[-1]
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader'])
        for width in (360,1366):
            context=browser.new_context(viewport={'width':width,'height':844},has_touch=width<500,is_mobile=width<500,accept_downloads=True)
            p=context.new_page()
            p.set_default_timeout(10000)
            errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
            url=origin+'/api/history-reference'
            assert p.request.get(url).status==401
            p.goto(origin+'/')
            p.get_by_role('link',name='Create account').click()
            password=secrets.token_urlsafe()
            p.locator('#username').fill('history'+str(width));p.locator('#password').fill(password);p.locator('form button').click()
            p.locator('.today').wait_for();p.goto(origin+'/#kalari');p.locator('.dayChart').wait_for()
            before=p.request.get(origin+'/api/lab?mode=replay').json()['account']
            kalari=p.request.get(origin+'/api/kalari').json()
            p.get_by_role('button',name='Historical practice').click()

            p.get_by_text('No verified candle revealed yet.').wait_for()
            requests=[]
            p.on('request',lambda req:requests.append((req.method,req.url)) if '/api/' in req.url else None)
            def click(title):p.get_by_role('button',name=title,exact=True).click()
            view=p.get_by_role('region',name='Historical practice')
            drill=p.get_by_role('region',name='Prediction drill')
            def predict():
                click('Reveal next 10 min')
                drill.get_by_role('button',name='Up',exact=True).wait_for()
                from playwright.sync_api import expect
                expect(drill.get_by_role('button',name='Up',exact=True)).to_be_enabled()
                drill.get_by_role('button',name='Up',exact=True).click()
                drill.get_by_label('Confidence before reveal (optional)').select_option('high')
                click('Reveal next 10 min')
                drill.get_by_text('out of 1 scored',exact=False).wait_for()
                drill.get_by_text('Practice recap',exact=True).click()
            assert p.get_by_label('US instrument').input_value()==first
            predict()
            drill.get_by_label('What did you notice? (optional)').fill('PRIVATE PERSONAL REFLECTION')
            if not genuine:
                dates=p.get_by_label('Session date',exact=True)
                active=dates.input_value()
                picker=p.get_by_role('group',name='Find sessions by UTC date')
                query=picker.get_by_role('searchbox')
                random=picker.get_by_role('button',name='Choose random session')
                before_filter=list(requests)
                def options():return dates.locator('option').all_text_contents()
                def capture(label):
                    assert p.evaluate('document.documentElement.scrollWidth')==width
                    if os.getenv('CAPTURES'):
                        picker.screenshot(path=os.environ['CAPTURES']+f'/{label}-{width}.png')
                assert len(options())==261 and '2025-12-31' in options()[0]
                query.fill('2025-02')
                assert len(options())==21 and 'Outside filter' in options()[0]
                query.fill('2025-02-29')
                assert random.is_disabled() and 'Enter a year' in picker.inner_text()
                query.fill('2025-02-09')
                assert random.is_disabled() and 'No matching sessions' in picker.inner_text()
                query.fill('2025-02-10')
                assert len(options())==2 and '2025-02-10' in options()[1]
                assert picker.get_by_role('button',name='Open 2025-02-10').is_enabled()
                capture('exact')
                click('Date range')
                start_day=picker.get_by_label('From (UTC)')
                end_day=picker.get_by_label('Through (UTC)')
                start_day.fill('2025-02-07');end_day.fill('2025-02-06')
                assert random.is_disabled() and 'on or before' in picker.inner_text()
                end_day.fill('2025-02-10')
                assert [x[:10] for x in options()]==['2025-12-31','2025-02-10','2025-02-07']
                capture('range')
                click('Clear dates')
                assert len(options())==261 and dates.input_value()==active
                assert drill.get_by_label('What did you notice? (optional)').input_value()=='PRIVATE PERSONAL REFLECTION'
                assert drill.get_by_text('out of 1 scored',exact=False).count()
                assert requests==before_filter
            before_save=list(requests)
            click('Keep run for comparison')
            click('View comparison')
            assert p.evaluate('document.activeElement?.textContent')=='Compare practice runs (1)'
            table=view.get_by_role('table',name='Practice run comparison')
            assert table.get_by_role('row').count()==2
            assert first in table.inner_text() and 'Manual' in table.inner_text()
            assert 'PRIVATE PERSONAL REFLECTION' not in table.inner_text()
            click('Update comparison run')
            assert table.get_by_role('row').count()==2
            assert requests==before_save,requests[len(before_save):]
            # Update first run after another admitted attempt without creating another snapshot.
            drill.get_by_role('button',name='Down',exact=True).click()
            click('Reveal next 10 min');drill.get_by_text('out of 2 scored',exact=False).wait_for()
            click('Update comparison run')
            assert table.get_by_role('row').count()==2 and '/ 2' in table.inner_text()
            # Restart; previous explicitly kept run survives with no score in new run.
            click('Restart');p.get_by_text('No verified candle revealed yet.').wait_for()
            assert table.get_by_role('row').count()==2
            if not genuine:
                start_day.fill('2025-02-07');end_day.fill('2025-02-10')
                prior=len(requests)
                dates.select_option(index=1)
                p.get_by_text('No verified candle revealed yet.').wait_for()
                assert requests[prior:]==[('GET',url+'?sha='+dates.input_value()+'&steps=0')]
                assert '2025-02-10' in dates.locator('option:checked').inner_text()
                prior=len(requests)
                click('Choose random session')
                p.get_by_text('No verified candle revealed yet.').wait_for()
                assert '2025-02-07' in dates.locator('option:checked').inner_text()
                assert requests[prior:]==[('GET',url+'?sha='+dates.input_value()+'&steps=0')]
                end_day.fill('2025-02-07')
                assert random.is_disabled() and table.get_by_role('row').count()==2
                click('Find date')
                query.fill('2025-03-03')
                prior=len(requests)
                click('Open 2025-03-03')
                p.get_by_text('No verified candle revealed yet.').wait_for()
                assert requests[prior:]==[('GET',url+'?sha='+dates.input_value()+'&steps=0')]
                assert '2025-03-03' in dates.locator('option:checked').inner_text()
                print('PASS',width,'261 synthetic sessions, exact/month/range, no filter reads, explicit step zero only, preserved score, note and comparison')
            p.get_by_label('US instrument').select_option(second)
            p.get_by_text('No verified candle revealed yet.').wait_for()
            predict();click('Keep run for comparison')
            view.get_by_text('Compare practice runs (2)',exact=True).wait_for()
            assert table.get_by_role('row').count()==3
            assert first in table.inner_text() and second in table.inner_text()
            before_export=list(requests)
            with p.expect_download() as dl:click('Download comparison')
            content=Path(dl.value.path()).read_text()
            assert dl.value.suggested_filename=='charakk-practice-comparison.txt'
            assert 'Run 1: '+first in content and 'Run 2: '+second in content
            assert 'Confidence before reveal' in content and 'PRIVATE PERSONAL REFLECTION' not in content
            assert 'priorClose' not in content and 'sessionSha' not in content
            if genuine:assert 'Data provided for free by IEX' in content and 'https://www.iex.io/legal/hist-data-terms' in content
            assert requests==before_export,requests[len(before_export):]
            # Removing a row does not change actual current scores or accounts.
            click('Remove comparison run 1')
            assert table.get_by_role('row').count()==2 and first not in table.inner_text()
            # Blind run cannot be stored until identity is explicitly revealed.
            click('Start blind drill');p.get_by_text('Instrument and date hidden · USD',exact=True).wait_for()
            p.get_by_text('No verified candle revealed yet.').wait_for()
            if genuine:
                # A random genuine session can have opening gaps. Reveal until
                # two observed consecutive intervals are completed or skip to another draw.
                for attempt in range(12):
                    click('Reveal next 10 min')
                    p.wait_for_timeout(150)
                    if drill.get_by_role('button',name='Up',exact=True).is_enabled():
                        drill.get_by_role('button',name='Up',exact=True).click()
                        click('Reveal next 10 min');p.wait_for_timeout(250)
                        if drill.get_by_text('Practice recap',exact=True).count():break
                drill.get_by_text('Practice recap',exact=True).click()
            else:
                assert picker.count()==0 and dates.count()==0
                predict()
                assert picker.count()==0 and '2025-02-07' not in drill.inner_text()
            assert drill.get_by_role('button',name='Keep run for comparison').is_disabled()
            click('Reveal instrument and date')
            drill.get_by_role('button',name='Keep run for comparison').click(trial=True)
            click('Keep run for comparison')
            assert 'Blind' in table.inner_text()
            click('Clear comparison runs');view.get_by_text('Compare practice runs (0)',exact=True).wait_for()
            assert table.count()==0
            click('Keep run for comparison');view.get_by_text('Compare practice runs (1)',exact=True).wait_for()
            assert p.evaluate('document.documentElement.scrollWidth')==width
            if not genuine:
                from playwright.sync_api import expect
                click('New blind drill')
                p.get_by_text('No verified candle revealed yet.').wait_for()
                objective=view.get_by_label('Practice objective')
                assert objective.input_value()=='trend'
                start_requests=len(requests)
                objective.select_option('volume')
                assert view.get_by_label('Show observed volume').is_checked()
                assert len(requests)==start_requests
                rows=view.get_by_role('table',name='Revealed historical intervals').get_by_role('row')
                note=drill.get_by_label('What did you notice? (optional)')
                def advance(n):
                    click('Reveal next 10 min')
                    expect(rows).to_have_count(n+1)
                advance(1)
                assert objective.count()==0 and note.count()==0
                advance(2)
                click('Similar')
                assert note.count()==0
                advance(3)
                note.fill('Private volume observation')
                assert 'Interval 2 · Similar' in drill.inner_text()
                assert drill.get_by_text('Practice recap',exact=True).count()==0
                assert 'Instrument and date hidden' in view.inner_text()
                assert p.evaluate('document.documentElement.scrollWidth')==width
                guided=view.get_by_role('region',name='Guided observation')
                if os.getenv('CAPTURES'):
                    guided.screenshot(path=os.environ['CAPTURES']+f'/observation-{width}.png')
                reads=requests[start_requests:]
                assert reads==[('POST',origin+'/api/history-blind')]*3
                click('Back');expect(rows).to_have_count(3)
                assert note.count()==0
                click('Back');expect(rows).to_have_count(2)
                assert 'Interval 2 · Similar' not in drill.inner_text()
                advance(2);advance(3)
                assert note.input_value()=='Private volume observation'
                academy_before=p.request.get(origin+'/api/academy').json()
                def save():
                    assert view.get_by_role('button',name='Save observation').count()==0
                    prior=len(requests)
                    click('Reveal instrument and date')
                    click('Save observation')
                    drill.get_by_text('Saved to your practice notebook.',exact=True).wait_for()
                    assert requests[prior:]==[('POST',origin+'/api/history-blind'),('POST',origin+'/api/academy/notebook')]
                save()
                click('Restart')
                p.get_by_text('No verified candle revealed yet.').wait_for()
                assert 'Instrument and date hidden' in view.inner_text() and note.count()==0
                objective.select_option('volatility')
                assert not view.get_by_label('Show observed volume').is_checked()
                for n in (1,2,3):advance(n)
                click('Wider')
                for n in (4,5):
                    advance(n)
                    assert note.count()==0
                advance(6)
                assert note.input_value()==''
                note.fill('Private volatility observation')
                advance(7)
                assert note.input_value()=='Private volatility observation'
                save()
                click('New blind drill')
                p.get_by_text('No verified candle revealed yet.').wait_for()
                assert objective.input_value()=='trend' and note.count()==0
                advance(1);advance(2);click('Ranging');advance(3)
                assert note.input_value()=='' and 'Interval 2 · Ranging' in drill.inner_text()
                assert not any('Private' in u for _,u in requests)
                print('PASS',width,'three blind objectives, no prediction required, observed-only review, rewind, reset and new drill')
            assert p.request.get(origin+'/api/lab?mode=replay').json()['account']==before
            assert p.request.get(origin+'/api/kalari').json()==kalari
            p.get_by_role('link',name='Me',exact=True).click();p.get_by_role('heading',name='How you trade').wait_for()
            p.get_by_role('link',name='Play',exact=True).click();view.get_by_text('Compare practice runs (0)',exact=True).wait_for()
            p.reload();p.locator('.dayChart').wait_for()
            click('Historical practice');view.get_by_text('Compare practice runs (0)',exact=True).wait_for()
            if not genuine:
                p.get_by_text('No verified candle revealed yet.').wait_for()
                book=view.get_by_role('region',name='Private practice notebook')
                def history_reads():return [r for r in requests if url in r[1]]
                prior=history_reads()
                click('Practice notebook')
                expect(book.get_by_role('article')).to_have_count(2)
                assert 'Volatility · Wider' in book.inner_text() and 'Volume · Similar' in book.inner_text()
                assert 'Private volume observation' in book.inner_text() and 'Private volatility observation' in book.inner_text()
                assert book.locator('time').count()==2 and book.get_by_role('link').count()==0
                assert p.evaluate('document.documentElement.scrollWidth')==width
                if os.getenv('CAPTURES'):book.screenshot(path=os.environ['CAPTURES']+f'/book-{width}.png')
                click('Remove observation 1');click('Cancel')
                assert book.get_by_role('article').count()==2
                click('Remove observation 1');click('Confirm removal')
                expect(book.get_by_role('article')).to_have_count(1)
                assert history_reads()==prior and 'Private volatility observation' not in book.inner_text()
                assert p.request.get(origin+'/api/academy').json()==academy_before
                assert p.request.get(origin+'/api/lab?mode=replay').json()['account']==before
                assert p.request.get(origin+'/api/kalari').json()==kalari
                click('Close notebook')
                # A new login in another tab must not swap notebooks under this page.
                other=p.context.new_page()
                other.goto(origin+'/#kalari');other.locator('.dayChart').wait_for()
                def signout(page):
                    page.goto(origin+'/#me');page.locator('form[action="/logout"]').evaluate('form => form.requestSubmit()')
                    page.wait_for_url(origin+'/login')
                signout(other)
                assert p.request.post(origin+'/api/academy/notebook',headers={'Origin':origin},data={'action':'notebook-list'}).status==401
                other.get_by_role('link',name='Create account').click()
                other.locator('#username').fill('reader'+str(width));other.locator('#password').fill(secrets.token_urlsafe())
                other.locator('form button').click();other.locator('.today').wait_for();other.goto(origin+'/#kalari');other.locator('.dayChart').wait_for()
                click('Practice notebook')
                book.get_by_text('Reopen practice in your current session.').wait_for()
                assert book.get_by_role('article').count()==0
                other.get_by_role('button',name='Historical practice').click()
                other.get_by_role('button',name='Practice notebook').click()
                other.get_by_text('No saved observations yet.',exact=False).wait_for()
                assert 'Private volume observation' not in other.locator('body').inner_text()
                signout(other);other.close()
                p.goto(origin+'/login')
                p.locator('#username').fill('history'+str(width));p.locator('#password').fill(password)
                p.locator('form button').click();p.locator('.today').wait_for();p.goto(origin+'/#kalari');p.locator('.dayChart').wait_for()
                click('Historical practice');click('Practice notebook')
                expect(book.get_by_role('article')).to_have_count(1)
                assert 'Private volume observation' in book.inner_text()
                print('PASS',width,'private save, reset, session change, reload, cancel/remove, sign-out, stale tab and account isolation, unchanged Academy view and trading books')
            assert not errors,errors
            context.close();print('PASS',width,'genuine' if genuine else 'synthetic','distinct runs, update without duplicate, restart and session switch, explicit blind reveal, comparison export no extra reads or prices/notes, removal/clear/reload, account unchanged')
        browser.close()
    finally:proc.terminate();proc.wait()
