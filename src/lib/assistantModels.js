// Recognise only explicit model text. Never infer a SKU, panel or display
// size from a family, a price, a serial number or a customer's description.
export const models = {
  iphone: /(?:아이폰|iphone)\s*(?:1[0-9]|[4-9]s?|xr|xs|x|se(?:\s*[1-3]\s*세대)?)(?!\d|\s*(?:만원|만\s*원|천\s*원|원|분|시간|시경|대))(?:\s*(?:(?:프로|pro)\s*(?:맥스|max)|프로|pro|미니|mini|플러스|plus|맥스|max|에어|air|[es](?![a-z])))?/giu,
  ipad: /(?:아이패드|ipad)\s*(?:(?:에어|프로|미니|air|pro|mini)\s*)?(?:(?:\d{1,2}(?:\.[079])?)\s*(?:인치\s*)?)?(?:\d{1,2}\s*세대|[am]\d{1,4}|\d{1,2}(?:\.[079])?(?:\s*인치)?)(?:\s+(?:m[1-9]|a\d{4}))?(?![a-z0-9]|\s*(?:만원|원|분|시간))/giu,
  surface: /(?:서피스|surface)\s*(?:프로|랩탑(?:\s*(?:고|스튜디오))?|고|북|pro|laptop(?:\s*(?:go|studio))?|go|book)\s*(?:\d{1,2}(?:\s*(?:\+|플러스|plus))?|x)(?![a-z0-9]|\s*(?:만원|원|분)|시간|\s+시간(?!은|이|도))/giu,
  macbook: /(?:맥북|macbook)\s*(?:(?:에어|프로|air|pro)\s*)?(?:m[1-9](?:\s*(?:pro|max|프로|맥스))?|a\d{4}|20\d\d|1[1-6]\s*인치)(?:\s+(?:m[1-9](?:\s*(?:pro|max|프로|맥스))?|a\d{4}|20\d\d|1[1-6]\s*인치)){0,2}(?![a-z0-9])/giu,
  imac: /(?:20\d\d\s*)?(?:아이맥|imac)\s*(?:(?:21\.5|24|27)(?:\s*인치)?(?:\s*(?:m\d|20\d\d))?|m\d|20\d\d|a\d{4})(?!\d)/giu,
  watch: /(?:애플\s*워치|apple\s*watch)\s*(?:(?:울트라|ultra|se|시리즈|series)\s*)?\d{1,2}(?!\d|\s*mm)(?:\s*세대)?/giu,
  lenovo: /(?:(?:레노버|lenovo)\s*)?(?:y700(?:\s*(?:\d\s*세대|20\d\d))?|tb-?\d{3,5}[a-z]{0,3}|(?:싱크패드|씽크패드|thinkpad)\s*[a-z]\d{1,3}[a-z]?(?:\s*(?:carbon|카본))?(?:\s*(?:gen\s*\d{1,2}|\d{1,2}\s*세대))?|x1\s*(?:carbon|카본)(?:\s*(?:gen\s*\d{1,2}|\d{1,2}\s*세대))?|(?:리전|legion|요가|yoga|아이디어패드|ideapad)\s*(?:slim\s*|슬림\s*)?[3579](?:i|s)?(?:\s*(?:프로|pro))?(?:\s*1[3-7][a-z]{2,5}\d{1,2}[a-z]?)?)(?![a-z0-9])/giu,
  lg: /(?:(?<![a-z0-9])|(?<=\blg))1[3-7](?:z|u)[a-z]{0,3}\d{2,3}[a-z]?(?:-[a-z0-9]{3,12})?(?![a-z0-9-])/giu,
  asus: /(?<![a-z0-9])(?:ux|um|up|un|ua|bx|bq|x|k|m|s|e|f|g|w|p|b|fx|fa|ga|gu|gv|gx|gl|gz|h)\d{3,4}[a-z]{1,4}\d?(?:-[a-z0-9]{3,15})?(?![a-z0-9-])/giu,
  hp: /(?<![a-z0-9])(?:1[3-7](?:\.\d)?-[a-z]{1,3}\d{3,5}[a-z]{1,3}|(?:엘리트북|프로북|elitebook|probook)\s*\d{3,4}\s*g\d{1,2})(?![a-z0-9-])/giu,
  dell: /(?:xps|인스피론|inspiron|래티튜드|latitude|프리시전|precision)\s*(?:1[3-7]\s+)?\d{4}(?!\d)/giu,
  samsungGeneric: /(?<![a-z0-9])nt\d{3}[a-z]{1,4}\d?[a-z]?(?:-[a-z0-9]{3,12})?(?![a-z0-9-])/giu,
};
export const shortPhone = /(?<![\da-z])(?:1[0-9]|[4-9]|xs|xr|se)\s*(?:(?:프로|pro)\s*(?:맥스|max)|프로|pro|미니|mini|플러스|plus|에어|air)(?![a-z])/giu;
export function readModel(text, family, continuing = false) {
  if (typeof text !== "string" || !Object.hasOwn(models, family)) return "";
  text = text.normalize("NFKC").trim();
  const pattern = models[family];
  const match = [...text.matchAll(pattern)].at(-1);
  if (match) {
    const model = match[0].trim();
    return ["lg", "asus", "samsungGeneric"].includes(family) ? model.toUpperCase() : model;
  }
  if (continuing && family === "iphone") {
    const short = [...text.matchAll(shortPhone)].at(-1);
    if (short) return "아이폰 " + short[0];
    const number = text.match(/(?:^|(?:모델명?|기종|아이폰)(?:은|는|이)?\s*)(1[0-9])(?=입|예|이|$)/u);
    if (number) return "아이폰 " + number[1];
  }
  if (continuing && ["ipad", "macbook", "surface"].includes(family)) {
    const prefix = { ipad: "아이패드", macbook: "맥북", surface: "서피스" }[family];
    const shorthand = text.match(/(?:에어|프로|미니|랩탑(?:\s*(?:고|스튜디오))?|고|북|air|pro|mini|laptop(?:\s*(?:go|studio))?|go|book)\s*(?:\d{1,2}(?:\.[079])?(?:\s*인치)?(?:\s*\d{1,2})?(?:\s*세대)?(?:\s*(?:\+|플러스|plus))?|m\d|x)(?!\d)/iu);
    if (shorthand) {
      // Keep the suffix in view so a duration ("2시간") or a price cannot
      // become the generation when parsing a short follow-up ("랩탑 2").
      return (prefix + " " + text.slice(shorthand.index)).match(pattern)?.[0] || "";
    }
  }
  if (["ipad", "macbook", "imac", "iphone", "watch"].includes(family)) {
    return text.match(/\bA\d{4}(?![a-z0-9])/iu)?.[0] || "";
  }
  return "";
}
