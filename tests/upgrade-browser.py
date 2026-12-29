"""Accounts made by an older release keep everything they own in this one.
Set OLD_STAGE to a built checkout of that release. Two matter: 51d695c, the last before training days, and a506cc9,
which was still the public site when they were finished. Loopback and throwaway data only."""
import os, sqlite3, sys, uuid
from game_desk import click, desk, see, start_ms

old=os.getenv('OLD_STAGE') or sys.exit('Set OLD_STAGE to a built checkout of 51d695c or a506cc9.')
# The first live arena clock came between the two.
clocked=os.path.exists(os.path.join(old,'vm','arena-timeline.mjs'))
usd=lambda cents:'$'+format(cents/100,',.2f')

with desk() as d:
    def rows(table):
        with sqlite3.connect(d.db) as con:return con.execute('SELECT * FROM '+table+' ORDER BY 1,2').fetchall()
    def send(p,path,**body):
        r=p.request.post(d.origin+path,headers={'Origin':d.origin},data=body)
        assert r.ok,(path,body,r.text())
        return r.json()
    def arena(p,kind,**extra):
        v=d.state(p)
        return d.act(p,'arena',action=dict(kind=kind,run=v['run'],rev=v['arena']['rev'],**extra))['arena']
    def won(name,width=360):
        """Under the first rules, one round that ended 10% up opened the arena."""
        p=d.signup(name,width,'.plot');d.act(p,'buy',symbol='COVE',shares=12)
        while not d.state(p).get('final'):d.act(p,'next')
        assert d.state(p)['arena']['offer']['total']==56000
        return p
    # The players leave the old release in different places.
    d.at(1000);d.serve(old)
    idle=d.signup('idle',360,'.plot');d.state(idle)
    holder=d.signup('holder',360,'.plot');d.act(holder,'buy',symbol='KITE',shares=1);d.act(holder,'next')
    jolt=next(q for q in holder.request.get(d.origin+'/api/lab?mode=replay').json()['quotes'] if q['symbol']=='JOLT')
    lab=send(holder,'/api/lab?mode=replay',kind='buy',id=str(uuid.uuid4()),symbol='JOLT',quantity='0.5',quoteCents=jolt['cents'])['account']
    send(holder,'/api/academy',action='journal',id=str(uuid.uuid4()),kind='plan',title='My first plan',note='Buy one share and watch.')
    asked=holder.request.get(d.origin+'/api/mission').json()
    decided=send(holder,'/api/mission',day=asked['day'],choice=asked['choices'][0]['id'],reason='It looked right to me.')
    d.serve(old,CHARAKK_KALARI_V2='on')
    seat=won('seat',1366);manual=won('manual');stocked=won('stocked')
    arena(manual,'claim',choice='settle');arena(manual,'submit',symbol='KITE',shares=1,side='buy')
    arena(stocked,'claim',choice='settle');arena(stocked,'submit',symbol='KITE',shares=2,side='buy')
    while d.state(stocked)['arena']['order']:arena(stocked,'print')
    assert d.state(stocked)['arena']['positions']=={'KITE':2}
    if clocked:
        d.serve(old,CHARAKK_KALARI_V2='on',CHARAKK_ARENA_CLOCK='utc-v1')
        live=won('live')
        arena(live,'claim',choice='settle');arena(live,'submit',symbol='KITE',shares=2,side='buy')
        d.at(31000);assert d.state(live)['arena']['positions']=={'KITE':2}
        arena(live,'submit',symbol='MOSS',shares=1,side='buy')
    before={p:d.state(p) for p in (holder,seat,stocked,*([live] if clocked else []))};tables=d.tables();finished=rows('kalari_rounds')
    # The new release opens the same database a day later.
    d.at(86400000);d.serve();assert d.tables()==tables
    d.open(idle,'today','.hero');see(idle,'Your first trading day');click(idle,'Start day 1');idle.locator('.desk .chart').wait_for()
    # Someone in the middle of a round finds it where they left it.
    d.open(holder,'today','.hero');see(holder,'You left an older session open');click(holder,'Open it');see(holder,'You own 1 KITE')
    now=d.state(holder);assert all(now[k]==before[holder][k] for k in ('run','rev','step','cash','positions','result'))
    click(holder,'+10 min');holder.locator('.head .time').get_by_text('10:20',exact=True).wait_for();d.check(holder,'older')
    d.open(holder,'simulator','.desk');see(holder,'You own 0.5 JOLT');holder.locator('.owned').get_by_text('JOLT').first.wait_for()
    kept=holder.request.get(d.origin+'/api/lab?mode=replay').json()['account']
    assert all(kept[k]==lab[k] for k in lab)
    d.open(holder,'journal','.journalEntry');see(holder,'My first plan')
    d.open(holder,'kalari','.desk .chart');click(holder,'Start day 1 instead');see(holder,'DAY 1')
    # A seat earned under the first rules is still a seat, and leads on to the training days.
    d.open(seat,'today','.hero');see(seat,'Enter Ankathattu with $560.00');click(seat,'Go to the arena')
    click(seat,'Enter with $560.00');seat.locator('.desk').wait_for();assert d.state(seat)['arena']['cash']==56000
    d.check(seat,'older-seat')
    seat.get_by_role('link',name='Today',exact=True).click();see(seat,'Training days are here');click(seat,'Start day 1');see(seat,'DAY 1')
    d.open(seat,'me','.finished');seat.get_by_text('Finished days',exact=True).click();see(seat,'Older session');d.check(seat,'older-me')
    # The hand-cranked arena joins the live market and says so.
    d.open(manual,'arena','.desk');see(manual,'The arena has new prices. Your waiting order was cancelled.')
    book=d.state(manual)['arena'];assert book['cash']==56000 and not book['positions'] and not book['order']
    # Shares sell at the last price that arena showed, and the page says why.
    d.open(stocked,'arena','.desk');book=d.state(stocked)['arena'];sold=book['log'][0]
    away=stocked.get_by_role('group',name='While you were away');away.get_by_text('Sold 2 KITE at '+usd(sold['price'])).wait_for()
    away.get_by_text('The arena has new prices. This was the last old one.').wait_for();d.check(stocked,'older-stocked')
    assert len(book['log'])==1 and not book['positions'] and book['cash']==before[stocked]['arena']['cash']+2*sold['price']
    click(stocked,'Got it');away.wait_for(state='detached')
    if clocked:
        # The first live clock settles its waiting order on its own prices, then joins too.
        d.open(live,'arena','.desk');book=d.state(live)['arena']
        assert [(t['side'],t['symbol'],t['shares']) for t in reversed(book['log'])]==[('buy','MOSS',1),('sell','KITE',2),('sell','MOSS',1)]
        assert book['log'][-1]['atMs']==start_ms+60000 and not book['positions'] and not book['order']
        assert book['cash']==before[live]['arena']['cash']+sum((1 if t['side']=='sell' else -1)*t['shares']*t['price'] for t in book['log'])==book['equity']
        d.check(live,'older-arena')
    # What was finished stays finished, and old passwords still work.
    assert [r for r in rows('kalari_rounds') if r in finished]==finished and d.tables()==tables
    d.open(holder,'me','.leave');click(holder,'Sign out');holder.wait_for_url('**/login');d.credentials(holder,'holder')
    assert d.state(holder)['day']==1
    print('PASS untouched, midway, seated, hand-cranked'+' and live'*clocked+' accounts keep their money, rounds, notes and passwords')
