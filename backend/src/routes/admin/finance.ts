import { limitsOf, venueCapOf, venueOutstanding } from "../../services/limits.js";
import { hmac, safeEqual, sigOk, signKey, verifyKeys } from "../../core/secret.js";
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { Hono, type Context } from "hono";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "../../app.js";
import type { Config } from "../../core/config.js";
import type { Db } from "../../db/client.js";
import { adminLog, admins, authSessions, branches, financeEntries, users, venueApplications, venueNotes, venuePayees, venuePayouts, venues, venueStaff } from "../../db/schema.js";
import { onPackChanged } from "../../bot/packCard.js";
import { accrued, almatyDayStart, balance, balances, earliestAccruedDay, lastPayoutOfGroup, payeesOf, payoutsOf } from "../../services/venueMoney.js";
import { metricsReport, snapshot } from "../../services/metrics.js";
import { ANALYTICS_LINES, offerNeedsCheck, pilotReport } from "../../services/pilot.js";
import { adminPrefDefaults, type Notifier } from "../../notify/index.js";
import { FEATURE_OFF, featureOn, getSettings, refreshFees, setFeature, setSetting, SETTING_DEFAULTS, type Feature, type Settings } from "../../core/settings.js";
import { leftValueSql } from "../../services/value.js";
import { pushRefund, rollbackRefund } from "../../services/refund.js";
import { admission, approve, bankOf, posName, validBin, validIban, type AppData } from "../apply.js";
import { decideComplaint } from "../complaints.js";
import { pruneUnusedPackRating } from "../../services/venueScore.js";
import { stickerUrl } from "../sticker.js";
import { photoMessage } from "../../services/photoMessages.js";
import type { PhotoCode } from "../../services/photoCheck.js";
import { offPeakPrice } from "../../services/offpeak.js";
import { isUuid } from "../../core/validate.js";

import { type AdminCtx, type Row, PAYABLE, TOKEN_TTL, LOCK_MIN, short, head, kindName, almatyMidnight, periodOf, growth, hashPin, pinLen, pinOk, adminSig, adminSigOk, checkPinDb, weakPin, Pin } from "./helpers.js";

