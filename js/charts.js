import { formatINR } from "./data-engine.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function el(tag, attrs = {}, textContent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined) {
      node.setAttribute(k, String(v));
    }
  }
  if (textContent !== null) {
    node.textContent = textContent;
  }
  return node;
}

function shortFY(fy) {
  const match = /^(\d{4})-(\d{2})$/.exec(fy);
  return match ? `${match[1].slice(2)}–${match[2]}` : fy;
}

function niceAxisMax(val) {
  if (val <= 0) return 100_000;
  const exp = Math.pow(10, Math.floor(Math.log10(val)));
  const frac = val / exp;
  let nice = 10;
  if (frac <= 1.2) nice = 1.2;
  else if (frac <= 1.5) nice = 1.5;
  else if (frac <= 2) nice = 2;
  else if (frac <= 2.5) nice = 2.5;
  else if (frac <= 3) nice = 3;
  else if (frac <= 5) nice = 5;
  else if (frac <= 7.5) nice = 7.5;
  return nice * exp;
}

function formatAxisTick(amountInr) {
  if (amountInr === 0) return "0";
  const abs = Math.abs(amountInr);
  const sign = amountInr < 0 ? "−" : "";
  if (abs >= 10_000_000) {
    return `${sign}₹${Number((abs / 10_000_000).toFixed(1))}Cr`;
  }
  if (abs >= 100_000) {
    return `${sign}₹${Number((abs / 100_000).toFixed(0))}L`;
  }
  return `${sign}₹${Math.round(abs).toLocaleString("en-IN")}`;
}

function attachTooltip(node, getHtml, tooltipEl) {
  const show = (ev) => {
    tooltipEl.innerHTML = "";
    const content = getHtml();
    tooltipEl.appendChild(content);
    tooltipEl.classList.remove("hidden");
    positionTooltip(ev, tooltipEl);
  };
  const move = (ev) => {
    if (!tooltipEl.classList.contains("hidden")) {
      positionTooltip(ev, tooltipEl);
    }
  };
  const hide = () => tooltipEl.classList.add("hidden");

  node.addEventListener("mouseenter", show);
  node.addEventListener("mousemove", move);
  node.addEventListener("mouseleave", hide);
  node.addEventListener("focus", (ev) => {
    const rect = node.getBoundingClientRect();
    show({ clientX: rect.left + rect.width / 2, clientY: rect.top });
  });
  node.addEventListener("blur", hide);
}

function positionTooltip(ev, tooltipEl) {
  const pad = 14;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const rect = tooltipEl.getBoundingClientRect();
  let x = (ev.clientX || vw / 2) + pad;
  let y = (ev.clientY || vh / 2) - rect.height - 10;

  if (x + rect.width > vw - 10) x = (ev.clientX || vw / 2) - rect.width - pad;
  if (x < 10) x = 10;
  if (y < 10) y = (ev.clientY || 0) + 18;
  if (y + rect.height > vh - 10) y = vh - rect.height - 10;

  tooltipEl.style.left = `${x}px`;
  tooltipEl.style.top = `${y}px`;
}

