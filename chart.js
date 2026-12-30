(function (root) {
  "use strict";
  // 上下两格共用一条日期轴：上格是累计费用（或工时）对上限，下格是可计费占比。
  const U = root.Pandao, NS = "http://www.w3.org/2000/svg", h = U.h;
  let seq = 0;
  const en = () => !!root.PandaoLang && root.PandaoLang.language === "en";
  const L = (zh, english) => en() ? english : zh;
  const WEEK = [["周日", "Sun"], ["周一", "Mon"], ["周二", "Tue"], ["周三", "Wed"], ["周四", "Thu"], ["周五", "Fri"], ["周六", "Sat"]];
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function s(tag, attrs, text) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function amount(n) {
    return new Intl.NumberFormat("zh-CN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n);
  }
  const hours = n => new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(n);
  const percent = n => n === null ? "—" : new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 }).format(n) + "%";
  function short(n) {
    const a = Math.abs(n), t = x => String(Number(x.toFixed(2)));
    if (en()) return a >= 1e9 ? t(n / 1e9) + "B" : a >= 1e6 ? t(n / 1e6) + "M" : a >= 1e4 ? t(n / 1e3) + "K" : amount(n);
    return a >= 1e8 ? t(n / 1e8) + "亿" : a >= 1e4 ? t(n / 1e4) + "万" : amount(n);
  }
  function day(iso) {
    const m = Number(iso.slice(5, 7)), d = Number(iso.slice(8));
    return L(m + "月" + d + "日", MON[m - 1] + " " + d);
  }
  const weekday = iso => { const w = WEEK[new Date(iso + "T00:00:00Z").getUTCDay()]; return L(w[0], w[1]); };
  const quantity = (metric, n) => metric === "hours" ? hours(n) + L(" 小时", " h") : amount(n);

  function ticks(max, target) {
    const span = max || 1, raw = span / target, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
    const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag, out = [];
    for (let v = 0; v <= Math.ceil(max / step - 1e-9); v++) out.push(Math.round(v * step * 100) / 100);
    return out.length > 1 ? out : [0, 1];
  }
  function dateTicks(n, plotW, narrow) {
    const step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / (narrow ? 58 : 76))))), out = [];
    for (let i = 0; i < n; i += step) out.push(i);
    return out;
  }

  function draw(data, width, height) {
    const { points, metric, limit, warn } = data, n = points.length, live = Math.max(1, data.count), id = "ts" + (++seq), narrow = width < 560;
    const W = width, H = height, padL = narrow ? 46 : 60, padR = narrow ? 12 : 22, padT = 16, padB = 26, strip = narrow ? 50 : 62, gap = narrow ? 26 : 30;
    const bottom = H - padB, shareTop = bottom - strip, mainBottom = shareTop - gap, right = W - padR;
    const peak = Math.max(limit || 0, ...points.slice(0, live).map(p => p.value));
    const ys = ticks(peak * 1.06, mainBottom - padT < 150 ? 3 : 4), hi = ys.at(-1);
    const x = i => n === 1 ? padL + (right - padL) / 2 : padL + i * (right - padL) / (n - 1);
    const y = v => padT + (hi - v) / hi * (mainBottom - padT), ySharePct = v => shareTop + (100 - v) / 100 * strip;
    const at = (i, py) => x(i).toFixed(2) + "," + py.toFixed(2);
    const svg = s("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, class: "budget-chart", role: "img", "aria-label": L("累计费用、预算上限与可计费占比趋势", "Cumulative fees, budget limit and billable share over time") });

    const defs = s("defs"), grad = s("linearGradient", { id: id + "g", x1: 0, y1: 0, x2: 0, y2: 1 }), clip = s("clipPath", { id: id + "c" });
    grad.append(s("stop", { offset: "0%", "stop-color": "#2563eb", "stop-opacity": .17 }), s("stop", { offset: "100%", "stop-color": "#2563eb", "stop-opacity": .015 }));
    const yl = limit === null ? padT : y(limit);
    clip.append(s("rect", { x: padL, y: padT, width: right - padL, height: Math.max(0, yl - padT) }));
    defs.append(grad, clip);
    svg.append(defs);

    if (limit !== null) svg.append(s("rect", { x: padL, y: padT, width: right - padL, height: Math.max(0, yl - padT), class: "tc-zone" }));
    for (const v of ys) {
      svg.append(s("line", { x1: padL, x2: right, y1: y(v), y2: y(v), class: v === 0 ? "tc-zero" : "tc-grid" }));
      svg.append(s("text", { x: padL - 10, y: y(v) + 4, class: "tc-axis", "text-anchor": "end" }, short(v)));
    }
    for (const v of [0, 50, 100]) {
      svg.append(s("line", { x1: padL, x2: right, y1: ySharePct(v), y2: ySharePct(v), class: v === 0 ? "tc-zero" : "tc-grid" }));
      svg.append(s("text", { x: padL - 10, y: ySharePct(v) + 4, class: "tc-axis", "text-anchor": "end" }, v + "%"));
    }
    for (const i of dateTicks(n, right - padL, narrow)) {
      svg.append(s("line", { x1: x(i), x2: x(i), y1: bottom, y2: bottom + 4, class: "tc-tick" }));
      svg.append(s("text", { x: x(i), y: H - 6, class: "tc-axis", "text-anchor": x(i) - padL < 18 ? "start" : right - x(i) < 18 ? "end" : "middle" }, day(points[i].start)));
    }

    const shown = points.slice(0, live), line = shown.map((p, i) => at(i, y(p.value))), last = live - 1;
    svg.append(s("polygon", { points: [at(0, y(0)), ...line, at(last, y(0))].join(" "), fill: "url(#" + id + "g)" }));
    if (shown.some(p => p.over > 0)) {
      // 单个项目：上限以上、曲线以下；全部项目：带宽等于各项目超额之和，不拿别的项目余额抵
      if (data.project) svg.append(s("polygon", { points: [at(0, yl), ...line, at(last, yl)].join(" "), class: "tc-over", "clip-path": "url(#" + id + "c)" }));
      else svg.append(s("polygon", { points: [...line, ...shown.map((p, i) => at(i, y(p.value - p.over))).reverse()].join(" "), class: "tc-over" }));
    }
    if (warn !== null) svg.append(s("line", { x1: padL, x2: right, y1: y(warn), y2: y(warn), class: "tc-warn" }));
    if (limit !== null) svg.append(s("line", { x1: padL, x2: right, y1: yl, y2: yl, class: "tc-limit" }));
    svg.append(s("polyline", { points: line.join(" "), class: "tc-line is-fee" }));
    const share = shown.map((p, i) => p.share === null ? null : at(i, ySharePct(p.share))).filter(Boolean);
    if (share.length) svg.append(s("polyline", { points: share.join(" "), class: "tc-line is-share" }));
    if (live <= 12) shown.forEach((p, i) => {
      svg.append(s("circle", { cx: x(i), cy: y(p.value), r: 4, class: "tc-dot is-fee" }));
      if (p.share !== null) svg.append(s("circle", { cx: x(i), cy: ySharePct(p.share), r: 4, class: "tc-dot is-share" }));
    });

    const label = (px, py, text, cls, anchor) => svg.append(s("text", { x: px, y: py, class: "tc-label " + cls, "text-anchor": anchor }, text));
    const wide = text => [...text].reduce((w, c) => w + (c > "\xff" ? 12.5 : 7), 0);
    const fit = (text, room) => { if (wide(text) <= room) return text; let cut = [...text]; while (cut.length && wide(cut.join("") + "…") > room) cut.pop(); return cut.join("") + "…"; };
    const limitText = limit === null ? "" : L(metric === "hours" ? (data.project ? "工时上限 " : "工时上限合计 ") : data.project ? "金额上限 " : "金额上限合计 ", metric === "hours" ? "Hour limit " : "Budget ") + short(limit);
    if (limit !== null) label(padL + 8, yl - 7, limitText, "is-limit", "start");
    if (warn !== null && Math.abs(y(warn) - yl) > 15) label(padL + 8, y(warn) - 6, L("预警 ", "Alert ") + data.warnPercent + "%", "is-warn", "start");
    if (data.crossed !== null) {
      const i = data.crossed, p = points[i], cx = x(i), cy = y(p.value);
      svg.append(s("circle", { cx, cy, r: 5, class: "tc-dot is-cross" }));
      const names = p.overBy.length === 1 && !data.project ? p.overBy[0].project : "", tag = fit(names, 150);
      const text = day(p.end) + " " + (tag ? tag + " " : "") + L("超出上限", "over limit"), w = wide(text);
      // 右下方放得下就放右下；否则放左上，且不能碰到上限文字
      if (cx + 10 + w <= right) label(cx + 10, Math.min(mainBottom - 8, cy + 20), text, "is-cross", "start");
      else if (cx - 10 - w >= padL && (cx - 10 - w > padL + 16 + wide(limitText) || cy - 26 > yl)) label(cx - 10, cy - 11, text, "is-cross", "end");
    }
    label(padL, shareTop - 9, L("累计可计费占比", "Cumulative billable share"), "is-title", "start");
    const end = shown[last], endAnchor = right - x(last) < 60 ? "end" : "start", shift = endAnchor === "end" ? 0 : 8;
    if (end.share !== null) label(x(last) + shift, shareTop - 9, percent(end.share), "is-end", endAnchor);
    return { svg, x, y, ySharePct, padL, right, padT, mainBottom, shareTop, bottom, W, H, n, live };
  }

  function tooltip(data, i) {
    const p = data.points[i], money = data.metric === "amount", unit = L(" 小时", " h"), all = !data.project;
    const row = (name, value, cls = "", key = "") => h("tr", { class: cls }, [h("th", { scope: "row" }, [key ? h("i", { class: "key " + key }) : null, h("span", { raw: true, text: name })]), h("td", { raw: true, text: value })]);
    const title = data.grain === "week" && p.start !== p.end ? day(p.start) + L(" 至 ", " – ") + day(p.end) : p.start;
    const rows = [
      row(data.grain === "week" ? L("本周工时", "Hours this week") : L("当日工时", "Hours"), hours(p.hours) + unit + (p.hours !== p.billableHours ? L("（可计费 ", " (billable ") + hours(p.billableHours) + L("）", ")") : "")),
      row(data.grain === "week" ? L("本周计费额", "Billed this week") : L("当日计费额", "Billed"), amount(p.amount)),
      row((money ? L("累计费用", "Total fees") : L("累计可计费工时", "Total billable")) + (data.opening ? L("（含前期）", " (incl. earlier)") : ""), quantity(data.metric, p.value), "is-main", "is-fee"),
      row(L("可计费占比", "Billable share"), percent(p.share), "", "is-share")
    ];
    if (data.limit === null) rows.push(row(L("距上限", "To limit"), L("未设上限", "No limit set")));
    else {
      if (p.over) rows.push(row(L(all ? "超额合计" : "已超额", "Over"), quantity(data.metric, p.over), "is-over"));
      if (!p.over || all) rows.push(row(L(all ? "各项目剩余合计" : "距预算剩余", "Remaining"), quantity(data.metric, p.remaining), "is-left"));
    }
    return [
      h("div", { class: "tip-head" }, [h("strong", { raw: true, text: title }), h("span", { raw: true, text: data.grain === "week" ? L("按周", "Week") : weekday(p.start) })]),
      h("table", { class: "tip-table" }, h("tbody", {}, rows)),
      all && p.overBy.length ? h("ul", { class: "tip-list" }, p.overBy.slice(0, 3).map(o => h("li", {}, [h("span", { raw: true, text: o.project }), h("b", { raw: true, text: L("超 ", "+") + quantity(data.metric, o.value) })]))) : null
    ];
  }

  function mount(host) {
    let data = null, geo = null, index = -1, cross = null;
    const stage = h("div", { class: "chart-stage", tabindex: 0, role: "group" }), tip = h("div", { class: "chart-tip", role: "status", hidden: true });
    host.append(stage, tip);
    function hide() { index = -1; tip.hidden = true; if (cross) { cross.remove(); cross = null; } }
    function show(i) {
      if (!geo) return;
      i = Math.max(0, Math.min(geo.live - 1, i));
      if (i === index) return;
      index = i;
      if (cross) cross.remove();
      const p = data.points[i], cx = geo.x(i), cy = geo.y(p.value), over = p.over > 0;
      cross = s("g", { class: "tc-cross" });
      cross.append(
        s("line", { x1: cx, x2: cx, y1: geo.padT, y2: geo.bottom }),
        s("line", { x1: geo.padL, x2: geo.right, y1: cy, y2: cy, class: "is-h" }),
        s("circle", { cx, cy, r: 5.5, class: "tc-dot " + (over ? "is-cross" : "is-fee") }));
      if (p.share !== null) cross.append(
        s("line", { x1: geo.padL, x2: geo.right, y1: geo.ySharePct(p.share), y2: geo.ySharePct(p.share), class: "is-h is-share" }),
        s("circle", { cx, cy: geo.ySharePct(p.share), r: 5, class: "tc-dot is-share" }));
      geo.svg.append(cross);
      U.clear(tip).append(...tooltip(data, i).filter(Boolean));
      tip.hidden = false;
      const w = tip.offsetWidth, hh = tip.offsetHeight, gap = 18;
      let left = cx + gap;
      if (left + w > geo.W) left = cx - gap - w;
      tip.style.left = Math.max(0, Math.min(geo.W - w, left)) + "px";
      tip.style.top = Math.max(0, Math.min(geo.H - hh, cy - hh / 3)) + "px";
    }
    const locate = e => {
      if (!geo) return;
      const px = e.clientX - geo.svg.getBoundingClientRect().left;
      show(geo.n === 1 ? 0 : Math.round((px - geo.padL) / (geo.right - geo.padL) * (geo.n - 1)));
    };
    stage.addEventListener("pointermove", locate);
    stage.addEventListener("pointerdown", locate);
    stage.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") hide(); });
    stage.addEventListener("blur", hide);
    stage.addEventListener("keydown", e => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (step) { e.preventDefault(); show(index < 0 ? (step > 0 ? 0 : geo ? geo.live - 1 : 0) : index + step); }
      else if (e.key === "Escape") hide();
    });
    function paint() {
      if (!data) return;
      const w = Math.floor(stage.clientWidth), hh = Math.floor(stage.clientHeight);
      if (w < 120 || hh < 160) return;
      hide();
      stage.setAttribute("aria-label", L("趋势图，左右方向键逐期查看", "Trend chart. Use left and right arrow keys to step through."));
      geo = draw(data, w, hh);
      U.clear(stage).append(geo.svg);
    }
    new ResizeObserver(() => { if (geo && Math.floor(stage.clientWidth) === geo.W && Math.floor(stage.clientHeight) === geo.H) return; paint(); }).observe(stage);
    return { update(next) { data = next; paint(); }, show, hide };
  }
  root.BudgetChart = { mount, draw, amount, hours, percent, short, day, weekday, quantity, L, en };
})(globalThis);