export function registerAdminFinanceRoutes(r: Hono<Env>, ctx: AdminCtx) {
  const { cfg, db, notify, isAdmin, token, tokenOk, rows, log, checkPin, pinFail, danger, feeExpr, salesIn } = ctx;
  // ── 07 · Ақша (шолу) ────────────────────────────────────────────
  r.get("/admin/money", async (c) => {
    const p = periodOf(c.req.query("period") ?? "30");
    const [now, prev] = await Promise.all([salesIn(p.from, p.to), salesIn(p.prevFrom, p.prevTo)]);
    const [m] = await rows<{ venue: number; uses: number; balance: number; payments: number; refunds: number; expired: number; burned: number }>(sql`select
      (coalesce((select sum(round(r.amount * (100 - r.fee_pct) / 100.0)) from app.redemptions r where r.cancelled_at is null and r.created_at >= ${p.from}), 0)
        + coalesce((select sum(round(o.amount * (100 - o.fee_pct) / 100.0)) from app.orders o where o.status in ${PAYABLE} and coalesce(o.done_at, o.scheduled_at, o.created_at) >= ${p.from}), 0))::int as venue,
      ((select count(*) from app.redemptions where cancelled_at is null and created_at >= ${p.from})
        + (select count(*) from app.orders where status in ${PAYABLE} and coalesce(done_at, scheduled_at, created_at) >= ${p.from}))::int as uses,
      coalesce((select sum(${leftValueSql("packs")}) from app.packs where status = 'active' and units_left > 0 and valid_until > now()), 0)::int as balance,
      (select count(*) from app.payments where status = 'paid' and created_at >= ${p.from})::int as payments,
      (select count(*) from app.pack_events where type in ('complaint_refund','use_cancelled') and created_at >= ${p.from})::int as refunds,
      coalesce((select sum(${leftValueSql("packs")}) from app.packs where units_left > 0 and valid_until < now() and valid_until > now() - interval '60 days'), 0)::int as expired,
      coalesce((select sum((meta->>'value')::int) from app.pack_events where type = 'burn' and created_at > now() - interval '60 days'), 0)::int as burned`);
    return c.json({ ok: true, money: { sales: now.sales, salesGrowth: growth(now.sales, prev.sales), fee: now.fee, feeGrowth: growth(now.fee, prev.fee), venue: m.venue, uses: m.uses, balance: m.balance, payments: m.payments, refunds: m.refunds, expired: m.expired, burned: m.burned, testMode: cfg.PAYMENTS_MODE === "test" } });
  });

  // Төлемдер (Figma «Төлемдер»): барлығы / сәтті / күтуде / сәтсіз
  r.get("/admin/payments", async (c) => {
    const tab = c.req.query("tab") ?? "all";
    const st = tab === "paid" ? sql`and p.status = 'paid'` : tab === "pending" ? sql`and p.status in ('created','pending')` : tab === "failed" ? sql`and p.status = 'failed'` : sql``;
    const list = await rows<Row>(sql`select p.id, p.amount, p.status, p.method, p.created_at, u.first_name, u.last_name, o.title from app.payments p join app.users u on u.id = p.user_id
      left join app.packs pk on pk.id = p.pack_id left join app.offers o on o.id = pk.offer_id where true ${st} order by p.created_at desc limit 200`);
    const [n] = await rows<{ failed: number }>(sql`select count(*)::int as failed from app.payments where status = 'failed'`);
    return c.json({ ok: true, counts: n, payments: list.map((x) => ({ id: x.id, amount: x.amount, status: x.status, method: x.method, at: x.created_at, customer: short(String(x.first_name), x.last_name as string | null), title: x.title ? head(String(x.title)) : "—" })) });
  });
  // Есеп айырысу (Figma «Мекемелермен есеп»): айлар бойынша — ақша әр қолданған сайын мекемеге өтеді
  const settlementsRange = (from: Date, to: Date) =>
    // Мекемеге төленетін қызмет: кассадағы қолдану (бас тартылмаған) + тапсырыс/жоспар (орындалған не клиент келмеген — бірлік жұмсалды)
    rows<{ id: string; name: string; status: string; fee: number; uses: number; amount: number; gross: number }>(sql`
      with u as (
        select b.venue_id, r.units, r.amount, r.fee_pct from app.redemptions r join app.branches b on b.id = r.branch_id where r.cancelled_at is null and r.created_at >= ${from} and r.created_at < ${to}
        union all
        select b.venue_id, 1, o.amount, o.fee_pct from app.orders o join app.branches b on b.id = o.branch_id where o.status in ${PAYABLE} and coalesce(o.done_at, o.scheduled_at, o.created_at) >= ${from} and coalesce(o.done_at, o.scheduled_at, o.created_at) < ${to})
      select v.id, v.name, v.status, coalesce(v.fee_pct, v.auto_fee_pct, ${cfg.MEDEO_FEE_PCT})::int as fee,
        coalesce(sum(u.units), 0)::int as uses, coalesce(sum(u.amount), 0)::int as gross,
        coalesce(sum(round(u.amount * (100 - u.fee_pct) / 100.0)), 0)::int as amount
      from app.venues v left join u on u.venue_id = v.id
      where v.status in ('active','paused','closed') group by v.id order by amount desc, v.name`);
  const settlements = (month: string) => {
    const [y, mo] = month.split("-").map(Number);
    const ny = mo === 12 ? y + 1 : y, nm = mo === 12 ? 1 : mo + 1;
    const from = new Date(`${month}-01T00:00:00+05:00`);
    const to = new Date(`${ny}-${String(nm).padStart(2, "0")}-01T00:00:00+05:00`);
    return settlementsRange(from, to);
  };
  r.get("/admin/settlements", async (c) => {
    const month = /^\d{4}-\d{2}$/.test(c.req.query("month") ?? "") ? c.req.query("month")! : new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" }).slice(0, 7);
    return c.json({ ok: true, month, venues: await settlements(month) });
  });
  // Қайтарулар (Figma «Қайтарулар»): бірлік пакетке оралады, сомасы мекемеден ұсталады; ақшалай қайтару өшірулі
  const refunds = (from: Date) => rows<Row>(sql`select e.id, e.type, e.units_delta::int as units, e.created_at, e.meta, u.first_name, u.last_name, o.title, v.name as venue, round(p.value_total::numeric / p.units_total)::int as unit_price
      from app.pack_events e join app.packs p on p.id = e.pack_id join app.users u on u.id = p.user_id join app.offers o on o.id = p.offer_id join app.venues v on v.id = o.venue_id
      where e.type in ('complaint_refund','use_cancelled') and e.created_at >= ${from} order by e.created_at desc limit 200`);
  const refundDto = (x: Row) => { const m = (x.meta ?? {}) as Record<string, unknown>; return { id: x.id, units: x.units, at: x.created_at, customer: short(String(x.first_name), x.last_name as string | null), title: head(String(x.title)), venue: x.venue,
    amount: Number(x.unit_price) * Number(x.units), why: x.type === "complaint_refund" ? (m.platform ? "шағым · платформа есебінен" : "шағым") : m.via === "admin" ? "Басқару қайтарды" : "кассир қатесі", platform: Boolean(m.platform) }; };
  r.get("/admin/refunds", async (c) => c.json({ ok: true, refunds: (await refunds(new Date(Date.now() - 90 * 86400_000))).map(refundDto) }));
  // Экспорт (Figma «Экспорт»): CSV (Excel ашады), UTF-8 BOM, формула-инъекциядан қорғалған (#19)
  r.get("/admin/export", async (c) => {
    const pq = c.req.query("period") ?? "30";
    const p = periodOf(pq);
    const parts = new Set((c.req.query("parts") ?? "payments,settlements").split(","));
    const esc = (v: unknown) => {
      let t = v === null || v === undefined ? "" : String(v);
      if (typeof v === "string" && /^[=+\-@\t\r]/.test(t)) t = "'" + t;
      return /[",;\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const lines: string[] = [];
    const add = (r2: unknown[]) => lines.push(r2.map(esc).join(";"));
    if (parts.has("payments")) {
      add(["Төлемдер"]); add(["Күні", "Клиент", "Ұсыныс", "Тәсіл", "Сома", "Күйі"]);
      for (const x of await rows<Row>(sql`select p.created_at, p.amount, p.status, p.method, u.first_name, u.last_name, o.title from app.payments p join app.users u on u.id = p.user_id left join app.packs pk on pk.id = p.pack_id left join app.offers o on o.id = pk.offer_id where p.created_at >= ${p.from} order by p.created_at`))
        add([new Date(x.created_at as string).toLocaleString("ru-RU", { timeZone: "Asia/Almaty" }), short(String(x.first_name), x.last_name as string | null), x.title ? head(String(x.title)) : "", x.method, x.amount, x.status]);
      add([]);
    }
    if (parts.has("settlements")) {
      const monthQ = c.req.query("month") ?? "";
      const hasMonth = /^\d{4}-\d{2}$/.test(monthQ);
      const periodLabel = pq === "today" ? "бүгін" : pq === "7" ? "7 күн" : pq === "30" ? "30 күн" : pq === "all" ? "барлығы" : pq;
      add([`Мекемелермен есеп · ${hasMonth ? monthQ : periodLabel}`]); add(["Мекеме", "Қолдану", "Жалпы сома", "Комиссия, %", "Мекемеге"]);
      const rowsData = hasMonth ? await settlements(monthQ) : await settlementsRange(p.from, p.to);
      for (const x of rowsData) add([x.name, x.uses, x.gross, x.fee, x.amount]);
      add([]);
    }
    if (parts.has("refunds")) {
      add(["Қайтарулар"]); add(["Күні", "Клиент", "Ұсыныс", "Мекеме", "Бірлік", "Сома", "Себебі"]);
      for (const x of (await refunds(p.from)).map(refundDto)) add([new Date(x.at as string).toLocaleString("ru-RU", { timeZone: "Asia/Almaty" }), x.customer, x.title, x.venue, x.units, x.amount, x.why]);
    }
    await log(c, "Экспорт жүктелді", `${[...parts].join(", ")} · ${pq}`);
    return c.body("\uFEFF" + lines.join("\r\n"), 200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="medeo-export.csv"`, "Cache-Control": "no-store" });
  });

}