function buildTooltipContent(year, mode) {
  const frag = document.createDocumentFragment();
  const title = document.createElement("div");
  title.className = "tt-title";
  title.textContent = `FY ${year.financialYear}${year.filingId ? ` · ${year.filingId}` : ""}`;
  frag.appendChild(title);

  if (!year.hasAccounts) {
    const p = document.createElement("div");
    p.textContent = "No Accounts filing in dataset. Left blank.";
    frag.appendChild(p);
    return frag;
  }

  const line = document.createElement("div");
  if (mode === "revenue") {
    line.textContent = `Revenue: ${year.revenueFormatted}`;
  } else {
    const arrow = year.profitInr < 0 ? "↓ " : year.profitInr > 0 ? "↑ " : "";
    line.className = year.profitInr < 0 ? "tt-neg" : year.profitInr > 0 ? "tt-pos" : "";
    line.textContent = `Profit / Loss: ${arrow}${year.profitFormatted}`;
  }
  frag.appendChild(line);

  if (year.marginPct !== null) {
    const m = document.createElement("div");
    m.textContent = `Net margin: ${year.marginPct}%`;
    frag.appendChild(m);
  }

  if (year.isPartYear) {
    const py = document.createElement("div");
    py.className = "tt-warn";
    py.textContent = year.partYearNote;
    frag.appendChild(py);
  }

  if (year.confidence === "likely, unconfirmed") {
    const warn = document.createElement("div");
    warn.className = "tt-warn";
    const rawNote = mode === "profit" ? year.filedProfitNote : year.filedNote;
    warn.textContent = `Likely, unconfirmed (${rawNote}).`;
    frag.appendChild(warn);
  }

  if (year.note) {
    const n = document.createElement("div");
    n.textContent = `Note: ${year.note}`;
    frag.appendChild(n);
  }

  return frag;
}

function createHatchPattern(svg, id) {
  const defs = el("defs");
  const pattern = el("pattern", {
    id,
    width: 8,
    height: 8,
    patternUnits: "userSpaceOnUse",
    patternTransform: "rotate(45)",
  });
  pattern.appendChild(
    el("rect", { width: 8, height: 8, fill: "var(--chart-hatch-bg)" })
  );
  pattern.appendChild(
    el("line", {
      x1: 0,
      y1: 0,
      x2: 0,
      y2: 8,
      stroke: "var(--chart-hatch-stripe)",
      "stroke-width": 3,
      "stroke-opacity": 0.65,
    })
  );
  defs.appendChild(pattern);
  svg.appendChild(defs);
}

