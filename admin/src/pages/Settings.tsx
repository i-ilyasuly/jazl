// Баптаулар (Figma 17): бизнес-ережелер және техникалық жұмыстар (PIN-мен), Басқару хабарландырулары, көрініс, PIN ауыстыру.
import { useEffect, useState } from "react";
import { Lock, Wrench } from "lucide-react";
import { useL, setLang, useLang } from "../i18n";
import { setTheme, useTheme } from "../theme";
import { Adm, type Prefs, type Settings as S } from "../adm";
import { useData } from "../data";
import { Card, Chip, Field, Load, PageHead, PinConfirm, Seg, Skeleton, Toggle, useAction, useToast } from "../ui";

type Change = { key: string; value: boolean | number | string; title: string };
export default function Settings() {
  const L = useL(); const toast = useToast();
  const q = useData("settings", Adm.settings);
  const [ch, setCh] = useState<Change | null>(null);
  const [text, setText] = useState("");
  useEffect(() => { if (q.data) setText(q.data.settings.maintenanceText); }, [q.data]);
  const opts = (k: keyof S & string, vals: number[], unit: string, title: string, sub: string) => q.data && (
    <div className="setting"><div className="grow"><div className="t-s t-strong">{title}</div><div className="t-cap c3">{sub}</div></div>
      <div className="input" style={{ minHeight: 34 }}><select value={String(q.data.settings[k])} onChange={(e) => setCh({ key: k, value: Number(e.target.value), title })} aria-label={title}>{vals.map((v) => <option key={v} value={v}>{v} {unit}</option>)}</select></div></div>
  );
  return (
    <>
      <PageHead title={L("Баптаулар", "Настройки")} sub={L("Ережелерді өзгерту PIN-мен расталады және журналға жазылады.", "Изменение правил подтверждается PIN и пишется в журнал.")} />
      <div className="grid side-r-wide">
        <div className="col" style={{ gap: 20 }}>
          <Load q={q} skeleton={<Card><Skeleton rows={5} /></Card>}>{(d) => (
            <>
              <Card title={<span className="row" style={{ gap: 8 }}><Wrench size={16} />{L("Техникалық жұмыстар", "Технические работы")}</span>} extra={d.settings.maintenance ? <Chip tone="red" dot>{L("қосулы", "включены")}</Chip> : <Chip tone="green" dot>{L("өшірулі", "выключены")}</Chip>}>
                <div className="t-s c2">{L("Қосылса, клиент пен мекеме API-і «техникалық жұмыс» қайтарады. Басқару жұмыс істей береді.", "Если включить, API клиентов и заведений вернёт «тех. работы». Управление продолжит работать.")}</div>
                <Field label={L("Клиенттер көретін мәтін", "Текст для пользователей")}><textarea rows={2} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} /></Field>
                <div className="row wrap">
                  <button className="btn secondary s" disabled={text.trim() === d.settings.maintenanceText || text.trim().length < 5} onClick={() => setCh({ key: "maintenanceText", value: text.trim(), title: L("Мәтінді сақтау", "Сохранить текст") })}>{L("Мәтінді сақтау", "Сохранить текст")}</button>
                  <button className={`btn s ${d.settings.maintenance ? "primary" : "danger"}`} onClick={() => setCh({ key: "maintenance", value: !d.settings.maintenance, title: d.settings.maintenance ? L("Техникалық жұмысты аяқтау", "Завершить тех. работы") : L("Техникалық жұмысты бастау", "Начать тех. работы") })}>{d.settings.maintenance ? L("Аяқтау", "Завершить") : L("Бастау", "Начать")}</button>
                </div>
              </Card>
              <Card pad={false} title={L("Бизнес-ережелер", "Бизнес-правила")} extra={<span className="row t-cap c3" style={{ gap: 4 }}><Lock size={12} />PIN</span>}>
                <div className="setting"><div className="grow"><div className="t-s t-strong">{L("Ұсыныс модерациясы", "Модерация предложений")}</div><div className="t-cap c3">{L("Жаңа ұсыныс Medeo тексеруінен өтеді", "Новые предложения проходят проверку Medeo")}</div></div><Toggle on={d.settings.moderation} onChange={(v) => setCh({ key: "moderation", value: v, title: L("Модерация", "Модерация") })} label={L("Модерация", "Модерация")} /></div>
                {opts("graceDays", [1, 2, 3, 5, 7, 10, 14], L("күн", "дн."), L("Күту кезеңі", "Льготный срок"), L("Мерзімі өткен пакетті қолдануға болатын күн", "Сколько дней можно пользоваться истёкшим пакетом"))}
                {opts("complaintHours", [12, 24, 48, 72], L("сағ", "ч"), L("Шағымға жауап мерзімі", "Срок ответа на жалобу"), L("Мекеме осы уақытта жауап беруі керек", "За это время должно ответить заведение"))}
                {opts("maxDiscount", [20, 30, 40, 50], "%", L("Ең үлкен жеңілдік", "Максимальная скидка"), L("Тым арзан пакет мекемеге зиян", "Слишком дешёвый пакет вредит заведению"))}
                {opts("refusedPauseAt", [3, 5, 7, 10], L("клиент", "клиент."), L("«Қабылдамады» → автоматты тоқтату", "«Отказали» → авто-пауза"), L("30 күнде осынша түрлі клиенттен шағым түссе", "Если за 30 дней жалобы от стольких клиентов"))}
                <div className="setting"><div className="grow"><div className="t-s t-strong">{L("Негізгі комиссия", "Базовая комиссия")}</div><div className="t-cap c3">{L("Сервер баптауы · өзгерту — тек сіздің шешіміңізбен, деплой арқылы", "Настройка сервера · меняется только по вашему решению")}</div></div><b>{d.feePct}%</b></div>
                <div className="setting"><div className="grow"><div className="t-s t-strong">{L("Төлем режимі", "Режим оплат")}</div></div><Chip tone={d.paymentsMode === "live" ? "green" : "amber"}>{d.paymentsMode}</Chip></div>
              </Card>
            </>
          )}</Load>
        </div>
        <div className="col" style={{ gap: 20 }}>
          <PrefsCard />
          <Appearance />
        </div>
      </div>
      {ch && <PinConfirm title={ch.title} danger={ch.key === "maintenance" && ch.value === true} text={ch.key === "maintenance" && ch.value === true ? L("Клиенттер мен мекемелер қосымшаны уақытша пайдалана алмайды.", "Клиенты и заведения временно не смогут пользоваться приложением.") : L("Өзгеріс бірден күшіне енеді.", "Изменение вступит в силу сразу.")} onClose={() => setCh(null)}
        onConfirm={async (pin) => { await Adm.setSetting(ch.key, ch.value, pin); toast(L("Сақталды", "Сохранено")); setCh(null); await q.reload(); }} />}
    </>
  );
}

