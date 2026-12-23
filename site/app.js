"use strict";

// The whole page lives here, so index.html and the local HTML file are thin shells
// that share this one file: change the dashboard here and both update.
const SHELL = `
<div class="viz-root">
  <header class="top">
    <div>
      <h1>YouTube 하이프 트래커</h1>
      <p class="meta" id="meta">데이터 불러오는 중…</p>
    </div>
    <a class="btn" id="configLink" target="_blank" rel="noopener" hidden>설정</a>
  </header>

  <nav class="views" id="views" aria-label="보기">
    <button data-v="hype">급상승</button>
    <button data-v="outlier">구독자 대비</button>
    <button data-v="watch">경쟁 채널</button>
    <button data-v="insight">분석</button>
    <button data-v="similar">비슷한 영상</button>
    <button data-v="download">다운로드</button>
    <button data-v="saved">보관함</button>
  </nav>

  <section class="card notice" id="autoInfo" hidden></section>
  <section class="card digest" id="digest" hidden></section>
  <section class="card notice" id="watchInfo" hidden></section>

  <section class="filters" id="filters" aria-label="필터">
    <div class="seg" id="formatSeg" role="tablist">
      <button data-v="long" class="on">롱폼</button>
      <button data-v="short">숏폼</button>
      <button data-v="all">전체</button>
    </div>
    <div class="row">
      <select id="region" aria-label="지역"></select>
      <select id="sort" aria-label="정렬">
        <option value="score">하이프 지수순</option>
        <option value="vphNow">현재 속도순 (시간당 조회수)</option>
        <option value="accel">가속도순</option>
        <option value="outlier">구독자 대비 조회수순</option>
        <option value="vsAvg">채널 평균 대비순</option>
        <option value="vsUsual">평소 대비순</option>
        <option value="views">조회수순</option>
        <option value="eng">참여율순</option>
        <option value="ageH">최신 업로드순</option>
      </select>
      <select id="lang" aria-label="언어">
        <option value="all">모든 언어</option>
        <option value="ko">한국어</option>
        <option value="en">영어</option>
        <option value="ja">일본어</option>
        <option value="etc">기타·미확인</option>
      </select>
      <select id="minEng" aria-label="최소 참여율">
        <option value="0">참여율 전체</option>
        <option value="0.3">참여율 0.3% 이상</option>
        <option value="0.5">참여율 0.5% 이상</option>
        <option value="1">참여율 1% 이상</option>
        <option value="2">참여율 2% 이상</option>
      </select>
      <input id="q" type="search" placeholder="제목·채널·태그 검색" aria-label="검색" />
    </div>
    <div class="chips" id="periods" aria-label="업로드 기간"></div>
    <p class="sub-line" id="oldInfo" role="status" hidden></p>
    <div class="chips" id="minViews" aria-label="최소 조회수"></div>
    <div class="chips" id="ai" aria-label="AI 사용 표기"></div>
    <div class="chips" id="chans" aria-label="채널"></div>
    <div class="chips" id="mults" aria-label="구독자 대비 배율"></div>
    <div class="chips" id="sizes" aria-label="채널 크기"></div>
    <div class="chips" id="signals" aria-label="신호"></div>
    <div class="chips" id="keywords" aria-label="키워드"></div>
    <div class="chips" id="cats" aria-label="카테고리"></div>
  </section>

  <section class="kpis" id="kpis"></section>

  <section class="card chart" id="chartCard">
    <h2 id="chartTitle"></h2>
    <div id="catChart"></div>
  </section>

  <section id="insight" hidden></section>
  <section id="saved" hidden></section>
  <section id="similar" hidden></section>
  <section id="download" hidden></section>

  <section id="listWrap">
    <ol class="list" id="list"></ol>
    <button class="btn more" id="more" hidden>더 보기</button>
    <p class="empty" id="empty" hidden>조건에 맞는 영상이 없습니다. 필터를 넓혀 보세요.</p>
  </section>

  <footer class="foot">
    <p><b>지표 설명</b> · <b>현재 속도</b>: 최근 6시간 동안 늘어난 조회수를 시간당으로 환산(수집 이력이 쌓이기 전에는 업로드 후 평균값) ·
      <b>가속도</b>: 직전 6시간 대비 최근 6시간 속도 배율 (1 이상이면 빨라지는 중) ·
      <b>구독자 대비</b>: 조회수 ÷ 채널 구독자 수 (높을수록 채널 체급을 넘어선 영상. 구독자 1천 명 미만 채널과 자동 생성 음원 채널(“- Topic”)은 배율이 부풀려져 전용 탭에서 제외) ·
      <b>채널 평균 대비</b>: 조회수 ÷ 그 채널의 영상당 평균 조회수 (높을수록 그 채널에서도 이례적인 영상, 영상 5개 미만 채널은 표시 안 함) ·
      <b>평소 대비</b>: 조회수 ÷ 그 채널의 올린 지 7일 넘은 최근 영상들의 중앙값 (경쟁 채널만) ·
      <b>하이프 지수</b>: 현재 속도 × √가속도 × 참여율 보정.</p>
    <p>언어는 제목의 문자를 먼저 보고, 알 수 없으면 업로더가 설정한 언어를 씁니다. 로마자로 쓴 다른 언어 제목은 영어로 잡힐 수 있습니다.</p>
    <p><b>AI 사용 표기</b>는 업로더가 제목·태그·설명에 AI로 만들었다고 직접 적은 영상입니다. YouTube의 "변경되었거나 합성된 콘텐츠" 체크 여부는 공식 API가 알려주지 않아, 체크만 하고 글로 적지 않은 영상은 "표기 없음"에 들어갑니다.</p>
    <p>숏폼 판별은 youtube.com/shorts 주소 확인 결과이며, 확인 전에는 “추정”으로 표시합니다. 데이터: YouTube Data API v3.</p>
  </footer>
</div>
<div class="tip" id="tip" role="tooltip" hidden></div>
`;
const DATA_URL = window.HYPE_DATA_URL || "data.json";

const PAGE = 40;
const S = Object.assign({
  format: "long", region: "KR", period: "168", sort: "score", q: "",
  cat: null, kw: null, signal: null,
  view: "hype", mult: 5, size: "all", minViews: 10000, minAll: 0,
  lang: "all", minEng: "0", chan: null, ai: "all",
}, JSON.parse(localStorage.getItem("hype-filters") || "{}"));
let DATA = null;
let shown = PAGE;

const $ = (id) => document.getElementById(id);

// Small DOM builder: text is always set with textContent, so titles can't inject HTML.
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

function fmt(n) {
  if (n == null) return "–";
  const a = Math.abs(n);
  if (a >= 1e8) return (n / 1e8).toFixed(a >= 1e9 ? 0 : 1) + "억";
  if (a >= 1e4) return (n / 1e4).toFixed(a >= 1e5 ? 0 : 1) + "만";
  return Math.round(n).toLocaleString("ko-KR");
}
function ago(hours) {
  if (hours < 1) return Math.max(1, Math.round(hours * 60)) + "분 전";
  if (hours < 48) return Math.round(hours) + "시간 전";
  return Math.round(hours / 24) + "일 전";
}
function dur(sec) {
  if (sec == null) return "";
  const m = Math.floor(sec / 60), s = sec % 60;
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}
const times = (n) => n == null ? "–" : "×" + (n >= 100 ? fmt(n) : n.toFixed(1));
const speed = (v) => v.vphNow ?? v.vphLife;
const catName = (id) => DATA.categories[id] || "기타";

function save() {
  localStorage.setItem("hype-filters", JSON.stringify(S));
}

// ------------------------------------------------------------------ filtering

const watched = (v) => DATA.watch.some((w) => w.id === v.chId);

function matchesLang(v) {
  if (S.lang === "all") return true;
  return S.lang === "etc" ? !["ko", "en", "ja"].includes(v.lang) : v.lang === S.lang;
}

const AI_FILTERS = { all: "전체", yes: "AI 사용 표기", no: "표기 없음" };
const matchesAi = (v, k) => k === "all" || (k === "yes") === !!v.ai;

function basePool() {
  // The population the signal thresholds are computed on. Watched channels ignore the region:
  // their uploads are tracked directly, whether or not they reach a regional chart.
  return DATA.videos.filter((v) =>
    (S.view === "watch" ? watched(v) : S.region === "all" || v.reg.includes(S.region)) &&
    matchesLang(v) && matchesAi(v, S.ai) && (+S.minEng === 0 || (!v.hidden && v.eng >= +S.minEng)) &&
    (S.format === "all" || (S.format === "short") === v.short) &&
    v.ageH <= +S.period);
}

