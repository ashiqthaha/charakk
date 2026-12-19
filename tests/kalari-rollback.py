"""OLD_STAGE and DESK_STAGE are assembled runtime directories. Never uses a supplied database."""
import os, secrets, sqlite3, subprocess, tempfile, json, urllib.request
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    db=tmp+'/practice.sqlite'
    proc=None
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
    def start(stage,flag=None):
        global proc,root
        if proc:proc.terminate();proc.wait()
        env=dict(PATH=os.environ['PATH'],PORT='0',CHARAKK_DB=db,CHARAKK_SIGNUPS='open',
                 CHARAKK_MARKET_ENABLED='false',CHARAKK_SYNTHETIC_ARENA='paper')
        if flag is not None:env['CHARAKK_KALARI_V2']=flag
        proc=subprocess.Popen(['node','vm/server.mjs'],cwd=os.environ[stage],env=env,stdout=subprocess.PIPE)
        root='http://127.0.0.1:'+proc.stdout.readline().decode().split()[-1]
        with urllib.request.urlopen(root+'/health',timeout=5) as res:
            assert json.load(res)=={'ok':True,'paperOnly':True}
    def click(p,label):p.get_by_role('button',name=label,exact=True).click()
    def see(p,text):p.get_by_text(text,exact=True).first.wait_for()
    def play(p):
        p.goto(root+'/');click(p,'Kalari');p.wait_for_selector('.kalari .plot')
    def auth(p,name,password,signup=True):
        p.goto(root+'/')
        if signup:p.get_by_role('link',name='Create account').click()
        p.fill('#username',name);p.fill('#password',password)
        p.locator('form button').click();p.wait_for_selector('.plot')
        click(p,'Kalari');p.wait_for_selector('.kalari .plot')
    def fresh(name,width=360,password=None):
        p=browser.new_page(viewport=dict(width=width,height=850),is_mobile=width<800,has_touch=width<800)
        p.set_default_timeout(10000)
        assert p.request.get(root+'/api/kalari').status==401
        auth(p,name,password or secrets.token_urlsafe())
        return p
    def state(p,path=''):
        r=p.request.get(root+'/api/kalari'+path)
        assert r.ok
        return r.json()
    def buy(p):
        p.get_by_label('Practice company').select_option('COVE')
        p.get_by_label('Whole shares').fill('12')
        click(p,'Paper buy');click(p,'Confirm buy');see(p,'Last buy · 12 COVE at $35.75 · 10:00 ET')
    def finish(p):
        # Advance through normal server actions using only the returned cursor.
        v=state(p)
        while not v.get('final'):
            r=p.request.post(root+'/api/kalari',headers={'Origin':root},data=dict(kind='next',run=v['run'],rev=v['rev']))
            assert r.ok
            v=r.json()
        play(p);see(p,'Replay complete')
        assert v['final']['tape']=='V2-1' and v['arena']['offer']['total']==56000
        return v
    def capture(p,name):
        if os.getenv('CAPTURES'):p.screenshot(path=os.environ['CAPTURES']+'/rollback-'+name+'.png',full_page=True)
    def schema():
        with sqlite3.connect(db) as con:return con.execute('SELECT sql FROM sqlite_master ORDER BY name').fetchall()
    try:
        start('OLD_STAGE')
        password=secrets.token_urlsafe()
        old=fresh('existing',password=password)
        click(old,'Paper buy');click(old,'Confirm buy');see(old,'Last buy · 1 KITE at $21.22 · 10:00 ET')
        baseline=state(old)
        assert baseline['tape']=='A'
        tables=schema()
        start('DESK_STAGE')
        play(old);assert state(old)==baseline
        before=fresh('before')
        assert state(before)['tape']=='A'
        click(before,'New Session');click(before,'Confirm new session');see(before,'Synthetic B · Early close')
        early=state(before)
        print('PASS old A holding, compatible default off, fresh A to B')
        start('DESK_STAGE','on')
        assert state(old)==baseline and state(before)==early
        active=fresh('active');initial=state(active);buy(active)
        click(active,'+10 min');see(active,'10:10 ET')
        held=state(active)
        assert 'tape' not in held and held['cash']==7100
        pending=fresh('qualified');buy(pending);offer=finish(pending)
        funded=fresh('funded',1366);buy(funded);finish(funded)
        click(funded,'Settle all · $560.00');click(funded,'Confirm transfer');see(funded,'Open Ankathattu')
        click(funded,'Open Ankathattu');click(funded,'Paper buy');click(funded,'Submit paper order')
        see(funded,'Waiting for a later eligible print.')
        paid=state(funded)
        assert paid['arena']['cash']==56000 and paid['arena']['order']
        print('PASS enabled, active V2, unclaimed offer, funded V2 with pending order')
        start('DESK_STAGE','off')
        for p,v in [(old,baseline),(before,early),(active,held),(pending,offer),(funded,paid)]:
            play(p);assert state(p)==v
        assert schema()==tables
        click(pending,'New Session')
        dialog=pending.get_by_role('dialog');dialog.wait_for()
        assert dialog.locator('button:focus').inner_text()=='Cancel'
        capture(pending,'guard');click(pending,'Cancel');assert state(pending)==offer
        click(pending,'Cash only · $71.00');click(pending,'Confirm transfer');see(pending,'Open Ankathattu')
        assert state(pending)['arena']['cash']==7100
        click(funded,'Open Ankathattu')
        for _ in range(3):click(funded,'Next print')
        see(funded,'Filled on a later eligible synthetic print.')
        book=state(funded)['arena']
        assert book['cash']==56000-book['last']['price'] and book['positions']=={'KITE':1}
        capture(funded,'filled')
        click(active,'+10 min');see(active,'10:20 ET')
        completed=finish(active)
        click(active,'Retry Same Session');click(active,'Retry without transferring');see(active,'10:00 ET')
        assert state(active)['quotes']==initial['quotes']
        active.locator('.rounds summary').click();see(active,'Round 1 · Synthetic V2-1')
        assert state(active,'/rounds')['rounds']==[completed['final']]
        capture(active,'retry')
        click(active,'New Session');click(active,'Confirm new session');see(active,'Synthetic A · Full session')
        assert state(active)['tape']=='A'
        orphan=fresh('after')
        assert state(orphan)['tape']=='A' and not state(orphan)['arena']['receipt']
        print('PASS off restart on same SQLite, unchanged schema, cancel, claim, filled once, retry, history and new legacy allocation')
        start('DESK_STAGE')
        play(funded);assert state(funded)['arena']==book
        assert state(pending)['arena']['cash']==7100 and state(old)==baseline
        assert state(active,'/rounds')['rounds']==[completed['final']]
        play(old);click(old,'Sign out');old.wait_for_url('**/login')
        auth(old,'existing',password,signup=False)
        assert state(old)==baseline
        click(funded,'Sign out');funded.wait_for_url('**/login')
        assert funded.request.get(root+'/api/kalari').status==401
        print('PASS default-off restart, separate balances, archived score, old password re-login, paper health and logout')
    finally:
        if proc:proc.terminate();proc.wait()
        browser.close()
