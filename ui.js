(function (root) {
  "use strict";
  const h = (tag, attrs = {}, children = []) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "text") node.textContent = v;
      else if (k === "raw") { if (v) node.setAttribute("data-user-content", ""); }
      else if (k === "class") node.className = v;
      else if (k.startsWith("on") && typeof v === "function")
        node.addEventListener(k.slice(2), v);
      else if (v !== false && v !== null && v !== undefined)
        node.setAttribute(k, String(v));
    }
    for (const child of [].concat(children).flat(Infinity)) {
      if (child !== null && child !== undefined)
        node.append(
          child instanceof Node ? child : document.createTextNode(String(child)),
        );
    }
    if (!attrs.raw && root.PandaoLang) root.PandaoLang.apply(node);
    return node;
  };
  function clear(node) {
    node.replaceChildren();
    return node;
  }
  function panel(title) {
    const el = h("section", { class: "panel" }, h("h2", { text: title }));
    return el;
  }
  function field(label, name, value = "", type = "text", options = null) {
    const input = options
      ? h(
          "select",
          { name, id: name },
          options.map((o) =>
            h("option", {
              value: typeof o === "string" ? o : o[0],
              text: typeof o === "string" ? o : o[1],
            }),
          ),
        )
      : h(type === "textarea" ? "textarea" : "input", {
          name,
          id: name,
          type: type === "textarea" ? null : type,
          value: type === "textarea" ? null : value,
          step: type === "number" ? "any" : null,
        });
    input.value = value;
    const wrap = h("label", { class: "field" }, [h("span", { text: label }), input]);
    return { wrap, input };
  }
  function button(text, fn, primary = false) {
    return h("button", {
      type: "button",
      class: "btn" + (primary ? " primary" : ""),
      text,
      onclick: run(fn),
    });
  }
  function actions(...buttons) {
    return h("div", { class: "actions" }, buttons);
  }
  function notice(message, error = false) {
    const n = document.querySelector("#notice");
    if (!n) return;
    n.textContent = message;
    n.className = "notice show" + (error ? " error" : "");
    if (error) n.scrollIntoView({ block: "nearest" });
  }
  function run(fn) {
    return (...args) => {
      try {
        const n = document.querySelector("#notice");
        if (n) n.className = "notice";
        const r = fn(...args);
        if (r && typeof r.then === "function")
          r.catch((e) => notice(e.message, true));
      } catch (e) {
        notice(e.message, true);
      }
    };
  }
  function source(text, options = {}) {
    const el = document.querySelector("#source");
    const isDemo = options.isDemo === true;
    if (el) {
      el.hidden = isDemo;
      el.textContent = isDemo ? "" : text;
    }
  }
  function panda(className = "panda") {
    const data = root.PandaoPanda;
    if (!data) return null;
    return h("img", { class: className, src: data.dataUri, alt: "", "aria-hidden": "true" });
  }
  async function copyText(text) {
    const value = String(text ?? "");
    if (!value) throw Error("没有可复制的内容");
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(value);
        return true;
      } catch (e) {
        /* fall through to the selection copy */
      }
    }
    const area = h("textarea", { "aria-hidden": "true" });
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    if (!ok) throw Error("浏览器未允许复制，请手动选中文字复制");
    return true;
  }
  function licenseLinks(meta) {
    return [
      h("span", { class: "license" }, [
        "个人与非商用免费 · 商用授权联系 ",
        h("a", { href: "mailto:tianchaodaxing@gmail.com", text: "tianchaodaxing@gmail.com" }),
      ]),
      h("a", {
        href: meta.repo + "/issues",
        target: "_blank",
        rel: "noopener",
        text: "使用反馈与定制需求 ↗",
      }),
      h("a", {
        href: "https://github.com/tianchaodaxing-beep/pandao-open-tools",
        target: "_blank",
        rel: "noopener",
        text: "全部工具 ↗",
      }),
    ];
  }
  // 左侧导航的仪表盘骨架
  function shell(meta) {
    document.title = meta.title + " · PANDAO";
    clear(document.body);
    document.body.classList.add("porcelain");
    const nav = h("nav", { class: "nav", role: "tablist", "aria-label": "主导航" });
    const title = h("h1"), subtitle = h("p", { class: "subtitle" }), tools = h("div", { class: "tools" });
    const noticeBox = h("div", { id: "notice", role: "status", "aria-live": "polite", class: "notice" });
    const content = h("div", { class: "content" }, noticeBox);
    const app = h("div", { class: "app" }, [
      h("aside", { class: "sidebar" }, [
        h("div", { class: "brand" }, [
          h("span", { class: "logo", "aria-hidden": "true", text: "P" }),
          h("span", { class: "brand-name", text: "PANDAO" }),
        ]),
        nav,
        h("div", { class: "sidebar-foot" }, licenseLinks(meta)),
      ]),
      h("main", { class: "main" }, [
        h("header", { class: "topbar" }, [h("div", { class: "topbar-title" }, [title, subtitle]), tools]),
        content,
      ]),
    ]);
    document.body.append(app);
    return { app, nav, title, subtitle, tools, content, notice: noticeBox };
  }
  function mount(meta) {
    document.title = meta.title + " · PANDAO";
    clear(document.body);
    document.body.classList.add("porcelain");
    const presets = h("nav", { class: "presets", "aria-label": "预设" });
    const tools = h("div", { class: "tools toolbar" });
    const hud = h("section", { class: "hud", id: "hud" });
    const noticeBox = h("div", {
      id: "notice",
      role: "status",
      "aria-live": "polite",
      class: "notice",
    });
    const input = h("div", { class: "input-col" });
    const output = h("div", { class: "output-col" });
    const sourceBox = h("div", { class: "source" }, [
      h("span", { id: "source", hidden: true }),
      h("span", { class: "tags" }, [
        h("span", { class: "tag", text: "数据在本机处理" }),
      ]),
    ]);
    const header = h("header", { class: "app-top topbar" }, [
      h("div", { class: "brand" }, [
        h("span", { class: "logo", "aria-hidden": "true", text: "P" }),
        h("span", { class: "brand-name", text: "PANDAO" }),
      ]),
      presets,
      tools,
    ]);
    const body = h("main", { class: "app-body" }, [
      h("section", { class: "hero" }, [
        h("div", { class: "hero-text" }, [
          h("p", { class: "eyebrow", text: meta.category }),
          h("h1", { text: meta.title }),
          h("p", { class: "subtitle", text: meta.description }),
        ]),
        sourceBox,
      ]),
      noticeBox,
      hud,
      h("div", { class: "workspace" }, [input, output]),
    ]);
    const foot = h("footer", { class: "window-foot" }, licenseLinks(meta));
    const win = h("div", { class: "window" }, [header, body, foot]);
    document.body.append(win);
    return { window: win, header, presets, tools, hud, input, output, notice: noticeBox };
  }
  function table(columns, rows) {
    const head = h(
      "thead",
      {},
      h("tr", {}, columns.map((c) => h("th", { text: c.label || c }))),
    );
    const body = h(
      "tbody",
      {},
      rows.map((row) =>
        h(
          "tr",
          {},
          columns.map((c) =>
            h("td", {
              raw: !(c.translate || c.key === "status" || c.key === "state" || c.label === "状态" || c.label === "关键任务"),
              class: (c.wrap ? "wrap " : "") + (c.number ? "numeric" : ""),
              text:
                typeof c === "string"
                  ? (row[c] ?? "")
                  : typeof c.value === "function"
                    ? c.value(row)
                    : (row[c.key] ?? ""),
            }),
          ),
        ),
      ),
    );
    return h("div", { class: "table-wrap" }, h("table", {}, [head, body]));
  }
  function metrics(items) {
    return h(
      "div",
      { class: "metrics" },
      items.map((i) =>
        h("div", { class: "metric" }, [
          h("div", { class: "label", text: i[0] }),
          h("div", { class: "value", text: i[1] }),
          h("div", { class: "unit", text: i[2] || "" }),
        ]),
      ),
    );
  }
  function badge(text, tone = "healthy") {
    return h("span", { class: "badge " + tone }, [].concat(text));
  }
  function line(pairs) {
    return h("p", { class: "summary-line" }, pairs.map(([label, value]) =>
      h("span", { class: "sum-item" }, [
        h("span", { class: "sum-label", text: label }),
        h("span", { class: "sum-value" }, [].concat(value)),
      ]),
    ));
  }
  function kpiPrimary(item) {
    const tone = item.tone || "healthy";
    return h("div", { class: "hud-card b-hud-card kpi-primary tone-" + tone }, [
      h("div", { class: "kpi-main" }, [
        h("p", { class: "kpi-label", text: item.label }),
        h("p", { class: "kpi-value" }, [
          h("span", {}, [].concat(item.value)),
          item.unit ? h("span", { class: "kpi-unit", text: item.unit }) : null,
        ]),
        h("div", { class: "kpi-meta" }, [
          item.badge ? badge(item.badge, tone) : null,
          item.note ? h("span", { class: "kpi-note" }, [].concat(item.note)) : null,
        ]),
        item.aux && item.aux.length
          ? h("div", { class: "kpi-aux" }, item.aux.map((a) =>
              h("div", { class: "kpi-aux-item" }, [
              h("span", { class: "kpi-aux-label", text: a.label }),
              h("strong", {}, [].concat(a.value)),
              ]),
            ))
          : null,
      ]),
      panda("panda"),
    ]);
  }
  function kpiAux(item) {
    return h("div", { class: "hud-card b-hud-card kpi-aux-card" }, [
      h("p", { class: "kpi-label", text: item.label }),
      h("p", { class: "kpi-aux-value" }, [
        h("span", {}, [].concat(item.value)),
        item.unit ? h("span", { class: "kpi-unit", text: item.unit }) : null,
      ]),
      item.note ? h("p", { class: "kpi-note" }, [].concat(item.note)) : null,
    ]);
  }
  function dial(item) {
    const percent = Math.max(0, Math.min(100, Number(item.percent) || 0));
    const radius = 42, circumference = 2 * Math.PI * radius;
    const dash = (percent / 100) * circumference;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("class", "dial-svg");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", String(item.label) + " " + percent.toFixed(1) + "%");
    const track = document.createElementNS(ns, "circle");
    track.setAttribute("cx", "50");
    track.setAttribute("cy", "50");
    track.setAttribute("r", String(radius));
    track.setAttribute("class", "dial-track");
    const value = document.createElementNS(ns, "circle");
    value.setAttribute("cx", "50");
    value.setAttribute("cy", "50");
    value.setAttribute("r", String(radius));
    value.setAttribute("class", "dial-value tone-" + (item.tone || "healthy"));
    value.setAttribute("stroke-dasharray", dash.toFixed(2) + " " + circumference.toFixed(2));
    value.setAttribute("transform", "rotate(-90 50 50)");
    svg.append(track, value);
    const figure = h("div", { class: "dial-figure", raw: true });
    figure.append(svg);
    return h("div", { class: "hud-card b-hud-card dial-card" }, [
      figure,
      h("div", { class: "dial-text" }, [
        h("p", { class: "kpi-label", text: item.label }),
        h("p", { class: "dial-value-text", text: percent.toFixed(item.decimals ?? 1) + "%" }),
        item.note ? h("p", { class: "kpi-note" }, [].concat(item.note)) : null,
      ]),
    ]);
  }
  function radar(item) {
    const total = item.segments.reduce((s, x) => s + (Number(x.value) || 0), 0);
    const bar = h("div", { class: "radar-bar" }, item.segments.filter((s) => Number(s.value) > 0).map((s) =>
      h("span", {
        class: "radar-seg tone-" + (s.tone || "blue"),
        style: "flex:" + Number(s.value) + " 1 0",
        title: s.label + "：" + s.value,
      }),
    ));
    const legend = h("ul", { class: "radar-legend" }, item.segments.map((s) =>
      h("li", {}, [
        h("i", { class: "dot tone-" + (s.tone || "blue") }),
        h("span", { text: s.label }),
        h("strong", { text: String(s.value) }),
      ]),
    ));
    return h("div", { class: "hud-card b-hud-card radar-card" }, [
      h("p", { class: "kpi-label", text: item.label }),
      bar,
      legend,
      total ? null : h("p", { class: "kpi-note", text: "暂无数据" }),
    ]);
  }
  function number(value, label, min = -Infinity, max = Infinity) {
    if (value === null || value === undefined || String(value).trim() === "")
      throw Error("请填写" + label);
    const n = Number(String(value).replace(/,/g, ""));
    if (!Number.isFinite(n) || n < min || n > max)
      throw Error(
        label +
          "须为" +
          (min === -Infinity
            ? "有效数字"
            : min + "至" + (max === Infinity ? "更大" : max) + "之间的数字"),
      );
    return n;
  }
  function money(n) {
    return new Intl.NumberFormat("zh-CN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n);
  }
  function values(form) {
    return Object.fromEntries(new FormData(form));
  }
  function download(name, data, type = "text/plain;charset=utf-8") {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = h("a", { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function safeCell(value) {
    return typeof value === "string" && /^[\s]*[=+@-]/.test(value)
      ? "'" + value
      : value;
  }
  function exportRows(name, rows) {
    if (root.PandaoLang) { name = root.PandaoLang.t(name); rows = root.PandaoLang.headers(rows); }
    if (!rows.length) throw Error("没有可导出的结果");
    const safe = rows.map((r) =>
      Object.fromEntries(Object.entries(r).map(([k, v]) => [k, safeCell(v)])),
    );
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(safe), "结果");
    XLSX.writeFile(book, name.endsWith(".xlsx") ? name : name + ".xlsx");
  }
  async function readRows(file, dateHeaders = [], expectedHeaders = []) {
    if (!file) throw Error("请选择表格");
    if (file.size > 10 * 1024 * 1024) throw Error("请选择小于10 MB的表格");
    if (!/\.(xlsx|xls|csv|tsv)$/i.test(file.name))
      throw Error("请选择 Excel 或 CSV 表格");
    let book;
    if (/\.(csv|tsv)$/i.test(file.name)) {
      const bytes = await file.arrayBuffer();
      let txt = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
      if (txt.includes("\uFFFD"))
        txt = new TextDecoder("gb18030").decode(bytes);
      book = XLSX.read(txt, { type: "string", raw: true });
    } else
      book = XLSX.read(await file.arrayBuffer(), {
        type: "array",
        cellDates: dateHeaders.length > 0,
      });
    const sheet = book.Sheets[book.SheetNames[0]];
    if (!sheet) throw Error("表格没有工作表");
    const data = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: "",
      blankrows: false,
    });
    if (!data.length) throw Error("表格没有数据");
    if (data.length > 20001) throw Error("单次最多读取20,000行，请拆分文件");
    const headers = data.shift().map((x) =>
      String(x).replace(/^\uFEFF/, "").trim(),
    );
    if (root.PandaoLang) for (let i = 0; i < headers.length; i++) headers[i] = root.PandaoLang.canonicalHeader(headers[i], expectedHeaders);
    if (headers.some((x) => !x) || new Set(headers).size !== headers.length)
      throw Error("第一行须为非空且不重复的列名");
    const rows = data
      .filter((r) => r.some((x) => String(x).trim()))
      .map((r) => Object.fromEntries(headers.map((k, i) => {
        const v = r[i];
        const value = dateHeaders.includes(k) && v instanceof Date
          ? [v.getFullYear(), String(v.getMonth() + 1).padStart(2, "0"), String(v.getDate()).padStart(2, "0")].join("-")
          : v ?? "";
        return [k, value];
      })));
    if (!rows.length) throw Error("表格没有数据行，请填写模板后重新选择");
    return { headers, rows, name: file.name };
  }
  function fileInput(
    label,
    onRead,
    multiple = false,
    accept = ".xlsx,.xls,.csv,.tsv",
  ) {
    const input = h("input", { type: "file", accept, multiple });
    input.addEventListener(
      "change",
      run(async () => {
        const fs = Array.from(input.files);
        if (!fs.length) return;
        await onRead(multiple ? fs : fs[0]);
      }),
    );
    return h("label", { class: "field filedrop" }, [
      h("span", { text: label }),
      input,
    ]);
  }
  function dataPanel(title, template, onRead) {
    const p = panel(title);
    p.append(
      fileInput("选择表格", async (f) => {
        const data = await readRows(f);
        await onRead(data);
        source("文件：" + f.name);
        notice("已读取 " + data.rows.length + " 行");
      }),
      actions(
        button("下载输入模板", run(() => exportRows("输入模板.xlsx", template))),
      ),
    );
    return p;
  }
  root.Pandao = {
    h,
    clear,
    panel,
    field,
    button,
    actions,
    notice,
    run,
    source,
    panda,
    copyText,
    mount,
    shell,
    table,
    metrics,
    badge,
    line,
    kpiPrimary,
    kpiAux,
    dial,
    radar,
    number,
    money,
    values,
    download,
    safeCell,
    exportRows,
    readRows,
    fileInput,
    dataPanel,
  };
})(globalThis);
