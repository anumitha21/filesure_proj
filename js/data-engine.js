const UNIT_FACTORS = Object.freeze({
  rupee: 1,
  rupees: 1,
  inr: 1,
  lakh: 100_000,
  lakhs: 100_000,
  crore: 10_000_000,
  crores: 10_000_000,
});

const DEFAULT_MAX_INPUT_LENGTH = 5_000_000;
const DEFAULT_MAX_RECORDS = 10_000;
const LONG_TEXT_WARNING_LIMIT = 300;
const MIN_SIGN_CHAR = "−";

function trimTrailingZeros(text) {
  return text.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
}

/**
 * Auto-format an INR amount into crores or lakhs (never silently alters the value).
 * Falls back to plain rupees only for non-zero amounts smaller than 1 lakh.
 */
export function formatINR(amountInr) {
  if (typeof amountInr !== "number" || !Number.isFinite(amountInr)) {
    return "—";
  }
  if (amountInr === 0) {
    return "₹0";
  }

  const sign = amountInr < 0 ? MIN_SIGN_CHAR : "";
  const abs = Math.abs(amountInr);

  if (abs >= 10_000_000) {
    const crores = abs / 10_000_000;
    return `${sign}₹${trimTrailingZeros(crores.toFixed(2))} crore`;
  }
  if (abs >= 100_000) {
    const lakhs = abs / 100_000;
    return `${sign}₹${trimTrailingZeros(lakhs.toFixed(2))} lakh`;
  }
  return `${sign}₹${Math.round(abs).toLocaleString("en-IN")}`;
}

export function normalizeUnit(unit) {
  if (typeof unit !== "string") return null;
  const key = unit.trim().toLowerCase();
  if (key === "rupee" || key === "rupees" || key === "inr") return "rupees";
  if (key === "lakh" || key === "lakhs") return "lakhs";
  if (key === "crore" || key === "crores") return "crores";
  return null;
}

export function toINR(value, unit) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  if (typeof unit !== "string") return null;
  const factor = UNIT_FACTORS[unit.trim().toLowerCase()];
  if (!factor) return null;
  return Number((value * factor).toFixed(2));
}

function isValidCalendarDate(year, month, day) {
  if (year < 1800 || year > 2200) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Strictly parse ISO (YYYY-MM-DD) or DD/MM/YYYY dates.
 * Rejects impossible calendar dates instead of letting JS Date roll them over.
 */
export function parseDateStrict(raw) {
  if (typeof raw !== "string") {
    return { ok: false, raw, reason: "Date is not a string" };
  }
  const value = raw.trim();
  if (!value) {
    return { ok: false, raw, reason: "Date is empty" };
  }

  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return { ok: false, raw, reason: `Invalid calendar date "${raw}"` };
    }
    return {
      ok: true,
      raw,
      iso: `${match[1]}-${match[2]}-${match[3]}`,
      format: "ISO",
      timestamp: Date.UTC(year, month - 1, day),
    };
  }

  match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return { ok: false, raw, reason: `Invalid calendar date "${raw}"` };
    }
    return {
      ok: true,
      raw,
      iso: `${match[3]}-${match[2]}-${match[1]}`,
      format: "DD/MM/YYYY",
      timestamp: Date.UTC(year, month - 1, day),
    };
  }

  return { ok: false, raw, reason: `Unrecognized date format "${raw}"` };
}

export function parseFinancialYear(fy) {
  if (typeof fy !== "string") return null;
  const trimmed = fy.trim().replace("–", "-");
  const match = /^(\d{4})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const startYear = Number(match[1]);
  const endShort = Number(match[2]);
  if ((startYear + 1) % 100 !== endShort) return null;
  return {
    startYear,
    endYear: startYear + 1,
    label: `${startYear}-${String(endShort).padStart(2, "0")}`,
  };
}

function formatFY(startYear) {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

function calcMarginPct(profitInr, revenueInr) {
  if (
    typeof profitInr !== "number" ||
    !Number.isFinite(profitInr) ||
    typeof revenueInr !== "number" ||
    !Number.isFinite(revenueInr) ||
    revenueInr === 0
  ) {
    return null;
  }
  return Number(((profitInr / revenueInr) * 100).toFixed(2));
}

function calcChangePct(current, previous) {
  if (
    typeof current !== "number" ||
    !Number.isFinite(current) ||
    typeof previous !== "number" ||
    !Number.isFinite(previous) ||
    previous === 0
  ) {
    return null;
  }
  return Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1));
}

