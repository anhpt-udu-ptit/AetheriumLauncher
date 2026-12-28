#!/usr/bin/env python3
"""Generic builder for Aetherium dedicated server .mrpack modpacks & launcher instance installer."""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import hashlib
import io
import json
import os
import re
import shutil
import struct
import urllib.request
import zipfile
from pathlib import Path

LAUNCHER_DATA = Path(os.environ.get("APPDATA", "")) / "mc-launcher"
FORBIDDEN_INSTANCE = "skyblock-enhanced--hypixel-36ef7e"
HEADERS = {"User-Agent": "AetheriumLauncher/1.0 (server-modpack-builder)"}


def write_nbt_string(s: str) -> bytes:
    raw = s.encode("utf-8")
    return struct.pack(">H", len(raw)) + raw


def build_servers_dat(name: str, ip: str) -> bytes:
    out = bytearray()
    out += b"\x0a" + write_nbt_string("")
    out += b"\x09" + write_nbt_string("servers") + b"\x0a" + struct.pack(">i", 1)
    out += b"\x08" + write_nbt_string("name") + write_nbt_string(name)
    out += b"\x08" + write_nbt_string("ip") + write_nbt_string(ip)
    out += b"\x01" + write_nbt_string("acceptTextures") + b"\x01"
    out += b"\x00\x00"
    return bytes(out)


def sha1_file(path: Path) -> str:
    h = hashlib.sha1()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def build_mrpack(pack_dir: Path) -> tuple[dict, dict, Path]:
    manifest = json.loads((pack_dir / "manifest.json").read_text(encoding="utf-8"))
    overrides_dir = pack_dir / "overrides"
    companion_ref = manifest.get("companionJar")
    companion_jar = None
    if companion_ref:
        companion_jar = (pack_dir / companion_ref).resolve()
        if not companion_jar.is_file():
            raise FileNotFoundError(f"Companion JAR not found: {companion_jar}")

    has_yosbr = any("yosbr" in e["path"].lower() for e in manifest["files"])
    if has_yosbr:
        yosbr_dir = overrides_dir / "config" / "yosbr"
        yosbr_dir.mkdir(parents=True, exist_ok=True)
        (yosbr_dir / "servers.dat").write_bytes(
            build_servers_dat(manifest["serverName"], manifest["serverIp"])
        )
    else:
        yosbr_dir = overrides_dir / "config" / "yosbr"
        if yosbr_dir.exists():
            shutil.rmtree(yosbr_dir)
        overrides_dir.mkdir(parents=True, exist_ok=True)
        (overrides_dir / "servers.dat").write_bytes(
            build_servers_dat(manifest["serverName"], manifest["serverIp"])
        )

    index_files = [
        {
            "path": e["path"],
            "hashes": e["hashes"],
            "env": e.get("env", {"client": "required", "server": "unsupported"}),
            "downloads": e["downloads"],
            "fileSize": e["fileSize"],
        }
        for e in manifest["files"]
    ]
    mrpack_index = {
        "formatVersion": manifest.get("formatVersion", 1),
        "game": manifest.get("game", "minecraft"),
        "versionId": manifest["versionId"],
        "name": manifest["name"],
        "summary": manifest.get("summary", ""),
        "files": index_files,
        "dependencies": manifest["dependencies"],
    }

    out_path = pack_dir / "dist" / f"{manifest['outputName']}.mrpack"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        zf.writestr("modrinth.index.json", json.dumps(mrpack_index, indent=2, ensure_ascii=False))
        for fp in sorted(overrides_dir.rglob("*")):
            if fp.is_file():
                zf.write(fp, f"overrides/{fp.relative_to(overrides_dir).as_posix()}")
        if companion_jar is not None:
            zf.write(companion_jar, f"overrides/mods/{companion_jar.name}")

    print(f"Built {out_path.name} ({out_path.stat().st_size/(1024*1024):.2f} MB, {len(index_files)} indexed files)")
    return manifest, mrpack_index, out_path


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
            if expected_sha1 and hashlib.sha1(data).hexdigest().lower() != expected_sha1:
                raise ValueError("SHA1 mismatch")
            tmp.write_bytes(data)
            tmp.replace(dest)
            return rel, True, f"downloaded {len(data)}B"
        except Exception as exc:
            last_err = str(exc)
            if tmp.exists():
                tmp.unlink(missing_ok=True)
    return rel, False, last_err


