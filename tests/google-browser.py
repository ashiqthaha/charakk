"""Disposable HTTPS browser test. All external requests intercepted, no Google client required."""
import http.client, http.server, json, os, secrets, sqlite3, ssl, subprocess, tempfile, threading
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit
from playwright.sync_api import sync_playwright

class Proxy(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        conn=http.client.HTTPConnection('127.0.0.1',port)
        conn.request(self.command,self.path,self.rfile.read(int(self.headers.get('Content-Length','0'))),dict(self.headers))
        r=conn.getresponse()
        self.send_response(r.status)
        for k,v in r.getheaders():
            if k.lower() not in ('connection','transfer-encoding','keep-alive'): self.send_header(k,v)
        self.end_headers()
        self.wfile.write(r.read())
        conn.close()
    do_POST=do_GET

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    db=tmp+'/practice.sqlite'
    subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-subj','/CN=localhost',
        '-keyout',tmp+'/key','-out',tmp+'/cert','-days','1'],check=True,stderr=subprocess.DEVNULL)
    proxy=http.server.ThreadingHTTPServer(('127.0.0.1',0),Proxy)
    ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(tmp+'/cert',tmp+'/key')
    proxy.socket=ctx.wrap_socket(proxy.socket,server_side=True)
    threading.Thread(target=proxy.serve_forever,daemon=True).start()
    origin='https://localhost:'+str(proxy.server_port)
    b=pw.chromium.launch(executable_path='/usr/bin/chromium')
    proc=None
    password=secrets.token_urlsafe()
    events=[]
    offline=Path(tmp)/'offline'
    def start(enabled):
        global proc,port
        if proc:proc.terminate();proc.wait()
        env=dict(PATH=os.environ['PATH'],CHARAKK_DB=db,PORT='0',PUBLIC_ORIGIN=origin,CHARAKK_SIGNUPS='open',
            CHARAKK_MARKET_ENABLED='false',CHARAKK_RYBBIT='login',TEST_OIDC_DIRECTORY=tmp)
        if enabled:env.update(CHARAKK_GOOGLE='on',CHARAKK_GOOGLE_CLIENT_ID='fixture',CHARAKK_GOOGLE_CLIENT_SECRET=secrets.token_urlsafe())
        proc=subprocess.Popen(['node','--import',str(Path(__file__).resolve().parent/'fixtures/google.mjs'),'vm/server.mjs'],
            cwd=os.getenv('DESK_STAGE'),env=env,stdout=subprocess.PIPE)
        port=int(proc.stdout.readline().decode().split()[-1])
    def page():
        a=b.new_page(viewport=dict(width=360,height=800),is_mobile=True,has_touch=True,ignore_https_errors=True)
        a.set_default_timeout(5000)
        def intercept(route):
            r=route.request
            if r.url.startswith(origin+'/'):return route.continue_()
            if r.url.startswith('https://accounts.google.com/o/oauth2/v2/auth?'):
                q=parse_qs(urlsplit(r.url).query)
                assert q['redirect_uri']==[origin+'/auth/callback'] and q['code_challenge_method']==['S256']
                assert q['scope']==['openid'] and q['client_id']==['fixture'] and q['response_type']==['code']
                code=secrets.token_hex(16)
                (Path(tmp)/code).write_text(json.dumps(dict(challenge=q['code_challenge'][0],nonce=q['nonce'][0],
                    subject=subject,override=override,invalid=fault=='signature')))
                params=dict(state='wrong' if fault=='state' else q['state'][0],code=code)
                if fault=='denied':params=dict(error='access_denied',state=q['state'][0])
                a.callback=origin+'/auth/callback?'+urlencode(params)
                return route.fulfill(status=302,headers={'Location':a.callback})
            assert r.url=='https://stats.ashiqthaha.com/api/track' and r.method=='POST'
            assert not {'referer','cookie','authorization'}.intersection(r.all_headers())
            assert r.post_data_json==dict(site_id='443c974d878d',type='pageview',hostname='localhost',pathname='/login')
            events.append(r.frame.url==origin+'/login')
            route.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*'},json={'success':True})
        a.route('**/*',intercept)
        return a
    def submit(a,name,pw=password):
        a.fill('#username',name);a.fill('#password',pw);a.locator('form button').click()
    def lab(a):return a.request.get(origin+'/api/lab')
    def desk(a):
        a.wait_for_selector('.practice')
        return lab(a).json()['account']
    def logout(a):
        a.goto(origin+'/#me');a.get_by_role('button',name='Sign out',exact=True).click()
        a.wait_for_url('**/login');a.wait_for_load_state('networkidle')
        assert lab(a).status==401
    def google(a,who,where='/auth/choose',error='',claims=None):
        global subject,fault,override
        subject,fault,override=who,error,claims or {}
        a.goto(origin+'/login');a.wait_for_load_state('networkidle')
        before=len(events)
        assert a.evaluate('document.documentElement.scrollWidth')==360
        a.locator('[data-auth=google]').click()
        a.wait_for_url(origin+where)
        a.wait_for_load_state('domcontentloaded')
        assert len(events)==before and a.evaluate('document.documentElement.scrollWidth')==360
        if where!='/':assert lab(a).status==401
    try:
        start(False);a=page();a.goto(origin+'/')
        assert not a.locator('[data-auth=google]').count()
        a.get_by_text('Create account',exact=True).click();submit(a,'first');desk(a)
        a.goto(origin+'/#simulator');a.get_by_text('Next session',exact=True).click()
        a.locator('.receipt').get_by_text('Advanced to session 2',exact=True).wait_for()
        prior=desk(a);logout(a)
        start(True);offline.touch();a.goto(origin+'/login')
        a.locator('[data-auth=google]').click();a.get_by_text('Google is unavailable.',exact=False).wait_for()
        submit(a,'first');assert desk(a)==prior
        logout(a);offline.unlink()
        print('PASS disabled signup, provider outage and password login')
        google(a,'alpha');submit(a,'first',secrets.token_urlsafe())
        a.get_by_text('Username or password not recognized.').wait_for()
        assert lab(a).status==401 and a.locator('[name=googleProof]').count()==1
        submit(a,'first');assert desk(a)==prior
        logout(a);google(a,'alpha','/');assert desk(a)==prior
        logout(a);a.goto(a.callback);assert a.url==origin+'/login?google=failed' and lab(a).status==401
        google(a,'beta');submit(a,'first');a.wait_for_url('**/login?google=failed')
        assert lab(a).status==401
        google(a,'beta');a.click('[href="/auth/create"]');submit(a,'first')
        a.get_by_text('This username is unavailable.').wait_for()
        submit(a,'second');other=desk(a);assert other['day']==1 and prior['day']==2
        logout(a);google(a,'beta','/');assert desk(a)==other
        logout(a)
        print('PASS password proof, collision, same email isolation, separate signup, logout and replay rejection')
        for error,claims in [('signature',{}),('state',{}),('denied',{}),('',{'nonce':'wrong'}),('',{'exp':1}),
                             ('',{'iss':'https://example.invalid'}),('',{'azp':'other'}),('',{'aud':'other'})]:
            google(a,'alpha','/login?google=failed',error,claims)
        print('PASS invalid signature/state/nonce/expiry/issuer/azp/audience and denied consent')
        c=page()
        for p,name in [(a,'third'),(c,'fourth')]:
            google(p,'concurrent');p.click('[href="/auth/create"]')
            p.fill('#username',name);p.fill('#password',password)
        for p in [a,c]:p.locator('form').evaluate('f=>f.requestSubmit()')
        for p in [a,c]:p.wait_for_function("location.pathname !== '/auth/create'")
        assert sorted([lab(a).status,lab(c).status])==[200,401]
        with sqlite3.connect(db) as conn:
            for table in ['users','google_accounts']:assert conn.execute('SELECT count(*) FROM '+table).fetchone()==(3,)
        active=a if lab(a).status==200 else c
        vanilla=page();vanilla.goto(origin+'/login');submit(vanilla,'first');assert desk(vanilla)==prior
        start(False);assert lab(active).status==401
        assert lab(vanilla).json()['account']==prior
        active.goto(origin+'/login');submit(active,'second');assert desk(active)==other
        logout(active);submit(active,'first');assert desk(active)==prior
        assert events and all(events)
        print('PASS concurrent unique binding without orphan, disabled rollback, isolated fixed analytics')
    finally:
        b.close()
        if proc:proc.terminate();proc.wait()
        proxy.shutdown()
