import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";

test("public customer AI Desk entry is discoverable in sitemap, but secrets and admin are not",()=>{
 const source=readFileSync(new URL("../src/app/sitemap.js",import.meta.url),"utf8");
 assert.match(source,/url: `\$\{baseUrl\}\/assistant`/);
 assert.match(source,/lastModified: new Date\("2026-12-18T00:00:00\+09:00"\)/);
 assert.doesNotMatch(source,/url: `\$\{baseUrl\}\/assistant\/guide\.json`/);
 assert.doesNotMatch(source,/url: `\$\{baseUrl\}\/admin\//);
 assert.doesNotMatch(source,/url: `\$\{baseUrl\}\/api\/assistant-followups/);
 const page=readFileSync(new URL("../src/app/assistant/page.js",import.meta.url),"utf8");
 assert.match(page,/const canonical = "https:\/\/www\.ismileagain\.co\.kr\/assistant"/);
 assert.match(page,/alternates: \{ canonical \}/);
});