def verify_instance(mods_dir: Path, mc_version: str = "26.3") -> dict:
    provided = {"minecraft": mc_version, "fabricloader": "0.20.1", "java": "25"}
    depends_map, breaks_map, jar_ids = {}, {}, {}
    bad_zips, bad_lang = [], []
    lang_checked = 0

    def collect(data):
        meta = json.loads(data.decode("utf-8", errors="ignore"))
        mid = meta.get("id")
        if not mid:
            return None
        provided[mid] = meta.get("version", "*")
        for p in meta.get("provides", []):
            provided[p] = meta.get("version", "*")
        return meta

    def scan_lang(zf, src):
        nonlocal lang_checked
        for n in zf.namelist():
            if re.match(r"^assets/[^/]+/lang/(en_us|vi_vn)\.json$", n, re.I):
                lang_checked += 1
                try:
                    json.loads(zf.read(n).decode("utf-8-sig", errors="replace"))
                except Exception as exc:
                    bad_lang.append((src, n, str(exc)))
            if n.startswith("META-INF/jars/") and n.endswith(".jar"):
                try:
                    with zipfile.ZipFile(io.BytesIO(zf.read(n)), "r") as nzf:
                        scan_lang(nzf, f"{src}!{n}")
                except Exception:
                    pass

    for jar in sorted(mods_dir.glob("*.jar")):
        try:
            with zipfile.ZipFile(jar, "r") as zf:
                scan_lang(zf, jar.name)
                if "fabric.mod.json" not in zf.namelist():
                    continue
                meta = collect(zf.read("fabric.mod.json"))
                if not meta:
                    continue
                mid = meta["id"]
                jar_ids[mid] = (jar.name, meta.get("version", "*"))
                if meta.get("depends"):
                    depends_map[f"{mid} ({jar.name})"] = meta["depends"]
                if meta.get("breaks"):
                    breaks_map[f"{mid} ({jar.name})"] = meta["breaks"]
                for nj in meta.get("jars", []):
                    np = nj.get("file")
                    if np and np in zf.namelist():
                        try:
                            with zipfile.ZipFile(io.BytesIO(zf.read(np)), "r") as nzf:
                                if "fabric.mod.json" in nzf.namelist():
                                    collect(nzf.read("fabric.mod.json"))
                        except Exception:
                            pass
        except Exception as exc:
            bad_zips.append((jar.name, str(exc)))

    missing = []
    for src, deps in sorted(depends_map.items()):
        for dep_id, req in deps.items():
            if dep_id in ("fabric-api", "fabric") and "fabric-api" in provided:
                continue
            if dep_id not in provided:
                missing.append((src, dep_id, req))

    def parse_ver(s):
        nums = [int(x) for x in re.findall(r"\d+", str(s).split("+")[0].split("-")[0])]
        return tuple(nums + [0] * max(0, 3 - len(nums)))

    real_breaks = []
    for src, brk in sorted(breaks_map.items()):
        for b_id, b_ver in brk.items():
            if b_id not in jar_ids:
                continue
            _, actual_ver = jar_ids[b_id]
            if b_ver == "*":
                real_breaks.append((src, b_id, b_ver, actual_ver))
            elif isinstance(b_ver, str):
                av = parse_ver(actual_ver)
                if b_ver.startswith("<=") and av <= parse_ver(b_ver[2:]):
                    real_breaks.append((src, b_id, b_ver, actual_ver))
                elif b_ver.startswith("<") and av < parse_ver(b_ver[1:]):
                    real_breaks.append((src, b_id, b_ver, actual_ver))

    return {
        "jars": len(jar_ids),
        "bad_zips": bad_zips,
        "missing": missing,
        "real_breaks": real_breaks,
        "lang_checked": lang_checked,
        "bad_lang": bad_lang,
    }


def install_instance(instance_id: str, manifest: dict, mrpack_index: dict, mrpack_path: Path) -> None:
    if instance_id == FORBIDDEN_INSTANCE:
        raise RuntimeError(f"Refusing to touch protected instance: {FORBIDDEN_INSTANCE}")
    inst_dir = LAUNCHER_DATA / "instances" / instance_id
    mc_dir = inst_dir / ".minecraft"
    (mc_dir / "mods").mkdir(parents=True, exist_ok=True)
    (inst_dir / "backups").mkdir(parents=True, exist_ok=True)
    (inst_dir / "natives").mkdir(parents=True, exist_ok=True)

    failures = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        futs = [ex.submit(download_one, e, mc_dir) for e in mrpack_index["files"]]
        for fut in concurrent.futures.as_completed(futs):
            rel, ok, msg = fut.result()
            if not ok:
                failures.append((rel, msg))
    if failures:
        raise RuntimeError(f"{len(failures)} downloads failed: {failures[:5]}")

    with zipfile.ZipFile(mrpack_path, "r") as zf:
        for info in zf.infolist():
            if not info.filename.startswith("overrides/") or info.is_dir():
                continue
            target = mc_dir / info.filename[len("overrides/"):]
            target.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info) as src, target.open("wb") as dst:
                shutil.copyfileobj(src, dst)

    reg_path = LAUNCHER_DATA / "instances.json"
    instances = json.loads(reg_path.read_text(encoding="utf-8")) if reg_path.is_file() else []
    if reg_path.is_file():
        shutil.copy2(reg_path, LAUNCHER_DATA / "instances.json.bak")

    now = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    entry = {
        "id": instance_id,
        "name": manifest["name"],
        "mc_version": mrpack_index["dependencies"]["minecraft"],
        "loader": "Fabric",
        "loader_version": mrpack_index["dependencies"]["fabric-loader"],
        "icon": manifest["iconUrl"],
        "java_path": None,
        "ram_mb": manifest.get("ramMb", 4096),
        "jvm_preset": manifest.get("jvmPreset", "GenerationalZGC"),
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
        "enable_aetherium_mod": bool(manifest.get("companionJar")),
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

    res = verify_instance(mc_dir / "mods", mrpack_index["dependencies"]["minecraft"])
    print(f"VERIFY {instance_id}: jars={res['jars']} bad_zips={len(res['bad_zips'])} missing={len(res['missing'])} breaks={len(res['real_breaks'])} lang={res['lang_checked']} bad_lang={len(res['bad_lang'])}")
    for m in res["missing"]: print("  MISSING:", m)
    for b in res["real_breaks"]: print("  BREAK:", b)
    for l in res["bad_lang"]: print("  BAD_LANG:", l)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("pack_dir", type=Path)
    parser.add_argument("--install-instance", default=None)
    args = parser.parse_args()
    manifest, idx, out_path = build_mrpack(args.pack_dir.resolve())
    if args.install_instance:
        install_instance(args.install_instance, manifest, idx, out_path)


if __name__ == "__main__":
    main()
