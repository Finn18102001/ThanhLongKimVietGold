/**
 * Build P14 Q9 Flag OFF AS-IS settle migration from
 * supabase/migrations/20261205003000_p14_fix_gold_price_rows_id_join.sql
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(
  ROOT,
  "supabase/migrations/20261205003000_p14_fix_gold_price_rows_id_join.sql"
);
const OUT = path.join(
  ROOT,
  "supabase/migrations/20261205150000_p14_exchange_flag_off_asis_settle.sql"
);

function loadBody(migPath) {
  const t = fs.readFileSync(migPath, "utf8");
  const i = t.search(/create or replace function/i);
  if (i < 0) throw new Error("no CREATE in " + migPath);
  let body = t.slice(i);
  const end = body.lastIndexOf("$$;");
  if (end < 0) throw new Error("no $$; end");
  return body.slice(0, end + 3);
}

function patch(def) {
  let s = def;

  // 1) Remove Flag OFF hard-block
  const blockRe =
    /\r?\n\s*if not v_fund_on then\r?\n\s*raise exception 'P14_FLAG_OFF:[^']*' using errcode = '22023';\r?\n\s*end if;\r?\n/;
  if (!blockRe.test(s)) {
    if (s.includes("P14_FLAG_OFF:")) {
      throw new Error("could not find Flag OFF raise block");
    }
    console.log("warn: P14_FLAG_OFF raise already absent");
  } else {
    s = s.replace(
      blockRe,
      "\n  -- Q9 2026-12-05: Flag OFF allowed (AS-IS settle below; no YC/custody)\n"
    );
  }

  // 2) Clear related gold when Flag OFF (no custody checks/posts)
  const goldLookup = `  if v_operator is not null then
    select a.id into v_related_gold
    from public.pos_employee_gold_accounts a
    where a.kind = 'STAFF' and a.staff_id = v_operator and a.is_active
    limit 1;
  end if;`;
  const goldPatched = `  if v_fund_on and v_operator is not null then
    select a.id into v_related_gold
    from public.pos_employee_gold_accounts a
    where a.kind = 'STAFF' and a.staff_id = v_operator and a.is_active
    limit 1;
  else
    v_related_gold := null;
  end if;`;
  if (!s.includes(goldLookup)) {
    throw new Error("gold account lookup block not found");
  }
  s = s.replace(goldLookup, goldPatched);

  // 3) After payment split / before exchange_groups insert: Flag OFF clears YC fields
  const beforeGroup =
    "  v_buy_pay_status := pos_private.derive_sale_payment_status(v_buy_paid, v_buy_total, null);\n  v_sale_pay_status := pos_private.derive_sale_payment_status(v_sale_paid, v_sell_total, null);\n\n  v_exchange_no :=";
  if (!s.includes(beforeGroup)) {
    throw new Error("pay status / exchange_no anchor not found");
  }
  s = s.replace(
    beforeGroup,
    `  v_buy_pay_status := pos_private.derive_sale_payment_status(v_buy_paid, v_buy_total, null);
  v_sale_pay_status := pos_private.derive_sale_payment_status(v_sale_paid, v_sell_total, null);

  -- Q9 Flag OFF: no YC; |NET| settled via pos_*_payments after docs (below)
  if not v_fund_on then
    v_yc_kind := null;
    v_yc_amount := 0;
  end if;

  v_exchange_no :=`
  );

  // 4) Wrap YC net block in v_fund_on
  const ycMarker = "  -- ---- YC net only ----\n";
  const ycIdx = s.indexOf(ycMarker);
  if (ycIdx < 0) throw new Error("YC net marker not found");
  const afterYc = s.slice(ycIdx);
  const updIdx = afterYc.search(/\n  update public\.pos_exchange_groups\n/);
  if (updIdx < 0) throw new Error("update exchange_groups after YC not found");
  const ycBlock = afterYc.slice(ycMarker.length, updIdx);
  if (ycBlock.includes("if v_fund_on then")) {
    console.log("warn: YC already wrapped");
  } else {
    const wrapped =
      "  -- ---- YC net only when Flag ON (Q9 Flag OFF = AS-IS, no YC) ----\n" +
      "  if v_fund_on then\n" +
      ycBlock
        .split("\n")
        .map((line) => (line.length ? "  " + line : line))
        .join("\n") +
      "  end if;\n";
    s = s.slice(0, ycIdx) + wrapped + afterYc.slice(updIdx);
  }

  // 5) Flag OFF AS-IS settle before audit / return — after exchange_groups update
  const settleMarker =
    "-- ---- Flag OFF AS-IS settle (pos_*_payments, no YC, no custody) ----";
  if (s.includes(settleMarker)) {
    console.log("warn: settle already present");
  } else {
    const auditAnchor =
      "\n  insert into public.pos_audit_log (actor_email, action, entity_type, entity_id, reason, payload)";
    const auditAt = s.lastIndexOf(auditAnchor);
    if (auditAt < 0) throw new Error("audit insert not found");
    const settle = `
  ${settleMarker}
  if not v_fund_on then
    if v_net > 0 then
      insert into public.pos_buy_payments (
        buy_id, amount_dong, payment_method, paid_at, actor_email, note,
        receive_account_kind, receive_account_note
      ) values (
        v_buy_id, v_net, v_method, now(), v_actor,
        'P14 đổi Flag OFF NET (CH→KH) ' || v_exchange_no,
        nullif(trim(coalesce(p_receive_account_kind, '')), ''),
        nullif(trim(coalesce(p_receive_account_note, '')), '')
      );
      update public.pos_buys
         set paid_dong = v_buy_total,
             remaining_dong = 0,
             payment_status = pos_private.derive_sale_payment_status(v_buy_total, v_buy_total, null),
             intended_paid_dong = null,
             updated_at = now()
       where id = v_buy_id;
      perform pos_private.upsert_payable_for_buy(v_buy_id);
    elsif v_net < 0 then
      insert into public.pos_sale_payments (
        sale_id, amount_dong, payment_method, paid_at, actor_email, note,
        received_by_staff_id, receive_account_kind, receive_account_note
      ) values (
        v_sale_id, abs(v_net), v_method, now(), v_actor,
        'P14 đổi Flag OFF NET (KH→CH) ' || v_exchange_no,
        v_operator,
        nullif(trim(coalesce(p_receive_account_kind, '')), ''),
        nullif(trim(coalesce(p_receive_account_note, '')), '')
      );
      update public.pos_sales
         set paid_dong = v_sell_total,
             remaining_dong = 0,
             payment_status = pos_private.derive_sale_payment_status(v_sell_total, v_sell_total, null)
       where id = v_sale_id;
      perform pos_private.upsert_receivable_for_sale(v_sale_id);
    end if;
  end if;
`;
    s = s.slice(0, auditAt) + settle + s.slice(auditAt);
  }

  return s;
}

function main() {
  const def = loadBody(SRC);
  console.log("src len", def.length);
  const patched = patch(def);
  const header = `-- P14 Q9: Flag OFF = AS-IS settle for complete_exchange
-- Remove P14_FLAG_OFF hard block; YC/custody only when Flag ON;
-- Flag OFF: |NET| via pos_buy_payments / pos_sale_payments (mirrors mua/bán).
-- Docs updated P14-00 Q9 2026-12-05 before this migration.

`;
  fs.writeFileSync(OUT, header + patched + "\n", "utf8");
  console.log("wrote", OUT, "bytes", fs.statSync(OUT).size);

  const checks = [
    ["no raise", !patched.includes("P14_FLAG_OFF:")],
    ["settle", patched.includes("Flag OFF AS-IS settle")],
    ["yc wrap", patched.includes("if v_fund_on then")],
    ["gold gate", patched.includes("if v_fund_on and v_operator is not null")],
    ["yc clear", patched.includes("v_yc_kind := null")],
  ];
  for (const [name, ok] of checks) {
    console.log(ok ? "OK" : "FAIL", name);
    if (!ok) process.exit(1);
  }
}

main();
