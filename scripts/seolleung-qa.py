"""Compare two fixed site builds with public pages. Read-only, no remote login."""
import json, statistics, shutil, re, sys
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright

prod='https://www.ismileagain.co.kr'
origins={'live':prod,'before':'http://127.0.0.1:3091','after':'http://127.0.0.1:3092'}
branch='/branches/seolleung'
cid='https://www.google.com/maps?cid=4236514501865583590'
paths=[branch,'/','/branches','/branches/gangbyeon','/branches/sindorim','/repair-services/iphone','/repair-services/ipad','/repair-services/surface','/repair-services/lenovo','/repair-services/notebook-tablet','/repair-services/macbook','/repair-services/apple']+['/landing/seolleung/'+x for x in ('iphone','ipad','surface')]
uas=['Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Mobile Safari/537.36','Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)','Mozilla/5.0 (compatible; Yeti/1.1; +http://naver.me/spd)']
errors=[]
def check(value,*detail):
    if not value:
        errors.append(detail)
        print("FAIL",*detail)
def norm(s):
    return ' '.join(s.split())
def walk(obj):
    if isinstance(obj,list):
        for v in obj: yield from walk(v)
    if isinstance(obj,dict):
        yield obj
        for v in obj.values(): yield from walk(v)
def read(url,ua):
    with urlopen(Request(url,headers={'User-Agent':ua,'Accept-Language':'ko-KR,ko;q=0.9'}),timeout=24) as res:
        assert res.status==200 and res.geturl()==url
        return res.read(),res.headers
def page(origin,path,ua):
    raw,headers=read(origin+path,ua)
    html=BeautifulSoup(raw.decode('utf8'),'html.parser')
    def get(selector,field='content'):
        node=html.select_one(selector)
        return node.get(field,'') if node else ''
    schema=[json.loads(x.get_text()) for x in html.select('script[type="application/ld+json"]')]
    local=[x for x in walk(schema) if x.get('@type')=='LocalBusiness' and x.get('url')==prod+branch]
    return dict(title=html.title.get_text() if html.title else '',description=get('meta[name=description]'),og=get('meta[property="og:description"]'),canonical=get('link[rel=canonical]','href'),robots=get('meta[name=robots]'),robotsHeader=headers.get('X-Robots-Tag',''),h1=[norm(x.get_text()) for x in html.find_all('h1')],heads=[norm(x.get_text()) for x in html.select('h2,h3')],schema=schema,local=local,links=[a['href'] for a in html.select('a[href]')],images=[[a.get('src',''),a.get('alt')] for a in html.select('img')],body=norm(html.get_text(' ',strip=True)))
def diff(x,y):
    return [k for k in x if x[k]!=y[k]]
def reverted(after):
    item=json.loads(json.dumps(after,ensure_ascii=False).replace('10:30~19:30','10:30~19:00').replace('구글 지도로 샹제리제센터 길찾기 ',''))
    for x in list(walk(item)):
        if x.get('@type')=='LocalBusiness' and x.get('url')==prod+branch:
            if cid in x.get('sameAs',[]): x['sameAs'].remove(cid)
            for h in x.get('openingHoursSpecification',[]):
                if h.get('closes')=='19:30': h['closes']='19:00'
    item['links']=[x for x in item['links'] if not x.startswith('https://www.google.com/maps/dir/')]
    return item
images=set()
for path in paths:
    snapshots={}
    for kind,origin in origins.items():
        rows=[page(origin,path,ua) for ua in uas]
        snapshots[kind]=s=rows[0]
        for i in (1,2):
            changed=diff(s,rows[i])
            check(not changed,kind,path,'user agent',i,changed)
        check(s['title'] and s['canonical'] and s['h1'],kind,path,'metadata')
        check(('noindex' in (s['robots']+s['robotsHeader']).lower())==path.startswith('/landing/'),kind,path,'index policy')
        if kind in ['live','after']:
            for src,alt in s['images']:
                url=urljoin(origin,src)
                if urlsplit(url).netloc==urlsplit(origin).netloc and not src.startswith('data:'):
                    images.add(url)
    live,before,after=snapshots.values()
    expected=reverted(after)
    mismatch=diff(before,expected)
    if mismatch:
        for key in mismatch:
            a,b=str(before[key]),str(expected[key])
            j=next((i for i,(u,v) in enumerate(zip(a,b)) if u!=v),min(len(a),len(b)))
            print('First diff',key,a[max(0,j-26):j+52],b[max(0,j-26):j+52])
    check(not mismatch,path,'unexpected diff in matched builds',mismatch)
    for k in ['title','description','og','canonical','robots','h1','local']:
        check(live[k]==expected[k],path,'live mismatch',k)
    if path==branch:
        check(len(after['local'])==1 and '02-554-5295' in after['body'] and after['body'].count('10:30~19:30')>=2 and any(x.startswith('https://www.google.com/maps/dir/') for x in after['links']),path,'branch information')
    if path.startswith(('/landing/','/repair-services/')):
        check('10:30~19:30' in after['body'],path,'body hours')
    for entity in after['local']:
        check(cid in entity['sameAs'] and entity['hasMap'] in entity['sameAs'] and entity['openingHoursSpecification'][0]['closes']=='19:30',path,'schema')
    print('SEO',path,'9 responses. Changes vs base:',diff(before,after),'Live vs base (DB and fixtures):',diff(live,before))
