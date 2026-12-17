"""Run after npm run build. Uses Python Playwright, Chromium, cryptography and openssl.
All traffic stays on loopback. No real identity, credentials or database required.
"""
import base64, hashlib, http.client, http.server, json, os, secrets, sqlite3
import sys, uuid, ssl, subprocess, tempfile, threading, time
from urllib.parse import parse_qs, urlencode, urlsplit
from cryptography.hazmat.primitives.asymmetric import rsa, padding
from cryptography.hazmat.primitives import hashes
from playwright.sync_api import sync_playwright

def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()

def encode(obj):
    return b64(json.dumps(obj).encode())

class Quiet(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args): pass

class Proxy(Quiet):
    def do_GET(self):
        conn=http.client.HTTPConnection('127.0.0.1',port)
        headers=dict(self.headers)
        headers['Cf-Access-Authenticated-User-Email']=pin['email']
        if self.assertion:headers['Cf-Access-Jwt-Assertion']=self.assertion
        conn.request(self.command,self.path,self.rfile.read(int(self.headers.get('Content-Length','0'))),headers)
        r=conn.getresponse()
        self.send_response(r.status)
        for k,v in r.getheaders():
            if k.lower() not in ('connection','transfer-encoding','keep-alive'): self.send_header(k,v)
        self.end_headers()
        self.wfile.write(r.read())
        conn.close()
    do_POST=do_GET

class Provider(Quiet):
    subject='owner-id'
    codes={}
    fault=None
    def reply(self,value):
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.end_headers()
        self.wfile.write(json.dumps(value).encode())
    def do_GET(self):
        if self.path=='/.well-known/openid-configuration':
            return self.reply(dict(issuer=issuer,authorization_endpoint=issuer+'/authorize',token_endpoint=issuer+'/token',
                jwks_uri=issuer+'/keys',response_types_supported=['code'],subject_types_supported=['public'],
                id_token_signing_alg_values_supported=['RS256'],code_challenge_methods_supported=['S256']))
        if self.path=='/keys':
            return self.reply(dict(keys=[dict(kty='RSA',kid='local',alg='RS256',e='AQAB',
                n=b64(private.public_key().public_numbers().n.to_bytes(256,'big')))]))
        if not self.path.startswith('/authorize?'):return self.send_error(404)
        q=parse_qs(urlsplit(self.path).query)
        assert q['redirect_uri']==[origin+'/auth/callback'] and q['code_challenge_method']==['S256']
        if self.fault=='denied':
            self.send_response(302)
            self.send_header('Location',origin+'/auth/callback?'+urlencode(dict(error='access_denied',state=q['state'][0])))
            return self.end_headers()
        code=secrets.token_urlsafe()
        self.codes[code]=q
        self.send_response(302)
        self.send_header('Location',origin+'/auth/callback?'+urlencode(dict(code=code,state=q['state'][0])))
        self.end_headers()
    def do_POST(self):
        assert self.path=='/token'
        data=parse_qs(self.rfile.read(int(self.headers['Content-Length'])).decode())
        q=self.codes.pop(data['code'][0])
        assert data['client_secret']==[secret]
        assert b64(hashlib.sha256(data['code_verifier'][0].encode()).digest())==q['code_challenge'][0]
        now=int(time.time())
        payload=dict(iss=issuer,sub=self.subject,aud='fixture',iat=now,exp=now+300,
            nonce=q['nonce'][0],email='same@example.test',email_verified=True)
        if self.fault=='nonce':payload['nonce']='invalid'
        if self.fault=='audience':payload['aud']='wrong'
        signed=encode(dict(alg='RS256',kid='local'))+'.'+encode(payload)
        jwt=signed+'.'+b64(private.sign(signed.encode(),padding.PKCS1v15(),hashes.SHA256()))
        if self.fault=='signature':jwt=jwt.rsplit('.',1)[0]+'.'+b64(bytes(256))
        self.reply(dict(id_token=jwt,token_type='Bearer',access_token=secrets.token_urlsafe(),expires_in=300))

def https(handler):
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),handler)
    server.socket=context.wrap_socket(server.socket,server_side=True)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    return server

def assertion(age=0,subject='private-owner'):
    now=int(time.time())
    payload=dict(iss=pin['issuer'],sub=subject,aud=[pin['audience']],email=pin['email'],
        type='app',iat=now-age,exp=now+3600,jti=secrets.token_hex(8))
    signed=encode(dict(alg='RS256',kid='edge'))+'.'+encode(payload)
    return signed+'.'+b64(edge.sign(signed.encode(),padding.PKCS1v15(),hashes.SHA256()))

pilot='--password-pilot' in sys.argv

