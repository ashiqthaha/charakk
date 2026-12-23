"""No real network. The fake official API validates raw 1-minute requests,
secret separation, safe redirects/URLs, exact hashes and failure behavior."""
import hashlib
import importlib.util
import io
import json
import pathlib
import tempfile
import unittest
import urllib.parse
from email.message import Message
module_path=pathlib.Path(__file__).resolve().parents[1]/"ops/fetch-hf-raw.py"
spec=importlib.util.spec_from_file_location("hf",module_path)
hf=importlib.util.module_from_spec(spec);spec.loader.exec_module(hf)

class Response(io.BytesIO):
    def __init__(self,payload,content_type):
        super().__init__(payload)
        self.status=200;self.headers=Message();self.headers["Content-Type"]=content_type

class DownloadTest(unittest.TestCase):
    def fake(self, request, timeout):
        self.calls.append(request)
        url=urllib.parse.urlsplit(request.full_url)
        self.assertEqual(url.netloc,"api.hfdatalibrary.com")
        if "/download-token/" in url.path:
            self.assertEqual(request.get_header("X-api-key"),"fixture-secret")
            self.assertEqual(urllib.parse.parse_qs(url.query),{"timeframe":["1min"],"format":["csv"],"version":["raw"]})
            symbol=url.path.split("/")[-1]
            return Response(json.dumps({"url":f"https://api.hfdatalibrary.com/v1/download/{symbol}?token=fixture-signed",
                "version":"raw","format":"csv","timeframe":"1min"}).encode(),"application/json")
        self.assertIsNone(request.get_header("X-api-key"))
        return Response(b"fictional provider fixture CSV\n","text/csv")
    def setUp(self):self.calls=[]
    def test_uses_official_raw_endpoint_secret_only_on_token_and_no_auto_enable(self):
        with tempfile.TemporaryDirectory() as temp:
            out=pathlib.Path(temp)/"raw"
            result=hf.fetch(["AAPL","MSFT"],"fixture-secret",out,self.fake,pause=lambda _:None)
            self.assertEqual(len(self.calls),4)
            self.assertEqual(result["activation"],"off")
            self.assertEqual(result["files"][0]["sha256"],hashlib.sha256(b"fictional provider fixture CSV\n").hexdigest())
            receipt=(out/"download-receipt.json").read_text()
            for secret in ("fixture-secret","fixture-signed"):self.assertNotIn(secret,receipt)
            with self.assertRaises(FileExistsError):hf.fetch(["AAPL"],"fixture-secret",out,self.fake)
    def test_rejects_wrong_host_variant_missing_token_and_duplicate_symbol(self):
        for url in ["https://other.example/v1/download/AAPL?token=x","https://api.hfdatalibrary.com/v1/download/MSFT?token=x","http://api.hfdatalibrary.com/v1/download/AAPL?token=x","https://api.hfdatalibrary.com/v1/download/AAPL"]:
            with self.assertRaises(ValueError):hf.safe_download_url(url,"AAPL")
        with tempfile.TemporaryDirectory() as temp:
            out=pathlib.Path(temp)/"raw"
            with self.assertRaises(ValueError):hf.fetch(["AAPL","AAPL"],"fixture-secret",out,self.fake)
            self.assertFalse(out.exists())
if __name__=="__main__":unittest.main()
