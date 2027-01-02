// Ұсыныс құру / өңдеу (Figma 21 «Ұсыныс»): екі тілде атау мен сипаттама, көлемдер мен бағалар, ережелер, суреттер.
// Жарияланған ұсыныстың бағасын тек иесі «Бағаны өзгерту» арқылы өзгертеді (сервер ережесі) — көлемдер сол кезде құлыпталады.
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ImagePlus, Pencil, Plus, Trash2, X } from "lucide-react";
import { ApiError, errCode } from "../lib/api";
import { errText, useL } from "../lib/i18n";
import { Bars, Card, ErrorState, Field, Modal, PageHead, PageSkeleton, Seg, Toggle, useAction, useToast } from "../components/ui";
import { money, num, useCurrent, useData, V, type Choice, type OfferFull, type OfferRules } from "../lib/venue";
import { CATEGORIES } from "../lib/categories";
import { offerChip } from "./Offers";

const MIN_UNITS = 3;
const MAX_PHOTOS = 6; // Патша, 2026-12-06: 1–6 сурет; карточкада тек біріншісі, ұсыныс бетінде бәрі
type Size = { units: number; price: number };
interface ChoiceForm { key: string; title: string; titleRu: string; titleEn: string; items: string; itemsRu: string; itemsEn: string }
interface Form {
  title: string; titleRu: string; titleEn: string; about: string; aboutRu: string; composition: string; compositionRu: string; packName: string; packNameRu: string;
  bonus: string; bonusRu: string; perk: string; perkRu: string;
  /** Ағылшынша мәтіндер (42-құжат): бәрі міндетті емес */
  aboutEn: string; compositionEn: string; packNameEn: string; bonusEn: string; perkEn: string;
  /** Пакетке кірмейтіні (Патша, 2026-12-28): әр жолы бөлек, клиентте ✕ белгісімен */
  excludes: string; excludesRu: string; excludesEn: string;
  keywords: string; regularUnitPrice: number; validDays: number; sizes: Size[]; photos: string[]; rules: OfferRules;
  /** Шаштараз: қызмет қанша минут алады (0 — жазылмаған, 30 деп саналады) */
  minutes: number;
  category: string;
  /** Тағам мен кофе: порция көлемі (бос — жазылмаған) */
  portion: string; portionUnit: string;
  choices: ChoiceForm[];
}
const empty: Form = { title: "", titleRu: "", titleEn: "", about: "", aboutRu: "", composition: "", compositionRu: "", packName: "", packNameRu: "", bonus: "", bonusRu: "", perk: "", perkRu: "",
  aboutEn: "", compositionEn: "", packNameEn: "", bonusEn: "", perkEn: "", excludes: "", excludesRu: "", excludesEn: "", keywords: "",
  minutes: 0, category: "", portion: "", portionUnit: "g", choices: [], regularUnitPrice: 0, validDays: 30, sizes: [{ units: 10, price: 0 }], photos: [], rules: { carry: true, extend: true, preorder: true, branches: null, monthlyLimit: null, perUserLimit: null, saleUntil: null } };
/** Ескі сид-деректерде сипаттама мәтін емес, бөліктер тізімі болуы мүмкін ([«мәтін», {g: «қалың»}]) — қарапайым мәтінге айналдырамыз */
const plain = (v: unknown): string => (typeof v === "string" ? v : Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : x && typeof x === "object" ? Object.values(x).join("") : "")).join("") : "");
const UNITS: [string, string, string][] = [["g", "г", "г"], ["kg", "кг", "кг"], ["ml", "мл", "мл"], ["l", "л", "л"], ["cm", "см", "см"], ["pcs", "дана", "шт."]];
const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const toChoices = (l: Choice[] | null | undefined): ChoiceForm[] => (l ?? []).map((c) => ({ key: c.key, title: c.title, titleRu: c.titleRu ?? "", titleEn: c.titleEn ?? "", items: c.items.join(", "), itemsRu: (c.itemsRu ?? []).join(", "), itemsEn: (c.itemsEn ?? []).join(", ") }));
const fromChoices = (l: ChoiceForm[]): Choice[] => l.filter((c) => c.title.trim() || c.items.trim()).map((c) => ({ key: c.key, title: c.title.trim(), titleRu: c.titleRu.trim() || null, titleEn: c.titleEn.trim() || null,
  items: list(c.items), itemsRu: list(c.itemsRu).length ? list(c.itemsRu) : null, itemsEn: list(c.itemsEn).length ? list(c.itemsEn) : null }));
/** Таңдау тобының қатесі (серверде де тексеріледі): кемінде 2, көбі 8 нұсқа, қайталанбайды, аудармаларының саны тең */
const choiceProblem = (c: Choice): "title" | "count" | "long" | "same" | "ru" | "en" | null => !c.title ? "title" : c.items.length < 2 || c.items.length > 8 ? "count" : [...c.items, ...(c.itemsRu ?? []), ...(c.itemsEn ?? [])].some((x) => x.length > 40) ? "long" : new Set(c.items).size !== c.items.length ? "same"
  : c.itemsRu && c.itemsRu.length !== c.items.length ? "ru" : c.itemsEn && c.itemsEn.length !== c.items.length ? "en" : null;
const fromOffer = (o: OfferFull): Form => ({ title: o.title, titleRu: o.titleRu ?? "", titleEn: o.titleEn ?? "", about: plain(o.about).slice(0, 500), aboutRu: plain(o.aboutRu).slice(0, 500), composition: o.composition, compositionRu: o.compositionRu, packName: o.packName, packNameRu: o.packNameRu,
  bonus: o.bonus, bonusRu: o.bonusRu, perk: o.perk, perkRu: o.perkRu,
  aboutEn: plain(o.aboutEn).slice(0, 500), compositionEn: o.compositionEn ?? "", packNameEn: o.packNameEn ?? "", bonusEn: o.bonusEn ?? "", perkEn: o.perkEn ?? "",
  excludes: o.excludes ?? "", excludesRu: o.excludesRu ?? "", excludesEn: o.excludesEn ?? "",
  category: o.category ?? "", portion: o.portion && o.portion.unit !== "min" ? String(o.portion.value).replace(".", ",") : "", portionUnit: o.portion && o.portion.unit !== "min" ? o.portion.unit : "g", choices: toChoices(o.choices),
  minutes: o.portion?.unit === "min" ? o.portion.value : 0, keywords: o.keywords.join(", "), regularUnitPrice: o.regularUnitPrice, validDays: o.validDays,
  sizes: o.sizes.map((s) => ({ units: s.units, price: s.price })), photos: o.photos ?? [], rules: { carry: true, extend: true, preorder: true, branches: null, ...(o.rules as Partial<OfferRules>) } }); // сервер әдепкісі: жоқ ереже — қосулы

