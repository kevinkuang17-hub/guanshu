import plistlib, re, uuid
from pathlib import Path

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


if __name__ == "__main__":
    import sys
    sys.stdout.buffer.write(profile(PROD))
