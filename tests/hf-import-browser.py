"""Actual private loopback browser acceptance; only synthetic fixture prices."""
import os, secrets, subprocess, tempfile, json, hashlib, datetime, sqlite3
from pathlib import Path
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    path=Path(tmp); data=path/'reference'; input_dir=path/'input'; input_dir.mkdir()
    import importlib.util
    spec=importlib.util.spec_from_file_location('hf_import',Path('ops/import-hf-reference.py'))
    loader=importlib.util.module_from_spec(spec);spec.loader.exec_module(loader)
    now=int(datetime.datetime.now(datetime.timezone.utc).timestamp()*1000)
    def packed(obj):return json.dumps(obj,separators=(',',':')).encode()
    def sha(b):return hashlib.sha256(b).hexdigest()
    plan=dict(version=2,acquiredAt='2026-12-20T12:00:00Z',
              calendar=json.loads(Path('ops/calendars/iex-2026.json').read_text()), symbols=[])
    # Synthetic observations bracketing the documented open-session holes.
    missing=['2026-05-04','2026-11-25','2026-11-27','2026-11-30','2026-12-10']
    for symbol,price_series in [('AAA',[('2026-12-01',100)]),('BAC',[('2026-05-01',10),('2026-05-05',50),('2026-11-24',60),('2026-12-01',70),('2026-12-09',80),('2026-12-11',90)])]:
        lines=['datetime,Date,Time,Open,High,Low,Close,Volume,source']
        for date,price in price_series:
            yy,mm,dd=date.split('-')
            for i in range(10):
                lines.append(f'{date} 09:{30+i}:00,{mm}/{dd}/{yy},09{30+i},{price+i},{price+i+1},{price+i-1},{price+i+.5},2,iex')
        raw=('\n'.join(lines)+'\n').encode()
        name=symbol+'_raw.csv';(input_dir/name).write_bytes(raw)
        plan['symbols'].append(dict(acquiredAt=plan['acquiredAt'],basis=loader.BASIS,symbol=symbol,issuerId='fixture.'+symbol,identityEvidence='https://example.test/fixture',file=name,sha256=sha(raw)))
    result=loader.bundle(plan,input_dir,data,now)
    assert result['sessions']==7
    # Deliberately label synthetic data before displaying it in the private test.
    m=json.loads((data/'manifest.json').read_bytes());m['sourceLabel']='Synthetic RAW fixture only (not market data)'
    manifest=packed(m);(data/'manifest.json').write_bytes(manifest);entries=m['sessions']
    assert len(entries)==7
    db=tmp+'/fixture.sqlite'
    env=dict(PATH=os.environ['PATH'],PORT='0',CHARAKK_DB=db,CHARAKK_SIGNUPS='open',CHARAKK_MARKET_ENABLED='false',CHARAKK_SYNTHETIC_ARENA='paper',CHARAKK_KALARI_V2='on', CHARAKK_HISTORICAL_CHART='on', CHARAKK_HISTORICAL_DISPLAY_APPROVED='yes', CHARAKK_HISTORICAL_SOURCE='hf-iex-raw', CHARAKK_HISTORICAL_MANIFEST_SHA256=sha(manifest),CHARAKK_HISTORICAL_DIR=str(data))
    proc=subprocess.Popen(['node','vm/server.mjs'],env=env,stdout=subprocess.PIPE)
    try:
        origin='http://127.0.0.1:'+proc.stdout.readline().decode().split()[-1]
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader'])
        for width in (360,1366):
            p=browser.new_page(viewport={'width':width,'height':844},has_touch=width<500,is_mobile=width<500)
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
            p.get_by_role('button',name='Historical practice').click()
            p.get_by_text('0 of 39 intervals revealed').wait_for()
            p.get_by_role('link',name='IEX Historical Data Terms of Use').wait_for()
            assert p.get_by_role('link',name='IEX Historical Data Terms of Use').get_attribute('href')=='https://www.iex.io/legal/hist-data-terms'
            p.get_by_text('No verified candle revealed yet.').wait_for()
            assert p.request.get(url+'?sha='+entries[0]['sha256']+'&steps=0').json()['windows']==[]
            assert p.request.get(url+'?sha='+entries[0]['sha256']+'&steps=40').status==503
            assert p.request.get(url,headers={'Sec-Fetch-Site':'cross-site'}).status==403
            assert p.request.post(url,headers={'Origin':origin},data={'price':1}).status==405
            assert not p.get_by_role('button',name='Paper buy',exact=True).count()
            def click(label):p.get_by_role('button',name=label,exact=True).click()
            click('Reveal next 10 min');p.get_by_text('100.00',exact=True).wait_for()
            assert p.get_by_role('table',name='Revealed historical intervals').get_by_role('row').count()==2
            click('Reveal next 10 min');p.get_by_role('cell',name='Unknown',exact=True).wait_for()
            click('Reveal next 10 min');p.get_by_text('3 of 39 intervals revealed').wait_for()
            assert p.evaluate('document.documentElement.scrollWidth')==width
            if os.getenv('CAPTURES'):p.screenshot(path=os.environ['CAPTURES']+'/historical-'+str(width)+'.png',full_page=True)
            click('Restart');p.get_by_text('No verified candle revealed yet.').wait_for()
            assert not p.get_by_text('100.00',exact=True).count()
            p.get_by_label('US instrument').select_option('BAC')
            p.get_by_label('Session date').wait_for()
            p.get_by_label('Session date').select_option(entries[1]['sha256'])
            query=p.get_by_role('searchbox',name='Year, month or day (UTC)')
            for day in missing:
                query.fill(day)
                p.get_by_text('No matching sessions. Current session kept.').wait_for()
                assert p.get_by_role('button',name='Choose random session').is_disabled()
                assert p.get_by_label('Session date').input_value()==entries[1]['sha256']
            click('Clear dates')
            click('Reveal next 10 min');p.get_by_text('10.00',exact=True).wait_for()
            p.get_by_label('Session date').select_option(entries[2]['sha256'])
            p.get_by_text('No verified candle revealed yet.').wait_for()
            assert not p.get_by_text('10.00',exact=True).count()
            click('Reveal next 10 min');p.get_by_text('50.00',exact=True).wait_for()
            assert p.request.get(origin+'/api/lab?mode=replay').json()['account']==before
            assert p.request.get(origin+'/api/kalari').json()==kalari
            p.get_by_role('link',name='Me',exact=True).click();p.get_by_role('heading',name='How you trade').wait_for()
            assert not errors,errors
            p.close();print('PASS',width,'authentication, no future prices, gaps, source switch, unchanged books')
        browser.close()
    finally:proc.terminate();proc.wait()
