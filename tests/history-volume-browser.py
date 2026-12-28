"""Actual revealed-volume practice with genuine private archive and synthetic users."""
import os, secrets, subprocess, tempfile, json, hashlib, datetime, sqlite3
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    data=Path(os.environ['HISTORY_TEST_DIR']).resolve()
    manifest=(data/'manifest.json').read_bytes()
    def sha(b):return hashlib.sha256(b).hexdigest()
    entries=json.loads(manifest)['sessions']
    aapl=sorted([e for e in entries if e['symbol']=='AAPL'],key=lambda e:e['openMs'],reverse=True)[0]
    msft=sorted([e for e in entries if e['symbol']=='MSFT'],key=lambda e:e['openMs'],reverse=True)[0]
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
            toggle=p.get_by_label('Show observed volume')
            assert not toggle.is_checked()
            before_toggle=len(calls);toggle.check()
            p.get_by_text('No observed volume revealed yet.',exact=True).wait_for()
            assert len(calls)==before_toggle
            volume=p.get_by_role('region',name='Historical volume')
            assert volume.get_by_text('IEX-only split-adjusted archive; not consolidated market volume.',exact=False).is_visible()
            table=p.get_by_role('table',name='Revealed historical intervals')
            assert table.get_by_role('columnheader',name='Volume').is_visible()
            drill=p.get_by_role('region',name='Prediction drill')
            up=drill.get_by_role('button',name='Up',exact=True)
            attempts=0
            for i in range(1,13):
                if up.is_enabled() and not attempts:
                    up.click();attempts=1
                click('Reveal next 10 min')
                expect(table.get_by_role('row')).to_have_count(i+1)
                rows=views[i]['windows']
                assert len(rows)==i
                actual=p.evaluate("rows=>rows.map(w=>w.coverage==='traded'?new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(w.candle.volume):'—')",rows)
                displayed=[table.get_by_role('row').nth(n+1).get_by_role('cell').nth(4).inner_text() for n in range(i)]
                assert displayed==actual,(len(displayed),i)
                if any(w['coverage']=='traded' for w in rows):
                    expect(volume.get_by_role('img',name='Revealed historical observed volume, with gaps marked.')).to_be_visible()
                if attempts and i>=3:break
            assert attempts and i>=3
            drill.get_by_text('Practice recap',exact=True).wait_for();drill.get_by_text('Practice recap',exact=True).click()
            reflection=drill.get_by_label('What did you notice? (optional)');reflection.fill('Read the volume beside the price.')
            before_toggle=len(calls);score=drill.get_by_text('scored ·',exact=False).first.inner_text()
            toggle.uncheck();assert table.get_by_role('columnheader',name='Volume').count()==0
            toggle.check();expect(table.get_by_role('columnheader',name='Volume')).to_be_visible()
            assert len(calls)==before_toggle and reflection.input_value()=='Read the volume beside the price.'
            assert drill.get_by_text('scored ·',exact=False).first.inner_text()==score
            p.get_by_label('Chart clock').select_option('UTC')
            assert len(calls)==before_toggle
            click('Back');expect(table.get_by_role('row')).to_have_count(i)
            actual=p.evaluate("rows=>rows.map(w=>w.coverage==='traded'?new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(w.candle.volume):'—')",views[i-1]['windows'])
            displayed=[table.get_by_role('row').nth(n+1).get_by_role('cell').nth(4).inner_text() for n in range(i-1)]
            assert displayed==actual
            assert all(int(q['steps'][0])<=i for q in calls if 'steps' in q)
            assert p.evaluate('document.documentElement.scrollWidth')==width
            assert p.request.get(origin+'/api/lab?mode=replay').json()['account']==before
            assert p.request.get(origin+'/api/kalari').json()==kalari
            assert not errors,errors
            p.close();print('PASS',width,'genuine observed volume matches only revealed windows, toggling and clock no request/score/reflection change; backward reveal truncates, accounts unchanged')
        browser.close()
    finally:proc.terminate();proc.wait()
