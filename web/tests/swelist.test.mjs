import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {runInNewContext} from "node:vm";
import { assess,fetchListing } from "../lib/swelist.ts";

const job={company:"Example",role:"Junior Software Developer",entry:true,location:"Denver",skills:["Python"],requirements:"Python required",max:null,min:null};
test("newsletter defers scoring to Gemini and enforces hard requirements and eligibility",async()=>{
 assert.equal(assess(job,85000).pending,true);
 assert.equal(assess({...job,location:"Remote in USA"},85000).pending,true);
 const fit={...job,skills:["Python","SQL","Java"]};
 assert.equal(assess(fit,85000).score,undefined);
 for (const patch of [{entry:false},{role:"Senior Developer"},{max:95000},{requirements:"5+ years experience"},{requirements:"Secret clearance required"}])assert.equal(assess({...fit,...patch},85000,[],{defense:false}),null);
 assert.equal(assess({...fit,location:"Raleigh, NC",max:85000},70000).pending,true);
 assert.equal(assess({...fit,location:"Raleigh, NC",max:84999},70000),null);
 assert.equal(assess({...fit,location:"New York, NY",max:120000},85000),null);
 assert.equal(assess({...fit,location:"New York, NY",max:130000},85000).pending,true);
 // Defense contractors are excluded by default even without passing policy.defense = false.
 assert.equal(assess({...fit,company:"SEACORP"},85000),null);
 assert.equal(assess({...fit,requirements:"Active Secret clearance required"},85000),null);
 await assert.rejects(fetchListing("https://example.com/"));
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
