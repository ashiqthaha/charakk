"""Deterministic confidence practice through actual isolated VM, synthetic fixture prices only."""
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
    for symbol,num,offset in [('DEMO',100,0),('TEST',10,0),('TEST',50,day)]:
        op=start+offset;cl=close+offset
        meta=dict(issuerId='fictional.'+symbol,symbol=symbol,exchange='XTEST',currency='USD',openMs=op,closeMs=cl,availableMs=cl+day)
        tape=packed(dict(version=1,sourceId='test.synthetic',**meta,bars=[dict(startMs=op+i*minute,open=num+i,high=num+i+1,low=num+i-1,close=num+i+.5,volume=2) for i in [*range(30),*range(50,70)]],verifiedEmptyMinutes=[op+i*minute for i in range(30,40)]))
        h=sha(tape);(data/(h+'.json')).write_bytes(tape);entries.append(dict(**meta,sha256=h))
    manifest=packed(dict(version=1,sourceId='test.synthetic',sourceLabel='Synthetic fixture only',attribution='No genuine market data in this test',minDelayMs=day,sessions=entries))
    (data/'manifest.json').write_bytes(manifest)
    db=tmp+'/fixture.sqlite'
    env=dict(PATH=os.environ['PATH'],PORT='0',CHARAKK_DB=db,CHARAKK_SIGNUPS='open',CHARAKK_MARKET_ENABLED='false',CHARAKK_SYNTHETIC_ARENA='paper',CHARAKK_KALARI_V2='on', CHARAKK_HISTORICAL_CHART='on', CHARAKK_HISTORICAL_DISPLAY_APPROVED='yes', CHARAKK_HISTORICAL_SOURCE='test.synthetic', CHARAKK_HISTORICAL_MANIFEST_SHA256=sha(manifest),CHARAKK_HISTORICAL_DIR=str(data))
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
            p.get_by_role('button',name='Historical practice').click()
            p.get_by_text('0 of 7 intervals revealed').wait_for()
            p.get_by_text('No verified candle revealed yet.').wait_for()
            assert p.request.get(url+'?sha='+entries[0]['sha256']+'&steps=0').json()['windows']==[]
            assert p.request.get(url+'?sha='+entries[0]['sha256']+'&steps=8').status==503
            assert p.request.get(url,headers={'Sec-Fetch-Site':'cross-site'}).status==403
            assert p.request.post(url,headers={'Origin':origin},data={'price':1}).status==405
            assert not p.get_by_role('button',name='Paper buy',exact=True).count()
            def click(label):p.get_by_role('button',name=label,exact=True).click()
            drill=p.get_by_role('region',name='Prediction drill')
            up=drill.get_by_role('button',name='Up',exact=True)
            down=drill.get_by_role('button',name='Down',exact=True)
            flat=drill.get_by_role('button',name='Unchanged',exact=True)
            confidence=drill.get_by_label('Confidence before reveal (optional)')
            assert up.is_disabled() and confidence.is_disabled()
            click('Reveal next 10 min');p.get_by_text('100.00',exact=True).wait_for()
            assert p.get_by_role('table',name='Revealed historical intervals').get_by_role('row').count()==2
            up.click();assert up.get_attribute('aria-pressed')=='true'
            confidence.select_option('high');down.click();assert confidence.input_value()==''
            up.click();confidence.select_option('low')
            click('Reveal next 10 min');drill.get_by_text('1 correct out of 1 scored · 0 unscored',exact=True).wait_for()
            drill.get_by_text('Correct. Next observed close: Up.',exact=True).wait_for()
            click('Back');p.get_by_text('1 of 7 intervals revealed').wait_for()
            drill.get_by_text('Already revealed.',exact=False).wait_for()
            assert up.is_disabled() and confidence.is_disabled() and confidence.input_value()==''
            click('Reveal next 10 min');p.get_by_text('2 of 7 intervals revealed').wait_for()
            drill.get_by_text('1 correct out of 1 scored · 0 unscored',exact=True).wait_for()
            down.click();confidence.select_option('high');click('Reveal next 10 min')
            drill.get_by_text('1 correct out of 2 scored · 0 unscored',exact=True).wait_for()
            drill.get_by_text('Not quite. Next observed close: Up.',exact=True).wait_for()
            flat.click();confidence.select_option('medium');click('Reveal next 10 min')
            p.get_by_role('cell',name='No trades',exact=True).wait_for()
            drill.get_by_text('1 correct out of 2 scored · 1 unscored',exact=True).wait_for()
            drill.get_by_text('No observed next close; prediction not scored.',exact=True).wait_for()
            assert up.is_disabled()
            click('Reveal next 10 min');p.get_by_role('cell',name='Unknown',exact=True).wait_for();assert up.is_disabled()
            click('Reveal next 10 min');p.get_by_text('6 of 7 intervals revealed').wait_for()
            up.click();assert confidence.input_value()=='';click('Reveal next 10 min')
            drill.get_by_text('2 correct out of 3 scored · 1 unscored',exact=True).wait_for()
            assert up.is_disabled()
            drill.get_by_text('Practice recap',exact=True).click()
            recap=drill.get_by_role('table',name='Prediction recap')
            assert recap.get_by_role('row').count()==4
            assert recap.get_by_role('row').nth(1).inner_text().split()==['Up','2','0','0']
            assert recap.get_by_role('row').nth(2).inner_text().split()==['Down','0','1','0']
            assert recap.get_by_role('row').nth(3).inner_text().split()==['Unchanged','0','0','1']
            calibration=drill.get_by_role('table',name='Confidence recap')
            assert calibration.get_by_role('row').count()==5
            assert [calibration.get_by_role('row').nth(i).inner_text().split() for i in range(1,5)]==[['Low','1','0','0'],['Medium','0','0','1'],['High','0','1','0'],['Not','set','1','0','0']]
            drill.get_by_text('Review predictions (4)',exact=True).click()
            review=drill.get_by_role('table',name='Prediction review')
            for i,label in enumerate(['Low','High','Medium','Not set'],1):
                assert review.get_by_role('row').nth(i).get_by_role('cell',name=label,exact=True).count()==1
            drill.get_by_label('What did you notice? (optional)').fill('Patterns shifted after a gap.')
            with p.expect_download() as receipt:
                drill.get_by_role('button',name='Download practice recap').click()
            file=receipt.value
            assert file.suggested_filename=='charakk-DEMO-2026-12-01-recap.txt'
            text=Path(file.path()).read_text()
            assert '2 correct out of 3 scored; 1 unscored.' in text and 'Patterns shifted after a gap.' in text
            assert 'Synthetic fixture only' in text and '100.00' not in text and 'priorClose' not in text
            assert 'Confidence before reveal' in text and 'Low: 1 correct, 0 incorrect, 0 unscored' in text and 'Medium: 0 correct, 0 incorrect, 1 unscored' in text and 'High: 0 correct, 1 incorrect, 0 unscored' in text
            assert p.evaluate('document.documentElement.scrollWidth')==width
            if os.getenv('CAPTURES'):p.screenshot(path=os.environ['CAPTURES']+'/prediction-'+str(width)+'.png',full_page=True)
            click('Restart');p.get_by_text('No verified candle revealed yet.').wait_for()
            drill.get_by_text('0 correct out of 0 scored · 0 unscored',exact=True).wait_for()
            assert drill.get_by_text('Practice recap',exact=True).count()==0 and confidence.input_value()==''
            p.get_by_label('US instrument').select_option('TEST')
            p.get_by_label('Session date').wait_for()
            p.get_by_label('Session date').select_option(entries[1]['sha256'])
            click('Reveal next 10 min');p.get_by_text('10.00',exact=True).wait_for()
            up.click();click('Reveal next 10 min');drill.get_by_text('1 correct out of 1 scored · 0 unscored',exact=True).wait_for()
            p.get_by_label('Session date').select_option(entries[2]['sha256'])
            p.get_by_text('No verified candle revealed yet.').wait_for()
            drill.get_by_text('0 correct out of 0 scored · 0 unscored',exact=True).wait_for()
            click('Reveal next 10 min');p.get_by_text('50.00',exact=True).wait_for()
            assert p.request.get(origin+'/api/lab?mode=replay').json()['account']==before
            assert p.request.get(origin+'/api/kalari').json()==kalari
            p.get_by_role('link',name='Me',exact=True).click();p.get_by_role('heading',name='How you trade').wait_for()
            assert not errors,errors
            p.close();print('PASS',width,'confidence captured before reveal, direction change/reset, correct/incorrect/gaps/untagged counts, original labels and recap export, no rescore or account changes')
        browser.close()
    finally:proc.terminate();proc.wait()
