import official, maxcheck
import gzip, base64
import sys, os, threading, webbrowser, secrets, json
from distribution import check_origin, verify, qr_bytes, install_png
from waitress import serve
from subprocess import TimeoutExpired
from http import HTTPStatus
from urllib.parse import urlsplit
from engine import atomic
from pathlib import Path
from engine import Engine, encode
from accounts import Accounts, Denied, Forbidden, Slow

BASE = Path(__file__).resolve().parent


def html(snapshot=None):
    src = (BASE / "web/index.html").read_text("utf-8")
    if snapshot is not None:
        src = src.replace("<!--MOBILE-->", "")
    else:
        src = src.replace(
            "<!--MOBILE-->",
            '<link rel="icon" href="/icons/192.png"><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icons/180.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="观数"><meta name="mobile-web-app-capable" content="yes">',
        )
    payload = "null"
    if snapshot is not None:
        raw = base64.b64encode(gzip.compress(encode(snapshot), mtime=0)).decode()
        src = src.replace(">const snapshot=", ">(async()=>{const snapshot=").replace(
            "</script>",
            "})().catch(()=>document.querySelector('#root').textContent='请使用新版 Chrome 或 Safari 浏览器查看此演示。')</script>",
        )
        payload = (
            "await new Response(new Blob([Uint8Array.from(atob('"
            + raw
            + "'),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).json()"
        )
    return (
        src.replace(
            "/*STYLE*/",
            (BASE / "web/style.css").read_text("utf-8")
            + (BASE / "web/add.css").read_text("utf-8")
            + (BASE / "web/mobile.css").read_text("utf-8")
            + (BASE / "web/pro.css").read_text("utf-8")
            + (BASE / "web/insights.css").read_text("utf-8")
            + (BASE / "web/settlement.css").read_text("utf-8")
            + (BASE / "web/entries.css").read_text("utf-8")
            + (BASE / "web/sources.css").read_text("utf-8"),
        )
        .replace("/*DATA*/null", payload)
        .replace(
            "/*SCRIPT*/",
            "\n".join(
                (BASE / f"web/{part}.js").read_text("utf-8")
                for part in (
                    "privacy",
                    "access",
                    "identity",
                    "wallet",
                    "settlement",
                    "entries",
                    "sources",
                    "max",
                    "ultra",
                    "longrun",
                    "study",
                    "plan",
                    "pro",
                    "fields",
                    "insights",
                    "scan",
                    "features",
                    "main",
                )
            ),
        )
    )


STATIC = {
    "/jsQR.min.js": "application/javascript",
    "/jsQR.LICENSE": "text/plain",
    "/manifest.webmanifest": "application/manifest+json",
    "/sw.js": "application/javascript",
    **{f"/icons/{n}.png": "image/png" for n in (180, 192, 512)},
}


