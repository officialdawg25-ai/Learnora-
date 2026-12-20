import {assertEquals} from "jsr:@std/assert@1";
import {verdicts} from "./index.ts";
Deno.test("examiner maps checker verdicts per result and withholds on missing data",()=>{
  const r=verdicts([
    {result_id:"a",answer:"2(x+3)",key:"2x+6"},
    {result_id:"b",answer:"2x+5",key:"2x+6"},
    {result_id:"c",answer:"1,000",key:"1000"},
    {result_id:"d",answer:null,key:"1"},
  ]);
  assertEquals(r.map((x)=>x.verdict),["equivalent","not_equivalent","undetermined","undetermined"]);
});
