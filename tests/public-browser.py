"""Closed → open → closed VM rehearsal. All analytics responses are local mocks."""
from playwright.sync_api import sync_playwright
import tempfile, os, secrets, subprocess, hashlib, sqlite3, uuid

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    db=tmp+'/practice.sqlite'
    proc=None
    b=pw.chromium.launch(executable_path='/usr/bin/chromium')
    secret=secrets.token_urlsafe()
    def start(signups,measure=False):
        global proc,origin
        if proc:proc.terminate();proc.wait()
        env=dict(PATH=os.environ['PATH'],CHARAKK_DB=db,PORT='0',CHARAKK_SIGNUPS=signups,CHARAKK_MARKET_ENABLED='false')
        if measure:env.update(CHARAKK_RYBBIT='login')
        proc=subprocess.Popen(['node','vm/server.mjs'],cwd=os.getenv('DESK_STAGE'),env=env,stdout=subprocess.PIPE)
        origin='http://127.0.0.1:'+proc.stdout.readline().decode().split()[-1]
    def page(w,h):
        global a,events
        a=b.new_page(viewport=dict(width=w,height=h),is_mobile=w<800,has_touch=w<800)
        events=[]
        def intercept(route):
            if route.request.url.startswith(origin+'/'):return route.continue_()
            events.append(route.request)
            route.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type'},json={'success':True})
        a.route('**/*',intercept)
        a.set_default_timeout(6000)
    def click(text):a.get_by_role('button',name=text,exact=True).click()
    def fill(name):
        a.fill('#username',name);a.fill('#password',secret)
    def account():return a.request.get(origin+'/api/lab').json()['account']
    def signin(name):
        fill(name);click('Sign in');a.wait_for_selector('.today')
    def logout():
        a.goto(origin+'/#me');click('Sign out');a.wait_for_url('**/login');a.wait_for_load_state('networkidle')
        assert a.request.get(origin+'/api/lab').status==401
    def capture(label):
        assert a.evaluate('document.documentElement.scrollWidth')==w
        rect=a.locator('form button').bounding_box()
        assert rect['y']+rect['height']<=h
        if os.getenv('CAPTURES'):a.screenshot(path=os.environ['CAPTURES']+f'/{label}-{w}.png',full_page=True)
    def check_view():
        a.wait_for_load_state('networkidle')
        assert len(events)==1
        r=events.pop()
        assert r.method=='POST' and r.url=='https://stats.ashiqthaha.com/api/track'
        assert not {'referer','cookie','authorization'}.intersection(r.all_headers())
        assert r.post_data_json==dict(site_id='443c974d878d',type='pageview',hostname='127.0.0.1',pathname='/login')
    try:
        start('closed',True);page(390,844)
        salt=secrets.token_hex(16)
        digest=hashlib.scrypt(secret.encode(),salt=salt.encode(),n=32768,r=8,p=1,maxmem=67108864).hex()
        with sqlite3.connect(db) as c:c.execute("INSERT INTO users VALUES (?,'existing',?,?)",(str(uuid.uuid4()),salt,digest))
        a.goto(origin+'/');signin('existing');a.goto(origin+'/#simulator');click('+1 day');a.locator('.head .time').get_by_text('Day 2',exact=True).wait_for()
        prior=account();logout();assert not events
        a.close()
        start('open');page(390,844);a.goto(origin+'/');assert not events and not a.locator('script').count();a.close()
        start('open',True)
        for key,value in [('doNotTrack','"1"'),('globalPrivacyControl','true')]:
            page(390,844)
            a.add_init_script(f'Object.defineProperty(navigator,"{key}",{{value:{value}}})')
            a.goto(origin+'/login');a.wait_for_load_state('networkidle')
            assert not events
            a.close()
        for w,h in [(320,568),(390,844),(1366,850)]:
            page(w,h)
            for path in ['/login?private=fixture','/login#fixture','/signup','/auth/callback?code=fixture','/leaderboard']:
                a.goto(origin+path);a.wait_for_load_state('networkidle')
                assert not events and not a.locator('script[src*="stats."]').count()
            a.goto(origin+'/');check_view();capture('signin')
            assert 'password manager' in a.locator('.resetHelp').text_content()
            a.get_by_role('link',name='Create account').click();a.wait_for_url('**/signup');capture('signup')
            assert not a.locator('script').count()
            fill('x');click('Create practice account');assert a.locator('#username:invalid').count()==1
            invalid=a.request.post(origin+'/signup',headers={'Origin':origin},form={'username':'practice','password':'short'})
            assert invalid.status==400 and '12–128' in invalid.text() and 'login-view.js' not in invalid.text()
            name='trader'+str(w)
            fill(name);click('Create practice account');a.wait_for_selector('.today')
            assert account()['positions']=={} and not a.locator('[src*="login-view"]').count()
            a.goto(origin+'/#simulator');a.get_by_label('Number of shares').fill('0.5');a.locator('.deal').get_by_role('button',name='Buy 0.5 KITE').click()
            a.locator('.receipt').get_by_text('Bought 0.5 KITE at $').wait_for()
            saved=account();assert saved['positions']['KITE']['units']==500 and not events
            logout();check_view()
            a.goto(origin+'/signup');fill(name.upper());click('Create practice account')
            assert 'unavailable' in a.get_by_role('alert').inner_text() and not a.input_value('#password')
            assert a.request.get(origin+'/api/lab').status==401
            fill('other'+str(w));click('Create practice account');a.wait_for_selector('.today')
            assert account()['positions']=={} and not events
            logout();check_view();signin(name);assert account()==saved and not events
            a.close();print(w,'PASS fixed anonymous view, signup, validation, duplicate, isolation, login and saved holdings')
        start('closed',True);page(390,844);a.goto(origin+'/')
        assert not a.locator('[href="/signup"]').count()
        assert a.request.post(origin+'/signup',headers={'Origin':origin},form={}).status==403
        signin('existing');assert account()==prior;logout();signin(name);assert account()==saved and not events
        print('PASS closed rollback, old and new accounts preserved')
    finally:
        b.close()
        if proc:proc.terminate();proc.wait()
