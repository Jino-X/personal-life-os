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

  // -------------------------------------------------------------- reminders
  await asUser(db, alice, async () => {
    const bill = await db.query(
      `insert into public.bills (user_id, title, bill_type, amount, due_date, reminder_offsets, recurrence)
       values ($1, 'Rent', 'rent', 15000, current_date + 10, '{0,3,7}', 'monthly') returning id`,
      [alice],
    );
    const billId = bill.rows[0].id;
    const reminders = await db.query(
      "select count(*)::int as n from public.bill_reminders where bill_id = $1 and status = 'pending' and kind = 'auto'",
      [billId],
    );
    assert(reminders.rows[0].n === 3, `expected 3 auto reminders, got ${reminders.rows[0].n}`);

    await db.query("update public.bills set reminder_offsets = '{1}' where id = $1", [billId]);
    const rescheduled = await db.query(
      "select count(*)::int as n from public.bill_reminders where bill_id = $1 and status = 'pending'",
      [billId],
    );
    assert(rescheduled.rows[0].n === 1, "rescheduling did not replace auto reminders");

    await expectFailure(
      db,
      "insert into public.bill_reminders (user_id, bill_id, kind, title, remind_at, offset_days) values ($1, $2, 'auto', 'x', now(), 1)",
      [alice, billId],
      "users must not insert auto reminders directly",
    );

    const next = await db.query("select public.mark_bill_paid($1, current_date, 15000, true, null) as next_id", [billId]);
    assert(next.rows[0].next_id, "recurring bill did not create the next bill");
    const paid = await db.query("select status, transaction_id from public.bills where id = $1", [billId]);
    assert(paid.rows[0].status === "paid" && paid.rows[0].transaction_id, "bill not marked paid with expense");
    const cancelled = await db.query(
      "select count(*)::int as n from public.bill_reminders where bill_id = $1 and status = 'pending'",
      [billId],
    );
    assert(cancelled.rows[0].n === 0, "paid bill still has pending reminders");
    const again = await db.query("select public.mark_bill_paid($1) as next_id", [billId]);
    assert(again.rows[0].next_id === null, "paying twice created another bill");
    const nextReminders = await db.query(
      "select count(*)::int as n from public.bill_reminders where bill_id = $1 and status = 'pending'",
      [next.rows[0].next_id],
    );
    assert(nextReminders.rows[0].n === 1, "next bill in series has no reminders");

    await expectFailure(
      db,
      "select public.claim_due_reminders(10)",
      [],
      "authenticated users must not call claim_due_reminders",
    );
    await expectFailure(
      db,
      "insert into public.notifications (user_id, kind, title, dedupe_key) values ($1, 'system', 'x', 'k')",
      [alice],
      "users must not insert notifications",
    );
  });

  // Dispatch path as service_role: claim → notify (dedupe) → finalize.
  await db.exec("begin");
  try {
    await db.query(
      `insert into public.bill_reminders (user_id, kind, title, remind_at, recurrence)
       values ($1, 'standalone', 'Call mom', now() - interval '1 minute', 'weekly')`,
      [alice],
    );
    await db.exec("set local role service_role");
    const claimed = await db.query("select * from public.claim_due_reminders(50)");
    const mine = claimed.rows.find((r) => r.title === "Call mom");
    assert(mine, "due standalone reminder was not claimed");
    const second = await db.query("select * from public.claim_due_reminders(50)");
    assert(!second.rows.some((r) => r.id === mine.id), "reminder claimed twice");
    const insert = `insert into public.notifications (user_id, reminder_id, kind, title, dedupe_key)
                    values ($1, $2, 'reminder', 'Call mom', $3) on conflict (user_id, dedupe_key) do nothing returning id`;
    const first = await db.query(insert, [alice, mine.id, `reminder:${mine.id}`]);
    const dup = await db.query(insert, [alice, mine.id, `reminder:${mine.id}`]);
    assert(first.rows.length === 1 && dup.rows.length === 0, "notification dedupe failed");
    await db.query("select public.finalize_reminder($1, 'sent')", [mine.id]);
    const following = await db.query(
      "select count(*)::int as n from public.bill_reminders where title = 'Call mom' and status = 'pending' and remind_at > now()",
    );
    assert(following.rows[0].n === 1, "recurring standalone reminder did not schedule its next occurrence");
  } finally {
    await db.exec("rollback");
  }
  console.log("✓ reminders: scheduling, rescheduling, mark paid + recurrence, claim/dedupe/finalize, privileges");
}
