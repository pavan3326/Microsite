"""Writes the sample RFP spreadsheet used to try the RFP import (DS-BID-02).

Harrowgate & Pryce Wealth is a fictional bank. The file is shaped the way banks send them: two title rows, a header
on row 3, the bank's own reference, section and priority, and empty response columns for us to fill.

Its appendix states 60 requirements: A 10, B 11, C 10, D 9, E 10, F 10. Four lines are read wrongly on purpose:
  * B.06 and B.07 share one cell, so do D.04 and D.05, and F.03 and F.04 (split them);
  * E.08 runs onto a second row with no reference (join it to the row above).
So the import first shows B 10, D 8, F 9 and E 11 against the RFP's counts.

    python app/db/tools/make_sample_rfp.py      ->  app/db/demo-files/sample_rfp_harrowgate_pryce.xlsx and .csv
"""
import csv
import os

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "demo-files"))

A = "Client onboarding and KYC"
B = "Portfolio management and mandates"
C = "Orders and execution"
D = "Reporting and statements"
E = "Integration and data"
F = "Security and access"

ROWS = [
    ("A.01", A, "Must", "The solution shall support digital onboarding of individual, joint and corporate clients, with each holder completing their own steps."),
    ("A.02", A, "Must", "The solution shall capture and verify KYC documents, including passport, driving licence and proof of address, with expiry tracking."),
    ("A.03", A, "Must", "Every client shall be screened against sanctions and PEP lists before the account is activated, with the result kept for audit."),
    ("A.04", A, "Must", "The solution shall calculate a client risk rating from configurable factors and trigger enhanced due diligence above a set score."),
    ("A.05", A, "Should", "Clients shall be able to save an application part way through and return to it on another device."),
    ("A.06", A, "Must", "The solution shall record the client's investment objectives, knowledge, experience and capacity for loss as part of suitability."),
    ("A.07", A, "Must", "Periodic KYC reviews shall be scheduled by risk rating and raised to the relationship manager before they fall due."),
    ("A.08", A, "Should", "The onboarding journey shall support e-signature of the client agreement and terms of business."),
    ("A.09", A, "Could", "The solution shall pre-fill company details for corporate clients from Companies House."),
    ("A.10", A, "Must", "Onboarding shall not open an account until every mandatory holder and every mandatory document is complete."),
    ("B.01", B, "Must", "The solution shall hold discretionary, advisory and execution-only mandates, each with its own permissions and fees."),
    ("B.02", B, "Must", "Model portfolios shall be maintained centrally and applied to client portfolios with tolerance bands per asset class."),
    ("B.03", B, "Must", "The solution shall rebalance portfolios to their model in bulk, with a review step before orders are released."),
    ("B.04", B, "Should", "Portfolio managers shall be able to set client-specific restrictions, such as excluded sectors or securities."),
    ("B.05", B, "Must", "Cash shall be managed per portfolio, with a minimum cash level and alerts when it is breached."),
    ("B.06", B, "Must", "The solution shall run pre-trade compliance checks against mandate limits and restrictions. B.07 The solution shall record a reason when a portfolio manager overrides a pre-trade compliance warning."),
    ("B.08", B, "Should", "The solution shall support ESG preferences captured at suitability and reflect them in portfolio construction."),
    ("B.09", B, "Must", "Corporate actions shall be applied to portfolios with elections captured per client where a choice is offered."),
    ("B.10", B, "Should", "The solution shall support tax-aware rebalancing that takes account of realised gains and annual allowances."),
    ("B.11", B, "Could", "The solution shall let portfolio managers model what-if trades and see the effect on risk and asset allocation."),
    ("C.01", C, "Must", "The solution shall capture orders for equities, funds, bonds and ETFs, with the order type and time in force."),
    ("C.02", C, "Must", "Orders shall be aggregated across portfolios for execution and allocated back fairly by a documented method."),
    ("C.03", C, "Must", "The solution shall route orders to brokers and fund platforms electronically and track their status to settlement."),
    ("C.04", C, "Must", "Best execution data shall be recorded for every order so the bank can evidence it to the regulator."),
    ("C.05", C, "Should", "Advisers shall be able to place switches between funds as one instruction with linked sell and buy legs."),
    ("C.06", C, "Must", "The solution shall support regular investment and regular withdrawal plans with scheduled orders."),
    ("C.07", C, "Should", "Orders over a configurable value shall need a second person to authorise them before release."),
    ("C.08", C, "Must", "Trade confirmations shall be issued to clients within the regulatory deadline."),
    ("C.09", C, "Could", "The solution shall show an indicative cost and charges figure before an order is placed."),
    ("C.10", C, "Must", "Failed or rejected orders shall be raised to the operations team with the reason from the counterparty."),
    ("D.01", D, "Must", "The solution shall produce quarterly client statements with holdings, transactions, fees and performance."),
    ("D.02", D, "Must", "Annual costs and charges statements shall show every cost in pounds and as a percentage, as MiFID II requires."),
    ("D.03", D, "Must", "Performance shall be reported time-weighted and money-weighted, net and gross of fees, against a benchmark."),
    ("D.04", D, "Should", "Statement templates shall be configurable by the bank without a code change. D.05 Clients shall be able to choose paper or online statements, and the choice shall be recorded."),
    ("D.06", D, "Must", "Tax packs shall be produced after the tax year end, with realised gains, income and interest per portfolio."),
    ("D.07", D, "Should", "Relationship managers shall be able to run ad hoc reports across their book and export them to Excel."),
    ("D.08", D, "Must", "Reports shall be available to clients in the online service within one working day of the period end."),
    ("D.09", D, "Could", "The solution shall support a Welsh language statement template."),
    ("E.01", E, "Must", "The solution shall exchange client, account and position data with the bank's core banking system through documented APIs."),
    ("E.02", E, "Must", "Prices and security data shall be loaded daily from the bank's market data provider."),
    ("E.03", E, "Must", "The solution shall reconcile positions and cash with each custodian daily and report breaks."),
    ("E.04", E, "Should", "Events such as a new client, a completed order or a breached limit shall be published for other systems to consume."),
    ("E.05", E, "Must", "The bank's existing client and portfolio data shall be migrated with a reconciled audit of every record moved."),
    ("E.06", E, "Should", "The solution shall offer a sandbox with realistic test data for the bank's own integration testing."),
    ("E.07", E, "Must", "Data shall be held in the United Kingdom, including backups and disaster recovery copies."),
    ("E.08", E, "Must", "The solution shall provide a full extract of the bank's data on request and at the end of the contract,"),
    ("", E, "", "in an open format the bank can load into another system without the supplier's help."),
    ("E.09", E, "Should", "API usage shall be monitored with limits per consumer and alerts when a limit is close."),
    ("E.10", E, "Could", "The solution shall support file-based integration for partners that cannot use APIs."),
    ("F.01", F, "Must", "Staff shall sign in through the bank's identity provider with multi-factor authentication."),
    ("F.02", F, "Must", "Access shall be granted by role, with the ability to limit a role to branches, teams or client segments."),
    ("F.03", F, "Must", "Every change to client data, orders and configuration shall be audited with who, what and when. F.04 Audit records shall be kept for at least seven years and shall not be editable by any user."),
    ("F.05", F, "Must", "The supplier shall hold ISO 27001 certification and a current SOC 2 Type II report."),
    ("F.06", F, "Must", "Data shall be encrypted in transit and at rest, with keys managed by the bank."),
    ("F.07", F, "Should", "The solution shall support client sign-in with biometrics on the mobile app."),
    ("F.08", F, "Must", "The supplier shall allow the bank to run annual penetration tests and shall fix critical findings within 30 days."),
    ("F.09", F, "Must", "Recovery time shall be no more than four hours and recovery point no more than fifteen minutes."),
    ("F.10", F, "Should", "Privileged access by the supplier's staff shall need the bank's approval for each session and shall be recorded."),
]

