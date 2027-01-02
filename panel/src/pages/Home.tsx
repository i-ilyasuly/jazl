// Басты бет (Figma 20): бүгінгі көрсеткіштер, 7 күн, соңғы қолданулар, назар аударатын жайлар, комиссия деңгейі.
import { Link } from "react-router-dom";
import { ArrowRight, ClipboardList, MessageSquareWarning, QrCode, Star, Tag } from "lucide-react";
import { useL } from "../lib/i18n";
import { Bars, Card, Chip, Delta, Empty, Load, PageHead, PageSkeleton } from "../components/ui";
import { usePulse } from "../shell/Shell";
import { dayKey, dayMonth, hm, money, num, pct, useComplaintHours, useCurrent, useData, V, type Use } from "../lib/venue";
import { me } from "../lib/api";

export function Home() {
  const L = useL();
  const cur = useCurrent()!;
  const vid = cur.venue.id;
  const complaintHours = useComplaintHours();
  const q = useData(`dash:${vid}`, () => V.dashboard(vid));
  const counts = usePulse(vid);
  const u = me();
  const h = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "Asia/Almaty" })) % 24;
  const hello = h < 12 ? L("Қайырлы таң", "Доброе утро") : h < 18 ? L("Қайырлы күн", "Добрый день") : L("Қайырлы кеш", "Добрый вечер");
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (6 - i) * 86400_000));
  const wk = L("Дс Сс Ср Бс Жм Сб Жс", "Пн Вт Ср Чт Пт Сб Вс").split(" ");
  const label = (d: Date) => wk[(new Date(dayKey(d)).getUTCDay() + 6) % 7];
  const owner = cur.role === "owner";
  const cashier = cur.role === "cashier";

  return (
    <>
      <PageHead title={`${hello}${u?.firstName ? ", " + u.firstName : ""}`} sub={`${dayMonth(new Date())} · ${cur.venue.name}`}>
        {cur.role !== "cashier" && <Link to="/offers/new" className="btn secondary"><Tag size={16} />{L("Жаңа ұсыныс", "Новое предложение")}</Link>}
        <Link to="/qr" className="btn primary"><QrCode size={16} />{L("Касса QR", "QR кассы")}</Link>
      </PageHead>

      <Load q={q} skeleton={<PageSkeleton />}>{(d) => (
        <>
          <div className="card stats">
            <div><span className="t-label">{cashier ? L("Менің бүгінгі қолдануым", "Мои использования сегодня") : L("Бүгінгі қолдану", "Использований сегодня")}</span><span className="t-num-xl">{num(cashier ? d.cashierToday : d.today)}</span>{!cashier && <Delta v={pct(d.today, d.yesterday)} />}</div>
            {!cashier && <div><span className="t-label">{L("Бүгінгі табыс", "Доход сегодня")}</span><span className="t-num-xl">{money(d.revenueToday ?? 0)}</span><span className="t-cap c3">{L("Кеше", "Вчера")}: {money(d.revenueYesterday ?? 0)}</span></div>}
            <div><span className="t-label">{L("Белсенді пакеттер", "Активные пакеты")}</span><span className="t-num-xl">{num(d.activePacks)}</span><span className="t-cap c3">{L("Клиенттерде", "У клиентов")}: {num(d.unitsLeft)} {L("бірлік", "ед.")}</span></div>
            <div><span className="t-label">{L("Ашық тапсырыс", "Открытых заказов")}</span><span className="t-num-xl">{num(counts?.ordersOpen ?? 0)}</span>{d.record ? <span className="t-cap c3">{L("Рекорд күн", "Рекордный день")}: {num(d.record)}</span> : null}</div>
          </div>

          <div className="grid side-r">
            <div className="col" style={{ gap: 20 }}>
              <Card title={L("Соңғы 7 күн", "Последние 7 дней")} extra={<span className="t-cap c3">{L("қолдану саны", "число использований")}</span>}>
                <Bars values={d.series} labels={days.map(label)} height={160} />
              </Card>
              <Card pad={false} title={L("Соңғы қолданулар", "Последние использования")} extra={<Link to="/history" className="btn ghost s">{L("Барлығы", "Все")}<ArrowRight size={14} /></Link>}>
                {d.recent.length ? <UseTable rows={d.recent} showMoney={!cashier} /> : <Empty title={L("Бүгін әлі қолдану жоқ", "Сегодня ещё нет использований")} text={L("Клиент QR көрсеткенде не тапсырыс бергенде осында шығады.", "Появятся, когда клиент покажет QR или сделает заказ.")} />}
              </Card>
            </div>
            <div className="col" style={{ gap: 20 }}>
              {!cashier && (
                <Card title={L("Назар аударыңыз", "Требует внимания")} pad={false}>
                  <Attention to="/orders" icon={<ClipboardList size={16} />} n={counts?.ordersOpen ?? 0} kk="ашық тапсырыс" ru="открытых заказов" tone="blue" />
                  <Attention to="/complaints" icon={<MessageSquareWarning size={16} />} n={counts?.complaintsNew ?? d.complaints ?? 0} kk={`жаңа шағым · ${complaintHours} сағатта жауап`} ru={`новых жалоб · ответ за ${complaintHours} ч`} tone="red" />
                  <Attention to="/reviews" icon={<Star size={16} />} n={counts?.reviewsUnanswered ?? 0} kk="жауапсыз пікір" ru="отзывов без ответа" tone="amber" />
                </Card>
              )}
              {owner && cur.venue.fee && (
                <Card title={L("Комиссия деңгейі", "Уровень комиссии")}>
                  <div className="row"><span className="t-num">{cur.venue.fee.pct}%</span>{cur.venue.fee.custom && <Chip tone="purple">{L("Жеке шарт", "Индивидуально")}</Chip>}</div>
                  <div className="row t-s c2"><Star size={14} style={{ color: "var(--amber)" }} />{cur.venue.rating?.toFixed(1) ?? "—"} · {num(cur.venue.reviews)} {L("пікір", "отзывов")}</div>
                  {cur.venue.fee.next && <div className="banner blue t-s">{L(`${cur.venue.fee.next.rating}★ және ${cur.venue.fee.next.reviews}+ пікір болса — ${cur.venue.fee.next.pct}%`, `При ${cur.venue.fee.next.rating}★ и ${cur.venue.fee.next.reviews}+ отзывах — ${cur.venue.fee.next.pct}%`)}</div>}
                </Card>
              )}
              <Card title={L("Жалпы", "Всего")}>
                <div className="row"><span className="grow c2 t-s">{L("Барлық қолдану", "Всего использований")}</span><b>{num(d.total ?? 0)}</b></div>
                <div className="row"><span className="grow c2 t-s">{L("Белсенді ұсыныс", "Активных предложений")}</span><b>{num(d.offers ?? 0)}</b></div>
                <div className="row"><span className="grow c2 t-s">{L("Кассирлер", "Кассиры")}</span><b>{num(d.cashiers ?? 0)}</b></div>
              </Card>
            </div>
          </div>
        </>
      )}</Load>
    </>
  );
}

