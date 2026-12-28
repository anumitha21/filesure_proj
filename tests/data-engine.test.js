import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  analyzeFilings,
  formatINR,
  parseDateStrict,
  toINR,
} from "../js/data-engine.js";

const sampleJson = readFileSync(resolve("filings.json"), "utf8");

test("formatINR auto-formats amounts in lakh or crore", () => {
  assert.equal(formatINR(0), "₹0");
  assert.equal(formatINR(45_000), "₹45,000");
  assert.equal(formatINR(100_000), "₹1 lakh");
  assert.equal(formatINR(1_840_000), "₹18.4 lakh");
  assert.equal(formatINR(-310_000), "−₹3.1 lakh");
  assert.equal(formatINR(9_640_000), "₹96.4 lakh");
  assert.equal(formatINR(12_000_000), "₹1.2 crore");
  assert.equal(formatINR(41_290_000), "₹4.13 crore");
  assert.equal(formatINR(89_100_000), "₹8.91 crore");
  assert.equal(formatINR(112_460_000), "₹11.25 crore");
  assert.equal(formatINR(null), "—");
  assert.equal(formatINR(NaN), "—");
});

test("parseDateStrict parses ISO and DD/MM/YYYY and rejects invalid dates", () => {
  assert.deepEqual(parseDateStrict("2019-10-29").iso, "2019-10-29");
  assert.equal(parseDateStrict("2019-10-29").format, "ISO");
  assert.equal(parseDateStrict("29/10/2019").iso, "2019-10-29");
  assert.equal(parseDateStrict("29/10/2019").format, "DD/MM/YYYY");
  assert.equal(parseDateStrict("2021-02-30").ok, false);
  assert.equal(parseDateStrict("31/04/2020").ok, false);
  assert.equal(parseDateStrict("not-a-date").ok, false);
  assert.equal(parseDateStrict("").ok, false);
});

test("toINR converts rupees, lakhs, and crores accurately", () => {
  assert.equal(toINR(1840000, "rupees"), 1_840_000);
  assert.equal(toINR(96.4, "lakhs"), 9_640_000);
  assert.equal(toINR(6.38, "crores"), 63_800_000);
  assert.equal(toINR(10, "millions"), null);
  assert.equal(toINR("10", "lakhs"), null);
});

test("analyzes real filings.json with all business rules applied", () => {
  const result = analyzeFilings(sampleJson);
  assert.equal(result.ok, true);
  assert.equal(result.empty, false);
  assert.equal(result.company, "Tarangini Packaging Private Limited");
  assert.equal(result.note, "This company and every figure are made up.");
  assert.equal(result.rejectedFilings.length, 0);

  // 9 contiguous FY slots: 2016-17 through 2024-25
  assert.equal(result.years.length, 9);
  assert.deepEqual(
    result.years.map((y) => y.financialYear),
    [
      "2016-17",
      "2017-18",
      "2018-19",
      "2019-20",
      "2020-21",
      "2021-22",
      "2022-23",
      "2023-24",
      "2024-25",
    ]
  );

  // Part year FY 2016-17 and headline suppression on FY 2017-18
  const fy1617 = result.years[0];
  assert.equal(fy1617.isPartYear, true);
  assert.equal(fy1617.revenueFormatted, "₹18.4 lakh");
  assert.equal(fy1617.profitFormatted, "−₹3.1 lakh");
  assert.equal(fy1617.shareholders, 2);

  const fy1718 = result.years[1];
  assert.equal(fy1718.yoyHeadlineEligible, false);
  assert.match(fy1718.yoyNote, /part year/i);
  assert.equal(fy1718.shareholders, 2);

  // Duplicate S1081 collapsed once
  assert.equal(result.duplicates.length, 1);
  assert.equal(result.duplicates[0].id, "S1081");
  const fy1819 = result.years[2];
  assert.equal(fy1819.filingId, "S1081");
  assert.equal(fy1819.revenueFormatted, "₹2.15 crore");
  assert.equal(fy1819.shareholders, null);

  // Missing year FY 2020-21 stays genuinely missing
  const fy2021 = result.years[4];
  assert.equal(fy2021.status, "missing");
  assert.equal(fy2021.hasAccounts, false);
  assert.equal(fy2021.revenueInr, null);
  assert.equal(fy2021.profitInr, null);
  assert.equal(fy2021.revenueFormatted, null);
  assert.equal(fy2021.shareholders, null);

  // Revised FY 2021-22 uses S1171, preserves S1166, and skips YoY across missing 2020-21
  const fy2122 = result.years[5];
  assert.equal(fy2122.filingId, "S1171");
  assert.equal(fy2122.revenueInr, 41_290_000);
  assert.equal(fy2122.profitInr, 2_980_000);
  assert.equal(fy2122.supersededFilings.length, 1);
  assert.equal(fy2122.supersededFilings[0].id, "S1166");
  assert.equal(fy2122.yoyRevenuePct, null);
  assert.equal(fy2122.yoyHeadlineEligible, false);

  // FY 2022-23 Annual return present
  const fy2223 = result.years[6];
  assert.equal(fy2223.revenueFormatted, "₹6.38 crore");
  assert.equal(fy2223.shareholders, 5);

  // S1239 (FY 2023-24) treated as ₹8.91 crore, marked "likely, unconfirmed", with "filed as 8.91 lakhs"
  const fy2324 = result.years[7];
  assert.equal(fy2324.filingId, "S1239");
  assert.equal(fy2324.status, "flagged");
  assert.equal(fy2324.revenueInr, 89_100_000);
  assert.equal(fy2324.profitInr, 7_700_000);
  assert.equal(fy2324.revenueFormatted, "₹8.91 crore");
  assert.equal(fy2324.profitFormatted, "₹77 lakh");
  assert.equal(fy2324.confidence, "likely, unconfirmed");
  assert.equal(fy2324.filedNote, "filed as 8.91 lakhs");
  assert.equal(fy2324.filedProfitNote, "filed as 0.77 lakhs");
  assert.equal(fy2324.revenueAsFiled, 8.91);
  assert.equal(fy2324.unitAsFiled, "lakhs");
  assert.equal(fy2324.shareholders, null);

  // Loan date conflict keeps original dates without guessing
  const loanReg = result.events.find((e) => e.id === "S1102");
  const loanRepaid = result.events.find((e) => e.id === "S1190");
  assert.equal(loanReg.filedDate, "2020-01-20");
  assert.equal(loanRepaid.filedDate, "2019-06-30");
  assert.equal(loanReg.dateConflict, true);
  assert.equal(loanRepaid.dateConflict, true);

  // Only real problems — NO issues for null FY on events or array order
  const issueIds = result.issues.map((i) => i.id);
  assert.equal(issueIds.includes("null_fy"), false);
  assert.equal(issueIds.includes("array_order"), false);
  assert.ok(issueIds.includes("duplicate_filing"));
  assert.ok(issueIds.includes("date_format"));
  assert.ok(issueIds.includes("mixed_units"));
  assert.ok(issueIds.includes("part_year"));
  assert.ok(issueIds.includes("revised_accounts"));
  assert.ok(issueIds.includes("loan_date_conflict"));
  assert.ok(issueIds.includes("suspected_unit_error"));
  assert.ok(issueIds.includes("missing_accounts"));
  assert.ok(issueIds.includes("missing_annual_returns"));
});

