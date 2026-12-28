"""Actual revealed span measurement using a genuine private archive, synthetic users only."""
import os, secrets, subprocess, tempfile, json, hashlib, datetime, sqlite3
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    data=Path(os.environ['HISTORY_TEST_DIR']).resolve()
    manifest=(data/'manifest.json').read_bytes()
    def sha(b):return hashlib.sha256(b).hexdigest()
    entries=json.loads(manifest)['sessions']
    # Pick a session with a real observed/unknown/observed span near the
    # beginning, without writing or exporting any tape data or price.
    chosen=None
    for e in sorted(entries,key=lambda r:r['openMs'],reverse=True)[:2000]:
        tape=json.loads((data/(e['sha256']+'.json')).read_text())
        seen={b['startMs'] for b in tape['bars']};empty=set(tape['verifiedEmptyMinutes']);coverage=[]
        for start in range(tape['openMs'],min(tape['openMs']+18*600000,tape['closeMs']),600000):
            minutes=list(range(start,min(start+600000,tape['closeMs']),60000))
            coverage.append('unknown' if any(k not in seen and k not in empty for k in minutes) else 'traded' if any(k in seen for k in minutes) else 'no-trades')
        matches=[(a+1,b+1) for a in range(len(coverage)) for b in range(a+1,len(coverage)) if coverage[a]=='traded' and coverage[b]=='traded' and 'unknown' in coverage[a:b]]
        if matches:chosen=(e,*matches[0]);break
    assert chosen
    session,a,b=chosen
    db=tmp+'/fixture.sqlite'
    env=dict(PATH=os.environ['PATH'],PORT='0',CHARAKK_DB=db,CHARAKK_SIGNUPS='open',CHARAKK_MARKET_ENABLED='false',CHARAKK_SYNTHETIC_ARENA='paper',CHARAKK_KALARI_V2='on', CHARAKK_HISTORICAL_CHART='on', CHARAKK_HISTORICAL_DISPLAY_APPROVED='yes', CHARAKK_HISTORICAL_SOURCE='hf-iex-raw', CHARAKK_HISTORICAL_MANIFEST_SHA256=sha(manifest),CHARAKK_HISTORICAL_DIR=str(data))
    proc=subprocess.Popen(['node','vm/server.mjs'],env=env,stdout=subprocess.PIPE)
    try:
        origin='http://127.0.0.1:'+proc.stdout.readline().decode().split()[-1]
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader'])
        for width in (360,1366):
            p=browser.new_page(viewport={'width':width,'height':844},has_touch=width<500,is_mobile=width<500,accept_downloads=True)
            p.set_default_timeout(10000)
            errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
            url=origin+'/api/history-reference'
            assert p.request.get(url).status==401
            p.goto(origin+'/')
            p.get_by_role('link',name='Create account').click()
            p.locator('#username').fill('history'+str(width));p.locator('#password').fill(secrets.token_urlsafe());p.locator('form button').click()
            p.locator('.today').wait_for();p.goto(origin+'/#kalari');p.locator('.dayChart').wait_for()
            before=p.request.get(origin+'/api/lab?mode=replay').json()['account']
            kalari=p.request.get(origin+'/api/kalari').json()
            from urllib.parse import urlsplit,parse_qs
            calls=[];views={}
            def trace(route):
                query=parse_qs(urlsplit(route.request.url).query);calls.append(query)
                response=route.fetch()
                if 'steps' in query:
                    views[int(query['steps'][0])]=response.json()
                return route.fulfill(response=response)
            p.route('**/api/history-reference*',trace)
            p.get_by_role('button',name='Historical practice').click()
            p.get_by_text('No verified candle revealed yet.').wait_for()
            click=lambda label:p.get_by_role('button',name=label,exact=True).click()
            p.get_by_label('Find instrument').fill(session['symbol'])
            p.get_by_label('US instrument').select_option(session['symbol'])
            p.get_by_label('Session date').select_option(session['sha256'])
            p.get_by_text('No verified candle revealed yet.').wait_for()
            p.get_by_text('Measure a revealed move',exact=True).click()
            start=p.get_by_label('Start (A)',exact=True);end=p.get_by_label('End (B)',exact=True)
            assert not start.is_enabled() and not end.is_enabled()
            measurement=p.get_by_role('region',name='Revealed move measurement')
            table=p.get_by_role('table',name='Revealed historical intervals')
            drill=p.get_by_role('region',name='Prediction drill')
            up=drill.get_by_role('button',name='Up',exact=True)
            attempts=0
            for i in range(1,b+1):
                if up.is_enabled() and not attempts:up.click();attempts=1
                click('Reveal next 10 min');expect(table.get_by_role('row')).to_have_count(i+1)
            assert attempts
            rows=views[b]['windows']
            assert rows[a-1]['coverage']=='traded' and rows[b-1]['coverage']=='traded'
            assert not any(int(q['steps'][0])>b for q in calls if 'steps' in q)
            before_measure=len(calls)
            start.select_option(str(b));end.select_option(str(a))
            expect(p.get_by_text('Choose A earlier than B.',exact=True)).to_be_visible()
            expect(measurement).not_to_be_visible()
            start.select_option(str(a));end.select_option(str(b))
            # Real observed prices compared only to the exact returned windows.
            def check_measurement():
                expected=p.evaluate("""([rows,a,b])=>{const cent=x=>Math.round(Number(x.toFixed(2))*100);
                 const aa=cent(rows[a-1].candle.close),bb=cent(rows[b-1].candle.close),diff=bb-aa,
                 span=rows.slice(a-1,b),observed=span.filter(w=>w.coverage==='traded');
                 return {change:(diff<0?'−':diff>0?'+':'')+'$'+(Math.abs(diff)/100).toFixed(2),
                  elapsed:(rows[b-1].endMs-rows[a-1].endMs)/60000,
                  range:'$'+((Math.max(...observed.map(w=>cent(w.candle.high)))-Math.min(...observed.map(w=>cent(w.candle.low))))/100).toFixed(2),
                  coverage:observed.length+' observed · '+span.filter(w=>w.coverage==='unknown').length+' unknown · '+span.filter(w=>w.coverage==='no-trades').length+' no trades'} }""",[rows,a,b])
                expect(measurement).to_be_visible()
                expect(p.get_by_test_id('span-change')).to_contain_text(expected['change'])
                expect(p.get_by_test_id('span-elapsed')).to_have_text(str(expected['elapsed'])+' min')
                expect(p.get_by_test_id('span-range')).to_have_text(expected['range'])
                expect(p.get_by_test_id('span-coverage')).to_have_text(expected['coverage'])
                expect(measurement.get_by_text('Missing or no-trade windows are not estimated.',exact=False)).to_be_visible()
                for label in ('A','B'):expect(p.get_by_test_id('span-marker-'+label)).to_be_attached()
            check_measurement()
            for n,row in enumerate(rows,1):
                if row['coverage']!='traded':assert start.locator('option[value="'+str(n)+'"]').count()==0
            assert len(calls)==before_measure
            score=drill.get_by_text('scored ·',exact=False).first.inner_text()
            p.get_by_label('Chart clock').select_option('UTC');check_measurement();assert len(calls)==before_measure
            click('Back');expect(table.get_by_role('row')).to_have_count(b)
            expect(measurement).not_to_be_visible()
            for label in ('A','B'):expect(p.get_by_test_id('span-marker-'+label)).not_to_be_attached()
            expect(p.get_by_text('A selected endpoint is not currently revealed.',exact=False)).to_be_visible()
            assert end.input_value()==str(b)
            click('Reveal next 10 min');expect(table.get_by_role('row')).to_have_count(b+1);check_measurement()
            assert drill.get_by_text('scored ·',exact=False).first.inner_text()==score
            click('Clear measurement');expect(measurement).not_to_be_visible();assert start.input_value()=='0' and end.input_value()=='0'
            start.select_option(str(a));end.select_option(str(b));check_measurement()
            click('Restart');p.get_by_text('No verified candle revealed yet.').wait_for()
            assert start.input_value()=='0' and end.input_value()=='0'
            assert all(int(q['steps'][0])<=b for q in calls if 'steps' in q)
            assert p.evaluate('document.documentElement.scrollWidth')==width
            assert p.request.get(origin+'/api/lab?mode=replay').json()['account']==before
            assert p.request.get(origin+'/api/kalari').json()==kalari
            assert not errors,errors
            p.close();print('PASS',width,'genuine revealed span matches closes/range/time and gap coverage; markers and measurements hide on rewind, restore on reveal, clear/restart; no extra market requests or account/score changes')
        browser.close()
    finally:proc.terminate();proc.wait()
