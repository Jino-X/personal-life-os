/**
 * Feature-level checks run by verify-migrations.mjs after all migrations.
 * Each check runs inside a rolled-back transaction as a specific user.
 */
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/** Runs a statement that must fail, without aborting the surrounding transaction. */
async function expectFailure(db, sql, params, message) {
  await db.exec("savepoint expect_failure");
  let failed = false;
  try {
    await db.query(sql, params);
  } catch {
    failed = true;
  }
  await db.exec("rollback to savepoint expect_failure");
  assert(failed, message);
}

export { expectFailure };

export default async function checks({ db, asUser, alice, bob }) {
  // ---------------------------------------------------------------- finance
  const cats = await db.query(
    "select count(*)::int as n from public.expense_categories where user_id = $1",
    [alice],
  );
  assert(cats.rows[0].n > 10, "default categories were not seeded");

  const bobCategory = (
    await db.query(
      "select id from public.expense_categories where user_id = $1 and kind = 'expense' limit 1",
      [bob],
    )
  ).rows[0].id;

  await asUser(db, alice, async () => {
    await expectFailure(
      db,
      "insert into public.transactions (user_id, amount, category_id) values ($1, 10, $2)",
      [alice, bobCategory],
      "transaction could reference another user's category",
    );
    await expectFailure(
      db,
      "insert into public.transactions (user_id, amount) values ($1, 10)",
      [bob],
      "RLS allowed inserting a row for another user",
    );

    await db.query("insert into public.transactions (user_id, amount, spent_on) values ($1, 450, current_date)", [alice]);
    await db.query("insert into public.income (user_id, amount, source) values ($1, 5000, 'Salary')", [alice]);
    const totals = await db.query(
      "select * from public.finance_totals(date_trunc('month', current_date)::date, current_date)",
    );
    assert(Number(totals.rows[0].income) === 5000, "finance_totals income mismatch");
    assert(Number(totals.rows[0].expenses) === 450, "finance_totals expenses mismatch");

    const monthly = await db.query("select * from public.finance_monthly(6)");
    assert(monthly.rows.length === 6, "finance_monthly should return 6 rows");

    const ledger = await db.query("select kind from public.ledger order by kind");
    assert(ledger.rows.length === 2, "ledger should show both entries");

    const goal = await db.query(
      "insert into public.savings_goals (user_id, name, target_amount) values ($1, 'Trip', 1000) returning id",
      [alice],
    );
    await db.query(
      "insert into public.savings_contributions (user_id, goal_id, amount) values ($1, $2, 1200)",
      [alice, goal.rows[0].id],
    );
    const g = await db.query("select current_amount, status from public.savings_goals where id = $1", [goal.rows[0].id]);
    assert(Number(g.rows[0].current_amount) === 1200, "goal amount not synced");
    assert(g.rows[0].status === "completed", "goal not auto-completed");

    const trend = await db.query("select * from public.savings_trend(3)");
    assert(Number(trend.rows.at(-1).cumulative) === 1200, "savings_trend cumulative mismatch");
  });

  await asUser(db, bob, async () => {
    const seen = await db.query("select count(*)::int as n from public.transactions");
    assert(seen.rows[0].n === 0, "bob can see alice's transactions");
  });
  console.log("✓ finance: seeding, ownership FKs, RLS, reports, savings sync");

  // ------------------------------------------------------------------ bills
  await asUser(db, alice, async () => {
    await db.query(
      `insert into public.bills (user_id, title, merchant, bill_number, bill_date, amount)
       values ($1, 'TNEB', 'TANGEDCO', 'EB-1001', '2026-11-01', 1520.00)`,
      [alice],
    );
    const byNumber = await db.query("select * from public.find_bill_duplicates('Tangedco Ltd', 'eb-1001', null, null)");
    assert(byNumber.rows.length === 1, "duplicate by bill number not detected");
    const byTriple = await db.query("select * from public.find_bill_duplicates('TANGEDCO', null, '2026-11-01', 1520)");
    assert(byTriple.rows.length === 1, "duplicate by merchant/date/amount not detected");
    const none = await db.query("select * from public.find_bill_duplicates('Airtel', 'X-1', '2026-11-01', 999)");
    assert(none.rows.length === 0, "false positive duplicate");

    await db.query(`insert into storage.objects (bucket_id, name) values ('bills', $1)`, [`${alice}/b1/file.pdf`]);
    await expectFailure(
      db,
      `insert into storage.objects (bucket_id, name) values ('bills', $1)`,
      [`${bob}/b1/file.pdf`],
      "storage policy allowed writing into another user's folder",
    );
    await expectFailure(
      db,
      `insert into public.bills (user_id, title, status) values ($1, 'x', 'paid')`,
      [alice],
      "paid bill without paid_on was accepted",
    );
  });
  await db.query(`insert into storage.objects (bucket_id, name) values ('bills', $1)`, [`${alice}/b2/kept.pdf`]);
  await asUser(db, bob, async () => {
    const seen = await db.query("select count(*)::int as n from storage.objects where bucket_id = 'bills'");
    assert(seen.rows[0].n === 0, "bob can list alice's bill files");
  });
  console.log("✓ bills: duplicate detection, storage isolation, constraints");
}
