"""The training day on screen: guess the news, plan an exit, keep your word, read the report."""
from game_desk import click, desk, module, see, widths

# The test may look ahead in the published tape. A player never can.
days=module("""import {dayTape,dayKey} from './vm/kalari-days.mjs';
 console.log(JSON.stringify([1,2,3].map(n=>{const d=dayTape(dayKey(n));return {length:d.length,title:d.title,events:d.events,
  close:Object.fromEntries(d.quotes.map(q=>[q.symbol,q.bars.map(b=>b.candle.close)]))};})))""")
usd=lambda cents:'$%.2f'%(cents/100)
# The first company whose -2% exit is reached later on day 1, so the promise can be tested.
symbol,bought,exit_cents,hit=next((s,c[2],round(c[2]*.98),next(i+1 for i,x in enumerate(c) if i>2 and x<=round(c[2]*.98)))
    for day in days[2:] for s,c in day['close'].items() if any(x<=round(c[2]*.98) for x in c[3:]))

with desk() as d:
    d.serve()
    for width in widths:
        p=d.signup('runner'+str(width),width)
        other=d.signup('other'+str(width),width)
        v=d.state(p)
        assert v['step']==3 and all(len(q['bars'])==3 for q in v['quotes'])
        # Nothing about the rest of the day leaves the server.
        assert not {'tape','final','kind','title','takeaway','star'}&set(v) and str(days[0]['events'][0]['text']) not in str(v)
        click(p,'Start day 1');p.locator('.dayChart').wait_for();see(p,'Tap the companies, then press Play')
        d.check(p,'day')
        # A buy needs a reason, and says what it risks before it is sent.
        form=p.get_by_role('form',name='Buy KITE')
        assert form.locator('button.wide').is_disabled() and form.locator('button.wide').inner_text()=='Pick a reason first'
        click(p,'No exit risky');see(p,'Without an exit, all of it is at risk.')
        form.get_by_role('button',name='−3%').click();click(p,'It’s climbing');click(p,'$3')
        p.get_by_label('Number of shares').fill('9999');see(p,'Your cash covers')
        assert form.locator('button.wide').is_disabled()
        p.get_by_label('Number of shares').fill('2');see(p,'You lose about')
        price=v['quotes'][0]['cents']
        form.locator('button.wide').click();see(p,'You own 2 KITE')
        held=d.state(p)
        assert held['positions']['KITE']=={'units':2000,'cost':2*price,'exit':round(price*.97),'why':'trend'} and held['cash']==50000-2*price
        # A second tab moved time on. The old tab may not trade at the old price.
        d.act(p,'next')
        click(p,'Sell all 2');see(p,'Something changed. Check the current price, then try again.')
        assert d.state(p)['positions']==held['positions'] and p.locator('.clock h1').inner_text()=='10:10'
        # Time runs until a headline asks for a guess.
        first=days[0]['events'][0]['step']
        p.get_by_role('button',name='Speed 1×').click();p.get_by_role('button',name='Speed 2×').click();click(p,'Keep playing')
        news=p.get_by_role('group',name='New headline');news.wait_for(timeout=20000)
        assert d.state(p)['step']==first and days[0]['events'][0]['text'] in news.inner_text()
        d.check(p,'headline')
        news.get_by_role('button',name='Up',exact=True).click();news.wait_for(state='hidden')
        see(p,'You said “up”.')
        call=d.state(p)['calls'];assert call==[dict(step=first,symbol=days[0]['events'][0]['symbol'],call='up')]
        # The page may close and the server may restart. The day waits.
        saved=d.state(p);d.serve();d.open(p,'kalari','.dayChart');d.open(other,'kalari','.dayChart')
        assert d.state(p)==saved and not d.state(other)['positions'] and d.state(other)['step']==3
        while d.state(p)['step']<days[0]['length']-1:d.act(p,'next')
        p.reload();p.locator('.dayChart').wait_for();click(p,'+10 min')
        # The report judges the decision and the result separately.
        report=p.get_by_role('region',name='Day report');report.wait_for()
        final=d.state(p)['final']
        assert final['clean'] and final['title']==days[0]['title'] and report.get_by_text('Clean day',exact=True).is_visible()
        assert report.get_by_text(final['title'],exact=True).is_visible() and report.get_by_text('IT HAPPENED FOR REAL').is_visible()
        assert d.state(p,'/rounds')['rounds'][0]['run']==final['run'] and not d.state(other,'/rounds')['rounds']
        d.check(p,'report')
        # Going back over a day is practice. It never counts.
        click(p,'Try this day again');click(p,'Yes, replay it for practice');see(p,'PRACTICE, DOESN’T COUNT')
        assert d.state(p)['practice'] and d.state(p)['path']['clean']==1
        click(p,'Leave practice and start the next day');p.get_by_text('DAY 2',exact=True).wait_for()
        # Day 3 reaches an exit. Time stops until the promise is kept or broken.
        d.day(p)
        p.reload();click(p,'Start day 3');p.get_by_text('DAY 3',exact=True).wait_for()
        assert next(q['cents'] for q in d.state(p)['quotes'] if q['symbol']==symbol)==bought
        d.act(p,'buy',symbol=symbol,shares=3,why='dip',exit=exit_cents)
        while d.state(p)['step']<hit-1:d.act(p,'next')
        p.reload();p.locator('.dayChart').wait_for()
        for _ in range(3):
            skip=p.get_by_role('button',name='Skip',exact=True)
            if not skip.count():break
            skip.click()
        click(p,'+10 min')
        promise=p.get_by_role('group',name='Exit reached');promise.wait_for()
        assert 'You said you’d sell at '+usd(exit_cents) in promise.inner_text() and d.post(p,'next').status==422
        d.check(p,'promise')
        click(p,'Sell all 3');promise.wait_for(state='hidden')
        sold=d.state(p)['trades'][-1]
        assert sold['kept'] and sold['price']==days[2]['close'][symbol][hit-1] and not d.state(p)['positions']
        # Two requests at once: one step, one conflict.
        now=d.state(p)
        assert sorted(p.evaluate("""async body=>Promise.all([0,1].map(async()=>(await fetch('/api/kalari',{method:'POST',
            headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).status))""",dict(kind='next',run=now['run'],rev=now['rev'])))==[200,409]
        while not d.state(p).get('final'):d.act(p,'next')
        # Everything adds up on the album and on Me.
        d.open(p,'learn','.album');see(p,'You’ve met 3 of 21 kinds of days.')
        d.open(p,'me','.versus');see(p,'1 of 1');p.get_by_text('Finished days',exact=True).click();see(p,'Day 3 · '+days[2]['title'])
        d.check(p,'me')
        click(p,'Sign out');p.wait_for_url('**/login')
        assert all(p.request.get(d.origin+path).status==401 for path in ('/api/kalari','/api/kalari/rounds','/api/kalari/record'))
        p.context.close();other.context.close()
        print(width,'PASS reasons, risk, stale tab, headline, restart, report, practice, exit kept, race, album, isolation and sign out')
