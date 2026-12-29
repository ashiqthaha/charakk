"""Run after npm run build. Loopback-only closed pilot with disposable password accounts."""
import json,math,os,sqlite3,tempfile,subprocess,hashlib,secrets,uuid
from playwright.sync_api import sync_playwright

# The first three COVE prices of a new account's year. The sums below are worked out here, not read from the page.
p1,p2,p3=json.loads(subprocess.check_output(['node','--input-type=module','-e',"""import {replayQuotes} from './lib/lab.ts';
 console.log(JSON.stringify([1,2,3].map(day=>replayQuotes(day,1).find(q=>q.symbol==='COVE').cents)));"""],stderr=subprocess.DEVNULL))
usd=lambda cents:f'${cents/100:,.2f}'
sign=lambda n:'+' if n>0 else '−' if n<0 else ''
delta=lambda now,base:f"{sign(now-base)}{usd(abs(now-base))} ({sign(round((now/base-1)*10000))}{abs(now/base-1)*100:.2f}%)"
cost=math.ceil(p1/2)+math.ceil(p2*1.25)
# The exit or the goal sits halfway to the third price, so day 3 reaches it.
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
    assert not a.evaluate("""[...document.querySelectorAll('.owned,.line,.deal,.shares,.after,.levels')].some(e=>e.clientWidth && e.scrollWidth>e.clientWidth+1)""")
    if os.getenv('CAPTURES'):a.screenshot(path=os.path.join(os.environ['CAPTURES'],f'{name}-{w}.png'))
   sides="()=>{const box=document.querySelector('.deal').getBoundingClientRect();return [box.top,box.bottom];}"
   deal=a.locator('.deal');shares=a.get_by_label('Number of shares')
   def order(name):
    """Send an order. The panel stays in place, by its top or by its bottom when the receipt needs a second line."""
    button=deal.get_by_role('button',name=name)
    button.evaluate("e=>e.scrollIntoView({block:'center'})")
    edges=a.evaluate(sides);button.click();return edges
   def receipt(text,edges):
    a.locator('.receipt').get_by_text(text).wait_for()
    a.wait_for_function("was=>("+sides+")().some((edge,i)=>Math.abs(edge-was[i])<3)",arg=edges)
   def tomorrow(day):
    click('+1 day');a.locator('.head .time').get_by_text('Day '+str(day),exact=True).wait_for()
   login('practice'+str(w))
   assert a.request.post(origin+'/signup',form={},headers={'Origin':origin}).status==403
   a.locator('.companies button').nth(1).click()
   deal.get_by_role('button',name='No exit').click()
   # Type, tap, press an arrow key or slide.
   shares.fill('0.5');click('More shares');assert shares.input_value()=='0.6'
   shares.press('ArrowDown');assert shares.input_value()=='0.5'
   slide=a.get_by_label('Slide to choose shares');slide.scroll_into_view_if_needed();box=slide.bounding_box()
   a.mouse.move(box['x']+20,box['y']+22);a.mouse.down();a.mouse.move(box['x']+box['width']*.6,box['y']+22,steps=4);a.mouse.up()
   most=math.floor(5000000/p1)/100
   assert .5*most<float(shares.input_value())<.7*most
   shares.fill('0.5');receipt('Bought 0.5 COVE at '+usd(p1)+'.',order('Buy 0.5 COVE'))
   tomorrow(2)
   click('Candles');click('Week');a.locator('.chart summary').click()
   click('Buy more COVE');shares.fill('1.25')
   assert deal.locator('.after').inner_text()==f'Then you own 1.75 for {usd(cost)}, about {usd(math.floor(cost/1.75+.5))} each.'
   capture('repeat')
   receipt('Bought 1.25 COVE at '+usd(p2)+'.',order('Buy 1.25 COVE'))
   assert a.locator('.chart details[open]').count() and a.locator('.body').count()==5
   assert 'Cove Marine' in a.locator('.chart h2').inner_text()
   own=a.locator('.owned details');own.locator('summary').click()
   assert own.locator('.buys b').all_text_contents()==['1.25 × '+usd(p2),'0.5 × '+usd(p1)]
   facts=lambda:dict(zip(own.locator('dt').all_text_contents(),own.locator('dd').all_text_contents()))
   assert facts()=={'Average price':usd(math.floor(cost/1.75+.5)),'You paid':usd(cost),'Gain or loss':delta(math.floor(p2*1.75),cost)}
   deal.locator('summary').click()
   a.fill('[name=goal]',str(plan['target']/100));a.fill('[name=exit]',str(plan['stop']/100));click('Save')
   a.get_by_text('Your goal is '+usd(plan['target'])+'.').wait_for()
   assert facts()['Your exit']==usd(plan['stop']) and facts()['Your goal']==usd(plan['target'])
   before=account()
   # Choosing a number sends nothing.
   shares.fill('0.25');assert account()==before
   shares.fill('1.751');assert deal.locator('.primary').is_disabled()
   shares.fill('0.25');receipt('Sold 0.25 COVE at '+usd(p2)+'.',order('Sell 0.25'))
   assert own.evaluate('e=>e.open')
   row=account()['positions']['COVE']
   assert row['units']==1500 and row['cost']==cost-round(cost/7) and row['plan']==plan
   # Day 3 reaches a level. Nothing is sold until the player says so.
   a.reload();a.wait_for_selector('.plot');tomorrow(3)
   goal=p3>p2;ask=a.get_by_role('group',name='Goal reached' if goal else 'Exit reached');ask.wait_for()
   assert account()['positions']['COVE']==row and a.get_by_role('button',name='+1 day').count()==0
   a.evaluate('scrollTo(0,0)');capture('decide')
   ask.get_by_role('button',name='Let it run' if goal else 'Break my word and hold').click();ask.wait_for(state='hidden')
   kept=account()['positions']['COVE']
   assert kept['units']==1500 and kept['plan']==({'stop':plan['stop']} if goal else {'target':plan['target']})
   a.locator('.owned').evaluate("e=>e.scrollIntoView({block:'start'})");capture('position')
   a.goto(origin+'/#me');click('Sign out');a.wait_for_url('**/login')
   login('second'+str(w));assert account()['positions']=={}
   a.locator('.owned').get_by_text('Only cash for now.').wait_for();assert not a.locator('.owned details').count()
   print(w,'PASS password, two buys, slider, rounding, partial sell, scroll, exit and goal, decision and isolation')
   a.close()
  b.close()
 finally:proc.terminate();proc.wait()
