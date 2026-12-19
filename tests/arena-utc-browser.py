"""Private loopback-only rehearsal. The test clock preloader is outside both runtimes."""
import json, os, secrets, sqlite3, subprocess, tempfile, time
from pathlib import Path
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    db=tmp+'/practice.sqlite'
    clock=Path(tmp)/'now'
    preload=Path(tmp)/'clock.mjs'
    preload.write_text("import {readFileSync} from 'node:fs';Date.now=()=>Number(readFileSync(new URL('./now',import.meta.url),'utf8'));")
    def at(offset):
        temp=clock.with_suffix('.new')
        temp.write_text(str(1797501600000+offset))
        temp.replace(clock)
    proc=None
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
    def start(stage='DESK_STAGE',allocate=False):
        global proc,root
        if proc:proc.terminate();proc.wait()
        env=dict(PATH=os.environ['PATH'],PORT='0',CHARAKK_DB=db,CHARAKK_SIGNUPS='open',
                 CHARAKK_MARKET_ENABLED='false',CHARAKK_SYNTHETIC_ARENA='paper',CHARAKK_KALARI_V2='on')
        if allocate:env['CHARAKK_ARENA_CLOCK']='utc-v1'
        proc=subprocess.Popen(['node','--import',str(preload),'vm/server.mjs'],cwd=os.environ[stage],env=env,stdout=subprocess.PIPE)
        root='http://127.0.0.1:'+proc.stdout.readline().decode().split()[-1]
    def click(p,label):p.get_by_role('button',name=label,exact=True).click()
    def see(p,text):p.get_by_text(text,exact=True).first.wait_for()
    def play(p):
        p.goto(root+'/');click(p,'Kalari');click(p,'Open Ankathattu')
    def state(p):
        r=p.request.get(root+'/api/kalari')
        assert r.ok
        return r.json()
    def book(p):return state(p)['arena']
    def fresh(name,width):
        p=browser.new_context(viewport=dict(width=width,height=850),is_mobile=width<800,has_touch=width<800).new_page()
        p.set_default_timeout(12000)
        assert p.request.get(root+'/api/kalari').status==401
        p.goto(root+'/');p.get_by_role('link',name='Create account').click()
        p.fill('#username',name);p.fill('#password',secrets.token_urlsafe())
        p.locator('form button').click();p.wait_for_selector('.plot')
        click(p,'Kalari');p.get_by_label('Practice company').select_option('COVE')
        p.get_by_label('Whole shares').fill('12')
        click(p,'Paper buy');click(p,'Confirm buy');see(p,'Last buy · 12 COVE at $35.75 · 10:00 ET')
        v=state(p)
        while not v.get('final'):
            r=p.request.post(root+'/api/kalari',headers={'Origin':root},data=dict(kind='next',run=v['run'],rev=v['rev']))
            assert r.ok
            v=r.json()
        assert v['final']['result']['returnBasisPoints']==1200
        p.goto(root+'/');click(p,'Kalari')
        click(p,'Settle all · $560.00');click(p,'Confirm transfer');click(p,'Open Ankathattu')
        see(p,'Ready for your first paper order.')
        return p
    def submit(p):
        click(p,'Paper buy');click(p,'Submit paper order');see(p,'Waiting for a later eligible print.')
    def capture(p,label):
        assert p.evaluate('document.documentElement.scrollWidth===innerWidth')
        if os.getenv('CAPTURES'):p.screenshot(path=os.environ['CAPTURES']+'/'+label+'.png',full_page=True)
    def persisted():
        with sqlite3.connect(db) as con:
            rows=[json.loads(row[0]) for row in con.execute('SELECT saved FROM arena_sample_book')]
            return [b for b in rows if b.get('clock')=='utc-v1']
    try:
        at(1000);start('OLD_STAGE')
        old=fresh('manual',360);submit(old)
        manual=book(old)
        assert manual['order']['submittedMs']==0
        start(allocate=True);play(old)
        assert book(old)==manual
        capture(old,'manual')
        a=fresh('mobile',360);b=fresh('desktop',1366)
        assert book(a)['market']==book(b)['market']
        for p in [a,b]:
            p.locator('.arenaDesk .plot').wait_for()
            assert not p.get_by_role('button',name='Next print').count()
        submit(a);submit(b)
        capture(a,'pending')
        a.context.set_offline(True)
        at(10000);assert book(b)['order']
        at(20000);assert book(b)['order']
        at(35000)
        see(b,'Filled on a later eligible synthetic print.')
        for _ in range(50):
            if len([x for x in persisted() if x['last']])==2:break
            time.sleep(.1)
        assert len(persisted())==2 and all(x['last']['filledMs']==1797501630000 for x in persisted())
        capture(b,'desktop')
        print('PASS two fresh users, identical market, ineligible and stale excluded, persisted while mobile disconnected')
        at(95000);a.context.set_offline(False)
        see(a,'Filled on a later eligible synthetic print.')
        assert book(a)['last']==book(b)['last']
        assert 'Filled 2026-12-17 10:00:30.000 UTC' in a.locator('.arenaDesk').inner_text()
        capture(a,'mobile')
        submit(a);click(a,'Cancel order');see(a,'Paper order cancelled.')
        submit(b);at(125000);click(b,'Cancel order')
        see(b,'Filled on a later eligible synthetic print.')
        assert book(a)['positions']=={'KITE':1} and book(b)['positions']=={'KITE':2}
        # Same revision submitted from two signed-in tabs. Exactly one may commit.
        twin=a.context.new_page();play(twin)
        for p in [a,twin]:click(p,'Paper buy')
        original=state(twin)
        duplicate=dict(kind='arena',action=dict(kind='submit',symbol='KITE',shares=1,side='buy',
            run=original['run'],rev=original['arena']['rev']))
        click(a,'Submit paper order');see(a,'Waiting for a later eligible print.')
        assert twin.evaluate('''async body=>(await fetch('/api/kalari',{method:'POST',
            headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).status''',duplicate)==409
        see(twin,'Waiting for a later eligible print.')
        twin.close()
        assert book(a)['order']
        start();at(185000);play(a);play(b);play(old)
        assert book(a)['last']['filledMs']==1797501750000
        assert book(a)['positions']=={'KITE':2} and book(a)['market']==book(b)['market']
        assert book(old)==manual
        click(old,'Next print');see(old,'Ineligible print ignored. Order pending.')
        assert book(old)['tick']==1
        at(7200000);see(a,'Data gap')
        assert a.get_by_role('button',name='Paper buy',exact=True).is_disabled()
        at(49799000);see(a,'Open')
        submit(a);at(49800000);see(a,'Closed')
        see(a,'Paper order expired at the simulated close.')
        assert book(a)['positions']=={'KITE':2}
        capture(a,'closed')
        print('PASS data gap blocks ticket, day order expires at fictional close')
        legacy=fresh('after',360)
        assert 'market' not in book(legacy)
        print('PASS original UTC fill on reconnect, cancel before/after, tabs, restart with allocation off, manual pending and new legacy book')
    finally:
        if proc:proc.terminate();proc.wait()
        browser.close()
