"""Read-only diagnostic for guanshu.aikstar.com on Linux. No packet files or secrets."""
import collections
import ipaddress
import json
import os
import shutil
import struct
import subprocess
import sys
import time
import urllib.request

HOST = "guanshu.aikstar.com"
PORTS = (443, 18765)


def probe():
    subprocess.run([
        "curl", "-sS", "--max-time", "8", "-o", "/dev/null",
        "-w", "公网 HTTP %{http_code}\\n", f"https://{HOST}/public?diag={time.time_ns()}"
    ], check=False)


def inspect_hello(packet, counts):
    # Linux cooked capture v2. Only accept inbound TCP to the two origin ports.
    if len(packet) < 60 or packet[10] != 0:
        return
    ip = packet[20:]
    if ip[0] >> 4 == 4 and ip[9] == 6:
        tcp = ip[(ip[0] & 15) * 4:]
    elif ip[0] >> 4 == 6 and ip[6] == 6:
        tcp = ip[40:]
    else:
        return
    if len(tcp) < 20:
        return
    port = int.from_bytes(tcp[2:4], 'big')
    if port not in PORTS:
        return
    payload = tcp[(tcp[12] >> 4) * 4:]
    if not (payload.startswith(b'\x16\x03') and payload[5:6] == b'\x01'):
        return
    counts[port, "hello"] += 1
    name = HOST.encode()
    ext = struct.pack("!HHHBH", 0, len(name)+5, len(name)+3, 0, len(name)) + name
    if ext in payload:
        counts[port, "match"] += 1


def main():
    if os.geteuid() or not all(shutil.which(x) for x in ("tcpdump", "curl", "timeout")):
        sys.exit("请以 root 运行，需要 tcpdump、curl、timeout")
    with urllib.request.urlopen("https://api.cloudflare.com/client/v4/ips", timeout=10) as r:
        ranges = json.load(r)["result"]
    nets = [ipaddress.ip_network(c) for k in ("ipv4_cidrs","ipv6_cidrs") for c in ranges[k]]
    if not nets or any(n.prefixlen < 8 for n in nets):
        sys.exit("Cloudflare 网段列表异常，停止检查")
    select = "tcp and (dst port 443 or dst port 18765) and (" + " or ".join(
        "src net " + str(n) for n in nets) + ")"
    print("正在检查 Cloudflare 来向的 TLS 握手，约 15 秒。不会保存数据包。", flush=True)
    cmd = ["timeout", "-s", "INT", "15", "tcpdump", "-p", "-i", "any", "-y",
           "LINUX_SLL2", "-Q", "in", "--immediate-mode", "-U", "-s", "2048", "-w", "-", select]
    counts = collections.Counter()
    with subprocess.Popen(cmd, stdout=subprocess.PIPE) as proc:
        stream = proc.stdout
        header = stream.read(24)
        if len(header) != 24:
            sys.exit("抓包未启动，请检查 tcpdump 报错")
        order = "<" if header[:2] in (b"\xd4\xc3", b"\x4d\x3c") else ">"
        if struct.unpack_from(order+"I", header, 20)[0] != 276:
            sys.exit("抓包格式与 Linux SLL2 不匹配")
        request = subprocess.Popen([sys.executable, __file__, "--public"])
        while True:
            record = stream.read(16)
            if len(record) < 16:
                break
            size = struct.unpack_from(order+"I",record,8)[0]
            if size > 2048:
                sys.exit("抓包长度异常")
            inspect_hello(stream.read(size), counts)
        request.wait()
        if proc.wait() not in (0, 124):
            sys.exit("捕获异常中断，结果不可用")
    for port in PORTS:
        print(f'{port}  Cloudflare 握手片段 {counts[port,"hello"]}  观数域名匹配 {counts[port,"match"]}')
    if not sum(counts[p,"match"] for p in PORTS):
        print("未捕获完整匹配。不能据此断定端口，需核对橙云 DNS、源站规则及 SNI。")


if __name__ == "__main__":
    probe() if sys.argv[1:] == ["--public"] else main()
