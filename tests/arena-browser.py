"""The live arena on a clock the test moves: earn the seat, trade, leave, rest, fall and come back."""
import json, sqlite3, time
from game_desk import click, desk, module, see, start_ms, widths

minute=60000
# Which company is first to touch an exit 2% below its price at 10:00, and when? Only the test may look ahead.
symbol,exit_cents,hit=module(f"""import {{crossed,lastPrice,clock}} from './vm/arena-timeline.mjs';
 const at={start_ms}+1000,first=['KITE','COVE','MOSS','LUME'].map(s=>{{const exit=Math.round(lastPrice(s,at,clock)*.98);
  return [s,exit,crossed(s,exit,{start_ms}+30000,at+10*86400000,clock)];}}).filter(x=>x[2]).sort((a,b)=>a[2].filledMs-b[2].filledMs)[0];
 console.log(JSON.stringify(first));""")
usd=lambda cents:'$'+format(cents/100,',.2f')

with desk() as d:
    d.serve()
    for width in widths:
        d.at(1000)
        a=d.signup('runner'+str(width),width);b=d.signup('other'+str(width),width)
        book=lambda p:d.state(p)['arena']
        send=lambda p,**action:d.post(p,'arena',action=action)
        # Two clean days are not enough. The third opens the gate, and the best one sets the stake.
        for p in (a,b):
            earned=[d.day(p),d.day(p,'COVE')]
            assert not book(p)['offer'] and send(p,kind='claim',run=earned[0]['run']).status==409
            earned.append(d.day(p,'MOSS',clean=False));assert not book(p)['offer']
            earned.append(d.day(p,'LUME'))
        offer=book(a)['offer'];best=max((f for f in earned if f['clean']),key=lambda f:f['equity'])
        assert offer['total']==best['equity'] and offer['day']==best['day']
        assert send(b,kind='claim',run=offer['run']).status==409
        # The offer waits. Another training day cannot take it away.
        d.act(a,'new');assert book(a)['offer']==offer
        a.reload();see(a,'YOU EARNED A SEAT');click(a,'Go to the arena');see(a,'Step onto the platform');d.check(a,'offer')
        click(a,'Enter with '+usd(offer['total']));a.locator('.trading').wait_for()
        entered=book(a)
        assert entered['cash']==offer['total'] and send(a,kind='claim',run=offer['run']).ok and book(a)==entered
        # An order fills at the next real print, never at the price on screen.
        a.locator('.companies button',has_text=symbol).click()
        a.get_by_role('button',name='−2%').click();a.get_by_label('Number of shares').fill('3');click(a,'Order 3 '+symbol)
        see(a,'Waiting for the next trade. This takes up to 30 seconds');d.check(a,'waiting')
        order=book(a)['order'];assert order==dict(symbol=symbol,shares=3,side='buy',submittedMs=start_ms+1000,exit=exit_cents)
        assert send(a,kind='submit',rev=entered['rev'],symbol='KITE',shares=1,side='buy').status==409
        d.at(20000);assert book(a)['order']==order
        d.at(31000,a);see(a,'You own 3 '+symbol)
        filled=book(a)
        assert filled['log'][0]['atMs']==start_ms+30000 and filled['cash']==offer['total']-3*filled['log'][0]['price']
        assert filled['exits'][symbol]==dict(exit=exit_cents,**{'from':start_ms+30000})
        # An exit only moves up.
        assert send(a,kind='exit',rev=filled['rev'],symbol=symbol,exit=exit_cents-1).status==409
        # Cancel before the print, and nothing happens.
        spare=next(s for s in ('KITE','COVE') if s!=symbol);a.locator('.companies button',has_text=spare).click()
        a.get_by_label('Number of shares').fill('1');click(a,'Order 1 '+spare);click(a,'Cancel');see(a,'Order cancelled.')
        # The exit sells on the server while the browser is gone, through a restart.
        a.goto('about:blank');d.at(hit['filledMs']-start_ms+3*minute);d.serve()
        d.open(a,'today','.hero');see(a,'1 thing happened while you were away.');click(a,'Visit the arena')
        away=a.get_by_role('group',name='While you were away');away.wait_for()
        assert 'Your exit sold 3 '+symbol+' at '+usd(hit['price']) in away.inner_text();d.check(a,'away')
        sold=book(a)
        assert sold['log'][0]['auto'] and sold['log'][0]['atMs']==hit['filledMs'] and not sold['positions']
        assert sold['cash']==filled['cash']+3*hit['price'] and hit['price']<=exit_cents
        click(a,'Got it');away.wait_for(state='hidden')
        a.reload();a.locator('.trading').wait_for();assert not away.count()
        # Losing the connection says so, and recovers by itself.
        a.context.set_offline(True);see(a,'No connection. Your exits still work on the server.')
        a.context.set_offline(False);a.get_by_text('No connection.').wait_for(state='hidden')
        # A moment picked on the chart stays put while the chart rolls on, and Escape returns to the latest price.
        clock=lambda offset:a.evaluate("ms=>new Date(ms).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})",start_ms+offset)
        tomorrow=(hit['filledMs']-start_ms)//86400000*86400000+86400000
        chart=a.locator('.dayChart [role=slider]');shows=lambda text:a.wait_for_function(
            "text=>document.querySelector('.dayChart [role=slider]').getAttribute('aria-valuetext').startsWith(text)",arg=text)
        d.at(tomorrow+95*minute,a);shows(clock(tomorrow+95*minute))
        chart.focus();chart.press('ArrowLeft');chart.press('ArrowLeft');picked=chart.get_attribute('aria-valuetext')
        assert picked.startswith(clock(tomorrow+80*minute))
        place=int(chart.get_attribute('aria-valuenow'))
        d.at(tomorrow+116*minute,a);a.wait_for_function("n=>Number(document.querySelector('.dayChart [role=slider]').getAttribute('aria-valuenow'))<n",arg=place)
        assert chart.get_attribute('aria-valuetext')==picked and chart.evaluate('el=>document.activeElement===el')
        chart.press('Escape');shows(clock(tomorrow+116*minute))
        # The market rests at noon and at midnight. An order waits through noon and fills with nobody watching.
        d.at(tomorrow+119*minute+45000,a);assert send(a,kind='submit',rev=book(a)['rev'],symbol='KITE',shares=1,side='buy').ok
        d.at(tomorrow+121*minute,a);see(a,'RESTING');see(a,'Your order goes in when it opens at '+clock(tomorrow+130*minute));d.check(a,'resting')
        assert book(a)['order'];a.goto('about:blank');d.at(tomorrow+130*minute+1000)
        for _ in range(60):
            with sqlite3.connect(d.db) as con:saved=json.loads(con.execute('SELECT saved FROM arena_sample_book WHERE owner=(SELECT id FROM users WHERE username=?)',('runner'+str(width),)).fetchone()[0])
            if not saved['order']:break
            time.sleep(.1)
        assert saved['log'][0]['atMs']==start_ms+tomorrow+130*minute and saved['positions']=={'KITE':1}
        d.open(a,'arena','.trading');see(a,'Bought 1 KITE at '+usd(saved['log'][0]['price']));click(a,'Got it')
        d.at(tomorrow+86400000+121*minute,a);see(a,'Orders open again at '+clock(tomorrow+130*minute))
        assert send(a,kind='submit',rev=book(a)['rev'],symbol='KITE',shares=1,side='buy').status==409
        # An open order ends with its day.
        tomorrow+=86400000
        late=tomorrow+(13*60+49)*minute+31000
        d.at(late,a);assert send(a,kind='submit',rev=book(a)['rev'],symbol='KITE',shares=1,side='buy').ok
        d.at(late+30000,a);see(a,'Order expired at the close. Nothing was bought or sold.')
        assert not book(a)['order'] and book(a)['positions']=={'KITE':1}
        # Knocked down: only a clean day finished after entering earns a fresh stake.
        d.at(tomorrow+86400000+1000)
        with sqlite3.connect(d.db) as con:
            con.execute('UPDATE arena_sample_balance SET cash=20000 WHERE owner=(SELECT id FROM users WHERE username=?)',('runner'+str(width),))
        a.reload();see(a,'KNOCKED DOWN');see(a,'Down to '+usd(book(a)['equity'])+'. It happens.');assert not book(a)['offer'];d.check(a,'down')
        click(a,'Train in the kalari');d.day(a,'KITE',clean=False);assert not book(a)['offer']
        d.day(a,'KITE');d.open(a,'today','.hero');a.reload();see(a,'SECOND CHANCE');d.check(a,'second')
        click(a,'Go to the arena');see(a,'Back on your feet');a.locator('.hero .primary').click();a.locator('.trading').wait_for()
        again=book(a)
        assert again['cash']==again['stake']['amount']>25000 and again['falls']==1 and not again['log']
        # Nobody else was touched.
        assert book(b)['offer']==dict(offer,run=book(b)['offer']['run']) and not book(b)['receipt']
        # And everyone trades the same market.
        assert send(b,kind='claim',run=book(b)['offer']['run']).ok and book(b)['market']==book(a)['market']
        d.open(a,'me','.leave');click(a,'Sign out');a.wait_for_url('**/login')
        assert a.request.post(d.origin+'/api/kalari',headers={'Origin':d.origin},data={}).status==401
        d.check(b);a.context.close();b.context.close()
        print(width,'PASS three clean days, lasting offer, late fill, cancel, exit while away, restart, offline, chart by keyboard, noon rest, expiry, fall, second chance and one shared market')
