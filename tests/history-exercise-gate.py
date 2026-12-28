"""Exercise permission transitions on loopback. Optional extracted da18c99 kit."""
import os, json, hashlib, secrets, sys, tempfile, subprocess
from pathlib import Path
from contextlib import contextmanager
from playwright.sync_api import sync_playwright, expect

if not __debug__: raise SystemExit('Assertions required')
def sha(b): return hashlib.sha256(b).hexdigest()
def packed(d): return json.dumps(d,separators=(',',':')).encode()
prior=None
if len(sys.argv)>1:
    folder=Path(sys.argv[1]).resolve()
    raw=(folder/'runtime-manifest.json').read_bytes()
    assert sha(raw)=='15407dc0980b6683c27201422e033755d0ae9008ebb1a38b3c49a6cc8c52c378'
    prior=folder/'runtime'
    assert not prior.is_symlink() and not any(f.is_symlink() for f in prior.rglob('*'))
    assert {str(f.relative_to(prior)):sha(f.read_bytes()) for f in prior.rglob('*') if f.is_file()}==json.loads(raw)

with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    root=Path(tmp);directory=root/'history';directory.mkdir()
    start=1735828200000
    meta=dict(issuerId='fictional.DEMO',symbol='DEMO',exchange='XTEST',currency='USD',
              openMs=start,closeMs=start+1800000,availableMs=start+1800000+86400000)
    tape=packed(dict(version=1,sourceId='hf-iex-raw',**meta,verifiedEmptyMinutes=[],
        bars=[dict(startMs=start+i*60000,open=5,high=6,low=4,close=5,volume=1) for i in range(30)]))
    (directory/(sha(tape)+'.json')).write_bytes(tape)
    manifest=packed(dict(version=1,sourceId='hf-iex-raw',sourceLabel='Synthetic attribution fixture only',
        attribution='Fictional data for testing only.',minDelayMs=86400000,sessions=[dict(**meta,sha256=sha(tape))]))
    (directory/'manifest.json').write_bytes(manifest)
    port='0'
    @contextmanager
    def serve(exercise=None,chart='on',tree=None):
        global port
        env=dict(PATH=os.environ['PATH'],PORT=port,CHARAKK_DB=str(root/'fixture.sqlite'),CHARAKK_SIGNUPS='open',
            CHARAKK_MARKET_ENABLED='false',CHARAKK_HISTORICAL_CHART=chart,
            CHARAKK_HISTORICAL_DISPLAY_APPROVED='yes',CHARAKK_HISTORICAL_SOURCE='hf-iex-raw',
            CHARAKK_HISTORICAL_MANIFEST_SHA256=sha(manifest),CHARAKK_HISTORICAL_DIR=str(directory))
        if exercise is not None:env['CHARAKK_HISTORICAL_EXERCISE_APPROVED']=exercise
        proc=subprocess.Popen(['node','vm/server.mjs'],env=env,cwd=tree,stdout=subprocess.PIPE)
        try:
            port=proc.stdout.readline().decode().split()[-1]
            yield 'http://127.0.0.1:'+port
        finally:
            proc.terminate()
            try:proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                # Chromium may leave an idle speculative connection to this disposable child.
                proc.kill();proc.wait()
    # The exercise permission cannot stand in for display permission.
    refused=subprocess.run(['node','vm/server.mjs'],env=dict(PATH=os.environ['PATH'],PORT='0',
        CHARAKK_DB=str(root/'refused.sqlite'),CHARAKK_HISTORICAL_CHART='on',
        CHARAKK_HISTORICAL_SOURCE='hf-iex-raw',CHARAKK_HISTORICAL_MANIFEST_SHA256=sha(manifest),
        CHARAKK_HISTORICAL_DIR=str(directory),CHARAKK_HISTORICAL_EXERCISE_APPROVED='yes'),
        capture_output=True,timeout=10)
    assert refused.returncode!=0 and b'Historical reference unavailable' in refused.stderr
    print('PASS exercise approval without display approval fails closed')
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    def click(name):p.get_by_role('button',name=name,exact=True).click()
    def history():
        click('Historical practice')
        p.get_by_text('No verified candle revealed yet.').wait_for()
    def absent():
        assert not wallet.count()
        assert 'Try $50' not in p.locator('body').inner_text()
    def credit():
        notice=p.get_by_role('group',name='Historical source and terms')
        assert 'Data provided for free by IEX. By accessing or using IEX Historical Data, you agree to the IEX Historical Data Terms of Use.' in notice.inner_text()
        assert 'Single exchange' in notice.inner_text() and 'Fictional data' in notice.inner_text()
        assert 'Elkassabgi, A. (2026), HF Data Library, DOI: 10.5281/zenodo.19501604' in notice.inner_text()
        assert notice.locator('a').evaluate_all('a=>a.map(x=>x.href)')==['https://www.iex.io/legal/hist-data-terms','https://doi.org/10.5281/zenodo.19501604','https://hfdatalibrary.com/pages/terms']
        assert p.evaluate('document.documentElement.scrollWidth')==width
        return notice
    for width in (360,1366):
        p=browser.new_page(viewport={'width':width,'height':844},is_mobile=width==360,has_touch=width==360)
        p.set_default_timeout(12000)
        wallet=p.get_by_role('region',name='Historical paper exercise')
        with serve('yes','off') as origin:
            asset=origin+'/assets/exercise-client.js'
            p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
            p.goto(origin+'/signup')
            p.locator('#username').fill('gate'+str(width));p.locator('#password').fill(secrets.token_urlsafe())
            p.locator('form button').click();p.locator('.today').wait_for();p.goto(origin+'/#kalari');p.locator('.dayChart').wait_for()
            assert not p.get_by_role('button',name='Historical practice').count()
            assert p.request.get(asset).status==404
        if prior:
            with serve(tree=prior):
                p.reload();history();expect(wallet).to_be_visible()
                click('Kalari')
        with serve():
            if prior:
                click('Historical practice')
                p.get_by_text('Historical reference is unavailable.').wait_for()
                absent()
            p.goto(origin+'/?historicalExercise=1#kalari')
            p.evaluate("localStorage.setItem('historicalExercise','1')")
            page=p.reload()
            assert 'no-store' in page.headers['cache-control']
            assert 'data-historical-exercise' not in page.text()
            assert p.request.get(origin+'/api/history-reference').status==409
            catalog=p.request.get(origin+'/api/history-reference',headers={'X-Charakk-History':'2'})
            assert catalog.status==200 and 'x-charakk-exercise' not in catalog.headers
            assert 'Try $50 paper exercise' not in p.request.get(origin+'/assets/client.js').text()
            assert p.request.get(asset).status==404
            history();absent();credit()
            click('Practice notebook');p.get_by_text('No saved observations yet.',exact=False).wait_for()
            click('Close notebook')
            click('Reveal next 10 min')
            expect(p.get_by_role('table',name='Revealed historical intervals').get_by_role('row')).to_have_count(2)
            absent()
        with serve('true'):
            p.reload();history();absent();p.wait_for_load_state('networkidle')
        with serve('yes'):
            guest=browser.new_context()
            assert guest.request.get(asset).status==404
            assert guest.request.get(origin+'/api/history-reference').status==401
            assert guest.request.get(origin+'/',max_redirects=0).status==303
            guest.close()
            page=p.reload()
            assert 'data-historical-exercise="1"' in page.text()
            assert p.request.get(asset).status==200
            history();expect(wallet).to_be_visible()
            assert credit().bounding_box()['y']<wallet.bounding_box()['y']
            click('Try $50 paper exercise');click('Reveal next 10 min')
            click('Review practice buy')
        with serve():
            click('Reveal next 10 min')
            expect(p.get_by_role('table',name='Revealed historical intervals').get_by_role('row')).to_have_count(3)
            absent()
            click('Kalari');history();absent()
            p.reload();history();absent();credit();p.wait_for_load_state('networkidle')
            assert p.request.get(asset).status==404
        print('PASS',width,'off, default, invalid approval, anonymous denial, opt-in, credits, disable on next response/navigation/reload, prior client checked:',bool(prior))
        p.close()
    browser.close()
