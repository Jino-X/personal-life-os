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

  // ------------------------------------------------------- vault + library
  await asUser(db, alice, async () => {
    await db.query(
      `insert into public.vault_keys (user_id, kdf_iterations, kdf_salt, wrapped_dek, wrapped_dek_iv, recovery_salt, recovery_wrapped_dek, recovery_wrapped_dek_iv)
       values ($1, 600000, 'c2FsdHNhbHRzYWx0c2FsdA==', repeat('A', 64), 'aXZpdml2aXZpdml2', 'c2FsdHNhbHRzYWx0c2FsdA==', repeat('B', 64), 'aXZpdml2aXZpdml2')`,
      [alice],
    );
    await expectFailure(
      db,
      `insert into public.vault_keys (user_id, kdf_iterations, kdf_salt, wrapped_dek, wrapped_dek_iv, recovery_salt, recovery_wrapped_dek, recovery_wrapped_dek_iv)
       values ($1, 1000, 'c2FsdHNhbHRzYWx0c2FsdA==', repeat('A', 64), 'aXZpdml2aXZpdml2', 'c2FsdHNhbHRzYWx0c2FsdA==', repeat('B', 64), 'aXZpdml2aXZpdml2')`,
      [alice],
      "weak KDF iteration count accepted",
    );
    const item = await db.query(
      "insert into public.vault_items (user_id, item_type, ciphertext, iv) values ($1, 'note', repeat('x', 40), 'aXZpdml2aXZpdml2') returning id",
      [alice],
    );
    await db.query(
      "insert into public.vault_files (user_id, item_id, storage_path, iv, encrypted_meta, meta_iv, size_bytes) values ($1, $2, $3, 'aXZpdml2aXZpdml2', 'meta', 'aXZpdml2aXZpdml2', 10)",
      [alice, item.rows[0].id, `${alice}/f1.bin`],
    );
    await expectFailure(
      db,
      "insert into storage.objects (bucket_id, name) values ('vault', $1)",
      [`${bob}/x.bin`],
      "vault storage accepted a write into another user's folder",
    );

    const m = await db.query(
      `insert into public.study_materials (user_id, material_type, title, notes, url)
       values ($1, 'url', 'Understanding Postgres indexes', 'B-tree and GIN indexes explained with examples', 'https://example.com/pg') returning id`,
      [alice],
    );
    await db.query(
      "insert into public.study_materials (user_id, material_type, title, content) values ($1, 'note', 'திருக்குறள் குறிப்புகள்', 'அறம் பொருள் இன்பம்')",
      [alice],
    );
    const hits = await db.query("select * from public.search_study_materials('index')");
    assert(hits.rows.some((r) => r.id === m.rows[0].id), "full-text search (english stemming) failed");
    const tamil = await db.query("select * from public.search_study_materials('அறம்')");
    assert(tamil.rows.length === 1, "full-text search for Tamil text failed");
    await expectFailure(
      db,
      "insert into public.study_materials (user_id, material_type, title, url) values ($1, 'url', 'bad', 'javascript:alert(1)')",
      [alice],
      "non-http URL accepted",
    );
    const vec = await db.query(
      "select * from public.match_study_materials(array_fill(0.1, array[384])::extensions.vector)",
    );
    assert(Array.isArray(vec.rows), "match_study_materials not callable");
  });
  await asUser(db, bob, async () => {
    const keys = await db.query("select count(*)::int as n from public.vault_keys");
    assert(keys.rows[0].n === 0, "bob can read alice's vault keys");
  });
  console.log("✓ vault + library: key metadata, encrypted items/files, storage isolation, FTS (en + ta), pgvector");

  // ------------------------------------------------------------ news + bible
  await db.query(
    `insert into public.news_articles (feed, category, language, url, url_hash, title, title_hash, source_name)
     values ('general', 'india', 'ta', 'https://www.bbc.com/tamil/x', 'h1', 'சென்னையில் மழை', 't1', 'BBC Tamil')`,
  );
  await asUser(db, alice, async () => {
    const read = await db.query("select count(*)::int as n from public.news_articles");
    assert(read.rows[0].n === 1, "authenticated users cannot read the shared news cache");
    await expectFailure(
      db,
      "insert into public.news_articles (feed, category, language, url, url_hash, title, title_hash, source_name) values ('general','world','en','https://x.y','h2','t','t2','s')",
      [],
      "users must not write to the shared news cache",
    );
    await db.query(
      "insert into public.saved_news (user_id, url, title, language) values ($1, 'https://www.bbc.com/tamil/x', 'சென்னையில் மழை', 'ta')",
      [alice],
    );
    for (const d of [0, 1, 2, 5, 6]) {
      await db.query(
        "insert into public.bible_readings (user_id, translation_id, book_id, chapter, read_on) values ($1, 'BSB', 'JHN', $2, current_date - $3::int)",
        [alice, d + 1, d],
      );
    }
    const streak = await db.query("select * from public.bible_streak(current_date)");
    const s0 = streak.rows[0];
    assert(s0.current_streak === 3 && s0.longest_streak === 3 && s0.total_days === 5 && s0.read_today, `streak mismatch ${JSON.stringify(s0)}`);
    await expectFailure(
      db,
      "insert into public.bible_readings (user_id, translation_id, book_id, chapter) values ($1, 'BSB', 'john', 1)",
      [alice],
      "invalid book id accepted",
    );
    await db.query(
      "insert into public.prayer_journal (user_id, title, status, answered_on) values ($1, 'Family health', 'answered', current_date)",
      [alice],
    );
    await expectFailure(db, "select * from public.bible_cache", [], "users can read the Bible cache");
  });
  await asUser(db, bob, async () => {
    const saved = await db.query("select count(*)::int as n from public.saved_news");
    assert(saved.rows[0].n === 0, "bob sees alice's bookmarks");
  });
  console.log("✓ news + bible: shared read-only cache, bookmarks, streaks, constraints");

  await debtChecks({ db, asUser, alice, bob });
}

