// Қызметкерлер (Figma 26): тізім, рөлі, филиалы, соңғы кіруі; иесі — шақыру, растау, филиалға бекіту, шығару.
import { useEffect, useState } from "react";
import { Copy, Link2, UserPlus } from "lucide-react";
import { useL } from "../lib/i18n";
import { Avatar, Card, Chip, Load, Modal, PageHead, Seg, Skeleton, toneOf, useAction, useToast } from "../components/ui";
import { ago, dayMonth, roleName, useCurrent, useData, V, type StaffRow } from "../lib/venue";

export default function Staff() {
  const L = useL();
  const cur = useCurrent()!;
  const vid = cur.venue.id;
  const owner = cur.role === "owner";
  const q = useData(`staff:${vid}`, () => V.staff(vid));
  const [inv, setInv] = useState(false);
  const { busy, run } = useAction();
  return (
    <>
      <PageHead title={L("Қызметкерлер", "Сотрудники")} sub={L("Кассир шақыру сілтемесін ашып, панельге кіреді, сіз растайсыз", "Кассир открывает ссылку-приглашение, входит в панель, вы подтверждаете")}>
        {owner && <button className="btn primary" onClick={() => setInv(true)}><UserPlus size={16} />{L("Шақыру", "Пригласить")}</button>}
      </PageHead>
      <Load q={q} skeleton={<div className="card"><Skeleton rows={5} /></div>}>{(d) => (
        <Card pad={false}>
          <div style={{ overflowX: "auto" }}>
            <table className="table">
              <thead><tr><th>{L("Қызметкер", "Сотрудник")}</th><th>{L("Рөлі", "Роль")}</th><th className="hide-m">{L("Филиал", "Филиал")}</th><th className="hide-m">{L("Соңғы кіруі", "Был в сети")}</th><th /></tr></thead>
              <tbody>{d.staff.map((s) => <Row key={s.userId} s={s} me={d.me} owner={owner} busy={busy}
                onApprove={() => run(async () => { await V.approve(vid, s.userId); await q.reload(); }, L("Расталды", "Подтверждён"))}
                onRemove={() => { if (confirm(L(`${s.name} мекемеден шығарылсын ба?`, `Удалить ${s.name} из заведения?`))) void run(async () => { await V.removeStaff(vid, s.userId); await q.reload(); }, L("Шығарылды", "Удалён")); }}
                onBranch={(b) => run(async () => { await V.moveBranch(vid, s.userId, b); await q.reload(); }, L("Филиал өзгерді", "Филиал изменён"))} />)}</tbody>
            </table>
          </div>
        </Card>
      )}</Load>
      {inv && <InviteModal vid={vid} onClose={() => setInv(false)} />}
    </>
  );

  function Row({ s, me, owner, busy, onApprove, onRemove, onBranch }: { s: StaffRow; me: string; owner: boolean; busy: boolean; onApprove: () => void; onRemove: () => void; onBranch: (b: string | null) => void }) {
    const self = s.userId === me;
    return (
      <tr>
        <td><div className="row"><Avatar name={s.name} url={s.photoUrl} tone={toneOf(s.name)} /><div><div className="t-strong t-s">{s.name}{self && <span className="c3"> · {L("сіз", "вы")}</span>}</div><div className="t-cap c3">{s.username ? "@" + s.username : L(`${dayMonth(s.since)} бастап`, `с ${dayMonth(s.since)}`)}</div></div></div></td>
        <td>{s.status === "pending" ? <Chip tone="amber" dot>{L("Растауды күтуде", "Ждёт подтверждения")}</Chip> : <Chip tone={s.role === "owner" ? "purple" : s.role === "manager" ? "blue" : undefined}>{roleName(s.role)}</Chip>}</td>
        <td className="hide-m">{owner && s.role !== "owner" && cur.branches.length > 1 ? (
          <select className="input" style={{ minHeight: 30, padding: "0 8px" }} value={s.branchId ?? ""} disabled={busy} onChange={(e) => onBranch(e.target.value || null)} aria-label={L("Филиал", "Филиал")}>
            <option value="">{L("Барлық филиал", "Все филиалы")}</option>{cur.branches.map((b) => <option key={b.id} value={b.id}>{b.address}</option>)}</select>
        ) : <span className="t-s c2">{s.branch ?? L("Барлық филиал", "Все филиалы")}</span>}</td>
        <td className="hide-m t-s c2">{ago(s.lastSeen)}</td>
        <td className="num">{owner && !self && s.role !== "owner" && <div className="row" style={{ justifyContent: "flex-end" }}>
          {s.status === "pending" && <button className="btn primary s" disabled={busy} onClick={onApprove}>{L("Растау", "Подтвердить")}</button>}
          <button className="btn danger s" disabled={busy} onClick={onRemove}>{s.status === "pending" ? L("Бас тарту", "Отклонить") : L("Шығару", "Удалить")}</button>
        </div>}</td>
      </tr>
    );
  }
}