def start(mode=None,stage=False,history=False):
    global proc,port
    if proc:
        proc.terminate()
        assert proc.wait(timeout=5)==0
    env=dict(PATH=os.environ['PATH'],PORT='0',PUBLIC_ORIGIN=origin,CHARAKK_DB=db,
        CHARAKK_SIGNUPS='closed',CHARAKK_MARKET_ENABLED='false',NODE_EXTRA_CA_CERTS=cert)
    if mode:
        env.update(CHARAKK_NATIVE_AUTH=mode,CHARAKK_OWNER_ID=owner,CHARAKK_OIDC_CLIENT_ID='fixture',
            CHARAKK_OIDC_CLIENT_SECRET=secret,CHARAKK_OIDC_ISSUER=issuer)
    cmd=['node']
    Proxy.assertion=None
    if pilot:
        Proxy.assertion='forged'
        if history:env.update(CHARAKK_HISTORY_OWNER=json.dumps(dict(userId=owner,username='pilot')))
        if mode:
            env.update(CHARAKK_OWNER_USERNAME='pilot')
            if mode=='setup':env.update(CHARAKK_NATIVE_AUTH='password-setup')
    elif mode!='on':
        Proxy.assertion=assertion()
        env.update(CHARAKK_ACCESS_OWNER=json.dumps(pin),TEST_KEYS=tmp+'/keys',TEST_ISSUER=issuer)
        cmd+=['--import',os.path.join(os.path.dirname(os.path.abspath(__file__)),'fixtures/access-keys.mjs')]
    if mode=='on' or history:
        cmd+=['--import',os.path.join(os.path.dirname(os.path.abspath(__file__)),'fixtures/iex.mjs')]
    proc=subprocess.Popen(cmd+['vm/server.mjs'],env=env,stdout=subprocess.PIPE,
        cwd=os.environ.get('LEGACY_DIR') if mode is None and not stage else os.environ.get('DESK_STAGE'))
    port=int(proc.stdout.readline().split()[-1])