export function renderRevenueChart(container, years, tooltipEl) {
  container.innerHTML = "";
  if (!years.length) return;

  const width = 560;
  const height = 246;
  const pad = { top: 28, right: 16, bottom: 42, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const values = years
    .filter((y) => y.hasAccounts && Number.isFinite(y.revenueInr))
    .map((y) => Math.max(0, y.revenueInr));
  const minValues = years
    .filter((y) => y.hasAccounts && Number.isFinite(y.revenueInr))
    .map((y) => Math.min(0, y.revenueInr));

  const maxVal = niceAxisMax(Math.max(...values, 1));
  const minVal = Math.min(...minValues, 0);
  const range = maxVal - minVal || 1;
  const yPos = (val) => pad.top + ((maxVal - val) / range) * plotH;
  const zeroY = yPos(0);

  const svg = el("svg", {
    class: "chart-svg",
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": "Annual revenue bar chart",
  });
  createHatchPattern(svg, "revUnconfirmedHatch");

  // Gridlines & Y labels
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const val = minVal + (range * i) / ticks;
    const y = yPos(val);
    svg.appendChild(
      el("line", {
        x1: pad.left,
        x2: width - pad.right,
        y1: y,
        y2: y,
        stroke: i === 0 ? "var(--chart-axis)" : "var(--chart-grid)",
        "stroke-width": 1,
      })
    );
    svg.appendChild(
      el(
        "text",
        {
          x: pad.left - 8,
          y: y + 4,
          "text-anchor": "end",
          fill: "var(--chart-tick)",
          "font-size": 10.5,
        },
        formatAxisTick(val)
      )
    );
  }

  const slotW = plotW / years.length;
  const barW = Math.min(40, slotW * 0.62);

  years.forEach((yr, idx) => {
    const cx = pad.left + slotW * idx + slotW / 2;
    const x = cx - barW / 2;

    if (!yr.hasAccounts) {
      // Missing year slot — dashed empty outline, no invented bar
      const box = el("rect", {
        class: "chart-bar",
        x,
        y: pad.top + plotH * 0.25,
        width: barW,
        height: zeroY - (pad.top + plotH * 0.25),
        rx: 4,
        fill: "var(--chart-missing-fill)",
        stroke: "var(--chart-missing-stroke)",
        "stroke-width": 1.4,
        "stroke-dasharray": "4 3",
        tabindex: 0,
      });
      attachTooltip(box, () => buildTooltipContent(yr, "revenue"), tooltipEl);
      svg.appendChild(box);
      svg.appendChild(
        el(
          "text",
          {
            x: cx,
            y: zeroY - (zeroY - (pad.top + plotH * 0.25)) / 2 + 3,
            "text-anchor": "middle",
            fill: "var(--chart-tick)",
            "font-size": 9,
            "font-weight": 600,
          },
          "Missing"
        )
      );
    } else {
      const valY = yPos(yr.revenueInr);
      const topY = Math.min(valY, zeroY);
      const barH = Math.max(3, Math.abs(zeroY - valY));
      const isNegative = yr.revenueInr < 0;
      const isFlagged = yr.confidence === "likely, unconfirmed";

      const rect = el("rect", {
        class: "chart-bar",
        x,
        y: topY,
        width: barW,
        height: barH,
        rx: 4,
        fill: isFlagged ? "url(#revUnconfirmedHatch)" : isNegative ? "var(--neg)" : yr.isPartYear ? "var(--chart-bar-part)" : "var(--accent)",
        stroke: isFlagged ? "var(--chart-hatch-stroke)" : "none",
        "stroke-width": isFlagged ? 2 : 0,
        "stroke-dasharray": isFlagged ? "5 3" : null,
        tabindex: 0,
      });
      attachTooltip(rect, () => buildTooltipContent(yr, "revenue"), tooltipEl);
      svg.appendChild(rect);

      // Value marker for special bars (flagged / part-year / negative)
      const labelText = isNegative
        ? `↓`
        : isFlagged
          ? "Est.*"
          : yr.isPartYear
            ? "Part yr"
            : null;
      if (labelText) {
        svg.appendChild(
          el(
            "text",
            {
              x: cx,
              y: isNegative ? topY + barH + 12 : topY - 7,
              "text-anchor": "middle",
              fill: isNegative ? "var(--neg)" : isFlagged ? "var(--chart-label-warn)" : "var(--chart-label-part)",
              "font-size": 9.5,
              "font-weight": 700,
            },
            labelText
          )
        );
      }
    }

    svg.appendChild(
      el(
        "text",
        {
          x: cx,
          y: height - 16,
          "text-anchor": "middle",
          fill: yr.hasAccounts ? "var(--chart-label-year)" : "var(--chart-tick)",
          "font-size": 10.5,
          "font-weight": yr.hasAccounts ? 600 : 500,
        },
        shortFY(yr.financialYear)
      )
    );
  });

  container.appendChild(svg);
}

