"""Isolated packaged VM rehearsal. Arguments are three extracted kit directories."""
import hashlib, json, os, secrets, sqlite3, subprocess, sys, tempfile, uuid
from contextlib import contextmanager, closing
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

if not __debug__ or len(sys.argv)!=4:
    raise SystemExit('Use python3 notebook-roundtrip.py KIT_82a6a27 KIT_26e51de KIT_FIXED')
pins=['22d0123ada35806953a8e5c56352ddc4744887bd2d8ea33dc986a1f8135a5df0',
      '7ddeb462e3222294b4d289ae480992a97441c97636069273548da6c28411a348',
      '4fcc256f21f06d923620ff50050078eb89daeb25e1c7d9d9042cb8478c247dc0']
def sha(b):return hashlib.sha256(b).hexdigest()
def runtime(folder,pin):
    root=Path(folder).resolve()
    raw=(root/'runtime-manifest.json').read_bytes()
    assert sha(raw)==pin
    tree=root/'runtime'
    assert not tree.is_symlink() and not any(p.is_symlink() for p in tree.rglob('*'))
    files={str(p.relative_to(tree)):sha(p.read_bytes()) for p in tree.rglob('*') if p.is_file()}
    assert len(files)==18 and files==json.loads(raw)
    return tree
old,first,fixed=[runtime(folder,pin) for folder,pin in zip(sys.argv[1:],pins)]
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
                for name in names if name!='academy_account'}

@contextmanager
def serve(tree):
    env=dict(PATH=os.environ['PATH'],PORT='0',CHARAKK_DB=str(db),CHARAKK_SIGNUPS='open',
        CHARAKK_MARKET_ENABLED='false',CHARAKK_HISTORICAL_CHART='on',
        CHARAKK_HISTORICAL_DISPLAY_APPROVED='yes',CHARAKK_HISTORICAL_SOURCE='test.synthetic',
        CHARAKK_HISTORICAL_MANIFEST_SHA256=sha(manifest),CHARAKK_HISTORICAL_DIR=str(data))
    with subprocess.Popen(['node','vm/server.mjs'],cwd=tree,env=env,stdout=subprocess.PIPE) as proc:
        try:
            port=int(proc.stdout.readline().split()[-1])
            yield 'http://127.0.0.1:'+str(port)
        finally:
            proc.terminate()
            proc.wait(timeout=10)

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

