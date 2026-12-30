(function (root) {
  "use strict";
  const U = root.Pandao, h = U.h;

  function workbench(config) {
    const app = U.mount(config);
    document.body.classList.add("planning-tool");
    if (config.key === "schedule") document.body.classList.add("schedule-tool");

    const form = h("form", { class: "grid" });
    for (const [label, key, value, type, choices, wide] of config.parameters || []) {
      const f = U.field(label, key, value, type || "text", choices);
      if (wide) f.wrap.classList.add("wide");
      form.append(f.wrap);
    }
    const inputPanel = U.panel(config.inputTitle);
    inputPanel.append(form);

    const outputPanel = U.panel(config.outputTitle);
    const errorBox = h("div", { class: "output-error", role: "alert", hidden: true });
    const outputBody = h("div", { class: "output-body" });
    outputPanel.append(errorBox, outputBody);

    const edit = h("div"), pages = h("div", { class: "actions" });
    const filterBar = h("div", { class: "filters" });
    const size = 10;
    let records = config.examples.map((r) => ({ ...r }));
    let page = 0, fresh = false, isDemo = true, sourceText = "演示数据";
    let lastValue = null, undo = null, editStreak = false, activePreset = "";
    let filter = {}, timer = null;

    const defaults = Object.fromEntries((config.parameters || []).map(([, key, value]) => [key, value]));

    function readParams() {
      const p = U.values(form);
      if ("currency" in p && !String(p.currency).trim()) throw Error("请填写币种");
      return p;
    }
    function applyParams(p) {
      for (const [, key] of config.parameters || []) {
        const el = form.elements[key];
        if (el && p[key] !== undefined) el.value = p[key];
      }
    }
    function snapshot() {
      let params = {};
      try { params = readParams(); } catch (e) { params = { ...defaults }; }
      return { records: records.map((r) => ({ ...r })), params, filter: { ...filter }, isDemo, sourceText, page, activePreset };
    }
    function updateUndo() {
      const btn = app.tools.querySelector(".undo-button");
      if (btn) btn.disabled = !undo;
    }
    function commit(action) {
      undo = snapshot();
      editStreak = false;
      action();
      updateUndo();
    }
    function beginEdit() {
      if (!editStreak) { undo = snapshot(); editStreak = true; updateUndo(); }
      isDemo = false;
      sourceText = "手动资料";
      if (activePreset) { activePreset = ""; renderPresets(); }
    }
    function undoLast() {
      if (!undo) return;
      const state = undo;
      undo = null;
      editStreak = false;
      records = state.records.map((r) => ({ ...r }));
      applyParams(state.params);
      filter = { ...state.filter };
      isDemo = state.isDemo;
      sourceText = state.sourceText;
      activePreset = state.activePreset;
      page = state.page;
      render();
      renderPresets();
      recalculate();
      U.notice("已撤销上一步");
    }

    function mapped(data) {
      const missing = config.columns.filter((c) => !data.headers.includes(c.label));
      if (missing.length)
        throw Error("表格缺少列：" + missing.map((c) => c.label).join("、") + "。请使用输入模板。");
      return data.rows.map((row) =>
        Object.fromEntries(config.columns.map((c) => [
          c.key,
          c.key === "billable" && /^(yes|no)$/i.test(String(row[c.label]))
            ? (String(row[c.label]).toLowerCase() === "yes" ? "是" : "否")
            : row[c.label],
        ])),
      );
    }

    function render() {
      page = Math.min(page, Math.max(0, Math.ceil(records.length / size) - 1));
      const head = h("thead", {}, h("tr", {}, [
        ...config.columns.map((c) => h("th", { text: c.label })),
        h("th", { text: "操作" }),
      ]));
      const body = h("tbody", {}, records.slice(page * size, (page + 1) * size).map((r, i) => {
        const index = page * size + i;
        return h("tr", {}, [
          ...config.columns.map((c) => {
            const f = U.field(c.label, "row-" + index + "-" + c.key, r[c.key] ?? "", c.type || "text", c.choices);
            f.input.setAttribute("aria-label", "第" + (index + 1) + "行" + c.label);
            const onEdit = () => { beginEdit(); r[c.key] = f.input.value; schedule(); };
            f.input.addEventListener("input", onEdit);
            f.input.addEventListener("change", onEdit);
            return h("td", {}, f.input);
          }),
          h("td", {}, U.button("移除", () => {
            commit(() => {
              records.splice(index, 1);
              isDemo = false;
              sourceText = "手动资料";
              activePreset = "";
            });
            render();
            recalculate();
          })),
        ]);
      }));
      U.clear(edit).append(h("div", { class: "table-wrap editor-table" }, h("table", {}, [head, body])));
      U.clear(pages).append(
        U.button("上一页", () => { if (page > 0) { page--; render(); } }),
        h("span", { class: "page-state", text: "第" + (page + 1) + " / " + Math.max(1, Math.ceil(records.length / size)) + "页 · 共" + records.length + "行" }),
        U.button("下一页", () => { if ((page + 1) * size < records.length) { page++; render(); } }),
      );
      renderFilters();
    }

    function renderFilters() {
      if (!config.filters) return;
      U.clear(filterBar).append(...config.filters.map((f) => {
        const options = [["", "全部"]].concat(
          [...new Set(records.map((r) => String(r[f.key] ?? "")).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
        );
        const field = U.field(f.label, "filter-" + f.key, filter[f.key] || "", "text", options);
        field.input.addEventListener("change", () => {
          filter[f.key] = field.input.value;
          beginEdit();
          schedule();
        });
        return field.wrap;
      }));
    }

    function renderPresets() {
      U.clear(app.presets).append(...(config.presets || []).map((p) =>
        h("button", {
          type: "button",
          class: "preset-tab" + (activePreset === p.id ? " active" : ""),
          text: p.label,
          onclick: U.run(() => {
            commit(() => {
              records = p.rows.map((r) => ({ ...r }));
              applyParams({ ...defaults, ...(p.parameters || {}) });
              filter = {};
              page = 0;
              isDemo = true;
              sourceText = p.label;
              activePreset = p.id;
            });
            render();
            renderPresets();
            recalculate();
          }),
        }),
      ));
    }

    function renderHud(value, params) {
      const hud = config.hud ? config.hud(value, params) : null;
      U.clear(app.hud);
      app.hud.hidden = !hud;
      if (!hud) return;
      const cards = [];
      if (hud.primary) cards.push(U.kpiPrimary(hud.primary));
      for (const item of hud.aux || []) cards.push(U.kpiAux(item));
      if (hud.dial) cards.push(U.dial(hud.dial));
      if (hud.radar) cards.push(U.radar(hud.radar));
      app.hud.append(...cards);
    }

    function renderOutput(value, params) {
      U.clear(outputBody).append(...config.view(value, params));
      errorBox.hidden = true;
      errorBox.replaceChildren();
    }

    function recalculate() {
      let params;
      try {
        params = readParams();
        const value = config.compute(records, params, filter);
        lastValue = value;
        fresh = true;
        renderOutput(value, params);
        renderHud(value, params);
        U.source(sourceText, { isDemo });
      } catch (e) {
        fresh = false;
        U.source(sourceText, { isDemo });
        errorBox.hidden = false;
        errorBox.replaceChildren(
          h("strong", { text: "暂时无法计算：" }),
          h("span", { text: e.message }),
        );
        if (!lastValue) U.clear(outputBody).append(h("p", { class: "empty", text: "修正上面的提示后会自动重新计算。" }));
      }
      updateUndo();
      return fresh;
    }

    function schedule() {
      clearTimeout(timer);
      if (records.length > 500) timer = setTimeout(recalculate, 150);
      else recalculate();
    }

    form.addEventListener("input", () => { beginEdit(); schedule(); });
    form.addEventListener("change", () => { beginEdit(); schedule(); });

    inputPanel.append(
      filterBar,
      edit,
      pages,
      U.actions(
        U.button("添加一行", () => {
          commit(() => {
            if (records.length >= 20000) throw Error("单次最多20,000行");
            records.push(Object.fromEntries(config.columns.map((c) => [c.key, c.default ?? ""])));
            page = Math.floor((records.length - 1) / size);
            isDemo = false;
            sourceText = "手动资料";
            activePreset = "";
          });
          render();
          renderPresets();
          recalculate();
        }),
        U.button("恢复演示", () => {
          commit(() => {
            records = config.examples.map((r) => ({ ...r }));
            applyParams(defaults);
            filter = {};
            page = 0;
            isDemo = true;
            sourceText = "演示数据";
            activePreset = "";
          });
          render();
          renderPresets();
          recalculate();
        }),
        U.button(config.calculateLabel, () => recalculate(), true),
      ),
    );

    const files = U.panel("导入与模板");
    files.append(
      U.fileInput("选择表格", async (file) => {
        const data = await U.readRows(
          file,
          config.columns.filter((c) => c.type === "date").map((c) => c.label),
          config.columns.map((c) => c.label),
        );
        const candidate = mapped(data);
        commit(() => {
          records = candidate;
          filter = {};
          page = 0;
          isDemo = false;
          sourceText = "文件：" + file.name;
          activePreset = "";
        });
        render();
        renderPresets();
        recalculate();
        U.notice("已读取 " + records.length + " 行");
      }),
      U.actions(U.button("下载输入模板", () =>
        U.exportRows("输入模板.xlsx", config.examples.map((r) =>
          Object.fromEntries(config.columns.map((c) => [c.label, r[c.key] ?? ""])),
        )),
      )),
    );

    app.tools.append(
      U.button(config.copyLabel || "复制摘要", async () => {
        if (!lastValue || !fresh) throw Error("请先重新计算");
        await U.copyText(config.copy(lastValue, readParams()));
        U.notice("已复制到剪贴板");
      }),
      U.button(config.exportLabel, () => {
        if (!fresh) throw Error("请先重新计算");
        U.exportRows(config.title + ".xlsx", config.export(config.compute(records, readParams(), filter), readParams()));
      }),
      U.button("打印", () => { window.print(); }),
    );
    const undoButton = U.button("撤销", undoLast);
    undoButton.classList.add("undo-button");
    undoButton.disabled = true;
    app.tools.append(undoButton);

    app.input.append(inputPanel, files);
    app.output.append(outputPanel);
    renderPresets();
    render();
    recalculate();
    return { app, output: outputPanel, recalculate };
  }

  function bars(items, format = U.money) {
    const max = Math.max(0, ...items.map((r) => Math.max(0, r.value)));
    const chart = h("div", { class: "business-bars" }, items.slice(0, 500).map((r) =>
      h("div", { class: "business-bar" }, [
        h("div", { class: "bar-label" }, [h("span", { text: r.label }), h("strong", { text: format(r.value) })]),
        h("div", { class: "bar-track" }, h("div", {
          class: "bar-fill" + (r.alert ? " alert" : ""),
          style: "width:" + (max ? (Math.max(0, r.value) / max) * 100 : 0) + "%",
        })),
      ]),
    ));
    if (items.length > 500) chart.prepend(h("p", { text: "图表预览前500项；导出包含全部结果。" }));
    return chart;
  }
  function table(columns, rows) {
    const t = U.table(columns, rows.slice(0, 500));
    if (rows.length > 500) return h("div", {}, [h("p", { text: "表格预览前500行；导出包含全部结果。" }), t]);
    return t;
  }
  function heading(text) {
    return h("h3", { text });
  }
  root.ToolEditor = { workbench, bars, table, heading };
})(globalThis);
