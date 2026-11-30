import json, sys, urllib.parse, urllib.request, urllib.error
UA = 'intro-asset-collector/1.0 (educational slideshow; contact via project page)'
def q(term, n=15):
    p = {'action':'query','format':'json','generator':'search','gsrnamespace':'6','gsrsearch':term,'gsrlimit':str(n),
         'prop':'imageinfo','iiprop':'url|extmetadata|size|mime','iiurlwidth':'1280'}
    url = 'https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode(p)
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    import time
    for k in range(5):
        try:
            d = json.load(urllib.request.urlopen(req, timeout=30)); break
        except urllib.error.HTTPError as e:
            if e.code != 429: raise
            time.sleep(8 * (k + 1))
    else:
        return []
    out = []
    for pg in (d.get('query',{}).get('pages',{}) or {}).values():
        ii = (pg.get('imageinfo') or [{}])[0]
        md = ii.get('extmetadata',{})
        lic = md.get('LicenseShortName',{}).get('value','')
        art = md.get('Artist',{}).get('value','')
        import re
        art = re.sub('<[^>]+>','',art)[:60]
        out.append((pg['title'][5:], ii.get('width'), ii.get('height'), ii.get('mime'), lic, art, ii.get('thumburl')))
    return out
import time
for term in sys.argv[1:]:
    time.sleep(6)
    print('###', term)
    for r in q(term):
        if r[3] and r[3].startswith('image/') and 'svg' not in r[3]:
            print(f"{r[4][:18]:18} {r[1]}x{r[2]} | {r[0][:70]} | {r[5][:30]}")
