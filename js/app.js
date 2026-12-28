import { analyzeFilings } from "./data-engine.js";
import { renderProfitChart, renderRevenueChart } from "./charts.js";

const SAMPLE_URL = "./filings.json";
const MAX_COMPANY_DISPLAY = 120;
const THEME_KEY = "filesure-brief-theme";

const state = {
  analysis: null,
  activeFilter: "all",
  companyExpanded: false,
  expandedYears: new Set(),
};

const dom = {
  themeToggleBtn: document.getElementById("themeToggleBtn"),
  themeIcon: document.getElementById("themeIcon"),
  themeLabel: document.getElementById("themeLabel"),
  uploadSection: document.getElementById("uploadSection"),
  toggleUploadBtn: document.getElementById("toggleUploadBtn"),
  closeUploadBtn: document.getElementById("closeUploadBtn"),
  jsonFileInput: document.getElementById("jsonFileInput"),
  jsonPasteInput: document.getElementById("jsonPasteInput"),
  analyzePasteBtn: document.getElementById("analyzePasteBtn"),
  loadSampleBtn: document.getElementById("loadSampleBtn"),
  statusBanner: document.getElementById("statusBanner"),
  reportRoot: document.getElementById("reportRoot"),
  emptyState: document.getElementById("emptyState"),
  emptyStateText: document.getElementById("emptyStateText"),
  emptyLoadSampleBtn: document.getElementById("emptyLoadSampleBtn"),
  emptyOpenUploadBtn: document.getElementById("emptyOpenUploadBtn"),
  companyName: document.getElementById("companyName"),
  datasetNote: document.getElementById("datasetNote"),
  heroMeta: document.getElementById("heroMeta"),
  storySummary: document.getElementById("storySummary"),
  kpiGrid: document.getElementById("kpiGrid"),
  highlightsStrip: document.getElementById("highlightsStrip"),
  revenueChart: document.getElementById("revenueChart"),
  profitChart: document.getElementById("profitChart"),
  yearsTableBody: document.getElementById("yearsTableBody"),
  eventsTimeline: document.getElementById("eventsTimeline"),
  footerStats: document.getElementById("footerStats"),
  chartTooltip: document.getElementById("chartTooltip"),
  openAuditBtn: document.getElementById("openAuditBtn"),
  tableAuditBtn: document.getElementById("tableAuditBtn"),
  closeAuditBtn: document.getElementById("closeAuditBtn"),
  auditBadge: document.getElementById("auditBadge"),
  drawerBackdrop: document.getElementById("drawerBackdrop"),
  auditDrawer: document.getElementById("auditDrawer"),
  drawerIssuesList: document.getElementById("drawerIssuesList"),
  drawerRejectedSection: document.getElementById("drawerRejectedSection"),
  drawerRejectedList: document.getElementById("drawerRejectedList"),
  factsVsAssumptions: document.getElementById("factsVsAssumptions"),
};

function makeEl(tag, className = "", text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null) node.textContent = text;
  return node;
}

function makeMoneyNode(formatted, numericValue) {
  const wrap = makeEl("span", "money-val");
  if (numericValue === null || numericValue === undefined || !formatted) {
    wrap.textContent = "—";
    return wrap;
  }
  if (numericValue < 0) {
    wrap.classList.add("trend-down");
    const arrow = makeEl("span", "arrow-icon", "↓");
    arrow.setAttribute("aria-label", "negative");
    wrap.append(arrow, document.createTextNode(formatted));
  } else if (numericValue > 0) {
    wrap.classList.add("trend-up");
    const arrow = makeEl("span", "arrow-icon", "↑");
    arrow.setAttribute("aria-label", "positive");
    wrap.append(arrow, document.createTextNode(formatted));
  } else {
    wrap.textContent = formatted;
  }
  return wrap;
}

function setBanner(type, title, detail = "") {
  dom.statusBanner.innerHTML = "";
  dom.statusBanner.className = `status-banner ${type}`;
  const strong = makeEl("strong", "", title);
  dom.statusBanner.appendChild(strong);
  if (detail) {
    dom.statusBanner.appendChild(makeEl("span", "", detail));
  }
  dom.statusBanner.classList.remove("hidden");
}

function clearBanner() {
  dom.statusBanner.classList.add("hidden");
  dom.statusBanner.innerHTML = "";
}

function openUploadPanel() {
  dom.uploadSection.classList.remove("hidden");
  dom.toggleUploadBtn.setAttribute("aria-expanded", "true");
}

function closeUploadPanel() {
  dom.uploadSection.classList.add("hidden");
  dom.toggleUploadBtn.setAttribute("aria-expanded", "false");
}

function openAuditDrawer(filter = "all") {
  state.activeFilter = filter;
  updateFilterPills();
  renderDrawerContent();
  dom.drawerBackdrop.classList.remove("hidden");
  dom.auditDrawer.classList.remove("hidden");
  document.body.style.overflow = "hidden";
  dom.auditDrawer.focus();
}

