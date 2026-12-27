import subprocess,json
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium')
 for width in [360,1280]:
  p=b.new_page(viewport={'width':width,'height':840})
  p.set_default_timeout(3500)
  p.on('pageerror',lambda e:print(e))
  p.route('https://script.google.com/**',lambda r:r.fulfill(json={'status':'success','data':[dict(ItemCode=c,MaterialPrice=10,LaborPrice=2) for c in ['PIPE_1','INS_1','GLUE_GAL','TAPE_ROLL']]}))
  p.goto('http://localhost:8000/')
  p.wait_for_function('!!db.updated')
  p.fill('#length','10');p.click('#add')
  assert p.evaluate('result.total')==144
  p.click('[data-act="duplicate:0"]');p.click('#undo')
  p.click('[data-act="edit:0"]');p.fill('#length','12');p.click('#add')
  p.reload()
  assert p.evaluate('p.entries[0].length')==12
  p.click('#editor details summary >> nth=0')
  p.fill('#f-name','งานทดสอบ')
  p.click('[data-act="store"]')
  with p.expect_download() as download:p.click('[data-act="excel"]')
  download.value.save_as('/tmp/testboq.xlsx')
  for i in [0,2,3,4,1]:
   p.click(f'[data-act="tab:{i}"]')
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),i
  p.evaluate('navigator.serviceWorker.ready.then(()=>true)')
  p.context.set_offline(True);p.reload()
  assert p.evaluate('result.total')>0
  print(width,'ok')
  p.context.set_offline(False)
  p.on('dialog',lambda d:d.accept())
  p.click('#clear')
  p.select_option('#kind','Elbow');p.fill('#length','2');p.click('#add')
  assert not p.evaluate('result.valid')
  p.click('[data-act="price:0"]');p.fill('#f-mat','300');p.fill('#f-lab','20');p.click('#popup .primary')
  assert p.evaluate('result.total')==640
  p.evaluate("window.print=()=>{}")
  p.click('[data-act="quote"]')
  quote=p.inner_text('#paper')
  assert '640.00' in quote and '300.00' not in quote
  p.click('[data-act="order"]')
  assert '640.00' not in p.inner_text('#paper')
  sent=[]
  p.unroute('https://script.google.com/**')
  api=subprocess.Popen(['node','tests/sheets.cjs','--serve'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
  def save(r):
   if r.request.method=='POST':sent.append(json.loads(r.request.post_data)['action'])
   print(r.request.post_data or 'GET',file=api.stdin,flush=True)
   r.fulfill(json=json.loads(api.stdout.readline()))
  p.route('https://script.google.com/**',save)
  p.click('[data-act="sheet"]')
  p.fill('#sheetKey','fixture-key-1234'*2);p.click('#popup .primary')
  p.wait_for_function("Object.values(db.sent).includes('ok')")
  p.click('[data-act="sheet"]')
  p.wait_for_function("!sending")
  assert sent==['save'],sent
  p.click('#refresh');p.wait_for_function("db.remote.PIPE_1.matPrice===451")
  p.click('[data-act="tab:2"]');p.click('[data-act="history"]')
  p.click('[data-act="retrieve:0"]')
  p.wait_for_function('page===1 && result.total===640')
  assert not p.evaluate("JSON.stringify(localStorage).includes('fixture-key')")
  api.stdin.close();api.wait()
  p.close()
from openpyxl import load_workbook
assert load_workbook('/tmp/testboq.xlsx').active['H3'].data_type=='f'