function InviteModal({ vid, onClose }: { vid: string; onClose: () => void }) {
  const L = useL(); const toast = useToast();
  const cur = useCurrent()!;
  const [role, setRole] = useState<"cashier" | "manager">("cashier");
  const [branch, setBranch] = useState("");
  const [link, setLink] = useState<{ code: string; link: string; expiresAt: string } | null>(null);
  const { busy, run } = useAction();
  useEffect(() => {
    let alive = true;
    V.invite(vid).then((r) => { if (alive && r) setLink(r); }).catch(() => null);
    return () => { alive = false; };
  }, [vid]);
  const make = async () => { const r = await run(() => V.newInvite(vid, role, branch || undefined)); if (r) setLink(r); };
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); toast(L("Көшірілді", "Скопировано")); } catch { /* */ } };
  return (
    <Modal title={L("Қызметкер шақыру", "Пригласить сотрудника")} onClose={onClose} footer={link ? <><button className="btn ghost" onClick={() => setLink(null)}>{L("Жаңа сілтеме жасау", "Создать новую")}</button><button className="btn primary" onClick={onClose}>{L("Дайын", "Готово")}</button></> : <><button className="btn ghost" onClick={onClose}>{L("Болдырмау", "Отмена")}</button><button className="btn primary" disabled={busy} onClick={make}><Link2 size={16} />{L("Сілтеме жасау", "Создать ссылку")}</button></>}>
      {link ? (
        <>
          <div className="t-s c2">{L("Сілтемені қызметкерге жіберіңіз. Ол браузерде ашып, панельге кіріп, қосылады — сосын сіз растайсыз.", "Отправьте ссылку сотруднику. Он откроет её в браузере, войдёт в панель и подключится — затем вы подтвердите.")}</div>
          <div className="input"><input readOnly value={link.link} onFocus={(e) => e.target.select()} aria-label={L("Сілтеме", "Ссылка")} /><button className="btn ghost s" onClick={() => copy(link.link)}><Copy size={14} /></button></div>
          <div className="row t-s"><span className="grow c2">{L("Немесе код", "Или код")}</span><b className="t-mono" style={{ fontSize: 18, letterSpacing: "0.2em" }}>{link.code}</b><button className="btn ghost s" onClick={() => copy(link.code)}><Copy size={14} /></button></div>
          <div className="t-cap c3">{L(`Жарамды: ${dayMonth(link.expiresAt)} дейін. Жаңа сілтеме ескісін жарамсыз етеді.`, `Действует до ${dayMonth(link.expiresAt)}. Новая ссылка отменяет старую.`)}</div>
        </>
      ) : (
        <>
          <div className="field"><span>{L("Рөлі", "Роль")}</span><Seg value={role} onChange={setRole} items={[["cashier", roleName("cashier")], ["manager", roleName("manager")]]} /></div>
          <div className="t-cap c3">{role === "cashier" ? L("Кассир: QR жасайды, тапсырыс береді, өз тарихын көреді.", "Кассир: создаёт QR, выдаёт заказы, видит свою историю.") : L("Басқарушы: ұсыныстар, филиалдар, пікірлер, шағымдар. Қаржыны көрмейді.", "Управляющий: предложения, филиалы, отзывы, жалобы. Финансы не видит.")}</div>
          {cur.branches.length > 1 && <label className="field"><span>{L("Филиал", "Филиал")}</span><div className="input"><select value={branch} onChange={(e) => setBranch(e.target.value)}><option value="">{L("Барлық филиал", "Все филиалы")}</option>{cur.branches.map((b) => <option key={b.id} value={b.id}>{b.address}</option>)}</select></div></label>}
        </>
      )}
    </Modal>
  );
}