function closeAuditDrawer() {
  dom.drawerBackdrop.classList.add("hidden");
  dom.auditDrawer.classList.add("hidden");
  document.body.style.overflow = "";
}

function updateFilterPills() {
  document.querySelectorAll(".filter-pill").forEach((pill) => {
    const isActive = pill.dataset.filter === state.activeFilter;
    pill.classList.toggle("active", isActive);
    pill.setAttribute("aria-selected", String(isActive));
  });
}

function renderCompanyName(company) {
  dom.companyName.innerHTML = "";
  if (company.length <= MAX_COMPANY_DISPLAY || state.companyExpanded) {
    dom.companyName.textContent = company;
    if (company.length > MAX_COMPANY_DISPLAY) {
      const btn = makeEl("button", "inline-toggle", "Show less");
      btn.type = "button";
      btn.addEventListener("click", () => {
        state.companyExpanded = false;
        renderCompanyName(company);
      });
      dom.companyName.appendChild(btn);
    }
    return;
  }

  dom.companyName.textContent = `${company.slice(0, MAX_COMPANY_DISPLAY)}…`;
  const btn = makeEl("button", "inline-toggle", "Show full name");
  btn.type = "button";
  btn.addEventListener("click", () => {
    state.companyExpanded = true;
    renderCompanyName(company);
  });
  dom.companyName.appendChild(btn);
}

function buildOneMinuteStory(analysis) {
  const frag = document.createDocumentFragment();
  const inc = analysis.events.find((e) => e.form === "Incorporation");
  const reportedYears = analysis.years.filter((y) => y.hasAccounts);
  const latest = reportedYears[reportedYears.length - 1];
  const lossYears = reportedYears.filter((y) => y.profitInr < 0);
  const missingYears = analysis.summary.missingYears;
  const flaggedYear = reportedYears.find((y) => y.confidence === "likely, unconfirmed");
  const loanConflict = analysis.issues.find((i) => i.id === "loan_date_conflict");

  // Crisp one-liner summary
  const line = makeEl("p", "story-oneliner");
  if (latest) {
    line.append(
      inc ? `Incorporated ${inc.filedDate}. ` : "",
      "Latest reported year ",
      makeEl("strong", "", `FY ${latest.financialYear}`),
      ": ",
      makeEl("strong", "", latest.revenueFormatted),
      " revenue and "
    );
    const pStrong = makeEl(
      "strong",
      latest.profitInr < 0 ? "trend-down" : latest.profitInr > 0 ? "trend-up" : "",
      `${latest.profitInr < 0 ? "↓ " : latest.profitInr > 0 ? "↑ " : ""}${latest.profitFormatted}`
    );
    line.append(pStrong, latest.profitInr < 0 ? " loss." : " profit.");
  } else {
    line.textContent = "Summary generated from the uploaded filings.";
  }
  frag.appendChild(line);

  // Scannable takeaway chips
  const bullets = makeEl("ul", "story-bullets");

  const first = reportedYears[0];
  if (first && first.isPartYear) {
    bullets.appendChild(
      makeEl("li", "story-bullet neutral", `FY ${first.financialYear} was a part year`)
    );
  }
  if (lossYears.length > 0) {
    bullets.appendChild(
      makeEl(
        "li",
        "story-bullet negative",
        `↓ Losses: ${lossYears.map((y) => `FY ${y.financialYear}`).join(", ")}`
      )
    );
  } else if (reportedYears.length > 0) {
    bullets.appendChild(makeEl("li", "story-bullet positive", "↑ Profitable in all reported years"));
  }
  if (missingYears.length > 0) {
    bullets.appendChild(
      makeEl("li", "story-bullet neutral", `Missing: FY ${missingYears.join(", ")}`)
    );
  }
  if (flaggedYear) {
    bullets.appendChild(
      makeEl(
        "li",
        "story-bullet warning",
        `${flaggedYear.filingId}: ${flaggedYear.revenueFormatted} (likely, unconfirmed)`
      )
    );
  }
  if (loanConflict) {
    bullets.appendChild(
      makeEl("li", "story-bullet negative", "Loan repayment dated before registration")
    );
  }

  frag.appendChild(bullets);
  return frag;
}

