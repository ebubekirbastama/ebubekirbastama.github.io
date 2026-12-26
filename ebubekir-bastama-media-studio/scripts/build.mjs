import { cp, mkdir, rm, copyFile, readdir, writeFile } from 'node:fs/promises';
import {join} from 'node:path';
const out='dist';
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
for(const x of ['index.html','css','js','assets'])await cp(x,join(out,x),{recursive:true});
await mkdir(out+'/assets/icons',{recursive:true});
const names='clapperboard menu history x layout-grid scissors crop combine audio-lines minimize-2 image stamp captions layers file-json settings upload file-video file-audio chevron-up chevron-down skip-back skip-forward brackets move plus undo-2 trash-2 play clock arrow-right save eye download archive hard-drive check-check file database'.split(' ');
for(const n of names)await copyFile('node_modules/lucide-static/icons/'+n+'.svg',out+'/assets/icons/'+n+'.svg');
for(const [src,dest] of [['@ffmpeg/ffmpeg/dist/esm','ffmpeg'],['@ffmpeg/core/dist/esm','core']]){await cp('node_modules/'+src,out+'/vendor/'+dest,{recursive:true});}
await mkdir(out+'/vendor/transformers',{recursive:true});
for(const n of ['transformers.min.js','ort-wasm-simd-threaded.jsep.wasm','ort-wasm-simd-threaded.jsep.mjs'])await copyFile('node_modules/@huggingface/transformers/dist/'+n,out+'/vendor/transformers/'+n);
await copyFile('node_modules/onnxruntime-web/dist/ort.bundle.min.mjs',out+'/vendor/transformers/ort.bundle.min.mjs');
await mkdir(out+'/vendor/zip',{recursive:true});
await copyFile('node_modules/@zip.js/zip.js/dist/zip-native.min.js',out+'/vendor/zip/zip-native.min.js');
await mkdir(out+'/vendor/licenses',{recursive:true});
for(const pkg of ['@ffmpeg/ffmpeg','@ffmpeg/core','@huggingface/transformers','@zip.js/zip.js','lucide-static','onnxruntime-web']){const source='node_modules/'+pkg;for(const name of await readdir(source)){if(/^license|^notice|^copying/i.test(name))try{await copyFile(source+'/'+name,out+'/vendor/licenses/'+pkg.replaceAll('/','-')+'-'+name)}catch{}}}
await writeFile(out+'/.nojekyll','');console.log('GitHub Pages paketi hazır: dist/');