test("handles empty inputs safely", () => {
  assert.equal(analyzeFilings("").errorCode, "EMPTY_INPUT");
  assert.equal(analyzeFilings("   \n\t  ").errorCode, "EMPTY_INPUT");
  assert.equal(analyzeFilings(null).errorCode, "EMPTY_INPUT");
  assert.equal(analyzeFilings(undefined).errorCode, "EMPTY_INPUT");

  const emptyList = analyzeFilings({ company: "Empty Co", filings: [] });
  assert.equal(emptyList.ok, true);
  assert.equal(emptyList.empty, true);
  assert.deepEqual(emptyList.years, []);
  assert.deepEqual(emptyList.issues, []);
});

test("handles wrong and malformed inputs without crashing", () => {
  assert.equal(analyzeFilings("{bad json").errorCode, "INVALID_JSON");
  assert.equal(analyzeFilings([]).errorCode, "INVALID_SHAPE");
  assert.equal(analyzeFilings({ company: "No Array" }).errorCode, "INVALID_FILINGS");

  const mixed = analyzeFilings({
    company: "Mixed Co",
    filings: [
      "not-an-object",
      { id: "X1", form: "Accounts", filed: "2024-02-30", financial_year: "2022-23", unit: "lakhs", revenue: 10, profit: 1 },
      { id: "X2", form: "Accounts", filed: "2024-10-10", financial_year: "2023-24", unit: "gold", revenue: 10, profit: 1 },
      { id: "X3", form: "Accounts", filed: "2024-10-10", financial_year: "2023-24", unit: "lakhs", revenue: "ten", profit: 1 },
      { id: "X4", form: "Accounts", filed: "2025-10-10", financial_year: "2024-25", unit: "lakhs", revenue: 50, profit: 5 },
    ],
  });
  assert.equal(mixed.ok, true);
  assert.equal(mixed.rejectedFilings.length, 4);
  assert.equal(mixed.years.length, 1);
  assert.equal(mixed.years[0].filingId, "X4");
  assert.ok(mixed.issues.some((i) => i.id === "invalid_records"));
});

test("handles very long inputs and record limits cleanly", () => {
  const tooLong = analyzeFilings("x".repeat(500), { maxInputLength: 100 });
  assert.equal(tooLong.ok, false);
  assert.equal(tooLong.errorCode, "INPUT_TOO_LONG");

  const longCompany = "A".repeat(400);
  const longNote = "N".repeat(450);
  const result = analyzeFilings(
    {
      company: longCompany,
      note: longNote,
      filings: [
        { id: "L1", form: "Accounts", filed: "2025-10-01", financial_year: "2024-25", unit: "lakhs", revenue: 10, profit: 1, note: longNote },
        { id: "L2", form: "Accounts", filed: "2024-10-01", financial_year: "2023-24", unit: "lakhs", revenue: 9, profit: 1 },
      ],
    },
    { maxRecords: 1 }
  );
  assert.equal(result.ok, true);
  assert.equal(result.company.length, 400);
  assert.ok(result.inputWarnings.length >= 3);
  assert.equal(result.years.length, 1);
});

test("flags conflicting duplicate IDs without silently merging", () => {
  const result = analyzeFilings({
    company: "Conflict Co",
    filings: [
      { id: "C1", form: "Accounts", filed: "2025-10-01", financial_year: "2024-25", unit: "lakhs", revenue: 100, profit: 10 },
      { id: "C1", form: "Accounts", filed: "2025-10-01", financial_year: "2024-25", unit: "lakhs", revenue: 200, profit: 20 },
    ],
  });
  assert.equal(result.ok, true);
  assert.equal(result.years[0].revenueInr, 10_000_000);
  assert.ok(result.issues.some((i) => i.id === "conflicting_duplicate_id"));
});
