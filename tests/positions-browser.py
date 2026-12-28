"""Run after npm run build. Loopback-only closed pilot with disposable password accounts."""
import json,math,os,sqlite3,tempfile,subprocess,hashlib,secrets,uuid
from playwright.sync_api import sync_playwright

# The first three LUMA prices of a new account's year. The sums below are worked out here, not read from the page.
p1,p2,p3=json.loads(subprocess.check_output(['node','--input-type=module','-e',"""import {replayQuotes} from './lib/lab.ts';
 console.log(JSON.stringify([1,2,3].map(day=>replayQuotes(day,1).find(q=>q.symbol==='LUMA').cents)));"""],stderr=subprocess.DEVNULL))
usd=lambda cents:f'${cents/100:,.2f}'
delta=lambda now,base:f"{'+' if now>base else '−'}{usd(abs(now-base))} ({'+' if now>base else '−'}{abs(now/base-1)*100:.2f}%)"
cost=math.ceil(p1/2)+math.ceil(p2*1.25)
# One of the two reminders sits halfway to the third price, so session 3 reaches it.
level=(p2+p3)//2;plan=dict(stop=level if p3<p2 else p2-500,target=level if p3>p2 else p2+500)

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
    a.wait_for_selector('.today');a.goto(origin+'/#simulator');a.wait_for_selector('.plot')
   def capture(name):
    assert a.evaluate('document.documentElement.scrollWidth')==w
    assert not a.evaluate("""[...document.querySelectorAll('.position,.line,.order,.stepper,.projection')].some(e=>e.clientWidth && e.scrollWidth>e.clientWidth+1)""")
    if os.getenv('CAPTURES'):a.screenshot(path=os.path.join(os.environ['CAPTURES'],f'{name}-{w}.png'))
   def open_order(side,place='.terminal'):
    button=a.locator(place).get_by_role('button',name='Paper '+side,exact=True)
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
   click('Next session');a.locator('.receipt').get_by_text('Advanced to session 2',exact=True).wait_for()
   click('8 steps');a.locator('.candles summary').click()
   y=open_order('buy');a.fill('#qty','1.25')
   ticket=a.locator('.terminal .order')
   assert delta(p2,p1) in ticket.inner_text()
   assert ticket.locator('.projection b').all_text_contents()==['1.75',usd(cost),usd(cost/1.75)]
   capture('repeat')
   click('Review buy');click('Confirm paper buy')
   a.locator('.receipt').get_by_text('Bought 1.25 LUMA',exact=True).wait_for()
   returned(y)
   assert a.locator('.candles details[open]').count() and a.locator('.body').count()==8
   assert 'LUMA' in a.locator('.instrument h2').inner_text()
   a.locator('.position').wait_for()
   a.locator('.position summary').first.click()
   assert a.locator('.fill b').all_text_contents()==['1.25 × '+usd(p2),'0.5 × '+usd(p1)]
   assert a.locator('.pnl span').inner_text()==delta(math.floor(p2*1.75),cost)
   a.locator('.plan summary').click()
   a.fill('[name=target]',str(plan['target']/100));a.fill('[name=stop]',str(plan['stop']/100));click('Save plan')
   a.get_by_text('Plan saved',exact=True).wait_for()
   before=account()
   y=open_order('sell','.position');a.fill('#qty-LUMA','0.25');click('Review sell');click('Close')
   returned(y);assert account()==before
   y=open_order('sell','.position');assert a.input_value('#qty-LUMA')=='0.5'
   a.fill('#qty-LUMA','0.25');click('Review sell');click('Confirm paper sell')
   a.locator('.receipt').get_by_text('Sold 0.25 LUMA').wait_for()
   returned(y)
   assert a.locator('.position details[open]').count()==2
   row=account()['positions']['LUMA']
   assert row['units']==1500 and row['cost']==cost-round(cost/7) and row['plan']==plan
   a.reload();a.wait_for_selector('.plot');click('Next session');a.locator('.receipt').get_by_text('Advanced to session 3',exact=True).wait_for()
   a.locator('.position .levelHit').wait_for()
   assert account()['positions']['LUMA']==row
   a.locator('.position summary').first.click()
   a.evaluate('scrollTo(0,0)');capture('holdings')
   a.locator('.position').evaluate("e=>e.scrollIntoView({block:'start'})");capture('position')
   a.goto(origin+'/#me');click('Sign out');a.wait_for_url('**/login')
   login('second'+str(w));assert account()['positions']=={}
   a.locator('.holdings').wait_for();assert not a.locator('.position').count()
   print(w,'PASS password, two buys, drag, rounding, cancel, partial sell, scroll, plan and isolation')
   a.close()
  b.close()
 finally:proc.terminate();proc.wait()