with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    cert=tmp+'/cert';key=tmp+'/key';db=tmp+'/paper.sqlite'
    subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-subj','/CN=localhost',
        '-addext','subjectAltName=DNS:localhost,IP:127.0.0.1','-days','1','-keyout',key,'-out',cert],
        check=True,stderr=subprocess.DEVNULL)
    context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);context.load_cert_chain(cert,key)
    private=rsa.generate_private_key(public_exponent=65537,key_size=2048)
    app=https(Proxy);provider=https(Provider)
    origin='https://localhost:'+str(app.server_port)
    issuer='https://127.0.0.1:'+str(provider.server_port)
    secret=secrets.token_urlsafe()
    owner=str(uuid.uuid4())
    pin=dict(userId=owner,username='pilot',email='same@example.test',subject='private-owner',
        audience=secrets.token_hex(32),issuer='https://fixture.cloudflareaccess.com')
    edge=rsa.generate_private_key(public_exponent=65537,key_size=2048)
    with open(tmp+'/keys','w') as f:
        json.dump(dict(keys=[dict(kty='RSA',kid='edge',alg='RS256',e='AQAB',
            n=b64(edge.public_key().public_numbers().n.to_bytes(256,'big')))]),f)
    proc=None
    try:
        start()
        with sqlite3.connect(db) as c:
            password=secrets.token_urlsafe()
            def account(uid,name):
                salt=secrets.token_hex(16)
                hashed=hashlib.scrypt(password.encode(),salt=salt.encode(),n=32768,r=8,p=1,maxmem=67108864,dklen=64)
                return (uid,name,salt,hashed.hex())
            rows=[account(owner,'pilot'),account(str(uuid.uuid4()),'other')] if pilot else [(owner,'pilot','disabled','disabled')]
            c.executemany('INSERT INTO users VALUES (?,?,?,?)',rows)
        b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'))
        a=b.new_page(viewport={'width':360,'height':800},is_mobile=True,has_touch=True,ignore_https_errors=True)
        a.set_default_timeout(7000)
        cdp=a.context.new_cdp_session(a)
        cdp.send('WebAuthn.enable')
        authenticator=cdp.send('WebAuthn.addVirtualAuthenticator',{'options':dict(protocol='ctap2',transport='internal',
            hasResidentKey=True,hasUserVerification=True,isUserVerified=True,automaticPresenceSimulation=True)})
        def click(label):a.get_by_role('button',name=label,exact=True).click()
        def desk():
            a.wait_for_selector('.instrument .last strong')
            assert a.url==origin+'/' and a.evaluate('document.documentElement.scrollWidth')==360
        def password_form(action='Sign in',name='pilot'):
            a.fill('#username',name);a.fill('#password',password);click(action)
        def anonymous():
            for path in ('/','/signup'):
                r=a.request.get(origin+path,max_redirects=0)
                assert r.status==303 and r.headers['location']=='/login'
            assert a.request.get(origin+'/api/lab').status==401
            assert a.request.post(origin+'/signup',headers={'Origin':origin},form={}).status==403
            a.goto(origin+'/')
        def proof():
            if pilot:password_form('Manage sign-in')
            else:click('Confirm my practice account')
            a.wait_for_selector('[data-auth=register]')
            assert a.evaluate('document.documentElement.scrollWidth')==360
        def revoke(kind,label):
            proof();a.locator('summary').click()
            a.locator('input[value='+kind+']').check()
            click('Revoke '+label);a.wait_for_url('**/login')
            assert c.execute('SELECT count(*) FROM sessions WHERE owner=?',(owner,)).fetchone()==(0,)
        if pilot:
            anonymous();password_form();desk()
        else:a.goto(origin+'/');desk()
        click('Next session →');a.locator('.alert').wait_for()
        click('Paper buy');a.fill('#qty','0.5');click('Review buy');click('Confirm paper buy')
        a.get_by_text('Bought 0.5 JOLT',exact=True).wait_for()
        saved=a.request.get(origin+'/api/lab').json()['account']
        a.goto('about:blank')
        if pilot:
            start(stage=True)
            a.goto(origin+'/');desk()
            assert a.request.get(origin+'/api/lab').json()['account']==saved
            assert a.request.get(origin+'/api/history?symbol=AAPL').status==403
            click('Sign out');a.wait_for_url('**/login')
            anonymous();password_form();desk()
            start(stage=True,history=True)
            a.goto(origin+'/');desk()
            click('US history');a.wait_for_selector('.historyView .plot')
            assert a.locator('.body').count()==16 and not a.locator('.sides,#qty').count()
            click('Sign out');a.wait_for_url('**/login')
            password_form(name='other');desk()
            assert a.request.get(origin+'/api/history?symbol=AAPL').status==403
            assert not a.get_by_text('US history',exact=True).count()
            start('setup')
            a.goto(origin+'/');desk()
            click('Sign out');a.wait_for_url('**/login')
            for name,pwd in [('other',password),('pilot',secrets.token_urlsafe())]:
                assert a.request.post(origin+'/login',headers={'Origin':origin},
                    form=dict(username=name,password=pwd,intent='manage')).status==401
            for route in ('auth/confirm','auth/register','auth/link','auth/revoke-sso','signup','enroll'):
                assert a.request.post(origin+'/'+route,headers={'Origin':origin},data={}).status==403
            assert a.request.post(origin+'/login',headers={'Origin':'https://other.example'},
                form=dict(username='pilot',password=password,intent='manage')).status==403
            password_form();desk()
            assert a.request.post(origin+'/auth/register',headers={'Origin':origin},data={}).status==403
            click('Sign out');a.wait_for_url('**/login')
        else:
            start('setup')
            for token in (None,assertion(subject='another'),assertion(age=901)):
                Proxy.assertion=token
                assert a.request.get(origin+'/').status==403
                assert a.request.post(origin+'/auth/confirm',headers={'Origin':origin}).status==403
            Proxy.assertion=assertion()
            a.goto(origin+'/')
            assert not a.locator('input[type=password]').count()
            for route in ('login','signup','enroll','auth/register','auth/link','auth/finish','auth/revoke-sso'):
                assert a.request.post(origin+'/'+route,headers={'Origin':origin},data={}).status==403
            assert a.request.post(origin+'/auth/confirm',headers={'Origin':'https://other.example'}).status==403
            proof()
            Proxy.assertion=assertion()
            assert a.request.post(origin+'/auth/register',headers={'Origin':origin},data={}).status==403
            a.goto(origin+'/')
        proof();click('Create a passkey');desk()
        assert a.request.get(origin+'/api/history?symbol=AAPL').status==403
        click('Sign out');a.wait_for_url('**/login');a.wait_for_load_state('networkidle')
        proof();click('Link single sign-on');desk()
        click('Sign out');a.wait_for_url('**/login');a.wait_for_load_state('networkidle')
        if pilot:
            for method in ('Continue with SSO','Use a passkey','Sign in'):
                if method=='Sign in':password_form()
                else:click(method)
                desk()
                assert a.request.get(origin+'/api/lab').json()['account']==saved
                click('Sign out');a.wait_for_url('**/login')
        a.goto('about:blank')
        start('on')
        a.context.clear_cookies()
        r=a.request.get(origin+'/',max_redirects=0)
        assert r.status==303 and r.headers['location']=='/login'
        a.goto(origin+'/')
        assert a.url==origin+'/login'
        assert a.get_by_role('button',name='Use a passkey').is_visible()
        assert a.get_by_role('button',name='Continue with SSO').is_visible()
        for route in ('signup','enroll','api/lab','api/academy','api/profile','api/mission','api/leaderboard','leaderboard','api/history','api/iex'):
            denied=a.request.get(origin+'/'+route,max_redirects=0)
            assert denied.status in (401,403) and denied.headers['cache-control']=='no-store'
        assert not a.locator('input[type=password]').count()
        for route in ('api/history?symbol=AAPL','api/iex?symbol=AAPL','api/leaderboard','api/lab'):
            assert a.request.get(origin+'/'+route).status in (401,403)
        if os.getenv('CAPTURES'):a.screenshot(path=os.environ['CAPTURES']+'/signin.png')
        for route in ('signup','enroll','login','auth/link','auth/register','auth/confirm','auth/revoke-passkeys'):
            assert a.request.post(origin+'/'+route,headers={'Origin':origin},data={}).status==403
        Provider.subject='different-same-email'
        click('Continue with SSO');a.wait_for_url('**/login?failed=1')
        assert a.request.get(origin+'/api/lab').status==401
        Provider.subject='owner-id'
        for fault in ('nonce','audience','signature','denied'):
            Provider.fault=fault
            a.goto(origin+'/')
            click('Continue with SSO');a.wait_for_url('**/login?failed=1')
            assert a.request.get(origin+'/api/lab').status==401
        Provider.fault=None
        assert a.request.post(origin+'/auth/passkey',headers={'Origin':'https://other.example'},data={}).status==403
        cdp.send('WebAuthn.setUserVerified',dict(authenticatorId=authenticator['authenticatorId'],isUserVerified=False))
        click('Use a passkey')
        a.get_by_text('Could not complete sign-in.',exact=False).wait_for()
        assert a.request.get(origin+'/api/lab').status==401
        cdp.send('WebAuthn.setUserVerified',dict(authenticatorId=authenticator['authenticatorId'],isUserVerified=True))
        for method in ('Continue with SSO','Use a passkey'):
            click(method);desk();a.wait_for_selector('.candles svg')
            assert a.request.get(origin+'/api/lab').json()['account']==saved
            assert a.get_by_text('Live market · Off').is_disabled()
            if os.getenv('CAPTURES'):a.screenshot(path=os.environ['CAPTURES']+'/owner.png')
            click('US history');a.wait_for_selector('.historyView .plot')
            assert not a.locator('.sides,#qty').count()
            assert a.locator('.body').count()==16
            assert a.request.get(origin+'/api/lab').json()['account']==saved
            click('Sign out');a.wait_for_url('**/login');a.wait_for_load_state('networkidle')
            assert a.request.get(origin+'/api/lab').status==401
        a.goto('about:blank')
        a.goto(origin+'/');click('Use a passkey');desk()
        old=a.context.cookies()
        a.goto('about:blank')
        start('setup')
        a.goto(origin+'/')
        revoke('passkeys','all passkeys')
        click('Use a passkey')
        a.get_by_text('Could not complete sign-in.',exact=False).wait_for()
        assert a.request.get(origin+'/api/lab').status==401
        click('Continue with SSO');desk()
        click('Sign out');a.wait_for_url('**/login')
        cdp.send('WebAuthn.clearCredentials',dict(authenticatorId=authenticator['authenticatorId']))
        proof();click('Create a passkey');desk()
        click('Sign out');a.wait_for_url('**/login')
        revoke('sso','single sign-on')
        click('Continue with SSO');a.wait_for_url('**/login?failed=1')
        assert a.request.get(origin+'/api/lab').status==401
        click('Use a passkey');desk()
        click('Sign out');a.wait_for_url('**/login')
        Provider.subject='replacement'
        proof();click('Link single sign-on');desk()
        a.goto('about:blank')
        start('on')
        a.context.add_cookies(old)
        assert a.request.get(origin+'/api/lab').status==401
        a.goto(origin+'/');click('Continue with SSO');desk()
        assert a.request.get(origin+'/api/lab').json()['account']==saved
        a.goto('about:blank')
        if pilot:
            start('setup')
            a.goto(origin+'/');click('Use a passkey');desk()
            start()
            anonymous();password_form();desk()
            print('PASS 360px password baseline, desk restart, scoped history, supervised linking, both trials, native recovery, password rollback')
        else:
            start()
            a.goto(origin+'/');desk()
            Proxy.assertion=None
            assert a.request.get(origin+'/api/lab').status==403
            Proxy.assertion=assertion()
            print('PASS 360px Access migration, signed SSO and passkey, both revocations and replacements, session denial, Access rollback')
        assert a.request.get(origin+'/api/lab').json()['account']==saved
        assert c.execute('SELECT * FROM users').fetchall()==rows
        b.close()
    finally:
        if proc:proc.terminate();proc.wait()
        app.shutdown();provider.shutdown()