HEADER = ["Req ID", "Section", "Requirement", "Priority (MoSCoW)", "Vendor response", "Vendor comments"]


def main():
    os.makedirs(OUT, exist_ok=True)
    wb = Workbook()
    ws = wb.active
    ws.title = "Requirements"
    ws["A1"] = "Harrowgate & Pryce Wealth. Request for proposal: discretionary portfolio platform"
    ws["A1"].font = Font(bold=True, size=13)
    ws["A2"] = "Appendix B. Functional and technical requirements (60 requirements). Respond in columns E and F."
    for i, h in enumerate(HEADER, start=1):
        c = ws.cell(row=3, column=i, value=h)
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="1E542E")
    for r, (ref, sec, pri, text) in enumerate(ROWS, start=4):
        ws.cell(row=r, column=1, value=ref or None)
        ws.cell(row=r, column=2, value=sec)
        ws.cell(row=r, column=3, value=text).alignment = Alignment(wrap_text=True, vertical="top")
        ws.cell(row=r, column=4, value=pri or None)
    for col, w in zip("ABCDEF", (10, 32, 90, 16, 18, 30)):
        ws.column_dimensions[col].width = w
    xlsx = os.path.join(OUT, "sample_rfp_harrowgate_pryce.xlsx")
    wb.save(xlsx)
    with open(os.path.join(OUT, "sample_rfp_harrowgate_pryce.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(HEADER)
        for ref, sec, pri, text in ROWS:
            w.writerow([ref, sec, text, pri, "", ""])
    print(f"Wrote {xlsx} and the csv: {len(ROWS)} rows")


if __name__ == "__main__":
    main()
