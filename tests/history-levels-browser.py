"""Actual personal reference-level practice with genuine private archive and synthetic users."""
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
            p.get_by_text('Mark reference levels',exact=True).click()
            marker=p.get_by_role('button',name='Mark level',exact=True)
            assert not marker.is_enabled()
            observed=[]
            table=p.get_by_role('table',name='Revealed historical intervals')
            drill=p.get_by_role('region',name='Prediction drill')
            up=drill.get_by_role('button',name='Up',exact=True)
            attempts=0
            for i in range(1,18):
                if up.is_enabled() and not attempts:
                    up.click();attempts=1
                click('Reveal next 10 min')
                expect(table.get_by_role('row')).to_have_count(i+1)
                rows=views[i]['windows']
                observed=[(n+1,w) for n,w in enumerate(rows) if w['coverage']=='traded']
                if attempts and len(observed)>=3:break
            assert attempts and len(observed)>=3
            before_marks=len(calls)
            step1,w1=observed[0];step2,w2=observed[-1]
            levelstep=p.get_by_label('Observed interval',exact=True)
            field=p.get_by_label('Price',exact=True)
            levelstep.select_option(str(step1));field.select_option('close')
            expect(marker).to_be_enabled();marker.click()
            levels=p.get_by_role('list',name='Visible reference levels')
            expect(levels.get_by_text('Close · '+f"{w1['candle']['close']:.2f}"+' · interval '+str(step1),exact=False)).to_be_visible()
            expect(p.get_by_test_id('reference-line-'+str(step1)+':close')).to_be_attached()
            assert not marker.is_enabled()
            # Find a distinct displayed price in the latest observed interval.
            different=next(k for k in ['high','low','open','close'] if f"{w2['candle'][k]:.2f}"!=f"{w1['candle']['close']:.2f}")
            levelstep.select_option(str(step2));field.select_option(different);expect(marker).to_be_enabled();marker.click()
            marker2=p.get_by_test_id('reference-line-'+str(step2)+':'+different)
            expect(marker2).to_be_attached();assert len(calls)==before_marks
            drill.get_by_text('Practice recap',exact=True).click()
            reflection=drill.get_by_label('What did you notice? (optional)');reflection.fill('Compare marked observed price levels.')
            score=drill.get_by_text('scored ·',exact=False).first.inner_text()
            p.get_by_label('Chart clock').select_option('UTC')
            assert len(calls)==before_marks and reflection.input_value()=='Compare marked observed price levels.'
            assert drill.get_by_text('scored ·',exact=False).first.inner_text()==score
            for j in range(i,step2-1,-1):
                click('Back');expect(table.get_by_role('row')).to_have_count(j)
            expect(marker2).not_to_be_attached()
            expect(levels.get_by_text(different.capitalize()+' · '+f"{w2['candle'][different]:.2f}"+' · interval '+str(step2),exact=False)).not_to_be_visible()
            expect(p.get_by_test_id('reference-line-'+str(step1)+':close')).to_be_attached()
            click('Reveal next 10 min');expect(table.get_by_role('row')).to_have_count(step2+1)
            expect(marker2).to_be_attached()
            assert drill.get_by_text('scored ·',exact=False).first.inner_text()==score
            p.get_by_role('button',name='Remove reference level '+str(step2)+':'+different).click()
            expect(marker2).not_to_be_attached()
            p.get_by_role('button',name='Clear all reference levels').click()
            expect(p.get_by_text('No reference levels visible yet.',exact=True)).to_be_visible()
            assert all(int(q['steps'][0])<=i for q in calls if 'steps' in q)
            levelstep.select_option(str(step1));field.select_option('close');marker.click()
            click('Restart');p.get_by_text('No verified candle revealed yet.').wait_for()
            expect(p.get_by_text('No reference levels visible yet.',exact=True)).to_be_visible()
            assert not marker.is_enabled()
            assert p.evaluate('document.documentElement.scrollWidth')==width
            assert p.request.get(origin+'/api/lab?mode=replay').json()['account']==before
            assert p.request.get(origin+'/api/kalari').json()==kalari
            assert not errors,errors
            p.close();print('PASS',width,'reference levels use only genuine observed prices, rewind hides later marks, reveal restores, reset/clear work, no extra requests or changes to account')
        browser.close()
    finally:proc.terminate();proc.wait()
