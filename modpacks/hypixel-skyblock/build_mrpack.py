#!/usr/bin/env python3
"""Build Aetherium Hypixel SkyBlock Optimized .mrpack & optionally install as a launcher instance."""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import struct
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MANIFEST_PATH = ROOT / "manifest.json"
OVERRIDES_DIR = ROOT / "overrides"
DIST_DIR = ROOT / "dist"
DEFAULT_OUT = DIST_DIR / "Aetherium-Hypixel-SkyBlock-26.3.mrpack"
LAUNCHER_DATA = Path(os.environ.get("APPDATA", "")) / "mc-launcher"
FORBIDDEN_INSTANCE = "skyblock-enhanced--hypixel-36ef7e"
HEADERS = {"User-Agent": "AetheriumLauncher/1.0 (hypixel-skyblock-mrpack)"}


def write_nbt_string(s: str) -> bytes:
    raw = s.encode("utf-8")
    return struct.pack(">H", len(raw)) + raw


def build_servers_dat(name: str, ip: str) -> bytes:
    """Create a minimal valid Java Edition servers.dat NBT with 1 server entry."""
    # TAG_Compound "" -> TAG_List "servers" (of TAG_Compound, len=1)
    #   TAG_String "name", TAG_String "ip", TAG_Byte "acceptTextures"=1, TAG_End
    # TAG_End
    out = bytearray()
    out += b"\x0a" + write_nbt_string("")
    out += b"\x09" + write_nbt_string("servers") + b"\x0a" + struct.pack(">i", 1)
    out += b"\x08" + write_nbt_string("name") + write_nbt_string(name)
    out += b"\x08" + write_nbt_string("ip") + write_nbt_string(ip)
    out += b"\x01" + write_nbt_string("acceptTextures") + b"\x01"
    out += b"\x00"  # end entry compound
    out += b"\x00"  # end root compound
    return bytes(out)


def sha1_file(path: Path) -> str:
    h = hashlib.sha1()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def build_mrpack(out_path: Path) -> tuple[dict, Path]:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    companion_jar = (ROOT / manifest["companionJar"]).resolve()
    if not companion_jar.is_file():
        raise FileNotFoundError(f"Companion JAR not found: {companion_jar}")

    # Ensure servers.dat exists inside overrides/config/yosbr/
    yosbr_dir = OVERRIDES_DIR / "config" / "yosbr"
    yosbr_dir.mkdir(parents=True, exist_ok=True)
    servers_dat = yosbr_dir / "servers.dat"
    servers_dat.write_bytes(build_servers_dat("Hypixel Network", "mc.hypixel.net"))

    index_files = []
    for entry in manifest["files"]:
        index_files.append(
            {
                "path": entry["path"],
                "hashes": entry["hashes"],
                "env": entry.get("env", {"client": "required", "server": "unsupported"}),
                "downloads": entry["downloads"],
                "fileSize": entry["fileSize"],
            }
        )

    mrpack_index = {
        "formatVersion": manifest.get("formatVersion", 1),
        "game": manifest.get("game", "minecraft"),
        "versionId": manifest["versionId"],
        "name": manifest["name"],
        "summary": manifest.get("summary", ""),
        "files": index_files,
        "dependencies": manifest["dependencies"],
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        zf.writestr("modrinth.index.json", json.dumps(mrpack_index, indent=2, ensure_ascii=False))
        # Write overrides/*
        if OVERRIDES_DIR.is_dir():
            for fp in sorted(OVERRIDES_DIR.rglob("*")):
                if fp.is_file():
                    rel = fp.relative_to(OVERRIDES_DIR).as_posix()
                    zf.write(fp, f"overrides/{rel}")
        # Embed Aetherium Companion JAR directly in overrides/mods/
        zf.write(companion_jar, f"overrides/mods/{companion_jar.name}")

    print(f"Built {out_path} ({out_path.stat().st_size / (1024 * 1024):.2f} MB) with {len(index_files)} indexed files + {companion_jar.name}")
    return mrpack_index, companion_jar


def download_one(entry: dict, mc_dir: Path) -> tuple[str, bool, str]:
    rel = entry["path"]
    dest = mc_dir / rel
    expected_sha1 = (entry.get("hashes") or {}).get("sha1", "").lower()
    expected_size = int(entry.get("fileSize") or 0)

    if dest.is_file() and (not expected_size or dest.stat().st_size == expected_size):
        if not expected_sha1 or sha1_file(dest).lower() == expected_sha1:
            return rel, True, "cached"

    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    last_err = ""
    for url in entry.get("downloads", []):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=120) as resp:
                data = resp.read()
            actual_sha1 = hashlib.sha1(data).hexdigest().lower()
            if expected_sha1 and actual_sha1 != expected_sha1:
                raise ValueError(f"SHA1 mismatch: got {actual_sha1}, expected {expected_sha1}")
            tmp.write_bytes(data)
            tmp.replace(dest)
            return rel, True, f"downloaded {len(data)}B"
        except Exception as exc:
            last_err = str(exc)
            if tmp.exists():
                tmp.unlink(missing_ok=True)
    return rel, False, last_err