export function renderProfitChart(container, years, tooltipEl) {
  container.innerHTML = "";
  if (!years.length) return;

  const width = 560;
  const height = 246;
  const pad = { top: 24, right: 16, bottom: 42, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const reported = years.filter((y) => y.hasAccounts && Number.isFinite(y.profitInr));
  const rawMax = Math.max(...reported.map((y) => y.profitInr), 0);
  const rawMin = Math.min(...reported.map((y) => y.profitInr), 0);

  const absMax = niceAxisMax(Math.max(Math.abs(rawMax), Math.abs(rawMin), 100_000));
  const maxVal = absMax;
  const minVal = rawMin < 0 ? -niceAxisMax(Math.abs(rawMin) * 1.25) : 0;
  const range = maxVal - minVal || 1;
  const yPos = (val) => pad.top + ((maxVal - val) / range) * plotH;
  const zeroY = yPos(0);

  const svg = el("svg", {
    class: "chart-svg",
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": "Annual profit and loss diverging bar chart",
  });
  createHatchPattern(svg, "profUnconfirmedHatch");

  // Gridlines
  const tickValues = rawMin < 0 ? [minVal, 0, maxVal * 0.5, maxVal] : [0, maxVal * 0.33, maxVal * 0.66, maxVal];
  for (const val of tickValues) {
    const y = yPos(val);
    const isZero = Math.abs(val) < 1e-6;
    svg.appendChild(
      el("line", {
        x1: pad.left,
        x2: width - pad.right,
        y1: y,
        y2: y,
        stroke: isZero ? "var(--chart-axis)" : "var(--chart-grid)",
        "stroke-width": isZero ? 1.4 : 1,
      })
    );
    svg.appendChild(
      el(
        "text",
        {
          x: pad.left - 8,
          y: y + 4,
          "text-anchor": "end",
          fill: isZero ? "var(--ink)" : "var(--chart-tick)",
          "font-size": 10.5,
          "font-weight": isZero ? 700 : 400,
        },
        formatAxisTick(val)
      )
    );
  }

  const slotW = plotW / years.length;
  const barW = Math.min(40, slotW * 0.62);

  years.forEach((yr, idx) => {
    const cx = pad.left + slotW * idx + slotW / 2;
    const x = cx - barW / 2;

    if (!yr.hasAccounts) {
      const topMissing = pad.top + plotH * 0.32;
      const box = el("rect", {
        class: "chart-bar",
        x,
        y: topMissing,
        width: barW,
        height: Math.max(24, zeroY - topMissing),
        rx: 4,
        fill: "var(--chart-missing-fill)",
        stroke: "var(--chart-missing-stroke)",
        "stroke-width": 1.4,
        "stroke-dasharray": "4 3",
        tabindex: 0,
      });
      attachTooltip(box, () => buildTooltipContent(yr, "profit"), tooltipEl);
      svg.appendChild(box);
      svg.appendChild(
        el(
          "text",
          {
            x: cx,
            y: zeroY - 12,
            "text-anchor": "middle",
            fill: "var(--chart-tick)",
            "font-size": 8.5,
            "font-weight": 600,
          },
          "Missing"
        )
      );
    } else {
      const valY = yPos(yr.profitInr);
      const isLoss = yr.profitInr < 0;
      const isFlagged = yr.confidence === "likely, unconfirmed";
      const topY = isLoss ? zeroY : valY;
      const barH = Math.max(4, Math.abs(zeroY - valY));

      const rect = el("rect", {
        class: "chart-bar",
        x,
        y: topY,
        width: barW,
        height: barH,
        rx: 4,
        fill: isFlagged ? "url(#profUnconfirmedHatch)" : isLoss ? "var(--neg)" : "var(--pos)",
        stroke: isFlagged ? "var(--chart-hatch-stroke)" : "none",
        "stroke-width": isFlagged ? 2 : 0,
        "stroke-dasharray": isFlagged ? "5 3" : null,
        tabindex: 0,
      });
      attachTooltip(rect, () => buildTooltipContent(yr, "profit"), tooltipEl);
      svg.appendChild(rect);

      // Explicit arrow mark: green ↑ for profit, red ↓ for loss
      const arrow = isLoss ? "↓" : yr.profitInr > 0 ? "↑" : "";
      if (arrow) {
        svg.appendChild(
          el(
            "text",
            {
              x: cx,
              y: isLoss ? topY + barH + 12 : topY - 5,
              "text-anchor": "middle",
              fill: isFlagged ? "var(--chart-label-warn)" : isLoss ? "var(--neg)" : "var(--pos)",
              "font-size": 11,
              "font-weight": 800,
            },
            isFlagged ? `${arrow}*` : arrow
          )
        );
      }
    }

    svg.appendChild(
      el(
        "text",
        {
          x: cx,
          y: height - 16,
          "text-anchor": "middle",
          fill: yr.hasAccounts ? "var(--chart-label-year)" : "var(--chart-tick)",
          "font-size": 10.5,
          "font-weight": yr.hasAccounts ? 600 : 500,
        },
        shortFY(yr.financialYear)
      )
    );
  });

  container.appendChild(svg);
}