// The ratio is noise for tiny channels and for YouTube's auto-generated "<artist> - Topic"
// music channels, whose listeners subscribe to the artist's own channel instead.
const MIN_SUBS = 1000;
const ratioOk = (v) => v.subs >= MIN_SUBS && !v.ch.endsWith(" - Topic");
const MULTS = [2, 5, 10, 50];
const MIN_VIEWS = [0, 10000, 50000, 100000, 500000, 1000000, 5000000];
const PERIODS = { 12: "12시간", 24: "24시간", 48: "2일", 72: "3일", 120: "5일", 168: "7일", 336: "14일", 720: "30일" };
const RECENT_HOURS = 168;  // data.json covers this much; older videos are in data-old.json
const SIZES = {
  all: { label: "전체", lo: MIN_SUBS, hi: Infinity },
  s: { label: "1천~1만", lo: 1e3, hi: 1e4 },
  m: { label: "1만~10만", lo: 1e4, hi: 1e5 },
  l: { label: "10만~100만", lo: 1e5, hi: 1e6 },
  xl: { label: "100만 이상", lo: 1e6, hi: Infinity },
};
const inSize = (v, k) => ratioOk(v) && v.subs >= SIZES[k].lo && v.subs < SIZES[k].hi;
// The ratio views start at 10,000 views (below that the ratio is noise), the others at no limit.
const usesRatio = () => S.view === "outlier" || S.view === "insight";
const minViews = () => usesRatio() ? S.minViews : S.minAll;
const eligible = (v) => inSize(v, S.size) && v.views >= S.minViews;
const isHit = (v) => v.outlier != null && v.outlier >= S.mult;

function percentile(arr, p) {
  if (!arr.length) return Infinity;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

const SIGNALS = {
  new: { label: "신규 급등", test: (v, t) => v.ageH <= 24 && speed(v) >= t.fast },
  accel: { label: "가속 중", test: (v) => v.accel != null && v.accel >= 1.3 },
  revival: { label: "역주행", test: (v) => v.ageH > 72 && v.accel != null && v.accel >= 1.5 },
  outlier: { label: "구독자 대비 대박", test: (v, t) => ratioOk(v) && v.outlier >= t.outlier },
};

function matchesText(v, q) {
  q = q.toLowerCase();
  return v.t.toLowerCase().includes(q) || v.ch.toLowerCase().includes(q) ||
    v.tags.some((t) => t.toLowerCase().includes(q));
}

function apply(pool, t, { skipCat = false } = {}) {
  return pool.filter((v) =>
    (skipCat || !S.cat || v.cat === S.cat) &&
    (!S.chan || v.chId === S.chan) &&
    (!S.kw || v.kw.includes(S.kw) || matchesText(v, S.kw)) &&
    (!S.q || matchesText(v, S.q)) &&
    (!S.signal || SIGNALS[S.signal].test(v, t)));
}

function sorted(list) {
  const key = S.sort;
  const val = key === "vphNow" ? speed : (v) => v[key];
  const asc = key === "ageH";
  return [...list].sort((a, b) => {
    const x = val(a), y = val(b);
    if (x == null && y == null) return b.score - a.score;
    if (x == null) return 1;
    if (y == null) return -1;
    return asc ? x - y : y - x;
  });
}

// ------------------------------------------------------------------ rendering

function chip(label, on, onclick, n) {
  return h("button", { class: "chip" + (on ? " on" : ""), onclick, "aria-pressed": String(on) },
    label, n != null ? h("span", { class: "n" }, n) : null);
}

function renderChips(pool, t) {
  const sig = $("signals");
  sig.replaceChildren(h("span", { class: "chip-label" }, "신호"),
    ...Object.entries(SIGNALS).filter(([k]) => S.view === "hype" || k !== "outlier").map(([k, s]) =>
      chip(s.label, S.signal === k, () => { S.signal = S.signal === k ? null : k; update(); },
        pool.filter((v) => s.test(v, t)).length)));

  const kws = S.view === "watch" ? [] : regionKeywords();
  $("keywords").replaceChildren(...(kws.length
    ? [h("span", { class: "chip-label" }, "키워드"),
      ...kws.map((k) => chip(k, S.kw === k, () => { S.kw = S.kw === k ? null : k; update(); }))]
    : []));

  const counts = {};
  for (const v of apply(pool, t, { skipCat: true })) counts[v.cat] = (counts[v.cat] || 0) + 1;
  const cats = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  $("cats").replaceChildren(h("span", { class: "chip-label" }, "카테고리"),
    chip("전체", !S.cat, () => { S.cat = null; update(); }),
    ...cats.map(([c, n]) => chip(catName(c), S.cat === c, () => { S.cat = S.cat === c ? null : c; update(); }, n)));
}

// Videos of the current view before the category/keyword/text filters.
function viewPool(raw) {
  if (usesRatio()) return raw.filter((v) => eligible(v) && isHit(v));
  return raw.filter((v) => v.views >= minViews());
}

// How many videos would be listed with these settings changed: the number on a chip.
function countWith(change, t) {
  const keep = { ...S };
  Object.assign(S, change);
  const pool = viewPool(basePool());
  const n = S.view === "insight" ? pool.length : apply(pool, t).length;
  Object.assign(S, keep);
  return n;
}

// The older videos are a big file, so it is only loaded once such a period is chosen.
let oldLoad = null;  // null: not asked, "loading", "done", "failed"
async function loadOld() {
  oldLoad = "loading";
  try {
    const res = await fetch(DATA_URL.replace("data.json", "data-old.json"), { cache: "no-store" });
    if (!res.ok) throw new Error(res.status);
    const have = new Set(DATA.videos.map((v) => v.id));
    DATA.videos.push(...(await res.json()).videos.filter((v) => !have.has(v.id)));
    oldLoad = "done";
  } catch (e) {
    oldLoad = "failed";
  }
  update();
}

function chipRow(id, label, options, t) {
  $(id).replaceChildren(...(options.length ? [h("span", { class: "chip-label" }, label)] : []),
    ...options.map(([text, change, on = Object.entries(change).every(([k, x]) => S[k] === x)]) =>
      chip(text, on,
        () => {
          Object.assign(S, change);
          if (change.period && oldLoad === "failed") oldLoad = null;  // choosing it again retries
          update();
        }, +(change.period ?? S.period) > RECENT_HOURS && oldLoad !== "done" ? null : countWith(change, t))));
}

function renderFilterChips(t) {
  chipRow("periods", "업로드", Object.entries(PERIODS).map(([k, label]) => [label + " 이내", { period: k }]), t);
  // One choice for every tab.
  chipRow("minViews", "조회수", MIN_VIEWS.map((m) =>
    [m ? fmt(m).replace(".0", "") + " 이상" : "제한 없음", { minViews: m, minAll: m }, minViews() === m]), t);
  chipRow("ai", "AI", Object.entries(AI_FILTERS).map(([k, label]) => [label, { ai: k }]), t);
  chipRow("mults", "배율", usesRatio() ? MULTS.map((m) => [`${m}배 이상`, { mult: m }]) : [], t);
  chipRow("sizes", "구독자", usesRatio() ? Object.entries(SIZES).map(([k, s]) => [s.label, { size: k }]) : [], t);
}

function regionKeywords() {
  return DATA.keywords.filter((k) => S.region === "all" || DATA.kwRegions[k].includes(S.region));
}

function renderChannelChips(raw) {
  const on = S.view === "watch";
  const known = DATA.watch.filter((w) => w.id);
  $("chans").replaceChildren(...(on && known.length ? [h("span", { class: "chip-label" }, "채널"),
    ...known.map((w) => chip(w.t, S.chan === w.id, () => { S.chan = S.chan === w.id ? null : w.id; update(); },
      raw.filter((v) => v.chId === w.id).length))] : []));
  const missing = DATA.watch.filter((w) => !w.id);
  const info = $("watchInfo");
  info.hidden = !on || (known.length > 0 && !missing.length);
  if (info.hidden) return;
  info.replaceChildren(
    ...(known.length ? [] : [h("h2", {}, "등록된 경쟁 채널이 없습니다"),
      h("p", {}, "config.json의 channels에 채널 주소나 @핸들을 넣으면 새 영상을 자동으로 추적하고, 그 채널의 평소보다 몇 배 나왔는지 보여줍니다."),
      h("pre", {}, '"channels": ["@채널핸들", "https://www.youtube.com/@다른채널"]')]),
    missing.length ? h("p", {}, "찾지 못했거나 아직 확인 전인 채널: " + missing.map((w) => w.t).join(", ")) : "",
    DATA.configUrl ? h("a", { class: "btn", href: DATA.configUrl, target: "_blank", rel: "noopener" }, "채널 설정 열기") : "");
}

function renderWatchKpis(list) {
  const best = list.filter((v) => v.vsUsual != null).sort((a, b) => b.vsUsual - a.vsUsual)[0];
  $("kpis").replaceChildren(
    kpi("새 영상", list.length + "개", `채널 ${new Set(list.map((v) => v.chId)).size}곳`),
    kpi("평소의 2배 이상", list.filter((v) => v.vsUsual >= 2).length + "개", "그 채널에서 유난히 잘 된 영상"),
    kpi("가장 크게 터진 영상", best ? times(best.vsUsual) : "–", best ? `${best.ch} · ${best.t}` : ""),
  );
}

function renderOutlierKpis(list) {
  const best = [...list].sort((a, b) => b.outlier - a.outlier)[0];
  const small = list.filter((v) => v.subs < 1e5);
  const both = list.filter((v) => v.vsAvg >= 5).length;
  const channels = new Set(list.map((v) => v.chId)).size;
  $("kpis").replaceChildren(
    kpi("조건에 맞는 영상", list.length.toLocaleString("ko-KR") + "개", `채널 ${channels.toLocaleString("ko-KR")}곳`),
    kpi("최고 배율", best ? times(best.outlier) : "–", best ? best.t : ""),
    kpi("구독자 10만 미만 채널", small.length + "개", "작은 채널에서도 통한 소재"),
    kpi("채널 평균도 5배 이상", both + "개", "그 채널에서도 이례적인 영상"),
  );
}

function kpi(l, v, s) {
  return h("div", { class: "kpi" }, h("div", { class: "l" }, l), h("div", { class: "v" }, v), h("div", { class: "s" }, s));
}

function renderKpis(list, t) {
  const byCat = {};
  for (const v of list) byCat[v.cat] = (byCat[v.cat] || 0) + speed(v);
  const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
  const fastest = [...list].sort((a, b) => speed(b) - speed(a))[0];
  const accel = list.filter((v) => SIGNALS.accel.test(v, t)).length;
  $("kpis").replaceChildren(
    kpi("영상 수", list.length.toLocaleString("ko-KR") + "개", "현재 필터 기준"),
    kpi("가장 뜨는 카테고리", top ? catName(top[0]) : "–", top ? `시간당 ${fmt(top[1])}회 합계` : ""),
    kpi("가속 중인 영상", accel + "개", "속도 1.3배 이상 빨라짐"),
    kpi("최고 현재 속도", fastest ? fmt(speed(fastest)) + "/시간" : "–", fastest ? fastest.t : ""),
  );
}

function renderCatChart(pool, t, raw) {
  const out = S.view === "outlier";
  $("chartTitle").replaceChildren(out ? "어떤 카테고리에서 잘 터지나 " : "어떤 카테고리가 뜨고 있나 ",
    h("span", { class: "sub" }, out
      ? `구독자 대비 ${S.mult}배 이상 영상 수 · 괄호는 같은 조건의 카테고리 영상 중 비율`
      : "현재 필터 기준, 카테고리별 시간당 조회수 합계"));
  const total = {};  // same filters without the multiple, for the hit rate
  if (out) for (const v of apply(raw.filter(eligible), t, { skipCat: true })) total[v.cat] = (total[v.cat] || 0) + 1;
  const weight = out ? () => 1 : speed;
  const lead = out ? (v) => v.outlier : speed;
  const rows = {};
  for (const v of apply(pool, t, { skipCat: true })) {
    const r = rows[v.cat] || (rows[v.cat] = { cat: v.cat, sum: 0, n: 0, top: v });
    r.sum += weight(v); r.n++;
    if (lead(v) > lead(r.top)) r.top = v;
  }
  const arr = Object.values(rows).sort((a, b) => b.sum - a.sum).slice(0, 10);
  const max = arr[0]?.sum || 1;
  $("catChart").replaceChildren(...(arr.length ? arr.map((r) => {
    const rate = out ? Math.round((r.n / total[r.cat]) * 100) : 0;
    const row = h("div", {
      class: "bar-row" + (S.cat === r.cat ? " on" : ""), role: "button", tabindex: "0",
      "aria-label": out ? `${catName(r.cat)} ${r.n}개, ${rate}%` : `${catName(r.cat)} 시간당 ${fmt(r.sum)}회, ${r.n}개 영상`,
      onclick: () => { S.cat = S.cat === r.cat ? null : r.cat; update(); },
      onkeydown: (e) => { if (e.key === "Enter") row.click(); },
    },
    h("div", { class: "bar-name" }, catName(r.cat)),
    h("div", { class: "bar-track" }, h("div", { class: "bar-fill", style: `width:${(r.sum / max) * 100}%` })),
    h("div", { class: "bar-val" }, out ? `${r.n}개 (${rate}%)` : fmt(r.sum) + "/시간"));
    tipOn(row, () => [h("b", {}, catName(r.cat)), h("br"),
      out ? `${total[r.cat]}개 중 ${r.n}개가 ${S.mult}배 이상` : `시간당 조회수 합계 ${fmt(r.sum)} · ${r.n}개 영상`,
      h("br"), `1위: ${r.top.t}`]);
    return row;
  }) : [h("p", { class: "empty" }, "표시할 데이터가 없습니다.")]));
}

function sparkline(v) {
  const pts = v.spark;
  const W = 150, H = 44, P = 4;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "spark");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `최근 조회수 추이, 현재 ${fmt(v.views)}회`);
  if (pts.length < 2) {
    const txt = document.createElementNS(svg.namespaceURI, "text");
    txt.setAttribute("x", W); txt.setAttribute("y", H / 2); txt.setAttribute("text-anchor", "end");
    txt.setAttribute("font-size", "11"); txt.setAttribute("fill", "currentColor");
    txt.textContent = "추이 수집 중";
    svg.append(txt);
    svg.style.color = "var(--text-secondary)";
    return svg;
  }
  const x0 = pts[0][0], x1 = pts[pts.length - 1][0] || 1;
  const ys = pts.map((p) => p[1]);
  const y0 = Math.min(...ys), y1 = Math.max(...ys) || 1;
  const X = (m) => P + ((m - x0) / ((x1 - x0) || 1)) * (W - 2 * P);
  const Y = (n) => H - P - ((n - y0) / ((y1 - y0) || 1)) * (H - 2 * P);
  const mk = (tag, attrs) => {
    const el = document.createElementNS(svg.namespaceURI, tag);
    for (const [k, val] of Object.entries(attrs)) el.setAttribute(k, val);
    return el;
  };
  svg.append(mk("line", { class: "base", x1: P, x2: W - P, y1: H - P, y2: H - P }));
  svg.append(mk("path", { d: pts.map((p, i) => (i ? "L" : "M") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1)).join(" ") }));
  const dot = mk("circle", { class: "dot", r: 4, cx: X(pts.at(-1)[0]), cy: Y(pts.at(-1)[1]) });
  svg.append(dot);
  svg.append(mk("rect", { class: "hit", x: 0, y: 0, width: W, height: H }));
  svg.addEventListener("pointermove", (e) => {
    const r = svg.getBoundingClientRect();
    const mx = x0 + ((e.clientX - r.left) / r.width * W - P) / (W - 2 * P) * (x1 - x0);
    const p = pts.reduce((a, b) => Math.abs(b[0] - mx) < Math.abs(a[0] - mx) ? b : a);
    dot.setAttribute("cx", X(p[0])); dot.setAttribute("cy", Y(p[1]));
    showTip(e, [p[0] === 0 ? "지금" : ago(-p[0] / 60), h("br"), h("b", {}, `조회수 ${p[1].toLocaleString("ko-KR")}회`)]);
  });
  svg.addEventListener("pointerleave", () => {
    dot.setAttribute("cx", X(pts.at(-1)[0])); dot.setAttribute("cy", Y(pts.at(-1)[1])); hideTip();
  });
  return svg;
}

