"""Loopback only. Signed synthetic owner, invented market data and disposable paper orders."""
from pathlib import Path
import os,subprocess as sp,tempfile,http.client,http.server,ssl,threading
from playwright.sync_api import sync_playwright
class Proxy(http.server.BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):
  if self.path=='/cdn-cgi/access/logout':
   Proxy.active=False
   self.send_response(200);self.end_headers();self.wfile.write(b'Signed out');return
  if Proxy.active:self.headers['Cf-Access-Jwt-Assertion']=token
  c=http.client.HTTPConnection("127.0.0.1",port)
  c.request(self.command,self.path,self.rfile.read(int(self.headers.get('Content-Length','0'))),dict(self.headers))
  r=c.getresponse()
  self.send_response(r.status)
  for k,v in r.getheaders():
   if k.lower() not in ['connection','transfer-encoding','keep-alive']:self.send_header(k,v)
  self.end_headers();self.wfile.write(r.read());c.close()
 do_POST=do_GET
with tempfile.TemporaryDirectory() as d:
 key=d+'/key';cert=d+'/cert';db=d+'/test.sqlite'
 sp.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-subj','/CN=localhost','-days','1','-keyout',key,'-out',cert],stderr=sp.DEVNULL,check=True)
 h=http.server.ThreadingHTTPServer(('127.0.0.1',0),Proxy)
 ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(cert,key)
 h.socket=ctx.wrap_socket(h.socket,server_side=True)
 origin='https://127.0.0.1:'+str(h.server_port)
 import sqlite3,uuid,json,time,base64
 from cryptography.hazmat.primitives.asymmetric import rsa,padding
 from cryptography.hazmat.primitives import hashes
 pin=dict(issuer='https://fixture.cloudflareaccess.com',audience='a'*64,subject='test-owner',email='owner@example.test',username='pilot',userId=str(uuid.uuid4()))
 with sqlite3.connect(db) as con:
  con.execute('create table users(id text primary key,username text not null unique,salt text not null,pass text not null)')
  con.execute('insert into users values(?,?,?,?)',(pin['userId'],'pilot','dummy','dummy'))
 def enc(data):return base64.urlsafe_b64encode(data).rstrip(b'=').decode()
 def obj(data):return enc(json.dumps(data).encode())
 priv=rsa.generate_private_key(public_exponent=65537,key_size=2048)
 n=priv.public_key().public_numbers().n
 jwks=d+'/keys'
 open(jwks,'w').write(json.dumps(dict(keys=[dict(kty='RSA',alg='RS256',kid='test',n=enc(n.to_bytes(256,'big')),e='AQAB')])))
 now=int(time.time())
 data=obj(dict(alg='RS256',kid='test'))+'.'+obj(dict(iss=pin['issuer'],aud=[pin['audience']],sub=pin['subject'],email=pin['email'],type='app',iat=now,exp=now+600))
 token=data+'.'+enc(priv.sign(data.encode(),padding.PKCS1v15(),hashes.SHA256()))
 Proxy.active=True
 fixtures=Path(__file__).resolve().parent/'fixtures'
 def start(enabled):
  env=dict(PATH=os.environ['PATH'],CHARAKK_DB=db,CHARAKK_SIGNUPS='closed',PUBLIC_ORIGIN=origin,
           CHARAKK_ACCESS_OWNER=json.dumps(pin),TEST_KEYS=jwks,CHARAKK_MARKET_ENABLED='false',PORT='0')
  if enabled:env.update(CHARAKK_IEX_ENABLED='true',CHARAKK_IEX_KEY='fixture',CHARAKK_IEX_SECRET='fixture')
  return sp.Popen(['node','--import',str(fixtures/'access-keys.mjs'),'--import',str(fixtures/'iex.mjs'),
                   'vm/server.mjs'],env=env,cwd=os.getenv('DESK_STAGE'),stdout=sp.PIPE)
 proc=start(False)
 try:
  port=int(proc.stdout.readline().split()[-1])
  threading.Thread(target=h.serve_forever,daemon=True).start()
  with sync_playwright() as p:
   b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
   a=b.new_page(ignore_https_errors=True)
   a.goto(origin+'/');a.wait_for_selector('.today')
   a.goto(origin+'/#live');a.get_by_text('This isn’t switched on here.').wait_for()
   a.goto(origin+'/#simulator');a.wait_for_selector('.plot');a.goto(origin+'/#csv');a.wait_for_selector('#bars');assert not a.get_by_role('button',name='Live market').count()
   assert a.request.get(origin+'/api/iex?symbol=AAPL').status==403
   a.close();proc.terminate();proc.wait()
   proc=start(True)
   port=int(proc.stdout.readline().split()[-1])
   for width in [360,390,768,1366]:
    a=b.new_page(viewport={'width':width,'height':800},has_touch=width<769,is_mobile=width<769,ignore_https_errors=True)
    a.set_default_timeout(6000)
    def click(s):a.get_by_role('button',name=s,exact=True).click()
    def fit():
     assert a.evaluate('document.documentElement.scrollWidth')==width
     assert not a.evaluate("""[...document.querySelectorAll('button,.plot,.chart,.deal,.companies,.owned,.dock,.sourceBar')].some(e=>e.clientWidth>0&&e.scrollWidth>e.clientWidth+1)""")
    def capture(label):
     fit()
     if os.getenv('CAPTURES'):a.screenshot(path=os.path.join(os.getenv('CAPTURES'),f'{label}-{width}.png'))
    def account():return a.request.get(origin+'/api/lab').json()['account']
    def visit(place,wait):a.goto(origin+'/#'+place);a.wait_for_selector(wait)
    def order(name):a.locator('.deal').get_by_role('button',name=name).click()
    assert a.goto(origin+'/').status==200
    a.wait_for_selector('.today');visit('simulator','.desk .plot svg')
    capture('desk')
    # A month of days as candles, or the last day in sixteen steps.
    click('Candles');assert a.locator('.body').count()==31
    click('Day');assert a.locator('.body').count()==16
    # On a phone the order panel sits below the chart, one tap away.
    if width<=768:
     trade=a.get_by_role('button',name='Trade',exact=True);assert trade.bounding_box()['y']+44<=800
     trade.click();a.wait_for_function("()=>{const r=document.querySelector('.deal').getBoundingClientRect();return r.top>0&&r.bottom<700}")
    plot=a.locator('.plot')
    assert plot.get_attribute('role')=='slider'
    plot.press('Home');assert plot.get_attribute('aria-valuenow')=='1'
    plot.press('ArrowRight');assert plot.get_attribute('aria-valuenow')=='2'
    plot.press('End');assert plot.get_attribute('aria-valuenow')=='16'
    click('Week');assert a.locator('.body').count()==5
    plot.click(position=dict(x=16,y=70));assert plot.get_attribute('aria-valuenow')=='1'
    a.locator('.companies button').nth(1).click()
    assert 'Cove Marine' in a.locator('.chart h2').inner_text() and a.locator('.body').count()==5
    before=account()
    shares=a.get_by_label('Number of shares')
    shares.fill('9999');a.get_by_text('Your cash covers').wait_for();assert a.locator('.deal .primary').is_disabled()
    shares.fill('0.5')
    # Nothing is sent while you make up your mind. The button says exactly what it will do.
    assert account()==before
    capture('order')
    order('Buy 0.5 COVE · $');a.locator('.receipt').get_by_text('Bought 0.5 COVE at $').wait_for()
    assert account()['positions']['COVE']['units']==500
    order('Sell all 0.5 · $');a.locator('.receipt').get_by_text('Sold 0.5 COVE at $').wait_for()
    assert not account()['positions']
    click('+1 day')
    a.locator('.head .time').get_by_text('Day '+str(before['day']+1),exact=True).wait_for()
    after=account()
    assert after['day']==before['day']+1
    # Charts of real prices live under Learn, on the same chart, and can never trade.
    a.get_by_role('link',name='Learn',exact=True).click();click('Charts');click('US history');a.wait_for_selector('.historyView .plot')
    assert 'Market History' in a.locator('.tool').inner_text()
    assert a.locator('.body').count()==16 and not a.locator('.deal,.shares').count()
    assert a.request.post(origin+'/api/history?symbol=AAPL',data={}).status==405
    fit()
    click('CSV replay')
    csv='symbol,date,open,high,low,close,volume\n'
    for i,date in enumerate([2,3,6,7,8,9,10,13,14,15,16,17,20,21,22,23]):
     start=40+i*.15+(i%5)*.18
     end=start+(.32 if i%3 else -.22)
     csv+=f"DEMO,2025-01-{date:02},{start:.2f},{max(start,end)+.18:.2f},{min(start,end)-.16:.2f},{end:.2f},{100+((i*211)%500)}\n"
    a.locator('#bars').set_input_files(dict(name='synthetic.csv',mimeType='text/csv',buffer=csv.encode()))
    for _ in range(15):click('+1 day')
    assert a.locator('.body').count()==16 and not a.locator('.deal,.shares').count()
    capture('synthetic-history')
    click('Live market');a.wait_for_function("()=>document.querySelector('figcaption')?.innerText.includes('IEX')")
    assert '51.55' in a.locator('.head h1').inner_text() and 'IEX' in a.locator('figcaption').inner_text()
    assert 'IEX only' in a.locator('.tool').inner_text() and not a.locator('.deal,.shares').count()
    fit()
    click('SPY');a.get_by_text('Stale',exact=False).first.wait_for()
    click('MSFT');a.get_by_text('IEX unavailable',exact=False).wait_for()
    assert not a.locator('.plot,.head').count()
    assert a.request.post(origin+'/api/iex?symbol=AAPL',data={}).status==405
    assert a.request.post(origin+'/api/lab?mode=live',headers={'Origin':origin},data={}).status==400
    assert account()==after
    visit('mission','.dailyMission')
    if width==360:
     a.locator('[name=daily-choice]').first.check();a.fill('#mission-reason','Follow a synthetic plan.')
     click('Lock decision and reveal')
    a.wait_for_selector('.debrief')
    visit('skills','.academy');click('Journal');a.wait_for_selector('#note-title')
    if width==360:
     a.fill('#note-title','Synthetic plan');a.fill('#note-body','Test my fictional entry before the session.')
     click('Save note')
    a.locator('.journalEntry').first.wait_for()
    visit('simulator','.owned')
    Proxy.active=False
    assert a.request.get(origin+'/api/iex?symbol=AAPL').status==403
    assert a.request.get(origin+'/api/history?symbol=AAPL').status==403
    Proxy.active=True
    print(width,'PASS paper orders and fills, keyboard, source isolation, mock IEX, mission, journal and holdings')
    a.close()
   b.close()
 finally:proc.terminate();proc.wait();h.shutdown()
