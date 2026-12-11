import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import {
  getRepairCaseProductFamily,
  compareRelatedRepairCases,
} from "../src/lib/repairCaseRelations.js";

test("recorded Surface identity wins over a generic notebook category", () => {
  const item = {
    category: "노트북 및 태블릿",
    device: "서피스랩탑(surface laptop3th)",
    model: "마이크로 소프트1868",
  };
  assert.equal(getRepairCaseProductFamily(item), "surface");
  assert.equal(getRepairCaseProductFamily({
    device: "맥북", model: "M2", title: "아이폰과 함께 맡긴 맥북",
  }), "macbook");
  assert.equal(getRepairCaseProductFamily({ device: "아이폰 아이패드" }), null);

  const source = readFileSync(new URL("../src/app/repair-cases/[slug]/page.js", import.meta.url), "utf8");
  const functions = ["getProductFamily", "getServiceHubForCase"].map((name) =>
    source.match(new RegExp(`^function ${name}\\([\\s\\S]*?^\\}`, "m"))[0],
  ).join("\n");
  const getHub = runInNewContext(`${functions}\ngetServiceHubForCase`, { getRepairCaseProductFamily });
  assert.equal(getHub(item).href, "/repair-services/surface");
  assert.equal(getHub({ category: "노트북 및 태블릿", device: "레노버", model: "ThinkPad T490s" }).href, "/repair-services/lenovo");
});

test("related cases prefer family, model and symptom before branch and recency", () => {
  const current = { device: "맥북", model: "맥북 프로 M2", symptom: "음료 침수 전원 불량", branch: "선릉점", category: "애플" };
  const candidates = [
    { id: "1", device: "아이폰", model: "아이폰 17 프로", branch: "선릉점", category: "애플", created_at: "2026-12-10" },
    { id: "2", device: "맥북", model: "맥북 프로 M3", symptom: "액정 파손", branch: "선릉점", created_at: "2026-12-09" },
    { id: "3", device: "맥북", model: "맥북 프로 M3", symptom: "커피 침수", branch: "강변점", created_at: "2026-09-01" },
    { id: "4", device: "맥북", model: "맥북 프로 M2", symptom: "액정 파손", branch: "강변점", created_at: "2026-08-01" },
  ];
  assert.deepEqual([...candidates].sort((a, b) => compareRelatedRepairCases(current, a, b)).map((c) => c.id), ["4", "3", "2", "1"]);
  const lenovo = { device: "레노버 노트북", model: "ThinkPad T490s", branch: "선릉점" };
  const tablet = { device: "레노버 태블릿", model: "Y700", branch: "선릉점" };
  const notebook = { device: "레노버 노트북", model: "ThinkPad X1", branch: "강변점" };
  assert.ok(compareRelatedRepairCases(lenovo, notebook, tablet) < 0);
});
