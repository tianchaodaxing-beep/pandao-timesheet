const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const root = path.join(__dirname, ".."), Budget = require(path.join(root, "budget.js")), Planning = require(path.join(root, "planning.js"));
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const row = (date, project, hours, rate = 100, billable = "是", person = "甲") => ({ date, person, project, hours, rate, billable });
const base = extra => ({
  currency: "USD", issuer: "示例工作室", period: { start: "2026-12-01", end: "2026-12-31" }, costs: [], projects: [], entries: [], ...extra
});
const sample = () => base({
  projects: [
    { project: "网站", client: "客户A", hours: 10, amount: 1000, warn: 80, basis: "period" },
    { project: "应用", client: "客户B", hours: null, amount: 2000, warn: 80, basis: "period" },
    { project: "顾问", client: "客户C", hours: 20, amount: null, warn: 80, basis: "period" }
  ],
  costs: [{ person: "甲", cost: 40 }],
  entries: [
    row("2026-12-01", "网站", 6), row("2026-12-02", "网站", 3), row("2026-12-03", "网站", 4), row("2026-12-04", "网站", 2, 100, "否"),
    row("2026-12-02", "应用", 8, 200), row("2026-12-05", "应用", 1, 100),
    row("2026-12-06", "顾问", 5)
  ]
});
const by = (a, name) => a.projects.find(p => p.project === name);

test("v2 分别算出每个项目已用、剩余、超额的工时和金额", () => {
  const a = Budget.analyze(sample()), web = by(a, "网站"), app = by(a, "应用"), advice = by(a, "顾问");
  assert.deepEqual([web.usedHours, web.remainingHours, web.overHours, web.usedAmount, web.remainingAmount, web.overAmount], [13, 0, 3, 1300, 0, 300]);
  assert.equal(web.status, "over");
  assert.equal(web.nonBillableHours, 2);
  assert.deepEqual([app.usedAmount, app.remainingAmount, app.overAmount, app.remainingHours], [1700, 300, 0, null]);
  assert.equal(app.status, "warn");
  assert.deepEqual([advice.remainingHours, advice.remainingAmount, advice.status], [15, null, "ok"]);
});

test("v2 达到预警线、正好用完、超出一分钱分别判断", () => {
  const status = (hours, warn = 80) => Budget.analyze(base({ projects: [{ project: "P", amount: 1000, warn }], entries: [row("2026-12-01", "P", hours)] })).projects[0];
  assert.equal(status(7.99).status, "ok");
  assert.equal(status(8).status, "warn");
  assert.equal(status(8, 90).status, "ok");
  assert.equal(status(10).status, "warn");
  assert.equal(status(10).overAmount, 0);
  const cent = Budget.analyze(base({ projects: [{ project: "P", amount: 1000 }], entries: [row("2026-12-01", "P", 1, 1000.01)] })).projects[0];
  assert.deepEqual([cent.status, cent.overAmount], ["over", 0.01]);
  const tenths = Budget.analyze(base({ projects: [{ project: "P", hours: 0.3 }], entries: [row("2026-12-01", "P", 0.1), row("2026-12-01", "P", 0.2)] })).projects[0];
  assert.deepEqual([tenths.status, tenths.overHours, tenths.remainingHours], ["warn", 0, 0]);
});

test("v2 超额明细逐笔相加等于项目总超额，跨过上限的那笔只计超出部分", () => {
  const web = by(Budget.analyze(sample()), "网站");
  assert.deepEqual(web.over.map(r => [r.date, r.overHours, r.overAmount]), [["2026-12-03", 3, 300]]);
  const more = sample();
  more.entries.push(row("2026-12-09", "网站", 2.5, 80), row("2026-12-08", "网站", 1, 100, "否"));
  const p = by(Budget.analyze(more), "网站"), total = key => p.over.reduce((n, r) => n + r[key], 0);
  assert.equal(p.over.length, 2);
  assert.equal(total("overHours"), p.overHours);
  assert.equal(total("overAmount"), p.overAmount);
  assert.ok(p.over.every(r => r.project === "网站"));
});

test("v2 每期重新算与项目累计两种算法，只统计账期内的记录", () => {
  const entries = [row("2026-11-20", "P", 7), row("2026-12-05", "P", 4), row("2027-01-02", "P", 9)];
  const run = basis => Budget.analyze(base({ projects: [{ project: "P", hours: 10, amount: 1000, basis }], entries })).projects[0];
  const each = run("period"), all = run("total");
  assert.deepEqual([each.openingHours, each.usedHours, each.remainingHours, each.amount, each.status], [0, 4, 6, 400, "ok"]);
  assert.deepEqual([all.openingHours, all.usedHours, all.overHours, all.amount, all.overAmount, all.status], [7, 11, 1, 400, 100, "over"]);
  assert.equal(all.over.length, 1);
});

