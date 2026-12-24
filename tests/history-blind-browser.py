"""Synthetic by default. Optional private archive is read-only and never printed."""
import sqlite3, os, json, hashlib, secrets, sys, tempfile, subprocess
from pathlib import Path
from contextlib import contextmanager
from playwright.sync_api import sync_playwright, expect

if not __debug__: raise SystemExit('Assertions required')
def sha(b): return hashlib.sha256(b).hexdigest()
def packed(d): return json.dumps(d,separators=(',',':')).encode()
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    root=Path(tmp);directory=root/'history';directory.mkdir()
    start=1735828200000
    meta=dict(issuerId='fictional.DEMO',symbol='DEMO',exchange='XTEST',currency='USD',
              openMs=start,closeMs=start+1800000,availableMs=start+1800000+86400000)
    tape=packed(dict(version=1,sourceId='hf-iex-raw',**meta,verifiedEmptyMinutes=[],
        bars=[dict(startMs=start+i*60000,open=5,high=6,low=4,close=5,volume=1) for i in range(30)]))
    (directory/(sha(tape)+'.json')).write_bytes(tape)
    older=json.loads(tape)
    for key in ('openMs','closeMs','availableMs'):older[key]-=86400000
    for bar in older['bars']:bar['startMs']-=86400000
    prior=packed(older)
    (directory/(sha(prior)+'.json')).write_bytes(prior)
    manifest=packed(dict(version=1,sourceId='hf-iex-raw',sourceLabel='Synthetic archive & "demo"',
        attribution='Fictional data for testing only.',minDelayMs=86400000,sessions=[dict(**meta,sha256=sha(tape)),dict({k:older[k] for k in meta},sha256=sha(prior))]))
    (directory/'manifest.json').write_bytes(manifest)
    if os.getenv('HISTORY_TEST_DIR'):
        directory=Path(os.environ['HISTORY_TEST_DIR']).resolve()
        manifest=(directory/'manifest.json').read_bytes()
    port='0'
    @contextmanager
    def serve(chart):
        global port
        env=dict(PATH=os.environ['PATH'],PORT=port,CHARAKK_DB=str(root/'fixture.sqlite'),CHARAKK_SIGNUPS='open',
            CHARAKK_MARKET_ENABLED='false',CHARAKK_HISTORICAL_CHART=chart,
            CHARAKK_HISTORICAL_DISPLAY_APPROVED='yes',CHARAKK_HISTORICAL_SOURCE='hf-iex-raw',
            CHARAKK_HISTORICAL_MANIFEST_SHA256=sha(manifest),CHARAKK_HISTORICAL_DIR=str(directory))
        proc=subprocess.Popen(['node','vm/server.mjs'],env=env,stdout=subprocess.PIPE)
        try:
            port=proc.stdout.readline().decode().split()[-1]
            yield 'http://127.0.0.1:'+port
        finally:
            proc.terminate()
            try:proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                # Chromium may leave an idle speculative connection to this disposable child.
                proc.kill();proc.wait()
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    def snapshot():
        with sqlite3.connect(root/'fixture.sqlite') as c:
            return {name:sha(repr(c.execute('SELECT * FROM "'+name+'"').fetchall()).encode())
                    for name, in c.execute("select name from sqlite_master where type='table'")}
    def click(name):p.get_by_role('button',name=name,exact=True).click()
    for width in (360,1366):
        with serve('on') as origin:
            url=origin+'/api/history-blind'
            def signup(prefix):
                c=browser.new_context(viewport={'width':width,'height':844},is_mobile=width==360,has_touch=width==360)
                page=c.new_page();page.set_default_timeout(10000)
                page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
                assert page.request.post(url,data={'action':'draw'},headers={'Origin':origin}).status==401
                page.goto(origin+'/signup')
                page.locator('#username').fill(prefix+str(width))
                page.locator('#password').fill(secrets.token_urlsafe())
                page.locator('form button').click();page.locator('.kalari .plot').wait_for()
                return page
            p=signup('learner');q=signup('reader')
            def post(page,action,token,path=url,**fields):
                return page.request.post(path,data=dict(action=action,token=token,**fields),headers={
                    'Origin':origin,'X-Practice-Notebook':page.locator('#root').get_attribute('data-notebook')})
            state=snapshot()
            requests=[];responses=[]
            p.on('request',lambda req:requests.append(req) if '/api/' in req.url else None)
            p.on('response',lambda r:responses.append(r) if '/api/' in r.url else None)
            def zero():
                p.get_by_text('No verified candle revealed yet.').wait_for()
                p.get_by_text('Instrument and date hidden · USD',exact=True).wait_for()
                assert not p.get_by_text('Keep session for repeat practice').count()
                assert not p.get_by_role('region',name='Historical paper exercise').count()
                assert p.get_by_role('group',name='Historical source and terms').is_visible()
                assert p.evaluate('document.documentElement.scrollWidth')==width
            def step(label,n):
                click(label)
                expect(p.get_by_role('table',name='Revealed historical intervals').get_by_role('row')).to_have_count(n+1)
                assert '+'+str(n*10)+'m' in p.locator('body').inner_text()
            click('Start guided drill');zero()
            assert len(requests)==len(responses)==2
            token=responses[0].json()['token']
            assert requests[0].post_data_json==dict(action='draw')
            assert requests[1].post_data_json==dict(action='view',token=token,steps=0)
            assert not post(q,'reveal',token).ok and not post(q,'view',token,steps=0).ok
            assert not post(p,'view',token,steps=2).ok
            assert not p.request.get(url+'?token=obsolete').ok
            step('Reveal next 10 min',1);step('Reveal next 10 min',2);step('Back',1)
            click('Restart');zero()
            previous=token;token=responses[-2].json()['token']
            assert token!=previous and not post(p,'reveal',previous).ok
            step('Reveal next 10 min',1)
            assert responses[-1].json()['windows']==responses[2].json()['windows']
            assert len(requests)==len(responses)==8
            for req,res in zip(requests,responses):
                assert req.method=='POST' and req.url==url and res.status==200
                assert res.headers['cache-control']=='no-store' and 'x-charakk-manifest' not in res.headers
                body=req.post_data_json;payload=res.json()
                assert set(body)<=set(['token','steps','action'])
                if body['action'] in ('draw','reset'):
                    assert set(payload)=={'kind','token','durationMs','sourceId'}
                    assert len(payload['token'])==43
                else:
                    assert set(payload)=={'kind','steps','maxSteps','windows'}
                    assert len(payload['windows'])==payload['steps']==body['steps']
                    for i,w in enumerate(payload['windows']):
                        assert set(w)=={'startMs','endMs','coverage','candle'}
                        assert w['startMs']==600000*i and w['endMs']<=600000*(i+1)
                        if w['candle'] is not None:
                            assert set(w['candle'])=={'open','high','low','close','volume'}
            records=json.loads(manifest)['sessions']
            for row in records[:2]:
                assert post(p,'keep-session',token,origin+'/api/academy/notebook',
                    sha256=row['sha256'],manifest=sha(manifest),revision=0).status==409
            assert snapshot()==state
            if os.getenv('CAPTURES') and not os.getenv('HISTORY_TEST_DIR'):
                p.get_by_text('Instrument and date hidden · USD',exact=True).evaluate('el=>el.scrollIntoView()')
                p.screenshot(path=os.environ['CAPTURES']+f'/blind-{width}.png')
            click('Reveal instrument and date')
            p.get_by_text('Keep session for repeat practice').wait_for()
            assert requests[-1].post_data_json==dict(action='reveal',token=token)
            identity=responses[-1].json()
            assert set(identity)=={'kind','manifest','identity'} and identity['manifest']==sha(manifest)
            assert identity['identity'] in records and snapshot()==state
            click('New blind drill');zero()
            assert not post(p,'reveal',token).ok
            last=responses[-2].json()['token']
            if not os.getenv('HISTORY_TEST_DIR'):
                (directory/'manifest.json').write_bytes(manifest+b' ')
                assert not post(p,'reveal',last).ok
                (directory/'manifest.json').write_bytes(manifest)
                assert not post(p,'reveal',last).ok
            click('New blind drill');zero()
            last=responses[-2].json()['token']
            p.locator('form[action="/logout"]').evaluate('form=>form.requestSubmit()')
            p.wait_for_url(origin+'/login')
            assert p.request.post(url,data=dict(action='reveal',token=last),headers={'Origin':origin}).status==401
            assert not post(q,'reveal',last).ok
        with serve('off'):
            assert post(q,'draw',None).status==404
            q.reload();q.locator('.kalari .plot').wait_for()
            assert not q.get_by_text('Start guided drill').count()
        p.context.close();q.context.close()
        print('PASS',width,'opaque wire inventory, prefix only, rewind, token rotation, reveal, guest, cross-owner, logout and off')
    browser.close()
