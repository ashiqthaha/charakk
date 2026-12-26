"""Signed-in disposable synthetic preview, with a real server and SQLite."""
import os, subprocess, secrets, tempfile
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    env=dict(PATH=os.environ['PATH'],CHARAKK_DB=tmp+'/sample.sqlite',PORT='0',
             CHARAKK_SIGNUPS='open',CHARAKK_KALARI_V2='on',CHARAKK_MARKET_ENABLED='false',CHARAKK_SYNTHETIC_ARENA='paper')
    proc=subprocess.Popen(['node','vm/server.mjs'],cwd=os.getenv('DESK_STAGE'),env=env,stdout=subprocess.PIPE)
    origin='http://127.0.0.1:'+proc.stdout.readline().decode().split()[-1]
    b=pw.chromium.launch(executable_path='/usr/bin/chromium')
    def signup(name):
        p=b.new_page(viewport=dict(width=w,height=850),is_mobile=w<800,has_touch=w<800)
        p.set_default_timeout(8000)
        p.goto(origin+'/');p.get_by_role('link',name='Create account').click()
        p.fill('#username',name);p.fill('#password',secrets.token_urlsafe())
        p.locator('form button').click();p.wait_for_selector('.plot')
        return p
    def click(name):a.get_by_role('button',name=name,exact=True).click()
    def see(text):a.get_by_text(text,exact=True).first.wait_for()
    def view(p,path='/api/kalari'):return p.request.get(origin+path).json()
    def post(p,action):return p.request.post(origin+'/api/kalari',headers={'Origin':origin},data=dict(kind='arena',action=action))
    def capture(label):
        assert a.evaluate('document.documentElement.scrollWidth')==w
        if os.getenv('CAPTURES'):a.screenshot(path=os.environ['CAPTURES']+f'/arena-{label}-{w}.png',full_page=True)
    try:
        for w in [360,1366]:
            a=signup('runner'+str(w));other=signup('other'+str(w))
            for p in [a,other]:
                assert p.request.get(origin+'/sample',max_redirects=0).status==404
            legacy=view(a,'/api/lab')['account']
            click('Kalari');see('10:00 ET')
            a.get_by_label('Practice company').select_option('COVE')
            a.get_by_label('Whole shares').fill('12')
            click('Paper buy');click('Confirm buy');see('Last buy · 12 COVE at $35.75 · 10:00 ET')
            a.get_by_label('Replay speed').select_option('4');click('Play')
            a.get_by_text('Replay complete',exact=True).wait_for(timeout=50000)
            v=view(a);assert v['final']['result']['returnBasisPoints']==1200
            saved=view(a,'/api/kalari/rounds')
            assert saved['rounds'][0]['positions']=={'COVE':dict(units=12000)}
            assert a.locator('.roundScore + #transferOffer').count()==1
            click('Ankathattu · Transfer ready')
            a.wait_for_selector('#transferOffer:focus')
            capture('offer')
            for option in ['Retry Same Session','New Session']:
                click(option)
                dialog=a.get_by_role('dialog')
                dialog.wait_for()
                assert 'unclaimed transfer offer' in dialog.inner_text()
                assert 'score stays in Finished rounds' in dialog.inner_text()
                assert dialog.locator('button:focus').inner_text()=='Cancel'
                if option=='Retry Same Session':
                    if os.getenv('CAPTURES'):a.screenshot(path=os.environ['CAPTURES']+f'/warning-{w}.png')
                    a.keyboard.press('Enter')
                else:a.keyboard.press('Escape')
                dialog.wait_for(state='hidden')
                assert view(a)==v
            click('New Session');click('Review transfer')
            a.wait_for_selector('#transferOffer:focus')
            assert view(a)==v
            click('Settle all · $560.00');click('Decline')
            assert view(a)['arena']['cash']==0 and not view(a)['arena']['receipt']
            consent='settle' if w==360 else 'cash'
            amount=56000 if consent=='settle' else 7100
            click('Settle all · $560.00' if consent=='settle' else 'Cash only · $71.00')
            click('Confirm transfer');see('Open Ankathattu')
            action=dict(kind='claim',choice=consent,run=v['run'],rev=0)
            assert post(a,action).ok and post(other,action).status==409
            assert post(a,dict(action,choice='cash' if consent=='settle' else 'settle')).status==409
            a.reload();click('Kalari');see('Ankathattu · Funded')
            assert 'Transferred' in a.locator('.arenaCredit').inner_text()
            click('Retry Same Session');click('Confirm retry');see('10:00 ET')
            assert not a.locator('#transferOffer').count()
            assert view(a)['arena']['receipt']['amount']==amount
            capture('funded')
            a.get_by_label('Practice company').select_option('KITE')
            click('Open Ankathattu');see('Ready for your first paper order.')
            assert view(a)['arena']['cash']==amount
            click('Paper buy');click('Submit paper order');see('Waiting for a later eligible print.')
            assert view(a)['arena']['cash']==amount
            for msg in ['Ineligible print ignored. Order pending.','Stale print ignored. Order pending.']:
                click('Next print');see(msg)
                assert not view(a)['arena']['positions']
            click('Next print');see('Filled on a later eligible synthetic print.')
            book=view(a)['arena']
            assert book['positions']=={'KITE':1} and book['cash']==amount-book['last']['price']
            assert book['last']['filledMs']>book['last']['submittedMs']
            assert post(a,action).status==409 and view(a)['arena']==book
            capture('fill')
            a.reload();click('Kalari');see('Filled on a later eligible synthetic print.')
            assert view(a)['arena']==book and view(a,'/api/kalari/rounds')==saved
            assert view(a,'/api/lab')['account']==legacy
            assert view(other)['arena']['cash']==0 and not view(other)['arena']['positions']
            assert a.request.get(origin+'/api/history-reference').status in (403,404,503)
            first=book['last']['price']
            for side in ['buy','sell']:
                click('Paper '+side);click('Submit paper order');see('Waiting for a later eligible print.')
                for msg in ['Ineligible print ignored. Order pending.','Stale print ignored. Order pending.']:
                    click('Next print');see(msg)
                    assert view(a)['arena']['last']==book['last']
                click('Next print');see('Filled on a later eligible synthetic print.')
                book=view(a)['arena']
                if side=='buy':total=first+book['last']['price']
            cost=(total+1)//2
            sale=book['last']['review']['exit']
            assert sale==dict(cost=cost,proceeds=book['last']['price'],realized=book['last']['price']-cost)
            assert book['last']['review']['costs']=={'KITE':total-cost}
            assert view(other)['arena']['last'] is None
            a.reload();click('Portfolio');see('Ankathattu portfolio')
            see('Synthetic quote unavailable');see('Unrealized paper P/L unavailable')
            see('Realized paper P/L on this sale +$%.2f'%(sale['realized']/100))
            assert view(a)['arena']==book
            capture('sale')
            click('Sign out');a.wait_for_url('**/login')
            assert post(a,action).status==401
            a.close()
            a=other
            click('Kalari');see('10:00 ET')
            assert not view(a)['positions']
            a.get_by_label('Practice company').select_option('COVE')
            for i,(side,n) in enumerate([('buy',2),('buy',1),('sell',1)]):
                if i==1:click('+10 min');see('10:10 ET')
                a.get_by_label('Whole shares').fill(str(n))
                click('Paper '+side);click('Confirm '+side)
                a.get_by_text('Last '+side+' · '+str(n)+' COVE').wait_for()
            before=view(a)
            a.reload();click('Portfolio');see('Kalari Thara portfolio')
            see('Average entry $35.79 · Basis $71.58')
            see('Unrealized paper P/L +$0.16')
            see('Realized paper P/L on this sale +$0.08')
            assert before==view(a)
            capture('partial')
            click('Markets');see('10:10 ET')
            click('New Session');click('Confirm new session');see('Synthetic · Early close')
            a.get_by_label('Replay speed').select_option('4');click('Play')
            a.get_by_text('Replay complete',exact=True).wait_for(timeout=40000)
            assert view(a)['result']['returnBasisPoints']==0
            assert a.get_by_role('button',name='Ankathattu · Locked').is_disabled()
            assert not a.locator('.arenaCredit').count()
            capture('below')
            click('New Session');click('Confirm new session');see('Synthetic · Full session')
            reversal=view(a)['quotes']
            a.get_by_label('Practice company').select_option('MOSS')
            a.get_by_label('Whole shares').fill('36')
            click('Paper buy');click('Confirm buy');see('Last buy · 36 MOSS at $12.50 · 10:00 ET')
            a.get_by_label('Replay speed').select_option('4');click('Play');a.get_by_text('Replay complete',exact=True).wait_for(timeout=50000)
            prior=view(a,'/api/kalari/rounds')
            see(prior['rounds'][0]['debrief'])
            capture('reversal')
            assert len(prior['rounds'])==2 and view(a)['arena']['offer']
            click('Retry Same Session' if w==360 else 'New Session')
            click('Retry without transferring' if w==360 else 'Start new session without transferring')
            see('10:00 ET')
            assert (view(a)['quotes']==reversal)==(w==360)
            assert not view(a)['arena']['offer'] and not view(a)['arena']['receipt']
            assert view(a,'/api/kalari/rounds')==prior
            a.locator('.rounds summary').click();see('Round 2 · Synthetic V2-3')
            assert not a.locator('.arenaCredit').count()
            a.close()
            print(w,'PASS cancel default, escape, review transfer, funded retry, below threshold, explicit reset and archive')
            print(w,'PASS signup, +12.00%, open shares, decline,',consent,'duplicate, pending, rejected prints, later fill, reload, archive and user isolation')
    finally:
        b.close();proc.terminate();proc.wait()
