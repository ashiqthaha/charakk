"""Loopback VM login check with an existing synthetic account and registration closed."""
from playwright.sync_api import sync_playwright
import hashlib, os, secrets, sqlite3, subprocess, tempfile, uuid

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    db=tmp+'/fixture.sqlite'
    service=subprocess.Popen(['node','vm/server.mjs'],cwd=os.getenv('DESK_STAGE'),stdout=subprocess.PIPE,
        env=dict(PATH=os.environ['PATH'],PORT='0',CHARAKK_DB=db,CHARAKK_SIGNUPS='closed',CHARAKK_MARKET_ENABLED='false'))
    try:
        origin='http://127.0.0.1:'+service.stdout.readline().decode().split()[-1]
        password=secrets.token_urlsafe()
        salt=secrets.token_hex(16)
        digest=hashlib.scrypt(password.encode(),salt=salt.encode(),n=32768,r=8,p=1,maxmem=67108864).hex()
        with sqlite3.connect(db) as c:
            c.execute("INSERT INTO users VALUES (?,'practice',?,?)",(str(uuid.uuid4()),salt,digest))
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
        for w,h in [(320,568),(390,844),(768,1024),(1366,850)]:
            a=browser.new_page(viewport=dict(width=w,height=h),is_mobile=w<800,has_touch=w<800)
            a.set_default_timeout(5000)
            r=a.goto(origin+'/')
            assert r.status==200 and a.url==origin+'/login' and r.headers['cache-control']=='no-store'
            for name,mime in [('after-hours.jpg','image/jpeg'),('style.css','text/css')]:
                asset=a.request.get(origin+'/assets/'+name)
                assert asset.status==200 and asset.headers['content-type'].startswith(mime)
                assert asset.headers['cache-control']=='no-store'
                if mime=='image/jpeg':
                    assert hashlib.sha256(asset.body()).hexdigest()=='3a6afcba81a7663d29b7016b1d67455f6628f1786fa20e26813c901813cdf89c'
            a.reload()
            assert a.locator('.cover img').evaluate('e=>e.complete && e.naturalWidth===1122 && e.naturalHeight===1402')
            assert a.evaluate('document.documentElement.scrollWidth')==w
            assert not a.locator('[href="/signup"]').count()
            assert a.request.get(origin+'/api/lab').status==401
            assert a.request.get(origin+'/signup',max_redirects=0).headers['location']=='/login'
            submit=a.get_by_role('button',name='Sign in')
            rect=submit.bounding_box()
            assert rect['height']>=44 and rect['y']+rect['height']<=h
            if os.getenv('CAPTURES'):a.screenshot(path=os.environ['CAPTURES']+f'/login-{w}.png',full_page=True)
            feedback=a.get_by_role('link',name='Share feedback',exact=False)
            assert feedback.get_attribute('href')=='https://github.com/ashiqthaha/charakk/issues'
            for item in (a.get_by_label('Username'),a.get_by_label('Password'),submit,feedback):
                a.keyboard.press('Tab')
                assert item.evaluate('e=>document.activeElement===e && getComputedStyle(e).outlineStyle!=="none"')
            a.fill('#username','practice');a.fill('#password',secrets.token_urlsafe())
            a.keyboard.press('Enter');a.get_by_role('alert').wait_for()
            assert a.input_value('#password')=='' and a.request.get(origin+'/api/lab').status==401
            a.fill('#username','practice');a.fill('#password',password)
            a.keyboard.press('Enter');a.wait_for_selector('.today')
            assert a.request.get(origin+'/api/lab').status==200
            a.goto(origin+'/#me');a.get_by_role('button',name='Sign out').click();a.wait_for_url('**/login')
            assert a.request.get(origin+'/api/lab').status==401
            a.close()
            print(w,'PASS assets, keyboard, feedback link, denied and valid login, logout')
        browser.close()
    finally:
        service.terminate();service.wait()
