"""เก็บ trip.json ไว้บน GitHub (branch แยก) เพื่อไม่ให้ข้อมูลหายเวลา Render deploy ใหม่ / พักเครื่อง

เปิดใช้โดยตั้ง environment variables:
  GITHUB_TOKEN   = Fine-grained token (สิทธิ์ Contents: Read and write เฉพาะ repo นี้)
  GITHUB_REPO    = whachiragorn/trip-planner
  GITHUB_BRANCH  = data          (ค่าเริ่มต้น · แยกจาก main เพื่อไม่ให้ Render deploy ทุกครั้งที่แก้)
  GITHUB_PATH    = trip.json     (ค่าเริ่มต้น)
ถ้าไม่ตั้ง GITHUB_TOKEN → ทำงานเหมือนเดิม (เก็บไฟล์ในเครื่องอย่างเดียว)
"""
import base64, json, os, threading, time, urllib.request, urllib.error

TOKEN = os.environ.get('GITHUB_TOKEN', '').strip()
REPO = os.environ.get('GITHUB_REPO', 'whachiragorn/trip-planner').strip()
BRANCH = os.environ.get('GITHUB_BRANCH', 'data').strip()
PATH = os.environ.get('GITHUB_PATH', 'trip.json').strip()
DEBOUNCE = float(os.environ.get('GITHUB_DEBOUNCE', '3'))  # รวมการแก้ที่ติดกันเป็น commit เดียว
API = 'https://api.github.com'


def log(*a):
    print('[github]', *a, flush=True)


def gh(method, path, body=None):
    """Call the GitHub REST API. Returns (status, json_or_None)."""
    req = urllib.request.Request(
        API + path, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={
            'Authorization': f'Bearer {TOKEN}',
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'trip-planner-server',
            **({'Content-Type': 'application/json'} if body is not None else {}),
        })
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b'null')
        except ValueError:
            return e.code, None


