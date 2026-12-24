import {build} from 'esbuild';
import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('vm/dist',{recursive:true});
// The ordinary browser bundle must contain no historical exercise implementation.
for(const exercise of [false,true]){
 await build({entryPoints:['vm/client.tsx'],bundle:true,jsx:'automatic',minify:true,
  outfile:exercise?'vm/dist/exercise-client.js':'vm/dist/client.js',
  define:{'process.env.NODE_ENV':'"production"',__HISTORICAL_EXERCISE__:String(exercise)}});
}
await copyFile('app/globals.css','vm/dist/style.css');
await copyFile('vm/after-hours.jpg','vm/dist/after-hours.jpg');
await copyFile('public/favicon.svg','vm/dist/favicon.svg');
// Staged releases run without node_modules.
await build({entryPoints:['vm/access.mjs'],bundle:true,platform:'node',format:'esm',outfile:'vm/dist/access.mjs'});
await build({entryPoints:['vm/native.mjs'],bundle:true,platform:'node',format:'esm',outfile:'vm/dist/native.mjs',
 banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"}});
await build({entryPoints:['vm/signin.mjs'],bundle:true,minify:true,outfile:'vm/dist/signin.js'});
await build({entryPoints:['vm/kalari.mjs'],bundle:true,platform:'node',format:'esm',outfile:'vm/dist/kalari.mjs'});
