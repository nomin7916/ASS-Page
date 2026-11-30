import hashlib, sys, urllib.parse, urllib.request, os, time
UA = 'intro-asset-collector/1.0 (educational slideshow; contact via project page)'
def url_for(name, w=1600):
    n = name.replace(' ', '_')
    h = hashlib.md5(n.encode()).hexdigest()
    q = urllib.parse.quote(n)
    if w == 0:
        return f'https://upload.wikimedia.org/wikipedia/commons/{h[0]}/{h[:2]}/{q}'
    return f'https://upload.wikimedia.org/wikipedia/commons/thumb/{h[0]}/{h[:2]}/{q}/{w}px-{q}'
for line in sys.argv[1:]:
    out, name = line.split('=', 1)
    path = f'dl/{out}.jpg'
    if os.path.exists(path): print('have', out); continue
    for w in (1600, 1280, 0):
        u = url_for(name, w)
        try:
            data = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=40).read()
            open(path, 'wb').write(data); print('OK', out, w, len(data)); break
        except Exception as e:
            print('  fail', out, w, e)
            time.sleep(2)
    time.sleep(1.5)
