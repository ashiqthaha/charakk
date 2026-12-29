"""After npm run build, exercise the built client with an isolated synthetic desk."""
import os
import subprocess
from playwright.sync_api import sync_playwright

desk = subprocess.check_output(['node', '--input-type=module', '-e', """
 import {initial,replayQuotes} from './lib/lab.ts';
 console.log(JSON.stringify({account:initial(),quotes:replayQuotes(1),mode:'replay',status:'Synthetic'}));
"""])
origin = 'https://practice.invalid'

def fixture(route):
    url = route.request.url
    if url == origin+'/':
        return route.fulfill(content_type='text/html',body="""<!doctype html>
          <meta name="viewport" content="width=device-width,initial-scale=1">
          <link rel="stylesheet" href="/style.css">
          <div id="root" data-signed="1"></div><script defer src="/client.js"></script>""")
    if url in [origin+'/style.css', origin+'/client.js']:
        return route.fulfill(path='vm/dist/'+url.split('/')[-1])
    if url == origin+'/api/lab?mode=replay':
        return route.fulfill(content_type='application/json',body=desk)
    route.abort()

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'))
    for width in [360,390,768,1366]:
        a=browser.new_page(viewport={'width':width,'height':800},has_touch=width==360,is_mobile=width==360)
        a.route('**/*',fixture)
        a.set_default_timeout(5000)
        def click(s):a.get_by_text(s,exact=True).click()
        def fit():assert a.evaluate('document.documentElement.scrollWidth')==width
        def go(place,wait):a.evaluate('place=>{location.hash=place}',place);a.locator(wait).first.wait_for()
        a.goto(origin+'/#simulator')
        a.wait_for_selector('.desk .plot svg')
        fit()
        requests=[]
        a.on('request',lambda req:requests.append((req.method,req.url)))
        go('csv','#bars');fit()
        assert not a.locator('.chart,.deal,.shares').count()
        csv='symbol,date,open,high,low,close,volume\nFIX.TST,2020-01-02,10,10,10,10,42\nFIX.TST,2020-01-06,11,88888,7,8,12345'
        def load(text):
         a.locator('#bars').set_input_files(dict(name='synthetic.csv',mimeType='text/csv',buffer=text.encode()))
        load(csv.replace('88888','10'));a.get_by_role('alert').wait_for();fit()
        assert not a.locator('.chart').count()
        load(csv);a.wait_for_selector('.tool .plot svg');fit()
        assert a.locator('.body').count()==1
        plot=a.locator('.tool .plot svg')
        assert plot.bounding_box()['y']+plot.bounding_box()['height']<800
        html=a.locator('.tool').inner_html()
        assert all(x not in html for x in ['88888','2020-01-06','12,345','NaN','Infinity'])
        assert 'Historical · CSV' in html and 'FIX.TST' in html and 'Unverified' in html
        click('+1 day');fit()
        assert a.locator('.body').count()==2 and a.get_by_text('End of file').is_disabled()
        assert a.locator('.chart figcaption strong').inner_text()=='$8.00'
        a.locator('.chart summary').click();fit()
        assert a.locator('.chart tbody tr').count()==2
        click('Restart');assert '88888' not in a.locator('.tool').inner_html()
        click('Clear file');load(csv);a.wait_for_selector('.tool .plot svg')
        # Leaving forgets the file.
        go('simulator','.desk .chart');assert 'FIX.TST' not in a.content()
        go('csv','#bars');assert not a.locator('.chart').count()
        go('simulator','.desk .chart');fit()
        # Opening the simulator again reads its own account. Nothing about the file is ever sent.
        assert set(requests)=={('GET',origin+'/api/lab?mode=replay')},requests
        print(width,'PASS isolated synthetic CSV, invalid bars, no lookahead, clear, nothing uploaded')
        a.close()
    browser.close()
