"""Run after npm run build. Loopback-only closed pilot with disposable password accounts."""
import os,sqlite3,tempfile,subprocess,hashlib,secrets,uuid
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
 db=tmp+'/practice.sqlite'
 proc=subprocess.Popen(['node','vm/server.mjs'],cwd=os.getenv('DESK_STAGE'),stdout=subprocess.PIPE,
    env=dict(PATH=os.environ['PATH'],PORT='0',CHARAKK_DB=db,CHARAKK_SIGNUPS='closed',CHARAKK_MARKET_ENABLED='false'))
 try:
  origin='http://127.0.0.1:'+proc.stdout.readline().decode().split()[-1]
  b=pw.chromium.launch(executable_path='/usr/bin/chromium')
  for w in (360,390,768,1366):
   a=b.new_page(viewport=dict(width=w,height=800),is_mobile=w<1000,has_touch=w<1000)
   a.set_default_timeout(5000)
   def click(name):a.get_by_role('button',name=name,exact=True).click()
   def account():return a.request.get(origin+'/api/lab').json()['account']
   def login(name):
    password=secrets.token_urlsafe()
    salt=secrets.token_hex(16)
    digest=hashlib.scrypt(password.encode(),salt=salt.encode(),n=32768,r=8,p=1,maxmem=67108864).hex()
    with sqlite3.connect(db) as c:c.execute('INSERT INTO users VALUES (?,?,?,?)',(str(uuid.uuid4()),name,salt,digest))
    a.goto(origin+'/');a.fill('#username',name);a.fill('#password',password);click('Sign in')
    a.wait_for_selector('.plot')
   def capture(name):
    assert a.evaluate('document.documentElement.scrollWidth')==w
    assert not a.evaluate("""[...document.querySelectorAll('.position,.line,.order,.stepper,.projection')].some(e=>e.clientWidth && e.scrollWidth>e.clientWidth+1)""")
    if os.getenv('CAPTURES'):a.screenshot(path=os.path.join(os.environ['CAPTURES'],f'{name}-{w}.png'))
   def open_order(side):
    button=a.get_by_role('button',name='Paper '+side,exact=True)
    button.evaluate("e=>e.scrollIntoView({block:'center'})")
    y=a.evaluate('scrollY')
    button.click()
    return y
   def returned(y):
    a.wait_for_function("y=>Math.abs(window.scrollY-y)<3",arg=y)
    assert not a.locator('dialog[open]').count()
   login('practice'+str(w))
   assert a.request.post(origin+'/signup',form={},headers={'Origin':origin}).status==403
   a.locator('.watch button').nth(1).click()
   y=open_order('buy')
   click('Increase shares');assert a.input_value('#qty')=='0.6'
   a.press('#qty','ArrowDown');assert a.input_value('#qty')=='0.5'
   d=a.locator('.dial').bounding_box()
   a.mouse.move(d['x']+30,d['y']+15);a.mouse.down();a.mouse.move(d['x']+54,d['y']+15);a.mouse.up()
   assert a.input_value('#qty')=='0.7'
   a.fill('#qty','0.5');click('Review buy');click('Confirm paper buy')
   a.locator('.receipt').get_by_text('Bought 0.5 LUMA').wait_for()
   returned(y)
   click('Next session →');a.get_by_text('Advanced to session 2',exact=True).wait_for()
   click('8 steps');a.locator('.candles summary').click()
   y=open_order('buy');a.fill('#qty','1.25')
   # 0.5 x 14046 + ceil(1.25 x 13979) = 24497 cents
   ticket=a.locator('.order')
   assert '-$0.67 (-0.48%)' in ticket.inner_text()
   assert a.locator('.projection b').all_text_contents()==['1.75','$244.97','$139.98']
   capture('repeat')
   click('Review buy');click('Confirm paper buy')
   a.get_by_text('Bought 1.25 LUMA',exact=True).wait_for()
   returned(y)
   assert a.locator('.candles details[open]').count() and a.locator('.body').count()==8
   assert 'LUMA' in a.locator('.instrument h2').inner_text()
   click('Portfolio');a.locator('.position').wait_for()
   a.locator('.position summary').first.click()
   assert a.locator('.fill b').all_text_contents()==['1.25 × $139.79','0.5 × $140.46']
   assert a.locator('.pnl span').inner_text()=='-$0.34 (-0.14%)'
   a.locator('.plan summary').click()
   a.fill('[name=target]','142');a.fill('[name=stop]','135');click('Save plan')
   a.get_by_text('Plan saved',exact=True).wait_for()
   before=account()
   y=open_order('sell');a.fill('#qty-LUMA','0.25');click('Review sell');click('Close')
   returned(y);assert account()==before
   y=open_order('sell');assert a.input_value('#qty-LUMA')=='0.5'
   a.fill('#qty-LUMA','0.25');click('Review sell');click('Confirm paper sell')
   a.locator('.receipt').get_by_text('Sold 0.25 LUMA').wait_for()
   returned(y)
   assert a.locator('.position details[open]').count()==2
   row=account()['positions']['LUMA']
   assert row['units']==1500 and row['cost']==20997 and row['plan']==dict(stop=13500,target=14200)
   a.reload();a.wait_for_selector('.plot');click('Next session →');a.get_by_text('Advanced to session 3',exact=True).wait_for()
   click('Portfolio');a.locator('.levelHit').wait_for()
   assert account()['positions']['LUMA']==row
   a.locator('.position summary').first.click()
   a.evaluate('scrollTo(0,0)');capture('holdings')
   a.locator('.position').evaluate("e=>e.scrollIntoView({block:'start'})");capture('position')
   click('Sign out');a.wait_for_url('**/login')
   login('second'+str(w));assert account()['positions']=={}
   click('Portfolio');assert not a.locator('.position').count()
   print(w,'PASS password, two buys, drag, rounding, cancel, partial sell, scroll, plan and isolation')
   a.close()
  b.close()
 finally:proc.terminate();proc.wait()
