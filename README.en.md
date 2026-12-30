# Timesheet and service fee calculator

[Simplified Chinese](README.md) · English

Log hours by person and project, set hour and fee limits per project, get an alert before a limit is reached, see exactly which entries went over, and send clients a clean statement.

Runs locally in your browser and works offline. No account or paid API is required.

[Open online](https://tianchaodaxing-beep.github.io/pandao-timesheet/?lang=en) · [Download](https://github.com/tianchaodaxing-beep/pandao-timesheet/releases/latest) · [All projects](https://github.com/tianchaodaxing-beep/pandao-open-tools)

## Getting started

Download and extract the ZIP, then open `index.html`. On Windows you can double-click `Start-tool.cmd`. Keep the entire extracted folder together. Click **English** in the header; use the same button to return to Chinese. Language selection preserves current inputs. Use `?lang=en` for a direct English page.

1. Under **Time entries**, enter date, person, project, hours, hourly rate and billable status, or fill in the template and import it.
2. Under **Project limits**, set an hour limit, a fee limit and an alert percentage for each project (80% if left blank). A limit can restart every period or run for the whole project.
3. The **Dashboard** shows the billable total, billable utilization, projects over or on alert, and the remaining budget. The chart covers all projects or one project, by day or week, in fees or hours. Point at a day to see its figures.
4. **Over-limit entries** lists each entry beyond the limit. For the entry that crosses the limit, only the part beyond it is counted.
5. Under **Statements and export**, choose a project, then print an A4 statement, save it as PDF, export Excel or CSV, or copy it as text.

## Client statement and internal sheet

The two documents are separate, and each covers only the selected project.

- The client statement has the client, project, period, time entries, fees, agreed limit and any overage. It leaves out internal cost, margin, utilization and non-billable hours. Before every export or print, the tool checks each field and stops if it finds internal data, another project or totals that do not match.
- The internal budget sheet adds cost per hour, gross profit, margin and utilization for your own review.

## How limits work

- Only billable hours use up a limit.
- Projects are counted separately. What is left on one project never offsets an overage on another.
- Usage at or above the alert percentage shows **Alert**; usage above the limit shows **Over**. Exactly 100% is still **Alert**.
- When two project names look alike (extra spaces or different capitals), the tool offers to merge them. It never merges them by itself.

## Files and data

Spreadsheet import supports `.xlsx`, `.xls`, `.csv` and `.tsv`. Only the first worksheet is read. A spreadsheet is limited to 20,000 rows and 10 MB. Text-file support varies by tool.

Spreadsheet templates and export headers follow the selected language. Chinese and English template headers can both be imported. User-entered content and numeric results are retained as entered. Data is processed on your device and is not uploaded by the tool. External feedback links open GitHub. Inputs are not saved automatically. Before closing, use **Save backup** under **Statements and export** to get a JSON file. **Restore** brings back entries, limits, costs and filters, also offline.

## Supported scope

A person's total hours cannot exceed 24 in one day. A period can span up to 731 days, with up to 2,000 projects. The tool summarizes entered service fees; it does not calculate payroll, overtime, taxes or employment-law requirements.

## Development and licensing

Run `npm test` with Node.js 20 or later. Using the page requires no Node.js installation or runtime dependency.

v2 adds the dashboard, hour and fee limits per project, over-limit alerts, separate client and internal documents, and local backups. Version 1.1.0 adds billable utilization, non-billable hours and the effective hourly rate, plus project and person filters, three presets, one-step undo, live recalculation, a copyable billing statement and A4 printing. Version 1.0.5 fixed year-end date handling.

Starting with version 1.0.5, the tool is free for personal and non-commercial use. Commercial use requires a separate written license. Contact [tianchaodaxing@gmail.com](mailto:tianchaodaxing@gmail.com).

Version 1.0.4 and earlier releases retain their original MIT license.

See the [license](LICENSE). SheetJS Community Edition 0.20.3 uses Apache-2.0. See [third-party notices](THIRD_PARTY_NOTICES.md).

## Feedback

Use the [issue tracker](https://github.com/tianchaodaxing-beep/pandao-timesheet/issues) to describe your use case and expected result. Use fictional examples in public reports; do not post customer data or credentials.

## Contact

Project enquiries and collaboration: [tianchaodaxing@gmail.com](mailto:tianchaodaxing@gmail.com)
