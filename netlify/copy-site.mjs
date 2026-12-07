import {mkdir,cp} from "node:fs/promises";
await mkdir("netlify-dist",{recursive:true});
for(const p of ["index.html","mercuryo.html","delivery-dashboard.html","gazprom-pay.html","sber-id-business.html","style.css","favicon.svg","privacy.html","img"]) await cp(p,"netlify-dist/"+p,{recursive:true});