test("v2 一个项目的剩余不抵另一个项目的超额，切换项目只看该项目", () => {
  const a = Budget.analyze(sample()), all = Budget.summary(a), web = Budget.summary(a, "网站");
  assert.equal(all.remainingAmount, 300);
  assert.equal(all.overAmount, 300);
  assert.deepEqual([all.over, all.warn], [["网站"], ["应用"]]);
  assert.deepEqual(all.unlimited, ["顾问"]);
  assert.equal(all.amount, 3500);
  assert.equal(all.utilization, 93.1);
  assert.deepEqual([web.amount, web.remainingAmount, web.overAmount, web.over.length, web.warn.length], [1300, 0, 300, 1, 0]);
  assert.throws(() => Budget.summary(a, "不存在"), /找不到项目/);
});

test("v2 总额结果与原有工时分析一致", () => {
  const input = sample(), a = Budget.analyze(input), old = Planning.timesheetAnalysis(input.entries), all = Budget.summary(a);
  assert.equal(all.amount, old.amount);
  assert.equal(all.utilization, old.utilizationRate);
  assert.equal(all.billableHours, old.billableHours);
});

test("v2 趋势图按日按周的终点一致，并等于指标卡的数字", () => {
  const a = Budget.analyze(sample());
  for (const project of ["", "网站", "应用", "顾问"]) for (const metric of ["amount", "hours"]) {
    const day = Budget.series(a, { project, metric, grain: "day" }), week = Budget.series(a, { project, metric, grain: "week" }), s = Budget.summary(a, project);
    const d = day.points.at(-1), w = week.points.at(-1);
    assert.equal(day.points.length, 31);
    assert.equal(week.points.length, 5);
    assert.deepEqual([d.value, d.share, d.over, d.remaining], [w.value, w.share, w.over, w.remaining]);
    assert.equal(d.value, metric === "amount" ? s.amount : s.billableHours);
    assert.equal(d.share, s.utilization);
    assert.equal(d.over, metric === "amount" ? s.overAmount : s.overHours);
  }
  const web = Budget.series(a, { project: "网站", grain: "day" });
  assert.deepEqual([web.limit, web.warn, web.crossed], [1000, 800, 2]);
  assert.deepEqual([web.points[1].remaining, web.points[2].remaining, web.points[2].over], [100, 0, 300]);
  assert.equal(Budget.series(a, { project: "顾问" }).limit, null);
  assert.equal(Budget.series(a, { project: "网站", asOf: "2026-12-10" }).count, 10);
  assert.deepEqual(Budget.buckets({ start: "2026-12-30", end: "2027-01-05" }, "week"), [{ start: "2026-12-30", end: "2027-01-03" }, { start: "2027-01-04", end: "2027-01-05" }]);
});

test("v2 客户对账单不含内部成本、利用率、毛利和非计费工时", () => {
  const input = sample();
  input.projects[0].project = "网站";
  const a = Budget.analyze(input), s = Budget.clientStatement(a, "网站"), sheets = Budget.clientSheets(s);
  assert.equal(by(a, "网站").cost, 600);
  assert.equal(by(a, "网站").margin, 700);
  assert.deepEqual([s.hours, s.amount, s.rows.length], [13, 1300, 3]);
  const all = JSON.stringify([s, sheets, Budget.clientText(s), Budget.clientText(s, "en")]);
  assert.doesNotMatch(all, /成本|毛利|利用率|非计费|是否计费|预警|cost|margin|utili[sz]ation|billable|warn/i);
  assert.doesNotMatch(all, /应用|顾问|客户B|客户C/);
  const plain = Budget.clientStatement(a, "网站", { showLimit: false });
  assert.equal(plain.agreed, null);
  assert.equal(plain.over.length, 0);
  assert.doesNotMatch(Budget.clientText(plain), /上限|超出/);
});

test("v2 客户对账单遇到内部字段、其他项目、账期外记录或合计不符会拦下", () => {
  const good = () => structuredClone(Budget.clientStatement(Budget.analyze(sample()), "网站"));
  const stop = (change, pattern) => { const s = good(); change(s); assert.throws(() => Budget.assertClientStatement(s), pattern); assert.throws(() => Budget.clientSheets(s), pattern); assert.throws(() => Budget.clientText(s), pattern); };
  stop(s => { s.cost = 600; }, /已拦截内部字段：cost/);
  stop(s => { s.rows[0].margin = 1; }, /已拦截内部字段：margin/);
  stop(s => { s.agreed.utilization = 80; }, /已拦截内部字段：utilization/);
  stop(s => { s.over[0].cost = 1; }, /已拦截内部字段：cost/);
  stop(s => { s.rows[0].project = "应用"; }, /混入其他项目：应用/);
  stop(s => { s.rows[0].date = "2026-11-30"; }, /账期外记录/);
  stop(s => { s.amount += 1; }, /合计与明细不一致/);
  assert.throws(() => Budget.assertClientRows([{ 日期: "2026-12-01", 内部成本: 40 }]), /已拦截内部字段：内部成本/);
  assert.throws(() => Budget.assertClientRows([{ 毛利率: 40 }]), /已拦截/);
  assert.throws(() => Budget.clientStatement(Budget.analyze(base({ entries: [row("2026-12-01", "P", 1, 100, "否")] })), "P"), /没有可计费工时/);
});

