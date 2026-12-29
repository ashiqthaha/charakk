"""One clear next step, an address for every screen, and three separate paper accounts."""
import uuid
from game_desk import click, desk, see, tap, widths

with desk() as d:
    d.serve()
    for width in widths:
        p=d.signup('modes'+str(width),width)
        link=lambda name:p.get_by_role('link',name=name,exact=True).click()
        play=lambda name:p.get_by_role('group',name='Where to play').get_by_role('button',name=name).click()
        here=lambda place:p.wait_for_function('place=>location.hash===place',arg='#'+place)
        # A new player sees one suggestion, a true story and the road ahead.
        assert p.locator('.hero .primary').all_inner_texts()==['Start day 1']
        see(p,'TODAY’S TRUE STORY');see(p,'3 more clean days to enter Ankathattu, the live arena.')
        d.check(p,'today')
        guesses=p.locator('.story .answers button')
        guesses.first.click();p.locator('.story [role=status] a').wait_for()
        told=p.locator('.story').inner_text()
        p.reload();p.locator('.story [role=status] a').wait_for()
        assert p.locator('.story').inner_text()==told and guesses.first.is_disabled()
        # Back, forward and reload all keep the place.
        click(p,'Start day 1');here('kalari');p.locator('.chart').wait_for()
        assert p.get_by_role('link',name='Play',exact=True).get_attribute('aria-current')=='page'
        d.act(p,'buy',symbol='KITE',shares=1,why='trend',exit=1900)
        p.reload();p.locator('.chart').wait_for();see(p,'You own 1 KITE')
        p.go_back();see(p,'market is waiting');p.go_forward();p.locator('.chart').wait_for()
        link('Today');see(p,'market is waiting');assert p.locator('.hero .primary').all_inner_texts()==['Continue']
        # The simulator is a different account with its own holdings.
        link('Play');here('kalari');play('Simulator');here('simulator')
        p.locator('.companies').get_by_text('WIDE').wait_for()
        lab=lambda:p.request.get(d.origin+'/api/lab?mode=replay').json()
        quote=next(q for q in lab()['quotes'] if q['symbol']=='KITE')
        r=p.request.post(d.origin+'/api/lab?mode=replay',headers={'Origin':d.origin},
            data=dict(kind='buy',id=str(uuid.uuid4()),symbol='KITE',quantity='0.5',quoteCents=quote['cents']))
        assert r.ok;held=lab()['account']
        p.reload();see(p,'You own 0.5 KITE')
        assert not p.get_by_text('You own 1 KITE').count()
        d.check(p,'simulator')
        link('Learn');here('learn');see(p,'Every day you finish in the kalari reveals one.')
        for shelf,wait in [('True stories','.story'),('Skills','.syllabus'),('Basics','.lessonGrid h2'),('Charts','#bars'),('Journal','.journal')]:
            click(p,shelf);p.locator(wait).first.wait_for();d.check(p)
        # Play returns to the desk that was open last.
        link('Play');here('simulator')
        # The arena says what it takes, and what is switched off says so.
        d.open(p,'arena','.hero');see(p,'NOT YET OPEN TO YOU');click(p,'Train in the kalari');here('kalari')
        d.open(p,'live','main');see(p,'This isn’t switched on here.')
        link('Today');click(p,'Decide');here('mission');p.locator('.dailyMission').wait_for();d.check(p,'mission')
        # Three clean days, counting the one already open, earn the seat.
        d.act(p,'sell',symbol='KITE',shares=1)
        while not d.state(p).get('final'):d.act(p,'next')
        assert d.state(p)['final']['clean'];d.day(p);d.day(p)
        link('Today');p.reload();see(p,'YOU EARNED A SEAT');click(p,'Go to the arena');here('arena')
        p.locator('.hero .primary').click();p.locator('.desk').wait_for()
        arena=d.state(p)['arena']
        assert arena['cash']==arena['stake']['amount'] and lab()['account']==held
        d.check(p,'arena')
        link('Me');here('me');see(p,'3 of 3');click(p,'Sign out');p.wait_for_url('**/login')
        assert p.request.get(d.origin+'/api/kalari').status==401
        p.context.close()
        print(width,'PASS one next step, addresses, reload, Back, separate accounts, arena entry and sign out')
