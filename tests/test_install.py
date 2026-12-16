import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import Application, Engine
from webclip import PROD


class Install(unittest.TestCase):
    def test_signed_update(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def run(*args, data=None):
                return subprocess.run(["openssl", *args], input=data, cwd=root,
                                      capture_output=True, check=True).stdout

            run("req", "-new", "-x509", "-nodes", "-newkey", "ec",
                "-pkeyopt", "ec_paramgen_curve:P-256", "-subj", "/CN=testCA",
                "-keyout", "ca.key", "-out", "ca.pem", "-days", "1",
                "-addext", "basicConstraints=critical,CA:TRUE")
            run("req", "-new", "-nodes", "-newkey", "ec", "-pkeyopt",
                "ec_paramgen_curve:P-256", "-subj", "/CN=guanshu.aikstar.com",
                "-keyout", "leaf.key", "-out", "leaf.csr")
            run("x509", "-req", "-in", "leaf.csr", "-CA", "ca.pem", "-CAkey",
                "ca.key", "-CAcreateserial", "-out", "leaf.pem", "-days", "1")
            xml = subprocess.check_output(["python3", "-I", "webclip.py"])
            def sign():
                return run("cms", "-sign", "-binary", "-nodetach", "-md", "sha256",
                           "-outform", "DER", "-signer", "leaf.pem", "-inkey",
                           "leaf.key", "-certfile", "ca.pem", data=xml)

            path = root / "guanshu.mobileconfig"
            app = Application(Engine(tmp), PROD, path)
            def download():
                response = []
                env = dict(PATH_INFO="/guanshu.mobileconfig", REQUEST_METHOD="GET",
                           HTTP_HOST=app.host, **{"wsgi.url_scheme": "https"})
                data = b"".join(app(env, lambda status, headers: response.extend(
                    [status, dict(headers)["Content-Type"]])))
                return (*response, data)

            self.assertNotIn('id="profile"', app.install())
            path.write_bytes(sign())
            self.assertEqual(download()[0], "404 Not Found")
            with patch.dict(os.environ, SSL_CERT_FILE=str(root / "ca.pem")):
                for _ in range(2):
                    signed = sign()
                    path.with_suffix(".new").write_bytes(signed)
                    path.with_suffix(".new").replace(path)
                    self.assertIn('id="profile"', app.install())
                    self.assertEqual(download(), ("200 OK", "application/x-apple-aspen-config", signed))
                path.write_bytes(signed[:-10])
                self.assertNotIn('id="profile"', app.install())
                self.assertEqual(download()[0], "404 Not Found")