class GitHubStore:
    def __init__(self, local_path):
        self.enabled = bool(TOKEN and REPO)
        self.local_path = local_path
        self.lock = threading.Lock()
        self.cond = threading.Condition(self.lock)
        self.data = None          # latest trip data (dict)
        self.sha = None           # sha of file on GitHub
        self.loaded = False       # True once we know GitHub's state
        self.dirty = False        # unsaved changes waiting to be pushed
        self.last_change = 0.0
        self.last_error = ''
        self.last_try = 0.0
        self.last_sync = 0.0
        if self.enabled:
            threading.Thread(target=self._worker, daemon=True).start()

    # ---------- local file ----------
    def _read_local(self):
        if os.path.exists(self.local_path):
            with open(self.local_path, encoding='utf-8') as f:
                return json.load(f)
        return None

    def _write_local(self, data):
        tmp = self.local_path + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
        os.replace(tmp, self.local_path)

    # ---------- GitHub ----------
    def _ensure_branch(self):
        s, _ = gh('GET', f'/repos/{REPO}/branches/{BRANCH}')
        if s == 200:
            return True
        if s != 404:
            raise RuntimeError(f'check branch failed: HTTP {s}')
        s, repo = gh('GET', f'/repos/{REPO}')
        if s != 200:
            raise RuntimeError(f'read repo failed: HTTP {s} (token ถูกต้อง/มีสิทธิ์ repo นี้ไหม?)')
        base = repo['default_branch']
        s, ref = gh('GET', f'/repos/{REPO}/git/ref/heads/{base}')
        if s != 200:
            raise RuntimeError(f'read {base} failed: HTTP {s}')
        s, _ = gh('POST', f'/repos/{REPO}/git/refs', {'ref': f'refs/heads/{BRANCH}', 'sha': ref['object']['sha']})
        if s not in (201, 422):  # 422 = already exists (race)
            raise RuntimeError(f'create branch failed: HTTP {s}')
        log(f'created branch "{BRANCH}" from "{base}"')
        return True

    def _fetch(self):
        """Return (data, sha); (None, None) if the file doesn't exist yet."""
        s, body = gh('GET', f'/repos/{REPO}/contents/{PATH}?ref={BRANCH}')
        if s == 404:
            return None, None
        if s != 200:
            raise RuntimeError(f'read {PATH} failed: HTTP {s}')
        if body.get('content'):
            raw = base64.b64decode(body['content'])
        else:  # >1MB files come without inline content
            req = urllib.request.Request(body['download_url'], headers={'Authorization': f'Bearer {TOKEN}', 'User-Agent': 'trip-planner-server'})
            raw = urllib.request.urlopen(req, timeout=20).read()
        return json.loads(raw.decode('utf-8')), body['sha']

    def _push(self, data, sha):
        content = base64.b64encode(json.dumps(data, ensure_ascii=False, indent=1).encode('utf-8')).decode()
        body = {'message': f'Update trip data from web ({time.strftime("%Y-%m-%d %H:%M", time.gmtime(time.time() + 7 * 3600))} ICT)',
                'content': content, 'branch': BRANCH}
        if sha:
            body['sha'] = sha
        s, res = gh('PUT', f'/repos/{REPO}/contents/{PATH}', body)
        if s in (200, 201):
            return res['content']['sha']
        if s in (409, 422):  # sha out of date → refresh and retry once (last write wins)
            _, fresh = self._fetch()
            body['sha'] = fresh
            s, res = gh('PUT', f'/repos/{REPO}/contents/{PATH}', body)
            if s in (200, 201):
                return res['content']['sha']
        raise RuntimeError(f'save failed: HTTP {s} {(res or {}).get("message", "")}')

    # ---------- public API ----------
    def ensure_loaded(self):
        """Load from GitHub once (retry at most every 30 s if it fails)."""
        if not self.enabled or self.loaded:
            return
        with self.lock:
            if self.loaded or time.time() - self.last_try < 30:
                return
            self.last_try = time.time()
            try:
                self._ensure_branch()
                data, sha = self._fetch()
                if data is None:  # first run: seed GitHub with the local file
                    data = self._read_local()
                    if data is not None:
                        sha = self._push(data, None)
                        log(f'seeded {PATH} on "{BRANCH}" from local file')
                if data is not None and not self.dirty:
                    self.data, self.sha = data, sha
                    self._write_local(data)
                elif self.dirty:
                    self.sha = sha  # keep the newer local edit, push it on top
                self.loaded = True
                self.last_sync = time.time()
                self.last_error = ''
                log(f'loaded {REPO}@{BRANCH}:{PATH}')
            except Exception as e:  # network / auth problem → keep serving the local file
                self.last_error = str(e)
                log('load error:', e)

    def refresh_if_stale(self):
        """Pick up external commits to the data branch without restarting the server."""
        if not self.enabled or not self.loaded:
            return
        with self.lock:
            if self.dirty or time.time() - self.last_sync < 5:
                return
            self.last_sync = time.time()
            cur_sha = self.sha
        try:
            data, sha = self._fetch()
            if data is not None and sha != cur_sha:
                with self.lock:
                    if not self.dirty:
                        self.data, self.sha = data, sha
                        self._write_local(data)
                        log(f'synced newer {PATH} from "{BRANCH}"')
        except Exception as e:
            log('refresh error:', e)

    def get(self):
        self.ensure_loaded()
        self.refresh_if_stale()
        with self.lock:
            if self.data is None:
                self.data = self._read_local()
            return self.data

    def put(self, data):
        with self.lock:
            self.data = data
            self._write_local(data)
            if self.enabled:
                self.dirty = True
                self.last_change = time.time()
                self.cond.notify()

    def flush(self, timeout=15):
        """Push pending changes now (used on shutdown)."""
        end = time.time() + timeout
        with self.lock:
            self.last_change = 0
            self.cond.notify()
        while time.time() < end:
            with self.lock:
                if not self.dirty:
                    return True
            time.sleep(0.2)
        return False

    def status(self):
        with self.lock:
            return {'storage': 'github' if self.enabled else 'local', 'repo': REPO if self.enabled else None,
                    'branch': BRANCH if self.enabled else None, 'loaded': self.loaded,
                    'pending': self.dirty, 'error': self.last_error}

    def _worker(self):
        while True:
            with self.lock:
                while not self.dirty:
                    self.cond.wait()
                wait = self.last_change + DEBOUNCE - time.time()
                if wait > 0:
                    self.cond.wait(wait)
                    continue
                data, sha, loaded = self.data, self.sha, self.loaded
            if not loaded:
                self.ensure_loaded()
                if not self.loaded:
                    time.sleep(10)
                    continue
                with self.lock:
                    sha = self.sha
            try:
                new_sha = self._push(data, sha)
                with self.lock:
                    self.sha = new_sha
                    if self.data is data:  # nothing changed while pushing
                        self.dirty = False
                    self.last_error = ''
                log('saved to GitHub')
            except Exception as e:
                with self.lock:
                    self.last_error = str(e)
                log('save error:', e, '→ retry in 10 s')
                time.sleep(10)