function renderKPIs(analysis) {
  dom.kpiGrid.innerHTML = "";
  const reported = analysis.years.filter((y) => y.hasAccounts);
  const latest = reported[reported.length - 1] || null;
  const totalYears = analysis.years.length;
  const missingCount = analysis.summary.missingYears.length;
  const issueCount = analysis.issues.length;

  // KPI 1: Latest Revenue
  const kpi1 = makeEl(
    "div",
    `kpi-card ${latest && latest.revenueInr < 0 ? "kpi-negative" : "kpi-brand"}`
  );
  kpi1.appendChild(makeEl("span", "kpi-label", "Latest Revenue"));
  const v1 = makeEl("span", "kpi-value");
  if (latest) {
    v1.appendChild(makeMoneyNode(latest.revenueFormatted, latest.revenueInr));
  } else {
    v1.textContent = "—";
  }
  kpi1.appendChild(v1);
  kpi1.appendChild(
    makeEl(
      "span",
      "kpi-sub",
      latest ? `FY ${latest.financialYear} · ${latest.filingId}` : "No accounts reported"
    )
  );

  // KPI 2: Latest Profit / Loss
  const kpi2 = makeEl(
    "div",
    `kpi-card ${latest ? (latest.profitInr < 0 ? "kpi-negative" : "kpi-positive") : "kpi-neutral"}`
  );
  kpi2.appendChild(makeEl("span", "kpi-label", "Latest Profit / Loss"));
  const v2 = makeEl("span", "kpi-value");
  if (latest) {
    v2.appendChild(makeMoneyNode(latest.profitFormatted, latest.profitInr));
  } else {
    v2.textContent = "—";
  }
  kpi2.appendChild(v2);
  kpi2.appendChild(
    makeEl(
      "span",
      "kpi-sub",
      latest && latest.marginPct !== null ? `${latest.marginPct}% net margin` : "—"
    )
  );

  // KPI 3: Coverage (neutral styling for missing data)
  const kpi3 = makeEl("div", "kpi-card kpi-neutral");
  kpi3.appendChild(makeEl("span", "kpi-label", "Filing Coverage"));
  kpi3.appendChild(
    makeEl("span", "kpi-value", `${reported.length} of ${totalYears} FYs`)
  );
  kpi3.appendChild(
    makeEl(
      "span",
      "kpi-sub kpi-sub-missing",
      missingCount > 0
        ? `— Missing: ${analysis.summary.missingYears.join(", ")}`
        : "Complete range reported"
    )
  );

  // KPI 4: Data Quality Issues (opens drawer)
  const kpi4 = makeEl(
    "button",
    `kpi-card clickable ${issueCount > 0 ? "kpi-warning" : "kpi-positive"}`
  );
  kpi4.type = "button";
  kpi4.addEventListener("click", () => openAuditDrawer("all"));
  kpi4.appendChild(makeEl("span", "kpi-label", "Audit Notes"));
  kpi4.appendChild(
    makeEl(
      "span",
      "kpi-value",
      `${issueCount} ${issueCount === 1 ? "issue" : "issues"}`
    )
  );
  kpi4.appendChild(makeEl("span", "kpi-sub", "Inspect drawer →"));

  dom.kpiGrid.append(kpi1, kpi2, kpi3, kpi4);
}

function renderHighlights(analysis) {
  dom.highlightsStrip.innerHTML = "";
  const priorityIds = ["missing_accounts", "suspected_unit_error", "loan_date_conflict"];
  const picked = priorityIds
    .map((id) => analysis.issues.find((i) => i.id === id))
    .filter(Boolean);

  if (picked.length === 0) {
    dom.highlightsStrip.classList.add("hidden");
    return;
  }

  for (const issue of picked) {
    const cls = issue.severity === "error" ? "error" : "warning";
    const card = makeEl("button", `highlight-item ${cls}`);
    card.type = "button";
    card.addEventListener("click", () => openAuditDrawer(issue.severity));
    card.appendChild(makeEl("span", "highlight-title", issue.title));
    card.appendChild(makeEl("span", "highlight-desc", issue.handling));
    dom.highlightsStrip.appendChild(card);
  }
  dom.highlightsStrip.classList.remove("hidden");
}

function addDetailItem(grid, label, value, tone = "") {
  const item = makeEl("div", "detail-item");
  item.appendChild(makeEl("span", "detail-label", label));
  item.appendChild(makeEl("span", `detail-val${tone ? ` ${tone}` : ""}`, value));
  grid.appendChild(item);
}