function sameNumber(a, b) {
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1e-9;
}

function areAccountsContentEqual(a, b) {
  return (
    a.form === b.form &&
    a.financialYear === b.financialYear &&
    a.unit === b.unit &&
    sameNumber(a.revenueRaw, b.revenueRaw) &&
    sameNumber(a.profitRaw, b.profitRaw) &&
    a.filedDate === b.filedDate
  );
}

function areGenericContentEqual(a, b) {
  return JSON.stringify(a.raw) === JSON.stringify(b.raw);
}

function isRevisedFiling(record) {
  return typeof record.note === "string" && /\brevised\b/i.test(record.note);
}

function makeIssue(id, severity, filingIds, title, detail, handling, confidence) {
  return {
    id,
    severity,
    filingIds,
    title,
    detail,
    handling,
    confidence,
  };
}

function extractRawInput(input, options) {
  const maxInputLength = options.maxInputLength ?? DEFAULT_MAX_INPUT_LENGTH;

  if (input === null || input === undefined) {
    return {
      ok: false,
      errorCode: "EMPTY_INPUT",
      error: "No input provided. Please paste or upload a filings JSON file.",
    };
  }

  if (typeof input === "string") {
    if (input.trim().length === 0) {
      return {
        ok: false,
        errorCode: "EMPTY_INPUT",
        error: "Input is empty. Please provide a filings JSON document.",
      };
    }
    if (input.length > maxInputLength) {
      return {
        ok: false,
        errorCode: "INPUT_TOO_LONG",
        error: `Input exceeds maximum allowed size (${maxInputLength.toLocaleString("en-IN")} characters).`,
      };
    }
    try {
      const parsed = JSON.parse(input);
      return { ok: true, data: parsed };
    } catch (err) {
      return {
        ok: false,
        errorCode: "INVALID_JSON",
        error: `Could not parse JSON: ${err.message}`,
      };
    }
  }

  if (typeof input === "object" && !Array.isArray(input)) {
    return { ok: true, data: input };
  }

  return {
    ok: false,
    errorCode: "INVALID_SHAPE",
    error: "Expected a JSON object containing a \"filings\" array.",
  };
}

function checkPartYear(incDateIso, fyParsed) {
  if (!incDateIso || !fyParsed) return null;
  const incDate = parseDateStrict(incDateIso);
  if (!incDate.ok) return null;

  const fyStart = Date.UTC(fyParsed.startYear, 3, 1); // 1 April
  const fyEnd = Date.UTC(fyParsed.endYear, 2, 31); // 31 March

  if (incDate.timestamp > fyStart && incDate.timestamp <= fyEnd) {
    const msPerDay = 86_400_000;
    const activeDays = Math.floor((fyEnd - incDate.timestamp) / msPerDay) + 1;
    const totalDays = Math.floor((fyEnd - fyStart) / msPerDay) + 1;
    const approxMonths = Math.max(1, Math.round((activeDays / totalDays) * 12));
    return {
      isPartYear: true,
      incorporatedOn: incDate.iso,
      activeDays,
      totalDays,
      approxMonths,
      note: `Part year — incorporated on ${incDate.iso} (~${approxMonths} months of FY ${fyParsed.label})`,
    };
  }
  return null;
}

/**
 * Detect a suspected 100x unit mismatch (filed as lakhs/rupees when values fit crores).
 * Requires strong corroboration from BOTH neighboring reported years and matching margin.
 */
