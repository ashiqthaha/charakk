"""Actual private loopback browser acceptance; genuine HF/IEX historical data with synthetic users."""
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
            calls=[];fault={'catalog':True,'dates':True,'step3':True,'malformed4':True}
            def failOnce(route):
                query=parse_qs(urlsplit(route.request.url).query)
                calls.append(query)
                if not query and fault['catalog']:
                    fault['catalog']=False;return route.fulfill(status=503,json={'error':'fixture interrupted catalog'})
                if query.get('symbol')==['AAPL'] and fault['dates']:
                    fault['dates']=False;return route.fulfill(status=503,json={'error':'fixture interrupted dates'})
                if query.get('sha')==[aapl['sha256']] and query.get('steps')==['3'] and fault['step3']:
                    fault['step3']=False;return route.fulfill(status=503,json={'error':'fixture interrupted interval'})
                if query.get('sha')==[aapl['sha256']] and query.get('steps')==['4'] and fault['malformed4']:
                    fault['malformed4']=False
                    response=route.fetch();body=response.json();body['steps']=5
                    return route.fulfill(response=response,json=body)
                return route.continue_()
            p.route('**/api/history-reference*',failOnce)
            p.get_by_role('button',name='Historical practice').click()
            def click(label):p.get_by_role('button',name=label,exact=True).click()
            click('Retry catalog');p.get_by_text('Available session dates: 2025-12-12 to 2026-12-11.',exact=False).wait_for()
            click('Retry dates')
            p.get_by_text('No verified candle revealed yet.').wait_for()
            assert p.get_by_label('US instrument').input_value()=='AAPL'
            click('Reveal next 10 min');p.get_by_role('table',name='Revealed historical intervals').wait_for()
            assert p.get_by_text('1 of 39 intervals revealed').count()==1
            drill=p.get_by_role('region',name='Prediction drill')
            up=drill.get_by_role('button',name='Up',exact=True)
            confidence=drill.get_by_label('Confidence before reveal (optional)')
            up.click();confidence.select_option('low');click('Reveal next 10 min')
            drill.get_by_text('out of 1 scored',exact=False).wait_for()
            drill.get_by_text('Practice recap',exact=True).click()
            drill.get_by_label('What did you notice? (optional)').fill('Keep this note after a failed request.')
            calibration=drill.get_by_role('table',name='Confidence recap')
            before_confidence=calibration.inner_text()
            up.click();confidence.select_option('high')
            click('Reveal next 10 min');p.get_by_role('button',name='Retry this interval').wait_for()
            assert confidence.input_value()=='' and confidence.is_disabled()
            assert calibration.inner_text()==before_confidence
            assert p.get_by_text('Interval 3 could not be verified',exact=True).count()==1
            assert p.get_by_role('table',name='Revealed historical intervals').count()==0
            assert up.is_disabled()
            drill.get_by_text('out of 1 scored',exact=False).wait_for()
            click('Retry this interval')
            expect(p.get_by_role('table',name='Revealed historical intervals').get_by_role('row')).to_have_count(4)
            assert calibration.inner_text()==before_confidence
            assert drill.get_by_label('What did you notice? (optional)').input_value()=='Keep this note after a failed request.'
            drill.get_by_text('out of 1 scored',exact=False).wait_for()
            click('Reveal next 10 min');p.get_by_role('button',name='Retry this interval').wait_for()
            assert p.get_by_text('Interval 4 could not be verified',exact=True).count()==1
            assert p.get_by_role('table',name='Revealed historical intervals').count()==0
            click('Back');expect(p.get_by_role('table',name='Revealed historical intervals').get_by_role('row')).to_have_count(4)
            # The rejected current step was never revealed. Back allows a new guess
            # only if the last genuine interval actually had an observed close.
            click('Reveal next 10 min');expect(p.get_by_role('table',name='Revealed historical intervals').get_by_role('row')).to_have_count(5)
            assert all(int(q['steps'][0])<=4 for q in calls if 'steps' in q),calls
            drill.get_by_text('out of 1 scored',exact=False).wait_for()
            assert drill.get_by_label('What did you notice? (optional)').input_value()=='Keep this note after a failed request.'
            assert all(not x for x in fault.values()),fault
            assert p.evaluate('document.documentElement.scrollWidth')==width
            assert p.request.get(origin+'/api/lab?mode=replay').json()['account']==before
            assert p.request.get(origin+'/api/kalari').json()==kalari
            p.get_by_role('link',name='Me',exact=True).click();p.get_by_role('heading',name='How you trade').wait_for()
            assert not errors,errors
            p.close();print('PASS',width,'genuine archive: failed tagged prediction not scored, previous confidence and reflection preserved after retry, no future request or account change')
        browser.close()
    finally:proc.terminate();proc.wait()