function buildYearDetailRow(yr) {
  const detailTr = makeEl("tr", "year-detail-row");
  const td = document.createElement("td");
  td.colSpan = 6;

  const grid = makeEl("div", "year-detail-grid");

  if (!yr.hasAccounts) {
    addDetailItem(grid, "Status", `No Accounts filing in dataset for FY ${yr.financialYear}`, "muted");
    addDetailItem(grid, "Handling", "Left blank intentionally. No figures were estimated or interpolated.");
    addDetailItem(
      grid,
      "Annual Return",
      yr.hasAnnualReturn ? `${yr.annualReturnId} · ${yr.shareholders} shareholders` : "No annual return in dataset",
      yr.hasAnnualReturn ? "" : "muted"
    );
  } else {
    const rawDateNote =
      yr.filedRawDate && yr.filedRawDate !== yr.filedDate
        ? `${yr.filedDate} (raw: "${yr.filedRawDate}")`
        : yr.filedDate;
    addDetailItem(grid, "Filing", `${yr.filingId} · Filed ${rawDateNote}`);
    addDetailItem(
      grid,
      "As Filed in JSON",
      `${yr.revenueAsFiled} ${yr.unitAsFiled} revenue / ${yr.profitAsFiled} ${yr.unitAsFiled} profit`,
      yr.confidence === "likely, unconfirmed" ? "warn" : ""
    );
    if (yr.unitCorrection) {
      addDetailItem(
        grid,
        "Unit Assumption",
        `Treated as ${yr.revenueFormatted} / ${yr.profitFormatted} (likely, unconfirmed — ${yr.filedNote}).`,
        "warn"
      );
    }
    if (yr.isPartYear) {
      addDetailItem(grid, "Period Coverage", yr.partYearNote, "warn");
    }
    addDetailItem(
      grid,
      "Annual Return",
      yr.hasAnnualReturn
        ? `${yr.annualReturnId} · Filed ${yr.annualReturnFiledDate} · ${yr.shareholders} shareholders`
        : "No annual return filed in dataset",
      yr.hasAnnualReturn ? "" : "muted"
    );
    if (yr.yoyNote) {
      addDetailItem(grid, "YoY Note", yr.yoyNote);
    }
    if (yr.supersededFilings && yr.supersededFilings.length > 0) {
      const sup = yr.supersededFilings[0];
      addDetailItem(
        grid,
        "Superseded Filing",
        `${sup.id} (filed ${sup.filedDate}): ${sup.revenueFormatted} revenue, ${sup.profitFormatted} profit`
      );
    }
  }

  td.appendChild(grid);
  detailTr.appendChild(td);
  return detailTr;
}

