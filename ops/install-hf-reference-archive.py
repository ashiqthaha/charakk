#!/usr/bin/env python3
"""Install an independently pinned private historical archive, without activation.
Run as the intended historical-data reader, in a private operator-owned parent.
Never edits environment, database, service, existing release or source files."""
import argparse, hashlib, json, os, pathlib, re, shutil, stat, tarfile, tempfile

PIN = re.compile(r"[a-f0-9]{64}")
LIMIT = 2_000_000_000
MAX_MANIFEST = 12_000_000
MAX_TAPE = 2_000_000
MAX_ENTRIES = 150 * 366 + 2

def check(ok, message):
    if not ok: raise ValueError(message)

def install(archive, archive_pin, manifest_pin, target):
    archive, target = pathlib.Path(archive), pathlib.Path(target)
    check(PIN.fullmatch(archive_pin) and PIN.fullmatch(manifest_pin), "Require exact SHA-256 pins")
    parent=target.parent
    st=parent.lstat()
    check(parent.is_absolute() and parent.resolve()==parent and stat.S_ISDIR(st.st_mode)
          and st.st_uid==os.getuid() and not st.st_mode&0o022 and not target.exists(), "Private, new output required")
    home=pathlib.Path(tempfile.mkdtemp(prefix=".hf-archive-",dir=parent))
    try:
        fd=os.open(archive,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
        with os.fdopen(fd,"rb") as source, tempfile.TemporaryFile(dir=home) as verified:
            info=os.fstat(source.fileno())
            check(stat.S_ISREG(info.st_mode) and 0<info.st_size<=LIMIT,"Archive size/type rejected")
            digest=hashlib.sha256();size=0
            while part:=source.read(1024*1024):
                size+=len(part);check(size<=LIMIT,"Archive exceeds limit")
                digest.update(part);verified.write(part)
            check(size==info.st_size and digest.hexdigest()==archive_pin,"Archive pin mismatch")
            verified.seek(0)
            found=set(); inflated=0
            with tarfile.open(fileobj=verified,mode="r|gz") as tar:
                for entry in tar:
                    if entry.name=="." and entry.isdir(): continue
                    name=entry.name.removeprefix("./")
                    allowed=name in ("manifest.json","import-report.json","merge-report.json") or re.fullmatch(r"[a-f0-9]{64}\.json",name)
                    check(entry.isfile() and allowed and name not in found and len(found)<MAX_ENTRIES,"Unexpected or duplicate archive member")
                    maxsize=MAX_MANIFEST if name in ("manifest.json","import-report.json","merge-report.json") else MAX_TAPE
                    check(0<entry.size<=maxsize,"Member size rejected")
                    inflated+=entry.size;check(inflated<=LIMIT,"Inflated size rejected")
                    data=tar.extractfile(entry).read(maxsize+1)
                    check(len(data)==entry.size,"Truncated member")
                    if PIN.fullmatch(name[:-5]):check(hashlib.sha256(data).hexdigest()==name[:-5],"Tape pin mismatch")
                    with (home/name).open("xb") as f:f.write(data)
                    (home/name).chmod(0o600);found.add(name)
            check("manifest.json" in found,"Missing manifest")
            raw=(home/"manifest.json").read_bytes()
            check(hashlib.sha256(raw).hexdigest()==manifest_pin,"Manifest pin mismatch")
            manifest=json.loads(raw)
            check(manifest.get("version")==1 and manifest.get("sourceId")=="hf-iex-raw","Wrong source")
            entries=manifest.get("sessions")
            check(isinstance(entries,list) and 1<=len(entries)<=150*366,"Invalid sessions")
            tapes=set()
            for entry in entries:
                pin=entry.get("sha256")
                check(isinstance(pin,str) and PIN.fullmatch(pin) and pin not in tapes,"Bad/duplicate session pin")
                tapes.add(pin)
            report=found & {"import-report.json","merge-report.json"}
            check(len(report)==1 and found=={"manifest.json",*report,*[p+".json" for p in tapes]},"Archive inventory mismatch")
            audit=json.loads((home/next(iter(report))).read_bytes())
            check(audit.get("manifestSha256")==manifest_pin and audit.get("sourceId")=="hf-iex-raw","Wrong import provenance")
        # The verified snapshot is private, and no output exists until all
        # entries have passed. Publish manifest last; never replace a directory.
        target.mkdir(mode=0o700,exist_ok=False)
        for name in sorted(found-{"manifest.json"}):os.rename(home/name,target/name)
        os.rename(home/"manifest.json",target/"manifest.json")
        return {"sessions":len(tapes),"manifestSha256":manifest_pin,"activation":"off"}
    finally:shutil.rmtree(home,ignore_errors=True)

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive");parser.add_argument("archive_sha256");parser.add_argument("manifest_sha256");parser.add_argument("new_output")
    a=parser.parse_args()
    print(json.dumps(install(a.archive,a.archive_sha256,a.manifest_sha256,a.new_output)))