class Application:
    def __init__(self, engine, origin=None, profile_path=None):
        self.engine = engine
        self.accounts = Accounts(engine)
        self.remote = bool(origin)
        self.origin = check_origin(origin) if origin else "http://127.0.0.1:8765"
        self.host = urlsplit(self.origin).netloc
        self.web = BASE / "web"
        self.files = {
            p: ((self.web / p[1:]).read_bytes(), mime) for p, mime in STATIC.items()
        }
        self.template = html()
        self.profile_path = profile_path if self.remote else None
        self.clip_lock = threading.Lock()
        self.auth_slots = threading.BoundedSemaphore(2)
        self.clip_cache = (None, 0, None)
        self.setup = engine.root / "first-login.txt"
        if self.remote:
            self.files.update(
                {
                    f"/{k}.svg": (
                        qr_bytes(self.origin + "/install/" + k),
                        "image/svg+xml",
                    )
                    for k in ("ios", "android")
                }
            )
            self.files["/install.png"] = (install_png(self.origin), "image/png")
            self.files["/install.svg"] = (
                qr_bytes(self.origin + "/install"),
                "image/svg+xml",
            )

    def verified_clip(self, fresh=False):
        import time
        if not self.profile_path:
            return None
        with self.clip_lock:
            try:
                st = self.profile_path.stat()
                revision = (st.st_ino, st.st_mtime_ns, st.st_size)
                old, until, data = self.clip_cache
                now = time.monotonic()
                if not fresh and old == revision and now < until:
                    return data
                with self.profile_path.open("rb") as f:
                    raw = f.read(512001)
                verify(raw, self.origin)
                self.clip_cache = (revision, now + 60, raw)
                return raw
            except (ValueError, OSError, RuntimeError, TimeoutExpired):
                self.clip_cache = (None, 0, None)
                return None

    def setup_link(self):
        return (
            self.origin + "/" + ("#" + self.accounts.boot if self.accounts.boot else "")
        )

    def install(self):
        page = (self.web / "install.html").read_text("utf-8")
        info = '<p class="note">暂未提供有效的签名描述文件。请使用下方 Safari 方式。</p>'
        if self.verified_clip():
            info = """<p class="badge">已签名 · 可移除的网页图标</p>
<a id="profile" class="primary" href="/guanshu.mobileconfig">下载 iOS 安装描述文件</a>
<h2>在 Safari 中安装</h2>
<ol><li>点击上方按钮，在下载提示中点「允许」。</li>
<li>在 8 分钟内打开「设置」→「已下载描述文件」。也可在「通用」→「VPN 与设备管理」中查看。</li>
<li>核对观数、guanshu.aikstar.com 和签名状态，点「安装」。若显示未验证，请取消并使用下方方式。</li></ol>
<small>只添加观数网页图标，不配置 VPN、设备管理或根证书。</small>""".replace("guanshu.aikstar.com", self.host)
        if not self.remote:
            page = page.replace('class="installer"', 'class="installer local"')
            page = page.replace(' src="/install.png"', '')
        return page.replace("<!--PROFILE-->", info).replace("INSTALL_URL", self.origin + "/install")

    def __call__(self, env, start):
        nonce = secrets.token_urlsafe(24)

        def emit(status, obj, ctype="application/json", extra=()):
            if isinstance(obj, str):
                raw = obj.replace("APP_NONCE", nonce).encode()
            elif isinstance(obj, bytes):
                raw = obj
            else:
                raw = encode(obj)
            headers = [
                (
                    "Content-Type",
                    ctype + ("; charset=utf-8" if ctype.startswith("text/") else ""),
                ),
                ("Content-Length", str(len(raw))),
                ("Cache-Control", "private, no-store"),
                ("Cloudflare-CDN-Cache-Control", "no-store"),
                ("X-Content-Type-Options", "nosniff"),
                ("Referrer-Policy", "no-referrer"),
                ("X-Frame-Options", "DENY"),
                ("Permissions-Policy", ("camera=(self)" if path == "/" else "camera=()") + ", microphone=(), geolocation=()"),
                (
                    "Content-Security-Policy",
                    f"default-src 'none'; script-src 'nonce-{nonce}'; style-src 'unsafe-inline'; manifest-src 'self'; worker-src 'self'; media-src 'self' blob:; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
                    if ctype == "text/html"
                    else "default-src 'none'; connect-src 'self'; frame-ancestors 'none'",
                ),
            ]
            if self.remote:
                headers.append(("Strict-Transport-Security", "max-age=31536000"))
            start(f"{status} {HTTPStatus(status).phrase}", headers + list(extra))
            return [b"" if env["REQUEST_METHOD"] == "HEAD" else raw]

        path = env["PATH_INFO"]
        method = env["REQUEST_METHOD"]
        if env.get("HTTP_HOST") != self.host:
            return emit(403, {})
        if self.remote and env.get("wsgi.url_scheme") != "https":
            if method in ("GET", "HEAD"):
                return emit(308, {}, extra=[("Location", self.origin + "/")])
            return emit(403, {})
        if env.get("HTTP_ORIGIN", self.origin) != self.origin:
            return emit(403, {})
        read = method in ("GET", "HEAD")
        if read:
            if path == "/":
                return emit(200, self.template, "text/html")
            if path in self.files:
                return emit(200, *self.files[path])
            if path in ("/install", "/install/android", "/install/ios"):
                return emit(200, self.install(), "text/html")
            if path == "/guanshu.mobileconfig":
                clip = self.verified_clip(fresh=True)
                if not clip:
                    return emit(404, {})
                return emit(
                    200,
                    clip,
                    "application/x-apple-aspen-config",
                    [
                        (
                            "Content-Disposition",
                            'inline; filename="guanshu.mobileconfig"',
                        )
                    ],
                )
            if path not in ("/public", "/api"):
                return emit(404, {})
        elif method != "POST" or path in ("/api", "/public"):
            return emit(405, {})
        try:
            body = {}
            if not read:
                if env.get("HTTP_ORIGIN") != self.origin:
                    return emit(403, {})
                size = int(env.get("CONTENT_LENGTH") or 0)
                if (
                    not 0 < size <= 8192
                    or env.get("CONTENT_TYPE", "").split(";")[0] != "application/json"
                ):
                    return emit(400, {})
                body = json.loads(env["wsgi.input"].read(size))
                if not isinstance(body, dict):
                    raise ValueError("无效输入")
            header = env.get("HTTP_AUTHORIZATION", "")
            token = header[7:] if header.startswith("Bearer ") else ""
            guarded = path in ("/login", "/enroll", "/confirm", "/manage")
            if guarded and not self.auth_slots.acquire(blocking=False):
                raise Slow(2)
            try:
                obj = self.accounts.route(
                    path,
                    body,
                    token,
                    env.get("HTTP_X_ACTIVITY") == "1",
                    env.get("HTTP_X_MARKET", "HK"),
                    env.get("HTTP_X_REVISION", ""),
                    agent=env.get("HTTP_USER_AGENT", "")[:512],
                )
            finally:
                if guarded:
                    self.auth_slots.release()
            if self.remote and path == "/confirm" and not self.accounts.boot:
                self.setup.unlink(missing_ok=True)
            return emit(200, obj)
        except Slow as ex:
            return emit(429, dict(error=str(ex)), extra=[("Retry-After", str(ex.seconds))])
        except (Denied, Forbidden) as ex:
            return emit(
                {Denied: 401, Forbidden: 403}[type(ex)], {"error": str(ex)}
            )
        except (TypeError, KeyError, AttributeError, ValueError, RecursionError) as ex:
            msg = (
                str(ex)
                if type(ex) == ValueError and any("一" <= c <= "龥" for c in str(ex))
                else "请检查输入内容"
            )
            return emit(400, dict(error=msg))
        except OSError:
            return emit(503, dict(error="存档读写失败，请检查磁盘及目录权限"))


