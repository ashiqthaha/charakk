"""The long game on screen: the bank, a kept exit, a goal, a whole year, the next one, and real daily closes."""
import json, re, sqlite3, uuid
from game_desk import click, desk, module, repo, see, tap, widths

# Look ahead in the made-up year: when does KITE first fall 2% below its opening price?
year=module("""import {replayQuotes,sleeper} from './lib/lab.ts';import {yearNews} from './vm/kalari-days.mjs';
 const days=Array.from({length:252},(_,i)=>replayQuotes(i+1,1));
 console.log(JSON.stringify({kite:days.map(d=>d[0].cents),cove:days.map(d=>d[1].cents),hold:sleeper(252,1),news:yearNews(1,252)}));""")
exit_cents=round(year['kite'][0]*.98);hit=next(i+1 for i,c in enumerate(year['kite']) if c<=exit_cents)
usd=lambda cents:'$'+format(cents/100,',.2f')

with desk() as d:
    d.serve()
    for width in widths:
        p=d.signup('year'+str(width),width)
        d.open(p,'simulator','.desk .plot svg')
        lab=lambda mode='replay':p.request.get(d.origin+'/api/lab?mode='+mode).json()
        def send(kind,**extra):
            r=p.request.post(d.origin+'/api/lab?mode=replay',headers={'Origin':d.origin},data=dict(kind=kind,id=str(uuid.uuid4()),**extra))
            assert r.ok,r.text();return r.json()['account']
        worth=p.locator('.head h1');mine=p.locator('.duel dd').first;trades=p.get_by_role('region',name='Your trades');bank=p.locator('.bank')
        see(p,'SIMULATOR · YEAR 1',True);assert worth.inner_text()=='$500.00'
        assert not p.get_by_role('group',name='Prices',exact=True).count() # real closes are not switched on here
        # Money you add is not money you made. Once a day.
        bank.locator('summary').click();click(p,'Add $50');see(p,'Added $50')
        p.wait_for_function("()=>document.querySelector('.head h1').textContent==='$550.00'")
        assert mine.inner_text().startswith('0.00%') and p.get_by_role('button',name='Add $50').is_disabled()
        # A loan is not a gain either, and it costs something every day.
        click(p,'Borrow $100');bank.locator('summary',has_text='you owe $100.00').wait_for()
        assert worth.inner_text()=='$550.00' and lab()['account']['cash']==65000 and p.get_by_role('button',name='Borrow $100').is_disabled()
        d.check(p,'bank')
        click(p,'+1 day');see(p,'Loan interest of $0.20 added to your debt');assert worth.inner_text()=='$549.80'
        assert p.get_by_role('button',name='Add $50').is_enabled()
        click(p,'Pay back');see(p,'Paid back $100.20');bank.locator('summary',has_text='you owe').wait_for(state='hidden')
        assert lab()['account']['debt']==0 and worth.inner_text()=='$549.80'
        # An exit and a goal can both be typed, and cleared again.
        p.locator('.companies button',has_text='COVE').click();p.get_by_label('Number of shares').fill('1');tap(p,'Buy 1 COVE');see(p,'You own 1 COVE')
        levels=p.locator('.levels');levels.locator('summary').click()
        p.locator('[name=goal]').fill('1');levels.get_by_role('button',name='Save').click();levels.get_by_role('alert').get_by_text('Your goal must be above $').wait_for()
        p.locator('[name=goal]').fill('999');levels.get_by_role('button',name='Save').click();see(p,'Your goal is $999.00.')
        levels=p.locator('.levels');levels.locator('summary').click();levels.get_by_role('button',name='Clear').click();see(p,'No exit set.')
        assert 'plan' not in lab()['account']['positions']['COVE'];tap(p,'Sell it');see(p,'Sold 1 COVE at $')
        # Starting over takes two taps. The next year brings its own prices.
        p.locator('.again').click();assert lab()['account']['season']==1
        click(p,'Yes, reset to $500');see(p,'SIMULATOR · YEAR 2',True)
        fresh=lab();assert fresh['account']['cash']==50000 and fresh['account']['day']==1 and fresh['quotes'][0]['history']!=year['kite'][:1]
        see(p,'Started a new year with new prices');d.check(p,'year2')
        # The first year again, for the rest of the test: its prices are known here.
        with sqlite3.connect(d.db) as con:
            con.execute("UPDATE practice_account SET saved=json_set(saved,'$.season',1),rev=rev+1 WHERE mode='replay' AND owner=(SELECT id FROM users WHERE username=?)",('year'+str(width),))
        p.reload();see(p,'SIMULATOR · YEAR 1',True)
        p.locator('.companies button',has_text='KITE').click()
        # Time runs by itself, faster on request, and waits as soon as there is something to decide.
        p.get_by_role('button',name='−2%').click();p.get_by_label('Number of shares').fill('10');tap(p,'Buy 10 KITE');see(p,'You promised to sell at '+usd(exit_cents)+'.')
        for _ in range(hit-2-lab()['account']['day']):send('next')
        p.reload();p.locator('.desk .plot svg').wait_for();click(p,'Speed 1×');click(p,'Speed 2×');click(p,'Play')
        asked=p.get_by_role('group',name='Exit reached');asked.wait_for()
        assert lab()['account']['day']==hit and 'You said you’d sell at '+usd(exit_cents) in asked.inner_text()
        assert p.request.post(d.origin+'/api/lab?mode=replay',headers={'Origin':d.origin},data={}).status==400
        d.check(p,'year-exit');asked.get_by_role('button',name='Sell all 10').click();asked.wait_for(state='hidden')
        see(p,'Sold 10 KITE at '+usd(year['kite'][hit-1]));sold=lab()['account'];assert not sold['positions'] and sold['realized']==(year['kite'][hit-1]-year['kite'][0])*10
        assert trades.locator('li').first.locator('b').inner_text()=='−'+usd(-sold['realized'])
        # Headlines are the ones that moved the prices. More than five trades fold away.
        for _ in range(3):
            at=lab()['quotes'][3]['cents'];send('buy',symbol='LUME',quantity='0.5',quoteCents=at);send('sell',symbol='LUME',quantity='0.5',quoteCents=at)
        while lab()['account']['day']<100:send('next')
        p.reload();p.locator('.desk .plot svg').wait_for()
        shown=p.get_by_role('region',name='Headlines').locator('li div').all_inner_texts();assert shown==[e['text'] for e in reversed(lab()['news'])] and shown
        trades.locator('summary').click();count=len(lab()['account']['log']);assert trades.locator('li').count()==count>5
        d.check(p,'year100')
        # The last day. The year is judged against the Sleeper, then a new one begins.
        while lab()['account']['day']<252:send('next')
        p.reload();over=p.get_by_role('region',name='The year is over');over.wait_for()
        final=lab();assert final['hold']==year['hold'] and 'the Sleeper at' in over.inner_text()
        see(p,'LOOK BACK AT THE YEAR',True)
        # Like a finished day: no clock and no orders, just the way on.
        assert not p.locator('.dock,.deal,.bank,.again').count() and trades.is_visible();d.check(p,'year-end')
        assert p.request.post(d.origin+'/api/lab?mode=replay',headers={'Origin':d.origin},data=dict(kind='next',id=str(uuid.uuid4()))).status==422
        click(p,'Start year 2');see(p,'SIMULATOR · YEAR 2',True);over.wait_for(state='hidden');assert worth.inner_text()=='$500.00'
        # Without a connection nothing changes, and it says so.
        p.context.set_offline(True);click(p,'+1 day');see(p,'No connection. Try again when it’s back.');p.context.set_offline(False)
        click(p,'+1 day');see(p,'Day 2',True);assert not p.get_by_text('No connection.').count()
        p.context.close()
        print(width,'PASS deposit, loan and interest, goal and exit typed and cleared, reset, speed, exit reached, headlines, folded trades, year end, next year and lost connection')
    # Real daily closes: the same desk, its own account, one price a day.
    d.serve(CHARAKK_MARKET_ENABLED='true',ALPACA_DATA_KEY='fixture',ALPACA_DATA_SECRET='fixture',NODE_OPTIONS='--import '+(repo/'tests/fixtures/daily.mjs').as_uri())
    for width in widths:
        p=d.signup('real'+str(width),width);d.open(p,'simulator','.desk .plot svg')
        lab=lambda mode:p.request.get(d.origin+'/api/lab?mode='+mode).json()
        kinds=p.get_by_role('group',name='Prices',exact=True);kinds.get_by_role('button',name='Real daily closes').click()
        see(p,'SIMULATOR · REAL CLOSES',True);see(p,'completed daily bars · not real-time')
        assert [b.split('\n')[0] for b in p.locator('.companies button').all_inner_texts()]==['SPY','QQQ','AAPL','MSFT','NVDA']
        # One close a day has no candles, no clock and no loans.
        p.locator('.reading summary').click();see(p,'Every point is the last price of one day.');assert p.locator('.reading th[scope=col]').all_inner_texts()==['When','Close'];p.locator('.reading summary').click()
        assert not p.get_by_role('group',name='Chart style').count() and not p.get_by_role('button',name='Play',exact=True).count() and not p.get_by_role('region',name='Headlines').count()
        p.locator('.bank summary').click();assert not p.get_by_role('button',name='Borrow $100').count();click(p,'Add $50');see(p,'Added $50')
        p.get_by_label('Number of shares').fill('0.5');tap(p,'Buy 0.5 SPY');see(p,'Bought 0.5 SPY at $');see(p,'You own 0.5 SPY');d.check(p,'real')
        click(p,'Refresh prices');p.locator('.desk .plot svg').wait_for();see(p,'You own 0.5 SPY')
        assert lab('daily')['account']['cash']<55000 and lab('replay')['account']['cash']==50000
        # The choice is remembered. Going back finds the year as it was.
        p.reload();see(p,'SIMULATOR · REAL CLOSES',True);kinds.get_by_role('button',name='Made-up year').click();see(p,'SIMULATOR · YEAR 1',True);assert p.locator('.head h1').inner_text()=='$500.00'
        kinds.get_by_role('button',name='Real daily closes').click();see(p,'You own 0.5 SPY');p.context.storage_state(path=str(d.folder/f'real{width}.json'));p.context.close()
    # When the prices are gone, orders are off and the made-up year is one tap away.
    d.serve()
    for width in widths:
        p=d.page(width);state=json.loads((d.folder/f'real{width}.json').read_text());p.context.add_cookies(state['cookies'])
        p.goto(d.origin+'/');p.evaluate("localStorage.setItem('charakk.simulator-mode.v1','daily')");d.open(p,'simulator','.desk')
        see(p,'Daily prices are unavailable right now, so orders are off.');assert not p.locator('.deal').count();d.check(p,'real-off')
        click(p,'Made-up year');see(p,'SIMULATOR · YEAR 1',True);p.locator('.desk .plot svg').wait_for();p.context.close()
        print(width,'PASS real daily closes, separate account, remembered choice, no prices no orders')
