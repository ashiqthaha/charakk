import os, secrets, subprocess, tempfile, json, hashlib, datetime, sqlite3, uuid
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    path=Path(tmp); data=path/'reference'; data.mkdir()
    start=int(datetime.datetime(2025,12,1,14,30,tzinfo=datetime.timezone.utc).timestamp()*1000)
    minute=60000; close=start+70*minute; day=86400000
    def packed(obj):return json.dumps(obj,separators=(',',':')).encode()
    def sha(b):return hashlib.sha256(b).hexdigest()
    entries=[]
    for symbol,num,offset in [("DEMO",100,0),("DEMO",100,day),("TEST",20,0)]:
        op=start+offset;cl=close+offset
        meta=dict(issuerId='fictional.'+symbol,symbol=symbol,exchange='XTEST',currency='USD',openMs=op,closeMs=cl,availableMs=cl+day)
        tape=packed(dict(version=1,sourceId='test.synthetic',**meta,bars=[dict(startMs=op+i*minute,open=num+i,high=num+i+1,low=num+i-1,close=num+i+.5,volume=2) for i in [*range(30),*range(50,70)]],verifiedEmptyMinutes=[op+i*minute for i in range(30,40)]))
        h=sha(tape);(data/(h+'.json')).write_bytes(tape);entries.append(dict(**meta,sha256=h))
    manifest=packed(dict(version=1,sourceId='test.synthetic',sourceLabel='Synthetic fixture only',attribution='No genuine market data in this test',minDelayMs=day,sessions=entries))
    (data/'manifest.json').write_bytes(manifest)
    source='test.synthetic'
    db=tmp+'/fixture.sqlite'
    env=dict(PATH=os.environ['PATH'],PORT='0',CHARAKK_DB=db,CHARAKK_SIGNUPS='open',CHARAKK_MARKET_ENABLED='false',CHARAKK_SYNTHETIC_ARENA='paper',CHARAKK_KALARI_V2='on', CHARAKK_HISTORICAL_CHART='on', CHARAKK_HISTORICAL_EXERCISE_APPROVED='yes', CHARAKK_HISTORICAL_DISPLAY_APPROVED='yes', CHARAKK_HISTORICAL_SOURCE=source, CHARAKK_HISTORICAL_MANIFEST_SHA256=sha(manifest),CHARAKK_HISTORICAL_DIR=str(data))
    proc=subprocess.Popen(['node','vm/server.mjs'],env=env,stdout=subprocess.PIPE)
    try:
        origin='http://127.0.0.1:'+proc.stdout.readline().decode().split()[-1]
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader'])
        for width in (360,1366):
            context=browser.new_context(viewport={'width':width,'height':844},has_touch=width<500,is_mobile=width<500,accept_downloads=True)
            p=context.new_page()
            p.set_default_timeout(10000)
            p.goto(origin+'/')
            p.get_by_role('link',name='Create account').click()
            p.locator('#username').fill('wallet'+str(width));p.locator('#password').fill(secrets.token_urlsafe())
            p.locator('form button').click();p.locator('.today').wait_for();p.goto(origin+'/#kalari');p.locator('.dayChart').wait_for()
            def account():return p.request.get(origin+'/api/lab').json()['account']
            q=p.request.get(origin+'/api/lab').json()['quotes'][0]
            qty='1' if width==360 else '2'
            action=dict(kind='buy',symbol=q['symbol'],quoteCents=q['cents'],quantity=qty,id=str(uuid.uuid4()))
            assert p.request.post(origin+'/api/lab',headers={'Origin':origin},data=action).ok
            before=account()
            assert before['positions'][q['symbol']]['units']==int(qty)*1000
            def books():
                with sqlite3.connect(db) as con:
                    return {n:con.execute('SELECT * FROM "'+n+'"').fetchall() for n, in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            def click(name):p.get_by_role('button',name=name,exact=True).click()
            click('Historical practice')
            p.get_by_text('No verified candle revealed yet.').wait_for()
            state=books()
            reads=[]
            p.on('request',lambda req: reads.append((req.method,req.url)) if '/api/' in req.url else None)
            wallet=p.get_by_role('region',name='Historical paper exercise')
            rows=p.get_by_role('table',name='Revealed historical intervals').get_by_role('row')
            def amounts(cash,shares,total):
                expect(wallet.locator('dd')).to_have_text([cash,shares,total])
            def advance(step):
                click('Reveal next 10 min')
                expect(rows).to_have_count(step+1)
            def check_width():
                assert p.evaluate('document.documentElement.scrollWidth')==width
                assert wallet.evaluate('el=>el.scrollWidth<=el.clientWidth')
            shares=wallet.get_by_label('Shares',exact=True)
            click('Try $50 paper exercise')
            amounts('$50.00','0','$50.00')
            assert shares.count()==0 and not reads
            advance(1)
            click('Increase shares')
            expect(shares).to_have_value('0.2')
            shares.press('ArrowDown')
            expect(shares).to_have_value('0.1')
            assert wallet.locator('.stepper').evaluate('el=>el.offsetHeight<80')
            shares.fill('1')
            assert 'Insufficient practice cash' in wallet.inner_text()
            assert wallet.get_by_role('button',name='Review practice buy').is_disabled()
            shares.fill('0.333')
            click('Review practice buy')
            check_width()
            assert '$36.47' in wallet.inner_text()
            click('Cancel');amounts('$50.00','0','$50.00')
            click('Review practice buy');click('Confirm practice buy')
            amounts('$13.53','0.333','$49.99')
            click('Sell');shares.fill('0.334')
            assert 'cannot sell more' in wallet.inner_text()
            shares.fill('0.133');click('Review practice sell')
            advance(2)
            assert 'Confirm practice sell' not in wallet.inner_text()
            click('Sell');shares.fill('0.133');click('Review practice sell')
            assert '$15.89' in wallet.inner_text()
            if os.getenv('CAPTURES'):wallet.screenshot(path=os.environ['CAPTURES']+f'/ticket-{width}.png')
            click('Confirm practice sell')
            amounts('$29.42','0.2','$53.32')
            click('Back');expect(rows).to_have_count(2)
            assert 'Review only' in wallet.inner_text() and shares.count()==0
            assert '$119.50' not in wallet.inner_text() and wallet.locator('dd').count()==0
            advance(2);amounts('$29.42','0.2','$53.32')
            advance(3)
            for step,label in [(4,'No trades'),(5,'Unknown')]:
                advance(step)
                assert label in rows.last.inner_text()
                amounts('$29.42','0.2','Unavailable')
                assert shares.count()==0
            advance(6)
            click('Sell');shares.fill('0.2');click('Review practice sell');click('Confirm practice sell')
            amounts('$61.32','0','$61.32')
            assert wallet.get_by_role('listitem').count()==3
            check_width()
            if os.getenv('CAPTURES'):wallet.screenshot(path=os.environ['CAPTURES']+f'/fills-{width}.png')
            assert [int(u.split('&steps=')[1]) for method,u in reads]==[1,2,1,2,3,4,5,6]
            assert all(method=='GET' and u.startswith(origin+'/api/history-reference?sha=') for method,u in reads)
            click('Restart');p.get_by_text('No verified candle revealed yet.').wait_for()
            click('Try $50 paper exercise');amounts('$50.00','0','$50.00')
            advance(1);click('Play intervals')
            assert 'Pause playback' in wallet.inner_text() and shares.count()==0
            click('Pause playback');click('Review practice buy');click('Confirm practice buy')
            p.get_by_label('Session date',exact=True).select_option(index=1)
            p.get_by_text('No verified candle revealed yet.').wait_for()
            click('Try $50 paper exercise');amounts('$50.00','0','$50.00')
            click('Start blind drill');p.get_by_text('No verified candle revealed yet.').wait_for()
            assert wallet.count()==0 and not p.get_by_text('Try $50 paper exercise').count()
            assert 'Instrument and date hidden' in p.locator('body').inner_text()
            assert all((method=='GET' and '/api/history-reference?' in u) or
                       (method=='POST' and u==origin+'/api/history-blind') for method,u in reads)
            assert books()==state and account()==before
            print('PASS',width,'synthetic closes, fractional cost, oversell, cancel, gap, rewind, playback, reset, blind, no extra reads or database changes')
            context.close()
        browser.close()
    finally:proc.terminate();proc.wait()