if __name__ == "__main__":
    os.umask(0o077)
    origin = os.environ.get("PUBLIC_ORIGIN")
    if "--server" in sys.argv and not origin:
        sys.exit("服务模式需要 PUBLIC_ORIGIN")
    e = Engine(Path(os.getenv("DATA_DIR", str(BASE / "private"))))
    app = Application(e, origin, BASE / "deploy/guanshu.mobileconfig")
    listen = "127.0.0.1:8765"
    options = {}
    if app.remote:
        if app.accounts.boot:
            atomic(app.setup, (app.setup_link() + "\n").encode())
        else:
            app.setup.unlink(missing_ok=True)
        print(
            "服务地址 "
            + app.origin
            + "，首次初始化链接位于私有数据目录 first-login.txt。",
            flush=True,
        )
        if os.environ.get("CONTAINER_NETWORK") == "1":
            listen = "0.0.0.0:8765"
        # This listener must be reachable only via the dedicated Tunnel connector.
        options = dict(
            trusted_proxy="*" if listen.startswith("0.") else "127.0.0.1",
            trusted_proxy_headers={"x-forwarded-proto"},
        )
    else:
        print("本机模式。请勿分享初始化链接。\n" + app.setup_link(), flush=True)
        if "--no-browser" not in sys.argv:
            webbrowser.open(app.setup_link())
    threading.Thread(target=e.loop, daemon=True).start()
    threading.Thread(target=app.accounts.mo.loop, daemon=True).start()
    import drawlive, longrun
    threading.Thread(target=longrun.loop, args=(e,app.accounts.mo),daemon=True).start()
    threading.Thread(target=drawlive.loop, args=(app.accounts.mo,), daemon=True).start()
    threading.Thread(target=maxcheck.loop, args=(e,app.accounts.mo), daemon=True).start()
    threading.Thread(target=official.loop, args=(e,), daemon=True).start()
    serve(
        app,
        listen=listen,
        threads=6,
        channel_timeout=35,
        max_request_body_size=8192,
        max_request_header_size=32768,
        **options,
    )