const portionOf = (f: Form) => { const v = Number(f.portion.replace(",", ".")); return v > 0 && v <= 100_000 ? { value: v, unit: f.portionUnit } : null; };

/** Панель серверден бұрын жаңаруы мүмкін: ескі сервер таныс емес өрісті қабылдамай, бүкіл ұсынысты сақтатпай қояды. Сондықтан бос болса және сервер бұл өрісті бермесе — жібермейміз */
export function excludesBody(f: { excludes: string; excludesRu: string; excludesEn: string }, offer?: { excludes?: string }) {
  const v = { excludes: f.excludes.trim(), excludesRu: f.excludesRu.trim(), excludesEn: f.excludesEn.trim() };
  return v.excludes || v.excludesRu || v.excludesEn || offer?.excludes !== undefined ? v : {};
}

export function discountPct(price: number, total: number): number {
  return total > 0 ? Math.floor(((total - price) * 100) / total) : 0;
}

export default function OfferEdit() {
  const { id } = useParams();
  const vid = useCurrent()!.venue.id;
  const q = useData(id ? `offer:${vid}:${id}` : null, () => V.offer(vid, id!));
  if (!id) return <Editor vid={vid} />;
  if (q.error) return <div className="card"><ErrorState error={q.error} retry={q.reload} /></div>;
  if (!q.data) return <PageSkeleton />;
  return <Editor key={q.data.id} vid={vid} offer={q.data} reload={q.reload} />;
}

