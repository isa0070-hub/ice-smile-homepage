import { branchSeo } from "./branchSeo.js";

export const languages = { en: "English", ja: "日本語", "zh-Hans": "简体中文", "zh-Hant": "繁體中文" };
export const locations = { seolleung: "Seolleung", gangbyeon: "Gangbyeon" };
export function visitPath(branch, lang) {
  return Object.hasOwn(locations, branch) && Object.hasOwn(languages, lang)
    ? "/visit/" + branch + "/" + lang : null;
}
export function alternatesFor(branch) {
  if (!Object.hasOwn(locations, branch)) return undefined;
  return {
    ko: "/branches/" + branch,
    ...Object.fromEntries(Object.keys(languages).map(lang => [lang, visitPath(branch, lang)])),
    "x-default": visitPath(branch, "en"),
  };
}

const copy = {
  en: {
    guide: "Visitor guide", other: "Other branch", request: "Ask about a repair", directions: "Find us", hours: "Opening hours", time: "Seoul time",
    weekday: "Mon–Fri", sat: "Sat", independent: "Independent repair shop", taxi: "Show this address to a driver or hotel staff",
    what: "Before you visit", services: "We check cracked screens, batteries, charging issues and liquid damage on iPhones and iPads. We also work on MacBook, Surface and Lenovo laptops and tablets.",
    note: "Tell us your model, what happened and when you need the device back. Ask about the estimated total in KRW, parts, pickup time, payment with a card issued abroad and warranty terms before traveling here.",
    seolleung: {
      title: "iPhone repair in Gangnam, Seoul", stop: "Seolleung Station · Exit 1", room: "Building A · 4F · Room 406",
      way: "Walk about one minute from Exit 1 to the building marked 샹제리제센터. Take the Building A elevator to the 4th floor and look for the purple door at Room 406, next to the i-Smile Again sign.",
      closed: "Closed weekends and Korean public holidays, including substitute holidays.", alt: "i-Smile Again sign at the entrance to Room 406",
    },
    gangbyeon: {
      title: "iPhone repair in Gwangjin, Seoul", stop: "Gangbyeon Station · Exit 1", room: "Techno Mart · 5F · B-20",
      way: "Take Line 2 to Gangbyeon. Walk about three minutes from Exit 1 to Techno Mart. On the 5th floor, go to section B. Look for B-020 on the overhead sign and the blue 스마트폰 사설수리 sign at shop B-20.",
      closed: "Closed Sundays, Korean public holidays and the second and fourth Tuesdays of each month.", alt: "Gangbyeon Techno Mart building by the station",
    },
  },
  ja: {
    guide: "ご来店案内", other: "ほかの店舗", request: "修理を相談する", directions: "アクセス", hours: "営業時間", time: "韓国時間",
    weekday: "月〜金", sat: "土", independent: "独立系修理店", taxi: "タクシーの運転手やホテルのスタッフにお見せください",
    what: "ご来店前に", services: "iPhone・iPadの画面割れ、バッテリー、充電不良、水濡れを点検します。MacBook、Surface、Lenovoのノートパソコンやタブレットもご相談ください。",
    note: "機種、症状、受け取り希望日時をお知らせください。概算の総額（韓国ウォン）、部品の在庫、受け取り時間、海外発行カードの利用可否、保証内容はご来店前にお問い合わせください。",
    seolleung: {
      title: "ソウル江南のiPhone修理", stop: "宣陵（ソンルン）駅 1番出口", room: "A棟 4階 406号室",
      way: "1番出口から徒歩約1分。「샹제리제센터」と書かれた建物のA棟エレベーターで4階へ。406号室の紫色のドアと、その横の「i-Smile Again」の看板が目印です。",
      closed: "土日・韓国の祝日・振替休日は休業です。", alt: "406号室の入口と看板",
    },
    gangbyeon: {
      title: "ソウル広津区のiPhone修理", stop: "江辺（カンビョン）駅 1番出口", room: "テクノマート 5階 B-20号",
      way: "地下鉄2号線の江辺駅1番出口から徒歩約3分。テクノマート5階のBエリアに進んでください。B-20号店の目印は、頭上の「B-020」表示と青い「스마트폰 사설수리」の看板です。",
      closed: "日曜・韓国の祝日・毎月第2、第4火曜は休業です。", alt: "江辺駅前のテクノマート外観",
    },
  },
  "zh-Hans": {
    guide: "到店指南", other: "另一家门店", request: "咨询维修", directions: "到店路线", hours: "营业时间", time: "韩国时间",
    weekday: "周一至周五", sat: "周六", independent: "独立维修店", taxi: "可向出租车司机或酒店前台出示以下地址",
    what: "到店前请确认", services: "我们可检测 iPhone 和 iPad 的碎屏、电池、充电故障及进水问题，也维修 MacBook、Surface 和联想笔记本电脑及平板电脑。",
    note: "请告知设备型号、故障情况及希望取机的时间。出发前可咨询预估总价（韩元）、配件库存、取机时间、境外银行卡支付及保修条件。",
    seolleung: {
      title: "首尔江南 iPhone 维修", stop: "宣陵站 1 号出口", room: "A 栋 4 楼 406 室",
      way: "从 1 号出口步行约 1 分钟，到达标有“샹제리제센터”的大楼。乘 A 栋电梯到 4 楼，找到 406 室的紫色门，门旁有 i-Smile Again 招牌。",
      closed: "周六、周日、韩国法定节假日及补休日休息。", alt: "406 室门口的门店招牌",
    },
    gangbyeon: {
      title: "首尔广津区 iPhone 维修", stop: "江边站 1 号出口", room: "Techno Mart 5 楼 B-20 号",
      way: "地铁 2 号线江边站 1 号出口步行约 3 分钟，即可到达 Techno Mart。上 5 楼后前往 B 区。B-20 店铺上方标有 B-020，旁边有蓝色的“스마트폰 사설수리”招牌。",
      closed: "周日、韩国法定节假日及每月第二和第四个星期二休息。", alt: "江边站旁的 Techno Mart 大楼",
    },
  },
  "zh-Hant": {
    guide: "到店指南", other: "另一間門市", request: "詢問維修", directions: "交通方式", hours: "營業時間", time: "韓國時間",
    weekday: "週一至週五", sat: "週六", independent: "獨立維修店", taxi: "請向計程車司機或飯店櫃檯出示以下地址",
    what: "到店前請確認", services: "提供 iPhone 與 iPad 螢幕破裂、電池、充電異常及進水檢測，也維修 MacBook、Surface 和 Lenovo 筆電及平板電腦。",
    note: "請告訴我們裝置型號、故障情形及希望取件的時間。出發前請先確認預估總價（韓元）、零件庫存、取件時間、海外信用卡付款方式與保固條件。",
    seolleung: {
      title: "首爾江南 iPhone 維修", stop: "宣陵站 1 號出口", room: "A 棟 4 樓 406 室",
      way: "從 1 號出口步行約 1 分鐘，找到標有「샹제리제센터」的大樓。搭 A 棟電梯到 4 樓，找到 406 室的紫色大門，門旁有 i-Smile Again 招牌。",
      closed: "週六、週日、韓國國定假日及補假日公休。", alt: "406 室門口的門市招牌",
    },
    gangbyeon: {
      title: "首爾廣津區 iPhone 維修", stop: "江邊站 1 號出口", room: "Techno Mart 5 樓 B-20 號",
      way: "從地鐵 2 號線江邊站 1 號出口步行約 3 分鐘抵達 Techno Mart。上 5 樓後前往 B 區。B-20 店舖上方標有 B-020，旁邊有藍色的「스마트폰 사설수리」招牌。",
      closed: "週日、韓國國定假日及每月第二、第四個星期二公休。", alt: "江邊站旁的 Techno Mart 大樓",
    },
  },
};

export function getVisit(branch, lang) {
  if (!visitPath(branch, lang)) return null;
  const seo = branchSeo[branch];
  const label = copy[lang], item = label[branch];
  const times = seo.businessHours.weekdays.match(/\d\d:\d\d~\d\d:\d\d/g).map(t => t.replace("~","–"));
  return { seo, label, item, times, title: item.title + " | i-Smile Again " + locations[branch],
    description: [item.stop, item.room, label.weekday + " " + times[0], ...(times[1] ? [label.sat+" "+times[1]] : []), item.closed].join(" · "),
    photo: branch === "seolleung" ? "/images/branches/seolleung/seolleung-entrance.jpg" : seo.image,
    phone: "+82 " + seo.phone.slice(1).replaceAll("-", " "),
  };
}