function Attention({ to, icon, n, kk, ru, tone }: { to: string; icon: React.ReactNode; n: number; kk: string; ru: string; tone: "blue" | "red" | "amber" }) {
  const L = useL();
  return (
    <Link to={to} className="li" style={{ opacity: n ? 1 : 0.55 }}>
      <div className="avatar" style={{ background: `var(--${tone}-soft)`, color: `var(--${tone})`, borderRadius: 10 }}>{icon}</div>
      <div className="grow t-s"><b>{n}</b> {L(kk, ru)}</div><ArrowRight size={14} className="c3" />
    </Link>
  );
}

export function UseTable({ rows, onCancel, showMoney = true }: { rows: Use[]; onCancel?: (u: Use) => void; showMoney?: boolean }) {
  const L = useL();
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="table">
        <thead><tr><th>{L("Уақыты", "Время")}</th><th>{L("Клиент", "Клиент")}</th><th>{L("Ұсыныс", "Предложение")}</th><th className="hide-m">{L("Филиал", "Филиал")}</th><th className="hide-m">{L("Тәсілі", "Способ")}</th><th className="num">{showMoney ? L("Мекемеге", "Заведению") : L("Күйі", "Статус")}</th>{onCancel && <th />}</tr></thead>
        <tbody>{rows.map((u) => (
          <tr key={u.id} style={u.cancelled ? { opacity: 0.55 } : undefined}>
            <td className="t-mono">{hm(u.at)}<div className="t-cap c3">{dayMonth(u.at)}</div></td>
            <td>{u.customer}</td>
            <td><div style={{ maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.title}</div><div className="t-cap c3">{u.units} {L("бірлік", "ед.")}</div></td>
            <td className="hide-m c2 t-s">{u.branch}</td>
            <td className="hide-m">{u.kind === "scan" ? <Chip>QR</Chip> : <Chip tone="blue">{L("Тапсырыс", "Заказ")} №{u.orderNo}</Chip>}</td>
            <td className="num">{u.cancelled ? <Chip tone="red">{L("Болдырылмады", "Отменено")}</Chip> : showMoney && u.venueAmount != null ? money(u.venueAmount) : <Chip tone="green">{L("Өтті", "Прошло")}</Chip>}</td>
            {onCancel && <td className="num">{u.canCancel && !u.cancelled && <button className="btn danger s" onClick={() => onCancel(u)}>{L("Болдырмау", "Отменить")}</button>}</td>}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