function Editor({ vid, offer, reload }: { vid: string; offer?: OfferFull; reload?: () => Promise<void> }) {
  const L = useL(); const nav = useNavigate(); const toast = useToast();
  const cur = useCurrent()!;
  const feat = useData("features", V.features).data;
  const canExtend = !!(feat?.extendFree || feat?.extendPaid);
  const [f, setF] = useState<Form>(() => (offer ? fromOffer(offer) : empty));
  const [err, setErr] = useState<string | null>(null);
  const [price, setPrice] = useState<Size | null>(null);
  const [del, setDel] = useState(false);
  const { busy, run } = useAction();
  const hair = cur.venue.kind === "hair";
  const draft = !offer || offer.status === "draft";
  const lockSizes = !draft;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const rule = <K extends keyof OfferRules>(k: K, v: OfferRules[K]) => setF((x) => ({ ...x, rules: { ...x.rules, [k]: v } }));
  useEffect(() => { document.title = (offer ? offer.title : L("Жаңа ұсыныс", "Новое предложение")) + " · Medeo Бизнес"; }, [offer, L]);

  const disc = (s: Size) => discountPct(s.price, s.units * f.regularUnitPrice);
  const problems = useMemo(() => {
    const p: string[] = [];
    if (f.title.trim().length < 2) p.push(L("Атауын жазыңыз", "Укажите название"));
    if (f.title.trim().length > 32 || f.titleRu.trim().length > 32 || f.titleEn.trim().length > 32) p.push(errText("title_long"));
    if (f.rules.branches && f.rules.branches.length === 0) p.push(errText("branch_required"));
    if (!f.regularUnitPrice) p.push(L("Бір бірліктің әдеттегі бағасын жазыңыз", "Укажите обычную цену за единицу"));
    if (f.sizes.some((s) => s.units < MIN_UNITS || s.price < 100)) p.push(L(`Әр көлем кемінде ${MIN_UNITS} бірлік, бағасы кемінде 100 ₸`, `Каждый объём — от ${MIN_UNITS} ед., цена от 100 ₸`));
    if (f.validDays < 7 || f.validDays > 365) p.push(L("Жарамдылық мерзімі 7–365 күн болуы керек", "Срок действия должен быть 7–365 дней"));
    if (draft && f.regularUnitPrice && f.sizes.some((s) => s.units > 0 && s.price > Math.floor(s.units * f.regularUnitPrice * 0.9))) p.push(errText("low_discount"));
    const bad = fromChoices(f.choices).map(choiceProblem).find(Boolean);
    if (bad) p.push({ title: L("Таңдау тобының атауын жазыңыз", "Укажите название группы выбора"), count: L("Әр таңдауда 2–8 нұсқа болуы керек (үтірмен)", "В каждом выборе должно быть 2–8 вариантов (через запятую)"), long: L("Таңдаудың әр нұсқасы 40 таңбадан аспасын", "Каждый вариант выбора — не длиннее 40 символов"), same: L("Таңдау нұсқалары қайталанбасын", "Варианты выбора не должны повторяться"),
      ru: L("Таңдаудың орысша нұсқаларының саны қазақшасымен тең болсын", "Число вариантов на русском должно совпадать с казахскими"), en: L("Таңдаудың ағылшынша нұсқаларының саны қазақшасымен тең болсын", "Число вариантов на английском должно совпадать с казахскими") }[bad]);
    return p;
  }, [f, draft, L]); // eslint-disable-line react-hooks/exhaustive-deps

  const body = (publish: boolean) => ({
    title: f.title.trim(), ...(f.titleRu.trim() ? { titleRu: f.titleRu.trim() } : {}), titleEn: f.titleEn.trim(), about: f.about, ...(f.aboutRu ? { aboutRu: f.aboutRu } : {}),
    composition: f.composition, compositionRu: f.compositionRu, packName: f.packName, packNameRu: f.packNameRu, bonus: f.bonus, bonusRu: f.bonusRu, perk: f.perk, perkRu: f.perkRu,
    aboutEn: f.aboutEn, compositionEn: f.compositionEn.trim(), packNameEn: f.packNameEn.trim(), bonusEn: f.bonusEn.trim(), perkEn: f.perkEn.trim(),
    ...excludesBody(f, offer),
    keywords: f.keywords.split(",").map((k) => k.trim()).filter((k) => k.length >= 2 && k.length <= 24).slice(0, 8),
    category: f.category, choices: fromChoices(f.choices), ...(hair ? {} : portionOf(f) || offer?.portion ? { portion: portionOf(f) } : {}),
    sizes: f.sizes, regularUnitPrice: f.regularUnitPrice, validDays: f.validDays, photos: f.photos, publish, ...(hair && (f.minutes || offer?.portion?.unit === "min") ? { portion: f.minutes ? { value: Math.min(480, Math.max(5, f.minutes)), unit: "min" } : null } : {}),
    rules: { ...f.rules, monthlyLimit: f.rules.monthlyLimit || null, perUserLimit: f.rules.perUserLimit || null, saleUntil: f.rules.saleUntil || null },
  });
  const save = async (publish: boolean) => {
    setErr(null);
    try {
      if (offer) { const r = await V.updateOffer(vid, offer.id, body(publish)); toast(publish && r.status === "review" ? L("Тексеруге жіберілді", "Отправлено на проверку") : publish && r.status === "active" ? L("Жарияланды", "Опубликовано") : L("Сақталды", "Сохранено")); await reload?.(); }
      else { const r = await V.createOffer(vid, body(publish)); toast(r.status === "review" ? L("Тексеруге жіберілді", "Отправлено на проверку") : r.status === "active" ? L("Жарияланды", "Опубликовано") : L("Жоба сақталды", "Черновик сохранён")); nav(`/offers/${r.id}`, { replace: true }); }
    } catch (e) { setErr(errText(errCode(e))); }
  };
  // Сурет: 1–6, біріншісі — карточкадағы мұқаба. Жүктемес бұрын мекеме белгілерді растайды; сервер ережелер бойынша тексереді.
  const [own, setOwn] = useState(false);
  const [consent, setConsent] = useState(false);
  const [notes, setNotes] = useState<{ code: string; text: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const upload = async (file: File) => {
    if (!own) { setNotes([{ code: "declare_needed", text: L("Алдымен «Сурет менікі, шындыққа сай» белгісін қойыңыз.", "Сначала отметьте «Фото моё и соответствует действительности».") }]); return; }
    if (hair && !consent) { setNotes([{ code: "consent_needed", text: L("Шаштараз суретінде адам болса, оның келісімін растаңыз.", "Для барбершопа подтвердите согласие человека на фото.") }]); return; }
    setNotes([]); setUploading(true);
    try {
      const r = await V.offerPhoto(vid, file, { consent, cover: true, title: f.title.trim() || undefined, category: f.category || undefined });
      set("photos", [...f.photos, r.url].slice(0, MAX_PHOTOS));
      const list = r.warnings.map((w) => ({ code: w.code, text: L(w.kk, w.ru) }));
      if (r.status === "review" && !list.length) list.push({ code: "checking", text: L("Сурет тексеріліп жатыр. Нәтижесін жақында хабарлаймыз.", "Фото на проверке. Скоро сообщим результат.") });
      setNotes(list);
    } catch (e) {
      // Сервер себебін екі тілде қайтарады (мысалы, «Сурет тым кішкентай…»); болмаса — жалпы қате
      const m = e instanceof ApiError ? (e.body.message as { kk: string; ru: string } | undefined) : undefined;
      setNotes([{ code: errCode(e), text: m ? L(m.kk, m.ru) : errText(errCode(e)) }]);
    } finally { setUploading(false); }
  };
  const reviewText = typeof offer?.reviewNote === "string" ? offer.reviewNote : offer?.reviewNote?.text ?? "";

  return (
    <>
      <Link to="/offers" className="btn ghost s" style={{ alignSelf: "flex-start", marginLeft: -8 }}><ArrowLeft size={14} />{L("Ұсыныстар", "Предложения")}</Link>
      <PageHead title={offer ? offer.title : L("Жаңа ұсыныс", "Новое предложение")} sub={offer ? offerChip(offer.status, L) : L("Клиент екі тілде көреді — орысшасын да толтырыңыз.", "Клиент видит на двух языках — заполните и русскую версию.")}>
        {offer && offer.status !== "ended" && <button className="btn danger" onClick={() => setDel(true)}><Trash2 size={16} />{draft ? L("Өшіру", "Удалить") : L("Аяқтау", "Завершить")}</button>}
        {offer && (offer.status === "active" || (offer.status === "paused" && !offer.stoppedByAdmin)) && <button className="btn secondary" disabled={busy} onClick={() => run(async () => { await V.offerStatus(vid, offer.id, offer.status === "active" ? "paused" : "active"); await reload?.(); })}>{offer.status === "active" ? L("Тоқтату", "Пауза") : L("Қосу", "Включить")}</button>}
        {draft && <button className="btn secondary" disabled={busy || f.title.trim().length < 2} onClick={() => run(() => save(false))}>{L("Жобаны сақтау", "Сохранить черновик")}</button>}
        <button className="btn primary" disabled={busy || problems.length > 0} onClick={() => run(() => save(draft))}>{draft ? L("Жариялау", "Опубликовать") : L("Сақтау", "Сохранить")}</button>
      </PageHead>
      {offer?.stoppedByAdmin && <div className="banner red t-s"><b>{L("Medeo модерациясы тоқтатты:", "Остановлено модерацией Medeo:")}</b> {reviewText || L("Қайта қосу үшін қолдау қызметіне жазыңыз.", "Чтобы возобновить, напишите в поддержку.")}</div>}
      {!offer?.stoppedByAdmin && reviewText && <div className="banner amber t-s"><b>{L("Модератор ескертпесі:", "Замечание модератора:")}</b> {reviewText}</div>}
      {err && <div className="banner red t-s" role="alert">{err}</div>}

      <div className="grid side-r-wide">
        <div className="col" style={{ gap: 20 }}>
          <Card title={L("Атауы және сипаттамасы", "Название и описание")}>
            <div className="grid g2" style={{ gap: 12 }}>
              <Field label={L("Атауы (қазақша)", "Название (каз.)")} hint={`${f.title.length}/32`}><input value={f.title} maxLength={60} onChange={(e) => set("title", e.target.value)} placeholder={L("Капучино", "Капучино")} /></Field>
              <Field label={L("Атауы (орысша)", "Название (рус.)")} hint={`${f.titleRu.length}/32`}><input value={f.titleRu} maxLength={60} onChange={(e) => set("titleRu", e.target.value)} /></Field>
              {/* 42-құжат: ағылшын тілді клиентке көрінеді; бос болса — орысшасы, ол да жоқ болса — қазақшасы */}
              <div style={{ gridColumn: "1 / -1" }}><Field label={L("Ағылшынша атауы (міндетті емес)", "Название на английском (необязательно)")} hint={L(`${f.titleEn.length}/32 · бос болса, ағылшын тілді клиентке орысша атауы көрінеді`, `${f.titleEn.length}/32 · если пусто, англоязычный клиент увидит название на русском`)}><input value={f.titleEn} maxLength={60} lang="en" onChange={(e) => set("titleEn", e.target.value)} placeholder="Cappuccino" /></Field></div>
              <Field label={L("Пакет атауы (міндетті емес)", "Название пакета (необязательно)")}><input value={f.packName} maxLength={40} onChange={(e) => set("packName", e.target.value)} placeholder={L("Таңғы кофе абонементі", "Абонемент на утренний кофе")} /></Field>
              <Field label={L("Пакет атауы (орысша)", "Название пакета (рус.)")}><input value={f.packNameRu} maxLength={40} onChange={(e) => set("packNameRu", e.target.value)} /></Field>
              <Field label={L("Сипаттама (қазақша)", "Описание (каз.)")}><textarea rows={3} maxLength={500} value={f.about} onChange={(e) => set("about", e.target.value)} /></Field>
              <Field label={L("Сипаттама (орысша)", "Описание (рус.)")}><textarea rows={3} maxLength={500} value={f.aboutRu} onChange={(e) => set("aboutRu", e.target.value)} /></Field>
              <Field label={L("Не кіреді (қазақша)", "Что входит (каз.)")} hint={L("Әр жолға бір нәрсе. Клиентте ✓ белгісімен көрінеді.", "По одному в строке. Клиент увидит со знаком ✓.")}><textarea rows={3} maxLength={300} value={f.composition} onChange={(e) => set("composition", e.target.value)} placeholder={"Тауық еті, лаваш, көкөніс\nҮй соусы"} /></Field>
              <Field label={L("Не кіреді (орысша)", "Что входит (рус.)")}><textarea rows={3} maxLength={300} value={f.compositionRu} onChange={(e) => set("compositionRu", e.target.value)} placeholder={"Курица, лаваш, овощи\nДомашний соус"} /></Field>
              <Field label={L("Не кірмейді (қазақша)", "Что не входит (каз.)")} hint={L("Міндетті емес. Клиентте ✕ белгісімен көрінеді.", "Необязательно. Клиент увидит со знаком ✕.")}><textarea rows={2} maxLength={200} value={f.excludes} onChange={(e) => set("excludes", e.target.value)} placeholder="Сусын кірмейді" /></Field>
              <Field label={L("Не кірмейді (орысша)", "Что не входит (рус.)")}><textarea rows={2} maxLength={200} value={f.excludesRu} onChange={(e) => set("excludesRu", e.target.value)} placeholder="Напиток не входит" /></Field>
            </div>
            <div className="grid g2" style={{ gap: 12 }}>
              <CategoryField vid={vid} kind={cur.venue.kind} f={f} set={(v) => set("category", v)} />
              {!hair && <Field label={L("Порция (міндетті емес)", "Порция (необязательно)")} hint={L("Мысалы: 350 г, 0,4 л", "Например: 350 г, 0,4 л")}>
                <input inputMode="decimal" maxLength={7} value={f.portion} onChange={(e) => set("portion", e.target.value.replace(/[^\d.,]/g, ""))} aria-label={L("Порция көлемі", "Размер порции")} />
                <select value={f.portionUnit} onChange={(e) => set("portionUnit", e.target.value)} aria-label={L("Өлшемі", "Единица")} style={{ flex: "none", width: 72 }}>{UNITS.map(([k, kk, ru]) => <option key={k} value={k}>{L(kk, ru)}</option>)}</select>
              </Field>}
            </div>
            <Field label={L("Іздеу сөздері (үтірмен, 8-ге дейін)", "Ключевые слова (через запятую, до 8)")}><input value={f.keywords} onChange={(e) => set("keywords", e.target.value)} placeholder={L("кофе, латте, таңғы ас", "кофе, латте, завтрак")} /></Field>
          </Card>

          {/* 42-құжат (Патша, 2026-12-24): ағылшынша режимде клиент осы мәтінді көреді; бос болса — орысшасын, ол да жоқ болса — қазақшасын */}
          <Card title={L("Ағылшынша мәтіндер (міндетті емес)", "Тексты на английском (необязательно)")}>
            <div className="hint">{L("Бос қалса, ағылшын тілді клиент орысша мәтінді көреді.", "Если пусто, англоязычный клиент увидит текст на русском.")}</div>
            <div className="grid g2" style={{ gap: 12 }}>
              <Field label={L("Пакет атауы (ағылшынша)", "Название пакета (англ.)")}><input lang="en" value={f.packNameEn} maxLength={40} onChange={(e) => set("packNameEn", e.target.value)} placeholder="Morning coffee pack" /></Field>
              <Field label={L("Не кіреді (ағылшынша)", "Что входит (англ.)")}><textarea lang="en" rows={2} maxLength={300} value={f.compositionEn} onChange={(e) => set("compositionEn", e.target.value)} placeholder="Lavash, chicken, vegetables" /></Field>
              <Field label={L("Не кірмейді (ағылшынша)", "Что не входит (англ.)")}><textarea lang="en" rows={2} maxLength={200} value={f.excludesEn} onChange={(e) => set("excludesEn", e.target.value)} placeholder="Drink not included" /></Field>
              <div style={{ gridColumn: "1 / -1" }}><Field label={L("Сипаттама (ағылшынша)", "Описание (англ.)")}><textarea lang="en" rows={3} maxLength={500} value={f.aboutEn} onChange={(e) => set("aboutEn", e.target.value)} /></Field></div>
              <Field label={L("Сыйлық (ағылшынша)", "Подарок (англ.)")}><input lang="en" maxLength={80} value={f.bonusEn} onChange={(e) => set("bonusEn", e.target.value)} placeholder="Cookie with every 5th coffee" /></Field>
              <Field label={L("Артықшылық (ағылшынша)", "Привилегия (англ.)")}><input lang="en" maxLength={80} value={f.perkEn} onChange={(e) => set("perkEn", e.target.value)} placeholder="20% off desserts" /></Field>
            </div>
          </Card>

          <Card title={L("Көлемдер мен бағалар", "Объёмы и цены")} extra={lockSizes && cur.role === "owner" ? <span className="t-cap c3">{L("Бағаны жолдан өзгертіңіз", "Цену меняйте в строке")}</span> : null}>
            <Field label={L("Бір бірліктің әдеттегі бағасы, ₸", "Обычная цена за единицу, ₸")} hint={L("Пакетсіз алғандағы баға — жеңілдік осыдан есептеледі.", "Цена без пакета — от неё считается скидка.")}>
              <input inputMode="numeric" disabled={lockSizes} value={f.regularUnitPrice || ""} onChange={(e) => set("regularUnitPrice", Number(e.target.value.replace(/\D/g, "")) || 0)} />
            </Field>
            <table className="table" style={{ border: "1px solid var(--border)", borderRadius: 12, overflow: "hidden" }}>
              <thead><tr><th>{L("Бірлік", "Единиц")}</th><th>{L("Пакет бағасы, ₸", "Цена пакета, ₸")}</th><th className="num">{L("Жеңілдік", "Скидка")}</th><th /></tr></thead>
              <tbody>{f.sizes.map((s, i) => (
                <tr key={i}>
                  <td><input className="t-mono" style={{ width: 70, border: 0, background: "none", outline: 0 }} inputMode="numeric" disabled={lockSizes} value={s.units || ""} aria-label={L("Бірлік", "Единиц")} onChange={(e) => set("sizes", f.sizes.map((x, j) => (j === i ? { ...x, units: Number(e.target.value.replace(/\D/g, "")) || 0 } : x)))} /></td>
                  <td><input className="t-mono" style={{ width: 120, border: 0, background: "none", outline: 0 }} inputMode="numeric" disabled={lockSizes} value={s.price || ""} aria-label={L("Бағасы", "Цена")} onChange={(e) => set("sizes", f.sizes.map((x, j) => (j === i ? { ...x, price: Number(e.target.value.replace(/\D/g, "")) || 0 } : x)))} />
                    {f.regularUnitPrice > 0 && <div className="t-cap c3">{L("Пакетсіз", "Без пакета")}: {money(s.units * f.regularUnitPrice)}</div>}</td>
                  <td className={`num ${disc(s) < 10 ? "cr" : "cg"}`}>{s.price ? `${disc(s)}%` : "—"}</td>
                  <td className="num">{lockSizes ? (cur.role === "owner" && <button className="btn ghost s" onClick={() => setPrice(s)} aria-label={L("Бағаны өзгерту", "Изменить цену")}><Pencil size={14} /></button>)
                    : f.sizes.length > 1 && <button className="btn ghost s" onClick={() => set("sizes", f.sizes.filter((_, j) => j !== i))} aria-label={L("Өшіру", "Удалить")}><X size={14} /></button>}</td>
                </tr>
              ))}</tbody>
            </table>
            {!lockSizes && f.sizes.length < 5 && <button className="btn secondary s" style={{ alignSelf: "flex-start" }} onClick={() => set("sizes", [...f.sizes, { units: (f.sizes.at(-1)?.units ?? 5) * 2, price: 0 }])}><Plus size={14} />{L("Көлем қосу", "Добавить объём")}</button>}
            <div className="hint">{L("Жеңілдік кемінде 10%. Тым үлкен жеңілдікке Medeo шек қояды.", "Скидка не меньше 10%. Слишком большую скидку Medeo ограничивает.")}</div>
          </Card>

          <Card title={L("Клиент таңдайтыны (міндетті емес)", "Что выбирает клиент (необязательно)")} extra={<span className="t-cap c3">{f.choices.length}/3</span>}>
            <div className="hint">{L("Мысалы, соус не сусын. Клиент тапсырыс бергенде біреуін таңдайды, кассир тапсырыста көреді.", "Например, соус или напиток. Клиент выбирает один вариант при заказе, кассир видит его в заказе.")}</div>
            {f.choices.map((c, i) => {
              const upC = (p: Partial<ChoiceForm>) => set("choices", f.choices.map((x, j) => (j === i ? { ...x, ...p } : x)));
              return (
                <div key={c.key} className="col" style={{ gap: 12, padding: 14, border: "1px solid var(--border)", borderRadius: 14 }}>
                  <div className="row"><b className="t-s grow">{L(`Таңдау ${i + 1}`, `Выбор ${i + 1}`)}</b><button className="btn ghost s" onClick={() => set("choices", f.choices.filter((_, j) => j !== i))}><X size={14} />{L("Өшіру", "Удалить")}</button></div>
                  <div className="grid g2" style={{ gap: 12 }}>
                    <Field label={L("Атауы (қазақша)", "Название (каз.)")}><input maxLength={30} value={c.title} onChange={(e) => upC({ title: e.target.value })} placeholder="Соус" /></Field>
                    <Field label={L("Атауы (орысша)", "Название (рус.)")}><input maxLength={30} value={c.titleRu} onChange={(e) => upC({ titleRu: e.target.value })} placeholder="Соус" /></Field>
                    <Field label={L("Нұсқалары, үтірмен (қазақша)", "Варианты через запятую (каз.)")} hint={L(`${list(c.items).length} нұсқа · 2–8`, `Вариантов: ${list(c.items).length} · 2–8`)}><input maxLength={330} value={c.items} onChange={(e) => upC({ items: e.target.value })} placeholder="Сырлы, Барбекю, Ащы" /></Field>
                    <Field label={L("Нұсқалары (орысша, сол ретпен)", "Варианты (рус., в том же порядке)")}><input maxLength={330} value={c.itemsRu} onChange={(e) => upC({ itemsRu: e.target.value })} placeholder="Сырный, Барбекю, Острый" /></Field>
                    <Field label={L("Атауы (ағылшынша, міндетті емес)", "Название (англ., необязательно)")}><input lang="en" maxLength={30} value={c.titleEn} onChange={(e) => upC({ titleEn: e.target.value })} placeholder="Sauce" /></Field>
                    <Field label={L("Нұсқалары (ағылшынша)", "Варианты (англ.)")}><input lang="en" maxLength={330} value={c.itemsEn} onChange={(e) => upC({ itemsEn: e.target.value })} placeholder="Cheese, BBQ, Spicy" /></Field>
                  </div>
                </div>
              );
            })}
            {f.choices.length < 3 && <button className="btn secondary s" style={{ alignSelf: "flex-start" }} onClick={() => set("choices", [...f.choices, { key: `c${Date.now().toString(36).slice(-6)}`, title: "", titleRu: "", titleEn: "", items: "", itemsRu: "", itemsEn: "" }])}><Plus size={14} />{L("Таңдау қосу", "Добавить выбор")}</button>}
          </Card>

          <Card title={L("Сыйлық және артықшылық (міндетті емес)", "Подарок и привилегия (необязательно)")}>
            <div className="grid g2" style={{ gap: 12 }}>
              <Field label={L("Сыйлық (қазақша)", "Подарок (каз.)")}><input maxLength={80} value={f.bonus} onChange={(e) => set("bonus", e.target.value)} placeholder={L("Әр 5-ші кофеге печенье", "Печенье к каждому 5-му кофе")} /></Field>
              <Field label={L("Сыйлық (орысша)", "Подарок (рус.)")}><input maxLength={80} value={f.bonusRu} onChange={(e) => set("bonusRu", e.target.value)} /></Field>
              <Field label={L("Артықшылық (қазақша)", "Привилегия (каз.)")}><input maxLength={80} value={f.perk} onChange={(e) => set("perk", e.target.value)} placeholder={L("Десертке 20%", "20% на десерты")} /></Field>
              <Field label={L("Артықшылық (орысша)", "Привилегия (рус.)")}><input maxLength={80} value={f.perkRu} onChange={(e) => set("perkRu", e.target.value)} /></Field>
            </div>
          </Card>
        </div>

        <div className="col" style={{ gap: 20 }}>
          {offer && (
            <Card title={L("Көрсеткіштер", "Показатели")}>
              <div className="grid g2" style={{ gap: 12 }}>
                <div className="col" style={{ gap: 2 }}><span className="t-label">{L("Сатылды", "Продано")}</span><span className="t-num">{num(offer.stats.sold)}</span></div>
                <div className="col" style={{ gap: 2 }}><span className="t-label">{L("Белсенді", "Активных")}</span><span className="t-num">{num(offer.stats.active)}</span></div>
                <div className="col" style={{ gap: 2 }}><span className="t-label">{L("Қолданылды", "Использовано")}</span><span className="t-num">{num(offer.stats.used)}</span></div>
                <div className="col" style={{ gap: 2 }}><span className="t-label">{L("Мекемеге", "Заведению")}</span><span className="t-num">{money(offer.stats.revenue)}</span></div>
              </div>
              <div className="t-cap c3">{L("7 күндегі сатылым", "Продажи за 7 дней")}{offer.stats.growth != null && ` · ${offer.stats.growth >= 0 ? "+" : ""}${offer.stats.growth}%`}</div>
              <Bars values={offer.stats.series.map((x) => x.n)} height={80} />
            </Card>
          )}
          <Card title={L("Суреттер", "Фото")} extra={<span className="t-cap c3">{f.photos.length}/{MAX_PHOTOS}</span>}>
            <div className="row wrap" style={{ gap: 8 }}>
              {f.photos.map((p, i) => (
                <div key={p} style={{ position: "relative", width: 84, height: 84, borderRadius: 12, overflow: "hidden", border: "1px solid var(--border)" }}>
                  <img src={p} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  {i === 0
                    ? <span className="t-cap" style={{ position: "absolute", left: 4, bottom: 4, padding: "1px 6px", borderRadius: 6, background: "rgba(0,0,0,.6)", color: "#fff" }}>{L("Мұқаба", "Обложка")}</span>
                    : <button className="t-cap" style={{ position: "absolute", left: 4, bottom: 4, padding: "1px 6px", borderRadius: 6, border: 0, background: "rgba(0,0,0,.6)", color: "#fff", cursor: "pointer" }} onClick={() => set("photos", [p, ...f.photos.filter((_, j) => j !== i)])}>{L("Мұқаба ету", "Сделать обложкой")}</button>}
                  <button className="iconbtn" style={{ position: "absolute", top: 4, right: 4, width: 24, height: 24 }} onClick={() => set("photos", f.photos.filter((_, j) => j !== i))} aria-label={L("Өшіру", "Удалить")}><X size={12} /></button>
                </div>
              ))}
              {f.photos.length < MAX_PHOTOS && (
                <label style={{ width: 84, height: 84, borderRadius: 12, border: "1px dashed var(--border-strong)", display: "grid", placeItems: "center", cursor: "pointer", color: "var(--text-3)" }}>
                  {uploading ? <span className="t-cap">…</span> : <ImagePlus size={20} />}<input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={uploading} onChange={(e) => { const x = e.target.files?.[0]; if (x) void upload(x); e.target.value = ""; }} />
                </label>
              )}
            </div>
            <div className="col" style={{ gap: 6, marginTop: 10 }}>
              <label className="row t-s"><input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} />{L("Сурет менікі (құқығым бар), шындыққа сай: тек жеңіл түзету, жасанды сурет емес", "Фото моё (права есть) и соответствует действительности: только лёгкая коррекция, не сгенерировано")}</label>
              <label className="row t-s"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />{L("Суретте адам болса, оның келісімі бар (шаштараз үшін міндетті)", "Если на фото человек — есть его согласие (для барбершопа обязательно)")}</label>
              <div className="t-cap c3">{L("Ең кемі 1200×900 px, JPEG/PNG/WebP, 10 МБ-қа дейін. Бірінші сурет — карточкадағы мұқаба: өнім кадрдың ортасында, таза фонда, жазусыз болсын.", "Не меньше 1200×900 px, JPEG/PNG/WebP, до 10 МБ. Первое фото — обложка карточки: продукт в центре кадра, на чистом фоне, без надписей.")}</div>
              {notes.map((n) => <div key={n.code} className="t-s" role="status" style={{ color: n.code === "checking" ? "var(--text-2)" : "var(--danger, #c0392b)" }}>{n.text}</div>)}
            </div>
          </Card>
          <Card title={L("Ережелер", "Правила")} pad={false}>
            <div className="setting"><div className="grow"><div className="t-s t-strong">{L("Жарамдылық мерзімі", "Срок действия")}</div><div className="t-cap c3">{L("7–365 күн", "7–365 дней")}</div></div>
              <div className="input" style={{ width: 110, minHeight: 34 }}><input inputMode="numeric" value={f.validDays || ""} onChange={(e) => set("validDays", Math.min(365, Number(e.target.value.replace(/\D/g, "")) || 0))} aria-label={L("Күн", "Дней")} /><span className="t-cap c3">{L("күн", "дн.")}</span></div></div>
            {/* Көшіру (carry) барлық мекемеге міндетті: ауыстырғышы жоқ. Ұзарту (extend) — features.extendFree не extendPaid қосулы болса ғана; өшіп тұрса сақталған мәні сол күйі қайтады */}
            {([...(canExtend ? [["extend", "Мерзімін ұзартуға рұқсат", "Разрешить продление срока", "Клиент сұрауымен", "По запросу клиента"]] as const : []),
              ["preorder", "Алдын ала тапсырыс", "Предзаказ", "Клиент уақытты таңдап тапсырыс береді", "Клиент заказывает на выбранное время"],
              ["planOnly", "Тек жоспар бойынша", "Только по записи", "QR мен «қазір» тапсырыс жабық", "QR и заказ «сейчас» закрыты"]] as const).map(([k, kk, ru, hk, hr]) => (
              <div key={k} className="setting"><div className="grow"><div className="t-s t-strong">{L(kk, ru)}</div><div className="t-cap c3">{L(hk, hr)}</div></div><Toggle on={!!f.rules[k]} onChange={(v) => rule(k, v)} label={L(kk, ru)} /></div>
            ))}
            {/* Бөліп төлеу (Патша, 20.12): мекеме өзі қосады/өшіреді; клиент қосымшасында карточкада «0·0·6» не «0·0·12» белгісі шығады.
                features.installment өшірулі болса баптау көрінбейді, сақталған айлары сол күйі қайтады */}
            {feat?.installment && <div className="setting"><div className="grow"><div className="t-s t-strong">{L("Бөліп төлеу", "Рассрочка")}</div><div className="t-cap c3">{f.rules.installment && f.rules.installment.length > 1 ? L(`Қазіргі: ${f.rules.installment.join(", ")} ай · Halyk`, `Сейчас: ${f.rules.installment.join(", ")} мес. · Halyk`) : L("Пайызсыз, бірінші жарнасыз · Halyk арқылы", "Без процентов и первого взноса · через Halyk")}</div></div>
              <Seg value={!f.rules.installment?.length ? "off" : f.rules.installment.length > 1 ? "custom" : String(f.rules.installment[0])} onChange={(v) => rule("installment", v === "off" ? null : [Number(v)])} items={[["off", L("Өшірулі", "Выкл.")], ["3", "0·0·3"], ["6", "0·0·6"], ["12", "0·0·12"]]} /></div>}
            {hair && <div className="setting"><div className="grow"><div className="t-s t-strong">{L("Қызмет ұзақтығы", "Длительность услуги")}</div><div className="t-cap c3">{L("Бос емес уақыт осымен саналады. Бос — 30 минут", "По ней считается занятое время. Пусто — 30 минут")}</div></div>
              <div className="input" style={{ width: 110, minHeight: 34 }}><input inputMode="numeric" value={f.minutes || ""} onChange={(e) => set("minutes", Math.min(480, Number(e.target.value.replace(/\D/g, "")) || 0))} aria-label={L("Минут", "Минут")} /><span className="t-cap c3">{L("мин", "мин")}</span></div></div>}
            <div className="setting"><div className="grow"><div className="t-s t-strong">{L("Айлық сату шегі", "Лимит продаж в месяц")}</div><div className="t-cap c3">{L("Бос — шексіз", "Пусто — без лимита")}</div></div>
              <div className="input" style={{ width: 110, minHeight: 34 }}><input inputMode="numeric" value={f.rules.monthlyLimit ?? ""} onChange={(e) => rule("monthlyLimit", Math.min(100_000, Number(e.target.value.replace(/\D/g, "")) || 0) || null)} aria-label={L("Айлық шек", "Лимит в месяц")} /></div></div>
            <div className="setting"><div className="grow"><div className="t-s t-strong">{L("Бір адамға айына", "На одного в месяц")}</div><div className="t-cap c3">{L("Бос — шексіз", "Пусто — без лимита")}</div></div>
              <div className="input" style={{ width: 110, minHeight: 34 }}><input inputMode="numeric" value={f.rules.perUserLimit ?? ""} onChange={(e) => rule("perUserLimit", Math.min(100, Number(e.target.value.replace(/\D/g, "")) || 0) || null)} aria-label={L("Бір адамға", "На одного")} /></div></div>
            <div className="setting"><div className="grow"><div className="t-s t-strong">{L("Сатылым соңы", "Окончание продаж")}</div><div className="t-cap c3">{L("Бос — мерзімсіз", "Пусто — бессрочно")}</div></div>
              <div className="input" style={{ width: 160, minHeight: 34 }}><input type="date" value={f.rules.saleUntil ?? ""} onChange={(e) => rule("saleUntil", e.target.value || null)} aria-label={L("Сатылым соңы", "Окончание продаж")} /></div></div>
            {cur.branches.length > 1 && (
              <div className="setting" style={{ alignItems: "flex-start" }}><div className="grow col" style={{ gap: 8 }}><div className="t-s t-strong">{L("Филиалдар", "Филиалы")}</div>
                <label className="row t-s"><input type="checkbox" checked={!f.rules.branches} onChange={(e) => rule("branches", e.target.checked ? null : cur.branches.map((b) => b.id))} />{L("Барлық филиалда", "Во всех филиалах")}</label>
                {f.rules.branches && cur.branches.map((b) => {
                  const checked = f.rules.branches!.includes(b.id);
                  const lastOne = checked && f.rules.branches!.length === 1;
                  return <label key={b.id} className="row t-s"><input type="checkbox" checked={checked} disabled={lastOne} onChange={(e) => {
                    const next = e.target.checked ? [...f.rules.branches!, b.id] : f.rules.branches!.filter((x) => x !== b.id);
                    if (next.length > 0) rule("branches", next);
                  }} />{b.address}</label>;
                })}
              </div></div>
            )}
          </Card>
          {problems.length > 0 && <div className="banner amber t-s col" style={{ alignItems: "flex-start", gap: 4 }}>{problems.map((p) => <div key={p}>• {p}</div>)}</div>}
        </div>
      </div>

      {price && offer && <PriceModal vid={vid} offerId={offer.id} size={price} regular={f.regularUnitPrice} onClose={() => setPrice(null)} onDone={async () => { setPrice(null); await reload?.(); }} />}
      {del && offer && (
        <Modal title={draft ? L("Жобаны өшіру?", "Удалить черновик?") : L("Ұсынысты аяқтау?", "Завершить предложение?")} onClose={() => setDel(false)}
          footer={<><button className="btn ghost" onClick={() => setDel(false)}>{L("Болдырмау", "Отмена")}</button><button className="btn danger" disabled={busy} onClick={async () => { const ok = await run(() => V.offerRemove(vid, offer.id), draft ? L("Өшірілді", "Удалено") : L("Аяқталды", "Завершено")); if (ok !== undefined) nav("/offers"); }}>{draft ? L("Өшіру", "Удалить") : L("Аяқтау", "Завершить")}</button></>}>
          <div className="t-s c2">{draft ? L("Жоба біржола өшеді.", "Черновик удалится навсегда.") : L("Жаңа сатылым тоқтайды. Сатылған пакеттер мерзімі біткенше жарамды.", "Новые продажи прекратятся. Проданные пакеты действуют до конца срока.")}</div>
        </Modal>
      )}
    </>
  );
}

