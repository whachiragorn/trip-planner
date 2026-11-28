#!/usr/bin/env python3
"""เซิร์ฟเวอร์เล็ก ๆ สำหรับแชร์แผนเที่ยวให้เพื่อนแก้ไขร่วมกัน (ใช้ Python มาตรฐาน ไม่ต้องติดตั้งอะไรเพิ่ม)

วิธีใช้:  python3 server.py            → เปิด http://localhost:8000
          python3 server.py 8080       → เปลี่ยนพอร์ต
การแก้ไขทั้งหมดจะถูกบันทึกลงไฟล์ trip.json ในโฟลเดอร์นี้

หน้า Login (ไม่บังคับ):
  ตั้ง environment variable  TRIP_PASSWORD=รหัสผ่าน  → ทุกหน้าต้องใส่รหัสก่อนเข้า
  ถ้าไม่ตั้ง → เปิดได้เลยเหมือนเดิม
  ออกจากระบบ: เปิด /logout
"""
import json, os, sys, shutil, time, hmac, hashlib, signal, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import parse_qs
from github_store import GitHubStore

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, 'trip.json')
LOGIN_PAGE = os.path.join(ROOT, 'login.html')
# เก็บข้อมูลถาวรบน GitHub ถ้าตั้ง GITHUB_TOKEN (ดู github_store.py) — ไม่ตั้งก็ใช้ไฟล์ในเครื่องเหมือนเดิม
STORE = GitHubStore(DATA)

PASSWORD = os.environ.get('TRIP_PASSWORD', '')
# key used to sign the login cookie; derived from the password so it survives restarts,
# and changing the password logs everyone out
SECRET = (os.environ.get('SECRET_KEY') or ('trip:' + PASSWORD)).encode()
COOKIE = 'trip_auth'
MAX_AGE = 60 * 60 * 24 * 30  # 30 วัน
TOKEN = hmac.new(SECRET, b'trip-planner-auth-v1', hashlib.sha256).hexdigest()
PRIVATE = ('/server.py', '/github_store.py', '/procfile', '/requirements.txt', '/readme.md', '/login.html')


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    # ---------- helpers ----------
    @property
    def route(self):
        return self.path.split('?')[0]

    def _json(self, code, body):
        raw = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _redirect(self, to, cookie=None):
        self.send_response(303)
        self.send_header('Location', to)
        self.send_header('Cache-Control', 'no-store')
        if cookie:
            self.send_header('Set-Cookie', cookie)
        self.send_header('Content-Length', '0')
        self.end_headers()

    def _authed(self):
        if not PASSWORD:
            return True
        for part in self.headers.get('Cookie', '').split(';'):
            k, _, v = part.strip().partition('=')
            if k == COOKIE and hmac.compare_digest(v, TOKEN):
                return True
        return False

    def _cookie(self, value, max_age):
        secure = '; Secure' if self.headers.get('X-Forwarded-Proto', '') == 'https' else ''
        return f'{COOKIE}={value}; Path=/; Max-Age={max_age}; HttpOnly; SameSite=Lax{secure}'

    def _guard(self):
        """Return True if the request may continue."""
        r = self.route
        # never serve dotfiles (.git, .env …) or server-side files
        if '/.' in r or r.lower() in PRIVATE:
            self._json(404, {'error': 'not found'})
            return False
        if self._authed():
            return True
        if r.startswith('/api/'):
            self._json(401, {'error': 'login required'})
        else:
            self._redirect('/login')
        return False

    # ---------- routes ----------
    def do_GET(self):
        r = self.route
        if r == '/login':
            if not PASSWORD or self._authed():
                return self._redirect('/')
            with open(LOGIN_PAGE, 'rb') as f:
                raw = f.read()
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(raw)))
            self.end_headers()
            return self.wfile.write(raw)
        if r == '/logout':
            return self._redirect('/login' if PASSWORD else '/', self._cookie('', 0))
        if not self._guard():
            return
        if r == '/api/trip':
            return self._json(200, STORE.get() or {})
        if r == '/api/status':
            return self._json(200, STORE.status())
        return super().do_GET()

    def do_HEAD(self):
        if self._guard():
            return super().do_HEAD()

    def do_POST(self):
        if self.route != '/login':
            return self._json(404, {'error': 'not found'})
        n = min(int(self.headers.get('Content-Length', 0) or 0), 10_000)
        form = parse_qs(self.rfile.read(n).decode('utf-8', 'replace'))
        pw = (form.get('password') or [''])[0]
        if PASSWORD and hmac.compare_digest(pw.encode(), PASSWORD.encode()):
            return self._redirect('/', self._cookie(TOKEN, MAX_AGE))
        time.sleep(1)  # slow down password guessing
        return self._redirect('/login?e=1')

    def do_PUT(self):
        if self.route != '/api/trip':
            return self._json(404, {'error': 'not found'})
        if not self._guard():
            return
        try:
            n = int(self.headers.get('Content-Length', 0))
            if n > 5_000_000:
                return self._json(413, {'error': 'too large'})
            data = json.loads(self.rfile.read(n))
            if not isinstance(data, dict) or 'days' not in data:
                raise ValueError('invalid')
        except Exception:
            return self._json(400, {'error': 'invalid json'})
        if os.path.exists(DATA):
            shutil.copy(DATA, DATA + '.bak')
        STORE.put(data)  # writes trip.json now, pushes to GitHub a few seconds later
        return self._json(200, {'ok': True, 'saved': time.time(), 'storage': STORE.status()['storage']})


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get('PORT', 8000))
    print(f'🌏 Shanghai Trip → http://localhost:{port}  (Ctrl+C เพื่อหยุด)')
    print('🔒 เปิดใช้หน้า Login แล้ว' if PASSWORD else '🔓 ไม่มีรหัสผ่าน (ตั้ง TRIP_PASSWORD เพื่อเปิดหน้า Login)')
    print('☁️ เก็บข้อมูลบน GitHub' if STORE.enabled else '💾 เก็บข้อมูลในไฟล์ trip.json (ตั้ง GITHUB_TOKEN เพื่อเก็บถาวรบน GitHub)', flush=True)

    def _shutdown(*_):  # Render sends SIGTERM before sleeping/redeploying → save pending edits first
        print('flushing pending changes…', flush=True)
        STORE.flush()
        sys.exit(0)
    signal.signal(signal.SIGTERM, _shutdown)

    threading.Thread(target=STORE.ensure_loaded, daemon=True).start()  # load from GitHub at startup without blocking
    ThreadingHTTPServer(('0.0.0.0', port), Handler).serve_forever()
