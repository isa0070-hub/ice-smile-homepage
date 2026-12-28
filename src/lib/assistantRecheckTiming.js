import { branchSeo } from "./branchSeo.js";

export const REPLY_AVERAGE = "영업시간 중에는 평균 30분 이내에 답변드립니다. 매장 상황에 따라 더 걸릴 수 있습니다.";
export const RECHECK_LATER = "영업 종료 후에는 다음 날 영업이 시작된 뒤에 다시 확인해 주세요. 다음 날이 휴무라면 다음 영업일에 확인해 주세요.";
export const RECHECK_HELP = "접수 후 약 30분 뒤에 홈페이지를 다시 방문해 주세요. " + RECHECK_LATER;
const CLOSED = "다음 날 영업이 시작된 뒤에 홈페이지를 다시 방문해 주세요. 다음 날이 휴무라면 다음 영업일에 확인해 주세요.";
const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const minutes = clock => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

// Use the same posted regular hours as the branch pages. Do not assert live
// opening or holiday status, which is not available from the website.
function schedule(branch, day) {
  const weekday = day.getUTCDay();
  if (branch === "gangbyeon") {
    const week = Math.ceil(day.getUTCDate() / 7);
    if (weekday === 0 || (weekday === 2 && (week === 2 || week === 4))) return [];
    const slots = branchSeo.gangbyeon.businessHours.weekdays.match(/\d{2}:\d{2}~\d{2}:\d{2}/g);
    const hours = slots?.[weekday === 6 ? 1 : 0];
    return hours ? [hours.split("~").map(minutes)] : null;
  }
  return branchSeo[branch]?.openingHoursSpecification
    ?.filter(slot => slot.dayOfWeek.includes(dayNames[weekday]))
    .map(slot => [minutes(slot.opens), minutes(slot.closes)]) ?? null;
}

// Called with server time on a confirmed receipt or a private pending GET.
// A returning visitor doesn't restart the 30-minute interval.
export function privateRecheckAdvice(branch, createdAt, now = Date.now()) {
  const korea = new Date(now + 9 * 3600000);
  const created = Date.parse(createdAt);
  if (!Number.isFinite(korea.getTime()) || !Number.isFinite(created) || created > now) return RECHECK_HELP;
  const slots = schedule(branch, korea);
  if (!slots) return RECHECK_HELP;
  const current = korea.getUTCHours() * 60 + korea.getUTCMinutes() + (now % 60000) / 60000;
  const holiday = "휴무일에는 다음 영업일에 확인해 주세요.";
  if (!slots.length || current >= slots.at(-1)[1]) return CLOSED;
  if (current < slots[0][0]) return "오늘 영업이 시작된 뒤에 홈페이지에서 다시 확인해 주세요. " + holiday;
  const index = slots.findIndex(([start, end]) => start <= current && current < end);
  if (index < 0) return "휴게시간이 끝난 뒤에 다시 확인해 주세요. " + holiday;
  const remaining = (created + 30 * 60000 - now) / 60000;
  if (current + Math.max(0, remaining) >= slots[index][1]) {
    if (index + 1 < slots.length) return "휴게시간이 끝난 뒤에 다시 확인해 주세요. " + holiday;
    return "마감이 가까워 답변이 늦어질 수 있습니다. 오늘 답변이 없으면 " + CLOSED;
  }
  if (remaining <= 0) return "답변을 기다려 주셔서 감사합니다. 접수 후 30분이 지났습니다. 잠시 후 같은 문의로 다시 확인해 주세요. " + RECHECK_LATER;
  return "접수 후 약 30분 뒤에 홈페이지를 다시 방문해 주세요. " + holiday;
}
