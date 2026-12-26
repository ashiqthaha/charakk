#!/usr/bin/env python3
"""Convert operator-acquired HF Data Library RAW 1-minute CSV files into
Charakk's pinned historical reference tape format. No network, account access,
permission decision, actual market orders or automatic activation."""
import argparse
import csv
import datetime as dt
import hashlib
import io
import stat
import json
import math
import os
import pathlib
import re
import shutil
import tempfile
from zoneinfo import ZoneInfo

MIN = 60_000
DAY = 86_400_000
SOURCE = "hf-iex-raw"
# Local review identifier for the correction documented on the HF issues page.
BASIS = "hf-iex-raw/split-only/2026-10-06"
LABEL = "HF Data Library · IEX-only, split-adjusted historical prints"
ATTRIBUTION = (
    "Elkassabgi, A. (2026), HF Data Library, DOI: 10.5281/zenodo.19501604. "
    "Data provided for free by IEX. By accessing or using IEX Historical Data, you agree to the IEX Historical Data Terms of Use "
    "(https://www.iex.io/legal/hist-data-terms). Educational reference only; not a consolidated tape or trading advice."
)
TZ = ZoneInfo("America/New_York")
HEADER = {"datetime", "Date", "Time", "Open", "High", "Low", "Close", "Volume", "source"}
BROWSER_RAW_HEADER = HEADER - {"Date", "Time"}
# The actual provider browser RAW CSV was verified with these seven columns.
ACCEPTED_HEADERS = (HEADER, BROWSER_RAW_HEADER)
ID = re.compile(r"[A-Za-z0-9._:/-]{1,64}")
SYMBOL = re.compile(r"[A-Z0-9.\-]{1,32}")
PIN = re.compile(r"[a-f0-9]{64}")
MAX_BYTES = 250_000_000


def require(condition, message):
    if not condition:
        raise ValueError(message)


def json_bytes(item):
    return (json.dumps(item, separators=(",", ":"), ensure_ascii=False, allow_nan=False) + "\n").encode()


def sha(data):
    return hashlib.sha256(data).hexdigest()


def exact_date(value):
    parsed = dt.date.fromisoformat(value)
    require(parsed.isoformat() == value, "Invalid calendar date")
    return parsed


def wall(value, day):
    require(isinstance(value, str) and re.fullmatch(r"\d\d:\d\d", value), "Invalid session wall time")
    t = dt.time.fromisoformat(value)
    return int(dt.datetime.combine(day, t, TZ).timestamp() * 1000)


