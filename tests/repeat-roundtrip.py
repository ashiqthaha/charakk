"""Isolated packaged VM rehearsal. Two pinned archives. No database or archive inputs from a live service."""
import hashlib, json, os, secrets, sqlite3, subprocess, sys, tempfile, uuid
from contextlib import contextmanager, closing
from pathlib import Path
from playwright.sync_api import sync_playwright

import runpy, time, signal
if not __debug__ or len(sys.argv)!=3:
    raise SystemExit('Use python3 repeat-roundtrip.py ASYNC_KIT RESUME_KIT')
def sha(b):return hashlib.sha256(b).hexdigest()
reader=runpy.run_path(str(Path(__file__).resolve().parents[1]/'ops/chart-runtime.py'))
def unpack(path,folder,rollback):
    files=reader['load_kit'](Path(path),rollback=rollback)
    for name,content in files.items():
        file=folder/name
        file.parent.mkdir(exist_ok=True,parents=True)
        file.write_bytes(content)
    reader['verify'](folder,files)
    return folder
def uid():return str(uuid.uuid4())
def snapshot():
    with closing(sqlite3.connect(db.as_uri()+'?mode=ro',uri=True)) as conn:
        assert conn.execute('pragma quick_check').fetchone()==('ok',)
        names=[row[0] for row in conn.execute("select name from sqlite_master where type='table'")]
        assert {'users','sessions','practice_account','academy_account'}<=set(names)
        for name in ('users','sessions','practice_account'):
            assert conn.execute(f'SELECT count(*) FROM "{name}"').fetchone()==(2,)
        # Compare in memory only. Never emit rows or credential material.
        return {name:sha(repr(sorted(map(repr,conn.execute(f'SELECT * FROM "{name}"')))).encode())
                for name in names if name not in ('academy_account','player_profile')}

@contextmanager
def serve(tree,chart='on',changed=False,probe=False):
    global child,barrier
    current=manifest+b' ' if changed else manifest
    (data/'manifest.json').write_bytes(current)
    env=dict(PATH=os.environ['PATH'],PORT='0',CHARAKK_DB=str(db),CHARAKK_SIGNUPS='open',
        CHARAKK_MARKET_ENABLED='false',CHARAKK_HISTORICAL_CHART=chart,
        CHARAKK_HISTORICAL_DISPLAY_APPROVED='yes',CHARAKK_HISTORICAL_SOURCE='hf-iex-raw',
        CHARAKK_HISTORICAL_MANIFEST_SHA256=sha(current),CHARAKK_HISTORICAL_DIR=str(data))
    command=['node']
    if probe:
        barrier=Path(tempfile.mkdtemp(dir=root))
        env['CHARAKK_TEST_BARRIER']=str(barrier)
        command+=['--import',Path(__file__).resolve().with_name('worker-retirement-probe.mjs').as_uri()]
    with subprocess.Popen(command+['vm/server.mjs'],cwd=tree,env=env,stdout=subprocess.PIPE) as proc:
        child=proc
        try:
            port=int(proc.stdout.readline().split()[-1])
            yield 'http://127.0.0.1:'+str(port)
        finally:
            if proc.poll() is None:proc.terminate()
            try:proc.wait(timeout=3)
            except subprocess.TimeoutExpired:proc.kill();proc.wait()

def wait_marker(name,count=1,page=None):
    end=time.monotonic()+8
    while time.monotonic()<end:
        path=barrier/name
        if path.exists() and path.stat().st_size>=count:return
        if page:page.wait_for_timeout(10)
        else:time.sleep(.01)
    raise AssertionError('missing barrier '+name)

def queue(page,items):
    (barrier/'hold').touch()
    page.evaluate("""items=>{
      window.work=Promise.all(items.map(async body=>{
        const url=body.action==='keep-session'?'/api/academy/notebook':'/api/history-blind';
        try {
          const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',
            'X-Practice-Notebook':document.getElementById('root').dataset.notebook},body:JSON.stringify(body)});
          return [response.status,await response.json()];
        } catch {return [0,null];}
      }));
    }""",items)
    wait_marker('reading',page=page)
    wait_marker('submitted',len(items),page)
    assert child.poll() is None and Path('/proc',str(child.pid),'task').is_dir()

