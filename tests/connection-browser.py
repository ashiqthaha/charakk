"""When the connection drops: every screen says so where you tapped and carries on afterwards. Nothing ever counts twice."""
from game_desk import click, desk, module, see, tap, widths

days=module("""import {dayTape,dayKey} from './vm/kalari-days.mjs';
 console.log(JSON.stringify([1,2,3].map(n=>{const d=dayTape(dayKey(n));return {events:d.events,close:Object.fromEntries(d.quotes.map(q=>[q.symbol,q.bars.map(b=>b.candle.close)]))};})))""")
symbol,cut,hit=next((s,round(c[2]*.98),next(i+1 for i,x in enumerate(c) if i>2 and x<=round(c[2]*.98)))
    for s,c in days[2]['close'].items() if any(x<=round(c[2]*.98) for x in c[3:]))
gone='No connection. Try again when it’s back.'
moved='Something changed. Check the current price, then try again.'

with desk() as d:
    d.serve()
    for width in widths:
        p=d.signup('signal'+str(width),width)
        def blocked(**answer):
            p.route('**/api/**',lambda r:r.fulfill(**answer) if answer else r.abort())
        def back():p.unroute('**/api/**')
        # Nothing loads. Each screen says so and offers to try again, and then it does.
        for place,wait in (('today','.today .path'),('kalari','.desk .plot svg'),('simulator','.desk .plot svg'),('learn','.album'),('stories','.story'),
                           ('skills','.syllabus'),('journal','#note-title'),('mission','.dailyMission'),('me','.numbers')):
            blocked()
            d.open(p,place,'[role=alert]');see(p,'No connection' if place not in ('learn','stories','me') else 'could not be loaded.')
            if place=='me':see(p,'No connection.')
            assert not p.get_by_text('Failed to fetch').count() and not p.get_by_text('Load failed').count()
            d.check(p,'lost-'+place);back()
            retry=p.get_by_role('button',name='Try again',exact=True);retry.first.click();p.locator(wait).first.wait_for()
        blocked(status=502,content_type='text/html',body='<html>Bad gateway</html>')
        d.open(p,'simulator','[role=alert]');see(p,'The server isn’t answering. Try again in a moment.');back();click(p,'Try again');p.locator('.desk .plot svg').wait_for()
        # A true story keeps its guess until it can be saved.
        d.open(p,'stories','.story button:not(:disabled)');answer=p.locator('.story .answers button')
        p.context.set_offline(True);answer.first.click();see(p,'Your guess could not be saved. Try again.')
        p.context.set_offline(False);answer.first.click();p.locator('.story [data-right]').wait_for()
        # The clock, an order, a guess: the message appears where the answer would have.
        d.open(p,'kalari','.desk .plot svg');before=d.state(p)
        p.context.set_offline(True)
        click(p,'+10 min');p.locator('.dock').get_by_role('alert').get_by_text(gone).wait_for()
        click(p,'It’s climbing');p.get_by_label('Number of shares').fill('1');tap(p,'Buy 1 KITE');p.locator('.deal').get_by_role('alert').get_by_text(gone).wait_for()
        assert not p.locator('.dock [role=alert]').count()
        p.context.set_offline(False);assert d.state(p)==before
        tap(p,'Buy 1 KITE');see(p,'You own 1 KITE');assert not p.locator('[role=alert]').count()
        while d.state(p)['step']<days[0]['events'][0]['step']:d.act(p,'next')
        p.reload();news=p.get_by_role('group',name='New headline');news.wait_for()
        p.context.set_offline(True);news.get_by_role('button',name='Down').click();news.get_by_role('alert').get_by_text(gone).wait_for();d.check(p,'lost-headline')
        p.context.set_offline(False);news.get_by_role('button',name='Down').click();news.wait_for(state='hidden');assert len(d.state(p)['calls'])==1
        # The end of the day, and the next morning.
        while not d.state(p).get('final'):
            v=d.state(p);d.act(p,'sell',symbol=v['hit'][0],shares=1) if v['hit'] else d.act(p,'next')
        p.reload();report=p.get_by_role('region',name='Day report');report.wait_for()
        p.context.set_offline(True);click(p,'Start day 2');report.get_by_role('alert').get_by_text(gone).wait_for()
        p.evaluate("location.hash='today'");p.locator('.hero .primary').click();p.locator('.hero [role=alert]').get_by_text(gone).wait_for();d.check(p,'lost-morning')
        p.context.set_offline(False);p.locator('.hero .primary').click();see(p,'KALARI · DAY 2',True)
        # An exit is reached. The promise waits until it can be kept.
        d.day(p);d.act(p,'new');d.act(p,'buy',symbol=symbol,shares=1,why='dip',exit=cut)
        while d.state(p)['step']<hit:d.act(p,'next')
        p.reload();asked=p.get_by_role('group',name='Exit reached');asked.wait_for()
        p.context.set_offline(True);asked.get_by_role('button',name='Sell it').click();asked.get_by_role('alert').get_by_text(gone).wait_for()
        p.context.set_offline(False);asked.get_by_role('button',name='Break my word and hold').click();asked.wait_for(state='hidden')
        see(p,'You held on past your exit at');held=d.state(p);assert held['positions'][symbol]['broken'] and held['habits']['word'] is False
        # Starting over in the middle of a day takes two taps, and never counts.
        again=p.locator('.again');again.click();assert d.state(p)['rev']==held['rev'];p.context.set_offline(True);again.click()
        p.locator('.dock [role=alert],.deal [role=alert]').get_by_text(gone).wait_for();p.context.set_offline(False);assert d.state(p)==held
        again.click();see(p,'KALARI · DAY 3 · PRACTICE',True);fresh=d.state(p)
        assert fresh['practice'] and fresh['step']==3 and not fresh['positions'] and not fresh['trades'] and fresh['cash']==50000
        see(p,'Practice. This day doesn’t count.');d.check(p,'practice');click(p,'Start the next day');see(p,'KALARI · DAY 4',True)
        d.open(p,'me','.leave');p.context.set_offline(True);p.locator('#public-name').fill('Quiet Heron');click(p,'Save profile');see(p,gone);p.context.set_offline(False)
        click(p,'Save profile');see(p,'Profile saved.')
        # The order arrived and only the answer got lost. Tapping again never buys twice.
        def answer_lost():
            def swallow(route):
                if route.request.method=='POST':route.fetch()
                route.abort()
            p.route('**/api/**',swallow)
        year=lambda:p.request.get(d.origin+'/api/lab').json()['account']
        d.open(p,'simulator','.desk .plot svg');answer_lost();click(p,'+1 day');see(p,gone);assert year()['day']==2
        back();click(p,'+1 day');see(p,'Day 2',True);assert year()['day']==2 and not p.locator('[role=alert]').count()
        p.get_by_label('Number of shares').fill('1.5');answer_lost();tap(p,'Buy 1.5 KITE');see(p,gone);back()
        tap(p,'Buy 1.5 KITE');see(p,'You own 1.5 KITE');assert year()['positions']['KITE']['units']==1500
        # The same order on purpose is a new order.
        click(p,'Buy more KITE');p.get_by_label('Number of shares').fill('1.5');tap(p,'Buy 1.5 KITE');see(p,'You own 3 KITE')
        d.open(p,'kalari','.desk .plot svg');click(p,'It’s climbing');p.get_by_label('Number of shares').fill('1')
        answer_lost();tap(p,'Buy 1 KITE');see(p,gone);back();tap(p,'Buy 1 KITE');see(p,moved);see(p,'You own 1 KITE');assert len(d.state(p)['trades'])==1
        d.open(p,'journal','#note-title');p.fill('#note-title','Lost letter');p.fill('#note-body','Sent twice, kept once.')
        answer_lost();p.locator('.journal .primary').click();see(p,gone);back();p.locator('.journal .primary').click();see(p,'Journal entry saved.')
        assert [n['title'] for n in p.request.get(d.origin+'/api/academy').json()['journal']]==['Lost letter']
        # A second tab moves the year on. The first one catches up instead of getting stuck on old prices.
        d.open(p,'simulator','.desk .plot svg');other=p.context.new_page();other.set_default_timeout(9000)
        other.goto(d.origin+'/#simulator');other.locator('.desk .plot svg').wait_for();click(other,'+1 day');see(other,'Day 3',True);other.close()
        p.locator('.companies button',has_text='MOSS').click();p.get_by_label('Number of shares').fill('1');tap(p,'Buy 1 MOSS');see(p,moved);see(p,'Day 3',True)
        tap(p,'Buy 1 MOSS');see(p,'You own 1 MOSS')
        # A connection that goes silent is a lost connection too.
        p.clock.install();p.route('**/api/**',lambda r:None);click(p,'+1 day');p.clock.fast_forward(16000);see(p,gone);back();click(p,'+1 day');see(p,'Day 4',True)
        # The sign-in ends after a week. Every screen leads back to it.
        for place in ('simulator','journal','mission','me'):
            d.open(p,'today','.today .path');saved=p.context.cookies();p.context.clear_cookies()
            p.evaluate("place=>{location.hash=place;}",place)
            p.get_by_role('button',name='Sign in',exact=True).wait_for();assert p.url==d.origin+'/login';p.context.add_cookies(saved)
        p.context.close()
        print(width,'PASS lost connection on every screen, retry, clock, order, guess, report, next morning, exit, broken promise, restart in mid-day and profile')
        print(width,'PASS lost answers never count twice, second tab, silent connection and ended sign-in')
