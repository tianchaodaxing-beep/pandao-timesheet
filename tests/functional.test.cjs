const test=require('node:test');const assert=require('node:assert/strict');const P=require('../planning.js');
const row={date:'2026-09-28',person:'甲',project:'项目一',hours:3.5,rate:200,billable:'是'};
test("人员项目与费用总分核对",()=>{const r=P.timesheets([row,{...row,person:'乙',hours:4,rate:180},{...row,date:'2026-09-29',project:'培训',hours:2,billable:'否'}]);assert.deepEqual([r.hours,r.billableHours,r.amount],[9.5,7.5,1420]);assert.equal(r.people.reduce((s,g)=>s+g.amount,0),1420);assert.equal(r.projects.reduce((s,g)=>s+g.hours,0),9.5);});
test("非计费工时保留费用为零",()=>{const r=P.timesheets([{...row,billable:'否'}]);assert.equal(r.hours,3.5);assert.equal(r.amount,0);});
test("小时单价零可记录",()=>{assert.equal(P.timesheets([{...row,rate:0}]).amount,0);});
test("同人同日跨项目合计受限",()=>{assert.throws(()=>P.timesheets([{...row,hours:20},{...row,project:'项目二',hours:5}]),/超过24/);});
test("不同人员各24小时可记录",()=>{assert.equal(P.timesheets([{...row,hours:24},{...row,person:'乙',hours:24}]).hours,48);});
test("同人不同日期分开合计",()=>{assert.equal(P.timesheets([{...row,hours:24},{...row,date:'2026-09-29',hours:24}]).hours,48);});
test("零工时被拒绝",()=>{assert.throws(()=>P.timesheets([{...row,hours:0}]));});
test("负小时单价被拒绝",()=>{assert.throws(()=>P.timesheets([{...row,rate:-1}]));});
test("无效计费标记被拒绝",()=>{assert.throws(()=>P.timesheets([{...row,billable:'yes'}]),/是/);});
test("错误日期被拒绝",()=>{assert.throws(()=>P.timesheets([{...row,date:'2026-09-31'}]));});
test("逐条费用舍入核对",()=>{const r=P.timesheets([{...row,hours:1.333,rate:10}]);assert.equal(r.amount,13.33);assert.equal(r.details[0].hours,1.333);});
test("缺失人员被拒绝",()=>{assert.throws(()=>P.timesheets([{...row,person:''}]),/人员/);});

const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const rootDir = path.join(__dirname, "..");
const readFile = (f) => fs.readFileSync(path.join(rootDir, f), "utf8");
const PANDA_SHA = "fd8d593e7527d7b0e12e492ad7e389a3257b41caca16b1ee7453a062fd3971b2";
const tsRows = [
  { date: "2026-09-28", person: "甲", project: "项目一", hours: 3.5, rate: 200, billable: "是" },
  { date: "2026-09-28", person: "乙", project: "项目一", hours: 4, rate: 180, billable: "是" },
  { date: "2026-09-29", person: "甲", project: "培训", hours: 2, rate: 200, billable: "否" },
];

test("v1.1.0 版本与许可信息", () => {
  assert.equal(JSON.parse(readFile("package.json")).version, "1.1.0");
  const license = readFile("LICENSE");
  assert.match(license, /Personal & Non-Commercial License/);
  assert.match(license, /tianchaodaxing@gmail\.com/);
  const ui = readFile("ui.js");
  assert.match(ui, /个人与非商用免费/);
  assert.match(ui, /mailto:tianchaodaxing@gmail\.com/);
});

test("3D 熊猫内联且与官定原图一致", () => {
  const panda = require("../panda.js");
  const bytes = Buffer.from(panda.dataUri.replace(/^data:image\/png;base64,/, ""), "base64");
  assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), PANDA_SHA);
  assert.equal(panda.sha256, PANDA_SHA);
});

test("零远程资源引用", () => {
  const remote = /(?:<script[^>]+src|<link[^>]+href|<img[^>]+src)\s*=\s*["']https?:|url\(\s*["']?https?:|@import|fonts\.googleapis|cdn\./i;
  for (const f of ["index.html", "style.css", "extended.css", "ui.js", "editor.js", "app.js", "core.js", "planning.js", "i18n.js", "panda.js"])
    assert.ok(!remote.test(readFile(f)), f + " 含远程资源引用");
});

test("A4 打印样式", () => {
  const css = readFile("style.css");
  assert.match(css, /@media print/);
  assert.match(css, /@page\s*\{\s*size:\s*A4/);
  assert.match(css, /print-color-adjust:\s*exact/);
});

test("利用率与有效时薪", () => {
  const v = P.timesheetAnalysis(tsRows);
  assert.equal(v.hours, 9.5);
  assert.equal(v.billableHours, 7.5);
  assert.equal(v.amount, 1420);
  assert.equal(v.utilizationRate, 78.95);
  assert.equal(v.nonBillableHours, 2);
  assert.equal(v.effectiveRate, 149.47);
});

test("人员可计费与非计费拆分", () => {
  const v = P.timesheetAnalysis(tsRows);
  const jia = v.people.find((p) => p.name === "甲");
  assert.equal(jia.hours, 5.5);
  assert.equal(jia.billableHours, 3.5);
  assert.equal(jia.nonBillableHours, 2);
  assert.equal(jia.amount, 700);
  const yi = v.people.find((p) => p.name === "乙");
  assert.equal(yi.utilizationRate, 100);
});

test("项目筛选隔离统计且不修改输入", () => {
  const before = JSON.stringify(tsRows);
  const v = P.timesheetAnalysis(tsRows, { project: "项目一" });
  assert.equal(v.rows, 2);
  assert.equal(v.hours, 7.5);
  assert.equal(v.billableHours, 7.5);
  assert.equal(v.amount, 1420);
  assert.equal(v.scope.project, "项目一");
  assert.equal(JSON.stringify(tsRows), before);
});

test("利用率低于60%提示偏薄", () => {
  const low = P.timesheetAnalysis([
    { date: "2026-09-28", person: "甲", project: "项目一", hours: 8, rate: 100, billable: "是" },
    { date: "2026-09-29", person: "甲", project: "内部", hours: 6, rate: 100, billable: "否" },
  ]);
  assert.equal(low.tone, "thin");
  assert.equal(P.timesheetAnalysis(tsRows).tone, "healthy");
});

test("工时对账单合计与筛选金额一致", () => {
  const v = P.timesheetAnalysis(tsRows, { project: "项目一" });
  const text = P.formatBillingStatement(v, "人民币");
  assert.match(text, /合计费用：1420\.00/);
  assert.match(text, /项目一/);
  assert.match(P.formatBillingStatement(v, "CNY", "en"), /Total fee: 1420\.00/);
});

test("筛选无记录时报错而非伪造结果", () => {
  assert.throws(() => P.timesheetAnalysis(tsRows, { project: "不存在的项目" }), /没有工时记录/);
});
