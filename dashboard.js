(function (root) {
  "use strict";
  const U = root.Pandao, B = root.Budget, C = root.BudgetChart, h = U.h, L = C.L;
  const amt = C.amount, hrs = C.hours, pct = C.percent, short = C.short, day = C.day;
  const PAGE = 12, HISTORY = 30, GOOD_SHARE = 60, TOP = 4;
  const VIEWS = [
    ["dashboard", "仪表盘", "Dashboard", "费用走势、项目额度和超额提醒", "Fee trend, project budgets and over-limit alerts"],
    ["entries", "工时记录", "Time entries", "谁在哪天为哪个项目做了几小时", "Who worked on which project, when and for how long"],
    ["limits", "项目上限", "Project limits", "每个项目单独设工时、金额和预警线", "Hour limit, budget and alert level for each project"],
    ["over", "超额明细", "Over-limit entries", "哪几条工时越过上限，各超多少", "Which entries crossed a limit and by how much"],
    ["statement", "对账与导出", "Statements and export", "客户对账单和内部核对单分开出", "Client statements and internal sheets, kept apart"]
  ];
  const STATUS = { over: ["超额", "Over"], warn: ["预警", "Alert"], ok: ["正常", "On track"], none: ["未设上限", "No limit"] };
  const PERIODS = [["days30", "近30天", "Last 30 days"], ["month", "本月", "This month"], ["last", "上月", "Last month"]];
  const raw = (tag, cls, text, more = {}) => h(tag, { class: cls, ...more, raw: true, text });
  const badge = (tone, text) => raw("span", "badge tone-" + tone, text || L(...STATUS[tone]));
  const join = (list, limit = 3) => list.slice(0, limit).join(L("、", ", ")) + (list.length > limit ? L("等 " + list.length + " 个", " and " + (list.length - limit) + " more") : "");

  function start(config) {
    const today = config.today, ui = U.shell({ title: config.title, repo: config.repo });
    const lang = () => C.en();
    let preset = config.presets[0].id, state = B.normalizeState(config.build(preset, lang())), result = B.analyze(state);
    // pristine：示例原样没动过；sample：工时仍来自示例
    let pristine = true, sample = true, unsaved = false, history = [];
    let view = "dashboard", project = "", target = "", grain = "day", metric = "amount", asTable = false;
    let page = 0, keyword = "", everything = false, showLimit = true, importMode = "replace", importKind = "entries";

    // ---------- 骨架 ----------
    const panes = Object.fromEntries(VIEWS.map(v => [v[0], h("section", { class: "view", id: "view-" + v[0], role: "tabpanel", "aria-labelledby": "tab-" + v[0] })]));
    const filters = h("div", { class: "filter-row" });
    ui.content.prepend(filters);
    ui.content.append(...Object.values(panes));
    const tabs = Object.fromEntries(VIEWS.map(v => {
      const b = h("button", { type: "button", role: "tab", id: "tab-" + v[0], class: "nav-item", "aria-controls": "view-" + v[0], onclick: () => go(v[0]) });
      ui.nav.append(b);
      return [v[0], b];
    }));
    ui.nav.addEventListener("keydown", e => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const next = VIEWS[(VIEWS.findIndex(v => v[0] === view) + step + VIEWS.length) % VIEWS.length][0];
      go(next);
      tabs[next].focus();
    });
    const mainTools = h("div", { class: "main-tools" });
    ui.tools.append(mainTools);
    const sheet = h("div", { class: "print-sheet" });
    const pickTable = h("input", { type: "file", accept: ".xlsx,.xls,.csv,.tsv", hidden: true, id: "pick-table", "aria-label": "选择表格" });
    const pickArchive = h("input", { type: "file", accept: ".json,application/json", hidden: true, id: "pick-archive", "aria-label": "选择存档" });
    pickTable.addEventListener("change", U.run(async () => { const f = pickTable.files[0]; pickTable.value = ""; if (f) await (importKind === "limits" ? importLimits(f) : importEntries(f)); }));
    pickArchive.addEventListener("change", U.run(async () => { const f = pickArchive.files[0]; pickArchive.value = ""; if (f) await restore(f); }));
    document.body.append(sheet, pickTable, pickArchive);

    // ---------- 状态 ----------
    const has = name => result.projects.some(p => p.project === name);
    const byName = name => result.projects.find(p => p.project === name);
    const billable = () => result.projects.filter(p => p.billableHours > 0);
    function current() {
      if (project && !has(project)) project = "";
      const list = billable();
      if (!list.some(p => p.project === target)) target = "";
      if (project && list.some(p => p.project === project)) target = project;
      if (!target && list.length) target = list[0].project;
    }
    const snapshot = () => ({ state, project, target, preset, pristine, sample });
    function accept(next) {
      history.push(snapshot());
      if (history.length > HISTORY) history.shift();
      state = next.state;
      result = next;
      pristine = false;
      unsaved = true;
    }
    // later：表格里直接改格子时，等焦点移走、鼠标松开后再重画
    function commit(change, { later = false, form = false } = {}) {
      const draft = structuredClone(state);
      try {
        change(draft);
        accept(B.analyze(draft));
      } catch (e) {
        if (!form) later ? schedule() : render();
        U.notice(e.message, true);
        return false;
      }
      ui.notice.className = "notice";
      later ? schedule() : render();
      return true;
    }
    function undo() {
      if (!history.length) return;
      ({ state, project, target, preset, pristine, sample } = history.pop());
      result = B.analyze(state);
      render();
      U.notice(L("已撤销上一步", "Last change undone"));
    }
    function go(name) { view = name; page = 0; ui.notice.className = "notice"; render(); window.scrollTo(0, 0); }
    function choose(name) { project = name; page = 0; if (name && billable().some(p => p.project === name)) target = name; render(); }
    let held = false, waiting = false;
    const flush = () => { if (waiting && !held) { waiting = false; render(); } };
    function schedule() { waiting = true; setTimeout(flush, 0); }
    document.addEventListener("pointerdown", () => { held = true; }, true);
    for (const type of ["pointerup", "pointercancel"]) document.addEventListener(type, () => { held = false; setTimeout(flush, 0); }, true);

    // ---------- 小部件 ----------
    const money = n => amt(n) + " " + state.currency;
    const time = n => hrs(n) + L(" 小时", " h");
    const big = n => Math.abs(n) >= 1e6 ? short(n) : amt(n);
    const periodText = () => state.period.start + L(" 至 ", " to ") + state.period.end;
    const button = (zh, english, fn, cls = "", key = "") => { const b = h("button", { type: "button", class: "btn " + cls, "data-key": key || null, onclick: U.run(fn) }, raw("span", "", L(zh, english))); return b; };
    const field = (label, control, cls = "") => h("label", { class: "field " + cls }, [raw("span", "", label), control]);
    function control(type, value, label, onchange, more = {}) {
      const n = h("input", { type, "aria-label": label, step: type === "number" ? "any" : null, autocomplete: "off", ...more });
      n.value = value ?? "";
      if (onchange) n.addEventListener("change", () => onchange(n.value, n));
      return n;
    }
    function select(options, value, label, onchange, more = {}) {
      const n = h("select", { "aria-label": label, ...more }, options.map(o => { const p = raw("option", "", o[1]); p.value = o[0]; return p; }));
      n.value = value;
      if (onchange) n.addEventListener("change", () => onchange(n.value, n));
      return n;
    }
    function segmented(label, options, value, onpick, key) {
      return h("div", { class: "segmented", role: "group", "aria-label": label }, options.map(o =>
        h("button", { type: "button", class: o[0] === value ? "is-on" : "", "aria-pressed": o[0] === value, "data-key": key + ":" + o[0], onclick: U.run(() => onpick(o[0])) }, raw("span", "", o[1]))));
    }
    function table(columns, rows, cls = "", label = "") {
      return h("div", { class: "table-wrap " + cls, tabindex: cls.includes("scroll") ? 0 : null, "aria-label": label || null, role: label ? "group" : null }, h("table", {}, [
        h("thead", {}, h("tr", {}, columns.map(c => raw("th", (c.num ? "numeric " : "") + (c.cls || ""), c.label, { scope: "col" })))),
        h("tbody", {}, rows.map(r => h("tr", { class: r.rowClass || "" }, columns.map(c => {
          const v = c.value(r), name = (c.num ? "numeric " : "") + (c.cls || "") + (c.red && c.red(r) ? " is-red" : "");
          return v instanceof Node ? h("td", { class: name }, v) : raw("td", name, v ?? "");
        }))))
      ]));
    }
    const head = (title, tools = [], level = "h2") => h("div", { class: "card-head" }, [raw(level, "", title), h("div", { class: "head-tools" }, tools)]);
    const card = (cls, kids) => h("section", { class: "card " + cls }, kids);
    function pager(total, to) {
      const pages = Math.max(1, Math.ceil(total / PAGE));
      const prev = button("上一页", "Previous", () => to(page - 1), "small", "page:prev"), next = button("下一页", "Next", () => to(page + 1), "small", "page:next");
      prev.disabled = page <= 0;
      next.disabled = page >= pages - 1;
      return h("div", { class: "pager" }, [prev, raw("span", "page-state", L("第 " + (page + 1) + " / " + pages + " 页，共 " + total + " 条", "Page " + (page + 1) + " / " + pages + ", " + total + " entries")), next]);
    }
    function meter(used, limit, usage, warn, format) {
      if (limit === null) return raw("span", "quiet", L("未设", "Not set"));
      const tone = used > limit ? "over" : usage >= warn ? "warn" : "ok";
      return h("div", { class: "meter-cell" }, [
        raw("span", "meter-text" + (tone === "over" ? " is-red" : ""), format(used) + " / " + format(limit)),
        h("span", { class: "meter tone-" + tone, "aria-hidden": "true" }, h("i", { style: "width:" + Math.min(100, usage) + "%" }))
      ]);
    }
    const overParts = p => [p.overHours ? time(p.overHours) : "", p.overAmount ? money(p.overAmount) : ""].filter(Boolean).join(L("、", " and "));
    function balance(p) {
      if (p.status === "none") return raw("span", "quiet", "—");
      if (p.status === "over") return raw("span", "is-red", L("超 ", "+") + [p.overHours ? time(p.overHours) : "", p.overAmount ? big(p.overAmount) : ""].filter(Boolean).join(" / "));
      return L("剩 ", "") + [p.remainingHours !== null ? time(p.remainingHours) : "", p.remainingAmount !== null ? big(p.remainingAmount) : ""].filter(Boolean).join(" / ") + L("", " left");
    }

    // ---------- 筛选行 ----------
    function drawFilters() {
      const p = state.period, names = result.projects.map(x => [x.project, x.project]);
      const isOn = PERIODS.find(x => { const q = B.periodPreset(x[0], today); return q.start === p.start && q.end === p.end; });
      const setDate = key => v => { commit(d => { d.period[key] = v; if (d.period.start > d.period.end) d.period[key === "start" ? "end" : "start"] = v; }, { later: true }); };
      U.clear(filters).append(
        ["dashboard", "entries", "over"].includes(view)
          ? select([["", L("全部项目", "All projects")], ...names], project, L("选择项目", "Choose a project"), choose, { class: "scope-select", id: "scope-project", "data-key": "scope-project" }) : "",
        segmented(L("账期", "Billing period"), PERIODS.map(x => [x[0], L(x[1], x[2])]), isOn ? isOn[0] : "", id => commit(d => { d.period = B.periodPreset(id, today); }), "period"),
        h("div", { class: "date-range" }, [
          control("date", p.start, L("账期开始日期", "Period start"), setDate("start"), { id: "period-start", "data-key": "period-start" }),
          raw("span", "quiet", L("至", "to")),
          control("date", p.end, L("账期结束日期", "Period end"), setDate("end"), { id: "period-end", "data-key": "period-end" })
        ]),
        h("div", { class: "presets" }, segmented(L("行业模板", "Templates"), config.presets.map(x => [x.id, L(...x.label)]), sample ? preset : "", loadPreset, "preset"))
      );
    }
    function loadPreset(id) {
      const next = B.analyze(config.build(id, lang()));
      accept(next);
      preset = id; pristine = true; sample = true; unsaved = false; project = ""; target = ""; page = 0;
      ui.notice.className = "notice";
      render();
    }

    // ---------- 仪表盘 ----------
    const kpiRow = h("div", { class: "kpi-row" }), chartHead = h("div", { class: "chart-head" }), chartHost = h("div", { class: "chart-host" }), chartTable = h("div", { class: "chart-table" }), chartFoot = h("div", { class: "chart-foot" }), lower = h("div", { class: "lower-row" });
    const chart = C.mount(chartHost);
    panes.dashboard.append(kpiRow, h("section", { class: "card chart-card" }, [chartHead, chartHost, chartTable, chartFoot]), lower);

    function kpi(id, name, parts, tag, second, exact = "", tone = "") {
      return h("article", { class: "kpi-card" + (tone ? " tone-" + tone : ""), id: "kpi-" + id }, [
        h("div", { class: "kpi-top" }, [raw("span", "kpi-name", name), tag || null]),
        h("div", { class: "kpi-main" }, parts.map((x, i) => raw(i % 2 ? "span" : "strong", i % 2 ? "kpi-unit" : "", x, i ? {} : { title: exact || null }))),
        raw("div", "kpi-second", second, { title: second })
      ]);
    }
    function drawKpis() {
      const s = B.summary(result, project), p = project ? byName(project) : null, cards = [];
      cards.push(kpi("amount", L("本期可计费总额", "Billable total"), [big(s.amount), state.currency], null,
        s.billableHours ? L("可计费 " + time(s.billableHours) + "，平均每小时 " + amt(s.averageRate), time(s.billableHours) + " billable, " + amt(s.averageRate) + " per hour") : L("本期没有可计费工时", "No billable time in this period"), money(s.amount)));
      cards.push(kpi("share", L("有效计费利用率", "Billable utilization"), [pct(s.utilization)], s.utilization === null ? null : s.utilization >= GOOD_SHARE ? badge("ok", L("达标", "Healthy")) : badge("warn", L("偏低", "Low")),
        L("总工时 " + time(s.hours) + "，非计费 " + time(s.nonBillableHours), time(s.hours) + " total, " + time(s.nonBillableHours) + " non-billable")));
      if (p) {
        const usage = Math.max(p.hoursUsage || 0, p.amountUsage || 0), byMoney = (p.amountUsage || 0) >= (p.hoursUsage || 0);
        cards.push(kpi("alert", L("预算超额 / 预警", "Budget status"), [p.status === "none" ? "—" : pct(usage), p.status === "none" ? "" : L("已用" + (byMoney ? "金额" : "工时") + "上限", byMoney ? "of budget used" : "of hour limit used")], badge(p.status),
          p.status === "over" ? L("已超 ", "Over by ") + overParts(p) : p.status === "none" ? L("这个项目还没设上限", "No limit set for this project") : L("到 " + p.warn + "% 开始预警", "Alert starts at " + p.warn + "%"), "", p.status));
      } else {
        const list = [...s.over, ...s.warn];
        cards.push(kpi("alert", L("预算超额 / 预警项目", "Projects over / on alert"), [String(s.over.length), L("个超额", "over"), String(s.warn.length), L("个预警", "on alert")], badge(s.over.length ? "over" : s.warn.length ? "warn" : "ok"),
          list.length ? join(list) : L("所有项目都在上限以内", "Every project is within its limits"), "", s.over.length ? "over" : ""));
      }
      const byHours = !s.limitedAmount && s.limitedHours;
      const left = byHours ? s.remainingHours : s.remainingAmount, extra = byHours ? s.overHours : s.overAmount, show = byHours ? time : big;
      cards.push(!s.limitedAmount && !s.limitedHours
        ? kpi("left", L("剩余可用预算额度", "Budget remaining"), ["—"], badge("none"), L("在「项目上限」里填写后显示", "Set limits under Project limits"))
        : kpi("left", byHours ? L("剩余可用工时额度", "Hours remaining") : L("剩余可用预算额度", "Budget remaining"), byHours ? [hrs(left), L("小时", "h")] : [big(left), state.currency], extra ? badge("over", L("另超 ", "Over ") + show(extra)) : null,
          L("上限合计 ", "Limits total ") + (byHours ? time(s.limitHours) : big(s.limitAmount)) + (p ? "" : L("，超额不与剩余相抵", ", overage not netted")), byHours ? time(left) : money(left), ""));
      U.clear(kpiRow).append(...cards);
    }
    function insight() {
      const since = p => day(p.over[0].date);
      if (project) {
        const p = byName(project);
        if (p.status === "none") return L("还没设上限，曲线只显示累计费用。", "No limit set, so the chart shows accumulated fees only.");
        if (p.status === "over") return p.over.length ? L(since(p) + "起超出上限，已超 " + overParts(p) + "。", "Over the limit since " + since(p) + ", by " + overParts(p) + ".") : L("前期已用完上限，已超 " + overParts(p) + "。", "The limit was used up earlier; over by " + overParts(p) + ".");
        const m = (p.amountUsage ?? -1) >= (p.hoursUsage ?? -1);
        return L("已用" + (m ? "金额" : "工时") + "上限的 " + pct(m ? p.amountUsage : p.hoursUsage) + "，还剩 " + (m ? money(p.remainingAmount) : time(p.remainingHours)) + "。", pct(m ? p.amountUsage : p.hoursUsage) + " of the " + (m ? "budget" : "hour limit") + " used, " + (m ? money(p.remainingAmount) : time(p.remainingHours)) + " left.");
      }
      const over = result.projects.filter(p => p.status === "over"), warn = result.projects.filter(p => p.status === "warn"), out = [];
      if (over.length) out.push(over[0].over.length ? L(over[0].project + " " + since(over[0]) + "起超出上限，已超 " + overParts(over[0]), over[0].project + " over its limit since " + since(over[0]) + " by " + overParts(over[0])) : L(over[0].project + "已超 " + overParts(over[0]), over[0].project + " is over by " + overParts(over[0])));
      if (over.length > 1) out.push(L("另有 " + (over.length - 1) + " 个项目超额", (over.length - 1) + " more over the limit"));
      if (warn.length) out.push(L(join(warn.map(p => p.project), 2) + "已到预警线", join(warn.map(p => p.project), 2) + " at the alert level"));
      if (!out.length) return result.projects.some(p => p.status === "ok") ? L("所有项目都在上限以内。", "Every project is within its limits.") : L("还没有项目设上限。", "No project has a limit yet.");
      return out.join(L("；", "; ")) + L("。", ".");
    }
    function drawChart() {
      const data = B.series(result, { project, grain, metric, asOf: today }), money$ = metric === "amount";
      U.clear(chartHead).append(
        h("div", { class: "chart-title" }, [raw("h2", "", money$ ? L("累计工时费用与预算上限", "Accumulated fees against budget") : L("累计可计费工时与工时上限", "Accumulated hours against limit")), raw("p", "", insight(), { id: "insight", title: insight() })]),
        h("div", { class: "chart-tools" }, [
          segmented(L("曲线内容", "Measure"), [["amount", L("金额", "Fees")], ["hours", L("工时", "Hours")]], metric, v => { metric = v; render(); }, "metric"),
          segmented(L("时间间隔", "Interval"), [["day", L("按日", "Daily")], ["week", L("按周", "Weekly")]], grain, v => { grain = v; render(); }, "grain"),
          segmented(L("显示方式", "Display"), [["chart", L("曲线", "Chart")], ["table", L("表格", "Table")]], asTable ? "table" : "chart", v => { asTable = v === "table"; render(); }, "display")
        ]));
      const q = n => money$ ? amt(n) : hrs(n), live = data.points.slice(0, Math.max(1, data.count));
      chartHost.hidden = asTable;
      chartTable.hidden = !asTable;
      U.clear(chartTable);
      if (asTable) chartTable.append(table([
        { label: grain === "week" ? L("周", "Week") : L("日期", "Date"), value: r => r.start === r.end ? r.start : r.start + L(" 至 ", " to ") + r.end },
        { label: L("工时", "Hours"), num: true, value: r => hrs(r.hours) }, { label: L("可计费工时", "Billable"), num: true, value: r => hrs(r.billableHours) }, { label: L("计费额", "Billed"), num: true, value: r => amt(r.amount) },
        { label: money$ ? L("累计费用", "Total fees") : L("累计可计费", "Total billable"), num: true, value: r => q(r.value), red: r => r.over > 0 && !!project }, { label: L("累计占比", "Billable share"), num: true, value: r => pct(r.share) },
        { label: L("剩余", "Remaining"), num: true, value: r => r.remaining === null ? "—" : q(r.remaining) }, { label: L("超额", "Over"), num: true, value: r => q(r.over), red: r => r.over > 0 }
      ], [...live].reverse(), "scroll", L("趋势数据", "Trend data")));
      const key = (cls, text) => h("span", {}, [h("i", { class: "key " + cls }), raw("span", "", text)]);
      const unlimited = project ? [] : result.projects.filter(p => (money$ ? p.limitAmount : p.limitHours) === null && p.billableHours > 0).map(p => p.project), remarks = [];
      if (data.limit !== null && unlimited.length) remarks.push(L(join(unlimited) + "没设" + (money$ ? "金额" : "工时") + "上限，用量计入曲线、不计入上限", join(unlimited) + ": no " + (money$ ? "budget" : "hour limit") + ", counted in the line but not in the limit"));
      if (data.opening) remarks.push(L("含本期之前已用 " + (money$ ? money(data.opening) : time(data.opening)), "Includes " + (money$ ? money(data.opening) : time(data.opening)) + " used before this period"));
      U.clear(chartFoot).append(h("div", { class: "legend" }, [
        key("is-fee", money$ ? L("累计费用", "Accumulated fees") : L("累计可计费工时", "Accumulated billable hours")), key("is-share", L("可计费占比", "Billable share")),
        data.limit === null ? null : key("is-limit", money$ ? L("金额上限", "Budget") : L("工时上限", "Hour limit")),
        data.warn === null ? null : key("is-warn", L("预警线", "Alert level")),
        data.points.some(p => p.over > 0) ? key("is-over", L("超出上限", "Over limit")) : null
      ]), raw("p", "coverage", remarks.join(L("；", "; "))));
      chart.update(data);
    }
    function quotaTable(list, cls = "") {
      return table([
        { label: L("项目", "Project"), cls: "name-cell", value: p => h("button", { type: "button", class: "link-name", "data-key": "row:" + p.project, onclick: () => choose(project === p.project ? "" : p.project) }, [raw("span", "", p.project), p.client ? raw("small", "", p.client) : null]) },
        { label: L("工时（已用 / 上限）", "Hours (used / limit)"), value: p => meter(p.usedHours, p.limitHours, p.hoursUsage, p.warn, hrs) },
        { label: L("金额（已用 / 上限）", "Fees (used / budget)"), value: p => meter(p.usedAmount, p.limitAmount, p.amountUsage, p.warn, big) },
        { label: L("剩余或超额", "Left or over"), num: true, cls: "left-cell", value: balance },
        { label: L("状态", "Status"), cls: "status-cell", value: p => badge(p.status) }
      ], list, "plain " + cls);
    }
    function drawLower() {
      const p = project ? byName(project) : null;
      let left;
      if (p && p.over.length) {
        left = card("over-card", [
          head(L("超额明细", "Over-limit entries"), [raw("span", "scope", L("共 " + p.over.length + " 条，合计超 ", p.over.length + " entries, over by ") + overParts(p)), button("查看全部", "View all", () => go("over"), "text", "over-all")]),
          overTable([...p.over].reverse().slice(0, TOP), "plain")
        ]);
      } else {
        const top = result.projects.slice(0, TOP), list = p && !top.includes(p) ? [...top.slice(0, TOP - 1), p] : top;
        left = card("quota-card", [
          head(L("项目额度", "Project budgets"), [button("全部 " + result.projects.length + " 个项目", "All " + result.projects.length + " projects", () => go("limits"), "text", "quota-all")]),
          quotaTable(list.map(x => ({ ...x, rowClass: x.project === project ? "is-current" : "" })))
        ]);
      }
      const names = billable().map(x => [x.project, x.project]);
      let body;
      if (!names.length) body = raw("p", "empty", L("本期没有可计费工时，暂时没有对账单。", "No billable time in this period, so there is no statement yet."));
      else {
        const s = client(), line = (k, v) => h("div", {}, [raw("dt", "", k), raw("dd", "", v)]);
        body = h("div", { class: "statement-brief" }, [
          h("div", {}, [
            h("dl", {}, [line(L("客户", "Client"), s.client || "—"), line(L("账期", "Period"), day(s.period.start) + L(" 至 ", " – ") + day(s.period.end)), line(L("工时合计", "Hours"), time(s.hours)), line(L("服务费用", "Fee"), money(s.amount))]),
            h("div", { class: "actions" }, [button("打印对账单", "Print", () => print("client"), "primary small", "brief-print"), button("导出表格", "Excel", () => exportClient("xlsx"), "small", "brief-xlsx"), button("预览", "Preview", () => go("statement"), "small", "brief-open")])
          ]),
          U.panda("panda")
        ]);
      }
      U.clear(lower).append(left, card("brief-card", [
        head(L("客户工时对账单", "Client statement"), names.length ? [select(names, target, L("对账单项目", "Statement project"), v => { target = v; if (project) project = v; render(); }, { "data-key": "brief-project", class: "mini-select" })] : []), body
      ]));
    }

    // ---------- 工时记录 ----------
    function drawEntries() {
      const yes = [["是", L("计费", "Billable")], ["否", L("不计费", "Non-billable")]];
      const lists = h("div", {}, [
        h("datalist", { id: "known-people" }, [...new Set(state.entries.map(e => e.person))].map(v => h("option", { value: v }))),
        h("datalist", { id: "known-projects" }, result.projects.map(p => h("option", { value: p.project })))
      ]);
      const inDate = control("date", today < state.period.start || today > state.period.end ? state.period.end : today, L("日期", "Date"), null, { id: "new-date" });
      const inPerson = control("text", "", L("人员", "Person"), null, { id: "new-person", list: "known-people", maxlength: 200 });
      const inProject = control("text", project, L("项目", "Project"), null, { id: "new-project", list: "known-projects", maxlength: 200 });
      const inHours = control("number", "", L("工时", "Hours"), null, { id: "new-hours", min: 0, max: 24 });
      const inRate = control("number", "", L("小时单价", "Hourly rate"), null, { id: "new-rate", min: 0 });
      const inType = select(yes, "是", L("是否计费", "Billable"), null, { id: "new-billable" });
      inPerson.addEventListener("change", () => { const last = state.entries.filter(e => e.person === inPerson.value.trim()).at(-1); if (last && !inRate.value) inRate.value = last.rate; });
      const form = h("form", { class: "add-form" }, [
        field(L("日期", "Date"), inDate), field(L("人员", "Person"), inPerson), field(L("项目", "Project"), inProject, "grow"), field(L("工时", "Hours"), inHours, "short"), field(L("小时单价", "Hourly rate"), inRate, "short"), field(L("是否计费", "Billable"), inType, "short"),
        h("button", { type: "submit", class: "btn primary" }, raw("span", "", L("添加工时", "Add entry")))
      ]);
      form.addEventListener("submit", e => {
        e.preventDefault();
        const row = { date: inDate.value, person: inPerson.value, project: inProject.value, hours: inHours.value, rate: inRate.value, billable: inType.value };
        if (!commit(d => {
          try { B.normalizeState({ ...d, entries: [row] }); } catch (error) { throw Error(error.message.replace(/^第1行/, "")); }
          d.entries.push(row);
        }, { form: true })) return;
        const at = byName(row.project.trim());
        U.notice(L("已添加 1 条工时", "1 entry added") + (at && at.status === "over" ? L("，" + at.project + "已超额 " + overParts(at), ". " + at.project + " is over by " + overParts(at)) : ""));
      });
      const listed = h("div", {}), search = control("search", keyword, L("查找", "Search"), null, { id: "entry-search", placeholder: L("查找人员或项目", "Find a person or project") });
      search.addEventListener("input", () => { keyword = search.value; page = 0; list(); });
      const overAt = new Map(result.projects.flatMap(p => p.over.map(r => [r.index, r])));
      const scope = state.entries.map((e, index) => ({ ...e, index })).filter(e => !project || e.project === project);
      const inside = scope.filter(e => e.date >= state.period.start && e.date <= state.period.end);
      const edit = (index, k) => v => commit(d => { d.entries[index][k] = v; }, { later: true });
      function list() {
        const key = keyword.trim().toLowerCase();
        const rows = (everything ? scope : inside).filter(e => !key || (e.person + "\n" + e.project).toLowerCase().includes(key)).sort((a, b) => b.date.localeCompare(a.date) || b.index - a.index);
        page = Math.min(page, Math.max(0, Math.ceil(rows.length / PAGE) - 1));
        const cell = (e, k, type, label, more = {}) => control(type, e[k], label, edit(e.index, k), { "data-key": "e" + e.index + k, ...more });
        const add = (from, f) => Math.round(from.reduce((n, e) => n + f(e), 0) * 100) / 100, paid = rows.filter(e => e.billable === "是"), fee = e => Math.round(Number((e.hours * e.rate * 100).toFixed(4))) / 100;
        const totals = rows.length ? L("共 " + rows.length + " 条，工时 " + time(add(rows, e => e.hours)) + "，可计费 " + time(add(paid, e => e.hours)) + "，服务费用 " + money(add(paid, fee)), rows.length + " entries, " + time(add(rows, e => e.hours)) + " total, " + time(add(paid, e => e.hours)) + " billable, " + money(add(paid, fee)) + " in fees") : "";
        U.clear(listed).append(raw("p", "scope list-total", totals), rows.length ? table([
          { label: L("日期", "Date"), cls: "w-date", value: e => cell(e, "date", "date", L("日期", "Date")) },
          { label: L("人员", "Person"), value: e => cell(e, "person", "text", L("人员", "Person"), { maxlength: 200 }) },
          { label: L("项目", "Project"), cls: "w-wide", value: e => cell(e, "project", "text", L("项目", "Project"), { maxlength: 200, list: "known-projects" }) },
          { label: L("工时", "Hours"), cls: "w-num", value: e => cell(e, "hours", "number", L("工时", "Hours"), { min: 0, max: 24 }) },
          { label: L("小时单价", "Hourly rate"), cls: "w-num", value: e => cell(e, "rate", "number", L("小时单价", "Hourly rate"), { min: 0 }) },
          { label: L("是否计费", "Billable"), value: e => select(yes, e.billable, L("是否计费", "Billable"), edit(e.index, "billable"), { "data-key": "e" + e.index + "billable" }) },
          { label: L("服务费用", "Fee"), num: true, value: e => e.billable === "是" ? amt(fee(e)) : "—" },
          { label: L("上限", "Limit"), value: e => overAt.has(e.index) ? badge("over") : "" },
          { label: "", value: e => button("删除", "Delete", () => commit(d => { d.entries.splice(e.index, 1); }), "small", "del" + e.index) }
        ], rows.slice(page * PAGE, (page + 1) * PAGE), "entry-table") : raw("p", "empty", L("没有符合条件的工时", "No matching entries")), pager(rows.length, n => { page = n; list(); }));
      }
      list();
      const outside = scope.length - inside.length;
      const mode = select([["replace", L("替换现有记录", "Replace entries")], ["append", L("追加到后面", "Add to entries")]], importMode, L("导入方式", "Import mode"), v => { importMode = v; }, { class: "mini-select", id: "import-mode" });
      U.clear(panes.entries).append(similarCard(), card("", [
        head(L("添加工时", "Add time")), form, lists
      ]), card("", [
        head(L("工时明细", "Entries"), [search,
          outside ? h("label", { class: "check" }, [Object.assign(control("checkbox", "", L("显示账期外的记录", "Show entries outside the period"), null, { id: "show-all", "data-key": "show-all" }), { checked: everything, onchange: e => { everything = e.target.checked; page = 0; render(); } }), raw("span", "", L("含账期外 " + outside + " 条", "Include " + outside + " outside period"))]) : null,
          mode, button("导入表格", "Import", () => openTable("entries"), "small"), button("下载模板", "Template", entryTemplate, "small"), button("清空重填", "Clear all", clearAll, "small")]),
        listed
      ]));
    }
    function clearAll() {
      const wasSample = sample;
      if (!commit(d => { d.entries = []; if (wasSample) { d.projects = []; d.costs = []; d.issuer = ""; } })) return;
      sample = false; project = ""; target = "";
      render();
      U.notice(L("已清空，可点「撤销」找回", "Cleared. Use Undo to bring it back."));
    }

    // ---------- 项目上限 ----------
    function similarCard() {
      if (!result.similar.length) return "";
      return card("similar-card", result.similar.map(group => h("div", { class: "similar" }, [
        raw("span", "", L("项目名写法接近：", "Similar project names: ") + group.map(n => "“" + n + "”").join(L("、", ", ")) + L("，目前分开计算。", ". They are counted separately.")),
        h("div", { class: "actions" }, group.map(name => button("合并为“" + name + "”", "Merge into “" + name + "”", () => commit(d => { Object.assign(d, B.mergeProjects(d, group, name)); }), "small")))
      ])));
    }
    function drawLimits() {
      const order = new Map(state.projects.map((p, i) => [p.project, i])), rows = [...result.projects].sort((a, b) => (order.get(a.project) ?? 1e6) - (order.get(b.project) ?? 1e6) || a.project.localeCompare(b.project));
      const set = (name, key) => v => commit(d => {
        let row = d.projects.find(p => p.project === name);
        if (!row) d.projects.push(row = { project: name, client: "", hours: null, amount: null, warn: B.WARN, basis: "period" });
        row[key] = v;
      }, { later: true });
      const rename = name => v => {
        const to = v.trim();
        if (to === name) return;
        const from = project === name, goal = target === name;
        if (commit(d => { if (!to) throw Error("请填写项目"); if (has(to)) throw Error(L("已经有叫“" + to + "”的项目", "A project named “" + to + "” already exists")); Object.assign(d, B.mergeProjects(d, [name], to)); }, { later: true })) { if (from) project = to; if (goal) target = to; }
      };
      const basis = [["period", L("每期", "Per period")], ["total", L("项目累计", "Project total")]];
      const box = (p, k, type, label, more = {}) => control(type, k === "warn" ? p.warn : k === "hours" ? p.limitHours : k === "amount" ? p.limitAmount : p[k], label, k === "project" ? rename(p.project) : set(p.project, k), { "data-key": "l" + p.project + k, ...more });
      const grid = rows.length ? table([
        { label: L("项目", "Project"), cls: "w-wide", value: p => box(p, "project", "text", L("项目", "Project"), { maxlength: 200 }) },
        { label: L("客户", "Client"), cls: "w-client", value: p => box(p, "client", "text", L("客户", "Client"), { maxlength: 200 }) },
        { label: L("工时上限", "Hour limit"), cls: "w-num", value: p => box(p, "hours", "number", L("工时上限", "Hour limit"), { min: 0, placeholder: L("不设", "None") }) },
        { label: L("金额上限", "Budget"), cls: "w-money", value: p => box(p, "amount", "number", L("金额上限", "Budget"), { min: 0, placeholder: L("不设", "None") }) },
        { label: L("预警 %", "Alert %"), cls: "w-num", value: p => box(p, "warn", "number", L("预警百分比", "Alert percentage"), { min: 1, max: 100 }) },
        { label: L("上限算法", "Limit basis"), value: p => select(basis, p.basis, L("上限算法", "Limit basis"), set(p.project, "basis"), { "data-key": "l" + p.project + "basis" }) },
        { label: L("计费工时", "Billable hours"), num: true, value: p => hrs(p.usedHours) },
        { label: L("服务费用", "Fees"), num: true, value: p => big(p.usedAmount) },
        { label: L("剩余或超额", "Left or over"), num: true, value: balance },
        { label: L("状态", "Status"), value: p => badge(p.status) },
        { label: "", value: p => order.has(p.project) ? button(p.rows.length || state.entries.some(e => e.project === p.project) ? "清除上限" : "移除", p.rows.length || state.entries.some(e => e.project === p.project) ? "Clear limit" : "Remove", () => commit(d => { d.projects = d.projects.filter(x => x.project !== p.project); }), "small") : "" }
      ], rows.map(p => ({ ...p, rowClass: p.status === "over" ? "is-over" : "" })), "entry-table limit-table") : raw("p", "empty", L("还没有项目", "No projects yet"));

      const nName = control("text", "", L("项目", "Project"), null, { id: "limit-project", maxlength: 200 }), nClient = control("text", "", L("客户", "Client"), null, { id: "limit-client", maxlength: 200 }), nHours = control("number", "", L("工时上限", "Hour limit"), null, { id: "limit-hours", min: 0 }), nAmount = control("number", "", L("金额上限", "Budget"), null, { id: "limit-amount", min: 0 }), nWarn = control("number", B.WARN, L("预警百分比", "Alert percentage"), null, { id: "limit-warn", min: 1, max: 100 });
      const form = h("form", { class: "add-form" }, [
        field(L("项目", "Project"), nName, "grow"), field(L("客户", "Client"), nClient), field(L("工时上限", "Hour limit"), nHours, "short"), field(L("金额上限", "Budget"), nAmount, "short"), field(L("预警 %", "Alert %"), nWarn, "short"),
        h("button", { type: "submit", class: "btn primary" }, raw("span", "", L("添加项目", "Add project")))
      ]);
      form.addEventListener("submit", e => {
        e.preventDefault();
        const row = { project: nName.value, client: nClient.value, hours: nHours.value, amount: nAmount.value, warn: nWarn.value, basis: "period" };
        if (commit(d => { if (has(row.project.trim())) throw Error(L("这个项目已经在表里，直接改那一行就行", "This project is already in the table. Edit its row.")); d.projects.push(row); }, { form: true })) U.notice(L("已添加项目", "Project added"));
      });
      const people = [...new Set([...state.entries.map(e => e.person), ...state.costs.map(c => c.person)])].sort((a, b) => a.localeCompare(b)), cost = new Map(state.costs.map(c => [c.person, c.cost]));
      const setCost = person => v => commit(d => { d.costs = d.costs.filter(c => c.person !== person); if (String(v).trim() !== "") d.costs.push({ person, cost: v }); }, { later: true });
      const basic = key => v => commit(d => { d[key] = v; }, { later: true });
      U.clear(panes.limits).append(similarCard(), card("", [
        head(L("项目工时与金额上限", "Project hour limits and budgets"), [button("导入上限", "Import", () => openTable("limits"), "small"), button("下载模板", "Template", limitTemplate, "small"), button("导出上限", "Export", exportLimits, "small")]),
        grid, form
      ]), h("div", { class: "two-col" }, [
        card("", [head(L("对账单信息", "Statement details")), h("div", { class: "pair" }, [
          field(L("服务方", "Service provider"), control("text", state.issuer, L("服务方", "Service provider"), basic("issuer"), { id: "issuer", maxlength: 200, "data-key": "issuer" })),
          field(L("币种", "Currency"), control("text", state.currency, L("币种", "Currency"), basic("currency"), { id: "currency", maxlength: 20, "data-key": "currency" }))
        ])]),
        card("", [head(L("人员内部成本", "Internal cost per person"), [raw("span", "scope", L("只进内部预算核对单", "Internal sheet only"))]),
          people.length ? h("div", { class: "cost-grid" }, people.map(p => field(p, control("number", cost.get(p) ?? "", p + L(" 每小时成本", " cost per hour"), setCost(p), { min: 0, "data-key": "c" + p, placeholder: L("每小时成本", "Cost per hour") })))) : raw("p", "empty", L("还没有人员", "No people yet"))])
      ]));
    }

    // ---------- 超额明细 ----------
    function overTable(rows, cls = "") {
      return table([
        { label: L("日期", "Date"), value: r => r.date }, { label: L("人员", "Person"), cls: "who", value: r => r.person },
        { label: L("工时", "Hours"), num: true, value: r => hrs(r.hours) }, { label: L("服务费用", "Fee"), num: true, value: r => amt(r.amount) },
        { label: L("超额工时", "Hours over"), num: true, value: r => r.overHours ? hrs(r.overHours) : "—", red: r => r.overHours > 0 },
        { label: L("超额金额", "Amount over"), num: true, value: r => r.overAmount ? amt(r.overAmount) : "—", red: r => r.overAmount > 0 },
        { label: L("累计工时", "Running hours"), num: true, cls: "wide-only", value: r => hrs(r.usedHours) }, { label: L("累计金额", "Running fees"), num: true, cls: "wide-only", value: r => amt(r.usedAmount) }
      ], rows, cls);
    }
    function drawOver() {
      const list = project ? [byName(project)] : result.projects, over = list.filter(p => p.status === "over"), warn = list.filter(p => p.status === "warn");
      const facts = p => h("div", { class: "facts" }, [
        p.limitHours === null ? null : h("div", {}, [raw("span", "", L("工时 已用 / 上限", "Hours used / limit")), raw("strong", p.overHours ? "is-red" : "", hrs(p.usedHours) + " / " + hrs(p.limitHours)), raw("small", p.overHours ? "is-red" : "", p.overHours ? L("超 ", "Over ") + time(p.overHours) : L("剩 ", "Left ") + time(p.remainingHours))]),
        p.limitAmount === null ? null : h("div", {}, [raw("span", "", L("金额 已用 / 上限", "Fees used / budget")), raw("strong", p.overAmount ? "is-red" : "", amt(p.usedAmount) + " / " + amt(p.limitAmount)), raw("small", p.overAmount ? "is-red" : "", p.overAmount ? L("超 ", "Over ") + money(p.overAmount) : L("剩 ", "Left ") + money(p.remainingAmount))])
      ]);
      const pane = U.clear(panes.over);
      for (const p of over) pane.append(card("over-card", [
        h("div", { class: "card-head" }, [h("div", { class: "project-title" }, [raw("h2", "", p.project), p.client ? raw("span", "scope", p.client) : null, badge("over")]), h("div", { class: "head-tools" }, [button("看走势", "View trend", () => { project = p.project; go("dashboard"); }, "small"), button("改上限", "Edit limit", () => go("limits"), "small"), button("导出明细", "Export", () => exportOver([p]), "small")])]),
        facts(p), p.over.length ? overTable(p.over) : raw("p", "empty", L("超额发生在本期之前，本期没有新增。", "The overage happened before this period."))
      ]));
      if (warn.length) pane.append(card("", [head(L("接近上限", "Close to the limit")), quotaTable(warn)]));
      if (!over.length && !warn.length) pane.append(card("", raw("p", "empty", L("本期没有超额或预警的项目。", "No project is over or on alert in this period."))));
    }

    // ---------- 对账单 ----------
    const client = () => B.clientStatement(result, target, { showLimit });
    const internal = () => B.internalSheet(result, target);
    const meta = pairs => h("dl", { class: "paper-meta" }, pairs.filter(x => x[1]).map(x => h("div", {}, [raw("dt", "", x[0]), raw("dd", "", x[1])])));
    function clientPaper(s) {
      const a = s.agreed, rows = [];
      if (a && a.hours !== null) rows.push({ name: L("工时（小时）", "Hours"), f: hrs, limit: a.hours, before: a.openingHours, now: s.hours, left: a.remainingHours, over: a.overHours });
      if (a && a.amount !== null) rows.push({ name: L("金额（", "Fees (") + s.currency + L("）", ")"), f: amt, limit: a.amount, before: a.openingAmount, now: s.amount, left: a.remainingAmount, over: a.overAmount });
      const total = a && a.basis === "total";
      return h("article", { class: "paper" }, [
        h("div", { class: "paper-head" }, [raw("h1", "", L("工时对账单", "Timesheet statement")), s.issuer ? raw("p", "", s.issuer) : null]),
        meta([[L("客户", "Client"), s.client], [L("项目", "Project"), s.project], [L("账期", "Period"), s.period.start + L(" 至 ", " to ") + s.period.end], [L("币种", "Currency"), s.currency]]),
        h("div", { class: "paper-total" }, [h("div", {}, [raw("span", "", L("工时合计", "Total hours")), raw("strong", "", time(s.hours))]), h("div", {}, [raw("span", "", L("服务费用合计", "Total fee")), raw("strong", "", money(s.amount))])]),
        rows.length ? raw("h2", "", L("约定上限", "Agreed limit")) : null,
        rows.length ? table([
          { label: "", value: r => r.name }, { label: total ? L("项目约定", "Project limit") : L("本期约定", "Period limit"), num: true, value: r => r.f(r.limit) },
          ...(total ? [{ label: L("前期已用", "Used earlier"), num: true, value: r => r.f(r.before) }] : []),
          { label: L("本期使用", "This period"), num: true, value: r => r.f(r.now) }, { label: L("剩余", "Remaining"), num: true, value: r => r.f(r.left) }, { label: L("超出", "Over"), num: true, value: r => r.f(r.over), red: r => r.over > 0 }
        ], rows) : null,
        raw("h2", "", L("工时明细", "Entries")),
        table([
          { label: L("日期", "Date"), value: r => r.date }, { label: L("人员", "Person"), cls: "who", value: r => r.person }, { label: L("工时", "Hours"), num: true, value: r => hrs(r.hours) }, { label: L("小时单价", "Hourly rate"), num: true, value: r => amt(r.rate) }, { label: L("服务费用", "Fee"), num: true, value: r => amt(r.amount) }
        ], s.rows),
        s.over.length ? raw("h2", "", L("超出约定的工时", "Time beyond the agreed limit")) : null,
        s.over.length ? table([
          { label: L("日期", "Date"), value: r => r.date }, { label: L("人员", "Person"), cls: "who", value: r => r.person }, { label: L("工时", "Hours"), num: true, value: r => hrs(r.hours) },
          ...(a.hours !== null ? [{ label: L("超出工时", "Hours over"), num: true, value: r => hrs(r.overHours), red: r => r.overHours > 0 }] : []), ...(a.amount !== null ? [{ label: L("超出金额", "Amount over"), num: true, value: r => amt(r.overAmount), red: r => r.overAmount > 0 }] : [])
        ], s.over) : null,
        h("div", { class: "sign" }, [raw("span", "", L("服务方：", "Provider:")), raw("span", "", L("客户确认：", "Client approval:")), raw("span", "", L("日期：", "Date:"))])
      ]);
    }
    function internalPaper(s) {
      const v = (x, f) => x === null ? "—" : f(x), box = (k, x, red) => h("div", {}, [raw("span", "", k), raw("strong", red ? "is-red" : "", x)]);
      return h("article", { class: "paper is-internal" }, [
        h("div", { class: "paper-head" }, [raw("h1", "", L("内部预算核对单", "Internal budget sheet")), badge(s.status)]),
        meta([[L("项目", "Project"), s.project], [L("客户", "Client"), s.client], [L("账期", "Period"), s.period.start + L(" 至 ", " to ") + s.period.end], [L("币种", "Currency"), s.currency], [L("上限算法", "Limit basis"), s.basis === "total" ? L("项目累计", "Project total") : L("每期", "Per period")]]),
        h("div", { class: "paper-total is-four" }, [box(L("服务费用", "Fee"), amt(s.amount)), box(L("内部成本", "Internal cost"), v(s.cost, amt)), box(L("毛利", "Gross profit"), v(s.margin, amt), s.margin < 0), box(L("毛利率", "Margin"), pct(s.marginRate), s.margin < 0)]),
        s.missingCost.length ? raw("p", "paper-note", L(join(s.missingCost) + "没填每小时成本，成本和毛利未计算。", "Cost per hour missing for " + join(s.missingCost) + ", so cost and margin are not calculated.")) : null,
        table([
          { label: "", value: r => r.name }, { label: L("上限", "Limit"), num: true, value: r => v(r.limit, r.f) }, { label: L("已用", "Used"), num: true, value: r => r.f(r.used) }, { label: L("使用率", "Usage"), num: true, value: r => pct(r.usage) }, { label: L("剩余", "Remaining"), num: true, value: r => v(r.left, r.f) }, { label: L("超额", "Over"), num: true, value: r => r.f(r.over), red: r => r.over > 0 }
        ], [{ name: L("可计费工时（小时）", "Billable hours"), f: hrs, limit: s.limitHours, used: s.usedHours, usage: s.hoursUsage, left: s.remainingHours, over: s.overHours }, { name: L("金额（", "Fees (") + s.currency + L("）", ")"), f: amt, limit: s.limitAmount, used: s.usedAmount, usage: s.amountUsage, left: s.remainingAmount, over: s.overAmount }]),
        raw("h2", "", L("人员汇总", "People")),
        table([
          { label: L("人员", "Person"), cls: "who", value: r => r.person }, { label: L("总工时", "Hours"), num: true, value: r => hrs(r.hours) }, { label: L("可计费", "Billable"), num: true, value: r => hrs(r.billableHours) }, { label: L("利用率", "Utilization"), num: true, value: r => pct(r.utilization) }, { label: L("服务费用", "Fee"), num: true, value: r => amt(r.amount) }, { label: L("内部成本", "Internal cost"), num: true, value: r => v(r.cost, amt) }
        ], s.people),
        s.over.length ? raw("h2", "", L("超额明细", "Over-limit entries")) : null, s.over.length ? overTable(s.over) : null
      ]);
    }
    function drawStatement() {
      const names = billable().map(p => [p.project, p.project]), pane = U.clear(panes.statement);
      const file = card("archive-card", [
        head(L("本机存档", "Local backup"), [button("保存存档", "Save backup", saveArchive, "small primary", "archive-save"), button("还原存档", "Restore", () => pickArchive.click(), "small", "archive-open")]),
        raw("p", "scope", L("一个文件装下全部工时、上限、人员成本和当前筛选，断网也能还原。", "One file holds all entries, limits, costs and the current filters. It restores offline."))
      ]);
      if (!names.length) { pane.append(card("", raw("p", "empty", L("本期没有可计费工时。换个账期，或先添加工时。", "No billable time in this period. Change the period or add entries."))), file); return; }
      const limitBox = Object.assign(control("checkbox", "", L("显示约定上限", "Show agreed limit"), null, { id: "show-limit", "data-key": "show-limit" }), { checked: showLimit, onchange: e => { showLimit = e.target.checked; render(); } });
      pane.append(h("div", { class: "statement-bar" }, [
        raw("span", "delay-label", L("项目", "Project")), select(names, target, L("对账单项目", "Statement project"), v => { target = v; if (project) project = v; render(); }, { id: "statement-project", "data-key": "statement-project", class: "scope-select" })
      ]), h("div", { class: "two-col is-papers" }, [
        card("paper-card", [head(L("给客户：工时对账单", "For the client: statement"), [h("label", { class: "check" }, [limitBox, raw("span", "", L("显示约定上限", "Show agreed limit"))])]),
          h("div", { class: "actions" }, [button("打印或存 PDF", "Print or PDF", () => print("client"), "small primary", "client-print"), button("Excel", "Excel", () => exportClient("xlsx"), "small", "client-xlsx"), button("CSV", "CSV", () => exportClient("csv"), "small", "client-csv"), button("复制文字", "Copy text", copyClient, "small", "client-copy")]),
          h("div", { class: "paper-frame" }, clientPaper(client()))]),
        card("paper-card", [head(L("内部用：预算核对单", "Internal: budget sheet"), []),
          h("div", { class: "actions" }, [button("打印或存 PDF", "Print or PDF", () => print("internal"), "small", "internal-print"), button("Excel", "Excel", () => exportInternal("xlsx"), "small", "internal-xlsx"), button("CSV", "CSV", () => exportInternal("csv"), "small", "internal-csv")]),
          h("div", { class: "paper-frame" }, internalPaper(internal()))])
      ]), file);
    }

    // ---------- 导出、打印、存档 ----------
    const fileName = (...parts) => parts.join("_").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 150);
    const span = () => state.period.start + "_" + state.period.end;
    const WORDS = { 是: "Yes", 否: "No", 每期: "per period", 项目累计: "project total" };
    const outward = rows => (C.en() ? root.PandaoLang.headers(rows).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, ["Billable", "Limit basis"].includes(k) ? WORDS[v] || v : k === "Period" ? String(v).replace(" 至 ", " to ") : v]))) : rows).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, U.safeCell(v)])));
    function saveBook(name, parts) {
      const book = XLSX.utils.book_new();
      for (const [title, rows] of parts) {
        if (!rows.length) continue;
        const list = outward(rows), ws = XLSX.utils.json_to_sheet(list);
        ws["!cols"] = Object.keys(list[0]).map(k => ({ wch: Math.min(40, Math.max(10, ...list.slice(0, 200).map(r => [...String(r[k] ?? "")].reduce((n, c) => n + (c > "\xff" ? 2 : 1), 2)), [...k].reduce((n, c) => n + (c > "\xff" ? 2 : 1), 2))) }));
        XLSX.utils.book_append_sheet(book, ws, title);
      }
      XLSX.writeFile(book, name + ".xlsx");
      U.notice(L("已导出 ", "Exported ") + name + ".xlsx");
    }
    function saveCsv(name, rows) {
      U.download(name + ".csv", "\uFEFF" + XLSX.utils.sheet_to_csv(XLSX.utils.json_to_sheet(outward(rows))), "text/csv;charset=utf-8");
      U.notice(L("已导出 ", "Exported ") + name + ".csv");
    }
    const clientName = () => fileName(L("客户工时对账单", "Client-statement"), target, span()), internalName = () => fileName(L("内部预算核对单", "Internal-budget-sheet"), target, span());
    function exportClient(type) {
      const s = B.clientSheets(client());
      if (type === "csv") return saveCsv(clientName(), s.rows);
      saveBook(clientName(), [[L("对账单", "Statement"), s.summary], [L("工时明细", "Entries"), s.rows], [L("超出约定", "Beyond limit"), s.over]]);
    }
    function exportInternal(type) {
      const s = B.internalSheets(internal());
      if (type === "csv") return saveCsv(internalName(), s.rows);
      saveBook(internalName(), [[L("预算核对", "Budget"), s.summary], [L("人员汇总", "People"), s.people], [L("工时明细", "Entries"), s.rows], [L("超额明细", "Over limit"), s.over]]);
    }
    async function copyClient() {
      await U.copyText(B.clientText(client(), C.en() ? "en" : "zh"));
      U.notice(L("已复制对账单文字", "Statement text copied"));
    }
    function exportOver(list) { saveBook(fileName(L("超额明细", "Over-limit"), ...list.slice(0, 1).map(p => p.project), span()), [[L("超额明细", "Over limit"), B.overRows(list, state.currency)]]); }
    function exportLimits() {
      if (!state.projects.length) throw Error("没有可导出的结果");
      saveBook(fileName(L("项目上限", "Project-limits"), today), [[L("项目上限", "Limits"), B.projectRows(state.projects)]]);
    }
    const template = () => B.normalizeState(config.build(preset, lang()));
    function limitTemplate() { saveBook(L("项目上限模板", "Project-limits-template"), [[L("项目上限", "Limits"), B.projectRows(template().projects.slice(0, 3))]]); }
    function entryTemplate() { saveBook(L("工时记录模板", "Time-entries-template"), [[L("工时记录", "Entries"), template().entries.slice(-6).map(e => ({ 日期: e.date, 人员: e.person, 项目: e.project, 工时: e.hours, 小时单价: e.rate, 是否计费: e.billable }))]]); }
    let ready = false;
    const pageTitle = () => (C.en() ? root.PandaoLang.t(config.title) : config.title) + " · PANDAO";
    function print(kind) {
      U.clear(sheet).append(kind === "internal" ? internalPaper(internal()) : clientPaper(client()));
      ready = true;
      document.title = kind === "internal" ? internalName() : clientName();
      window.print();
    }
    window.addEventListener("beforeprint", () => {
      if (ready) return;
      U.clear(sheet).append(target ? clientPaper(client()) : raw("p", "empty", L("本期没有可计费工时。", "No billable time in this period.")));
      if (target) document.title = clientName();
    });
    window.addEventListener("afterprint", () => { ready = false; document.title = pageTitle(); });

    function saveArchive() {
      U.download(fileName(L("工时预算存档", "Timesheet-backup"), today) + ".json", B.archive(state, { project, grain, metric }, new Date().toISOString()), "application/json");
      unsaved = false;
      U.notice(L("已保存存档，共 " + state.entries.length + " 条工时、" + state.projects.length + " 个项目上限", "Backup saved with " + state.entries.length + " entries and " + state.projects.length + " project limits"));
    }
    async function restore(file) {
      if (file.size > 20 * 1024 * 1024) throw Error("请选择小于20 MB的存档");
      const back = B.restore(await file.text());
      accept(B.analyze(back.state));
      sample = false; unsaved = false;
      ({ project, grain, metric } = back.view);
      target = "";
      go("dashboard");
      U.notice(L("已还原存档：" + state.entries.length + " 条工时、" + state.projects.length + " 个项目上限", "Backup restored: " + state.entries.length + " entries, " + state.projects.length + " project limits"));
    }
    function openTable(kind) { importKind = kind; pickTable.click(); }
    async function importEntries(file) {
      const data = await U.readRows(file, ["日期"], [...B.ENTRY_HEADERS, "币种"]), read = B.entriesFromRows(data.rows), append = importMode === "append", names = new Set(read.entries.map(e => e.project)), wasSample = sample;
      let moved = false;
      if (!commit(d => {
        if (append && read.currency && d.entries.length && read.currency !== d.currency) throw Error(L("表格币种是" + read.currency + "，现有记录是" + d.currency + "，不能混在一起", "The file uses " + read.currency + " but current entries use " + d.currency + "."));
        d.entries = append ? d.entries.concat(read.entries) : read.entries;
        if (!append && wasSample) { d.projects = d.projects.filter(p => names.has(p.project)); d.costs = []; d.issuer = ""; }
        if (read.currency) d.currency = read.currency;
        const inRange = read.entries.some(e => e.date >= d.period.start && e.date <= d.period.end);
        if (!inRange) {
          const dates = read.entries.map(e => e.date).sort(), last = dates.at(-1), wide = Date.parse(last) - Date.parse(dates[0]) > 366 * 86400000;
          d.period = wide ? B.periodPreset("days30", last) : { start: dates[0], end: last };
          moved = true;
        }
      })) return;
      if (!append) sample = false;
      project = ""; target = "";
      go("dashboard");
      U.notice(L("已导入 " + read.entries.length + " 条工时", "Imported " + read.entries.length + " entries") + (moved ? L("，账期改为 " + periodText(), ". Period set to " + periodText()) : "") + (read.currency ? "" : L("，币种沿用" + state.currency, ". Currency kept as " + state.currency)));
    }
    async function importLimits(file) {
      const data = await U.readRows(file, [], B.LIMIT_HEADERS);
      if (!data.headers.includes("项目") || !["工时上限", "金额上限"].some(k => data.headers.includes(k))) throw Error("表格缺少列：项目、工时上限、金额上限。请使用输入模板。");
      const list = B.projectsFromRows(data.rows), names = new Set(list.map(p => p.project)), fresh = sample && !state.entries.some(e => names.has(e.project));
      if (!commit(d => {
        if (fresh) { d.entries = []; d.projects = []; d.costs = []; d.issuer = ""; }
        d.projects = d.projects.filter(p => !names.has(p.project)).concat(list);
      })) return;
      if (fresh) sample = false;
      go("limits");
      U.notice(L("已导入 " + list.length + " 个项目的上限", "Imported limits for " + list.length + " projects"));
    }

    window.addEventListener("beforeunload", e => { if (unsaved) e.preventDefault(); });

    // ---------- 总渲染 ----------
    const draws = { dashboard: () => { drawKpis(); drawChart(); drawLower(); }, entries: drawEntries, limits: drawLimits, over: drawOver, statement: drawStatement };
    function render() {
      waiting = false;
      const key = document.activeElement && document.activeElement.getAttribute("data-key"), alerts = result.projects.filter(p => p.status === "over").length;
      current();
      for (const x of VIEWS) {
        const on = x[0] === view, tab = tabs[x[0]];
        tab.className = "nav-item" + (on ? " is-active" : "");
        tab.setAttribute("aria-selected", on);
        tab.tabIndex = on ? 0 : -1;
        U.clear(tab).append(raw("span", "", L(x[1], x[2])));
        if (x[0] === "over" && alerts) tab.append(raw("b", "count", String(alerts)));
        panes[x[0]].hidden = !on;
        if (on) for (const [node, text] of [[ui.title, L(x[1], x[2])], [ui.subtitle, L(x[3], x[4])]]) { node.setAttribute("data-user-content", ""); node.textContent = text; }
      }
      const back = button("撤销", "Undo", undo, "undo", "undo");
      back.disabled = !history.length;
      U.clear(mainTools).append(back, button("导入工时", "Import", () => { importMode = "replace"; openTable("entries"); }, "", "top-import"), view === "statement" ? "" : button("客户对账单", "Statement", () => go("statement"), "primary", "top-statement"));
      drawFilters();
      draws[view]();
      if (key) { const n = document.querySelector('[data-key="' + CSS.escape(key) + '"]'); if (n && n !== document.activeElement) n.focus({ preventScroll: true }); }
    }
    document.addEventListener("pandao-language", () => {
      // 示例原样没动过才换成对应语言，用户自己的内容不翻译
      if (pristine) {
        const at = state.projects.findIndex(p => p.project === project), period = state.period;
        state = B.normalizeState({ ...config.build(preset, lang()), period });
        result = B.analyze(state);
        project = at < 0 ? "" : state.projects[at].project;
        target = "";
      }
      history = [];
      document.title = pageTitle();
      render();
    });
    render();
    // 语言按钮由翻译层在页面就绪后插入
    document.addEventListener("DOMContentLoaded", render, { once: true });
    return { get state() { return structuredClone(state); }, get analysis() { return result; }, get view() { return { view, project, target, grain, metric }; }, go };
  }
  root.TimesheetDashboard = { start };
})(globalThis);
