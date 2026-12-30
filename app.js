(function () {
  "use strict";
  // 三套示例：人名、客户、项目和数字都是虚构的。工时按最近的工作日排，hours 循环使用，free 是项目里不计费的沟通和返工。
  const today = new Date(), day = offset => Business.dateString(today, offset), DAYS = 30;
  const YES = "是", NO = "否", NAMES = { 王磊: "Wang Lei", 陈思远: "Chen Siyuan", 朴智妍: "Park Jiyeon", 金敏俊: "Kim Minjun" };
  const presets = [
    {
      id: "agency", label: ["代运营团队", "Agency"], currency: ["人民币", "CNY"], issuer: ["远帆电商服务", "Yuanfan Commerce Services"],
      people: { 王磊: [220, 118], 陈思远: [180, 96], 朴智妍: [200, 105], 金敏俊: [240, 130] },
      projects: [
        { project: ["详情页改版", "Product page redesign"], client: ["云帆数码", "Yunfan Digital"], hours: 86, amount: 16000 },
        { project: ["店铺代运营", "Store operations"], client: ["青禾家居", "Qinghe Home"], hours: 120, amount: 25500 },
        { project: ["广告投放支持", "Ad campaign support"], client: ["拾光服饰", "Shiguang Apparel"], hours: 90, amount: 21000 },
        { project: ["新品视觉设计", "Launch visuals"], client: ["南枝茶饮", "Nanzhi Tea"], hours: 60, amount: 11000 }
      ],
      plan: [
        { person: "王磊", project: 1, hours: [5, 4.5, 6, 5, 5.5] },
        { person: "陈思远", project: 0, hours: [3, 2, 3.5, 2.5], to: 16 },
        { person: "朴智妍", project: 0, hours: [2.5, 3, 2, 3.5] },
        { person: "金敏俊", project: 2, hours: [3, 3.5, 2.5, 3, 2] },
        { person: "陈思远", project: 3, hours: [3, 2.5, 2], from: 6 },
        { person: "陈思远", project: 0, hours: [1.5, 1], every: 2, to: 8, free: true },
        { person: "朴智妍", project: 0, hours: [1], every: 6, from: 3, free: true },
        { person: "王磊", project: 1, hours: [1], every: 5, from: 2, free: true },
        { person: "金敏俊", project: 2, hours: [1.5], every: 4, to: 9, free: true },
        { person: "王磊", project: -1, hours: [2, 2.5], to: 3 },
        { person: "陈思远", project: -1, hours: [2, 1.5], to: 4 },
        { person: "朴智妍", project: -1, hours: [3, 2, 1.5], to: 2 },
        { person: "金敏俊", project: -1, hours: [3, 2], to: 4 },
        { person: "王磊", project: -1, hours: [1], every: 5, from: 7 },
        { person: "金敏俊", project: -1, hours: [1.5, 1], every: 4, from: 8 }
      ]
    },
    {
      id: "studio", label: ["设计工作室", "Studio"], currency: ["韩元", "KRW"], issuer: ["白瓷设计工作室", "Porcelain Studio"],
      people: { 金敏俊: [48000, 26000], 朴智妍: [42000, 23000], "Mina Park": [55000, 31000] },
      projects: [
        { project: ["品牌手册", "Brand guide"], client: ["月光书店", "Moonlight Books"], hours: 70, amount: 3300000 },
        { project: ["包装改版", "Packaging refresh"], client: ["山茶食品", "Camellia Foods"], hours: 58, amount: 3000000 },
        { project: ["官网设计", "Website design"], client: ["北岸咖啡", "North Shore Coffee"], hours: 110, amount: 5600000 }
      ],
      plan: [
        { person: "金敏俊", project: 0, hours: [3, 2.5, 3.5] },
        { person: "朴智妍", project: 0, hours: [2, 1.5], from: 3 },
        { person: "Mina Park", project: 1, hours: [2.5, 2, 3], to: 20 },
        { person: "朴智妍", project: 2, hours: [3, 2.5, 3.5] },
        { person: "金敏俊", project: 2, hours: [1.5, 2], every: 2 },
        { person: "金敏俊", project: 0, hours: [1], every: 4, to: 12, free: true },
        { person: "Mina Park", project: 1, hours: [1.5, 1], every: 3, to: 9, free: true },
        { person: "朴智妍", project: 2, hours: [1], every: 5, from: 1, free: true },
        { person: "Mina Park", project: -1, hours: [2.5, 2], to: 4 },
        { person: "Mina Park", project: -1, hours: [1.5], every: 4, from: 7 },
        { person: "金敏俊", project: -1, hours: [1], every: 3 }
      ]
    },
    {
      id: "consultant", label: ["独立顾问", "Consultant"], currency: ["美元", "USD"], issuer: ["Alex Rivera", "Alex Rivera"],
      people: { "Alex Rivera": [95, 40], "Mina Park": [70, 38] },
      projects: [
        { project: ["店铺诊断", "Store audit"], client: ["Harbor Goods", "Harbor Goods"], hours: 40, amount: 3600 },
        { project: ["选品顾问", "Sourcing advice"], client: ["Cedar Market", "Cedar Market"], hours: 32, amount: null },
        { project: ["商品页优化", "Listing optimisation"], client: ["Juniper Outdoor", "Juniper Outdoor"], hours: 80, amount: 6000, basis: "total" }
      ],
      plan: [
        { person: "Alex Rivera", project: 0, hours: [2, 2.5, 1.5] },
        { person: "Alex Rivera", project: 1, hours: [1.5, 1, 2], from: 2 },
        { person: "Mina Park", project: 2, hours: [2.5, 3], from: -8 },
        { person: "Alex Rivera", project: 0, hours: [1], every: 4, to: 8, free: true },
        { person: "Alex Rivera", project: 1, hours: [0.5], every: 5, from: 3, free: true },
        { person: "Mina Park", project: 2, hours: [1], every: 6, free: true },
        { person: "Alex Rivera", project: -1, hours: [2, 1.5], to: 3 },
        { person: "Alex Rivera", project: -1, hours: [1], every: 4, from: 6 }
      ]
    }
  ];
  const internal = ["内部会议与培训", "Internal meetings and training"];

  function build(id, english) {
    const p = presets.find(x => x.id === id), t = pair => pair[english ? 1 : 0], who = name => english && NAMES[name] || name, entries = [], work = [];
    for (let offset = 1 - DAYS - 14; offset <= 0; offset++) {
      const date = day(offset), week = new Date(date + "T00:00:00Z").getUTCDay();
      if (week !== 0 && week !== 6) work.push({ date, before: offset < 1 - DAYS });
    }
    const zero = work.findIndex(d => !d.before);
    work.forEach(({ date }, i) => p.plan.forEach(r => {
      const n = i - zero;
      if (n < (r.from || 0) || (r.to !== undefined && n > r.to) || (r.every && (n - (r.from || 0)) % r.every)) return;
      const turn = Math.floor((n - (r.from || 0)) / (r.every || 1)), own = r.project >= 0, billable = own && !r.free;
      entries.push({ date, person: who(r.person), project: t(own ? p.projects[r.project].project : internal), hours: r.hours[turn % r.hours.length], rate: p.people[r.person][0], billable: billable ? YES : NO });
    }));
    return {
      currency: t(p.currency), issuer: t(p.issuer), period: { start: day(1 - DAYS), end: day(0) }, entries,
      projects: p.projects.map(x => ({ project: t(x.project), client: t(x.client), hours: x.hours, amount: x.amount, warn: 80, basis: x.basis || "period" })),
      costs: Object.entries(p.people).map(([person, v]) => ({ person: who(person), cost: v[1] }))
    };
  }

  TimesheetDashboard.start({
    title: "工时与项目预算",
    repo: "https://github.com/tianchaodaxing-beep/pandao-timesheet",
    today: day(0),
    presets: presets.map(p => ({ id: p.id, label: p.label })),
    build
  });
})();