function badges(v, t) {
  const out = [];
  for (const [k, s] of Object.entries(SIGNALS)) if (s.test(v, t)) out.push(h("span", { class: "badge hot" }, s.label));
  if (v.rank) out.push(h("span", { class: "badge" }, `인기 차트 ${v.rank}위`));
  out.push(h("span", { class: "badge" }, catName(v.cat)));
  for (const k of v.kw) out.push(h("span", { class: "badge" }, "#" + k));
  if (v.short) out.push(h("span", { class: "badge" }, v.shortSure ? "숏폼" : "숏폼(추정)"));
  if (v.ai) out.push(h("span", { class: "badge", title: v.ai }, "AI 사용 표기"));
  if (v.reg.length) out.push(h("span", { class: "badge" }, v.reg.join("·")));
  return out;
}

function videoUrl(v) {
  return (v.short ? "https://www.youtube.com/shorts/" : "https://www.youtube.com/watch?v=") + encodeURIComponent(v.id);
}

function thumb(v) {
  const img = h("img", { class: "thumb", loading: "lazy", alt: "", src: `https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/mqdefault.jpg` });
  img.addEventListener("error", () => img.removeAttribute("src"), { once: true });
  return h("a", { class: "thumb-link", href: videoUrl(v), target: "_blank", rel: "noopener", tabindex: "-1", "aria-hidden": "true" }, img);
}

