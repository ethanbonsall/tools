import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {runInNewContext} from "node:vm";
import { assess,fetchListing } from "../lib/swelist.ts";
import {manualGuard,newsKey} from "../lib/dailyDiscovery.ts";
const job={company:"Example",role:"Junior Software Developer",entry:true,location:"Denver",skills:["Python"],requirements:"Python required",max:null,min:null};
test("manual list gates on 60%, hard requirements and eligibility",async()=>{
 assert.equal(assess(job,["Python"],75000),null);
 assert.equal(assess({...job,location:"Remote in USA"},["Python"],75000).score,61);
 const fit={...job,skills:["Python","SQL"]};
 assert.equal(assess(fit,fit.skills,75000).score,66);
 for (const patch of [{entry:false},{role:"Senior Developer"},{max:72000},{requirements:"5+ years experience"},{requirements:"Secret clearance required"}])assert.equal(assess({...fit,...patch},fit.skills,75000,[],{defense:false}),null);
 await assert.rejects(fetchListing("https://example.com/"));
 const manual=manualGuard([newsKey("Example","Junior Software Developer"),"abc"]);
 assert.ok(manual({...job,role:"Junior Software Developer!"}));
 assert.ok(manual({...job,company:"Other",externalId:"Simplify:abc"}));
});
test("newsletter script sends only deduplicated job fields and skips unrelated mail",async()=>{
 const source=await readFile("public/jobs/SweList.gs","utf8");
 const requests=[],props=new Map([["key","fixture"]]);
 const id="00000000-0000-4000-8000-000000000000";
 const msg={internalDate:"1000",payload:{headers:[{name:"From",value:"SWE List <noreply@swelist.com>"}],mimeType:"text/html",body:{data:'private text <strong>Example:</strong> <a href="https://simplify.jobs/p/'+id+'?utm_source=swelist">Software Developer</a>'}}};
 const mock={PropertiesService:{getUserProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},Gmail:{Users:{Messages:{list:()=>({messages:[{id:"m"}]}),get:()=>msg}}},Utilities:{base64DecodeWebSafe:x=>x,newBlob:x=>({getDataAsString:()=>x}),formatDate:()=>"2026-12-18"},UrlFetchApp:{fetch:(_,r)=>{requests.push(JSON.parse(r.payload));return {getResponseCode:()=>204}}}};
 runInNewContext(source+";syncSweList();syncSweList();",mock);
 assert.equal(requests.length,1);
 assert.deepEqual(requests[0].jobs,[{id,company:"Example",role:"Software Developer"}]);
});
test("Gmail may return null before the first newsletter arrives",async()=>{
 const source=await readFile("public/jobs/SweList.gs","utf8");
 runInNewContext(source+";syncSweList();",{
   PropertiesService:{getUserProperties:()=>({getProperty:()=>"fixture"})},
   Gmail:{Users:{Messages:{list:()=>null}}}
 });
});