function renderYearsTable(years) {
  dom.yearsTableBody.innerHTML = "";

  for (const yr of years) {
    const isExpanded = state.expandedYears.has(yr.financialYear);
    const tr = makeEl("tr", `year-row${isExpanded ? " is-expanded" : ""}`);
    if (!yr.hasAccounts) tr.classList.add("row-missing");
    if (yr.confidence === "likely, unconfirmed") tr.classList.add("row-flagged");
    if (yr.hasAccounts && yr.profitInr < 0) tr.classList.add("row-loss");

    const toggleExpand = () => {
      if (state.expandedYears.has(yr.financialYear)) {
        state.expandedYears.delete(yr.financialYear);
      } else {
        state.expandedYears.add(yr.financialYear);
      }
      renderYearsTable(years);
    };

    tr.addEventListener("click", toggleExpand);

    // FY cell with chevron button
    const tdFy = makeEl("td");
    tdFy.dataset.label = "Financial Year";
    const fyBtn = makeEl("button", "year-row-btn");
    fyBtn.type = "button";
    fyBtn.setAttribute("aria-expanded", String(isExpanded));
    fyBtn.append(
      makeEl("span", "row-chevron", "▸"),
      makeEl("strong", "", `FY ${yr.financialYear}`)
    );
    tdFy.appendChild(fyBtn);
    if (yr.isPartYear) {
      tdFy.appendChild(makeEl("span", "cell-sub", "Part year (inc. Jul 2016)"));
    } else if (!yr.hasAccounts) {
      tdFy.appendChild(makeEl("span", "cell-sub", "No filing in dataset"));
    }
    tr.appendChild(tdFy);

    // Revenue cell
    const tdRev = makeEl("td", "num");
    tdRev.dataset.label = "Revenue";
    if (yr.hasAccounts) {
      const revWrap = makeEl("span", "money-val");
      if (yr.revenueInr < 0) {
        revWrap.classList.add("trend-down");
        revWrap.append(makeEl("span", "arrow-icon", "↓"), document.createTextNode(yr.revenueFormatted));
      } else {
        revWrap.textContent = yr.revenueFormatted;
      }
      tdRev.appendChild(revWrap);
      if (yr.filedNote) {
        tdRev.appendChild(
          makeEl("span", "cell-sub warning-text", `${yr.filedNote} · likely, unconfirmed`)
        );
      } else if (yr.unitAsFiled && yr.unitAsFiled !== "lakhs") {
        tdRev.appendChild(
          makeEl("span", "cell-sub", `filed as ${yr.revenueAsFiled} ${yr.unitAsFiled}`)
        );
      }
    } else {
      tdRev.textContent = "—";
    }
    tr.appendChild(tdRev);

    // Profit cell
    const tdProf = makeEl("td", "num profit-cell");
    tdProf.dataset.label = "Profit / Loss";
    if (yr.hasAccounts) {
      tdProf.appendChild(makeMoneyNode(yr.profitFormatted, yr.profitInr));
      const subBits = [];
      if (yr.marginPct !== null) subBits.push(`${yr.marginPct}% margin`);
      if (yr.filedProfitNote) subBits.push(yr.filedProfitNote);
      if (subBits.length > 0) {
        tdProf.appendChild(
          makeEl(
            "span",
            `cell-sub${yr.filedProfitNote ? " warning-text" : ""}`,
            subBits.join(" · ")
          )
        );
      }
    } else {
      tdProf.textContent = "—";
    }
    tr.appendChild(tdProf);

    // YoY Change cell (respects part-year & missing gap rules)
    const tdYoy = makeEl("td", "num");
    tdYoy.dataset.label = "YoY Change";
    if (!yr.hasAccounts) {
      tdYoy.textContent = "—";
    } else if (!yr.yoyHeadlineEligible) {
      tdYoy.textContent = "—";
      if (yr.yoyNote) {
        tdYoy.appendChild(makeEl("span", "cell-sub", yr.yoyNote));
      } else if (yr.isPartYear) {
        tdYoy.appendChild(makeEl("span", "cell-sub", "First period (part year)"));
      }
    } else if (yr.yoyRevenuePct !== null) {
      const up = yr.yoyRevenuePct >= 0;
      const yoyNode = makeEl("span", `money-val ${up ? "trend-up" : "trend-down"}`);
      yoyNode.append(
        makeEl("span", "arrow-icon", up ? "↑" : "↓"),
        document.createTextNode(`${yr.yoyRevenuePct > 0 ? "+" : ""}${yr.yoyRevenuePct}% rev`)
      );
      tdYoy.appendChild(yoyNode);
    } else {
      tdYoy.textContent = "—";
    }
    tr.appendChild(tdYoy);

    // Shareholders cell
    const tdSh = makeEl("td", "num");
    tdSh.dataset.label = "Shareholders";
    if (yr.shareholders !== null) {
      tdSh.textContent = String(yr.shareholders);
      if (yr.annualReturnId) {
        tdSh.appendChild(makeEl("span", "cell-sub", yr.annualReturnId));
      }
    } else {
      tdSh.textContent = "—";
      tdSh.appendChild(makeEl("span", "cell-sub", "No annual return"));
    }
    tr.appendChild(tdSh);

    // Filing & Notes cell
    const tdNotes = makeEl("td");
    tdNotes.dataset.label = "Filing & Notes";
    const stack = makeEl("div", "notes-stack");

    if (yr.filingId) {
      stack.appendChild(makeEl("span", "filing-id", yr.filingId));
    }
    if (!yr.hasAccounts) {
      stack.appendChild(makeEl("span", "pill pill-neutral", "Missing"));
    } else if (yr.confidence === "likely, unconfirmed") {
      stack.appendChild(makeEl("span", "pill pill-warning", "Likely, unconfirmed"));
    } else if (yr.isPartYear) {
      stack.appendChild(makeEl("span", "pill pill-info", "Part year"));
    } else if (yr.note) {
      stack.appendChild(makeEl("span", "pill pill-info", yr.note));
    } else {
      stack.appendChild(makeEl("span", "pill pill-verified", "Verified"));
    }
    tdNotes.appendChild(stack);

    tr.appendChild(tdNotes);
    dom.yearsTableBody.appendChild(tr);

    if (isExpanded) {
      dom.yearsTableBody.appendChild(buildYearDetailRow(yr));
    }
  }
}

function describeEvent(ev) {
  switch (ev.form) {
    case "Incorporation":
      return `Company formed with capital ${ev.capitalFormatted || "—"}. Directors: ${ev.directors ? ev.directors.join(", ") : "—"}.`;
    case "Share allotment":
      return `Issued ${ev.shares ? ev.shares.toLocaleString("en-IN") : "—"} shares, raising ${ev.raisedFormatted || "—"}.`;
    case "Loan registered":
      return `Loan of ${ev.amountFormatted || "—"} registered with ${ev.lender || "lender not listed"}.`;
    case "Loan repaid":
      return `Loan repayment of ${ev.amountFormatted || "—"} recorded for ${ev.lender || "lender not listed"}.`;
    case "Director left":
      return `${ev.name || "Director"} resigned / exited the board.`;
    case "Director joined":
      return `${ev.name || "Director"} joined the board.`;
    default:
      return `${ev.form} filing recorded.`;
  }
}

