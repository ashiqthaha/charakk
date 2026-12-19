"""Disposable loopback VM only. Set DESK_STAGE to test the assembled release."""
from playwright.sync_api import sync_playwright
import os, tempfile, secrets, subprocess

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    proc=None
    b=pw.chromium.launch(executable_path='/usr/bin/chromium')
    def start():
        global proc,origin
        if proc:proc.terminate();proc.wait()
        env=dict(PATH=os.environ['PATH'],CHARAKK_DB=tmp+'/practice.sqlite',PORT='0',
                 CHARAKK_SIGNUPS='open',CHARAKK_KALARI_V2='on',CHARAKK_MARKET_ENABLED='false')
        proc=subprocess.Popen(['node','vm/server.mjs'],env=env,cwd=os.getenv('DESK_STAGE'),stdout=subprocess.PIPE)
        origin='http://127.0.0.1:'+proc.stdout.readline().decode().split()[-1]
    def get(p,path='/api/kalari'):
        r=p.request.get(origin+path)
        assert r.ok
        return r.json()
    def click(label):a.get_by_role('button',name=label,exact=True).click()
    def see(label):a.get_by_text(label,exact=True).first.wait_for()
    def open_replay():
        a.goto(origin+'/');a.wait_for_selector('.plot')
        click('Kalari');a.wait_for_selector('.kalari .plot')
    def signup(p,name):
        p.goto(origin+'/');p.get_by_role('link',name='Create account').click()
        p.fill('#username',name);p.fill('#password',secrets.token_urlsafe())
        p.locator('form button').click();p.wait_for_selector('.plot')
    def capture(name):
        assert a.evaluate('document.documentElement.scrollWidth')==w
        if w>1000:assert a.locator(".kalari .plot").bounding_box()["width"]>w/2
        if os.getenv('CAPTURES'):a.screenshot(path=os.environ['CAPTURES']+f'/kalari-{name}-{w}.png',full_page=True)
    try:
        start()
        for w in [360,1366]:
            a=b.new_page(viewport=dict(width=w,height=840),is_mobile=w<800,has_touch=w<800)
            a.set_default_timeout(9000)
            assert a.request.get(origin+'/api/kalari').status==401
            signup(a,'runner'+str(w))
            click('Paper buy');a.fill('#qty','1');click('Review buy');click('Confirm paper buy')
            see('Bought 1 JOLT')
            legacy=get(a,'/api/lab')['account']
            click('Kalari');see('10:00 ET')
            capture('start')
            initial=get(a)
            assert 'tape' not in initial and 'debrief' not in initial
            assert initial['step']==3 and all(len(q['bars'])==3 for q in initial['quotes'])
            a.locator('.kalari .plot').press('Home')
            assert '09:40' in a.locator('.kalari .plot').get_attribute('aria-valuetext')
            company=a.get_by_label('Practice company')
            company.select_option('LUME');click('+10 min');see('No quote')
            assert a.get_by_role('button',name='Paper buy').is_disabled()
            assert a.get_by_role('button',name='Ankathattu · Off').is_disabled()
            see('Ankathattu is off. Transfers and orders are unavailable.')
            company.select_option('KITE');see('Kite Works')
            click('Paper buy')
            old=get(a)
            assert a.request.post(origin+'/api/kalari',headers={'Origin':origin},
                data=dict(kind='next',run=old['run'],rev=old['rev'])).ok
            click('Confirm buy');click('Reload Kalari');see('10:20 ET')
            assert not get(a)['positions']
            click('Retry Same Session');click('Confirm retry');see('10:00 ET')
            a.get_by_label('Practice company').select_option('COVE')
            a.get_by_label('Whole shares').fill('12')
            click('Paper buy');click('Confirm buy');see('Last buy · 12 COVE at $35.75 · 10:00 ET')
            a.get_by_label('Replay speed').select_option('4')
            click('Play');see('10:20 ET');click('Pause')
            a.wait_for_timeout(800)
            saved=get(a);a.wait_for_timeout(750);assert get(a)==saved
            start();open_replay();assert get(a)==saved
            other=b.new_page();signup(other,'other'+str(w))
            assert get(other)['step']==3 and not get(other)['positions']
            # Reach the final interval through the real replay timer.
            a.get_by_label('Replay speed').select_option('4');click('Play')
            a.get_by_text('Replay complete',exact=True).wait_for(timeout=45000)
            after=get(a)
            see(after['final']['debrief'])
            assert after['final']['result']['eligible'] and not after['receipt']
            assert a.get_by_role('button',name='Ankathattu · Off').is_disabled() and not a.locator('.arenaCredit').count()
            assert after['cash']==7100 and after['positions']['COVE']['units']==12000
            assert not a.get_by_role('button',name='Paper sell').count()
            assert not a.get_by_role('button',name='Review transfer').count()
            history='/api/kalari/rounds'
            assert get(a,history)['rounds']==[after['final']] and not get(other,history)['rounds']
            capture('qualified')
            start();open_replay();assert get(a)==after
            click('Retry Same Session');click('Confirm retry');see('10:00 ET')
            retry=get(a)
            assert retry['quotes']==initial['quotes'] and retry['run']!=after['run']
            assert retry['cash']==50000 and not retry['positions'] and not retry['receipt']
            a.locator('.rounds summary').click();see('Round 1 · Synthetic V2-1')
            click('New Session');click('Confirm new session');see('Synthetic · Early close')
            early=get(a)
            assert early['quotes']!=initial['quotes'] and early['length']==21
            company.select_option('LUME');click('Paper buy');click('Confirm buy')
            a.get_by_text('Last buy',exact=False).wait_for()
            # Race two requests at the close and again on retry. Both use the same revision.
            def race(kind):
                state=get(a)
                return a.evaluate('''async body=>Promise.all([0,1].map(async()=>(
                 await fetch('/api/kalari',{method:'POST',headers:{'Content-Type':'application/json'},
                  body:JSON.stringify(body)})).status))''',dict(kind=kind,run=state['run'],rev=state['rev']))
            for step in range(3,20):
                state=get(a)
                assert a.request.post(origin+'/api/kalari',headers={'Origin':origin},
                    data=dict(kind='next',run=state['run'],rev=state['rev'])).ok
            assert sorted(race('next'))==[200,409]
            open_replay();see('Incomplete valuation · No closing quote for LUME.')
            saved=get(a,history)['rounds']
            assert len(saved)==2 and saved[1]==after['final'] and saved[0]['equity'] is None
            assert sorted(race('restart'))==[200,409]
            open_replay();a.locator('.rounds summary').click()
            see('Round 1 · Synthetic V2-1');see('Round 2 · Synthetic V2-2')
            capture('history')
            assert get(a,history)['rounds']==saved and get(a)['quotes']==early['quotes']
            assert not get(a)['receipt'] and not get(other,history)['rounds']
            click('Portfolio');assert get(a,'/api/lab')['account']==legacy
            click('Sign out');a.wait_for_url('**/login')
            assert a.request.get(origin+'/api/kalari').status==401
            assert a.request.get(origin+history).status==401
            other.close();a.close()
            print(w,'PASS signup, legacy buy, gaps, locked market, stale review, playback, process restart, private archive, retry, early close, races, locked transfers and logout')
    finally:
        b.close()
        if proc:proc.terminate();proc.wait()