def install_instance(instance_id: str, mrpack_index: dict, mrpack_path: Path) -> None:
    if instance_id == FORBIDDEN_INSTANCE:
        raise RuntimeError(f"Refusing to modify protected instance: {FORBIDDEN_INSTANCE}")
    if not LAUNCHER_DATA.is_dir():
        raise FileNotFoundError(f"Launcher data directory not found: {LAUNCHER_DATA}")

    inst_dir = LAUNCHER_DATA / "instances" / instance_id
    mc_dir = inst_dir / ".minecraft"
    (mc_dir / "mods").mkdir(parents=True, exist_ok=True)
    (mc_dir / "resourcepacks").mkdir(parents=True, exist_ok=True)
    (inst_dir / "backups").mkdir(parents=True, exist_ok=True)
    (inst_dir / "natives").mkdir(parents=True, exist_ok=True)

    files = mrpack_index["files"]
    print(f"Downloading {len(files)} files into {mc_dir} ...")
    failures = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        futs = [ex.submit(download_one, e, mc_dir) for e in files]
        for fut in concurrent.futures.as_completed(futs):
            rel, ok, msg = fut.result()
            if not ok:
                failures.append((rel, msg))
                print(f"  FAIL {rel}: {msg}")
    if failures:
        raise RuntimeError(f"{len(failures)} downloads failed: {failures[:5]}")

    # Extract overrides/ from the built .mrpack into .minecraft/
    with zipfile.ZipFile(mrpack_path, "r") as zf:
        for info in zf.infolist():
            if not info.filename.startswith("overrides/") or info.is_dir():
                continue
            rel = info.filename[len("overrides/") :]
            target = mc_dir / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info) as src, target.open("wb") as dst:
                shutil.copyfileobj(src, dst)

    # Register in instances.json (with .bak backup)
    reg_path = LAUNCHER_DATA / "instances.json"
    instances = json.loads(reg_path.read_text(encoding="utf-8")) if reg_path.is_file() else []
    if reg_path.is_file():
        bak_path = LAUNCHER_DATA / "instances.json.bak"
        shutil.copy2(reg_path, bak_path)

    now = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    entry = {
        "id": instance_id,
        "name": "Aetherium: Hypixel SkyBlock",
        "mc_version": mrpack_index["dependencies"]["minecraft"],
        "loader": "Fabric",
        "loader_version": mrpack_index["dependencies"]["fabric-loader"],
        "icon": "https://servermappings.lunarclientcdn.com/cdn-cgi/image/width=512,height=512,format=auto/assets/hypixel/76dfe4bcad401944731afad6e64b5aa919cd27bb.png",
        "java_path": None,
        "ram_mb": 5120,
        "jvm_preset": "GenerationalZGC",
        "custom_jvm_args": [],
        "resolution_width": 1280,
        "resolution_height": 720,
        "last_played": None,
        "play_time_seconds": 0,
        "created_at": now,
        "perf_config": {
            "perf_preset": "Balanced",
            "auto_tune_options_on_launch": False,
            "safe_fallback_pending": False,
            "last_fallback_reason": None,
        },
        "enable_aetherium_mod": True,
    }

    updated = False
    for i, item in enumerate(instances):
        if item.get("id") == instance_id:
            entry["created_at"] = item.get("created_at", now)
            entry["play_time_seconds"] = item.get("play_time_seconds", 0)
            entry["last_played"] = item.get("last_played")
            instances[i] = entry
            updated = True
            break
    if not updated:
        instances.append(entry)

    reg_path.write_text(json.dumps(instances, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Installed & registered instance '{instance_id}' in {reg_path} (updated={updated})")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Aetherium Hypixel SkyBlock Optimized .mrpack")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help="Output .mrpack path")
    parser.add_argument("--install-instance", default=None, help="Install directly to launcher instance ID")
    args = parser.parse_args()

    mrpack_index, _ = build_mrpack(args.out)
    if args.install_instance:
        install_instance(args.install_instance, mrpack_index, args.out)


if __name__ == "__main__":
    main()
