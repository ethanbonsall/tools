import { test } from "node:test";
import assert from "node:assert/strict";
import {shortlist, DAY} from "../lib/dailyDiscovery.ts";
import {parseRepo} from "../lib/jobFeeds.ts";
const now=Date.parse("2026-12-18T12:00:00Z");
const prefs={started:new Date(now).toISOString(),region:"us",focus:"both",targeting:{locations:["Chicago"],salaryMin:75000},skills:[{items:["Python","SQL"]}],recent:[],existing:[]};
const job=(id,patch={})=>({company:"Company "+id,externalId:String(id),role:"Software Engineer I",source:"Greenhouse",location:"Seattle, WA",url:"https://jobs.example.org/"+id,description:"",postedAt:new Date(now-10000).toISOString(),salaryMin:null,salaryMax:null,salaryCurrency:"USD",...patch});
test("daily shortlist enforces publication, location, experience and pay filters",()=>{
 const rejected=[
 {postedAt:new Date(now-3*DAY).toISOString()},{postedAt:""},{postedAt:new Date(now+1).toISOString()},
 {salaryMax:74999},{location:"Toronto, Canada"},{location:"Remote in UK"},{role:"Senior Software Engineer I"},
 {role:"New grad Data Analyst Intern"},{role:"Software Engineer I",description:"3+ years of professional experience"},
 {description:"PhD required"},{url:"javascript:alert(1)"},{role:"Junior Accountant"}
 ];
 assert.deepEqual(shortlist(rejected.map((p,i)=>job(i,p)),prefs),[]);
 const results=shortlist([job(1),job(2,{role:"Associate Data Engineer",location:"Chicago, IL",description:"Python and SQL. 0-2 years experience."}),job(3,{role:"Junior Machine Learning Engineer",location:"Remote in USA"})],prefs);
 assert.deepEqual(results.map(j=>j.externalId),["2","3"]);
 assert.ok(results[0].fitReasons.includes("Python"));
});
test("limit ten, ignore prior pipeline and recent shortlist, merge duplicate postings",()=>{
 const jobs=Array.from({length:18},(_,i)=>job(i,{description:"Python"}));
 const copy=job(50,{description:"Python",url:jobs[0].url+"?utm_source=foo"});
 const results=shortlist([copy,...jobs,job(21,{description:"Python",company:"Company 1"})],{...prefs,existing:[jobs[0]],recent:[jobs[1]]});
 assert.equal(results.length,10);
 assert.equal(results.some(j=>["0","1","50","21"].includes(j.externalId)),false);
});
test("repo feed ignores closed, invisible and undated jobs, uses original publication timestamp",()=>{
 const row={active:true,id:"posting",company_name:"Example",title:"Data Analyst",date_posted:now/1000-1,locations:["Chicago, IL"],url:"https://example.com/job"};
 const jobs=parseRepo([row,{...row,active:false},{...row,is_visible:false},{...row,date_posted:undefined,date_updated:now/1000}],"Simplify",now-DAY);
 assert.equal(shortlist(jobs,prefs).length,1);
});

import {employerGuard} from "../lib/dailyDiscovery.ts";
test("account-specific blocks apply to subsidiaries, URLs, and descriptions before ranking",()=>{
 const employerBlocks=["Example Partners","Sample Brokerage","XYZ"];
 const blocked=employerGuard(employerBlocks);
 for (const patch of [{company:"Example-Partners LLC"},{url:"https://jobs.lever.co/samplebrokerage/1"},{company:"Confidential"},{description:"A subsidiary of XYZ."}]) {
  assert.equal(blocked(job(1,patch)),true);
  assert.equal(shortlist([job(1,patch)],{...prefs,employerBlocks}).length,0);
 }
 assert.equal(blocked(job(1)),false);
 assert.equal(employerGuard([])(job(1,{company:"Example Partners"})),false);
});
