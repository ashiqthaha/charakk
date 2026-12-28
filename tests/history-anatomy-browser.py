"""Actual candle anatomy practice with genuine private archive and synthetic users."""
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
            p.get_by_text('Inspect candle anatomy',exact=True).click()
            expect(p.get_by_text('No observed candle to inspect yet.',exact=True)).to_be_visible()
            selector=p.get_by_label('Candle to inspect');assert not selector.is_enabled()
            anatomy=p.get_by_role('region',name='Selected candle anatomy')
            table=p.get_by_role('table',name='Revealed historical intervals')
            drill=p.get_by_role('region',name='Prediction drill')
            up=drill.get_by_role('button',name='Up',exact=True)
            attempts=0
            for i in range(1,20):
                if up.is_enabled() and not attempts:up.click();attempts=1
                click('Reveal next 10 min');expect(table.get_by_role('row')).to_have_count(i+1)
                observed=[(n+1,w) for n,w in enumerate(views[i]['windows']) if w['coverage']=='traded']
                if attempts and len(observed)>=3:break
            assert attempts and len(observed)>=3
            before_inspect=len(calls);assert selector.input_value()=='0'
            step1,w1=observed[0];step2,w2=observed[-1]
            expect(anatomy.get_by_text('Interval '+str(step2),exact=False)).to_be_visible()
            selector.select_option(str(step1));expect(anatomy.get_by_text('Interval '+str(step1),exact=False)).to_be_visible()
            def check_geometry(w):
                c=w['candle'];o,h,l,cl=[round(float(f"{c[k]:.2f}")*100) for k in ['open','high','low','close']]
                r=h-l;parts={'Full range':r,'Upper wick':h-max(o,cl),'Body':abs(o-cl),'Lower wick':min(o,cl)-l}
                m=anatomy.get_by_role('table',name='Candle measurements')
                for label,num in parts.items():
                    row=m.get_by_role('row').filter(has_text=label)
                    expect(row.get_by_text('$'+f'{num/100:.2f}',exact=True)).to_be_visible()
                    expect(row.get_by_role('cell').last).to_have_text(('100%' if label=='Full range' else f'{num/r*100:.1f}%') if r else '—')
            check_geometry(w1)
            selector.select_option(str(step2));check_geometry(w2)
            assert len(calls)==before_inspect
            score=drill.get_by_text('scored ·',exact=False).first.inner_text();p.get_by_label('Chart clock').select_option('UTC');check_geometry(w2);assert len(calls)==before_inspect
            for j in range(i,step2-1,-1):
                click('Back');expect(table.get_by_role('row')).to_have_count(j)
            expect(anatomy).not_to_be_visible();expect(p.get_by_text('Selected candle is not currently revealed.',exact=False)).to_be_visible()
            assert selector.input_value()==str(step2)
            click('Reveal next 10 min');expect(table.get_by_role('row')).to_have_count(step2+1);check_geometry(w2)
            assert drill.get_by_text('scored ·',exact=False).first.inner_text()==score
            click('Restart');p.get_by_text('No verified candle revealed yet.').wait_for();expect(p.get_by_text('No observed candle to inspect yet.',exact=True)).to_be_visible();assert selector.input_value()=='0'
            assert all(int(q['steps'][0])<=i for q in calls if 'steps' in q)
            assert p.evaluate('document.documentElement.scrollWidth')==width
            assert p.request.get(origin+'/api/lab?mode=replay').json()['account']==before
            assert p.request.get(origin+'/api/kalari').json()==kalari
            assert not errors,errors
            p.close();print('PASS',width,'candle anatomy equals genuine observed geometry, rewinding hides data, reveal restores, restart clears, no extra requests or changes to account')
        browser.close()
    finally:proc.terminate();proc.wait()
