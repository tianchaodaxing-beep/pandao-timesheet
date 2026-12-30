(function (root, factory) {
  const inNode = typeof module === "object" && module.exports;
  const api = factory(inNode ? require("./planning.js") : root.Planning);
  if (inNode) module.exports = api;
  else root.Budget = api;
})(globalThis, function (Planning) {
  "use strict";
  // 工时按百万分之一小时、金额按分做整数累加，避免小数误差影响是否超额的判断。
  const APP = "pandao-timesheet", FORMAT = 2, HOUR = 1e6, DAY = 86400000, WARN = 80;
  const ENTRY_HEADERS = ["日期", "人员", "项目", "工时", "小时单价", "是否计费"], LIMIT_HEADERS = ["项目", "客户", "工时上限", "金额上限", "预警百分比", "上限算法"];
  const MAX_PROJECTS = 2000, MAX_DAYS = 731, YES = "是";
  const CLIENT_COLUMNS = ["日期", "人员", "项目", "工时", "小时单价", "服务费用", "币种"];
  const CLIENT_SUMMARY = ["项目", "客户", "服务方", "账期", "币种", "工时合计", "服务费用合计", "约定工时上限", "约定金额上限", "前期已用工时", "前期已用金额", "剩余工时", "剩余金额", "超出工时", "超出金额"];
  const CLIENT_OVER = ["日期", "人员", "项目", "工时", "服务费用", "超出工时", "超出金额", "币种"];
  const CLIENT_KEYS = ["kind", "project", "client", "issuer", "currency", "period", "rows", "hours", "amount", "agreed", "over"];
  const ROW_KEYS = ["date", "person", "project", "hours", "rate", "amount"];
  const AGREED_KEYS = ["basis", "hours", "amount", "openingHours", "openingAmount", "remainingHours", "remainingAmount", "overHours", "overAmount"];
  const OVER_KEYS = ["date", "person", "project", "hours", "amount", "overHours", "overAmount"];

  const iso = n => new Date(n).toISOString().slice(0, 10);
  const toCents = n => Math.round(Number((n * 100).toFixed(4)));
  const toUnits = n => Math.round(n * HOUR);
  const percent = (a, b) => b ? Math.round(a / b * 10000) / 100 : null;
  const sum = (list, get) => list.reduce((total, item) => total + get(item), 0);

  function text(value, label, max, required = true) {
    const s = String(value ?? "").trim();
    if (!s && required) throw Error("请填写" + label);
    if (s.length > max) throw Error(label + "最多" + max + "个字符");
    return s;
  }
  function positive(value, label, max) {
    const s = String(value ?? "").trim().replace(/,/g, "");
    if (!s) return null;
    const n = /^\d*\.?\d+$/.test(s) ? Number(s) : NaN;
    if (!(n > 0) || n > max) throw Error(label + "须大于0，不设上限请留空");
    return n;
  }
  function period(value) {
    const start = iso(Planning.date(value && value.start, "账期开始日期")), end = iso(Planning.date(value && value.end, "账期结束日期"));
    if (start > end) throw Error("账期结束日期不能早于开始日期");
    if ((Date.parse(end) - Date.parse(start)) / DAY + 1 > MAX_DAYS) throw Error("账期最长731天");
    return { start, end };
  }
  function periodPreset(name, today) {
    const now = Planning.date(today, "日期"), y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)) - 1;
    if (name === "month") return { start: iso(Date.UTC(y, m, 1)), end: iso(Date.UTC(y, m + 1, 0)) };
    if (name === "last") return { start: iso(Date.UTC(y, m - 1, 1)), end: iso(Date.UTC(y, m, 0)) };
    if (name === "days30") return { start: iso(now - 29 * DAY), end: today };
    throw Error("未知账期");
  }

  function normalizeEntries(input) {
    if (!Array.isArray(input)) throw Error("工时记录格式不正确");
    if (!input.length) return [];
    try {
      return Planning.timesheets(input).details;
    } catch (error) {
      input.forEach((row, i) => {
        try { Planning.timesheets([row || {}]); } catch (e) { throw Error("第" + (i + 1) + "行" + e.message); }
      });
      throw error;
    }
  }
  function normalizeProject(row) {
    const project = text(row && row.project, "项目", 200);
    const warnText = String(row.warn ?? "").trim().replace(/%$/, "");
    const warn = warnText === "" ? WARN : Number(warnText);
    if (!(warn >= 1 && warn <= 100)) throw Error("预警百分比须为1至100之间的数字");
    const basis = String(row.basis ?? "").trim() || "period";
    if (!["period", "total"].includes(basis)) throw Error("上限算法请选择每期或项目累计");
    const amount = positive(row.amount, "金额上限", 1e13);
    return {
      project, client: text(row.client, "客户", 200, false),
      hours: positive(row.hours, "工时上限", 1e7), amount: amount === null ? null : toCents(amount) / 100, warn, basis
    };
  }
  function read(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("存档内容不完整");
    const details = normalizeEntries(input.entries);
    const list = Array.isArray(input.projects) ? input.projects : [], costs = Array.isArray(input.costs) ? input.costs : [];
    if (list.length > MAX_PROJECTS || costs.length > MAX_PROJECTS) throw Error("项目或人员最多2000个");
    const seen = new Set(), people = new Set();
    const projects = list.map(row => {
      const p = normalizeProject(row);
      if (seen.has(p.project)) throw Error("项目上限重复：" + p.project);
      seen.add(p.project);
      return p;
    });
    const rates = costs.map(row => {
      const person = text(row && row.person, "人员", 200), cost = positive(row.cost, "内部成本时薪", 1e11);
      if (people.has(person)) throw Error("人员成本重复：" + person);
      people.add(person);
      return cost === null ? null : { person, cost: toCents(cost) / 100 };
    }).filter(Boolean);
    const state = {
      currency: text(input.currency, "币种", 20), issuer: text(input.issuer, "服务方", 200, false), period: period(input.period),
      entries: details.map(({ amount, ...row }) => row), projects, costs: rates
    };
    return { state, details };
  }
  const normalizeState = input => read(input).state;

  function analyze(input) {
    const { state, details } = read(input), { start, end } = state.period;
    const settings = new Map(state.projects.map(p => [p.project, p])), costs = new Map(state.costs.map(c => [c.person, toCents(c.cost)]));
    const groups = new Map();
    const group = name => {
      if (!groups.has(name)) groups.set(name, { name, openU: 0, openC: 0, rows: [] });
      return groups.get(name);
    };
    for (const p of state.projects) group(p.project);
    details.map((row, index) => ({ row, index })).sort((a, b) => a.row.date.localeCompare(b.row.date) || a.index - b.index).forEach(({ row, index }) => {
      if (row.date > end) return;
      const u = toUnits(row.hours), c = toCents(row.amount), billable = row.billable === YES;
      if (row.date < start) {
        const set = settings.get(row.project);
        if (set && set.basis === "total" && billable) { const g = group(row.project); g.openU += u; g.openC += c; }
        return;
      }
      const cost = costs.has(row.person) ? Math.round(row.hours * costs.get(row.person)) : null;
      group(row.project).rows.push({ ...row, index, u, c, bu: billable ? u : 0, cost });
    });

    const projects = [...groups.values()].map(g => {
      const set = settings.get(g.name) || { project: g.name, client: "", hours: null, amount: null, warn: WARN, basis: "period" };
      const limU = set.hours === null ? null : toUnits(set.hours), limC = set.amount === null ? null : toCents(set.amount);
      const totalU = sum(g.rows, r => r.u), billU = sum(g.rows, r => r.bu), c = sum(g.rows, r => r.c);
      const usedU = g.openU + billU, usedC = g.openC + c, over = [];
      let runU = g.openU, runC = g.openC;
      const excess = (run, limit) => limit === null ? 0 : Math.max(0, run - limit);
      for (const r of g.rows) {
        if (!r.bu) continue;
        const beforeU = excess(runU, limU), beforeC = excess(runC, limC);
        runU += r.bu; runC += r.c;
        const overU = excess(runU, limU) - beforeU, overC = excess(runC, limC) - beforeC;
        if (overU || overC) over.push({ date: r.date, person: r.person, project: r.project, hours: r.hours, rate: r.rate, amount: r.amount, overHours: overU / HOUR, overAmount: overC / 100, usedHours: runU / HOUR, usedAmount: runC / 100, index: r.index });
      }
      const overU = excess(usedU, limU), overC = excess(usedC, limC);
      const near = (used, limit) => limit !== null && used * 100 >= limit * set.warn;
      const status = limU === null && limC === null ? "none" : overU || overC ? "over" : near(usedU, limU) || near(usedC, limC) ? "warn" : "ok";
      const missingCost = [...new Set(g.rows.filter(r => r.cost === null).map(r => r.person))];
      const cost = missingCost.length ? null : sum(g.rows, r => r.cost);
      return {
        project: g.name, client: set.client, limitHours: set.hours, limitAmount: set.amount, warn: set.warn, basis: set.basis,
        hours: totalU / HOUR, billableHours: billU / HOUR, nonBillableHours: (totalU - billU) / HOUR, amount: c / 100, utilization: percent(billU, totalU),
        openingHours: g.openU / HOUR, openingAmount: g.openC / 100, usedHours: usedU / HOUR, usedAmount: usedC / 100,
        hoursUsage: limU === null ? null : percent(usedU, limU), amountUsage: limC === null ? null : percent(usedC, limC),
        remainingHours: limU === null ? null : Math.max(0, limU - usedU) / HOUR, remainingAmount: limC === null ? null : Math.max(0, limC - usedC) / 100,
        overHours: overU / HOUR, overAmount: overC / 100, status, over,
        cost: cost === null ? null : cost / 100, margin: cost === null ? null : (c - cost) / 100, marginRate: cost === null ? null : percent(c - cost, c), missingCost,
        rows: g.rows.map(r => ({ date: r.date, person: r.person, project: r.project, hours: r.hours, rate: r.rate, billable: r.billable, amount: r.amount, cost: r.cost === null ? null : r.cost / 100, index: r.index }))
      };
    });
    const rank = { over: 0, warn: 1, ok: 2, none: 3 }, usage = p => Math.max(p.hoursUsage || 0, p.amountUsage || 0);
    projects.sort((a, b) => rank[a.status] - rank[b.status] || usage(b) - usage(a) || b.amount - a.amount || a.project.localeCompare(b.project));
    return { state, projects, similar: similarNames(projects.map(p => p.project)) };
  }

  // 写法不同但很可能是同一个项目的名字，例如多了空格或大小写不一致
  function similarNames(names) {
    const map = new Map();
    for (const name of names) {
      const key = name.normalize("NFKC").toLowerCase().replace(/[\s_\-·.]+/g, "") || name;
      map.set(key, (map.get(key) || []).concat(name));
    }
    return [...map.values()].filter(list => list.length > 1);
  }
  function find(analysis, project) {
    const found = analysis.projects.find(p => p.project === project);
    if (!found) throw Error("找不到项目：" + project);
    return found;
  }
  const scoped = (analysis, project) => project ? [find(analysis, project)] : analysis.projects;

  // 各项目额度分开相加：一个项目的剩余不会拿去抵另一个项目的超额
  function summary(analysis, project = "") {
    const list = scoped(analysis, project), money = get => sum(list, p => toCents(get(p) || 0)) / 100, time = get => sum(list, p => toUnits(get(p) || 0)) / HOUR;
    const hours = time(p => p.hours), billableHours = time(p => p.billableHours), amount = money(p => p.amount);
    const names = status => list.filter(p => p.status === status).map(p => p.project);
    return {
      project, hours, billableHours, nonBillableHours: time(p => p.nonBillableHours), amount,
      utilization: percent(billableHours, hours), averageRate: billableHours ? Math.round(amount / billableHours * 100) / 100 : null,
      over: names("over"), warn: names("warn"), ok: names("ok"), unlimited: list.filter(p => p.limitAmount === null && p.amount > 0).map(p => p.project),
      limitedAmount: list.some(p => p.limitAmount !== null), limitedHours: list.some(p => p.limitHours !== null),
      limitAmount: money(p => p.limitAmount), limitHours: time(p => p.limitHours),
      remainingAmount: money(p => p.remainingAmount), remainingHours: time(p => p.remainingHours), overAmount: money(p => p.overAmount), overHours: time(p => p.overHours)
    };
  }
  function people(analysis, project = "") {
    const map = new Map();
    for (const p of scoped(analysis, project)) for (const r of p.rows) {
      const g = map.get(r.person) || { person: r.person, u: 0, bu: 0, c: 0, cost: 0 };
      g.u += toUnits(r.hours); g.c += toCents(r.amount);
      if (r.billable === YES) g.bu += toUnits(r.hours);
      g.cost = g.cost === null || r.cost === null ? null : g.cost + toCents(r.cost);
      map.set(r.person, g);
    }
    return [...map.values()].map(g => ({
      person: g.person, hours: g.u / HOUR, billableHours: g.bu / HOUR, nonBillableHours: (g.u - g.bu) / HOUR, utilization: percent(g.bu, g.u),
      amount: g.c / 100, effectiveRate: Math.round(g.c / (g.u / HOUR)) / 100, cost: g.cost === null ? null : g.cost / 100
    })).sort((a, b) => b.amount - a.amount || a.person.localeCompare(b.person));
  }

  function buckets({ start, end }, grain) {
    const list = [], last = Date.parse(end);
    for (let from = Date.parse(start); from <= last;) {
      const weekday = (new Date(from).getUTCDay() + 6) % 7;
      const to = grain === "week" ? Math.min(last, from + (6 - weekday) * DAY) : from;
      list.push({ start: iso(from), end: iso(to) });
      from = to + DAY;
    }
    return list;
  }
  function series(analysis, { project = "", grain = "day", metric = "amount", asOf = "" } = {}) {
    if (!["day", "week"].includes(grain) || !["amount", "hours"].includes(metric)) throw Error("趋势图选项不正确");
    const list = scoped(analysis, project), { start, end } = analysis.state.period, scale = metric === "amount" ? 100 : HOUR;
    const pick = r => metric === "amount" ? toCents(r.amount) : r.billable === YES ? toUnits(r.hours) : 0;
    const limitOf = p => { const v = metric === "amount" ? p.limitAmount : p.limitHours; return v === null ? null : metric === "amount" ? toCents(v) : toUnits(v); };
    const points = buckets(analysis.state.period, grain).map(b => ({ ...b, u: 0, bu: 0, c: 0, add: new Map() }));
    const dayIndex = new Map();
    points.forEach((b, i) => { for (let d = Date.parse(b.start); d <= Date.parse(b.end); d += DAY) dayIndex.set(iso(d), i); });
    let lastEntry = "";
    list.forEach((p, k) => p.rows.forEach(r => {
      const b = points[dayIndex.get(r.date)];
      b.u += toUnits(r.hours); b.c += toCents(r.amount);
      if (r.billable === YES) b.bu += toUnits(r.hours);
      b.add.set(k, (b.add.get(k) || 0) + pick(r));
      if (r.date > lastEntry) lastEntry = r.date;
    }));
    const today = asOf && asOf >= start ? (asOf < end ? asOf : end) : "", reach = lastEntry > today ? lastEntry : today;
    const limits = list.map(limitOf), run = list.map(p => metric === "hours" ? toUnits(p.openingHours) : toCents(p.openingAmount));
    const limited = limits.some(v => v !== null), opening = sum(run, v => v);
    let allU = 0, allB = 0;
    const out = points.map(b => {
      b.add.forEach((v, k) => { run[k] += v; });
      allU += b.u; allB += b.bu;
      const overBy = [];
      let over = 0, remaining = 0;
      run.forEach((v, k) => {
        if (limits[k] === null) return;
        if (v > limits[k]) { over += v - limits[k]; overBy.push({ project: list[k].project, value: (v - limits[k]) / scale }); }
        else remaining += limits[k] - v;
      });
      return {
        start: b.start, end: b.end, hours: b.u / HOUR, billableHours: b.bu / HOUR, amount: b.c / 100,
        value: sum(run, v => v) / scale, share: percent(allB, allU), bucketShare: percent(b.bu, b.u),
        over: over / scale, remaining: limited ? remaining / scale : null, overBy, reached: b.start <= reach
      };
    });
    const count = out.filter(p => p.reached).length, crossed = out.findIndex(p => p.reached && p.over > 0);
    return {
      project, grain, metric, currency: analysis.state.currency, points: out, count, opening: opening / scale,
      limit: limited ? sum(limits, v => v || 0) / scale : null, warn: project && limited ? limits[0] * list[0].warn / 100 / scale : null, warnPercent: project ? list[0].warn : null,
      crossed: crossed < 0 ? null : crossed
    };
  }

  // ---------- 客户对账单：只放白名单里的内容 ----------
  function clientStatement(analysis, project, { showLimit = true } = {}) {
    const p = find(analysis, project), rows = p.rows.filter(r => r.billable === YES);
    if (!rows.length) throw Error("该项目本期没有可计费工时，无法生成对账单");
    const limited = showLimit && (p.limitHours !== null || p.limitAmount !== null);
    return assertClientStatement({
      kind: "client", project: p.project, client: p.client, issuer: analysis.state.issuer, currency: analysis.state.currency, period: { ...analysis.state.period },
      rows: rows.map(r => ({ date: r.date, person: r.person, project: r.project, hours: r.hours, rate: r.rate, amount: r.amount })),
      hours: p.billableHours, amount: p.amount,
      agreed: limited ? {
        basis: p.basis, hours: p.limitHours, amount: p.limitAmount, openingHours: p.openingHours, openingAmount: p.openingAmount,
        remainingHours: p.remainingHours, remainingAmount: p.remainingAmount, overHours: p.overHours, overAmount: p.overAmount
      } : null,
      over: limited ? p.over.map(r => ({ date: r.date, person: r.person, project: r.project, hours: r.hours, amount: r.amount, overHours: r.overHours, overAmount: r.overAmount })) : []
    });
  }
  function onlyKeys(object, allowed) {
    for (const key of Object.keys(object)) if (!allowed.includes(key)) throw Error("客户对账单已拦截内部字段：" + key);
  }
  function assertClientStatement(s) {
    onlyKeys(s, CLIENT_KEYS);
    onlyKeys(s.period, ["start", "end"]);
    if (s.agreed) onlyKeys(s.agreed, AGREED_KEYS);
    for (const [list, keys] of [[s.rows, ROW_KEYS], [s.over, OVER_KEYS]]) for (const r of list) {
      onlyKeys(r, keys);
      if (r.project !== s.project) throw Error("客户对账单混入其他项目：" + r.project);
      if (r.date < s.period.start || r.date > s.period.end) throw Error("客户对账单混入账期外记录：" + r.date);
    }
    if (sum(s.rows, r => toCents(r.amount)) !== toCents(s.amount) || sum(s.rows, r => toUnits(r.hours)) !== toUnits(s.hours)) throw Error("客户对账单合计与明细不一致");
    return s;
  }
  function assertClientRows(rows, allowed = CLIENT_COLUMNS) {
    for (const row of rows) onlyKeys(row, allowed);
    return rows;
  }
  function clientSheets(statement) {
    const s = assertClientStatement(statement), a = s.agreed, info = {
      项目: s.project, 客户: s.client, 服务方: s.issuer, 账期: s.period.start + " 至 " + s.period.end, 币种: s.currency, 工时合计: s.hours, 服务费用合计: s.amount
    };
    if (a) {
      if (a.hours !== null) Object.assign(info, { 约定工时上限: a.hours, 前期已用工时: a.openingHours, 剩余工时: a.remainingHours, 超出工时: a.overHours });
      if (a.amount !== null) Object.assign(info, { 约定金额上限: a.amount, 前期已用金额: a.openingAmount, 剩余金额: a.remainingAmount, 超出金额: a.overAmount });
      if (a.basis === "period") { delete info.前期已用工时; delete info.前期已用金额; }
    }
    for (const key of ["客户", "服务方"]) if (!info[key]) delete info[key];
    return {
      summary: assertClientRows([info], CLIENT_SUMMARY),
      rows: assertClientRows(s.rows.map(r => ({ 日期: r.date, 人员: r.person, 项目: r.project, 工时: r.hours, 小时单价: r.rate, 服务费用: r.amount, 币种: s.currency }))),
      over: assertClientRows(s.over.map(r => ({ 日期: r.date, 人员: r.person, 项目: r.project, 工时: r.hours, 服务费用: r.amount, 超出工时: r.overHours, 超出金额: r.overAmount, 币种: s.currency })), CLIENT_OVER)
    };
  }
  function clientText(statement, lang = "zh") {
    const s = assertClientStatement(statement), en = lang === "en", a = s.agreed, unit = en ? " h" : " 小时", n = v => v.toFixed(2);
    const lines = [
      (en ? "[Timesheet statement] " : "【工时对账单】") + s.project,
      s.client ? (en ? "Client: " : "客户：") + s.client : "",
      (en ? "Period: " : "账期：") + s.period.start + (en ? " to " : " 至 ") + s.period.end,
      (en ? "Hours: " : "工时合计：") + n(s.hours) + unit,
      (en ? "Fee: " : "服务费用合计：") + n(s.amount) + " " + s.currency
    ];
    if (a) {
      const part = [];
      if (a.hours !== null) part.push(n(a.hours) + unit + (a.overHours ? (en ? ", over by " : "，超出 ") : (en ? ", left " : "，剩余 ")) + n(a.overHours || a.remainingHours) + unit);
      if (a.amount !== null) part.push(n(a.amount) + " " + s.currency + (a.overAmount ? (en ? ", over by " : "，超出 ") : (en ? ", left " : "，剩余 ")) + n(a.overAmount || a.remainingAmount) + " " + s.currency);
      lines.push((en ? "Agreed limit: " : "约定上限：") + part.join(en ? "; " : "；"));
    }
    lines.push(en ? "Entries:" : "明细：", ...s.rows.map(r => r.date + " · " + r.person + " · " + r.hours + unit + " × " + n(r.rate) + " = " + n(r.amount)));
    return lines.filter(Boolean).join("\n");
  }

  // ---------- 内部预算核对单 ----------
  function internalSheet(analysis, project) {
    const p = find(analysis, project);
    return { kind: "internal", currency: analysis.state.currency, period: { ...analysis.state.period }, ...p, people: people(analysis, project) };
  }
  function internalSheets(sheet) {
    const blank = v => v === null ? "" : v, s = sheet;
    return {
      summary: [{
        项目: s.project, 客户: s.client, 账期: s.period.start + " 至 " + s.period.end, 币种: s.currency, 上限算法: s.basis === "total" ? "项目累计" : "每期",
        工时上限: blank(s.limitHours), 已用工时: s.usedHours, 剩余工时: blank(s.remainingHours), 超额工时: s.overHours,
        金额上限: blank(s.limitAmount), 已用金额: s.usedAmount, 剩余金额: blank(s.remainingAmount), 超额金额: s.overAmount, 预警百分比: s.warn,
        总工时: s.hours, 可计费工时: s.billableHours, 非计费工时: s.nonBillableHours, 利用率: blank(s.utilization), 服务费用: s.amount, 内部成本: blank(s.cost), 毛利: blank(s.margin), 毛利率: blank(s.marginRate)
      }],
      people: s.people.map(r => ({ 人员: r.person, 总工时: r.hours, 可计费工时: r.billableHours, 非计费工时: r.nonBillableHours, 利用率: blank(r.utilization), 有效时薪: r.effectiveRate, 服务费用: r.amount, 内部成本: blank(r.cost) })),
      rows: s.rows.map(r => ({ 日期: r.date, 人员: r.person, 项目: r.project, 工时: r.hours, 小时单价: r.rate, 是否计费: r.billable, 服务费用: r.amount, 内部成本: blank(r.cost), 币种: s.currency })),
      over: overRows([s], s.currency)
    };
  }
  const overRows = (projects, currency) => projects.flatMap(p => p.over.map(r => ({
    项目: r.project, 日期: r.date, 人员: r.person, 工时: r.hours, 小时单价: r.rate, 服务费用: r.amount, 超额工时: r.overHours, 超额金额: r.overAmount, 累计工时: r.usedHours, 累计金额: r.usedAmount, 币种: currency
  })));

  // ---------- 表格导入、改名、存档 ----------
  const BILLABLE = { 是: "是", 否: "否", yes: "是", no: "否", y: "是", n: "否" };
  function entriesFromRows(rows) {
    const missing = ENTRY_HEADERS.filter(k => !rows.length || !(k in rows[0]));
    if (missing.length) throw Error("表格缺少列：" + missing.join("、") + "。请使用输入模板。");
    const currencies = [...new Set(rows.map(r => String(r.币种 ?? "").trim()).filter(Boolean))];
    if (currencies.length > 1) throw Error("一份表格只能有一种币种");
    const entries = rows.map(r => {
      const type = String(r.是否计费 ?? "").trim(), d = String(r.日期 ?? "").trim().match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
      return { date: d ? d[1] + "-" + d[2].padStart(2, "0") + "-" + d[3].padStart(2, "0") : r.日期, person: r.人员, project: r.项目, hours: r.工时, rate: r.小时单价, billable: BILLABLE[type.toLowerCase()] || type };
    });
    return { entries: normalizeEntries(entries).map(({ amount, ...row }) => row), currency: currencies[0] || "" };
  }
  const BASIS = { 每期: "period", 项目累计: "total", "per period": "period", "project total": "total" };
  function projectsFromRows(rows) {
    return rows.map((r, i) => {
      const name = String(r.上限算法 ?? "").trim();
      const basis = name ? BASIS[name.toLowerCase()] || BASIS[name] || name : "period";
      try { return normalizeProject({ project: r.项目, client: r.客户, hours: r.工时上限, amount: r.金额上限, warn: r.预警百分比, basis }); }
      catch (e) { throw Error("第" + (i + 1) + "行" + e.message); }
    });
  }
  const projectRows = projects => projects.map(p => ({ 项目: p.project, 客户: p.client, 工时上限: p.hours ?? "", 金额上限: p.amount ?? "", 预警百分比: p.warn, 上限算法: p.basis === "total" ? "项目累计" : "每期" }));
  function mergeProjects(input, from, to) {
    const state = normalizeState(input), names = from.filter(n => n !== to), kept = state.projects.find(p => p.project === to), moved = state.projects.find(p => names.includes(p.project));
    const projects = state.projects.filter(p => !names.includes(p.project));
    if (!kept && moved) projects.push({ ...moved, project: to });
    return normalizeState({ ...state, projects, entries: state.entries.map(e => names.includes(e.project) ? { ...e, project: to } : e) });
  }
  function archive(state, view = {}, savedAt = "") {
    return JSON.stringify({ app: APP, format: FORMAT, savedAt, view: cleanView(view), state: normalizeState(state) }, null, 2);
  }
  function cleanView(view) {
    const v = view || {};
    return { project: typeof v.project === "string" ? v.project : "", grain: v.grain === "week" ? "week" : "day", metric: v.metric === "hours" ? "hours" : "amount" };
  }
  function restore(textValue) {
    let data;
    try { data = JSON.parse(String(textValue).replace(/^\uFEFF/, "")); } catch { throw Error("存档不是有效的 JSON 文件"); }
    if (!data || data.app !== APP) throw Error("这不是工时工具的存档");
    if (data.format !== FORMAT) throw Error("存档版本不支持");
    const analysis = analyze(data.state), view = cleanView(data.view);
    if (view.project && !analysis.projects.some(p => p.project === view.project)) view.project = "";
    return { state: analysis.state, view, savedAt: String(data.savedAt || "") };
  }
  return {
    WARN, ENTRY_HEADERS, LIMIT_HEADERS, CLIENT_COLUMNS, CLIENT_SUMMARY, normalizeState, periodPreset, analyze, summary, people, buckets, series, clientStatement, assertClientStatement, assertClientRows, clientSheets, clientText,
    internalSheet, internalSheets, overRows, entriesFromRows, projectsFromRows, projectRows, mergeProjects, archive, restore
  };
});
