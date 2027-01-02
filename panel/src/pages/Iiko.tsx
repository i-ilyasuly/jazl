// iiko кассасымен байланыс (тек иесі). Medeo тапсырысы мен QR-мен жұмсау мекеменің iiko кассасына «самовывоз» болып, «Medeo» төлемімен ТӨЛЕНГЕН күйде түседі.
// Қадамдар: 1) iikoWeb-тегі API кілті → 2) ұйым, «Medeo» төлем түрі, мәзір → 3) әр филиалға касса тобы, әр ұсынысқа тағам → 4) қосу.
import { useEffect, useState } from "react";
import { Link2, RefreshCw, Unplug } from "lucide-react";
import { offerStatusText, useL } from "../lib/i18n";
import { Card, Chip, Field, Load, PageHead, Skeleton, Toggle, useAction } from "../components/ui";
import { useCurrent, useData, V, when, type IikoCatalog, type IikoState } from "../lib/venue";

export default function Iiko() {
  const L = useL();
  const vid = useCurrent()!.venue.id;
  const q = useData(`iiko:${vid}`, () => V.iiko(vid));
  return (
    <>
      <PageHead title="iiko" sub={L("Medeo тапсырыстары кассаңызға өзі түседі — төленген күйде. Кассир ештеңе қолмен енгізбейді.", "Заказы Medeo сами попадают в вашу кассу — уже оплаченными. Кассиру ничего не нужно вводить вручную.")} />
      <Load q={q} skeleton={<div className="card"><Skeleton rows={6} /></div>}>{(s) => s.connected && s.keyOk
        ? <Setup vid={vid} s={s} reload={q.reload} />
        : <KeyStep vid={vid} reload={q.reload} />}</Load>
    </>
  );
}

function KeyStep({ vid, reload }: { vid: string; reload: () => Promise<void> }) {
  const L = useL(); const [k, setK] = useState(""); const { busy, run } = useAction();
  return (
    <Card title={<span className="row"><Link2 size={16} />{L("1-қадам: iiko кілті", "Шаг 1: ключ iiko")}</span>}>
      <ol className="t-s c2" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
        <li>{L("iikoWeb-тегі Cloud API баптауында Medeo үшін жаңа API кілтін жасаңыз.", "В iikoWeb, в настройках Cloud API, создайте новый API-ключ для Medeo.")}</li>
        <li>{L("iikoOffice → «Розничные продажи» → «Типы оплат» бөлімінде «Medeo» төлем түрін қосыңыз: түрі «Банковские карты», «Может принимать извне» қойылсын, «Проведение оплаты» — «Только внешний», «Платёжная система» — «Внешняя». «Является фискальным» белгісін алып тастаңыз: чекті клиентке Medeo береді, әйтпесе екі чек шығады.", "В iikoOffice → «Розничные продажи» → «Типы оплат» добавьте тип «Medeo»: тип «Банковские карты», отметка «Может принимать извне», «Проведение оплаты» — «Только внешний», «Платёжная система» — «Внешняя». Снимите «Является фискальным»: чек гостю выдаёт Medeo, иначе будет два чека.")}</li>
        <li>{L("Кассирлердің рөлінен «Удалять внешние платежи» (D_DEP) құқығын алып тастаңыз: төленген Medeo тапсырысын кассада ешкім өшіре алмайды.", "Уберите у роли кассира право «Удалять внешние платежи» (D_DEP): оплаченный заказ Medeo никто не удалит на кассе.")}</li>
        <li>{L("Кілтті осында қойыңыз. Ол шифрланып сақталады, қайта ешкімге көрсетілмейді.", "Вставьте ключ сюда. Он хранится в зашифрованном виде и больше никому не показывается.")}</li>
      </ol>
      <Field label={L("API кілті", "API-ключ")} hint={L("Кілтті iiko серіктесіңіз (мысалы, Kafesoft) де бере алады.", "Ключ может выдать и ваш партнёр iiko (например, Kafesoft).")}>
        <input type="password" autoComplete="off" value={k} onChange={(e) => setK(e.target.value)} placeholder="••••••••••••" />
      </Field>
      <div><button className="btn primary" disabled={busy || k.trim().length < 16} onClick={async () => { if (await run(() => V.iikoKey(vid, k.trim()), L("Кілт қабылданды", "Ключ принят"))) { setK(""); await reload(); } }}>{L("Тексеру және сақтау", "Проверить и сохранить")}</button></div>
    </Card>
  );
}

