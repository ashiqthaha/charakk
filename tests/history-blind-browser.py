"""Actual private loopback blind drill; genuine HF/IEX historical data with synthetic users."""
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
            p.locator('.kalari .plot').wait_for()
            before=p.request.get(origin+'/api/lab?mode=replay').json()['account']
            kalari=p.request.get(origin+'/api/kalari').json()
            from urllib.parse import urlsplit,parse_qs
            calls=[];fault={'blind':False,'wrong':False}
            def observe(route):
                query=parse_qs(urlsplit(route.request.url).query)
                calls.append(query)
                if fault['blind'] and query.get('symbol')!=['AAPL'] and 'symbol' in query:
                    fault['blind']=False
                    return route.fulfill(status=503,json={'error':'fixture interrupted blind dates'})
                if fault['wrong'] and query.get('symbol')!=['AAPL'] and 'symbol' in query:
                    fault['wrong']=False
                    response=route.fetch();body=response.json()
                    body['sessions'][0]['symbol']='WRONG'
                    return route.fulfill(response=response,json=body)
                return route.continue_()
            p.route('**/api/history-reference*',observe)
            p.get_by_role('button',name='Historical practice').click()
            p.get_by_text('No verified candle revealed yet.').wait_for()
            assert p.get_by_label('US instrument').input_value()=='AAPL'
            # Assign deterministic choices only after login, not modifying tape data.
            p.evaluate('Math.random=()=>0.5')
            fault['blind']=True
            click=lambda label:p.get_by_role('button',name=label,exact=True).click()
            start=len(calls)
            click('Start blind drill')
            p.get_by_role('button',name='Retry blind session').wait_for()
            failed_symbol=[q['symbol'][0] for q in calls[start:] if 'symbol' in q][-1]
            assert failed_symbol!='AAPL'
            fault['wrong']=True
            click('Retry blind session')
            p.get_by_role('button',name='Retry blind session').wait_for()
            assert not [q for q in calls[start:] if 'sha' in q]
            click('Retry blind session')
            p.get_by_text('Instrument and date hidden · USD',exact=True).wait_for()
            p.get_by_text('No verified candle revealed yet.').wait_for()
            assert p.get_by_label('US instrument').count()==0
            assert p.get_by_label('Session date').count()==0
            assert p.get_by_label('Find instrument').count()==0
            qs=[q for q in calls[start:] if 'sha' in q]
            assert len(qs)==1 and qs[0]['steps']==['0'],qs
            pin=qs[0]['sha'][0]
            selected=next(row for row in entries if row['sha256']==pin)
            assert selected['symbol']==failed_symbol
            drill=p.get_by_role('region',name='Prediction drill')
            max_steps=(selected['closeMs']-selected['openMs']+599999)//600000
            up=drill.get_by_role('button',name='Up',exact=True)
            for i in range(1,min(max_steps,38)):
                click('Reveal next 10 min')
                expect(p.get_by_role('table',name='Revealed historical intervals').get_by_role('row')).to_have_count(i+1)
                if up.is_enabled():break
            else:raise AssertionError('No observed prediction baseline')
            up.click();click('Reveal next 10 min')
            expect(drill.get_by_text('Practice recap',exact=True)).to_be_visible()
            drill.get_by_text('Practice recap',exact=True).click()
            note=drill.get_by_label('What did you notice? (optional)')
            note.fill('Keep this blind drill reflection.')
            assert drill.get_by_role('button',name='Download practice recap').is_disabled()
            assert drill.get_by_text('Reveal the instrument and date before exporting this recap.').is_visible()
            before_reveal=len(calls)
            click('Reveal instrument and date')
            day=datetime.datetime.fromtimestamp(selected['openMs']/1000,datetime.timezone.utc).date().isoformat()
            p.get_by_text(selected['symbol']+' · '+day+' · '+selected['exchange']+' · USD',exact=True).wait_for()
            assert len(calls)==before_reveal
            assert note.input_value()=='Keep this blind drill reflection.'
            assert not drill.get_by_role('button',name='Download practice recap').is_disabled()
            with p.expect_download() as downloaded:
                click('Download practice recap')
            assert downloaded.value.suggested_filename=='charakk-'+selected['symbol']+'-'+day+'-recap.txt'
            assert 'Keep this blind drill reflection.' in Path(downloaded.value.path()).read_text()
            assert all(q['sha']==[pin] and int(q['steps'][0])<=i+1 for q in calls[start:] if 'sha' in q)
            start=len(calls)
            click('New blind drill')
            p.get_by_text('Instrument and date hidden · USD',exact=True).wait_for()
            p.get_by_text('No verified candle revealed yet.').wait_for()
            symbol2=[q['symbol'][0] for q in calls[start:] if 'symbol' in q][-1]
            assert symbol2!=selected['symbol']
            assert p.get_by_text('0 correct out of 0 scored · 0 unscored',exact=True).count()==1
            assert drill.get_by_text('Practice recap',exact=True).count()==0
            assert all(q['steps']==['0'] for q in calls[start:] if 'sha' in q)
            assert p.evaluate('document.documentElement.scrollWidth')==width
            click('Choose instrument')
            p.get_by_label('US instrument').wait_for()
            assert p.get_by_label('US instrument').input_value()=='AAPL'
            p.get_by_label('Session date').wait_for(state='visible')
            p.get_by_text('No verified candle revealed yet.').wait_for()
            assert p.request.get(origin+'/api/lab?mode=replay').json()['account']==before
            assert p.request.get(origin+'/api/kalari').json()==kalari
            assert not errors,errors
            p.close();print('PASS',width,'real private archive: blind date retry, hidden identity, exact step-only prediction, explicit reveal/export, new drill and manual return, unchanged accounts')
        browser.close()
    finally:proc.terminate();proc.wait()
