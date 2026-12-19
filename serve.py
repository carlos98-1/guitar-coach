# Guitar Coach local server: like "python -m http.server", but without caching, so the
# browser always loads the newest version. It's also a search server ("bridge") the browser
# can't be itself (it isn't allowed to read other sites directly):
#   /api/tab?url=...      the chord sheet of an Ultimate Guitar page, as plain text
#   /api/tabsearch?q=...  searches songs on Ultimate Guitar (chord sheets only)
#   /api/ytsearch?q=...   searches videos on YouTube (no API key)
#   /api/ytinfo?id=...    title and channel of a video (YouTube oEmbed)
# Use: python3 serve.py   (then open http://localhost:8790)
#
# WARNING: this program reads third-party pages (Ultimate Guitar and YouTube) for your personal
# use. It isn't affiliated with them. Check their terms of use: you decide whether to use it,
# at your own responsibility and risk. The app works without it.
import html, http.server, json, os, re, socketserver, sys, urllib.error, urllib.parse, urllib.request

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8790
os.chdir(os.path.dirname(os.path.abspath(__file__)))
UA = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9', 'Accept': 'text/html,application/xhtml+xml'}
UG_HOSTS = ('tabs.ultimate-guitar.com', 'www.ultimate-guitar.com', 'ultimate-guitar.com')


class Coded(Exception):
    # an error with a code the app translates (js/tabs.js): pause, only-ug, no-sheet, blocked
    def __init__(self, code, msg):
        super().__init__(msg)
        self.code = code


HOSTS = UG_HOSTS + ('www.youtube.com',)  # the only sites it reads


def get(url):
    p = urllib.parse.urlparse(url)
    if p.scheme != 'https' or p.netloc not in HOSTS:
        raise Coded('only-ug', 'Only Ultimate Guitar pages')
    host = re.sub(r'^(www|tabs)\.', '', p.netloc)
    pause = Coded('pause', f'{host} asked for a break after many searches in a row. Try again in a few minutes.')
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=15) as r:
            text = r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        if e.code == 429:
            raise pause
        if e.code in (403, 503):
            raise Coded('blocked', f'{host} refused the request (it may block automated visits). Paste the chord sheet by hand.')
        raise
    if len(text) < 20000 and re.search(r'captcha|unusual traffic|cf-challenge', text, re.I):
        raise pause
    return text


def ug_store(page):
    # Ultimate Guitar pages carry their data as JSON in <div class="js-store" data-content="...">
    m = re.search(r'class="js-store"\s+data-content="([^"]*)"', page)
    if not m:
        return None
    try:
        return json.loads(html.unescape(m.group(1)))
    except ValueError:
        return None


def ug_text(s):
    # "[tab][ch]G[/ch]   [ch]D[/ch]\r\nWords[/tab]" -> plain chords-over-lyrics text
    s = re.sub(r'\[/?tab\]', '', s)
    s = re.sub(r'\[ch\]([^\[]*)\[/ch\]', r'\1', s).replace('\r', '')
    s = '\n'.join(l.rstrip() for l in s.split('\n'))
    return re.sub(r'\n{3,}', '\n\n', s).strip('\n')


def dig(o, *keys):
    for k in keys:
        o = o.get(k) if isinstance(o, dict) else None
    return o


def tab_text(url):
    p = urllib.parse.urlparse(url)
    if p.scheme != 'https' or p.netloc not in UG_HOSTS:
        raise Coded('only-ug', 'Only Ultimate Guitar pages')
    data = dig(ug_store(get(url)), 'store', 'page', 'data') or {}
    content = dig(data, 'tab_view', 'wiki_tab', 'content')
    if not content:
        raise Coded('no-sheet', "I couldn't find the chord sheet on that page")
    capo = int(dig(data, 'tab_view', 'meta', 'capo') or 0)
    text = (f'[Capo {capo}]\n\n' if capo else '') + ug_text(content)
    title = ' · '.join(x for x in (dig(data, 'tab', 'song_name'), dig(data, 'tab', 'artist_name')) if x)
    return {'text': text, 'capo': capo, 'title': title}


def tab_search(q):
    page = get('https://www.ultimate-guitar.com/search.php?search_type=title&value=' + urllib.parse.quote(q))
    results = dig(ug_store(page), 'store', 'page', 'data', 'results') or []
    chords = [r for r in results if r.get('type') == 'Chords' and r.get('tab_url') and not r.get('marketing_type')]
    chords.sort(key=lambda r: -(r.get('votes') or 0))
    return [{'url': r['tab_url'], 'title': r.get('song_name', ''), 'artist': r.get('artist_name', ''),
             'rating': r.get('rating'), 'votes': r.get('votes')} for r in chords[:20]]


def yt_search(q):
    page = get('https://www.youtube.com/results?hl=en&search_query=' + urllib.parse.quote_plus(q))
    m = re.search(r'var ytInitialData = (\{.*?\});</script>', page, re.S)
    if not m:
        return []
    out = []

    def walk(o):
        if isinstance(o, dict):
            v = o.get('videoRenderer')
            if v and v.get('videoId'):
                out.append({
                    'id': v['videoId'],
                    'title': ''.join(r.get('text', '') for r in v.get('title', {}).get('runs', [])),
                    'channel': (v.get('ownerText', {}).get('runs') or [{}])[0].get('text', ''),
                    'length': v.get('lengthText', {}).get('simpleText', ''),
                })
            for x in o.values():
                walk(x)
        elif isinstance(o, list):
            for x in o:
                walk(x)
    walk(json.loads(m.group(1)))
    return [v for v in out if v['length']][:10]  # no live streams


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if not u.path.startswith('/api/'):
            return super().do_GET()
        q = urllib.parse.parse_qs(u.query)
        try:
            if u.path == '/api/tab':
                data, code = tab_text(q['url'][0]), 200
            elif u.path == '/api/ytinfo':
                vid = re.sub(r'[^\w-]', '', q['id'][0])[:11]
                data, code = json.loads(get('https://www.youtube.com/oembed?format=json&url=' + urllib.parse.quote('https://www.youtube.com/watch?v=' + vid))), 200
            elif u.path == '/api/ytsearch':
                data, code = yt_search(q['q'][0]), 200
            elif u.path == '/api/tabsearch':
                data, code = tab_search(q['q'][0]), 200
            else:
                data, code = {'error': 'not found'}, 404
        except Exception as e:
            data, code = {'error': str(e), 'code': getattr(e, 'code', '')}, 502
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


with Server(('', PORT), Handler) as httpd:
    print(f'Guitar Coach at http://localhost:{PORT}')
    print('Note: this program reads third-party pages (Ultimate Guitar, YouTube). Use it at your own risk.')
    httpd.serve_forever()
