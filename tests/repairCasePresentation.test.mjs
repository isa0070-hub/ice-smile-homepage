import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  findRepresentativeDetailImage,
  getUniqueRepairCaseImageUrls,
} from "../src/lib/repairCasePresentation.js";

const detailPageSource = readFileSync(
  new URL("../src/app/repair-cases/[slug]/page.js", import.meta.url),
  "utf8",
);
const createPageSource = readFileSync(
  new URL("../src/app/admin/repair-cases/page.js", import.meta.url),
  "utf8",
);
const editPageSource = readFileSync(
  new URL("../src/app/admin/repair-cases/edit/[id]/page.js", import.meta.url),
  "utf8",
);

// These small helpers live inside JSX pages. Evaluate only their declarations
// so behavior can be checked without importing the server page or mounting UI.
function loadDeclaredFunction(source, name, bindings = {}) {
  const declaration = source.match(
    new RegExp(`^([ \\t]*)function ${name}\\([^]*?^\\1\\}`, "mu"),
  )?.[0];
  assert.ok(declaration, `${name} declaration is present`);
  return new Function(
    ...Object.keys(bindings),
    `"use strict"; return (${declaration});`,
  )(...Object.values(bindings));
}

test("representative image stays first while JSON-LD image URLs are unique", () => {
  const representative = "/images/repair-main.jpg";
  const detailImages = [
    { id: 1, image_url: "https://www.ismileagain.co.kr/images/repair-main.jpg" },
    { id: 2, image_url: "/images/repair-step-2.jpg" },
    { id: 3, image_url: "/images/repair-step-2.jpg" },
  ];

  assert.deepEqual(
    getUniqueRepairCaseImageUrls(representative, detailImages),
    [
      "https://www.ismileagain.co.kr/images/repair-main.jpg",
      "https://www.ismileagain.co.kr/images/repair-step-2.jpg",
    ],
  );
  assert.equal(
    findRepresentativeDetailImage(representative, detailImages)?.id,
    1,
  );
});

test("a separately uploaded legacy representative remains eligible for compact display", () => {
  assert.equal(
    findRepresentativeDetailImage("/images/legacy-main.jpg", [
      { image_url: "/images/repair-step-1.jpg" },
    ]),
    null,
  );
});

test("public detail always shows the selected representative beside the summary", () => {
  assert.match(detailPageSource, /showStandaloneRepresentative/u);
  assert.match(
    detailPageSource,
    /const showStandaloneRepresentative = Boolean\(item\.image_url\)/u,
  );
  assert.match(detailPageSource, /getSectionImages\(/u);
  assert.match(detailPageSource, /repair-process-card/u);
  assert.match(detailPageSource, /getUniqueRepairCaseImageUrls/u);
  assert.match(
    detailPageSource,
    /const mainImageStyle = \{[\s\S]*?maxHeight: "500px"/u,
  );
  assert.match(detailPageSource, /repair-case-summary-grid/u);
  assert.match(detailPageSource, /확인 내용은 본문 참고/u);
  assert.match(
    detailPageSource,
    /@media \(max-width: 420px\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/u,
  );
});

test("structured repair photos adapt to stage counts and collapse to one mobile column", () => {
  const styleDeclaration = detailPageSource.match(
    /const structuredImageGridStyle = (\{[\s\S]*?\n\});/u,
  )?.[1];
  assert.ok(styleDeclaration);
  const baseStyle = new Function(`return (${styleDeclaration});`)();
  const getGridStyle = loadDeclaredFunction(
    detailPageSource,
    "getStructuredImageGridStyle",
    { structuredImageGridStyle: Object.freeze(baseStyle) },
  );

  const singlePhoto = getGridStyle(1);
  assert.equal(singlePhoto.display, "grid");
  assert.equal(singlePhoto.gridTemplateColumns, "minmax(0, 1fr)");
  assert.equal(singlePhoto.maxWidth, "900px");
  assert.equal(singlePhoto.marginInline, "auto");

  for (const imageCount of [2, 3, 4]) {
    const multiplePhotos = getGridStyle(imageCount);
    assert.equal(multiplePhotos.display, "grid");
    assert.equal(multiplePhotos.gridTemplateColumns, "repeat(2, minmax(0, 1fr))");
    assert.equal(multiplePhotos.maxWidth, "100%");
  }
  assert.notEqual(singlePhoto, baseStyle);

  // The November stage layout replaced the old three-column flex rows. Three
  // photos feature the first image; mobile removes that span and stacks them.
  assert.match(
    detailPageSource,
    /sectionImages\.length === 3 && sectionImages\[0\]\.absoluteIndex === absoluteIndex\s*\? \{ gridColumn: "1 \/ -1" \}/u,
  );
  assert.match(
    detailPageSource,
    /@media \(max-width: 720px\)\s*\{\s*\.repair-structured-image-grid\s*\{\s*grid-template-columns: minmax\(0, 1fr\) !important;/u,
  );
  assert.match(
    detailPageSource,
    /\.repair-structured-image-grid > figure\s*\{\s*grid-column: auto !important;/u,
  );
});

test("stored author title stays authoritative before factual fallback generation", () => {
  const storedTitleReturn = detailPageSource.indexOf(
    "if (title) {\n    return title;\n  }",
  );
  const factualFallback = detailPageSource.indexOf("if (isFactualFormat)");

  assert.ok(storedTitleReturn >= 0);
  assert.ok(factualFallback > storedTitleReturn);
});

test("create and edit screens both let the author select a representative without moving body photos", () => {
  assert.match(createPageSource, /대표사진으로 선택/u);
  assert.match(editPageSource, /현재 대표사진/u);

  const bodyPhotos = Object.freeze([
    Object.freeze({ image_url: "/intake.jpg", stage: "intake", sort_order: 0 }),
    Object.freeze({ image_url: "/repair.jpg", stage: "repair", sort_order: 1,
      alt_text: "  수리 후  화면 확인  " }),
  ]);
  const originalPhotos = bodyPhotos.map((photo) => ({ ...photo }));
  const rejectPhotoChanges = () => assert.fail("selecting a representative must not change body photos");
  const previousForm = Object.freeze({ title: "작성한 제목", image_url: "/old.jpg", alt_text: "기존 설명" });

  let mainAltEdited = true;
  let createdForm;
  loadDeclaredFunction(createPageSource, "selectMainImage", {
    detailImages: bodyPhotos,
    setDetailImages: rejectPhotoChanges,
    setMainAltEdited: (value) => { mainAltEdited = value; },
    setDraft: (update) => { createdForm = update(previousForm); },
  })(bodyPhotos[1]);
  assert.equal(mainAltEdited, false);
  assert.deepEqual(createdForm, { ...previousForm, image_url: "/repair.jpg", alt_text: "" });

  let editedForm;
  let selectionMessage;
  loadDeclaredFunction(editPageSource, "selectRepresentativeImage", {
    detailImages: bodyPhotos,
    setDetailImages: rejectPhotoChanges,
    normalizeComparableText: loadDeclaredFunction(editPageSource, "normalizeComparableText"),
    setForm: (update) => { editedForm = update(previousForm); },
    setMessage: (value) => { selectionMessage = value; },
  })(bodyPhotos[1]);
  assert.deepEqual(editedForm, {
    ...previousForm, image_url: "/repair.jpg", alt_text: "수리 후 화면 확인",
  });
  assert.equal(typeof selectionMessage, "string");
  assert.ok(selectionMessage.length > 0);
  assert.deepEqual(bodyPhotos, originalPhotos);
});