async function debtChecks({ db, asUser, alice, bob }) {
  const bobDebt = (
    await db.query("insert into public.debts (user_id, counterparty, principal) values ($1, 'Bob lender', 100) returning id", [bob])
  ).rows[0].id;

  const debtRow = async (id) =>
    (await db.query("select status, settled_on, outstanding::float8 as outstanding, repaid_amount::float8 as repaid, interest_paid::float8 as interest, additional_amount::float8 as added from public.debts where id = $1", [id])).rows[0];
  const pendingReminders = async (id) =>
    (await db.query("select count(*)::int as n from public.bill_reminders where debt_id = $1 and status = 'pending'", [id])).rows[0].n;

  await asUser(db, alice, async () => {
    const seen = await db.query("select count(*)::int as n from public.debts where id = $1", [bobDebt]);
    assert(seen.rows[0].n === 0, "alice can see bob's debt");
    await expectFailure(
      db,
      "insert into public.debt_entries (user_id, debt_id, entry_type, amount) values ($1, $2, 'repayment', 10)",
      [alice, bobDebt],
      "debt entry could reference another user's debt",
    );
    await expectFailure(
      db,
      "select public.add_debt_entry($1, 'repayment', 10)",
      [bobDebt],
      "add_debt_entry accepted another user's debt",
    );
    await expectFailure(
      db,
      "insert into public.debts (user_id, counterparty, principal, started_on, due_date) values ($1, 'x', 10, current_date, current_date - 1)",
      [alice],
      "due date before the start date was accepted",
    );

    const id = (
      await db.query(
        `insert into public.debts (user_id, counterparty, principal, interest_rate, interest_period, due_date, reminder_offsets)
         values ($1, 'Ravi', 10000, 2, 'month', current_date + 10, '{0,3}') returning id`,
        [alice],
      )
    ).rows[0].id;
    let d = await debtRow(id);
    assert(d.outstanding === 10000 && d.status === "active", `new debt balance wrong ${JSON.stringify(d)}`);
    assert((await pendingReminders(id)) === 2, "debt due-date reminders were not scheduled");

    await db.query("update public.debts set outstanding = 1, repaid_amount = 999 where id = $1", [id]);
    d = await debtRow(id);
    assert(d.outstanding === 10000 && d.repaid === 0, "client-supplied debt totals were trusted");

    // Repayment with an interest portion, recorded as an expense too.
    const entry = (
      await db.query("select public.add_debt_entry($1, 'repayment', 3000, current_date, 200, 'November', true, null) as id", [id])
    ).rows[0].id;
    d = await debtRow(id);
    assert(d.outstanding === 7200 && d.repaid === 3000 && d.interest === 200, `repayment math wrong ${JSON.stringify(d)}`);
    const tx = await db.query(
      `select t.id, t.amount::float8 as amount, c.name from public.debt_entries e
       join public.transactions t on t.id = e.transaction_id
       left join public.expense_categories c on c.id = t.category_id where e.id = $1`,
      [entry],
    );
    assert(tx.rows.length === 1 && tx.rows[0].amount === 3000 && tx.rows[0].name === "EMI & Loans", "repayment expense not recorded");

    await db.query("select public.add_debt_entry($1, 'addition', 1000)", [id]);
    d = await debtRow(id);
    assert(d.outstanding === 8200 && d.added === 1000, "borrowing more did not raise the balance");

    await expectFailure(
      db,
      "select public.add_debt_entry($1, 'repayment', 100, current_date, 200)",
      [id],
      "interest larger than the payment was accepted",
    );
    await expectFailure(
      db,
      "select public.add_debt_entry($1, 'addition', 100, current_date, 10)",
      [id],
      "interest on an addition was accepted",
    );

    await db.query("delete from public.debt_entries where id = $1", [entry]);
    d = await debtRow(id);
    assert(d.outstanding === 11000, "deleting a repayment did not restore the balance");
    const gone = await db.query("select count(*)::int as n from public.transactions where id = $1", [tx.rows[0].id]);
    assert(gone.rows[0].n === 0, "deleting a repayment kept its expense");

    // Paying everything settles the debt and cancels its reminders.
    const full = (await db.query("select public.add_debt_entry($1, 'repayment', 11000) as id", [id])).rows[0].id;
    d = await debtRow(id);
    assert(d.status === "settled" && d.outstanding === 0 && d.settled_on, `full repayment did not settle ${JSON.stringify(d)}`);
    assert((await pendingReminders(id)) === 0, "settled debt still has pending reminders");

    // Removing that repayment reopens it and brings the reminders back.
    await db.query("delete from public.debt_entries where id = $1", [full]);
    d = await debtRow(id);
    assert(d.status === "active" && d.settled_on === null, "debt did not reopen when its balance went up");
    assert((await pendingReminders(id)) === 2, "reopened debt has no reminders");

    // A manual settle with money still outstanding (e.g. forgiven) sticks.
    await db.query("update public.debts set status = 'settled' where id = $1", [id]);
    d = await debtRow(id);
    assert(d.status === "settled" && d.outstanding === 11000, "manual settle was undone");
    await db.query("update public.debts set status = 'active' where id = $1", [id]);

    // Time zone changes reschedule debt reminders too.
    await db.query("update public.profiles set timezone = 'UTC' where id = $1", [alice]);
    assert((await pendingReminders(id)) === 2, "time zone change lost debt reminders");

    // Lent money never creates an expense.
    const lent = (
      await db.query("insert into public.debts (user_id, direction, counterparty, principal) values ($1, 'lent', 'Kumar', 2000) returning id", [alice])
    ).rows[0].id;
    const received = (await db.query("select public.add_debt_entry($1, 'repayment', 500, current_date, 0, null, true) as id", [lent])).rows[0].id;
    const lentTx = await db.query("select transaction_id from public.debt_entries where id = $1", [received]);
    assert(lentTx.rows[0].transaction_id === null, "money received back was recorded as an expense");
    assert((await debtRow(lent)).outstanding === 1500, "lent balance wrong");

    // Deleting a whole debt keeps the expenses already recorded in Finance.
    const kept = (await db.query("select public.add_debt_entry($1, 'repayment', 500, current_date, 0, null, true) as id", [id])).rows[0].id;
    const keptTx = (await db.query("select transaction_id from public.debt_entries where id = $1", [kept])).rows[0].transaction_id;
    await db.query("delete from public.debts where id = $1", [id]);
    const stillThere = await db.query("select count(*)::int as n from public.transactions where id = $1", [keptTx]);
    assert(stillThere.rows[0].n === 1, "deleting a debt removed its expense history");
    const orphaned = await db.query("select count(*)::int as n from public.bill_reminders where debt_id = $1", [id]);
    assert(orphaned.rows[0].n === 0, "deleting a debt left its reminders behind");
  });

  // Dispatch path: a due debt reminder is claimed with the live balance.
  await db.exec("begin");
  try {
    const id = (
      await db.query(
        "insert into public.debts (user_id, counterparty, principal, due_date, reminder_offsets) values ($1, 'Anand', 5000, current_date + 2, '{1}') returning id",
        [alice],
      )
    ).rows[0].id;
    await db.query("update public.bill_reminders set remind_at = now() - interval '1 minute' where debt_id = $1", [id]);
    await db.exec("set local role service_role");
    const claimed = await db.query("select * from public.claim_due_reminders(50)");
    const mine = claimed.rows.find((r) => r.debt_id === id);
    assert(mine, "due debt reminder was not claimed");
    assert(mine.title === "Repay Anand" && Number(mine.debt_outstanding) === 5000 && mine.debt_direction === "borrowed", "claim did not return debt details");
  } finally {
    await db.exec("rollback");
  }
  console.log("✓ debts: ownership, balances, auto-settle/reopen, reminders, expense link, dispatch");
}