function detectSuspectedUnitMismatch(yearEntry, prevEntry, nextEntry) {
  if (!yearEntry || !prevEntry || !nextEntry) return null;
  const acct = yearEntry.activeFiling;
  if (!acct || acct.unit !== "lakhs") return null;

  const revAsFiled = acct.revenueInr;
  const profitAsFiled = acct.profitInr;
  const prevRev = prevEntry.revenueInr;
  const nextRev = nextEntry.revenueInr;

  if (
    revAsFiled <= 0 ||
    prevRev <= 0 ||
    nextRev <= 0 ||
    !Number.isFinite(profitAsFiled)
  ) {
    return null;
  }

  const ratioFromPrev = prevRev / revAsFiled;
  const ratioToNext = nextRev / revAsFiled;
  const bothShowHugeDrop =
    ratioFromPrev >= 20 &&
    ratioFromPrev <= 500 &&
    ratioToNext >= 20 &&
    ratioToNext <= 500;
  if (!bothShowHugeDrop) return null;

  const scaledRevInr = toINR(acct.revenueRaw, "crores");
  const scaledProfitInr = toINR(acct.profitRaw, "crores");
  if (scaledRevInr === null || scaledProfitInr === null) return null;

  const minNeighborRev = Math.min(prevRev, nextRev);
  const maxNeighborRev = Math.max(prevRev, nextRev);
  const revenueFitsTrend =
    scaledRevInr >= minNeighborRev * 0.5 &&
    scaledRevInr <= maxNeighborRev * 1.5;

  const marginFiled = calcMarginPct(profitAsFiled, revAsFiled);
  const prevMargin = calcMarginPct(prevEntry.profitInr, prevRev);
  const nextMargin = calcMarginPct(nextEntry.profitInr, nextRev);
  const marginMatchesNeighbors =
    marginFiled !== null &&
    prevMargin !== null &&
    nextMargin !== null &&
    Math.abs(marginFiled - prevMargin) <= 15 &&
    Math.abs(marginFiled - nextMargin) <= 15;

  if (!revenueFitsTrend || !marginMatchesNeighbors) return null;

  const minNeighborProfit = Math.min(prevEntry.profitInr, nextEntry.profitInr);
  const maxNeighborProfit = Math.max(prevEntry.profitInr, nextEntry.profitInr);
  const profitFitsTrend =
    scaledProfitInr >= minNeighborProfit * 0.5 &&
    scaledProfitInr <= maxNeighborProfit * 1.5;

  if (!profitFitsTrend) return null;

  const filedUnitLabel = acct.unit;
  return {
    status: "likely, unconfirmed",
    filedUnit: filedUnitLabel,
    assumedUnit: "crores",
    filedRevenueRaw: acct.revenueRaw,
    filedProfitRaw: acct.profitRaw,
    filedRevenueInr: revAsFiled,
    filedProfitInr: profitAsFiled,
    filedRevenueFormatted: formatINR(revAsFiled),
    filedProfitFormatted: formatINR(profitAsFiled),
    filedLabel: `filed as ${acct.revenueRaw} ${filedUnitLabel}`,
    filedProfitLabel: `filed as ${acct.profitRaw} ${filedUnitLabel}`,
    revenueInr: scaledRevInr,
    profitInr: scaledProfitInr,
    revenueFormatted: formatINR(scaledRevInr),
    profitFormatted: formatINR(scaledProfitInr),
    reason:
      `Revenue as filed (${acct.revenueRaw} ${filedUnitLabel}) drops sharply against both neighboring years ` +
      `(${formatINR(prevRev)} and ${formatINR(nextRev)}), while treating the figures as crores ` +
      `(${formatINR(scaledRevInr)} revenue, ${formatINR(scaledProfitInr)} profit) fits both trends ` +
      `with a matching profit margin (${marginFiled}% vs ${prevMargin}% and ${nextMargin}%).`,
  };
}

/**
 * Main pure analysis entry point. No DOM usage.
 */
