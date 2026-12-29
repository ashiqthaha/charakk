"""One game, not three: the kalari, the arena and the simulator share one desk, on every screen size."""
import re
from game_desk import click, desk, see, tap, widths

# The parts of the desk from top to bottom, and the order panel beside or below them.
parts=['.top','.segments','.head','.companies','.chart','.deal','.owned','.dock']
look="""parts=>parts.map(part=>{const el=document.querySelector(part),box=el.getBoundingClientRect(),css=getComputedStyle(el);
 return [part,Math.round(box.left),Math.round(box.width),css.backgroundColor,css.borderRadius,css.borderColor,css.fontFamily];})"""
# Where the Tab key is: whether it can be seen there, and which controls it has not visited yet.
stop="""()=>{const el=document.activeElement,box=el.getBoundingClientRect(),top=document.elementFromPoint(box.left+box.width/2,box.top+Math.min(box.height,innerHeight-box.top)/2);
 el.dataset.met=1;return [el===document.body,box.top>=0&&el.contains(top),el.outerHTML.slice(0,120)];}"""
missed="""()=>[...document.querySelectorAll('a,button,summary,input:not([type=radio])')].filter(e=>e.checkVisibility()&&!e.disabled&&!e.dataset.met).map(e=>e.outerHTML.slice(0,120))"""
def by_keyboard(p):
    for _ in range(140):
        if not p.evaluate(missed):return
        p.keyboard.press('Tab');outside,seen,what=p.evaluate(stop)
        assert outside or seen,('hidden behind something',what)
    raise AssertionError(('never reached',p.evaluate(missed)))
names=lambda scope,role:[re.sub(r'[\d.,%$−+]+','#',n) for n in scope.locator(role).all_inner_texts()]

with desk() as d:
    d.serve()
    for width in widths:
        d.at(1000)
        p=d.signup('one'+str(width),width)
        for symbol in ('KITE','COVE','MOSS'):d.day(p,symbol)
        assert d.post(p,'arena',action=dict(kind='claim',run=d.state(p)['arena']['offer']['run'])).ok
        d.act(p,'new')
        seen={}
        for place,seat,step in (('kalari','Kalari','+10 min'),('arena','Ankathattu',None),('simulator','Simulator','+1 day')):
            d.open(p,'today','.today')
            p.get_by_role('link',name='Play',exact=True).click()
            p.get_by_role('group',name='Where to play').get_by_role('button',name=seat).click()
            root=p.get_by_role('region',name=seat,exact=True);root.locator('.plot svg').wait_for()
            assert p.get_by_role('group',name='Where to play').locator('[aria-pressed=true]').inner_text().startswith(seat)
            # The same worth, clock, race, companies, chart and lists, in the same places and the same clothes.
            assert re.fullmatch(r'\$[\d,]+\.\d\d',root.locator('h1').inner_text()) and root.locator('.head .time b').inner_text()
            assert names(root,'.duel dt')[0]=='You' and 'Sleeper' in names(root,'.duel dt')[1]
            assert [b.split('\n')[0] for b in root.locator('.companies button').all_inner_texts()][:4]==['KITE','COVE','MOSS','LUME']
            assert root.get_by_role('group',name='Chart style').locator('button').all_inner_texts()==['Line','Candles']
            titles=[h for h in root.locator('.cards h3').all_inner_texts()]
            assert titles==['What you own','Your trades','Headlines'],titles
            shape=p.evaluate(look,parts)
            # One order panel: the same exits, the same budgets, the same way to choose shares.
            deal=root.locator('.deal');first=deal.get_by_role('button',name='It’s climbing')
            if first.count():first.click()
            panel=[l for l in deal.locator('legend').all_inner_texts() if l!='Why?'],[re.sub(r'\$[\d.]+','$',t) for t in deal.locator('.four button').all_inner_texts()],deal.locator('.three button').all_inner_texts()
            assert panel==(['Get out if it drops to','Lose at most','Shares'],['$\n−2%','$\n−3%','$\n−5%','No exit\nrisky'],['$3','$5','$10']),panel
            deal.get_by_label('Number of shares').fill('2');deal.get_by_text('You lose about').wait_for()
            d.check(p,'desk-'+place)
            deal.locator('.primary').click()
            if place=='arena':d.at(31000,p)
            see(p,'You own 2 KITE');assert root.locator('.receipt').inner_text().startswith('Bought 2 KITE at $')
            assert root.locator('.owned summary').inner_text().startswith('KITE')
            tap(p,'Half');assert deal.locator('.primary').inner_text().startswith('Sell 1 ')
            assert root.locator('.levels summary').inner_text().startswith('Type your own exit')
            # The chart draws what you paid and where you get out.
            assert sorted(root.locator('.level text:first-child').all_text_contents())==['You paid','Your exit']
            click(p,'Candles');bars=root.locator('.body').count();assert bars>2
            root.locator('.picks button').first.click();assert root.locator('.body').count()<=bars
            click(p,'Line');d.check(p,'held-'+place)
            # Every control can be reached with the Tab key, and none of them hides behind the clock.
            by_keyboard(p)
            seen[place]=shape
            if step:assert root.get_by_role('button',name=step,exact=True).is_enabled() and root.get_by_role('button',name='Play',exact=True).is_enabled()
            else:assert re.match(r'Next price in \d+ s',root.locator('.live').inner_text())
        assert seen['kalari']==seen['arena']==seen['simulator'],seen
        p.context.close()
        print(width,'PASS three games on one desk: same places, sizes, colours, order panel, chart, lists, clock and keyboard')
