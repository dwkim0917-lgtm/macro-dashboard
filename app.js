/* 공개용 사본. 외부 문자열은 textContent로만 넣는다. */
(function () {
  "use strict";
  const COLORS = ["#2563eb", "#c2571a", "#2f7d5b"];
  const RANGES = [["5", "5년"], ["10", "10년"], ["30", "30년"], ["ALL", "전체"]];
  const state = { cat: "korea", range: "ALL", data: null, seq: 0, charts: [], trials: null,
    bio: { q: "", phase: "", status: "", overdue: false, all: false } };
  const $ = (id) => document.getElementById(id);

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  async function getJSON(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }
  const sec = (d) => Date.parse(d + "T00:00:00Z") / 1000;
  const fmt = (v) => (v === null || v === undefined ? "–" : v.toLocaleString("ko-KR", { maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2 }));
  const kst = (iso) => (iso ? new Date(iso).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" }) : "없음");

  function drop(charts) {
    charts.forEach((c) => { c.ro.disconnect(); c.plot.destroy(); });
    charts.length = 0;
  }

  // Lines may have different dates: join on the union, gaps stay null.
  function join(lines, from) {
    const xs = new Set();
    const maps = lines.map((ln) => {
      const m = new Map();
      ln.points.forEach(([d, v]) => {
        const x = typeof d === "number" ? d : sec(d);
        if (from === null || x >= from) { m.set(x, v); xs.add(x); }
      });
      return m;
    });
    const x = Array.from(xs).sort((a, b) => a - b);
    return [x].concat(maps.map((m) => x.map((k) => (m.has(k) ? m.get(k) : null))));
  }

  function draw(box, card, { range, charts, recessions = [] }) {
    const months = card.x === "months";
    let from = null;
    if (!months && range !== "ALL") {
      const d = new Date(card.latest_obs + "T00:00:00Z");
      d.setUTCFullYear(d.getUTCFullYear() - Number(range));
      from = d.getTime() / 1000;
    }
    const data = join(card.lines, from);
    if (data[0].length < 2) { box.appendChild(el("p", "muted", "이 기간에 표시할 값이 2개 미만입니다.")); return; }
    const right = card.lines.some((l) => l.axis === "r");
    const axis = { stroke: "#5f7179", grid: { stroke: "#e9eef0", width: 1 }, ticks: { stroke: "#dce4e7", width: 1, size: 4 }, font: "11px sans-serif" };
    const size = (u, vals) => Math.min(80, Math.max(36, (vals || []).reduce((m, v) => Math.max(m, String(v).length), 0) * 7 + 12));
    const vals = (u, ticks) => ticks.map((v) => fmt(v));
    const axes = [Object.assign({ space: 70 }, axis, months ? { values: (u, t) => t.map((v) => v + "개월") } : { values: [
      [31536000, "{YYYY}", null, null, null, null, null, null, 1], [2419200, "{YYYY}.{MM}", null, null, null, null, null, null, 1],
      [86400, "{MM}.{DD}", null, null, null, null, null, null, 1]] }),
      Object.assign({}, axis, { scale: "l", size, values: vals })];
    if (right) axes.push(Object.assign({}, axis, { scale: "r", side: 1, size, values: vals, grid: { show: false } }));
    const bands = months ? [] : recessions.map(([a, b]) => [sec(a), sec(b)]);
    const under = (u) => {
      const c = u.ctx, b = u.bbox;
      c.save(); c.beginPath(); c.rect(b.left, b.top, b.width, b.height); c.clip();
      c.fillStyle = "rgba(95,113,121,0.13)";
      bands.forEach(([a, z]) => {
        if (z < u.scales.x.min || a > u.scales.x.max) return;
        const l = u.valToPos(a, "x", true), r = u.valToPos(z, "x", true);
        c.fillRect(l, b.top, Math.max(1, r - l), b.height);
      });
      const marks = [];
      if (card.zero) marks.push([0, "#9aa9b0", []]);
      if (card.ref) marks.push([card.ref.value, "#b7791f", [5, 4]]);
      marks.forEach(([v, color, dash]) => {
        if (v < u.scales.l.min || v > u.scales.l.max) return;
        const y = u.valToPos(v, "l", true);
        c.strokeStyle = color; c.lineWidth = 1; c.setLineDash(dash);
        c.beginPath(); c.moveTo(b.left, y); c.lineTo(b.left + b.width, y); c.stroke();
      });
      c.restore();
    };
    const plot = new uPlot({
      width: Math.max(200, box.clientWidth), height: 210,
      scales: { x: { time: !months } }, axes,
      tzDate: (ts) => uPlot.tzDate(new Date(ts * 1000), "UTC"),
      series: [{ label: months ? "경과" : "날짜", value: (u, v) => (v === null ? "–" : months ? v + "개월" : new Date(v * 1000).toISOString().slice(0, card.freq === "weekly" || card.freq === "daily" ? 10 : 7)) }]
        .concat(card.lines.map((l, i) => ({ label: l.label, scale: l.axis === "r" ? "r" : "l", stroke: COLORS[i % 3], width: 1.6,
          spanGaps: true, points: { show: false }, value: (u, v) => (v === null ? "–" : fmt(v) + " " + l.unit) }))),
      cursor: { drag: { x: false, y: false } },
      hooks: { drawClear: [under] },
    }, data, box);
    const ro = new ResizeObserver(() => {
      const w = Math.floor(box.clientWidth);
      if (w > 0 && Math.abs(w - plot.width) > 1) plot.setSize({ width: w, height: 210 });
    });
    ro.observe(box);
    charts.push({ plot, ro });
  }

  function recentTable(card) {
    const det = el("details", "card-definition");
    det.appendChild(el("summary", null, "최근 값 표"));
    const wrap = el("div", "table-scroll"), t = el("table", "macro-table");
    const head = el("tr"); head.appendChild(el("th", null, card.x === "months" ? "경과" : "시점"));
    card.lines.forEach((l) => head.appendChild(el("th", null, l.label + " (" + l.unit + ")")));
    t.appendChild(head);
    const maps = card.lines.map((l) => new Map(l.points));
    Array.from(new Set(card.lines.flatMap((l) => l.points.slice(-8).map((p) => p[0]))))
      .sort((a, b) => (a < b ? 1 : -1)).slice(0, 8).forEach((k) => {
        const tr = el("tr"); tr.appendChild(el("td", null, card.x === "months" ? k + "개월" : k));
        maps.forEach((m) => tr.appendChild(el("td", null, m.has(k) ? fmt(m.get(k)) : "–")));
        t.appendChild(tr);
      });
    wrap.appendChild(t); det.appendChild(wrap);
    return det;
  }

  function renderCard(card) {
    const n = el("article", "macro-card" + (card.status ? " lv-" + card.status : ""));
    n.id = "macro-" + card.id;
    const head = el("div", "card-header");
    head.appendChild(el("span", "card-title", card.title));
    if (card.unavailable) {
      head.appendChild(el("span", "badge badge-no_data", "자료 없음"));
      n.appendChild(head);
      n.appendChild(el("div", "reason-box", "값 없음 — " + card.unavailable));
      return [n, null];
    }
    const badges = el("span", "card-badges");
    if (card.stale) badges.appendChild(el("span", "badge badge-stale", "갱신 지연"));
    if (card.status) {
      const b = el("span", "lv lv-" + card.status, card.status_ko); b.title = card.rule; badges.appendChild(b);
    }
    head.appendChild(badges); n.appendChild(head);
    n.appendChild(el("div", "macro-headline", card.headline));
    n.appendChild(el("div", "card-meta", "관측 " + card.latest_ko + " · " + (card.official ? "공식" : "비공식") + " · " + card.publisher));
    const box = el("div", "macro-chart"); n.appendChild(box);
    if (card.ref) n.appendChild(el("div", "card-meta", "점선: " + card.ref.label + " " + fmt(card.ref.value)));
    const ul = el("ul", "macro-facts");
    card.facts.forEach((f) => ul.appendChild(el("li", null, f)));
    n.appendChild(ul);
    const det = el("details", "card-definition");
    det.appendChild(el("summary", null, "읽는 법·판정 기준·출처"));
    det.appendChild(el("p", null, card.how));
    if (card.rule) det.appendChild(el("p", null, "판정(" + card.status_label + "): " + card.rule));
    const src = el("p", null, "시리즈: ");
    card.series.forEach((s, i) => {
      if (i) src.appendChild(document.createTextNode(", "));
      if (card.official && /^[A-Z0-9]+$/.test(s.id)) {
        const a = el("a", null, s.id); a.href = "https://fred.stlouisfed.org/series/" + s.id; a.target = "_blank"; a.rel = "noopener noreferrer"; src.appendChild(a);
      } else src.appendChild(document.createTextNode(s.id));
      src.appendChild(document.createTextNode(" (~" + s.latest + ")"));
    });
    det.appendChild(src);
    det.appendChild(el("p", null, "수집 " + kst(card.series.map((s) => s.received_at).sort()[0])));
    n.appendChild(det);
    n.appendChild(recentTable(card));
    return [n, box];
  }

  function renderTabs() {
    const nav = $("macroTabs"); nav.replaceChildren();
    state.data.categories.forEach((c) => {
      const b = el("button", "macro-tab" + (c.id === state.cat ? " active" : "")); b.type = "button";
      b.setAttribute("aria-pressed", String(c.id === state.cat));
      b.appendChild(el("strong", null, c.title));
      const parts = [["alert", "경계"], ["warn", "주의"], ["ok", "안정"]].filter(([k]) => c.counts[k]);
      const row = el("span", "macro-tab-counts");
      parts.forEach(([k, ko]) => row.appendChild(el("span", "lv-text lv-" + k, ko + " " + c.counts[k])));
      if (c.unavailable) row.appendChild(el("span", "muted", "없음 " + c.unavailable));
      b.appendChild(row);
      b.addEventListener("click", () => { state.cat = c.id; load(); });
      nav.appendChild(b);
    });
  }

  function renderCards() {
    drop(state.charts);
    const root = $("macroCards");
    // keep opened explanations open across the periodic reload
    const open = new Set(Array.from(root.querySelectorAll("details[open]")).map((d) => d.parentNode.id + d.firstChild.textContent));
    root.replaceChildren();
    const pending = [];
    state.data.cards.forEach((c) => { const [n, box] = renderCard(c); root.appendChild(n); if (box) pending.push([box, c]); });
    root.querySelectorAll("details").forEach((d) => { if (open.has(d.parentNode.id + d.firstChild.textContent)) d.open = true; });
    pending.forEach(([box, c]) => draw(box, c, { range: state.range, charts: state.charts, recessions: c.shade === false ? [] : state.data.recessions }));
    renderDigest();
    $("macroNote").textContent = state.data.disclaimer;
  }

  function renderDigest() {
    const root = $("macroDigest"), g = state.data.digest; root.replaceChildren();
    if (!g) return;
    root.appendChild(el("div", "macro-digest-title", "지금 어떤 국면인가 — " + g.text));
    root.appendChild(el("div", "card-meta", "보는 질문: " + g.question));
    if (!g.flagged.length) { root.appendChild(el("p", "muted", "경계·주의에 해당하는 지표가 없습니다.")); return; }
    const ul = el("ul");
    g.flagged.forEach((f) => {
      const li = el("li"), a = el("a", null, f.title); a.href = "#macro-" + f.id;
      const b = el("span", "lv lv-" + f.status, f.status_ko); b.title = f.rule;
      li.appendChild(b); li.appendChild(document.createTextNode(" ")); li.appendChild(a);
      li.appendChild(document.createTextNode(" · " + f.headline)); ul.appendChild(li);
    });
    root.appendChild(ul);
  }

  function renderRanges() {
    const nav = $("macroRange"); nav.replaceChildren();
    RANGES.forEach(([k, label]) => {
      const b = el("button", "period-btn-macro" + (state.range === k ? " active" : ""), label); b.type = "button";
      b.setAttribute("aria-pressed", String(state.range === k));
      b.addEventListener("click", () => { state.range = k; renderRanges(); if (state.data) renderCards(); });
      nav.appendChild(b);
    });
  }

  async function load() {
    const seq = ++state.seq;
    try {
      const data = await getJSON("data/" + encodeURIComponent(state.cat) + ".json");
      if (seq !== state.seq) return;
      state.data = data; renderTabs(); renderCards();
    } catch (e) {
      if (seq === state.seq) $("macroNote").textContent = "거시 상세 불러오기 실패(이전 화면 유지): " + e.message;
    }
  }

  renderRanges(); load();
})();
