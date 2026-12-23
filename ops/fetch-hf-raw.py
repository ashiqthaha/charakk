#!/usr/bin/env python3
"""Official HF Data Library RAW CSV download client. Requires an operator-
approved account/key and source terms, never creates an account, and never
activates the resulting data. Secrets and signed URLs are not written to logs."""
import argparse
import datetime as dt
import hashlib
import json
import os
import pathlib
import re
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://api.hfdatalibrary.com"
SYMBOL = re.compile(r"[A-Z0-9.\-]{1,32}")
MAX_BYTES = 250_000_000

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def require(ok, message):
    if not ok:
        raise ValueError(message)

def safe_download_url(value, symbol):
    require(isinstance(value,str) and len(value)<8192,"Invalid signed download URL")
    try:
        parsed=urllib.parse.urlsplit(value)
        query=urllib.parse.parse_qs(parsed.query,strict_parsing=True)
    except ValueError:
        raise ValueError("Invalid signed download URL") from None
    require(parsed.scheme=="https" and parsed.netloc=="api.hfdatalibrary.com" and
        parsed.path=="/v1/download/"+urllib.parse.quote(symbol,safe="") and not parsed.fragment and
        set(query)=={"token"} and len(query["token"])==1 and query["token"][0],
        "Signed download URL did not match the documented provider endpoint")
    return value

def request_token(symbol,key,open_request):
    query=urllib.parse.urlencode({"timeframe":"1min","format":"csv","version":"raw"})
    req=urllib.request.Request(BASE+"/v1/download-token/"+urllib.parse.quote(symbol,safe="")+"?"+query,
        headers={"X-API-Key":key,"Accept":"application/json"})
    try:
        with open_request(req,timeout=30) as response:
            require(response.status==200 and response.headers.get_content_type()=="application/json","Unexpected provider token response")
            data=response.read(65_537)
            require(len(data)<=65_536,"Oversized token response")
            token=json.loads(data)
    except urllib.error.HTTPError as problem:
        raise ValueError("Provider token request returned HTTP "+str(problem.code)) from None
    require((token.get("version"),token.get("timeframe"),token.get("format"))==("raw","1min","csv"),
        "Provider returned a different dataset variant")
    return safe_download_url(token.get("url"),symbol)

def download_csv(symbol,url,output,open_request):
    # The signed URL carries the download authorization; API key is not forwarded.
    require(safe_download_url(url,symbol)==url,"Unexpected provider URL")
    req=urllib.request.Request(url,headers={"Accept":"text/csv, application/octet-stream"})
    partial=output/(symbol+"_raw.csv.partial")
    final=output/(symbol+"_raw.csv")
    require(not final.exists(),"Output already exists")
    digest=hashlib.sha256()
    size=0
    created=False
    try:
        try:
            with open_request(req,timeout=120) as response,partial.open("xb") as out:
                created=True
                require(response.status==200 and response.headers.get_content_type() in ("text/csv","application/octet-stream","application/csv"),"Unexpected RAW file response")
                while True:
                    data=response.read(1024*1024)
                    if not data:break
                    size+=len(data)
                    require(size<=MAX_BYTES,"RAW file exceeds size bound")
                    digest.update(data)
                    out.write(data)
        except urllib.error.HTTPError as problem:
            raise ValueError("Provider download returned HTTP "+str(problem.code)) from None
        require(size>0,"Empty RAW file")
        partial.chmod(0o600)
        # Link instead of replacing an existing path.
        os.link(partial,final,follow_symlinks=False)
        partial.unlink()
        return dict(symbol=symbol,file=final.name,sha256=digest.hexdigest(),sizeBytes=size)
    finally:
        if created:
            partial.unlink(missing_ok=True)

def fetch(symbols,key,output,open_request,pause=time.sleep):
    require(isinstance(key,str) and key and not any(c.isspace() or ord(c)<32 for c in key),"Missing API key environment variable")
    require(1<=len(symbols)<=150 and len(set(symbols))==len(symbols) and all(SYMBOL.fullmatch(s) for s in symbols),"Invalid reviewed ticker list")
    require(output.parent.is_dir() and output.parent.resolve()==output.parent and
        output.parent.stat().st_uid==os.getuid() and output.parent.stat().st_mode & 0o022==0,
        "Output parent must be private and operator-owned")
    output.mkdir(mode=0o700,exist_ok=False)
    receipts=[]
    for i,symbol in enumerate(symbols):
        if i:pause(1)  # <= 60 token/download pairs per minute; within provider limits
        url=request_token(symbol,key,open_request)
        receipts.append(download_csv(symbol,url,output,open_request))
    result={"source":"hf-iex-raw","acquiredAt":dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00","Z"),
        "files":receipts,"activation":"off"}
    path=output/"download-receipt.json"
    path.write_text(json.dumps(result,indent=2)+"\n")
    path.chmod(0o600)
    return result

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--symbols",required=True,help="Comma-separated reviewed US tickers")
    parser.add_argument("--output",required=True,type=pathlib.Path)
    parser.add_argument("--terms-approved",choices=["yes"],required=True,help="Operator confirms source and IEX terms approved")
    a=parser.parse_args()
    key=os.environ.get("CHARAKK_HF_API_KEY")
    try:
        result=fetch([s.strip() for s in a.symbols.split(",")],key,a.output.absolute(),urllib.request.build_opener(NoRedirect()).open)
    except Exception as e:
        # Do not print urllib URLs or arbitrary upstream bodies, even on failure.
        raise SystemExit(str(e) if type(e) is ValueError else "RAW download failed; no activation performed.") from None
    print(json.dumps({"downloaded":len(result["files"]),"activation":"off"}))

if __name__=="__main__":
    main()
