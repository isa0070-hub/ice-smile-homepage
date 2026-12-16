"""Compare two fixed site builds with public pages. Read-only, no remote login."""
import json, statistics, shutil, re, sys
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen
from bs4 import BeautifulSoup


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
images=set()
for path in paths:
    rows=[page(prod,path,ua) for ua in uas]
    s=rows[0]
    for i in (1,2):
        changed=diff(s,rows[i])
        check(not changed,path,'user agent',i,changed)
    check(s['title'] and s['canonical'] and s['h1'],path,'metadata')
    check(('noindex' in (s['robots']+s['robotsHeader']).lower())==path.startswith('/landing/'),path,'index policy')
    if path==branch:
        check(len(s['local'])==1 and '02-554-5295' in s['body'] and s['body'].count('10:30~19:30')>=2 and '10:30~19:30' in s['description'] and any(x.startswith('https://www.google.com/maps/dir/') for x in s['links']),path,'branch information')
    if path.startswith(('/landing/','/repair-services/')):
        check('10:30~19:30' in s['body'],path,'body hours')
    if path in ('/',branch,'/branches'):
        check(len(s['local'])==1,path,'missing branch')
    for entity in s['local']:
        check(cid in entity['sameAs'] and entity['hasMap'] in entity['sameAs'] and entity['openingHoursSpecification'][0]['closes']=='19:30',path,'schema')
    for src,alt in s['images']:
        url=urljoin(prod,src)
        if urlsplit(url).netloc==urlsplit(prod).netloc and not src.startswith('data:'):
            images.add(url)
    print('SEO',path,'3 responses. Local business count:',len(s['local']),'hours in text',s['body'].count('10:30~19:30'))
for ua in uas:
    robots=read(prod+'/robots.txt',ua)[0].decode()
    for private in ('/admin','/api'):
        check('Disallow: '+private in robots,'robots',private)
    check('noindex' in page(prod,'/login',ua)['robots'].lower(),'login robots meta')
    sitemap=read(prod+'/sitemap.xml',ua)[0].decode()
    check(prod+branch+'</loc>' in sitemap and not any(prod+path in sitemap for path in ['/login','/api','/admin','/landing/']),'sitemap')
    pos=sitemap.find(prod+branch+'</loc>')
    print('sitemap',sitemap[pos:pos+117].replace('\n',' '))

for url in sorted(images):
    try:
        raw,headers=read(url,uas[0])
        check(headers.get_content_type().startswith('image/') and len(raw)>64,'image',urlsplit(url).path)
    except Exception as e: check(False,'image',urlsplit(url).path,str(e)[:65])
print('Images checked',len(images))
print('Total failures',len(errors))
sys.exit(int(bool(errors)))