function PriceModal({ vid, offerId, size, regular, onClose, onDone }: { vid: string; offerId: string; size: Size; regular: number; onClose: () => void; onDone: () => void }) {
  const L = useL();
  const [v, setV] = useState(String(size.price));
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { busy, run } = useAction();
  const p = Number(v) || 0;
  const pctVal = discountPct(p, size.units * regular);
  const go = () => run(async () => {
    setErr(null);
    try { await V.offerPrice(vid, offerId, size.units, p, confirm); onDone(); }
    catch (e) { const c = errCode(e); if (c === "big_drop") setConfirm(true); setErr(errText(c)); }
  });
  return (
    <Modal title={L(`Бағаны өзгерту · ${size.units} бірлік`, `Изменить цену · ${size.units} ед.`)} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>{L("Болдырмау", "Отмена")}</button><button className="btn primary" disabled={busy || p < 100} onClick={go}>{confirm ? L("Растап, сақтау", "Подтвердить и сохранить") : L("Сақтау", "Сохранить")}</button></>}>
      <div className="t-s c2">{L("Жаңа баға тек жаңа пакеттерге қолданылады. Бұрын сатылғандары өзгермейді.", "Новая цена действует только для новых пакетов. Проданные не меняются.")}</div>
      <Field label={L("Жаңа баға, ₸", "Новая цена, ₸")} hint={regular ? L(`Жеңілдік: ${pctVal}%`, `Скидка: ${pctVal}%`) : undefined} error={err}>
        <input autoFocus inputMode="numeric" value={v} onChange={(e) => { setV(e.target.value.replace(/\D/g, "")); setConfirm(false); }} />
      </Field>
    </Modal>
  );
}