def denied(page,count,status):
    results=page.evaluate('window.work')
    assert len(results)==count
    for code,value in results:
        assert code==status
        if status:
            assert value in [dict(error='Drill unavailable. Start a new drill.'),
                             dict(error='Session unavailable. Reload historical practice.')]
        else:assert value is None

def stopped(code):
    assert child.wait(timeout=8)==code
    assert not Path('/proc',str(child.pid),'task').exists()

def visit(page):
    page.goto(origin+'/')
    page.locator('.kalari .plot').wait_for()
def api(page,path,body=None):
    res=page.request.get(origin+path) if body is None else page.request.post(origin+path,data=body,headers={'Origin':origin})
    assert res.status==200,(path,res.status)
    return res.json()
def journal(p,title):
    return api(p,'/api/academy',dict(action='journal',kind='review',id=uid(),title=title,note='Practice review only.'))
def answer(p,choice):
    return api(p,'/api/academy',dict(action='answer',mission='cash-flow',choice=choice))
def entry(rev,word):
    return dict(action='notebook-save',revision=rev,id=uid(),date='2025-01-02',objective='trend',impression='Ranging',reflection=word)
def begin(page,payload):
    page.evaluate("""body=>{
      window.outcome=fetch('/api/academy/notebook',{method:'POST',
        headers:{'Content-Type':'application/json','X-Practice-Notebook':document.getElementById('root').dataset.notebook},
        body:JSON.stringify(body)}).then(async r=>[r.status,await r.json()]);
    }""",payload)
def finish(page):return page.evaluate('window.outcome')
def book(page,payload=None,status=200):
    begin(page,payload or {'action':'notebook-list'})
    code,result=finish(page)
    assert code==status,(code,status)
    return result
def check_views():
    for p in (a,b):
        assert api(p,'/api/academy')==courses[p]
        assert api(p,'/api/lab')['account']==accounts[p]
    assert snapshot()==baseline


def repeat(page,ref):
    return page.request.get(origin+'/api/history-reference?sha='+ref['sha256']+'&steps=0&repeat=1',
        headers={'X-Charakk-History':'2','X-Repeat-Manifest':ref['manifest'],
                 'X-Practice-Notebook':page.locator('#root').get_attribute('data-notebook')})

def edit(page,action,ref):
    return dict(action=action,revision=book(page)['revision'],manifest=ref['manifest'],sha256=ref['sha256'])

def drill(page,action,status=200,**fields):
    res=page.request.post(origin+'/api/history-blind',data=dict(action=action,**fields),
        headers={'Origin':origin,'X-Practice-Notebook':page.locator('#root').get_attribute('data-notebook')})
    assert res.status==status,(action,res.status,status)
    value=res.json()
    if status!=200:
        assert set(value)=={'error'} and value['error'] in ('Not found.','Drill unavailable. Start a new drill.')
    return value

def draw(page):
    result=drill(page,'draw')
    assert set(result)=={'kind','sourceId','durationMs','token'}
    assert result['kind']=='historical-chart-only' and result['sourceId']=='hf-iex-raw'
    assert result['durationMs']==1800000 and len(result['token'])==43
    token=result['token']
    drill(page,'view',409,token=token,steps=1)
    for step in (0,1,0):
        value=drill(page,'view',token=token,steps=step)
        assert set(value)=={'kind','steps','maxSteps','windows'}
        assert value['kind']==result['kind'] and value['steps']==step and value['maxSteps']==3
        assert len(value['windows'])==step
        if step:
            w=value['windows'][0]
            assert set(w)=={'coverage','startMs','endMs','candle'}
            assert w['startMs']==0 and w['endMs']==600000
            assert w['candle']==dict(open=5,high=6,low=4,close=5,volume=10)
    drill(page,'view',409,token=token,steps=3)
    return token