export function analyzeFilings(input, options = {}) {
  const maxRecords = options.maxRecords ?? DEFAULT_MAX_RECORDS;
  const extracted = extractRawInput(input, options);
  if (!extracted.ok) {
    return {
      ok: false,
      errorCode: extracted.errorCode,
      error: extracted.error,
      company: null,
      note: null,
      years: [],
      events: [],
      issues: [],
      rejectedFilings: [],
      duplicates: [],
      inputWarnings: [],
    };
  }

  const root = extracted.data;
  if (!root || typeof root !== "object" || Array.isArray(root)) {
    return {
      ok: false,
      errorCode: "INVALID_SHAPE",
      error: "Root JSON value must be an object.",
      company: null,
      note: null,
      years: [],
      events: [],
      issues: [],
      rejectedFilings: [],
      duplicates: [],
      inputWarnings: [],
    };
  }

  if (!Array.isArray(root.filings)) {
    return {
      ok: false,
      errorCode: "INVALID_FILINGS",
      error: 'Missing or invalid "filings" array.',
      company: typeof root.company === "string" ? root.company : null,
      note: typeof root.note === "string" ? root.note : null,
      years: [],
      events: [],
      issues: [],
      rejectedFilings: [],
      duplicates: [],
      inputWarnings: [],
    };
  }

  const inputWarnings = [];
  const company =
    typeof root.company === "string" && root.company.trim().length > 0
      ? root.company.trim()
      : "Unnamed Company";
  const note = typeof root.note === "string" ? root.note.trim() : null;

  if (company.length > LONG_TEXT_WARNING_LIMIT) {
    inputWarnings.push(
      `Company name is unusually long (${company.length} characters).`
    );
  }
  if (note && note.length > LONG_TEXT_WARNING_LIMIT) {
    inputWarnings.push(`Dataset note is unusually long (${note.length} characters).`);
  }

  if (root.filings.length === 0) {
    return {
      ok: true,
      empty: true,
      company,
      note,
      years: [],
      events: [],
      issues: [],
      rejectedFilings: [],
      duplicates: [],
      inputWarnings,
    };
  }

  const issues = [];
  const rejectedFilings = [];
  const duplicates = [];
  const recordsToProcess = root.filings.slice(0, maxRecords);

  if (root.filings.length > maxRecords) {
    inputWarnings.push(
      `Only the first ${maxRecords.toLocaleString("en-IN")} of ${root.filings.length.toLocaleString("en-IN")} filings were processed.`
    );
  }

  // Step 1: Validate & normalize individual records without guessing missing values.
  const validRecords = [];
  const nonIsoDates = [];

  for (let i = 0; i < recordsToProcess.length; i++) {
    const raw = recordsToProcess[i];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      rejectedFilings.push({
        index: i,
        id: null,
        reason: "Filing entry is not an object.",
        raw,
      });
      continue;
    }

    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    const form = typeof raw.form === "string" ? raw.form.trim() : "";
    if (!id || !form) {
      rejectedFilings.push({
        index: i,
        id: id || null,
        reason: 'Missing required "id" or "form" field.',
        raw,
      });
      continue;
    }

    if (typeof raw.note === "string" && raw.note.length > LONG_TEXT_WARNING_LIMIT) {
      inputWarnings.push(
        `Filing ${id} has an unusually long note (${raw.note.length} characters).`
      );
    }

    const dateInfo = parseDateStrict(raw.filed);
    if (!dateInfo.ok) {
      rejectedFilings.push({
        index: i,
        id,
        reason: dateInfo.reason,
        raw,
      });
      continue;
    }

    if (dateInfo.format !== "ISO") {
      nonIsoDates.push({ id, rawDate: raw.filed, isoDate: dateInfo.iso });
    }

    const base = {
      index: i,
      id,
      form,
      filedDate: dateInfo.iso,
      filedRaw: dateInfo.raw,
      filedTimestamp: dateInfo.timestamp,
      financialYearRaw: raw.financial_year ?? null,
      financialYear: null,
      fyParsed: null,
      note: typeof raw.note === "string" ? raw.note.trim() : null,
      raw,
    };

    if (raw.financial_year !== null && raw.financial_year !== undefined) {
      const parsedFy = parseFinancialYear(raw.financial_year);
      if (!parsedFy) {
        rejectedFilings.push({
          index: i,
          id,
          reason: `Invalid financial_year "${raw.financial_year}".`,
          raw,
        });
        continue;
      }
      base.financialYear = parsedFy.label;
      base.fyParsed = parsedFy;
    }

    if (form === "Accounts") {
      const unit = normalizeUnit(raw.unit);
      if (!unit) {
        rejectedFilings.push({
          index: i,
          id,
          reason: `Missing or unknown unit "${raw.unit}" on Accounts filing.`,
          raw,
        });
        continue;
      }
      const revenueInr = toINR(raw.revenue, unit);
      const profitInr = toINR(raw.profit, unit);
      if (revenueInr === null || profitInr === null) {
        rejectedFilings.push({
          index: i,
          id,
          reason: "Accounts filing has missing or non-numeric revenue/profit.",
          raw,
        });
        continue;
      }
      if (!base.financialYear) {
        rejectedFilings.push({
          index: i,
          id,
          reason: "Accounts filing is missing financial_year.",
          raw,
        });
        continue;
      }
      validRecords.push({
        ...base,
        unit,
        revenueRaw: raw.revenue,
        profitRaw: raw.profit,
        revenueInr,
        profitInr,
      });
    } else if (form === "Annual return") {
      const shareholders =
        typeof raw.shareholders === "number" &&
        Number.isInteger(raw.shareholders) &&
        raw.shareholders >= 0
          ? raw.shareholders
          : null;
      if (!base.financialYear || shareholders === null) {
        rejectedFilings.push({
          index: i,
          id,
          reason: "Annual return is missing valid financial_year or shareholders count.",
          raw,
        });
        continue;
      }
      validRecords.push({
        ...base,
        shareholders,
      });
    } else {
      validRecords.push(base);
    }
  }

  if (rejectedFilings.length > 0) {
    issues.push(
      makeIssue(
        "invalid_records",
        "warning",
        rejectedFilings.map((r) => r.id).filter(Boolean),
        `${rejectedFilings.length} filing record${rejectedFilings.length === 1 ? "" : "s"} could not be parsed`,
        rejectedFilings
          .map((r) => `${r.id || `Row ${r.index + 1}`}: ${r.reason}`)
          .join("; "),
        "Quarantined separately so valid records can still be reviewed without crashing.",
        "high"
      )
    );
  }

  if (nonIsoDates.length > 0) {
    issues.push(
      makeIssue(
        "date_format",
        "info",
        [...new Set(nonIsoDates.map((d) => d.id))],
        "Inconsistent filing date format",
        nonIsoDates
          .map((d) => `${d.id} used "${d.rawDate}" instead of YYYY-MM-DD (${d.isoDate}).`)
          .join(" "),
        "Parsed strictly as DD/MM/YYYY and kept the original date string in the record metadata.",
        "high"
      )
    );
  }

  // Step 2: Deduplicate identical filing IDs; flag conflicting duplicate IDs.
  const byId = new Map();
  const dedupedRecords = [];
  for (const rec of validRecords) {
    if (!byId.has(rec.id)) {
      byId.set(rec.id, rec);
      dedupedRecords.push(rec);
      continue;
    }
    const existing = byId.get(rec.id);
    const isExactMatch =
      rec.form === "Accounts" && existing.form === "Accounts"
        ? areAccountsContentEqual(existing, rec)
        : areGenericContentEqual(existing, rec);

    if (isExactMatch) {
      duplicates.push({
        id: rec.id,
        keptFiledRaw: existing.filedRaw,
        droppedFiledRaw: rec.filedRaw,
        form: rec.form,
        financialYear: rec.financialYear,
      });
      issues.push(
        makeIssue(
          "duplicate_filing",
          "warning",
          [rec.id],
          `Duplicate filing ${rec.id} removed`,
          `${rec.id} (${rec.form}${rec.financialYear ? `, FY ${rec.financialYear}` : ""}) appears more than once with identical figures (${existing.filedRaw} and ${rec.filedRaw}).`,
          "Counted once so totals and timelines are not doubled. Both raw entries remain noted.",
          "high"
        )
      );
    } else {
      issues.push(
        makeIssue(
          "conflicting_duplicate_id",
          "error",
          [rec.id],
          `Conflicting duplicate filing ID ${rec.id}`,
          `${rec.id} appears more than once with different contents.`,
          "Kept the first valid entry and flagged the conflict instead of silently merging.",
          "high"
        )
      );
    }
  }

  // Step 3: Split into accounts, annual returns, and corporate events.
  const accountsRecords = dedupedRecords.filter((r) => r.form === "Accounts");
  const annualReturnRecords = dedupedRecords.filter((r) => r.form === "Annual return");
  const eventRecords = dedupedRecords
    .filter((r) => r.form !== "Accounts" && r.form !== "Annual return")
    .map((r) => ({
      id: r.id,
      form: r.form,
      filedDate: r.filedDate,
      filedRaw: r.filedRaw,
      filedTimestamp: r.filedTimestamp,
      directors: Array.isArray(r.raw.directors) ? r.raw.directors : null,
      capitalInr: typeof r.raw.capital_inr === "number" ? r.raw.capital_inr : null,
      capitalFormatted:
        typeof r.raw.capital_inr === "number" ? formatINR(r.raw.capital_inr) : null,
      shares: typeof r.raw.shares === "number" ? r.raw.shares : null,
      raisedInr: typeof r.raw.raised_inr === "number" ? r.raw.raised_inr : null,
      raisedFormatted:
        typeof r.raw.raised_inr === "number" ? formatINR(r.raw.raised_inr) : null,
      lender: typeof r.raw.lender === "string" ? r.raw.lender : null,
      amountInr: typeof r.raw.amount_inr === "number" ? r.raw.amount_inr : null,
      amountFormatted:
        typeof r.raw.amount_inr === "number" ? formatINR(r.raw.amount_inr) : null,
      name: typeof r.raw.name === "string" ? r.raw.name : null,
      dateConflict: false,
      conflictNote: null,
    }))
    .sort((a, b) => a.filedTimestamp - b.filedTimestamp);

  // Mixed units check across Accounts filings (real problem)
  const unitsUsed = [...new Set(accountsRecords.map((r) => r.unit))];
  if (unitsUsed.length > 1) {
    const byUnit = unitsUsed
      .map((u) => {
        const ids = accountsRecords.filter((r) => r.unit === u).map((r) => r.id);
        return `${u} (${ids.join(", ")})`;
      })
      .join("; ");
    issues.push(
      makeIssue(
        "mixed_units",
        "info",
        accountsRecords.map((r) => r.id),
        "Mixed money units across accounts filings",
        `Accounts filings use different units: ${byUnit}.`,
        "Converted mathematically to exact INR internally and auto-formatted in lakh or crore for display.",
        "high"
      )
    );
  }

  // Step 4: Check loan date conflicts (keep exact dates, never guess a corrected year).
  const loansRegistered = eventRecords.filter((e) => e.form === "Loan registered");
  const loansRepaid = eventRecords.filter((e) => e.form === "Loan repaid");
  for (const repaid of loansRepaid) {
    const matchReg = loansRegistered.find(
      (reg) =>
        reg.lender &&
        repaid.lender &&
        reg.lender === repaid.lender &&
        reg.amountInr !== null &&
        reg.amountInr === repaid.amountInr
    );
    if (matchReg && repaid.filedTimestamp < matchReg.filedTimestamp) {
      const conflictText =
        `${repaid.id} ("Loan repaid", ${repaid.lender}, ${formatINR(repaid.amountInr)}) ` +
        `is dated ${repaid.filedDate}, before ${matchReg.id} ("Loan registered") on ${matchReg.filedDate}. ` +
        "No loan ID links the two records, and the true repayment date cannot be determined from this file.";
      repaid.dateConflict = true;
      repaid.conflictNote = conflictText;
      matchReg.dateConflict = true;
      matchReg.conflictNote = conflictText;

      issues.push(
        makeIssue(
          "loan_date_conflict",
          "error",
          [matchReg.id, repaid.id],
          "Loan repayment dated before loan registration",
          conflictText,
          "Kept both dates exactly as filed and flagged the conflict. Did not guess a corrected repayment year.",
          "high that dates conflict; low on true repayment date"
        )
      );
    }
  }

  // Step 5: Resolve Accounts per FY (handle Revised filings).
  const accountsByFy = new Map();
  for (const rec of accountsRecords) {
    if (!accountsByFy.has(rec.financialYear)) {
      accountsByFy.set(rec.financialYear, []);
    }
    accountsByFy.get(rec.financialYear).push(rec);
  }

  const activeAccountsByFy = new Map();
  const supersededByFy = new Map();
  for (const [fy, list] of accountsByFy.entries()) {
    if (list.length === 1) {
      activeAccountsByFy.set(fy, list[0]);
      supersededByFy.set(fy, []);
      continue;
    }

    const sorted = [...list].sort((a, b) => {
      const revDiff = Number(isRevisedFiling(a)) - Number(isRevisedFiling(b));
      if (revDiff !== 0) return revDiff;
      return a.filedTimestamp - b.filedTimestamp;
    });
    const active = sorted[sorted.length - 1];
    const superseded = sorted.slice(0, -1);
    activeAccountsByFy.set(fy, active);
    supersededByFy.set(fy, superseded);

    const prev = superseded[superseded.length - 1];
    const revDiffInr = active.revenueInr - prev.revenueInr;
    const profitDiffInr = active.profitInr - prev.profitInr;
    issues.push(
      makeIssue(
        "revised_accounts",
        "info",
        [...superseded.map((s) => s.id), active.id],
        `Revised accounts filed for FY ${fy}`,
        `${active.id} (filed ${active.filedDate}${active.note ? `, note: "${active.note}"` : ""}) supersedes ${superseded.map((s) => `${s.id} (filed ${s.filedDate})`).join(", ")}. ` +
          `Change: revenue ${formatINR(prev.revenueInr)} → ${formatINR(active.revenueInr)} (${revDiffInr >= 0 ? "+" : ""}${formatINR(revDiffInr)}), ` +
          `profit ${formatINR(prev.profitInr)} → ${formatINR(active.profitInr)} (${profitDiffInr >= 0 ? "+" : ""}${formatINR(profitDiffInr)}).`,
        `Used ${active.id} as the active FY ${fy} figure and kept ${superseded.map((s) => s.id).join(", ")} in the superseded record list.`,
        "high"
      )
    );
  }

  // Annual returns mapped by FY (no carry-forward into missing years).
  const returnsByFy = new Map();
  for (const ret of annualReturnRecords) {
    const existing = returnsByFy.get(ret.financialYear);
    if (!existing || ret.filedTimestamp >= existing.filedTimestamp) {
      returnsByFy.set(ret.financialYear, ret);
    }
  }

  // Step 6: Build contiguous FY timeline from earliest to latest reported FY (gaps stay null).
  const allStartYears = [];
  for (const rec of accountsRecords) allStartYears.push(rec.fyParsed.startYear);
  for (const rec of annualReturnRecords) allStartYears.push(rec.fyParsed.startYear);

  const incorporationEvent = eventRecords.find((e) => e.form === "Incorporation") || null;
  const years = [];
  const missingAccountsYears = [];
  const missingReturnYears = [];

  if (allStartYears.length > 0) {
    const minStart = Math.min(...allStartYears);
    const maxStart = Math.max(...allStartYears);

    for (let sy = minStart; sy <= maxStart; sy++) {
      const fyLabel = formatFY(sy);
      const fyParsed = parseFinancialYear(fyLabel);
      const activeAcct = activeAccountsByFy.get(fyLabel) || null;
      const superseded = supersededByFy.get(fyLabel) || [];
      const annualReturn = returnsByFy.get(fyLabel) || null;

      if (!activeAcct) {
        missingAccountsYears.push(fyLabel);
      }
      if (!annualReturn) {
        missingReturnYears.push(fyLabel);
      }

      const partYearInfo = incorporationEvent
        ? checkPartYear(incorporationEvent.filedDate, fyParsed)
        : null;

      const yearObj = {
        financialYear: fyLabel,
        status: activeAcct ? "reported" : "missing",
        hasAccounts: Boolean(activeAcct),
        hasAnnualReturn: Boolean(annualReturn),
        filingId: activeAcct ? activeAcct.id : null,
        filedDate: activeAcct ? activeAcct.filedDate : null,
        filedRawDate: activeAcct ? activeAcct.filedRaw : null,
        note: activeAcct ? activeAcct.note : null,
        unitAsFiled: activeAcct ? activeAcct.unit : null,
        revenueAsFiled: activeAcct ? activeAcct.revenueRaw : null,
        profitAsFiled: activeAcct ? activeAcct.profitRaw : null,
        revenueInr: activeAcct ? activeAcct.revenueInr : null,
        profitInr: activeAcct ? activeAcct.profitInr : null,
        revenueFormatted: activeAcct ? formatINR(activeAcct.revenueInr) : null,
        profitFormatted: activeAcct ? formatINR(activeAcct.profitInr) : null,
        marginPct: activeAcct ? calcMarginPct(activeAcct.profitInr, activeAcct.revenueInr) : null,
        confidence: activeAcct ? "verified" : null,
        filedNote: null,
        filedProfitNote: null,
        unitCorrection: null,
        isPartYear: Boolean(partYearInfo),
        partYearNote: partYearInfo ? partYearInfo.note : null,
        shareholders: annualReturn ? annualReturn.shareholders : null,
        annualReturnId: annualReturn ? annualReturn.id : null,
        annualReturnFiledDate: annualReturn ? annualReturn.filedDate : null,
        supersededFilings: superseded.map((s) => ({
          id: s.id,
          filedDate: s.filedDate,
          unit: s.unit,
          revenueRaw: s.revenueRaw,
          profitRaw: s.profitRaw,
          revenueInr: s.revenueInr,
          profitInr: s.profitInr,
          revenueFormatted: formatINR(s.revenueInr),
          profitFormatted: formatINR(s.profitInr),
        })),
        activeFiling: activeAcct,
        yoyRevenuePct: null,
        yoyProfitPct: null,
        yoyHeadlineEligible: false,
        yoyNote: null,
      };

      if (partYearInfo) {
        issues.push(
          makeIssue(
            "part_year",
            "info",
            activeAcct ? [incorporationEvent.id, activeAcct.id] : [incorporationEvent.id],
            `FY ${fyLabel} is a part year`,
            partYearInfo.note,
            "Flagged clearly so the jump into the following full year is not headlined as typical annual growth.",
            "high"
          )
        );
      }

      years.push(yearObj);
    }

    // Step 7: Detect suspected unit mismatch (e.g., S1239 lakhs vs crores).
    for (let i = 0; i < years.length; i++) {
      const curr = years[i];
      if (!curr.hasAccounts) continue;

      let prev = null;
      for (let p = i - 1; p >= 0; p--) {
        if (years[p].hasAccounts) {
          prev = years[p];
          break;
        }
      }
      let next = null;
      for (let n = i + 1; n < years.length; n++) {
        if (years[n].hasAccounts) {
          next = years[n];
          break;
        }
      }

      const correction = detectSuspectedUnitMismatch(curr, prev, next);
      if (correction) {
        curr.revenueInr = correction.revenueInr;
        curr.profitInr = correction.profitInr;
        curr.revenueFormatted = correction.revenueFormatted;
        curr.profitFormatted = correction.profitFormatted;
        curr.marginPct = calcMarginPct(correction.profitInr, correction.revenueInr);
        curr.confidence = "likely, unconfirmed";
        curr.filedNote = correction.filedLabel;
        curr.filedProfitNote = correction.filedProfitLabel;
        curr.unitCorrection = correction;
        curr.status = "flagged";

        issues.push(
          makeIssue(
            "suspected_unit_error",
            "warning",
            [curr.filingId],
            `${curr.filingId} (FY ${curr.financialYear}): treated as ${correction.revenueFormatted} (likely, unconfirmed)`,
            `${correction.reason} Raw record states revenue ${correction.filedRevenueRaw} ${correction.filedUnit} and profit ${correction.filedProfitRaw} ${correction.filedUnit}.`,
            `Displayed as ${correction.revenueFormatted} revenue and ${correction.profitFormatted} profit, marked "likely, unconfirmed" with "${correction.filedLabel}" and "${correction.filedProfitLabel}" shown right next to them.`,
            "likely, unconfirmed"
          )
        );
      }
    }

    // Step 8: Compute YoY changes strictly between consecutive calendar FYs (never across missing years).
    for (let i = 1; i < years.length; i++) {
      const curr = years[i];
      const prev = years[i - 1];
      if (!curr.hasAccounts) continue;

      if (!prev.hasAccounts) {
        curr.yoyNote = `Previous year (${prev.financialYear}) is missing; YoY change is not computed.`;
        curr.yoyHeadlineEligible = false;
        continue;
      }

      curr.yoyRevenuePct = calcChangePct(curr.revenueInr, prev.revenueInr);
      curr.yoyProfitPct = calcChangePct(curr.profitInr, prev.profitInr);

      if (prev.isPartYear) {
        curr.yoyHeadlineEligible = false;
        curr.yoyNote = `Compared against part year ${prev.financialYear}; do not headline this jump as typical annual growth.`;
      } else if (curr.confidence === "likely, unconfirmed" || prev.confidence === "likely, unconfirmed") {
        curr.yoyHeadlineEligible = false;
        curr.yoyNote = "Involves a likely, unconfirmed unit figure.";
      } else {
        curr.yoyHeadlineEligible = true;
      }
    }
  }

  // Strip internal activeFiling helper from public year objects.
  const cleanedYears = years.map(({ activeFiling, ...rest }) => rest);

  if (missingAccountsYears.length > 0) {
    issues.push(
      makeIssue(
        "missing_accounts",
        "error",
        [],
        `Missing accounts for FY ${missingAccountsYears.join(", ")}`,
        `No Accounts filing is present in the dataset for: ${missingAccountsYears.join(", ")}.`,
        "Left blank as missing. No values were estimated or interpolated.",
        "high"
      )
    );
  }

  if (missingReturnYears.length > 0) {
    issues.push(
      makeIssue(
        "missing_annual_returns",
        "info",
        [],
        `Missing annual returns for ${missingReturnYears.length} financial year${missingReturnYears.length === 1 ? "" : "s"}`,
        `No Annual return filing is present for: ${missingReturnYears.join(", ")}.`,
        "Shareholder counts are shown only for years with an Annual return filing; missing years stay blank.",
        "high"
      )
    );
  }

  return {
    ok: true,
    empty: false,
    company,
    note,
    years: cleanedYears,
    events: eventRecords,
    issues,
    rejectedFilings,
    duplicates,
    inputWarnings,
    summary: {
      totalRawFilings: root.filings.length,
      processedFilings: dedupedRecords.length,
      reportedYears: cleanedYears.filter((y) => y.hasAccounts).length,
      missingYears: missingAccountsYears,
      issueCount: issues.length,
    },
  };
}
