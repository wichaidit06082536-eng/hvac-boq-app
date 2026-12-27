import os,secrets,subprocess,time,tempfile
from playwright.sync_api import sync_playwright
with tempfile.TemporaryDirectory() as d:
 a,b=secrets.token_hex(18),secrets.token_hex(18)
 proc=subprocess.Popen(['node','team.mjs'],env=dict(os.environ,EDITOR_PASSWORD=a,VIEWER_PASSWORD=b,BOQ_DATA=d))
 try:
  time.sleep(.5)
  with sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
   for role,pw in [('editor',a),('viewer',b)]:
    page=browser.new_page()
    page.set_default_timeout(4000)
    page.on('pageerror',lambda e:print(e))
    page.goto('http://127.0.0.1:8787')
    assert page.evaluate("fetch('/api/team').then(r=>r.status)")==401
    page.fill('input',pw);page.click('button')
    page.wait_for_selector('#entry')
    assert page.evaluate('team')==role
    req="fetch('/api/team',{method:'PUT',body:JSON.stringify({revision:0,book:{},versions:[]})}).then(r=>r.status)"
    assert page.evaluate(req)==(200 if role=='editor' else 403)
    assert page.evaluate(req)==(409 if role=='editor' else 403)
    assert page.evaluate("fetch('/api/team').then(r=>r.json()).then(j=>j.revision)")==1
    page.click('[data-act="tab:4"]');page.click('[data-act="logout"]')
    page.wait_for_selector('[name=password]')
    print(role,'OK')
 finally:proc.terminate()