def keep(page,ref):
    # The two-symbol fixture must rotate on the next draw.
    for _ in range(2):
        token=draw(page)
        payload=dict(edit(page,'keep-session',ref),token=token)
        book(page,payload,409)
        identity=drill(page,'reveal',token=token)
        if identity['identity']['sha256']==ref['sha256']:
            return payload
    raise AssertionError('no matching draw')

def retired(page,token,status):
    for action in ('view','reset','reveal'):
        drill(page,action,status,token=token,steps=0)

def profile():
    with closing(sqlite3.connect(db.as_uri()+'?mode=ro',uri=True)) as c:
        return c.execute('SELECT * FROM player_profile ORDER BY owner').fetchall()

with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    root=Path(tmp);db=root/'fixture.sqlite';data=root/'history';data.mkdir()
    new=unpack(sys.argv[1],root/'async',False)
    old=unpack(sys.argv[2],root/'resume',True)
    rows=[]
    for i,symbol in enumerate(('DEMO','FAKE')):
        start=1735828200000+i*86400000
        meta=dict(issuerId='fictional.'+symbol,symbol=symbol,exchange='XTEST',currency='USD',
                  openMs=start,closeMs=start+1800000,availableMs=start+1800000+86400000)
        tape=json.dumps(dict(version=1,sourceId='hf-iex-raw',**meta,verifiedEmptyMinutes=[],
            bars=[dict(startMs=start+j*60000,open=5+j//10,high=6+j//10,low=4+j//10,close=5+j//10,volume=1) for j in range(30)])).encode()
        (data/(sha(tape)+'.json')).write_bytes(tape)
        rows.append(dict(**meta,sha256=sha(tape)))
    manifest=json.dumps(dict(version=1,sourceId='hf-iex-raw',sourceLabel='Synthetic only',
        attribution='Fictional data',minDelayMs=86400000,sessions=rows)).encode()
    refs=[dict(manifest=sha(manifest),sourceId='hf-iex-raw',
        **{k:r[k] for k in ('symbol','exchange','openMs','closeMs','sha256')}) for r in rows]
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    ctx=browser.new_context(viewport={'width':360,'height':844},is_mobile=True,has_touch=True)
    a=ctx.new_page();tab=ctx.new_page();b=browser.new_context(viewport={'width':1366,'height':844}).new_page()
    for p in (a,b,tab):
        p.set_default_timeout(9000)
        p.route('**/*',lambda route:route.continue_() if route.request.url.startswith(origin+'/') else route.abort())
    passwords=[secrets.token_urlsafe(),secrets.token_urlsafe()]
    courses={};accounts={};notes={};progress={};expected={}
    with serve(old) as origin:
        for i,p in enumerate((a,b)):
            p.goto(origin+'/signup')
            p.locator('#username').fill('learner'+str(i))
            p.locator('#password').fill(passwords[i])
            p.locator('form button').click();p.locator('.kalari .plot').wait_for()
            quote=api(p,'/api/lab')['quotes'][0]
            accounts[p]=api(p,'/api/lab',dict(kind='buy',id=uid(),symbol=quote['symbol'],
                quantity=str(i+1),quoteCents=quote['cents']))['account']
            assert accounts[p]['positions'][quote['symbol']]['units']==1000*(i+1)
            assert answer(p,0)['progress']['cash-flow']['tries']==1
            courses[p]=journal(p,'Before '+str(i))
            notes[p]=book(p,entry(0,'Original '+str(i)))['observations']
            notes[p]=book(p,entry(1,'Draft '+str(i)))['observations']
            progress[p]=api(p,'/api/kalari')
        previous={p:draw(p) for p in (a,b)}
        baseline=snapshot();profiles=profile()
    print('PASS 6992ba0 two owners with old notes, lessons, journal and distinct paper holdings')
    with serve(new) as origin:
        for p in (a,b,tab):visit(p)
        for i,p in enumerate((a,b)):
            retired(p,previous[p],409)
            assert not p.locator('#root').get_attribute('data-resume-drill')
            r=book(p,keep(p,refs[i]))
            assert r==dict(revision=3,observations=notes[p],keptSessions=[refs[i]])
            assert not repeat(p,refs[1-i]).ok
        # Two tabs, one revision. A single edit may commit, regardless of arrival order.
        ops=[edit(a,'forget-session',refs[0]),keep(tab,refs[1])]
        begin(a,ops[0]);begin(tab,ops[1])
        replies=[finish(a),finish(tab)]
        assert sorted(r[0] for r in replies)==[200,409]
        for op in ops:book(tab,op,409)
        state=book(a)
        assert state['revision']==4 and state['keptSessions']==([] if replies[0][0]==200 else [refs[1],refs[0]])
        if not state['keptSessions']:book(a,keep(a,refs[0]))
        else:book(a,edit(a,'forget-session',refs[1]))
        for i,p in enumerate((a,b)):
            expected[p]=book(p)
            assert expected[p]['keptSessions']==[refs[i]] and expected[p]['observations']==notes[p]
        stale=edit(a,'forget-session',refs[0])
        pending={p:draw(p) for p in (a,b)}
        tickets={}
        for p,other in ((a,b),(b,a)):
            prefix=drill(p,'view',token=pending[p],steps=1)
            visit(p)
            ticket=p.locator('#root').get_attribute('data-resume-drill')
            assert ticket and ticket!=pending[p]
            tickets[p]=ticket
            drill(other,'resume',409,ticket=ticket)
            recovered=drill(p,'resume',ticket=ticket)
            assert recovered==dict(kind='historical-chart-only',sourceId='hf-iex-raw',
                durationMs=1800000,token=pending[p],prefix=prefix,high=1)
            assert book(p)==expected[p]
        retired(b,pending[a],409)
        retired(a,pending[b],409)
        check_views();assert profile()==profiles
    print('PASS 62c433c exact metadata only, scoped reads, concurrent keep/remove and stale retries')
    with serve(old) as origin:
        for i,p in enumerate((a,b)):
            visit(p)
            retired(p,pending[p],409)
            drill(p,'resume',409,ticket=tickets[p])
            assert not p.locator('#root').get_attribute('data-resume-drill')
            assert repeat(p,refs[i]).json()['windows']==[]
            state=book(p)
            assert state==expected[p]
            # Use the existing explicit remove + save edit workflow on the fallback.
            draft,original=notes[p]
            removed=book(p,dict(action='notebook-remove',revision=state['revision'],id=draft['id']))
            assert removed['observations']==[original]
            revised=dict(draft,reflection='Revised on rollback '+str(i))
            more=book(p,dict(revised,action='notebook-save',revision=removed['revision']))
            assert more['observations']==[revised,original]
            assert more['revision']==state['revision']+2
            notes[p]=more['observations']
            assert more['keptSessions']==expected[p]['keptSessions']
            expected[p].update(more)
            assert answer(p,1)['progress']['cash-flow']['tries']==2
            courses[p]=journal(p,'After '+str(i))
            assert courses[p]['mastered']==1 and [e['title'] for e in courses[p]['journal']]==['After '+str(i),'Before '+str(i)]
        fallback_tokens={p:draw(p) for p in (a,b)}
        check_views();profiles=profile()
    print('PASS 6992ba0 preserved originals, revised drafts, appended journals, corrected lessons')
    with serve(new) as origin:
        for i,p in enumerate((a,b)):
            visit(p)
            retired(p,pending[p],409)
            retired(p,fallback_tokens[p],409)
            drill(p,'resume',409,ticket=tickets[p])
            assert not p.locator('#root').get_attribute('data-resume-drill')
            fresh=draw(p)
            assert fresh!=pending[p]
            revealed=drill(p,'reveal',token=fresh)['identity']
            assert revealed in rows
            deferred=dict(edit(p,'keep-session',refs[rows.index(revealed)]),token=fresh)
            assert book(p)==expected[p] and api(p,'/api/kalari')==progress[p]
            assert not repeat(p,refs[1-i]).ok
            with p.expect_request(lambda req:'repeat=1' in req.url) as request:
                p.get_by_role('button',name='Practice notebook').click()
                p.get_by_role('button',name='Reopen session').click()
            assert request.value.url.endswith('?sha='+refs[i]['sha256']+'&steps=0&repeat=1')
            p.get_by_text('No verified candle revealed yet.').wait_for()
            assert 'Known session · '+refs[i]['symbol'] in p.locator('body').inner_text()
            assert not p.get_by_role('region',name='Historical paper exercise').count()
        book(a,stale,409)
        assert book(a)==expected[a]
        check_views();assert profile()==profiles
        interrupted=draw(b)
        visit(b)
        restart_ticket=b.locator('#root').get_attribute('data-resume-drill')
        assert restart_ticket
    print('PASS 62c433c both notebooks, exact pins, zero-step UI, journals, sessions and holdings survived')
    with serve(new) as origin:
        visit(b)
        retired(b,fresh,409)
        retired(b,interrupted,409)
        drill(b,'resume',409,ticket=restart_ticket)
        assert not b.locator('#root').get_attribute('data-resume-drill')
        book(b,deferred,409)
        assert book(b)==expected[b]
        assert draw(b)!=fresh
        check_views()
    print('PASS old tokens and resume tickets rejected 409 on rollback, forward and same-build restart, fresh drills, relative prefix only, no skipped quotes')
    with serve(new,changed=True) as origin:
        for i,p in enumerate((a,b)):
            visit(p)
            assert not repeat(p,refs[i]).ok and book(p)==expected[p]
            book(p,edit(p,'keep-session',refs[i]),409)
            assert book(p)==expected[p]
        check_views()
    for tree in (old,new):
        with serve(tree,'off') as origin:
            for p in (a,b):
                visit(p)
                assert not p.get_by_role('button',name='Practice notebook').count()
                assert p.request.get(origin+'/assets/exercise-client.js').status==404
                assert p.request.get(origin+'/api/history-reference',headers={'X-Charakk-History':'2'}).status==404
                assert not p.locator('#root').get_attribute('data-resume-drill')
                assert p.request.post(origin+'/api/history-blind',data=dict(action='resume',ticket=tickets[p]),
                                      headers={'Origin':origin}).status==404
                book(p,status=403)
            check_views()
    assert profile()==profiles
    print('PASS changed archive refused, both chart gates off, no exercise asset or unauthorized mutation')

    # Also exercise emergency chart-off recovery with a queued write.
    with serve(new) as origin:
        visit(a)
        payload=keep(a,refs[1])
        scope=a.locator('#root').get_attribute('data-notebook')
    with serve(old,'off') as origin:
        visit(a)
        headers={'Origin':origin,'X-Practice-Notebook':scope}
        for path,body,status in [('/api/history-blind',dict(action='reveal',token=payload['token']),404),
                                 ('/api/academy/notebook',payload,403)]:
            assert a.request.post(origin+path,data=body,headers=headers).status==status
        check_views()
    with serve(new) as origin:
        visit(a)
        book(a,payload,409)
        assert book(a)==expected[a]
        check_views()
    print('PASS chart-off rollback refuses queued keep and reveal, restart refuses stale keep, pins preserved')

    # Hold an actual manifest read while more jobs enter the same worker.
    with serve(new,probe=True) as origin:
        visit(a);visit(b)
        write=keep(a,refs[1])
        token=draw(b)
        visit(b)
        ticket=b.locator('#root').get_attribute('data-resume-drill')
        assert ticket
        queue(a,[write,dict(action='draw')])
        child.kill()
        stopped(-signal.SIGKILL)
        denied(a,2,0)
    with serve(old) as origin:
        for p in (a,b):
            visit(p)
            assert not p.locator('#root').get_attribute('data-resume-drill')
            assert book(p)==expected[p]
        book(a,write,409)
        retired(b,token,409)
        drill(b,'resume',409,ticket=ticket)
        fallback=draw(a)
        visit(a)
        fallback_ticket=a.locator('#root').get_attribute('data-resume-drill')
        assert fallback_ticket and drill(a,'resume',ticket=fallback_ticket)['prefix']['windows']==[]
        check_views()
    print('PASS interrupted worker and queued request disconnected, process tasks gone, no deferred write on fallback')
    with serve(new,probe=True) as origin:
        visit(a);visit(b)
        retired(a,fallback,409)
        drill(a,'resume',409,ticket=fallback_ticket)
        book(a,write,409)
        token=draw(a)
        visit(a)
        ticket=a.locator('#root').get_attribute('data-resume-drill')
        assert ticket
        queue(a,[dict(action='resume',ticket=ticket),dict(action='reveal',token=token),
                 dict(action='view',token=token,steps=1)])
        child.terminate()
        wait_marker('term')
        # SIGTERM drains admitted work. Change the path during the read.
        (data/'manifest.json').write_bytes(manifest+b' ')
        (barrier/'hold').unlink()
        denied(a,3,409)
        stopped(0)
    with serve(new,probe=True) as origin:
        for p in (a,b):
            visit(p)
            assert book(p)==expected[p]
        retired(a,token,409)
        drill(a,'resume',409,ticket=ticket)
        token=draw(a)
        other=draw(b)
        queue(a,[dict(action='reveal',token=token),dict(action='view',token=token,steps=1)])
        (data/'manifest.json').write_bytes(manifest.replace(b'Synthetic',b'Different'))
        (barrier/'hold').unlink()
        denied(a,2,409)
        (data/'manifest.json').write_bytes(manifest)
        retired(a,token,409)
        retired(b,other,409)
        check_views();assert profile()==profiles
    print('PASS SIGTERM drained tampered requests as 409, process tasks gone, restart and same-size drift retired tokens')

    # Session churn here is deliberate, after proving the unchanged round-trip.
    with serve(new,probe=True) as origin:
        visit(a);visit(tab)
        write=keep(tab,refs[1])
        queue(tab,[write,dict(action='reveal',token=write['token'])])
        a.locator('form[action="/logout"]').evaluate('form=>form.requestSubmit()')
        a.wait_for_url(origin+'/login')
        book(tab,status=401)
        a.locator('#username').fill('learner1');a.locator('#password').fill(passwords[1])
        a.locator('form button').click();a.locator('.kalari .plot').wait_for()
        (barrier/'hold').unlink()
        denied(tab,2,409)
        assert book(a)==expected[b]
        book(tab,status=403)
        book(tab,dict(stale,revision=expected[b]['revision']),403)
        assert not repeat(tab,refs[1]).ok
        assert book(a)==expected[b] and api(a,'/api/lab')['account']==accounts[b]
        a.locator('form[action="/logout"]').evaluate('form=>form.requestSubmit()')
        a.wait_for_url(origin+'/login')
        a.locator('#username').fill('learner0');a.locator('#password').fill(passwords[0])
        a.locator('form button').click();a.locator('.kalari .plot').wait_for()
        assert book(a)==expected[a] and api(a,'/api/lab')['account']==accounts[a]
    browser.close()
    print('PASS logged-out and switched-owner stale tab cannot read, reopen or edit the new owner notebook')
    for tree in (old,new):
        for override in (dict(CHARAKK_HISTORICAL_DISPLAY_APPROVED='no'),
                         dict(CHARAKK_HISTORICAL_SOURCE='other'),
                         dict(CHARAKK_HISTORICAL_MANIFEST_SHA256='0'*64),
                         dict(CHARAKK_HISTORICAL_EXERCISE_APPROVED='yes')):
            env=dict(PATH=os.environ['PATH'],PORT='0',CHARAKK_DB=str(root/'negative.sqlite'),
                CHARAKK_MARKET_ENABLED='false',CHARAKK_HISTORICAL_CHART='on',
                CHARAKK_HISTORICAL_DISPLAY_APPROVED='yes',CHARAKK_HISTORICAL_SOURCE='hf-iex-raw',
                CHARAKK_HISTORICAL_MANIFEST_SHA256=sha(manifest),CHARAKK_HISTORICAL_DIR=str(data))
            result=subprocess.run(['node','vm/server.mjs'],env=env|override,cwd=tree,
                stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=8)
            assert result.returncode!=0 and not result.stdout
            assert (b'exercise-client.js' if 'CHARAKK_HISTORICAL_EXERCISE_APPROVED' in override
                    else b'Historical reference unavailable') in result.stderr
    print('PASS both packages refuse invalid approval, wrong source, wrong pin and exercise enablement')