function item(v, i, t) {
  const url = videoUrl(v);
  const stat = (l, val) => h("span", {}, l + " ", h("b", {}, val));
  return h("li", { class: "item" },
    h("div", { class: "rank" }, i + 1),
    thumb(v),
    h("div", { class: "body" },
      h("a", { class: "title", href: url, target: "_blank", rel: "noopener", title: v.t }, v.t),
      h("div", { class: "sub-line" },
        h("a", { class: "ch-link", href: "https://www.youtube.com/channel/" + encodeURIComponent(v.chId), target: "_blank", rel: "noopener" }, v.ch),
        ` · ${ago(v.ageH)} · ${dur(v.dur)}`,
        v.subs ? ` · 구독자 ${fmt(v.subs)}` : ""),
      h("div", { class: "badges" }, badges(v, t)),
      S.ai === "yes" ? h("div", { class: "sub-line" }, `표기 내용: “${v.ai}”`) : null,
      h("div", { class: "stats" },
        stat("조회수", fmt(v.views)),
        stat("현재 속도", fmt(speed(v)) + "/시간" + (v.vphNow == null ? "*" : "")),
        stat("가속도", v.accel == null ? "–" : "×" + v.accel.toFixed(2)),
        S.view !== "outlier" ? stat("구독자 대비", times(v.outlier)) : null,
        stat("채널 평균 대비", times(v.vsAvg)),
        v.vsUsual != null && S.view !== "watch" ? stat("평소 대비", times(v.vsUsual)) : null,
        stat("참여율", v.hidden ? "비공개" : v.eng.toFixed(1) + "%"),
        h("button", { class: "link", onclick: () => findSimilar(v) }, "비슷한 영상 찾기"),
        h("button", { class: "link", onclick: () => openDownload(v) }, "다운로드"))),
    h("div", { class: "spark-box" },
      saveButton(v),
      S.view === "watch" ? h("div", { class: "score" }, "평소 대비 ", h("b", {}, times(v.vsUsual)))
        : S.view === "outlier"
        ? h("div", { class: "score" }, "구독자 대비 ", h("b", {}, times(v.outlier)))
        : h("div", { class: "score" }, "하이프 ", h("b", {}, fmt(v.score))),
      sparkline(v)));
}

function renderList(list, t) {
  const rows = sorted(list);
  $("list").replaceChildren(...rows.slice(0, shown).map((v, i) => item(v, i, t)));
  $("more").hidden = rows.length <= shown;
  $("more").textContent = `더 보기 (${rows.length - shown}개 남음)`;
  $("empty").hidden = rows.length > 0;
}

function update(resetPaging = true) {
  if (resetPaging) shown = PAGE;
  save();
  for (const b of $("formatSeg").children) b.classList.toggle("on", b.dataset.v === S.format);
  for (const b of $("views").children) {
    b.classList.toggle("on", b.dataset.v === S.view);
    b.setAttribute("aria-pressed", String(b.dataset.v === S.view));
  }
  const saved = S.view === "saved", insight = S.view === "insight", watch = S.view === "watch";
  const similar = S.view === "similar", download = S.view === "download";
  $("filters").hidden = $("kpis").hidden = saved || similar || download;
  $("chartCard").hidden = $("listWrap").hidden = saved || insight || similar || download;
  if (watch) $("chartCard").hidden = true;
  if (insight) $("kpis").hidden = true;
  $("saved").hidden = !saved;
  $("insight").hidden = !insight;
  $("similar").hidden = !similar;
  $("download").hidden = !download;
  if (similar || download) {
    $("watchInfo").hidden = true;
    renderDigest();
    renderSavedCount();
    return similar ? renderSimilar() : renderDownload();
  }
  $("region").hidden = watch;
  $("sort").hidden = $("q").hidden = insight;
  $("sort").querySelector("[value=vsUsual]").hidden = !watch;
  $("sort").value = S.sort;
  const needOld = +S.period > RECENT_HOURS && !saved;
  if (needOld && !oldLoad) loadOld();
  $("oldInfo").hidden = !needOld || oldLoad === "done";
  $("oldInfo").textContent = oldLoad === "failed"
    ? "7일 지난 영상을 불러오지 못했습니다. 지금은 최근 7일 영상만 보입니다. 기간을 다시 누르면 재시도합니다."
    : "7일 지난 영상을 불러오는 중입니다…";
  renderDigest();
  renderSavedCount();
  if (S.kw && !regionKeywords().includes(S.kw)) S.kw = null;
  const raw = basePool();
  const t = {
    fast: percentile(raw.map(speed), 0.8),
    // Shorts and long videos have very different ratios, so "대박" is the top 10% of the pool.
    outlier: Math.max(2, percentile(raw.filter(ratioOk).map((v) => v.outlier), 0.9)),
  };
  const pool = viewPool(raw);
  const list = apply(pool, t);
  renderFilterChips(t);
  renderChannelChips(pool);
  if (saved) return renderSaved();
  if (insight) {
    for (const id of ["signals", "keywords", "cats"]) $(id).replaceChildren();
    return renderInsight(raw);
  }
  renderChips(pool, t);
  if (S.view === "outlier") renderOutlierKpis(list); else if (watch) renderWatchKpis(list); else renderKpis(list, t);
  renderCatChart(pool, t, raw);
  renderList(list, t);
}

function setView(view, extra = {}) {
  const sort = { outlier: "outlier", watch: "vsUsual" }[view] || "score";
  Object.assign(S, { view, sort, cat: null, kw: null, signal: null, chan: null, q: "" }, extra);
  // Title patterns only make sense within one language.
  if (view === "insight" && S.lang === "all") S.lang = DATA.regions.find((r) => r.code === S.region)?.lang || "all";
  $("q").value = S.q; $("region").value = S.region; $("lang").value = S.lang;
  update();
}

// ------------------------------------------------------------------ daily picks

function renderDigest() {
  const d = DATA.digest, box = $("digest");
  box.hidden = S.view !== "hype" || !d?.items?.length;
  if (box.hidden) return;
  box.replaceChildren(
    h("h2", {}, "오늘의 추천 ", h("span", { class: "sub" }, `${d.day} 아침 기준, 새로 터진 영상`)),
    h("ol", {}, d.items.map((p) => h("li", {},
      h("a", { class: "title", href: videoUrl(p), target: "_blank", rel: "noopener" }, p.t),
      h("div", { class: "sub-line" }, `${p.ch} · 조회수 ${fmt(p.views)} · ${p.why}`)))));
}

// ------------------------------------------------------------------ saved ideas (this browser only)

const SAVED_KEY = "hype-saved";
const USES = ["미분류", "소재 참고", "제목 참고", "썸네일 참고", "형식 참고"];
let savedList = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]");

function storeSaved() {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(savedList));
  } catch (e) {
    alert("보관함에 저장하지 못했습니다. 브라우저 저장 공간이나 설정을 확인해 주세요.");
  }
}

// Other tabs may have changed the list: re-read it before every edit so nothing is lost.
function editSaved(fn) {
  savedList = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]");
  fn();
  storeSaved();
  renderSavedCount();
}

function renderSavedCount() {
  $("views").querySelector("[data-v=saved]").textContent = "보관함" + (savedList.length ? ` ${savedList.length}` : "");
}

function saveButton(v) {
  const btn = h("button", { class: "save" });
  const paint = () => {
    const on = savedList.some((s) => s.id === v.id);
    btn.textContent = on ? "저장됨" : "저장";
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", String(on));
  };
  btn.onclick = () => {
    const old = savedList.find((s) => s.id === v.id);
    if (old?.memo && !confirm("메모가 있는 영상입니다. 보관함에서 뺄까요?")) return;
    editSaved(() => {
      if (old) savedList = savedList.filter((s) => s.id !== v.id);
      else savedList.unshift({
        id: v.id, t: v.t, ch: v.ch, short: v.short, at: Date.now(), use: USES[0], memo: "",
        stats: { views: v.views, subs: v.subs, outlier: v.outlier, eng: v.hidden ? null : v.eng },
      });
    });
    paint();
  };
  paint();
  return btn;
}

function renderSaved() {
  // YouTube's API policy: statistics may not be kept for more than 30 days without a refresh.
  const old = (s) => s.stats && Date.now() - s.at > 30 * 864e5;
  if (savedList.some(old)) editSaved(() => savedList.forEach((s) => { if (old(s)) s.stats = null; }));
  const edit = (id, patch) => editSaved(() => Object.assign(savedList.find((s) => s.id === id) || {}, patch));
  $("saved").replaceChildren(
    h("div", { class: "saved-head" },
      h("p", { class: "sub-line" }, "이 브라우저에만 저장됩니다. 다른 기기와는 연동되지 않으니 중요한 목록은 파일로 내려받아 두세요."),
      savedList.length ? h("button", { class: "btn", onclick: exportSaved }, "엑셀용 CSV 내려받기") : null),
    savedList.length ? h("ol", { class: "list" }, savedList.map((s) => h("li", { class: "item saved-item" },
      thumb(s),
      h("div", { class: "body" },
        h("a", { class: "title", href: videoUrl(s), target: "_blank", rel: "noopener" }, s.t),
        h("div", { class: "sub-line" }, `${s.ch} · ${new Date(s.at).toLocaleDateString("ko-KR")} 저장`,
          s.stats ? ` · 저장 당시 조회수 ${fmt(s.stats.views)} · 구독자 대비 ${times(s.stats.outlier)}` : ""),
        h("div", { class: "memo-row" },
          h("select", { "aria-label": "용도", onchange: (e) => edit(s.id, { use: e.target.value }) },
            USES.map((u) => h("option", { value: u, selected: u === s.use }, u))),
          memoInput(s, edit),
          h("button", { class: "btn", onclick: () => {
            if (s.memo && !confirm("메모까지 함께 지워집니다. 뺄까요?")) return;
            editSaved(() => { savedList = savedList.filter((x) => x.id !== s.id); });
            renderSaved();
          } }, "빼기"))))))
      : h("p", { class: "empty" }, "아직 저장한 영상이 없습니다. 목록에서 “저장”을 누르면 여기에 모입니다."));
}