with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    root=Path(tmp);db=root/'fixture.sqlite';data=root/'history';data.mkdir()
    start=1735828200000
    meta=dict(issuerId='fictional.DEMO',symbol='DEMO',exchange='XTEST',currency='USD',
              openMs=start,closeMs=start+1800000,availableMs=start+1800000+86400000)
    tape=json.dumps(dict(version=1,sourceId='test.synthetic',**meta,
        bars=[dict(startMs=start+i*60000,open=5,high=6,low=4,close=5,volume=1) for i in range(30)],
        verifiedEmptyMinutes=[])).encode()
    (data/(sha(tape)+'.json')).write_bytes(tape)
    manifest=json.dumps(dict(version=1,sourceId='test.synthetic',sourceLabel='Synthetic fixture only',
        attribution='Synthetic rehearsal',minDelayMs=86400000,sessions=[dict(**meta,sha256=sha(tape))])).encode()
    (data/'manifest.json').write_bytes(manifest)
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    ctx=browser.new_context(viewport={'width':360,'height':844})
    a=ctx.new_page();tab=ctx.new_page();b=browser.new_context().new_page()
    for p in (a,b,tab):p.set_default_timeout(10000)
    accounts={};courses={}
    with serve(old) as origin:
        for i,p in enumerate((a,b)):
            p.goto(origin+'/signup')
            p.locator('#username').fill('learner'+str(i))
            p.locator('#password').fill(secrets.token_urlsafe())
            p.locator('form button').click();p.locator('.kalari .plot').wait_for()
            quote=api(p,'/api/lab')['quotes'][0]
            accounts[p]=api(p,'/api/lab',dict(kind='buy',id=uid(),symbol=quote['symbol'],
                quantity=str(i+1),quoteCents=quote['cents']))['account']
            assert accounts[p]['positions'][quote['symbol']]['units']==1000*(i+1)
            assert answer(p,0)['progress']['cash-flow']['tries']==1
            courses[p]=journal(p,'Before '+str(i))
        baseline=snapshot()
    print('PASS 82a6a27 populated two accounts, lessons, journals, sessions and distinct holdings')
    with serve(first) as origin:
        for p in (a,b):visit(p)
        legacy=entry(0,'Original notebook entry');del legacy['revision']
        book(a,legacy)
        assert len(book(a)['observations'])==1 and book(b)['observations']==[]
        check_views()
    print('PASS 26e51de persisted an original unversioned observation')
    with serve(fixed) as origin:
        for p in (a,tab,b):visit(p)
        assert book(a)['revision']==0
        book(a,legacy,409)
        # Two real tabs submit edits against the same snapshot. Only one can win.
        edits=[entry(0,'First tab'),entry(0,'Second tab')]
        begin(a,edits[0]);begin(tab,edits[1])
        replies=[finish(a),finish(tab)]
        assert sorted(r[0] for r in replies)==[200,409]
        win=next(i for i,r in enumerate(replies) if r[0]==200)
        saved=edits[win]
        assert book(a)['observations'][0]['id']==saved['id']
        book(a,saved,409)
        remove=dict(action='notebook-remove',revision=1,id=saved['id'])
        book(tab,remove)
        book(a,saved,409)
        assert [e['id'] for e in book(a)['observations']]==[legacy['id']]
        replacement=dict(saved,revision=2,reflection='Reviewed replacement')
        kept=book(a,replacement)
        book(tab,remove,409)
        assert book(a)==kept and kept['revision']==3
        # Interleave an ordinary Academy journal submission and a notebook save.
        begin(tab,entry(3,'Concurrent observation'))
        courses[a]=journal(a,'Concurrent review')
        code,kept=finish(tab)
        assert code==200 and kept['revision']==4
        assert len(kept['observations'])==3 and len(courses[a]['journal'])==2
        # The same entry ID is valid independently for another owner.
        other=book(b,dict(saved,reflection='Other learner'))
        book(b,dict(action='notebook-remove',revision=1,id=legacy['id']))
        assert book(b)==other and book(a)==kept
        check_views()
    print('PASS fixed two tabs, stale saves/deletes, replacement, same ID across owners, concurrent journal, unchanged non-Academy tables')
    with serve(old) as origin:
        for p in (a,b):visit(p)
        check_views()
        for i,p in enumerate((a,b)):
            assert answer(p,1)['progress']['cash-flow']['tries']==2
            courses[p]=journal(p,'After rollback '+str(i))
            assert len(courses[p]['journal'])==(3 if p==a else 2) and courses[p]['mastered']==1
            assert courses[p]['journal'][-1]['title']=='Before '+str(i)
        check_views()
    print('PASS 82a6a27 rollback corrected existing lesson attempts and appended journal entries for both owners')
    with serve(fixed) as origin:
        for p in (a,b):visit(p)
        assert book(a)==kept and book(b)==other
        book(a,remove,409)
        book(a,saved,409)
        assert book(a)==kept
        for p,count in ((a,3),(b,1)):
            p.get_by_role('button',name='Historical practice').click()
            p.get_by_role('button',name='Practice notebook').click()
            panel=p.get_by_role('region',name='Private practice notebook')
            expect(panel.get_by_role('article')).to_have_count(count)
            assert ('Other learner' in panel.inner_text())==(p==b)
        check_views()
    assert snapshot()==baseline
    browser.close()
    print('PASS forward exact notes and revisions, both updated Academy views, unchanged users, sessions, holdings and SQLite quick_check')
