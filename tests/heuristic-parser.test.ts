import { describe, expect, it } from "vitest";
import { findDates, parseBillText } from "@/lib/bills/heuristic-parser";

const ELECTRICITY = `TAMIL NADU GENERATION AND DISTRIBUTION CORPORATION
Bill No: EB2026110045
Bill Date: 02/11/2026
Units Consumed: 245 kWh
Energy Charges Rs. 1,320.00
Total Amount Payable Rs. 1,370.00
Due Date: 17/11/2026`;

const RESTAURANT = `SARAVANA BHAVAN
GSTIN: 33AABCS1234F1Z5
Invoice No: SB/2026/8812
Date: 28-Nov-2026 13:42
Masala Dosa 2 x 120.00 240.00
Sub Total 320.00
CGST 2.5% 8.00
SGST 2.5% 8.00
Grand Total ₹ 336.00
Paid via UPI`;

describe("parseBillText", () => {
  it("reads an Indian electricity bill", () => {
    const r = parseBillText(ELECTRICITY);
    expect(r.merchant).toBe("TANGEDCO");
    expect(r.bill_number).toBe("EB2026110045");
    expect(r.bill_date).toBe("2026-11-02");
    expect(r.due_date).toBe("2026-11-17");
    expect(r.total_amount).toBe(1370);
    expect(r.bill_type).toBe("electricity");
    expect(r.category).toBe("Utilities");
    expect(r.payment_status).toBe("unpaid");
    expect(r.currency).toBe("INR");
  });

  it("reads a restaurant receipt with GST", () => {
    const r = parseBillText(RESTAURANT);
    expect(r.total_amount).toBe(336);
    expect(r.subtotal).toBe(320);
    expect(r.tax_amount).toBe(16);
    expect(r.bill_date).toBe("2026-11-28");
    expect(r.payment_status).toBe("paid");
    expect(r.category).toBe("Food & Dining");
  });

  it("returns low confidence instead of guessing when text is empty", () => {
    const r = parseBillText("");
    expect(r.total_amount).toBeNull();
    expect(r.confidence.total_amount).toBe("low");
  });
});

describe("findDates", () => {
  it("reads day-first numeric and month-name dates", () => {
    expect(findDates("05/11/2026")).toEqual(["2026-11-05"]);
    expect(findDates("Due on December 10, 2026")).toEqual(["2026-12-10"]);
    expect(findDates("2026-01-05")).toEqual(["2026-01-05"]);
    expect(findDates("31/02/2026")).toEqual([]);
  });
});
