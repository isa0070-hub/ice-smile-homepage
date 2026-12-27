import test from "node:test";
import assert from "node:assert/strict";
import {getVisit, languages, locations, visitPath, alternatesFor} from "../src/lib/visitGuide.js";
test("six unique guides point to the right local business and the correct hours", () => {
  const urls = new Set();
  for (const [b, station] of Object.entries(locations)) {
    for (const l of Object.keys(languages)) {
      const guide=getVisit(b,l);
      urls.add(visitPath(b,l));
      assert.equal(alternatesFor(b)[l], visitPath(b,l));
      assert.equal(alternatesFor(b).ko, "/branches/"+b);
      assert.equal(guide.seo.slug,b);
      assert.match(guide.label.services,/iPad.*Apple Watch/);
      assert.doesNotMatch(guide.description,/Lenovo|Surface|MacBook/);
      assert.ok(guide.title.includes(station));
      const sl = b==="seolleung";
      assert.ok(guide.item.room.includes(sl ? "406" : "20"));
      assert.match(guide.item.way, sl ? /406/ : /B-020/);
      assert.match(guide.item.way, sl ? /purple|紫色/ : /스마트폰 사설수리/);
      assert.doesNotMatch(guide.item.way, sl ? /B-020/ : /406/);
      assert.deepEqual(guide.times,sl ? ["10:30–19:30"] : ["10:30–19:00","10:00–18:00"]);
      assert.equal(guide.phone, sl ? "+82 2 554 5295" : "+82 2 3424 5295");
    }
  }
  assert.equal(urls.size,6);
  assert.equal(visitPath("seolleung","zh-Hant"),null);
  assert.equal(alternatesFor("gangbyeon")["zh-Hant"],undefined);
  assert.equal(getVisit("sindorim","en"),null);
  assert.equal(getVisit("seolleung","ko"),null);
  assert.equal(getVisit("__proto__","en"),null);
});

import {records} from "../src/lib/visitCases.js";
import config from "../next.config.mjs";
test("each visitor guide has translated local cases and a permanent legacy redirect",async()=>{
  const redirects=await config.redirects();
  const paths=new Set();
  for(const branch of Object.keys(locations)){
    const rule=redirects.find(r=>r.source==="/visit/"+branch+"/zh-Hant");
    assert.ok(rule.permanent);
    assert.equal(rule.destination,visitPath(branch,"zh-Hans"));
    for(const [repair,entry] of Object.entries(records[branch])){
      for(const lang of Object.keys(languages)){
        assert.equal(entry[lang].length,3);
        assert.ok(entry[lang].every(Boolean));
        paths.add(visitPath(branch,lang)+"/"+repair);
      }
    }
  }
  assert.equal(paths.size,18);
});