function renderEventsTimeline(events) {
  dom.eventsTimeline.innerHTML = "";
  if (events.length === 0) {
    const li = makeEl("li", "event-item");
    li.appendChild(makeEl("div", "event-card", "No separate corporate event filings in this dataset."));
    dom.eventsTimeline.appendChild(li);
    return;
  }

  for (const ev of events) {
    const li = makeEl("li", `event-item${ev.dateConflict ? " conflict" : ""}`);
    li.appendChild(makeEl("span", "event-dot"));

    const card = makeEl("div", "event-card");
    const top = makeEl("div", "event-top");
    const dateSpan = makeEl("span", "event-date", ev.filedDate);
    const titleWrap = makeEl("div", "event-title-group");
    titleWrap.append(
      makeEl("span", "event-title", ev.form),
      makeEl("span", "filing-id", ev.id)
    );
    if (ev.dateConflict) {
      titleWrap.append(makeEl("span", "pill pill-error", "Date conflict"));
    }
    top.append(dateSpan, titleWrap);

    card.append(top, makeEl("p", "event-detail", describeEvent(ev)));
    if (ev.dateConflict && ev.conflictNote) {
      card.appendChild(makeEl("p", "event-conflict-note", ev.conflictNote));
    }
    li.appendChild(card);
    dom.eventsTimeline.appendChild(li);
  }
}

function renderDrawerContent() {
  const analysis = state.analysis;
  dom.drawerIssuesList.innerHTML = "";
  dom.drawerRejectedList.innerHTML = "";
  dom.factsVsAssumptions.innerHTML = "";

  if (!analysis || !analysis.ok) {
    dom.drawerIssuesList.appendChild(
      makeEl("p", "muted-sm", "Load a valid filings JSON file to inspect audit notes.")
    );
    dom.drawerRejectedSection.classList.add("hidden");
    return;
  }

  const filtered =
    state.activeFilter === "all"
      ? analysis.issues
      : analysis.issues.filter((i) => i.severity === state.activeFilter);

  if (filtered.length === 0) {
    dom.drawerIssuesList.appendChild(
      makeEl("p", "muted-sm", "No issues match this filter.")
    );
  } else {
    for (const issue of filtered) {
      const card = makeEl("article", `issue-card ${issue.severity}`);
      const head = makeEl("div", "issue-head");
      const sevLabel =
        issue.severity === "error"
          ? "Conflict / Missing"
          : issue.severity === "warning"
            ? "Unconfirmed / Warning"
            : "Note";
      head.appendChild(makeEl("span", `pill pill-${issue.severity}`, sevLabel));

      if (issue.filingIds && issue.filingIds.length > 0) {
        head.appendChild(makeEl("span", "filing-id", issue.filingIds.join(", ")));
      }

      card.append(
        head,
        makeEl("h3", "issue-title", issue.title)
      );

      const d = makeEl("p", "issue-text");
      d.append(makeEl("strong", "", "Finding: "), document.createTextNode(issue.detail));
      card.appendChild(d);

      const h = makeEl("p", "issue-text");
      h.append(makeEl("strong", "", "Handled: "), document.createTextNode(issue.handling));
      card.appendChild(h);

      const c = makeEl("p", "issue-text");
      c.append(makeEl("strong", "", "Confidence: "), document.createTextNode(issue.confidence));
      card.appendChild(c);

      dom.drawerIssuesList.appendChild(card);
    }
  }

  // Quarantined records section
  if (analysis.rejectedFilings && analysis.rejectedFilings.length > 0) {
    dom.drawerRejectedSection.classList.remove("hidden");
    for (const rej of analysis.rejectedFilings) {
      const card = makeEl("article", "issue-card warning");
      card.appendChild(
        makeEl("h3", "issue-title", rej.id || `Row ${rej.index + 1}`)
      );
      card.appendChild(makeEl("p", "issue-text", rej.reason));
      dom.drawerRejectedList.appendChild(card);
    }
  } else {
    dom.drawerRejectedSection.classList.add("hidden");
  }

  // Facts vs. Assumptions boxes
  const factsBox = makeEl("div", "facts-box");
  factsBox.appendChild(makeEl("h4", "", "Direct Facts from File"));
  const fList = document.createElement("ul");
  const factItems = [
    `Processed ${analysis.summary.processedFilings} unique filings (${analysis.summary.reportedYears} reported FYs).`,
    "All original dates, raw numbers, and filing IDs are preserved unchanged.",
  ];
  if (analysis.summary.missingYears.length > 0) {
    factItems.push(`FY ${analysis.summary.missingYears.join(", ")} has no Accounts filing in the file.`);
  }
  const loanIssue = analysis.issues.find((i) => i.id === "loan_date_conflict");
  if (loanIssue) {
    factItems.push("Loan repayment date precedes registration date; neither date was altered.");
  }
  factItems.forEach((t) => fList.appendChild(makeEl("li", "", t)));
  factsBox.appendChild(fList);

  const assumeBox = makeEl("div", "facts-box");
  assumeBox.appendChild(makeEl("h4", "", "Assumptions & Unconfirmed Readings"));
  const aList = document.createElement("ul");
  const assumeItems = [];
  const flagged = analysis.years.find((y) => y.confidence === "likely, unconfirmed");
  if (flagged) {
    assumeItems.push(
      `${flagged.filingId} (FY ${flagged.financialYear}) is treated as ${flagged.revenueFormatted} revenue / ${flagged.profitFormatted} profit — marked "likely, unconfirmed" (${flagged.filedNote}, ${flagged.filedProfitNote}).`
    );
  } else {
    assumeItems.push("No unit assumptions were applied to this dataset.");
  }
  assumeItems.push("No missing years or missing annual returns were estimated or carried forward.");
  assumeItems.forEach((t) => aList.appendChild(makeEl("li", "", t)));
  assumeBox.appendChild(aList);

  dom.factsVsAssumptions.append(factsBox, assumeBox);
}

