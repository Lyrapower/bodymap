import { it, expect, vi, afterEach } from "vitest";
import { parseBackup, store } from "../src/store/db";
import { state } from "../src/state";
import type { Rec } from "../src/records";
const location = {part_id:"deltoid",side:"left",depth:"skin",local:[0,0.5,1]};
const record = {id:"sample-001",schema_version:"1.0",kind:"episode",created_at:"2026-01-01",started_at:"2026-01-01"} as Rec;
function parse(to:unknown) {
  const marks = [{location,to,intensity:3,shape:"line"}];
  return parseBackup(JSON.stringify({format:"bodymap-backup",schema_version:"1.0",records:[{...record,marks}]}));
}
afterEach(()=>{vi.unstubAllGlobals();state.all=[]});
it("rejects invalid destinations including string coordinates",()=>{
  expect(parse(location)?.records.length).toBe(1);
  for(const bad of [{side:"other"},{depth:"fake"},{local:[0,0,2]},{local:["0",0,0]},{local:[0,null,0]}])
    expect(parse({...location,...bad})).toBeNull();
});
it("quota failures and damaged fallback storage never produce a successful import",async()=>{
  vi.stubGlobal("indexedDB",undefined);
  const setItem=vi.fn(()=>{throw Error("quota")});
  vi.stubGlobal("localStorage",{getItem:()=>"[]",setItem});
  await expect(state.importRecords([record])).rejects.toThrow("quota");
  expect(state.all).toHaveLength(0);
  vi.stubGlobal("localStorage",{getItem:()=>"{",setItem});
  await expect(store.put(record)).rejects.toThrow();
  expect(setItem).toHaveBeenCalledTimes(1);
});
it("imports duplicate ids once per batch",async()=>{
  vi.stubGlobal("indexedDB",undefined);
  vi.stubGlobal("localStorage",{getItem:()=>"[]",setItem:vi.fn()});
  expect(await state.importRecords([record,record])).toEqual({added:1,skipped:1});
});