test("v2 内部预算核对单带成本和毛利，成本没填全时留空", () => {
  const a = Budget.analyze(sample()), sheet = Budget.internalSheet(a, "网站"), out = Budget.internalSheets(sheet);
  assert.deepEqual([sheet.cost, sheet.margin, sheet.marginRate, sheet.utilization], [600, 700, 53.85, 86.67]);
  assert.equal(out.summary[0].内部成本, 600);
  assert.ok(out.rows.every(r => r.项目 === "网站"));
  assert.equal(out.over.length, 1);
  const input = sample();
  input.entries.push(row("2026-12-07", "网站", 1, 100, "是", "乙"));
  const miss = Budget.internalSheet(Budget.analyze(input), "网站");
  assert.deepEqual([miss.cost, miss.margin, miss.missingCost], [null, null, ["乙"]]);
  assert.equal(Budget.internalSheets(miss).summary[0].内部成本, "");
});

test("v2 存档还原后数据和结果完全一致，坏文件不会被接受", () => {
  const input = sample(), file = Budget.archive(input, { project: "网站", grain: "week", metric: "hours" }, "2026-12-30T10:00:00.000Z"), back = Budget.restore("\uFEFF" + file);
  assert.deepEqual(back.state, Budget.normalizeState(input));
  assert.deepEqual(back.view, { project: "网站", grain: "week", metric: "hours" });
  assert.deepEqual(Budget.analyze(back.state), Budget.analyze(input));
  assert.equal(Budget.archive(back.state, back.view, back.savedAt), file);
  assert.throws(() => Budget.restore("{"), /不是有效的 JSON/);
  assert.throws(() => Budget.restore("{}"), /不是工时工具的存档/);
  assert.throws(() => Budget.restore(file.replace('"format": 2', '"format": 9')), /版本不支持/);
  assert.throws(() => Budget.restore(file.replace('"hours": 6', '"hours": 60')), /第1行工时超出允许范围/);
});

test("v2 项目上限表可以导入，写错会指出第几行", () => {
  const list = Budget.projectsFromRows([{ 项目: "A", 客户: "", 工时上限: "1,200", 金额上限: "", 预警百分比: "75%", 上限算法: "项目累计" }, { 项目: "B", 工时上限: "", 金额上限: 500 }]);
  assert.deepEqual(list, [{ project: "A", client: "", hours: 1200, amount: null, warn: 75, basis: "total" }, { project: "B", client: "", hours: null, amount: 500, warn: 80, basis: "period" }]);
  assert.deepEqual(Budget.projectsFromRows(Budget.projectRows(list)), list);
  assert.throws(() => Budget.projectsFromRows([{ 项目: "A" }, { 项目: "B", 金额上限: "很多" }]), /第2行金额上限/);
  assert.throws(() => Budget.projectsFromRows([{ 项目: "A", 金额上限: 0 }]), /第1行金额上限须大于0/);
  assert.throws(() => Budget.normalizeState(base({ projects: [{ project: "A" }, { project: "A" }] })), /项目上限重复：A/);
});

test("v2 名字写法接近的项目会提示并可合并，不会自动混在一起", () => {
  const input = base({ projects: [{ project: "Site A", amount: 1000 }], entries: [row("2026-12-01", "Site A", 6), row("2026-12-02", "site  a", 5)] }), a = Budget.analyze(input);
  assert.equal(by(a, "Site A").usedAmount, 600);
  assert.deepEqual(a.similar.map(g => g.length), [2]);
  const merged = Budget.analyze(Budget.mergeProjects(input, a.similar[0], "Site A"));
  assert.equal(merged.projects.length, 1);
  assert.equal(merged.projects[0].overAmount, 100);
  assert.deepEqual(merged.similar, []);
});

test("v2 界面文件没有外部资源和多余说明", () => {
  const files = ["index.html", "budget.js", "chart.js", "dashboard.js", "extended.css", "app.js"];
  for (const name of files) {
    const s = read(name);
    assert.doesNotMatch(s, /<(?:script|link|img|iframe)[^>]+(?:src|href)\s*=\s*["']https?:/i, name);
    assert.doesNotMatch(s, /@import|url\(\s*["']?https?:|\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/i, name);
    assert.doesNotMatch(s, /演示数据|假设示例|不是真实截图|AI\s*生成|仔细甄别/, name);
  }
});