function renderAnalysis(analysis) {
  state.analysis = analysis;
  state.companyExpanded = false;
  state.expandedYears.clear();

  if (!analysis.ok) {
    dom.reportRoot.classList.add("hidden");
    dom.emptyState.classList.remove("hidden");
    dom.emptyStateText.textContent = analysis.error;
    dom.auditBadge.textContent = "!";
    setBanner("error", `Input error (${analysis.errorCode})`, analysis.error);
    renderDrawerContent();
    return;
  }

  if (analysis.empty) {
    dom.reportRoot.classList.add("hidden");
    dom.emptyState.classList.remove("hidden");
    dom.emptyStateText.textContent =
      "This JSON file contains an empty filings array. No numbers were invented.";
    dom.auditBadge.textContent = "0";
    setBanner("info", "No filings found", "The uploaded document has 0 records in \"filings\".");
    renderDrawerContent();
    return;
  }

  dom.emptyState.classList.add("hidden");
  dom.reportRoot.classList.remove("hidden");

  if (analysis.inputWarnings.length > 0) {
    setBanner(
      "warning",
      "Large or unusual input detected",
      analysis.inputWarnings.join(" ")
    );
  } else if (analysis.rejectedFilings.length > 0) {
    setBanner(
      "warning",
      `${analysis.rejectedFilings.length} invalid record(s) skipped safely`,
      "Valid records are shown below. Open the Audit Log to inspect quarantined rows."
    );
  } else {
    clearBanner();
  }

  renderCompanyName(analysis.company);

  if (analysis.note) {
    const displayNote =
      analysis.note.length > 180 ? `${analysis.note.slice(0, 180)}…` : analysis.note;
    dom.datasetNote.textContent = `Dataset note: ${displayNote}`;
    dom.datasetNote.classList.remove("hidden");
  } else {
    dom.datasetNote.classList.add("hidden");
  }

  dom.heroMeta.innerHTML = "";
  dom.heroMeta.appendChild(
    makeEl("span", "pill pill-info", `${analysis.summary.processedFilings} filings`)
  );
  if (analysis.summary.missingYears.length > 0) {
    dom.heroMeta.appendChild(
      makeEl(
        "span",
        "pill pill-error",
        `${analysis.summary.missingYears.length} missing FY`
      )
    );
  }

  dom.storySummary.innerHTML = "";
  dom.storySummary.appendChild(buildOneMinuteStory(analysis));

  dom.auditBadge.textContent = String(analysis.issues.length);

  renderKPIs(analysis);
  renderHighlights(analysis);
  renderRevenueChart(dom.revenueChart, analysis.years, dom.chartTooltip);
  renderProfitChart(dom.profitChart, analysis.years, dom.chartTooltip);
  renderYearsTable(analysis.years);
  renderEventsTimeline(analysis.events);
  renderDrawerContent();

  dom.footerStats.textContent = `${analysis.summary.reportedYears} reported FYs · ${analysis.summary.issueCount} audit notes`;
}

function handleRawJson(rawText) {
  const analysis = analyzeFilings(rawText);
  renderAnalysis(analysis);
}

