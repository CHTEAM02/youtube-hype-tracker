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
    <a class="btn" id="configLink" target="_blank" rel="noopener" hidden>키워드 설정</a>
  </header>

  <section class="filters" aria-label="필터">
    <div class="seg" id="formatSeg" role="tablist">
      <button data-v="long" class="on">롱폼</button>
      <button data-v="short">숏폼</button>
      <button data-v="all">전체</button>
    </div>
    <div class="row">
      <select id="region" aria-label="지역"></select>
      <select id="period" aria-label="업로드 기간">
        <option value="24">최근 24시간 업로드</option>
        <option value="72">최근 3일 업로드</option>
        <option value="168" selected>최근 7일 업로드</option>
      </select>
      <select id="sort" aria-label="정렬">
        <option value="score">하이프 지수순</option>
        <option value="vphNow">현재 속도순 (시간당 조회수)</option>
        <option value="accel">가속도순</option>
        <option value="outlier">구독자 대비 조회수순</option>
        <option value="eng">참여율순</option>
        <option value="ageH">최신 업로드순</option>
      </select>
      <input id="q" type="search" placeholder="제목·채널·태그 검색" aria-label="검색" />
    </div>
    <div class="chips" id="signals" aria-label="신호"></div>
    <div class="chips" id="keywords" aria-label="키워드"></div>
    <div class="chips" id="cats" aria-label="카테고리"></div>
  </section>

  <section class="kpis" id="kpis"></section>

  <section class="card chart">
    <h2>어떤 카테고리가 뜨고 있나 <span class="sub">현재 필터 기준, 카테고리별 시간당 조회수 합계</span></h2>
    <div id="catChart"></div>
  </section>

  <section>
    <ol class="list" id="list"></ol>
    <button class="btn more" id="more" hidden>더 보기</button>
    <p class="empty" id="empty" hidden>조건에 맞는 영상이 없습니다. 필터를 넓혀 보세요.</p>
  </section>

  <footer class="foot">
    <p><b>지표 설명</b> · <b>현재 속도</b>: 최근 6시간 동안 늘어난 조회수를 시간당으로 환산(수집 이력이 쌓이기 전에는 업로드 후 평균값) ·
      <b>가속도</b>: 직전 6시간 대비 최근 6시간 속도 배율 (1 이상이면 빨라지는 중) ·
      <b>구독자 대비</b>: 조회수 ÷ 채널 구독자 수 (높을수록 채널 체급을 넘어선 영상) ·
      <b>하이프 지수</b>: 현재 속도 × √가속도 × 참여율 보정.</p>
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
const speed = (v) => v.vphNow ?? v.vphLife;
const catName = (id) => DATA.categories[id] || "기타";

function save() {
  localStorage.setItem("hype-filters", JSON.stringify(S));
}

// ------------------------------------------------------------------ filtering

function basePool() {
  // Region + format + period: the population the signal thresholds are computed on.
  return DATA.videos.filter((v) =>
    (S.region === "all" || v.reg.includes(S.region)) &&
    (S.format === "all" || (S.format === "short") === v.short) &&
    v.ageH <= +S.period);
}

