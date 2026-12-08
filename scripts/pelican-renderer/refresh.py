#!/usr/bin/env python3
"""Refresh the gallery's video cache without giving the renderer network access."""
import fcntl
import hashlib
import hmac
import json
import os
import re
import shutil
import subprocess
import tempfile
import urllib.request
from pathlib import Path

SOURCE = "http://127.0.0.1:8080/api/v1/public/pelican-showcase"
MAX_SOURCE = 512 << 10
MAX_VIDEO = 4 << 20
SENSITIVE = re.compile(
    r"\b(?:sk-(?:ant-)?[a-z0-9_-]{16,}|bearer\s+[a-z0-9_-]{16,}|"
    r"tosky|necoapi|moerouter|sbbbbbbbbb\.xyz|"
    r"sub2api(?::[0-9]+|\.[a-z0-9.-]+)|snow-(?:pool|newapi)-[a-z0-9.-]+|[0-9a-f]{24,})\b",
    re.IGNORECASE,
)
CONTAINER = "snow-pelican-renderer-job"
NETWORK_URL = re.compile(
    r"""(?i)\b(?:https?|wss?|ftp)://(?!www\.w3\.org/(?:2000/svg|1999/xlink|1999/xhtml))[^\s"'<>()]+"""
)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def request(path, key):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    req = urllib.request.Request(SOURCE + path, headers={"Authorization": "Bearer " + key})
    with opener.open(req, timeout=8) as response:
        data = response.read(MAX_SOURCE + 1)
    if len(data) > MAX_SOURCE:
        raise ValueError("Gallery payload is too large")
    envelope = json.loads(data)
    if envelope.get("code") != 0:
        raise ValueError("Gallery source returned an error")
    return envelope["data"]


def preview_ref(key, item_id):
    return hmac.digest(key.encode(), f"pelican-media-v1:{item_id}".encode(), hashlib.sha256).hex()[:32]


def refresh(root):
    key = (root / "gallery-key").read_text().strip()
    media = root / "media"
    media.mkdir(exist_ok=True)
    manifest = request("", key)
    if not manifest["enabled"]:
        return

    groups = manifest["groups"]
    private = {group["name"].casefold() for group in groups if len(group.get("name", "")) >= 8}
    items = sorted(
        (item for group in groups for item in group["items"]
         if item["model_id"].partition("-")[0] in {"gpt", "claude", "gemini"}),
        key=lambda item: item["generated_at"],
        reverse=True,
    )
    if any(type(item["id"]) is not int or item["id"] <= 0 for item in items):
        raise ValueError("Gallery returned an invalid item reference")

    with tempfile.TemporaryDirectory(prefix="render-", dir=root) as scratch:
        stage = Path(scratch)
        incoming, output = stage / "input", stage / "output"
        incoming.mkdir(mode=0o755)
        incoming.chmod(0o755)
        output.mkdir(mode=0o777)
        output.chmod(0o777)
        for item in items:
            item_id = item["id"]
            ref = preview_ref(key, item_id)
            if (media / f"{ref}.webm").is_file():
                continue
            artwork = request(f"/items/{item_id}", key)
            raw = artwork.get("response_text", "")
            if artwork["id"] != item_id or not raw or key in raw or SENSITIVE.search(raw) or NETWORK_URL.search(raw):
                continue
            if any(name in raw.casefold() for name in private):
                continue
            file = incoming / f"{ref}.html"
            file.write_text(raw, encoding="utf-8")
            file.chmod(0o644)
            if len(list(incoming.iterdir())) >= 3:
                break

        if not any(incoming.iterdir()):
            return
        try:
            subprocess.run(
                ["docker", "run", "--pull=never", "--rm", "--name", CONTAINER,
                 "--network=none", "--read-only", "--cap-drop=ALL",
                 "--security-opt=no-new-privileges", "--memory=512m", "--memory-swap=512m",
                 "--cpus=0.65", "--pids-limit=120", "--tmpfs=/tmp:rw,nosuid,nodev,size=128m,mode=1777",
                 "--mount", f"type=bind,src={incoming},dst=/input,readonly",
                 "--mount", f"type=bind,src={output},dst=/output", "snow-pelican-renderer:1"],
                timeout=220, check=False,
            )
        finally:
            subprocess.run(["docker", "rm", "-f", CONTAINER], capture_output=True, timeout=10, check=False)

        for file in incoming.iterdir():
            video = output / (file.stem + ".webm")
            if not video.is_symlink() and video.is_file() and video.stat().st_size <= MAX_VIDEO:
                with video.open("rb") as source:
                    if source.read(4) != b"\x1a\x45\xdf\xa3":
                        continue
                staged = stage / video.name
                shutil.copyfile(video, staged)
                staged.chmod(0o644)
                os.replace(staged, media / video.name)

    keep = {preview_ref(key, item["id"]) for item in items}
    for file in media.iterdir():
        if file.is_symlink() or not file.is_file() or not re.fullmatch(r"[a-f0-9]{32}\.webm", file.name):
            file.unlink(missing_ok=True)
        elif file.stem not in keep:
            file.unlink(missing_ok=True)


if __name__ == "__main__":
    import sys

    root = Path(sys.argv[1]).resolve(strict=True)
    with (root / "render.lock").open("w") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            sys.exit(0)
        try:
            refresh(root)
        except Exception:
            sys.exit("Pelican refresh failed")
