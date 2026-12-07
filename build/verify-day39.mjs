import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {isProjectProduct} from '../../../scripts/project_products.mjs';
const root=process.cwd();
const source=name=>readFileSync(path.join(root,'scripts',name),'utf8').replace(/^import .*;\r?$/gm,'').replaceAll('import.meta.url',JSON.stringify('file:///mock.mjs'));
const RealDate=Date;
const clock=iso=>class extends RealDate { constructor(...args){super(...(args.length?args:[iso]));} static now(){return RealDate.parse(iso);} };
async function metrics(fail){
  const logs=[],writes=[];
  await vm.runInNewContext('(async()=>{'+source('metrics.mjs')+'})()',{
    path,fileURLToPath:()=>path.join(root,'scripts/metrics.mjs'),existsSync:()=>true,
    readFileSync:()=> 'ITCH_API_KEY=fake\nGUMROAD_ACCESS_TOKEN=fake',mkdirSync:()=>{},
    writeFileSync:(name,data)=>writes.push({name,data}),process:{env:{}},Date:clock('2026-11-02T16:00:00Z'),Intl,URL,isProjectProduct,
    console:{log:t=>logs.push(t)},fetch:async url=>{
      if(fail)throw new Error('simulated network failure');
      return {ok:true,json:async()=>url.includes('itch.io')?{games:[
        {id:1,url:'https://usasori-data.itch.io/arcane-grimoires',views_count:21,downloads_count:0,purchases_count:0},
        {id:2,url:'https://usasori-data.itch.io/magic-circle-vfx-vol2',views_count:95,downloads_count:22,purchases_count:3},
        {id:3,url:'https://usasori-data.itch.io/owner-unrelated-title',views_count:1000,downloads_count:400,purchases_count:200}]}:
        {success:true,products:[]}};
    }});
  return {summary:logs.join('\n'),data:JSON.parse(writes[0].data)};
}
const bad=await metrics(true);
assert.match(bad.summary,/itch\(ours\): unavailable/);
assert.match(bad.summary,/itch\(all titles\): unavailable/);
assert.match(bad.summary,/gumroad: unavailable/);
assert.equal(bad.data.itch,null);
assert.equal(bad.data.gumroad,null);
assert.equal(bad.data.date,'2026-11-03');
const good=await metrics(false);
assert.match(good.summary,/itch\(ours\): views=116 downloads=22 purchases=3/);
assert.match(good.summary,/arcane-grimoires 21v/);
assert.doesNotMatch(good.summary,/owner-unrelated-title/);
const runCoupon=async iso=>{
  let deleted=0;
  const promise=vm.runInNewContext('(async()=>{'+source('end_halloween35.mjs')+'})()',{
    path,fileURLToPath:()=>path.join(root,'scripts/end_halloween35.mjs'),
    readFileSync:name=>name.endsWith('.env')?'GUMROAD_ACCESS_TOKEN=fake':JSON.stringify({gumroad:[{id:'p1',url:'https://aurumnocturne.gumroad.com/l/hbtmih'}]}),
    writeFileSync:()=>{},process:{env:{},argv:['node','file','--apply']},Date:clock(iso),URL,URLSearchParams,AbortSignal,
    console:{log:()=>{}},fetch:async(url,options)=>{if(options.method==='DELETE')deleted++;return {ok:true,json:async()=>({success:true,
      product:{id:'p1',short_url:'https://aurumnocturne.gumroad.com/l/hbtmih',price:999,published:true},
      offer_codes:[{id:'WRONG-CODE',name:'HALLOWEEN35',percent_off:35}]})};}});
  await assert.rejects(promise,/Unexpected offer|Advertised sale period/);
  assert.equal(deleted,0);
};
await runCoupon('2026-11-01T12:00:00Z');
await runCoupon('2026-11-02T12:00:00Z');
console.log('PASS: network failure remains unknown; JST rollover; catalogue inclusion/exclusion; coupon date and identity guards prevent deletion');