function percentile(arr, p) {
  if (!arr.length) return Infinity;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

const SIGNALS = {
  new: { label: "신규 급등", test: (v, t) => v.ageH <= 24 && speed(v) >= t.fast },
  accel: { label: "가속 중", test: (v) => v.accel != null && v.accel >= 1.3 },
  revival: { label: "역주행", test: (v) => v.ageH > 72 && v.accel != null && v.accel >= 1.5 },
  outlier: { label: "구독자 대비 대박", test: (v) => v.outlier != null && v.outlier >= 2 },
};

function matchesText(v, q) {
  q = q.toLowerCase();
  return v.t.toLowerCase().includes(q) || v.ch.toLowerCase().includes(q) ||
    v.tags.some((t) => t.toLowerCase().includes(q));
}

function apply(pool, t, { skipCat = false } = {}) {
  return pool.filter((v) =>
    (skipCat || !S.cat || v.cat === S.cat) &&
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
    ...Object.entries(SIGNALS).map(([k, s]) =>
      chip(s.label, S.signal === k, () => { S.signal = S.signal === k ? null : k; update(); },
        pool.filter((v) => s.test(v, t)).length)));

  const kws = DATA.keywords;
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

function renderKpis(list, t) {
  const byCat = {};
  for (const v of list) byCat[v.cat] = (byCat[v.cat] || 0) + speed(v);
  const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
  const fastest = [...list].sort((a, b) => speed(b) - speed(a))[0];
  const accel = list.filter((v) => SIGNALS.accel.test(v, t)).length;
  const kpi = (l, v, s) => h("div", { class: "kpi" }, h("div", { class: "l" }, l), h("div", { class: "v" }, v),
    h("div", { class: "s" }, s));
  $("kpis").replaceChildren(
    kpi("영상 수", list.length.toLocaleString("ko-KR") + "개", "현재 필터 기준"),
    kpi("가장 뜨는 카테고리", top ? catName(top[0]) : "–", top ? `시간당 ${fmt(top[1])}회 합계` : ""),
    kpi("가속 중인 영상", accel + "개", "속도 1.3배 이상 빨라짐"),
    kpi("최고 현재 속도", fastest ? fmt(speed(fastest)) + "/시간" : "–", fastest ? fastest.t : ""),
  );
}

function renderCatChart(pool, t) {
  const rows = {};
  for (const v of apply(pool, t, { skipCat: true })) {
    const r = rows[v.cat] || (rows[v.cat] = { cat: v.cat, sum: 0, n: 0, top: v });
    r.sum += speed(v); r.n++;
    if (speed(v) > speed(r.top)) r.top = v;
  }
  const arr = Object.values(rows).sort((a, b) => b.sum - a.sum).slice(0, 10);
  const max = arr[0]?.sum || 1;
  $("catChart").replaceChildren(...(arr.length ? arr.map((r) => {
    const row = h("div", {
      class: "bar-row" + (S.cat === r.cat ? " on" : ""), role: "button", tabindex: "0",
      "aria-label": `${catName(r.cat)} 시간당 ${fmt(r.sum)}회, ${r.n}개 영상`,
      onclick: () => { S.cat = S.cat === r.cat ? null : r.cat; update(); },
      onkeydown: (e) => { if (e.key === "Enter") row.click(); },
    },
    h("div", { class: "bar-name" }, catName(r.cat)),
    h("div", { class: "bar-track" }, h("div", { class: "bar-fill", style: `width:${(r.sum / max) * 100}%` })),
    h("div", { class: "bar-val" }, fmt(r.sum) + "/시간"));
    tipOn(row, () => [h("b", {}, catName(r.cat)), h("br"), `시간당 조회수 합계 ${fmt(r.sum)} · ${r.n}개 영상`,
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
  out.push(h("span", { class: "badge" }, v.reg.join("·")));
  return out;
}

function item(v, i, t) {
  const url = (v.short ? "https://www.youtube.com/shorts/" : "https://www.youtube.com/watch?v=") + encodeURIComponent(v.id);
  const img = h("img", { class: "thumb", loading: "lazy", alt: "", src: `https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/mqdefault.jpg` });
  img.addEventListener("error", () => img.removeAttribute("src"), { once: true });
  const stat = (l, val) => h("span", {}, l + " ", h("b", {}, val));
  return h("li", { class: "item" },
    h("div", { class: "rank" }, i + 1),
    h("a", { class: "thumb-link", href: url, target: "_blank", rel: "noopener" }, img),
    h("div", { class: "body" },
      h("a", { class: "title", href: url, target: "_blank", rel: "noopener", title: v.t }, v.t),
      h("div", { class: "sub-line" }, `${v.ch} · ${ago(v.ageH)} · ${dur(v.dur)}`,
        v.subs ? ` · 구독자 ${fmt(v.subs)}` : ""),
      h("div", { class: "badges" }, badges(v, t)),
      h("div", { class: "stats" },
        stat("조회수", fmt(v.views)),
        stat("현재 속도", fmt(speed(v)) + "/시간" + (v.vphNow == null ? "*" : "")),
        stat("가속도", v.accel == null ? "–" : "×" + v.accel.toFixed(2)),
        stat("구독자 대비", v.outlier == null ? "–" : "×" + v.outlier.toFixed(1)),
        stat("참여율", v.hidden ? "비공개" : v.eng.toFixed(1) + "%"))),
    h("div", { class: "spark-box" },
      h("div", { class: "score" }, "하이프 ", h("b", {}, fmt(v.score))),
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
  const pool = basePool();
  const t = { fast: percentile(pool.map(speed), 0.8) };
  const list = apply(pool, t);
  renderChips(pool, t);
  renderKpis(list, t);
  renderCatChart(pool, t);
  renderList(list, t);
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
  if (hrs > 6) meta.append(" · ", h("span", { class: "warn" }, "수집이 멈춘 것 같아요 (GitHub Actions 확인)"));
  if (DATA.configUrl) { $("configLink").href = DATA.configUrl; $("configLink").hidden = false; }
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
  if (S.kw && !DATA.keywords.includes(S.kw)) S.kw = null;
  reg.value = S.region; $("period").value = S.period; $("sort").value = S.sort; $("q").value = S.q;
  reg.onchange = () => { S.region = reg.value; update(); };
  $("period").onchange = (e) => { S.period = e.target.value; update(); };
  $("sort").onchange = (e) => { S.sort = e.target.value; update(); };
  let timer;
  $("q").oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { S.q = e.target.value.trim(); update(); }, 150); };
  for (const b of $("formatSeg").children) b.onclick = () => { S.format = b.dataset.v; update(); };
  $("more").onclick = () => { shown += PAGE; update(false); };
  renderMeta();
  update();
}

boot();