async function loadSample() {
  try {
    const res = await fetch(SAMPLE_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    dom.jsonPasteInput.value = "";
    handleRawJson(text);
  } catch (err) {
    setBanner(
      "error",
      "Could not load sample filings.json",
      `${err.message}. Serve this folder over HTTP or paste JSON using "Load JSON".`
    );
    dom.reportRoot.classList.add("hidden");
    dom.emptyState.classList.remove("hidden");
  }
}

function applyPreset(preset) {
  switch (preset) {
    case "empty":
      dom.jsonPasteInput.value = "";
      handleRawJson("");
      break;
    case "no-filings": {
      const txt = JSON.stringify({ company: "Empty Example Pvt Ltd", filings: [] }, null, 2);
      dom.jsonPasteInput.value = txt;
      handleRawJson(txt);
      break;
    }
    case "bad-json":
      dom.jsonPasteInput.value = '{ "company": "Broken Co", "filings": [ }';
      handleRawJson(dom.jsonPasteInput.value);
      break;
    case "partial": {
      const txt = JSON.stringify(
        {
          company: "Partial Data Co Pvt Ltd",
          filings: [
            "corrupted-entry",
            { id: "BAD1", form: "Accounts", filed: "2024-02-30", financial_year: "2022-23", unit: "lakhs", revenue: 50, profit: 5 },
            { id: "BAD2", form: "Accounts", filed: "2024-10-10", financial_year: "2023-24", unit: "lakhs", revenue: "not-a-number", profit: 2 },
            { id: "OK1", form: "Accounts", filed: "2024-10-30", financial_year: "2023-24", unit: "lakhs", revenue: 140, profit: -12 },
            { id: "OK2", form: "Accounts", filed: "2025-10-30", financial_year: "2024-25", unit: "lakhs", revenue: 210, profit: 24 },
          ],
        },
        null,
        2
      );
      dom.jsonPasteInput.value = txt;
      handleRawJson(txt);
      break;
    }
    case "long-text": {
      const txt = JSON.stringify(
        {
          company: `Very Long Registered Corporate Entity Name ${"Holdings & Packaging ".repeat(12)}Private Limited`,
          note: `Audit verification note: ${"extended filing narrative ".repeat(20)}`,
          filings: [
            { id: "LG1", form: "Accounts", filed: "2024-10-30", financial_year: "2023-24", unit: "crores", revenue: 3.2, profit: 0.25 },
            { id: "LG2", form: "Accounts", filed: "2025-10-30", financial_year: "2024-25", unit: "crores", revenue: 4.1, profit: -0.15 },
          ],
        },
        null,
        2
      );
      dom.jsonPasteInput.value = txt;
      handleRawJson(txt);
      break;
    }
    default:
      break;
  }
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  if (dom.themeToggleBtn) {
    dom.themeToggleBtn.setAttribute("aria-pressed", String(isDark));
    dom.themeToggleBtn.setAttribute(
      "aria-label",
      isDark ? "Switch to light mode" : "Switch to dark mode"
    );
  }
  if (dom.themeIcon) dom.themeIcon.textContent = isDark ? "☀" : "☾";
  if (dom.themeLabel) dom.themeLabel.textContent = isDark ? "Light" : "Dark";
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
  } catch {
    saved = null;
  }
  applyTheme(saved === "dark" ? "dark" : "light");
}

function wireEvents() {
  if (dom.themeToggleBtn) {
    dom.themeToggleBtn.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme");
      const next = current === "dark" ? "light" : "dark";
      applyTheme(next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // Ignore storage restrictions
      }
    });
  }

  dom.toggleUploadBtn.addEventListener("click", () => {
    const isHidden = dom.uploadSection.classList.contains("hidden");
    if (isHidden) openUploadPanel();
    else closeUploadPanel();
  });
  dom.closeUploadBtn.addEventListener("click", closeUploadPanel);
  dom.emptyOpenUploadBtn.addEventListener("click", openUploadPanel);

  dom.analyzePasteBtn.addEventListener("click", () => {
    handleRawJson(dom.jsonPasteInput.value);
  });

  dom.loadSampleBtn.addEventListener("click", () => {
    loadSample();
    closeUploadPanel();
  });
  dom.emptyLoadSampleBtn.addEventListener("click", loadSample);

  dom.jsonFileInput.addEventListener("change", (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      handleRawJson(String(reader.result ?? ""));
      dom.jsonFileInput.value = "";
    };
    reader.onerror = () => {
      setBanner("error", "Could not read file", "Please try selecting the JSON file again.");
    };
    reader.readAsText(file);
  });

  // Drag & drop on dropzone
  const dropzone = dom.uploadSection.querySelector(".dropzone");
  dropzone.addEventListener("dragover", (ev) => {
    ev.preventDefault();
    dropzone.classList.add("dragover");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
  dropzone.addEventListener("drop", (ev) => {
    ev.preventDefault();
    dropzone.classList.remove("dragover");
    const file = ev.dataTransfer?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => handleRawJson(String(reader.result ?? ""));
    reader.readAsText(file);
  });

  document.querySelectorAll(".chip-btn[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => applyPreset(btn.dataset.preset));
  });

  // Audit Drawer controls
  dom.openAuditBtn.addEventListener("click", () => openAuditDrawer("all"));
  dom.tableAuditBtn.addEventListener("click", () => openAuditDrawer("all"));
  dom.closeAuditBtn.addEventListener("click", closeAuditDrawer);
  dom.drawerBackdrop.addEventListener("click", closeAuditDrawer);
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !dom.auditDrawer.classList.contains("hidden")) {
      closeAuditDrawer();
    }
  });

  document.querySelectorAll(".filter-pill[data-filter]").forEach((pill) => {
    pill.addEventListener("click", () => {
      state.activeFilter = pill.dataset.filter;
      updateFilterPills();
      renderDrawerContent();
    });
  });
}

initTheme();
wireEvents();
loadSample();
