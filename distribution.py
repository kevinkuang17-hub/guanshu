"""Generate a single removable Web Clip. No accounts, MDM or root certificate payloads."""

import argparse, os, plistlib, re, uuid, subprocess
from pathlib import Path
from datetime import datetime, timezone
import qrcode
from cryptography.hazmat.primitives.serialization import (
    pkcs7,
    Encoding,
    load_pem_private_key,
)
from cryptography.hazmat.primitives import hashes
from cryptography import x509

BASE = Path(__file__).resolve().parent
PROD = "https://guanshu.aikstar.com"


def check_origin(s):
    s = s.rstrip("/")
    if not re.fullmatch(
        r"https://(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", s
    ):
        raise ValueError("需使用独立 HTTPS 域名，不含路径或端口")
    return s


def profile(origin):
    origin = check_origin(origin)
    identifier = ".".join(reversed(origin.split("//")[1].split("."))) + ".shortcut"

    def fields(kind, suffix):
        return dict(
            PayloadDisplayName="观数",
            PayloadType=kind,
            PayloadIdentifier=identifier + suffix,
            PayloadVersion=1,
            PayloadUUID=str(uuid.uuid5(uuid.NAMESPACE_URL, origin + suffix)).upper(),
        )

    item = dict(
        fields("com.apple.webClip.managed", ".webclip"),
        Label="观数",
        URL=origin + "/",
        FullScreen=True,
        IsRemovable=True,
        Precomposed=True,
        Icon=(BASE / "web/icons/180.png").read_bytes(),
    )
    return plistlib.dumps(
        dict(
            fields("Configuration", ""),
            PayloadContent=[item],
            PayloadDescription="仅添加可移除的观数网页快捷方式，访问 "
            + origin
            + "。不配置设备管理、网络或根证书。",
            PayloadRemovalDisallowed=False,
        )
    )


def sign(origin, cert, key, chain=None, password=None):
    signer = x509.load_pem_x509_certificate(Path(cert).read_bytes())
    pk = load_pem_private_key(Path(key).read_bytes(), password)
    if signer.public_key().public_numbers() != pk.public_key().public_numbers():
        raise ValueError("证书与私钥不匹配")
    try:
        if signer.extensions.get_extension_for_class(x509.BasicConstraints).value.ca:
            raise ValueError("禁止使用 CA 证书作为签名者")
    except x509.ExtensionNotFound:
        pass
    try:
        if not signer.extensions.get_extension_for_class(
            x509.KeyUsage
        ).value.digital_signature:
            raise ValueError("此证书未授予数字签名用途")
    except x509.ExtensionNotFound:
        pass
    now = datetime.now(timezone.utc)
    if not signer.not_valid_before_utc <= now < signer.not_valid_after_utc:
        raise ValueError("证书不在有效期")
    builder = (
        pkcs7.PKCS7SignatureBuilder()
        .set_data(profile(origin))
        .add_signer(signer, pk, hashes.SHA256())
    )
    if chain:
        for x in x509.load_pem_x509_certificates(Path(chain).read_bytes()):
            builder = builder.add_certificate(x)
    return builder.sign(Encoding.DER, [pkcs7.PKCS7Options.Binary])


def verify(raw, origin, ca=None):
    # Validate encapsulated content + cryptographic signature + issuer trust + expiration.
    if len(raw) > 512000:
        raise ValueError("描述文件超出限制")
    args = ["openssl", "cms", "-verify", "-binary", "-inform", "DER", "-purpose", "any"]
    if ca:
        args += ["-CAfile", str(ca), "-no-CApath", "-no-CAstore"]
    proc = subprocess.run(args, input=raw, capture_output=True, timeout=8)
    if proc.returncode or proc.stdout != profile(origin):
        raise ValueError("签名、证书链、域名或载荷校验失败")
    return True


def qr_bytes(url):
    # Pure Python SVG, no tracking service.
    q = qrcode.QRCode(border=4, error_correction=qrcode.constants.ERROR_CORRECT_M)
    q.add_data(url)
    m = q.get_matrix()
    size = len(m)
    path = "".join(
        f"M{x} {y}h1v1h-1z"
        for y, row in enumerate(m)
        for x, bit in enumerate(row)
        if bit
    )
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path fill="#102f31" d="{path}"/></svg>'.encode()


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="签发或核验 iOS Web Clip 及生成安装二维码")
    ap.add_argument("mode", choices=["sign", "check", "qr"])
    ap.add_argument("--origin", default=PROD)
    ap.add_argument("--cert")
    ap.add_argument("--key")
    ap.add_argument("--chain")
    ap.add_argument("--ca")
    ap.add_argument("--prompt", action="store_true")
    ap.add_argument("--path", type=Path, default=BASE / "deploy/guanshu.mobileconfig")
    a = ap.parse_args()
    site = check_origin(a.origin)
    if a.mode == "qr":
        (BASE / "install.svg").write_bytes(qr_bytes(site + "/install"))
    elif a.mode == "check":
        verify(a.path.read_bytes(), site, a.ca)
        print("签名和 Web Clip 内容已验证")
    else:
        if not a.cert or not a.key:
            ap.error("请提供 --cert 与 --key")
        from getpass import getpass

        raw = sign(
            site,
            a.cert,
            a.key,
            a.chain,
            getpass("私钥口令：").encode() if a.prompt else None,
        )
        verify(raw, site, a.ca)
        tmp = a.path.with_suffix(".tmp")
        tmp.write_bytes(raw)
        os.replace(tmp, a.path)
        print("已签名并验证", a.path)


def install_png(origin):
    """Render a one-bit PNG with a four-module quiet zone. No image library needed."""
    import struct
    import zlib

    code = qrcode.QRCode(border=4, error_correction=qrcode.constants.ERROR_CORRECT_Q)
    code.add_data(check_origin(origin) + "/install")
    grid = code.get_matrix()
    scale = 24
    side = len(grid) * scale
    pixels = b"".join(
        (b"\x00" + b"".join((b"\x00" if black else b"\xff") * (scale // 8)
                            for black in line)) * scale
        for line in grid
    )

    def chunk(kind, data):
        return (struct.pack(">I", len(data)) + kind + data
                + struct.pack(">I", zlib.crc32(kind + data)))

    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", side, side, 1, 0, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(pixels, 9)) + chunk(b"IEND", b""))