function memoInput(s, edit) {
  const el = h("input", { type: "text", class: "memo", maxlength: "500", placeholder: "메모 (예: 첫 3초 질문으로 시작)", "aria-label": "메모",
    oninput: (e) => { s.memo = e.target.value; edit(s.id, { memo: e.target.value }); } });
  el.value = s.memo;
  return el;
}

function exportSaved() {
  // A leading = + - @ would be run as a formula by Excel.
  const cell = (x) => `"${String(x ?? "").replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
  const rows = [["저장일", "용도", "메모", "제목", "채널", "형식", "저장 당시 조회수", "구독자", "구독자 대비", "참여율(%)", "주소"],
    ...savedList.map((s) => [new Date(s.at).toLocaleDateString("sv-SE"), s.use, s.memo, s.t, s.ch, s.short ? "숏폼" : "롱폼",
      s.stats?.views, s.stats?.subs, s.stats?.outlier, s.stats?.eng, videoUrl(s)])];
  const url = URL.createObjectURL(new Blob(["\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  h("a", { href: url, download: `보관함_${new Date().toLocaleDateString("sv-SE")}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ------------------------------------------------------------------ analysis

const PATTERNS = [
  ["숫자가 들어감", /\d/],
  ["질문형 (물음표)", /[?？]/],
  ["이유·왜", /이유|왜\s|\bwhy\b|\breason/i],
  ["순위 (TOP, 랭킹)", /top\s?\d+|랭킹|순위|\branking/i],
  ["방법·꿀팁", /방법|꿀팁|하는\s?법|활용법|\bhow to\b|\btips?\b|\bhacks?\b/i],
  ["결말·최후·반전", /결말|최후|반전|정체|\bending\b|\btwist\b/i],
  ["최초·역대급·레전드", /최초|역대|레전드|\bfirst\b|\bever\b|\blegend/i],
  ["비교·대결 (vs)", /\bvs\b|대결|비교/i],
  ["따옴표 인용", /["“”'‘’「『].{2,}["“”'‘’」』]/],
  ["웃음 (ㅋㅋ, 😂)", /ㅋㅋ|ㅎㅎ|😂|🤣|\blol\b/i],
  ["말줄임·여운 (…)", /\.{2,}|…/],
  ["이모지", /\p{Extended_Pictographic}/u],
  ["짧은 제목 (20자 이하)", (t) => [...t].length <= 20],
];
const STOP = new Set(("the and for you with this that from are was her his she him they what when how why who not but your have has just into out all " +
  "is in to of on my it me we be do at so if no up an as by or go shorts short video official new feat ft 쇼츠 영상 하는 있는 없는 한다 하면 그리고 이제 진짜 너무 정말 바로 다시 위한 대한 되는 했다 합니다 있다 이런 그런 어떤 모든").split(" "));
const bare = (t) => t.replace(/#\S+/g, " ").replace(/\s+/g, " ").trim();

function renderInsight(raw) {
  const pool = raw.filter(eligible);
  const base = pool.filter(isHit).length / (pool.length || 1);
  const pct = (x) => Math.round(x * 100) + "%";

  const rows = PATTERNS.map(([label, p]) => {
    const all = pool.filter((v) => typeof p === "function" ? p(bare(v.t)) : p.test(bare(v.t)));
    const hits = all.filter(isHit).sort((a, b) => b.outlier - a.outlier);
    return { label, n: all.length, hits, rate: hits.length / (all.length || 1) };
  }).filter((r) => r.n >= 10).sort((a, b) => b.rate - a.rate);
  const max = Math.max(base, ...rows.map((r) => r.rate)) || 1;

  // Count each word once per channel, so one prolific channel cannot make a word look popular.
  const words = new Map();
  for (const v of pool) {
    for (const w of new Set(bare(v.t).toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [])) {
      if (STOP.has(w) || /^\d+$/.test(w)) continue;
      const e = words.get(w) || words.set(w, { all: new Set(), hit: new Set() }).get(w);
      e.all.add(v.chId);
      if (isHit(v)) e.hit.add(v.chId);
    }
  }
  const top = [...words].filter(([, e]) => e.hit.size >= 3 && e.hit.size / e.all.size > base)
    .sort((a, b) => b[1].hit.size - a[1].hit.size || b[1].hit.size / b[1].all.size - a[1].hit.size / a[1].all.size).slice(0, 24);

  $("insight").replaceChildren(
    h("section", { class: "card chart" },
      h("h2", {}, "잘 터진 제목의 형식 ", h("span", { class: "sub" },
        `그 형식의 영상 중 구독자 대비 ${S.mult}배 이상이 된 비율 · 전체 평균 ${pct(base)} (${pool.length}개 기준)`)),
      rows.length ? rows.map((r) => h("div", { class: "pattern" },
        h("div", { class: "bar-row static" },
          h("div", { class: "bar-name" }, r.label),
          h("div", { class: "bar-track" }, h("div", { class: "bar-fill" + (r.rate > base ? "" : " low"), style: `width:${(r.rate / max) * 100}%` })),
          h("div", { class: "bar-val" }, `${pct(r.rate)} (${r.hits.length}/${r.n})`)),
        r.hits[0] ? h("a", { class: "example", href: videoUrl(r.hits[0]), target: "_blank", rel: "noopener" }, "예: " + r.hits[0].t) : null))
        : h("p", { class: "empty" }, "비교할 영상이 부족합니다. 지역이나 기간을 넓혀 보세요."),
      h("p", { class: "sub-line" }, "함께 나타난 경향일 뿐, 그 형식 때문에 터졌다는 뜻은 아닙니다. 영상 수가 적은 항목은 참고만 하세요.")),
    h("section", { class: "card chart" },
      h("h2", {}, "잘 터진 제목에 자주 나온 단어 ", h("span", { class: "sub" }, "숫자는 잘 터진 채널 수 / 그 단어를 쓴 채널 수 · 누르면 영상 보기")),
      top.length ? h("div", { class: "chips" }, top.map(([w, e]) =>
        chip(w, false, () => setView("outlier", { q: w }), `${e.hit.size}/${e.all.size}`)))
        : h("p", { class: "empty" }, "채널 3곳 이상에서 겹친 단어가 없습니다.")),
    keywordReport());
}

function keywordReport() {
  const rows = DATA.keywords.flatMap((k) => DATA.kwRegions[k].map((code) => {
    const lang = DATA.regions.find((r) => r.code === code)?.lang;
    const all = DATA.videos.filter((v) => v.ageH <= RECENT_HOURS && v.kw.includes(k) && v.reg.includes(code));
    const own = all.filter((v) => v.lang === lang);
    const hits = own.filter((v) => ratioOk(v) && v.views >= 10000 && v.outlier >= 5);
    const eng = own.filter((v) => !v.hidden).map((v) => v.eng);
    return { k, code, n: all.length, own: own.length, hits: hits.length, rate: hits.length / (all.length || 1),
      eng: eng.length ? percentile(eng, 0.5) : null };
  })).sort((a, b) => b.rate - a.rate);
  const verdict = (r) => r.n < 20 ? "자료 부족" : r.own / r.n < 0.5 ? "외국어 많음" : r.rate >= 0.15 ? "좋음" : r.rate >= 0.05 ? "보통" : "약함";
  return h("section", { class: "card chart" },
    h("h2", {}, "키워드 성적표 ", h("span", { class: "sub" }, "최근 7일에 찾은 영상 전체 기준 (위 필터와 무관) · 키워드를 누르면 영상 보기")),
    rows.length ? h("div", { class: "table-wrap" }, h("table", {},
      h("thead", {}, h("tr", {}, ["키워드", "평가", "5배 이상", "지역", "찾은 영상", "현지 언어", "중간 참여율"].map((x) => h("th", { scope: "col" }, x)))),
      h("tbody", {}, rows.map((r) => h("tr", {},
        h("td", {}, h("button", { class: "link", onclick: () =>
          setView("outlier", { kw: r.k, region: r.code, format: "all", lang: "all", ai: "all", minEng: "0", period: "168", size: "all", minViews: 10000, mult: 5 }) }, r.k)),
        h("td", {}, verdict(r)), h("td", {}, `${r.hits} (${pct100(r.rate)})`),
        h("td", {}, r.code), h("td", {}, r.n), h("td", {}, r.n ? pct100(r.own / r.n) : "–"),
        h("td", {}, r.eng == null ? "–" : r.eng.toFixed(1) + "%"))))))
      : h("p", { class: "empty" }, "등록된 키워드가 없습니다."),
    h("p", { class: "sub-line" }, "“5배 이상”은 현지 언어 영상 중 구독자 1천 명 이상 채널, 조회수 1만 회 이상만 셉니다. 15% 이상이면 좋음, 5% 이상이면 보통입니다."));
}
const pct100 = (x) => Math.round(x * 100) + "%";

// ------------------------------------------------------------------ similar videos (search by address)

// This page is public and holds no API key of its own, so the search uses a key the user
// pastes once. It stays in this browser's localStorage and is sent only to googleapis.com.
const KEY_STORE = "hype-yt-key";
const ytKey = () => localStorage.getItem(KEY_STORE) || "";
const WITHIN = [["", "전체 기간"], ["365", "최근 1년"], ["30", "최근 30일"], ["7", "최근 7일"]];
const SIM_SORTS = [
  ["rel", "관련도순", (a, b) => a.rel - b.rel],
  ["views", "조회수순", (a, b) => b.views - a.views],
  ["outlier", "구독자 대비순", (a, b) => (b.outlier ?? -1) - (a.outlier ?? -1)],
  ["vph", "시간당 조회수순", (a, b) => b.vph - a.vph],
  ["new", "최신순", (a, b) => a.ageH - b.ageH],
];
const SIM = { text: "", id: null, src: null, q: "", within: "", sort: "rel", busy: false, error: "", results: null, keyOpen: false };

function videoId(text) {
  text = text.trim();
  if (/^[\w-]{11}$/.test(text)) return text;
  let u;
  try { u = new URL(/^https?:/i.test(text) ? text : "https://" + text); } catch (e) { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  let id = null;
  if (host === "youtu.be") id = u.pathname.split("/")[1];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/)?.[1] || u.searchParams.get("v");
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

function apiError(status, body) {
  const e = body.error || {}, reason = e.errors?.[0]?.reason || "", msg = e.message || "";
  if (reason === "quotaExceeded" || reason === "dailyLimitExceeded") return "오늘 API 할당량을 다 썼습니다. 한국 시간 오후 4~5시쯤 다시 채워집니다.";
  if (/API key not valid/i.test(msg)) return "API 키가 올바르지 않습니다. 키를 다시 확인해 주세요.";
  if (/referer|referrer|are blocked/i.test(msg)) return "이 API 키는 이 주소에서 쓸 수 없게 제한되어 있습니다. Google Cloud의 키 제한 설정을 확인해 주세요.";
  if (reason === "accessNotConfigured" || /has not been used|is disabled/i.test(msg)) return "이 키의 프로젝트에서 YouTube Data API v3가 켜져 있지 않습니다.";
  return `YouTube API 오류 (${status}): ${msg || "알 수 없는 오류"}`;
}

async function yt(path, params) {
  const url = new URL("https://www.googleapis.com/youtube/v3/" + path);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== "") url.searchParams.set(k, v);
  url.searchParams.set("key", ytKey());
  let res;
  try {
    res = await fetch(url);
  } catch (e) {
    throw new Error("YouTube에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(apiError(res.status, body));
  return body;
}

async function channelSubs(ids) {
  const res = await yt("channels", { part: "statistics", id: [...new Set(ids)].join(","), maxResults: 50 });
  return new Map((res.items || []).filter((c) => !c.statistics.hiddenSubscriberCount)
    .map((c) => [c.id, +c.statistics.subscriberCount]));
}

function isoSeconds(d) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(d || "");
  return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : null;
}

// Same field names as the tracked videos, so thumb(), saveButton() and the formatters work on it.
// There is no snapshot history for these, so the speed is the average since upload.
function simVideo(it, subs) {
  const sn = it.snippet, st = it.statistics || {};
  const views = +st.viewCount || 0;
  const ageH = Math.max(0.1, (Date.now() - new Date(sn.publishedAt)) / 36e5);
  const hidden = st.likeCount == null;
  const sub = subs.get(sn.channelId) || 0;
  return {
    id: it.id, t: sn.title, ch: sn.channelTitle, chId: sn.channelId, cat: sn.categoryId, tags: sn.tags || [],
    lang: (sn.defaultAudioLanguage || sn.defaultLanguage || "").slice(0, 2),
    dur: isoSeconds(it.contentDetails?.duration), short: false, ageH, views, hidden, subs: sub,
    eng: hidden || !views ? null : (+st.likeCount + 2 * (+st.commentCount || 0)) / views * 100,
    outlier: sub >= MIN_SUBS ? views / sub : null, vph: views / ageH,
  };
}

// The words of the title are the search: YouTube's API no longer has a "related videos" query.
function queryFrom(v) {
  const words = [];
  for (const w of bare(v.t).match(/[\p{L}\p{N}]+/gu) || []) {
    const low = w.toLowerCase();
    if (STOP.has(low) || (low.length < 2 && !/\d/.test(low)) || words.some((x) => x.toLowerCase() === low)) continue;
    words.push(w);
  }
  return (words.length ? words.slice(0, 8) : v.tags.slice(0, 4)).join(" ");
}

async function simRun(fn) {
  Object.assign(SIM, { busy: true, error: "" });
  renderSimilar();
  try {
    await fn();
  } catch (e) {
    SIM.error = e.message;
  }
  SIM.busy = false;
  renderSimilar();
}

async function simFetch() {
  const after = SIM.within ? new Date(Date.now() - SIM.within * 864e5).toISOString() : null;
  const found = await yt("search", { part: "id", type: "video", maxResults: 50, q: SIM.q,
    publishedAfter: after, relevanceLanguage: SIM.src.lang });
  const ids = (found.items || []).map((i) => i.id.videoId).filter((id) => id && id !== SIM.src.id);
  if (!ids.length) { SIM.results = []; return; }
  const res = await yt("videos", { part: "snippet,statistics,contentDetails", id: ids.join(",") });
  const subs = await channelSubs(res.items.map((i) => i.snippet.channelId));
  SIM.results = res.items.map((i) => ({ ...simVideo(i, subs), rel: ids.indexOf(i.id) }));
}

function simLookup() {
  const id = videoId(SIM.text);
  Object.assign(SIM, { id, src: null, results: null, q: "",
    error: id ? "" : "유튜브 영상 주소를 알아보지 못했습니다. 영상 주소를 통째로 붙여 넣어 주세요." });
  if (!id || !ytKey()) return renderSimilar();
  return simRun(async () => {
    const res = await yt("videos", { part: "snippet,statistics,contentDetails", id });
    if (!res.items?.length) throw new Error("영상을 찾지 못했습니다. 비공개이거나 삭제된 영상일 수 있습니다.");
    SIM.src = simVideo(res.items[0], await channelSubs([res.items[0].snippet.channelId]));
    SIM.q = queryFrom(SIM.src);
    if (!SIM.q) throw new Error("제목에서 검색어를 뽑지 못했습니다. 아래에 검색어를 직접 넣어 주세요.");
    await simFetch();
  });
}

function findSimilar(v) {
  SIM.text = videoUrl(v);
  setView("similar");
  scrollTo(0, 0);
  simLookup();
}

const lensUrl = (img) => "https://lens.google.com/uploadbyurl?url=" + encodeURIComponent(img);

function simSource() {
  const base = `https://i.ytimg.com/vi/${encodeURIComponent(SIM.id)}/`;
  const lens = h("a", { class: "btn", href: lensUrl(base + "hqdefault.jpg"), target: "_blank", rel: "noopener" },
    "구글 렌즈로 썸네일이 비슷한 영상 찾기");
  // The large thumbnail does not exist for every video; a missing one comes back as a 120px placeholder.
  const img = h("img", { class: "thumb big", alt: "", src: base + "hq720.jpg" });
  const small = () => { img.src = base + "hqdefault.jpg"; };
  img.addEventListener("error", small, { once: true });
  img.addEventListener("load", () => {
    if (img.naturalWidth <= 120) small(); else if (img.src.endsWith("hq720.jpg")) lens.href = lensUrl(img.src);
  }, { once: true });
  const v = SIM.src;
  return h("section", { class: "card sim-src" },
    h("a", { href: "https://www.youtube.com/watch?v=" + encodeURIComponent(SIM.id), target: "_blank", rel: "noopener" }, img),
    h("div", { class: "sim-body" },
      v ? [h("a", { class: "title", href: videoUrl(v), target: "_blank", rel: "noopener" }, v.t),
        h("div", { class: "sub-line" }, `${v.ch} · ${ago(v.ageH)} · ${dur(v.dur)}`, v.subs ? ` · 구독자 ${fmt(v.subs)}` : ""),
        h("div", { class: "stats" },
          h("span", {}, "조회수 ", h("b", {}, fmt(v.views))),
          h("span", {}, "구독자 대비 ", h("b", {}, times(v.outlier))),
          h("span", {}, "참여율 ", h("b", {}, v.eng == null ? "비공개" : v.eng.toFixed(1) + "%")))]
        : h("p", { class: "sub-line" }, SIM.busy ? "영상 정보를 불러오는 중입니다…" : "찾을 영상의 썸네일입니다."),
      h("p", { class: "sub-line" }, "구글 렌즈는 썸네일 그림이 비슷한 것을 새 탭에서 찾아 줍니다. API 키 없이도 됩니다."),
      lens));
}

function simKeyBox() {
  if (ytKey() && !SIM.keyOpen) {
    return h("p", { class: "sub-line sim-key" }, "API 키가 이 브라우저에 저장되어 있습니다 · ",
      h("button", { class: "link", onclick: () => { SIM.keyOpen = true; renderSimilar(); } }, "바꾸기"), " · ",
      h("button", { class: "link", onclick: () => {
        if (!confirm("저장한 API 키를 이 브라우저에서 지울까요?")) return;
        localStorage.removeItem(KEY_STORE);
        renderSimilar();
      } }, "지우기"));
  }
  const input = h("input", { class: "field", type: "password", autocomplete: "off", placeholder: "YouTube Data API 키", "aria-label": "YouTube Data API 키" });
  return h("section", { class: "card notice" },
    h("h2", {}, "유튜브 전체에서 찾으려면 API 키가 필요합니다"),
    h("p", {}, "Google Cloud 콘솔 → “API 및 서비스” → “사용자 인증 정보”에서 YouTube Data API v3용 API 키를 만들어 붙여 넣으세요. 수집에 쓰는 키와 같은 프로젝트의 키를 써도 됩니다."),
    h("p", {}, "키는 이 브라우저에만 저장되고 YouTube(googleapis.com)로만 보냅니다. 검색 한 번에 약 100유닛을 쓰며, 하루 무료 한도 10,000유닛을 수집기와 나눠 씁니다."),
    h("form", { class: "sim-form", onsubmit: (e) => {
      e.preventDefault();
      const key = input.value.trim();
      if (!key) return;
      try {
        localStorage.setItem(KEY_STORE, key);
      } catch (err) {
        return alert("키를 저장하지 못했습니다. 브라우저 저장 공간이나 설정을 확인해 주세요.");
      }
      SIM.keyOpen = false;
      if (SIM.id && !SIM.src) simLookup(); else renderSimilar();
    } },
    input, h("button", { class: "btn primary" }, "키 저장"),
    SIM.keyOpen ? h("button", { class: "btn", type: "button", onclick: () => { SIM.keyOpen = false; renderSimilar(); } }, "취소") : null));
}

function simItem(v, i) {
  const stat = (l, val) => h("span", {}, l + " ", h("b", {}, val));
  return h("li", { class: "item" },
    h("div", { class: "rank" }, i + 1),
    thumb(v),
    h("div", { class: "body" },
      h("a", { class: "title", href: videoUrl(v), target: "_blank", rel: "noopener", title: v.t }, v.t),
      h("div", { class: "sub-line" },
        h("a", { class: "ch-link", href: "https://www.youtube.com/channel/" + encodeURIComponent(v.chId), target: "_blank", rel: "noopener" }, v.ch),
        ` · ${ago(v.ageH)} · ${dur(v.dur)}`, v.subs ? ` · 구독자 ${fmt(v.subs)}` : ""),
      h("div", { class: "badges" },
        v.chId === SIM.src.chId ? h("span", { class: "badge hot" }, "같은 채널") : null,
        DATA.videos.some((x) => x.id === v.id) ? h("span", { class: "badge" }, "추적 중") : null,
        h("span", { class: "badge" }, catName(v.cat)),
        v.dur != null && v.dur <= 60 ? h("span", { class: "badge" }, "숏폼(추정)") : null),
      h("div", { class: "stats" },
        stat("조회수", fmt(v.views)),
        stat("평균 속도", fmt(v.vph) + "/시간"),
        stat("구독자 대비", times(v.outlier)),
        stat("참여율", v.eng == null ? "비공개" : v.eng.toFixed(1) + "%"),
        h("button", { class: "link", onclick: () => findSimilar(v) }, "이 영상으로 다시 찾기"),
        h("button", { class: "link", onclick: () => openDownload(v) }, "다운로드"))),
    h("div", { class: "spark-box" },
      saveButton(v),
      h("div", { class: "score" }, "구독자 대비 ", h("b", {}, times(v.outlier)))));
}

function renderSimilar() {
  const urlIn = h("input", { class: "field", type: "text", inputmode: "url", placeholder: "유튜브 영상 주소 붙여넣기 (예: https://www.youtube.com/watch?v=…)",
    "aria-label": "유튜브 영상 주소", oninput: (e) => { SIM.text = e.target.value; } });
  urlIn.value = SIM.text;
  const parts = [
    h("form", { class: "sim-form", onsubmit: (e) => { e.preventDefault(); if (!SIM.busy) simLookup(); } },
      urlIn, h("button", { class: "btn primary", disabled: SIM.busy }, SIM.busy ? "찾는 중…" : "비슷한 영상 찾기")),
    SIM.error ? h("p", { class: "sim-error", role: "alert" }, SIM.error) : null,
    SIM.id ? simSource() : h("p", { class: "sub-line sim-key" }, "영상 주소를 넣으면 제목이 비슷한 영상을 유튜브 전체에서 찾고, 썸네일이 비슷한 영상은 구글 렌즈로 찾을 수 있습니다."),
    simKeyBox(),
  ];
  if (SIM.src) {
    const qIn = h("input", { class: "field", type: "text", "aria-label": "검색어", oninput: (e) => { SIM.q = e.target.value; } });
    qIn.value = SIM.q;
    parts.push(h("form", { class: "sim-form", onsubmit: (e) => {
      e.preventDefault();
      SIM.q = SIM.q.trim();
      if (SIM.q && !SIM.busy) simRun(simFetch);
    } },
    h("span", { class: "chip-label" }, "검색어"), qIn,
    h("select", { "aria-label": "업로드 기간", onchange: (e) => { SIM.within = e.target.value; } },
      WITHIN.map(([k, label]) => h("option", { value: k, selected: k === SIM.within }, label))),
    h("button", { class: "btn", disabled: SIM.busy }, "다시 검색 (약 100유닛)")));
  }
  if (SIM.results) {
    const rows = [...SIM.results].sort(SIM_SORTS.find((s) => s[0] === SIM.sort)[2]);
    parts.push(
      h("div", { class: "chips sim-sort" }, h("span", { class: "chip-label" }, `비슷한 영상 ${rows.length}개`),
        SIM_SORTS.map(([k, label]) => chip(label, SIM.sort === k, () => { SIM.sort = k; renderSimilar(); }))),
      rows.length ? h("ol", { class: "list" }, rows.map(simItem))
        : h("p", { class: "empty" }, "비슷한 영상을 찾지 못했습니다. 검색어를 줄이거나 기간을 넓혀 보세요."));
  }
  $("similar").replaceChildren(...parts.filter(Boolean));
}

// ------------------------------------------------------------------ download (needs downloader/server.py)

// A web page cannot save these videos by itself: the program on this PC serves this page and does the work.
const DL_ORIGIN = "http://127.0.0.1:8777";
const DL_QUALITY = [["1080", "1080p까지"], ["best", "최고 화질"], ["720", "720p까지"], ["audio", "소리만"]];
const DL_STATE = { queued: "대기 중", running: "받는 중", merging: "마무리 중", done: "완료", failed: "실패", cancelled: "취소됨" };
const DL = { text: "", quality: "1080", error: "", timer: null };

async function dlApi(path, body) {
  let res;
  try {
    res = await fetch("/api/" + path, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) {
    throw new Error("다운로드 프로그램이 꺼져 있습니다. “다운로드_프로그램_켜기.bat”을 다시 실행해 주세요.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "요청을 처리하지 못했습니다.");
  return data;
}

function openDownload(v) {
  DL.text = videoUrl(v);
  DL.error = "";
  setView("download");
  scrollTo(0, 0);
}

function renderDownload() {
  const box = $("download");
  if (location.origin !== DL_ORIGIN) {
    box.replaceChildren(h("section", { class: "card notice" },
      h("h2", {}, "다운로드는 내 PC의 프로그램으로 합니다"),
      h("ol", {},
        h("li", {}, "PC의 youtube-hype-tracker 폴더에서 “다운로드_프로그램_켜기.bat”을 더블클릭합니다."),
        h("li", {}, "자동으로 열리는 화면에서 “다운로드” 탭을 누릅니다.")),
      h("p", {}, "이미 켜 두었다면 아래 버튼을 누르세요. 휴대폰이나 다른 PC에서는 쓸 수 없습니다."),
      DL.text ? h("p", {}, "받으려는 주소: " + DL.text) : null,
      h("a", { class: "btn", href: DL_ORIGIN }, "내 PC 화면 열기")));
    return;
  }
  const input = h("input", { class: "field", type: "text", inputmode: "url", "aria-label": "영상 주소",
    placeholder: "유튜브·인스타그램·X 영상 주소 붙여넣기", oninput: (e) => { DL.text = e.target.value; } });
  input.value = DL.text;
  box.replaceChildren(
    h("form", { class: "sim-form", onsubmit: async (e) => {
      e.preventDefault();
      DL.error = "";
      try {
        await dlApi("download", { url: DL.text, quality: DL.quality });
        DL.text = input.value = "";
      } catch (err) {
        DL.error = err.message;
      }
      dlPoll();
    } },
    input,
    h("select", { "aria-label": "화질", onchange: (e) => { DL.quality = e.target.value; } },
      DL_QUALITY.map(([k, label]) => h("option", { value: k, selected: k === DL.quality }, label))),
    h("button", { class: "btn primary" }, "다운로드")),
    h("p", { class: "sim-error", id: "dlError", role: "alert", hidden: true }),
    h("p", { class: "sub-line sim-key" }, "직접 올린 영상이나 사용 허락을 받은 영상만 받으세요. 남의 영상을 그대로 다시 올리면 저작권 문제가 생길 수 있습니다."),
    h("div", { id: "dlJobs" }));
  dlPoll();
}

async function dlPoll() {
  clearTimeout(DL.timer);
  if (S.view !== "download") return;
  let data = null, error = DL.error;
  try {
    data = await dlApi("jobs");
  } catch (e) {
    error = e.message;
  }
  if (S.view !== "download" || !$("dlError")) return;
  $("dlError").textContent = error;
  $("dlError").hidden = !error;
  if (data) $("dlJobs").replaceChildren(...dlJobs(data));
  clearTimeout(DL.timer);  // two polls may have overlapped
  const busy = data?.jobs.some((j) => ["queued", "running", "merging"].includes(j.state));
  DL.timer = setTimeout(dlPoll, busy ? 1000 : 5000);
}

function dlJobs(data) {
  const act = (path, body) => async () => {
    DL.error = "";
    try { await dlApi(path, body); } catch (e) { DL.error = e.message; }
    dlPoll();
  };
  return [
    data.ffmpeg ? null : h("p", { class: "sub-line sim-key" }, "ffmpeg가 없어 유튜브 영상은 낮은 화질(보통 360p)로만 받습니다."),
    h("div", { class: "saved-head" },
      h("p", { class: "sub-line" }, "저장 폴더: " + data.folder),
      h("button", { class: "btn", onclick: act("open", {}) }, "폴더 열기")),
    data.jobs.length ? h("ol", { class: "list" }, data.jobs.map((j) => {
      const active = ["queued", "running", "merging"].includes(j.state);
      const detail = [DL_STATE[j.state]];
      if (j.state === "running" && j.pct != null) detail.push(Math.round(j.pct) + "%");
      if (j.state === "running" && j.speed) detail.push((j.speed / 1048576).toFixed(1) + "MB/초");
      if (j.state === "done" && j.height) detail.push(j.height + "p");
      if (j.state === "done") detail.push(j.files.join(", "));
      return h("li", { class: "card dl-job" },
        h("div", { class: "sim-body" },
          h("a", { class: "title", href: j.url, target: "_blank", rel: "noopener" }, j.title || j.url),
          h("div", { class: "sub-line" }, detail.join(" · ")),
          j.error ? h("div", { class: "sub-line dl-error" }, j.error) : null,
          active ? h("div", { class: "dl-track" }, h("div", { class: "bar-fill", style: `width:${j.pct || 0}%` })) : null),
        active ? h("button", { class: "btn", onclick: act("cancel", { id: j.id }) }, "취소")
          : j.state !== "done" ? h("button", { class: "btn", onclick: act("download", { url: j.url, quality: j.quality }) }, "다시 받기") : null);
    })) : h("p", { class: "empty" }, "받은 영상이 여기에 나옵니다."),
  ].filter(Boolean);
}

// ------------------------------------------------------------------ tooltip

function showTip(e, content) {
  const tip = $("tip");
  tip.replaceChildren(...content.map((c) => (c instanceof Node ? c : document.createTextNode(c))));
  tip.hidden = false;
  const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8);
  const y = e.clientY + 16 + tip.offsetHeight > innerHeight ? e.clientY - tip.offsetHeight - 10 : e.clientY + 16;
  tip.style.left = x + "px"; tip.style.top = y + "px";
}
function hideTip() { $("tip").hidden = true; }
function tipOn(el, content) {
  el.addEventListener("pointermove", (e) => showTip(e, content()));
  el.addEventListener("pointerleave", hideTip);
}

// ------------------------------------------------------------------ boot

function renderMeta() {
  const gen = new Date(DATA.generatedAt);
  const hrs = (Date.now() - gen) / 36e5;
  const r = DATA.run || {};
  const parts = [`업데이트 ${ago(hrs)} (${gen.toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })})`,
    `추적 중 ${r.tracked?.toLocaleString("ko-KR") ?? "?"}개`, `오늘 API ${r.unitsToday ?? "?"}유닛`];
  const meta = $("meta");
  meta.replaceChildren(parts.join(" · "));
  if (r.mock) meta.append(" · ", h("span", { class: "warn" }, "테스트(가짜) 데이터"));
  if (r.status === "quota") meta.append(" · ", h("span", { class: "warn" }, "할당량 소진으로 일부만 수집"));
  if (hrs > 6 && DATA.auto !== false) meta.append(" · ", h("span", { class: "warn" }, "수집이 멈춘 것 같아요 (GitHub Actions 확인)"));
  if (DATA.actionsUrl) {
    meta.append(" · ", h("button", { class: "link", "aria-expanded": "false", onclick: (e) => {
      const box = $("autoInfo");
      box.hidden = !box.hidden;
      e.target.setAttribute("aria-expanded", String(!box.hidden));
    } }, DATA.auto === false ? "자동 수집 꺼짐" : "자동 수집 켜짐"));
    renderAutoInfo();
  }
  if (DATA.configUrl) { $("configLink").href = DATA.configUrl; $("configLink").hidden = false; }
}

// The page holds no GitHub credentials, so the switch itself is GitHub's "Run workflow" form.
function renderAutoInfo() {
  const off = DATA.auto === false;
  $("autoInfo").replaceChildren(
    h("h2", {}, off ? "자동 수집이 꺼져 있습니다" : "자동 수집이 켜져 있습니다 (2시간마다)"),
    h("ol", {},
      h("li", {}, "아래 버튼을 눌러 GitHub 화면을 엽니다. (저장소 주인으로 로그인되어 있어야 합니다)"),
      h("li", {}, "오른쪽의 “Run workflow”를 누릅니다."),
      h("li", {}, `“자동 수집”에서 “${off ? "켜기" : "끄기"}”를 고르고 초록색 “Run workflow”를 누릅니다.`)),
    h("p", {}, "“그대로 두기”로 실행하면 설정은 바꾸지 않고 지금 한 번만 수집합니다. 1~2분 뒤 새로고침하면 반영됩니다."),
    h("p", {}, "꺼 두면 그동안 올라온 영상을 놓칠 수 있고, 현재 속도·가속도·오늘의 추천도 갱신되지 않습니다."),
    h("a", { class: "btn", href: DATA.actionsUrl, target: "_blank", rel: "noopener" }, "GitHub에서 바꾸기"));
}

async function boot() {
  document.body.innerHTML = SHELL;
  try {
    const res = await fetch(DATA_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(res.status);
    DATA = await res.json();
  } catch (e) {
    $("meta").textContent = "데이터를 불러오지 못했습니다. 인터넷 연결을 확인하거나, 아직 첫 수집 전일 수 있어요.";
    return;
  }
  const reg = $("region");
  reg.replaceChildren(h("option", { value: "all" }, "모든 지역"),
    ...DATA.regions.map((r) => h("option", { value: r.code }, `${r.name} (${r.code})`)));
  // data.json may be older than this script for a minute while a new version is deployed.
  DATA.kwRegions ||= Object.fromEntries(DATA.keywords.map((k) => [k, DATA.regions.map((r) => r.code)]));
  DATA.watch ||= [];
  for (const [id, key] of [["lang", "lang"], ["minEng", "minEng"]]) {
    $(id).value = S[key];
    $(id).onchange = (e) => { S[key] = e.target.value; update(); };
  }
  reg.value = S.region; $("sort").value = S.sort; $("q").value = S.q;
  reg.onchange = () => { S.region = reg.value; update(); };
  $("sort").onchange = (e) => { S.sort = e.target.value; update(); };
  let timer;
  $("q").oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { S.q = e.target.value.trim(); update(); }, 150); };
  for (const b of $("formatSeg").children) b.onclick = () => { S.format = b.dataset.v; update(); };
  for (const b of $("views").children) b.onclick = () => { if (S.view !== b.dataset.v) setView(b.dataset.v); };
  window.addEventListener("storage", (e) => {
    if (e.key !== SAVED_KEY) return;
    savedList = JSON.parse(e.newValue || "[]");
    update(false);
  });
  $("more").onclick = () => { shown += PAGE; update(false); };
  renderMeta();
  update();
}

boot();