function PrefsCard() {
  const L = useL();
  const q = useData("prefs", Adm.prefs);
  const { run } = useAction();
  const [p, setP] = useState<Prefs | null>(null);
  useEffect(() => { if (q.data) setP(q.data); }, [q.data]);
  const set = (k: keyof Prefs, v: boolean) => { if (!p) return; const n = { ...p, [k]: v }; setP(n); void run(() => Adm.savePrefs(n)).then((r) => { if (r === undefined) setP(p); else q.set(n); }); };
  const items: [keyof Prefs, string, string][] = [
    ["complaint", L("Жаңа шағым", "Новая жалоба"), L("шұғыл", "срочно")], ["payFail", L("Төлем сәтсіз", "Ошибка оплаты"), L("шұғыл", "срочно")], ["pos", L("Касса/фискал мәселесі", "Проблема кассы/фискала"), L("шұғыл", "срочно")], ["priceDrop", L("Бағаның күрт түсуі", "Резкое снижение цены"), L("шұғыл", "срочно")],
    ["application", L("Жаңа өтінім", "Новая заявка"), ""], ["moderation", L("Модерация кезегі", "Очередь модерации"), ""], ["daily", L("Күнделікті қорытынды", "Ежедневная сводка"), ""], ["weekly", L("Апталық есеп", "Еженедельный отчёт"), ""],
    ["quiet", L("Түнде тыныштық (23:00–08:00)", "Тихие часы (23:00–08:00)"), L("шұғылынан басқасы", "кроме срочных")],
  ];
  return (
    <Card pad={false} title={L("Хабарландырулар", "Уведомления")} extra={<span className="t-cap c3">Telegram</span>}>
      {p ? items.map(([k, t, sub]) => <div key={k} className="setting"><div className="grow"><div className="t-s t-strong">{t}</div>{sub && <div className="t-cap c3">{sub}</div>}</div><Toggle on={!!p[k]} onChange={(v) => set(k, v)} label={t} /></div>) : <Load q={q} skeleton={<Skeleton rows={4} />}>{() => null}</Load>}
    </Card>
  );
}

function Appearance() {
  const L = useL(); const lang = useLang(); const theme = useTheme();
  return (
    <Card title={L("Көрініс", "Внешний вид")}>
      <div className="row"><span className="grow t-s">{L("Тіл", "Язык")}</span><Seg value={lang} onChange={setLang} items={[["kk", "Қазақша"], ["ru", "Русский"]]} /></div>
      <div className="row"><span className="grow t-s">{L("Тақырып", "Тема")}</span><Seg value={theme} onChange={setTheme} items={[["light", L("Күндіз", "День")], ["dark", L("Түн", "Ночь")]]} /></div>
    </Card>
  );
}