for url in sorted(images):
    try:
        raw,headers=read(url,uas[0])
        check(headers.get_content_type().startswith('image/') and len(raw)>64,'image',urlsplit(url).path)
    except Exception as e: check(False,'image',urlsplit(url).path,str(e)[:65])
print('Images checked',len(images))
observer=r"""(() => {
  const out = window.__mobileQA = {lcp: null, cls: 0, session: null,
    shifts: [], errors: [], supported: PerformanceObserver.supportedEntryTypes};
  const observers = [];
  window.__mobileQAStop = () => observers.forEach(observer => observer.disconnect());
  try {
    const observer = new PerformanceObserver(list => {
      for (const e of list.getEntries()) out.lcp = {
        startTime: e.startTime, size: e.size,
        elementTag: e.element?.tagName || null
      };
    });
    observer.observe({type: 'largest-contentful-paint', buffered: true});
    observers.push(observer);
  } catch (e) { out.errors.push('lcp-observer-failed'); }
  try {
    const observer = new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput) continue;
        if (out.session && e.startTime - out.session.last < 1000 &&
            e.startTime - out.session.first < 5000) {
          out.session.value += e.value; out.session.last = e.startTime;
        } else out.session = {value: e.value, first: e.startTime, last: e.startTime};
        out.cls = Math.max(out.cls, out.session.value);
        out.shifts.push({time: e.startTime, value: e.value});
      }
    });
    observer.observe({type: 'layout-shift', buffered: true});
    observers.push(observer);
  } catch (e) { out.errors.push('cls-observer-failed'); }
})();"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=shutil.which('google-chrome'),headless=True)
    for path in (branch,'/repair-services/iphone'):
        times={'before':[],'after':[]}
        for n in range(3):
            for kind in (['before','after'] if n%2==0 else ['after','before']):
                context=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,device_scale_factor=2,has_touch=True,user_agent=uas[0],locale='ko-KR')
                context.route('**/*',lambda route: route.continue_() if route.request.url.startswith(origins[kind]+'/') and route.request.method=='GET' else route.abort())
                context.add_init_script(observer)
                tab=context.new_page()
                resp=tab.goto(origins[kind]+path,wait_until='load')
                assert resp.status==200
                tab.wait_for_timeout(4500)
                metric=tab.evaluate('window.__mobileQA')
                lcp=metric['lcp']['startTime'] if metric['lcp'] else -1
                cls=metric['cls']
                check(lcp>0 and not metric['errors'] and cls<0.1,path,kind,'metrics',metric['errors'])
                times[kind].append((lcp,cls))
                print('Mobile',path,kind,n+1,lcp,round(cls,4))
                if n==0:
                    tab.evaluate('''async () => {for(let y=0;y<document.body.scrollHeight;y+=600){scrollTo(0,y);await new Promise(done=>setTimeout(done,120));} await Promise.allSettled([...document.images].map(i=>i.decode()));}''')
                    bad=tab.evaluate('''() => [document.documentElement.scrollWidth-document.documentElement.clientWidth,[...document.images].filter(i=>!i.complete||!i.naturalWidth).length]''')
                    check(bad==[0,0],path,kind,'overflow/broken',bad)
                context.close()
        a,b=[list(map(statistics.median,zip(*v))) for v in times.values()]
        print('Median LCP, CLS',path,a,b)
        check(b[0]-a[0]<max(100,a[0]*0.1) and b[1]-a[1]<0.02,path,'mobile regression')
    browser.close()
print('Total failures',len(errors))
sys.exit(int(bool(errors)))
