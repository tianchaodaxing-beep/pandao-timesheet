(function () {
  "use strict";
  const U = Pandao, E = ToolEditor, P = Planning;
  const lang = () => (PandaoLang && PandaoLang.language === "en" ? "en" : "zh");
  const percent = (n) => (n === null || n === undefined ? "—" : n.toFixed(2) + "%");
  const today = new Date();
  const day = (offset) => Business.dateString(today, offset);

  const columns = [
    { label: "日期", key: "date", type: "date" },
    { label: "人员", key: "person" },
    { label: "项目", key: "project" },
    { label: "工时", key: "hours", type: "number", default: 1 },
    { label: "小时单价", key: "rate", type: "number", default: 0 },
    { label: "是否计费", key: "billable", default: "是", choices: ["是", "否"] },
  ];

  const examples = [
    { date: day(-1), person: "金敏俊", project: "详情页改版", hours: 3.5, rate: 450, billable: "是" },
    { date: day(-1), person: "朴智妍", project: "详情页改版", hours: 4, rate: 320, billable: "是" },
    { date: day(0), person: "金敏俊", project: "内部培训", hours: 2, rate: 450, billable: "否" },
    { date: day(0), person: "朴智妍", project: "广告投放支持", hours: 2.5, rate: 320, billable: "是" },
  ];

  const presets = [
    {
      id: "freelance-usd",
      label: "自由顾问（美元）",
      parameters: { currency: "美元" },
      rows: [
        { date: day(-2), person: "Alex Rivera", project: "店铺诊断", hours: 6, rate: 85, billable: "是" },
        { date: day(-1), person: "Alex Rivera", project: "店铺诊断", hours: 4.5, rate: 85, billable: "是" },
        { date: day(-1), person: "Alex Rivera", project: "内部整理", hours: 1.5, rate: 85, billable: "否" },
        { date: day(0), person: "Mina Park", project: "商品页优化", hours: 5, rate: 70, billable: "是" },
      ],
    },
    {
      id: "korea-studio-krw",
      label: "韩国工作室（韩元）",
      parameters: { currency: "韩元" },
      rows: [
        { date: day(-2), person: "金敏俊", project: "详情页改版", hours: 5, rate: 45000, billable: "是" },
        { date: day(-1), person: "金敏俊", project: "详情页改版", hours: 3.5, rate: 45000, billable: "是" },
        { date: day(-1), person: "朴智妍", project: "广告投放支持", hours: 4, rate: 40000, billable: "是" },
        { date: day(0), person: "朴智妍", project: "内部培训", hours: 2, rate: 40000, billable: "否" },
      ],
    },
    {
      id: "agency-cny",
      label: "小团队代运营（人民币）",
      parameters: { currency: "人民币" },
      rows: [
        { date: day(-2), person: "王磊", project: "店铺代运营", hours: 7, rate: 220, billable: "是" },
        { date: day(-1), person: "王磊", project: "店铺代运营", hours: 6, rate: 220, billable: "是" },
        { date: day(-1), person: "陈思远", project: "视觉设计", hours: 5, rate: 180, billable: "是" },
        { date: day(0), person: "陈思远", project: "内部会议", hours: 1.5, rate: 180, billable: "否" },
      ],
    },
  ];

  const compute = (rows, p, filter) =>
    P.timesheetAnalysis(rows, { project: (filter && filter.project) || "", person: (filter && filter.person) || "" });

  const exportRows = (v, p) =>
    v.details.map((r) => ({
      币种: p.currency,
      日期: r.date,
      人员: r.person,
      项目: r.project,
      工时: r.hours,
      小时单价: r.rate,
      是否计费: r.billable,
      服务费用: r.amount,
    }));

  function scopeText(v) {
    const parts = [];
    if (v.scope.project) parts.push("项目 " + v.scope.project);
    if (v.scope.person) parts.push("人员 " + v.scope.person);
    return parts.length ? parts.join(" · ") : "全部记录";
  }

  function summary(v, p) {
    return U.line([
      ["范围", scopeText(v)],
      ["总工时", [String(v.hours), " ", "小时"]],
      ["可计费工时", [String(v.billableHours), " ", "小时"]],
      ["利用率", percent(v.utilizationRate)],
      ["合计费用", [U.money(v.amount), " ", p.currency]],
    ]);
  }

  function hud(v, p) {
    return {
      primary: {
        label: "可计费服务费",
        value: U.money(v.amount),
        unit: p.currency,
        tone: v.tone,
        badge: v.tone === "healthy" ? "利用率达标" : "利用率偏低",
        note: ["范围", " ", scopeText(v)],
        aux: [
          { label: "可计费 / 总工时", value: [String(v.billableHours), " / ", String(v.hours), " ", "小时"] },
          { label: "有效平均时薪", value: v.effectiveRate === null ? "—" : U.money(v.effectiveRate) },
        ],
      },
      aux: [
        { label: "非计费工时", value: String(v.nonBillableHours), unit: "小时", note: "内部会议、培训与整理" },
        { label: "记录条数", value: String(v.rows), unit: "条", note: "当前筛选范围内的工时记录" },
      ],
      dial: { label: "计费利用率", percent: v.utilizationRate || 0, tone: v.tone, decimals: 2 },
      radar: {
        label: "RADAR // 工时构成",
        segments: [
          { label: "可计费工时", value: v.billableHours, tone: "green" },
          { label: "内部非计费工时", value: v.nonBillableHours, tone: "gold" },
        ],
      },
    };
  }

  E.workbench({
    key: "timesheet",
    title: "工时与服务费用计算器",
    icon: "◴",
    category: "PANDAO // AI 工时雷达",
    description: "记录人员与项目工时，汇总可计费工时、利用率与服务费用。",
    repo: "https://github.com/tianchaodaxing-beep/pandao-timesheet",
    inputTitle: "工时记录",
    outputTitle: "工时与费用",
    columns,
    examples,
    presets,
    filters: [
      { key: "project", label: "按项目筛选" },
      { key: "person", label: "按人员筛选" },
    ],
    parameters: [["币种", "currency", "人民币"]],
    calculateLabel: "汇总工时费用",
    exportLabel: "导出工时费用",
    copyLabel: "复制工时对账单",
    compute,
    export: exportRows,
    copy: (v, p) => P.formatBillingStatement(v, p.currency, lang()),
    hud,
    view: (v, p) => [
      summary(v, p),
      E.heading("人员汇总"),
      E.table([
        { label: "人员", key: "name" },
        { label: "总工时", key: "hours", number: true },
        { label: "可计费工时", key: "billableHours", number: true },
        { label: "非计费工时", key: "nonBillableHours", number: true },
        { label: "利用率", value: (r) => percent(r.utilizationRate), number: true },
        { label: "有效时薪", value: (r) => (r.effectiveRate === null ? "—" : U.money(r.effectiveRate)), number: true },
        { label: "服务费用", value: (r) => U.money(r.amount), number: true },
      ], v.people),
      E.heading("项目汇总"),
      E.table([
        { label: "项目", key: "name" },
        { label: "总工时", key: "hours", number: true },
        { label: "可计费工时", key: "billableHours", number: true },
        { label: "非计费工时", key: "nonBillableHours", number: true },
        { label: "利用率", value: (r) => percent(r.utilizationRate), number: true },
        { label: "服务费用", value: (r) => U.money(r.amount), number: true },
      ], v.projects),
      E.heading("工时明细"),
      E.table([
        { label: "日期", key: "date" },
        { label: "人员", key: "person" },
        { label: "项目", key: "project" },
        { label: "工时", key: "hours", number: true },
        { label: "小时单价", value: (r) => U.money(r.rate), number: true },
        { label: "是否计费", key: "billable" },
        { label: "服务费用", value: (r) => U.money(r.amount), number: true },
      ], v.details),
    ],
  });
})();