def ms(value):
    require(isinstance(value, str) and re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z", value), "Use UTC timestamp")
    return int(dt.datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp() * 1000)


def calendar(config):
    require(set(config) == {"start", "end", "days", "evidence"}, "Unexpected calendar fields")
    first, last = exact_date(config["start"]), exact_date(config["end"])
    require(0 <= (last - first).days < 366, "Calendar must cover at most 366 days")
    evidence = config["evidence"]
    require(isinstance(evidence, list) and evidence and all(isinstance(e, str) and e.startswith("https://") for e in evidence), "Pin exchange-calendar evidence")
    require(isinstance(config["days"], dict), "Invalid calendar days")
    sessions = {}
    for i in range((last - first).days + 1):
        day = first + dt.timedelta(days=i)
        key = day.isoformat()
        require(key in config["days"], "Missing reviewed session day " + key)
        row = config["days"][key]
        if row == "closed":
            sessions[key] = None
            continue
        require(isinstance(row, dict) and set(row) == {"open", "close"}, "Invalid reviewed session")
        require(day.weekday() < 5 and row["open"] == "09:30" and row["close"] in ("13:00", "16:00"), "Expected regular US-equity session")
        sessions[key] = (wall(row["open"], day), wall(row["close"], day))
    require(set(config["days"]) == set(sessions), "Dates outside calendar range")
    return sessions


def file_for(root, name):
    require(isinstance(name, str) and re.fullmatch(r"[A-Za-z0-9.\-_]+_raw\.csv", name), "Use a RAW CSV basename")
    path = root / name
    require(path.is_file() and not path.is_symlink() and path.resolve() == path, "Input must be a regular file inside reviewed directory")
    require(0 < path.stat().st_size <= MAX_BYTES, "Input file size out of range")
    return path


def minute_row(row):
    require(set(row) in ACCEPTED_HEADERS and None not in row and all(isinstance(v, str) for v in row.values()), "Unexpected CSV row structure")
    require(row["source"] == "iex", "Expected IEX source")
    raw = row["datetime"]
    require(re.fullmatch(r"\d{4}-\d\d-\d\d \d\d:\d\d:00", raw), "Expected naive Eastern minute-start timestamp")
    local = dt.datetime.fromisoformat(raw)
    date = local.date()
    if "Date" in row:
        stated = dt.datetime.strptime(row["Date"], "%m/%d/%Y").date()
        require(row["Date"] == stated.strftime("%m/%d/%Y") and stated == date, "Conflicting calendar date")
        require(re.fullmatch(r"\d{3,4}", row["Time"]) and row["Time"].zfill(4) == local.strftime("%H%M"), "Conflicting time")
    return date.isoformat(), int(local.replace(tzinfo=TZ).timestamp() * 1000)


def price_bar(row, start):
    try:
        p = [float(row[k]) for k in ("Open", "High", "Low", "Close")]
        o, h, l, c = p
        require(all(math.isfinite(x) and x > 0 for x in p) and l <= min(o, c) <= max(o, c) <= h, "Invalid OHLC")
        require(re.fullmatch(r"\d{1,16}", row["Volume"]), "Invalid volume")
        volume = int(row["Volume"])
        require(0 < volume <= (2**53 - 1)//10, "Volume outside safe range")
    except (TypeError, ValueError):
        return None
    return dict(startMs=start, open=o, high=h, low=l, close=c, volume=volume)


def read_symbol(path, expected_sha, sessions, acquired, now):
    rows, invalid, duplicates, outside, too_recent = {}, 0, 0, 0, 0
    # Parse the exact bytes checked against the pinned hash. A separate
    # temporary file prevents a file replacement between validation and parse.
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as incoming, tempfile.TemporaryFile(mode="w+b") as snapshot:
        require(stat.S_ISREG(os.fstat(incoming.fileno()).st_mode), "RAW source is not a regular file")
        digest, total = hashlib.sha256(), 0
        while True:
            part = incoming.read(1024*1024)
            if not part:
                break
            total += len(part)
            require(total <= MAX_BYTES, "Input file size out of range")
            digest.update(part)
            snapshot.write(part)
        require(total > 0 and digest.hexdigest() == expected_sha, "RAW file hash mismatch")
        snapshot.seek(0)
        with io.TextIOWrapper(snapshot, encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            require(reader.fieldnames and len(reader.fieldnames) == len(set(reader.fieldnames)) and set(reader.fieldnames) in ACCEPTED_HEADERS, "RAW schema mismatch; do not guess columns")
            for row in reader:
                day, start = minute_row(row)
                if day not in sessions:
                    continue  # full-history file; only reviewed period is admitted
                slot = sessions[day]
                if slot is None:
                    outside += 1
                    continue
                op, close = slot
                if start < op or start >= close:
                    outside += 1  # includes documented after-close prints on short sessions
                    continue
                available = max(close + DAY, acquired)
                if available > now:
                    too_recent += 1
                    continue
                require(start + MIN <= acquired, "Minute postdates the acquisition receipt")
                bucket = rows.setdefault(day, {})
                bar = price_bar(row, start)
                if start in bucket:
                    duplicates += 1
                    if bucket[start] != bar:
                        bucket[start] = None  # conflicting observations stay unknown
                else:
                    bucket[start] = bar
                if bar is None:
                    invalid += 1
    return rows, dict(invalid=invalid, duplicate=duplicates, excludedOutsideSession=outside, notPublished=too_recent)


def bundle(plan, input_dir, target_dir, now):
    require(set(plan) == {"version", "acquiredAt", "calendar", "symbols"} and plan["version"] == 2, "Unexpected import plan")
    require(input_dir.is_dir() and input_dir.resolve() == input_dir, "Use an absolute regular input directory")
    require(target_dir.parent.is_dir() and target_dir.parent.resolve() == target_dir.parent and not target_dir.exists(), "Target must be a new directory")
    require(target_dir.parent.stat().st_mode & 0o022 == 0 and target_dir.parent.stat().st_uid == os.getuid(), "Output parent must be private and operator-owned")
    acquired = ms(plan["acquiredAt"])
    # No exact publication time on changeover day. Require a later receipt.
    require(ms("2026-10-07T04:00:00Z") <= acquired <= now, "Require a post-correction RAW receipt")
    sessions = calendar(plan["calendar"])
    identities = plan["symbols"]
    require(isinstance(identities, list) and 1 <= len(identities) <= 150, "Use 1–150 reviewed symbols")
    tmp = pathlib.Path(tempfile.mkdtemp(prefix=".charakk-import-", dir=target_dir.parent))
    catalog, reports, symbols, issuers = [], [], set(), set()
    try:
        for item in identities:
            require(set(item) == {"symbol", "issuerId", "identityEvidence", "file", "sha256", "basis", "acquiredAt"}, "Unexpected reviewed symbol record")
            require(item["basis"] == BASIS and item["acquiredAt"] == plan["acquiredAt"],
                    "Mixed or unverified RAW price basis or receipt")
            symbol, issuer, digest = item["symbol"], item["issuerId"], item["sha256"]
            require(isinstance(symbol, str) and SYMBOL.fullmatch(symbol) and symbol not in symbols, "Duplicate or invalid symbol")
            require(isinstance(issuer, str) and ID.fullmatch(issuer) and issuer not in issuers, "Duplicate or invalid issuer identity")
            require(isinstance(item["identityEvidence"], str) and item["identityEvidence"].startswith("https://"), "Review issuer history before import")
            require(isinstance(digest, str) and PIN.fullmatch(digest), "RAW file needs exact hash")
            path = file_for(input_dir, item["file"])
            require(path.name.upper() == (symbol + "_raw.csv").upper(), "File/symbol mismatch")
            symbols.add(symbol); issuers.add(issuer)
            rows, report = read_symbol(path, digest, sessions, acquired, now)
            observed = set()
            for day in sorted(rows):
                op, close = sessions[day]
                bars = [b for _, b in sorted(rows[day].items()) if b is not None]
                if not bars:
                    continue
                metadata = dict(issuerId=issuer, symbol=symbol, exchange="IEX", currency="USD",
                                openMs=op, closeMs=close, availableMs=max(close+DAY, acquired))
                payload = json_bytes(dict(version=1, sourceId=SOURCE, **metadata, bars=bars, verifiedEmptyMinutes=[]))
                pin = sha(payload)
                with (tmp/(pin+".json")).open("xb") as f:
                    f.write(payload)
                catalog.append(dict(sha256=pin, **metadata))
                observed.add(day)
            # Missing rows never certify a closure or an empty market.
            unavailable = [day for day, slot in sessions.items()
                           if slot and slot[1] + DAY <= now and day not in observed]
            reports.append(dict(symbol=symbol, issuerId=issuer, rawSha256=digest,
                                acquiredAt=item["acquiredAt"], basis=item["basis"],
                                sourceUnavailable=unavailable, sessions=len(observed), **report))
        require(catalog, "No published sessions in reviewed files")
        audit = dict(sourceId=SOURCE, inputs=reports, calendarEvidence=plan["calendar"]["evidence"],
                     closed=[day for day, slot in sessions.items() if slot is None],
                     planSha256=sha(json_bytes(plan)), activation="NOT APPROVED / NOT ENABLED")
        manifest = json_bytes(dict(version=1, provenanceSha256=sha(json_bytes(audit)), sourceId=SOURCE, sourceLabel=LABEL, attribution=ATTRIBUTION, minDelayMs=DAY, sessions=catalog))
        require(len(manifest) <= 12_000_000, "Manifest too large")
        (tmp/"manifest.json").write_bytes(manifest)
        (tmp/"import-report.json").write_bytes(json_bytes(dict(**audit, manifestSha256=sha(manifest))))
        for file in tmp.iterdir():
            file.chmod(0o600)
        # Exclusive directory creation cannot overwrite an existing target.
        # Publish the pinned manifest LAST. If interrupted, no complete
        # catalog is visible and the operator uses a fresh output directory.
        target_dir.mkdir(mode=0o700, exist_ok=False)
        for file in tmp.iterdir():
            if file.name != "manifest.json":
                file.rename(target_dir / file.name)
        (tmp/"manifest.json").rename(target_dir/"manifest.json")
        tmp.rmdir()
        return {"sessions": len(catalog), "symbols": len(symbols), "manifestSha256": sha(manifest), "activation": "off"}
    except Exception:
        shutil.rmtree(tmp, ignore_errors=True)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plan", type=pathlib.Path, required=True)
    parser.add_argument("--input", type=pathlib.Path, required=True)
    parser.add_argument("--output", type=pathlib.Path, required=True)
    args = parser.parse_args()
    plan = json.loads(args.plan.read_text())
    result = bundle(plan, args.input.absolute(), args.output.absolute(), int(dt.datetime.now(dt.timezone.utc).timestamp()*1000))
    print(json.dumps(result))


if __name__ == "__main__":
    main()
