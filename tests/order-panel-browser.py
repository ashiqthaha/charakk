"""Every control of the order panel, pressed the same way in the kalari, the arena and the simulator."""
import re
from game_desk import click, desk, see, tap, widths

money=lambda text:round(float(re.search(r'\$([\d,]+\.\d\d)',text)[1].replace(',',''))*100)

with desk() as d:
    d.serve()
    for width in widths:
        now=1000;d.at(now)
        p=d.signup('panel'+str(width),width)
        for symbol in ('KITE','COVE','MOSS'):d.day(p,symbol)
        assert d.post(p,'arena',action=dict(kind='claim',run=d.state(p)['arena']['offer']['run'])).ok
        d.act(p,'new')
        for place in ('kalari','arena','simulator'):
            d.open(p,place,'.desk .plot svg')
            deal=p.locator('.deal');shares=p.get_by_label('Number of shares');main=deal.locator('.primary')
            own=lambda:p.locator('.owned summary').all_inner_texts()
            def settle(text):
                """In the arena an order waits for the next price."""
                global now
                if place=='arena':
                    p.get_by_role('region',name='Waiting order').wait_for();now+=30000;d.at(now,p)
                p.locator('.receipt').get_by_text(text).wait_for()
            p.locator('.companies button',has_text='COVE').click()
            assert 'Cove Marine' in p.locator('.chart h2').inner_text()
            if place=='kalari':
                assert main.is_disabled() and main.inner_text()=='Pick a reason first'
                for why in ('The news','It dropped and looks cheap','Just a feeling','It’s climbing'):
                    click(p,why);assert deal.get_by_role('button',name=why).get_attribute('aria-pressed')=='true'
            # The tighter the exit and the smaller the budget, the smaller the loss. It is always written out.
            click(p,'No exit risky');see(p,'Without an exit, all of it is at risk.')
            assert not deal.get_by_text('Lose at most').count()
            for cut in (2,3,5):
                deal.get_by_role('button',name=f'−{cut}%').click()
                for budget in (3,5,10):
                    click(p,f'${budget}')
                    assert money(deal.locator('.risk').inner_text())<=budget*100 and main.is_enabled()
            assert deal.get_by_role('button',name='−5%').get_attribute('aria-pressed')=='true'
            price=money(p.locator('.companies button',has_text='COVE').text_content())
            # Type, tap, press an arrow key or slide. More than the cash allows cannot be sent.
            step=.1 if place=='simulator' else 1
            shares.fill('4');click(p,'More shares');assert float(shares.input_value())==4+step
            click(p,'Fewer shares');assert float(shares.input_value())==4
            shares.press('ArrowUp');shares.press('ArrowUp');shares.press('ArrowDown');assert float(shares.input_value())==4+step
            p.get_by_label('Slide to choose shares').fill('5');assert shares.input_value()=='5'
            for wrong,why in (('','Enter'),('0','Enter'),('abc','Enter'),('99999','Your cash covers')):
                shares.fill(wrong);assert main.is_disabled() and main.inner_text().startswith(why),(wrong,main.inner_text())
            if place!='simulator':shares.fill('1.5');assert main.is_disabled() and main.inner_text()=='Enter whole shares'
            shares.fill('4');assert money(main.inner_text())==4*price
            main.click();settle('Bought 4 COVE at $')
            see(p,'You own 4 COVE');assert len(own())==1 and re.sub(r'\s+',' ',own()[0]).startswith('COVE 4 $')
            # Buying more keeps the exit, and says what you will own then.
            click(p,'Buy more COVE');click(p,'Back');click(p,'Buy more COVE')
            assert not deal.get_by_text('Get out if it drops to').count()
            if place=='kalari':click(p,'It’s climbing')
            shares.fill('2');assert deal.locator('.after').inner_text().startswith('Then you own 6 for $')
            main.click();settle('Bought 2 COVE at $');see(p,'You own 6 COVE')
            # Your own exit. A wrong price is refused with the reason, before anything is sent.
            levels=deal.locator('.levels');levels.locator('summary').click();field=p.locator('[name=exit]')
            price=money(p.locator('.companies button',has_text='COVE').text_content())
            promised=money(deal.locator('p',has_text='sell' if place!='arena' else 'Sells').inner_text().split('sell at' if place!='arena' else 'by itself at')[1])
            assert field.input_value()==f'{promised/100:.2f}'
            field.fill(f'{price/100+1:.2f}');levels.get_by_role('button',name='Save').click();levels.get_by_role('alert').get_by_text('Your exit must be below $').wait_for()
            if place!='simulator':
                field.fill(f'{promised/100-.5:.2f}');levels.get_by_role('button',name='Save').click();levels.get_by_role('alert').get_by_text('An exit only moves up.').wait_for()
            mine=promised+(price-promised)//4;field.fill(f'{mine/100:.2f}');levels.get_by_role('button',name='Save').click()
            says=('Sells by itself at $%.2f or lower.' if place=='arena' else 'You promised to sell at $%.2f.')
            see(p,says%(mine/100));d.check(p,'panel-'+place)
            assert p.locator('.level text:first-child',has_text='Your exit').count()==1
            # One tap raises it further, when the price leaves room for that.
            raises=deal.get_by_role('button',name=re.compile('^Move exit'))
            if raises.count():
                target=money(raises.last.inner_text());raises.last.click();see(p,says%(target/100));assert target>mine
            # Sell an exact number, then half, then the rest. The promise survives until the last share.
            shares.fill('7');assert main.is_disabled() and main.inner_text()=='You own 6'
            shares.fill('6');click(p,'Fewer shares');shares.fill('2');assert main.inner_text().startswith('Sell 2 · $')
            main.click();settle('Sold 2 COVE at $');see(p,'You own 4 COVE');see(p,'sell at $' if place!='arena' else 'Sells by itself')
            click(p,'Half');assert main.inner_text().startswith('Sell 2 · $');click(p,'All');assert main.inner_text().startswith('Sell all 4 · $')
            click(p,'Half');main.click();settle('Sold 2 COVE at $');see(p,'You own 2 COVE')
            main.click();settle('Sold 2 COVE at $');p.get_by_role('form',name='Buy COVE').wait_for()
            assert not own();see(p,'Only cash for now.')
            # Five orders, five lines, newest first, each sale with its result.
            trades=p.get_by_role('region',name='Your trades');lines=[l for l in trades.locator('li').all_text_contents() if 'COVE at' in l]
            assert [re.search(r'(Bought|Sold) \d',l)[0] for l in lines][:5]==['Sold 2','Sold 2','Sold 2','Bought 2','Bought 4'],lines
            assert trades.locator('li',has_text='Sold').locator('b').count()==3
            d.check(p,'sold-'+place)
        p.context.close()
        print(width,'PASS every control of the order panel: reasons, exits, budgets, shares by hand, tap, key and slider, buying more, own exit, raising it, exact, half and full sales, in all three games')
