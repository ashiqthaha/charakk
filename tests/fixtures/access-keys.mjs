// Child-process preload for the synthetic origin. No external requests.
import {readFileSync} from 'node:fs';
const fixture=()=>JSON.parse(readFileSync(process.env.TEST_KEYS,'utf8'));
const now=Date.now;
Date.now=()=>now()+(fixture().offset??0);
const originalFetch=globalThis.fetch;
globalThis.fetch=async(url,opts)=>{
 if(process.env.TEST_ISSUER&&new URL(url).origin===process.env.TEST_ISSUER&&new URL(url).hostname==='127.0.0.1')return originalFetch(url,opts);
 if(url!=='https://fixture.cloudflareaccess.com/cdn-cgi/access/certs'||opts.redirect!=='manual')throw Error('Unexpected key source');
 const {keys}=fixture();
 return keys?Response.json({keys}):new Response(null,{status:503});
};