function Setup({ vid, s, reload }: { vid: string; s: IikoState; reload: () => Promise<void> }) {
  const L = useL(); const { busy, run } = useAction();
  const [org, setOrg] = useState(s.organizationId ?? "");
  const [menu, setMenu] = useState("");
  const [cat, setCat] = useState<IikoCatalog | null>(null);
  const [pt, setPt] = useState(s.paymentTypeId ?? "");
  const [enabled, setEnabled] = useState(s.enabled);
  const [tg, setTg] = useState<Record<string, string>>(Object.fromEntries(s.branches.map((b) => [b.id, b.terminalGroupId ?? ""])));
  const [prod, setProd] = useState<Record<string, string>>(Object.fromEntries(s.offers.map((o) => [o.id, o.productId ? `${o.productId}|${o.sizeId ?? ""}` : ""])));
  useEffect(() => { void run(async () => { const c = await V.iikoCatalog(vid, org || undefined, menu || undefined); setCat(c); if (!org && c.organizationId) setOrg(c.organizationId); }); }, [vid, org, menu, run]);
  const products = (cat?.products ?? []).flatMap((p) => (p.sizes.length > 1 ? p.sizes.map((z) => ({ v: `${p.productId}|${z.sizeId ?? ""}`, t: `${p.group} · ${p.name} · ${z.price ?? "—"} ₸` })) : [{ v: `${p.productId}|${p.sizes[0]?.sizeId ?? ""}`, t: `${p.group} · ${p.name}${p.sizes[0]?.price != null ? ` · ${p.sizes[0].price} ₸` : ""}` }]));
  const ptSel = (cat?.paymentTypes ?? []).find((p) => p.id === pt);
  const ptProblem = ptSel?.problem ?? null;
  const missing = s.offers.filter((o) => o.status === "active" && !prod[o.id]).length + s.branches.filter((b) => !tg[b.id]).length;
  const save = () => run(async () => {
    await V.iikoSave(vid, { organizationId: org, paymentTypeId: pt || null, paymentTypeKind: ptSel?.kind === "Card" ? "Card" : "External", enabled,
      branches: s.branches.map((b) => ({ branchId: b.id, terminalGroupId: tg[b.id] || null })),
      offers: s.offers.map((o) => { if (!prod[o.id]) return { offerId: o.id, productId: null, sizeId: null }; const [productId, sizeId] = prod[o.id].split("|"); return { offerId: o.id, productId, sizeId: sizeId || null }; }) });
    await reload();
  }, L("Сақталды", "Сохранено"));
  const statusText = (x: IikoState["queue"][number]) => ({
    queued: L("Кезекте", "В очереди"), sent: L("Жіберілді", "Отправлен"), created: L("Кассада", "В кассе"), error: L("Қате", "Ошибка"),
    cancel_queued: L("Бас тартылуда", "Отменяется"), cancelled: L("Бас тартылды", "Отменён"), skipped: L("Жіберілмеді", "Не отправлялся"),
  } as Record<string, string>)[x.status] ?? x.status;
  // iiko-ның өз күйі (вебхук): кассир не көріп тұр
  const iikoText = (s: string) => ({
    Unconfirmed: L("расталмаған", "не подтверждён"), WaitCooking: L("пісіруді күтуде", "ждёт приготовления"), ReadyForCooking: L("пісіруге дайын", "готов к приготовлению"),
    CookingStarted: L("пісірілуде", "готовится"), CookingCompleted: L("дайын", "готов"), Waiting: L("клиентті күтуде", "ждёт гостя"), OnWay: L("жолда", "в пути"),
    Delivered: L("берілді", "выдан"), Closed: L("жабылды", "закрыт"), Cancelled: L("бас тартылды", "отменён"),
  } as Record<string, string>)[s] ?? s;
  return (
    <div className="col" style={{ gap: 16 }}>
      <Card title={L("2-қадам: ұйым, төлем түрі, мәзір", "Шаг 2: организация, тип оплаты, меню")} extra={s.enabled ? <Chip tone="green" dot>{L("Қосулы", "Включено")}</Chip> : <Chip dot>{L("Өшірулі", "Выключено")}</Chip>}>
        <div className="grid g2" style={{ gap: 12 }}>
          <Field label={L("Ұйым", "Организация")}><select value={org} onChange={(e) => { setOrg(e.target.value); setPt(""); setMenu(""); setTg({}); setProd({}); }}>{(cat?.organizations ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>
          <Field label={L("Төлем түрі", "Тип оплаты")} hint={ptProblem === "payment_type_fiscal"
              ? <span className="cr">{L("«Является фискальным» белгісі тұр: клиентке екі чек шығады. iikoOffice-те алып тастаңыз.", "Стоит «Является фискальным»: гость получит два чека. Снимите отметку в iikoOffice.")}</span>
              : ptProblem === "payment_type_internal"
              ? <span className="cr">{L("Сырттан қабылданбайды: «Проведение оплаты» — «Только внешний» болуы керек.", "Не принимает внешние платежи: нужно «Проведение оплаты» — «Только внешний».")}</span>
              : L("«Medeo» түрін таңдаңыз — клиент Medeo-да төлеп, чегін алған.", "Выберите «Medeo» — гость оплатил в Medeo и получил чек.")}>
            <select value={pt} onChange={(e) => setPt(e.target.value)}><option value="">—</option>{(cat?.paymentTypes ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}{p.problem ? " ⚠" : ""}</option>)}</select>
          </Field>
          <Field label={L("Мәзір (тағам тізімі үшін)", "Меню (для списка блюд)")}><select value={menu} onChange={(e) => setMenu(e.target.value)}><option value="">—</option>{(cat?.menus ?? []).map((m) => <option key={String(m.id)} value={String(m.id)}>{m.name}</option>)}</select></Field>
        </div>
      </Card>
      <Card title={L("3-қадам: филиал → касса", "Шаг 3: филиал → касса")}>
        {s.branches.map((b) => (
          <div key={b.id} className="row t-s" style={{ gap: 8 }}><span className="grow">{b.address}</span>
            <select value={tg[b.id] ?? ""} onChange={(e) => setTg({ ...tg, [b.id]: e.target.value })} aria-label={b.address}><option value="">{L("Жіберілмейді", "Не отправлять")}</option>{(cat?.terminalGroups ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}{t.address ? ` · ${t.address}` : ""}</option>)}</select>
          </div>))}
      </Card>
      <Card title={L("4-қадам: ұсыныс → iiko тағамы", "Шаг 4: предложение → блюдо iiko")}>
        {!menu && <div className="t-s c3">{L("Тағамдар көрінуі үшін жоғарыда мәзірді таңдаңыз.", "Чтобы увидеть блюда, выберите меню выше.")}</div>}
        {s.offers.map((o) => (
          <div key={o.id} className="row t-s" style={{ gap: 8 }}><span className="grow">{o.title}{o.status !== "active" && <span className="c3"> · {offerStatusText(o.status, L)}</span>}</span>
            <select value={prod[o.id] ?? ""} onChange={(e) => setProd({ ...prod, [o.id]: e.target.value })} aria-label={o.title}>
              <option value="">—</option>
              {prod[o.id] && !products.some((p) => p.v === prod[o.id]) && <option value={prod[o.id]}>{L("Бұрын таңдалған", "Выбрано ранее")}</option>}
              {products.map((p) => <option key={p.v} value={p.v}>{p.t}</option>)}
            </select>
          </div>))}
      </Card>
      <Card>
        <div className="row"><span className="grow t-strong t-s">{L("Тапсырыстарды кассаға жіберу", "Отправлять заказы в кассу")}</span><Toggle on={enabled} onChange={setEnabled} label="iiko" /></div>
        {missing > 0 && <div className="banner t-s">{L(`${missing} орын байланыстырылмаған: олардың тапсырысы кассаға түспейді, бірақ Medeo панелінде бұрынғыдай көрінеді.`, `Не связано: ${missing}. Их заказы не попадут в кассу, но будут видны в панели Medeo, как раньше.`)}</div>}
        <div className="row wrap">
          <button className="btn primary" disabled={busy || !org || (enabled && (!pt || Boolean(ptProblem)))} onClick={save}>{L("Сақтау", "Сохранить")}</button>
          <button className="btn danger s" style={{ marginLeft: "auto" }} disabled={busy} onClick={() => { if (confirm(L("iiko байланысын ажырату? Кілт өшіріледі.", "Отключить iiko? Ключ будет удалён."))) void run(async () => { await V.iikoDisconnect(vid); await reload(); }, L("Ажыратылды", "Отключено")); }}><Unplug size={14} />{L("Ажырату", "Отключить")}</button>
        </div>
      </Card>
      <Card title={L("Соңғы жіберілгендер", "Последние отправки")} extra={s.queue.some((x) => x.status === "error") && <button className="btn secondary s" disabled={busy} onClick={() => run(async () => { await V.iikoRetry(vid); await reload(); }, L("Қайта жіберілді", "Отправлено повторно"))}><RefreshCw size={14} />{L("Қателерді қайталау", "Повторить ошибки")}</button>}>
        {s.queue.length ? s.queue.map((x, i) => (
          <div key={i} className="row t-s" style={{ gap: 8 }}>
            <span className="c3" style={{ width: 120 }}>{when(x.createdAt)}</span>
            <span className="grow">{x.kind === "order" ? L("Тапсырыс", "Заказ") : L("QR-мен алу", "Получение по QR")}{x.lastError && <span className="c3"> · {x.lastError}</span>}</span>
            <Chip tone={x.status === "created" ? "green" : x.status === "error" ? "red" : x.status === "queued" || x.status === "sent" ? "amber" : undefined}>{statusText(x)}{x.iikoStatus ? ` · ${iikoText(x.iikoStatus)}` : ""}</Chip>
          </div>)) : <div className="t-s c3">{L("Әзірге ештеңе жіберілмеді.", "Пока ничего не отправлялось.")}</div>}
      </Card>
    </div>
  );
}