/** Санат: клиент қосымшада осы бойынша сүзеді. «Ұсыну» — атауы бойынша сервер болжайды (Gemini қосулы болса) */
function CategoryField({ vid, kind, f, set }: { vid: string; kind: string; f: Form; set: (v: string) => void }) {
  const L = useL();
  const [state, setState] = useState<"idle" | "busy" | "off">("idle");
  const [note, setNote] = useState("");
  const all = CATEGORIES[kind] ?? [];
  const label = (kk: string) => { const c = all.find((x) => x[0] === kk); return c ? L(c[0], c[1]) : kk; };
  const ask = async () => {
    setState("busy"); setNote("");
    try {
      const r = await V.suggestCategory(vid, { title: f.title.trim(), ...(f.packName.trim() ? { packName: f.packName.trim() } : {}), ...(f.composition.trim() ? { composition: f.composition.trim() } : {}), ...(f.about.trim() ? { about: f.about.trim() } : {}) });
      // 70%-дан төмен болса өзі таңдамаймыз — екі нұсқасын көрсетеміз
      if (r.confidence >= 0.7) { set(r.category); setNote(`${label(r.category)} · ${Math.round(r.confidence * 100)}%`); }
      else setNote(L(`Нақты емес: ${r.top.slice(0, 2).map((t) => label(t.category)).join(" не ")}. Өзіңіз таңдаңыз.`, `Не уверены: ${r.top.slice(0, 2).map((t) => label(t.category)).join(" или ")}. Выберите сами.`));
      setState("idle");
    } catch (e) { if (errCode(e) === "ai_off") setState("off"); else { setState("idle"); setNote(L("Қазір ұсына алмадық, өзіңіз таңдаңыз.", "Сейчас подсказать не получилось, выберите сами.")); } }
  };
  return (
    <div className="field"><span>{L("Санаты", "Категория")}</span>
      <div className="input"><select value={f.category} onChange={(e) => set(e.target.value)} aria-label={L("Санаты", "Категория")}>
        <option value="">{L("Таңдалмаған", "Не выбрана")}</option>
        {f.category && !all.some((c) => c[0] === f.category) && <option value={f.category}>{f.category}</option>}
        {all.map(([kk, ru]) => <option key={kk} value={kk}>{L(kk, ru)}</option>)}
      </select>{state !== "off" && <button type="button" className="btn ghost s" disabled={state === "busy" || f.title.trim().length < 2} onClick={() => void ask()}>{state === "busy" ? "…" : L("Ұсыну", "Подсказать")}</button>}</div>
      <div className="hint">{note || L("Клиент қосымшада осы санат бойынша сүзеді.", "По этой категории клиент фильтрует предложения.")}</div>
    </div>
  );
}
