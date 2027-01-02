// Көмек: жиі қойылатын сұрақтар және байланыс.
import { SUPPORT } from "../lib/links";
import { useState } from "react";
import { ChevronDown, Send } from "lucide-react";
import { useL } from "../lib/i18n";
import { Card, PageHead } from "../components/ui";
import { useComplaintHours } from "../lib/venue";

const makeFaq = (hrs: number): [string, string, string, string][] => [
  ["Клиент пакетті қалай қолданады?", "Как клиент использует пакет?", "Клиент қосымшада QR көрсетеді не тапсырыс береді. Кассир «Касса QR» бетінде QR жасайды, клиент оны сканерлейді — бірлік пакеттен есептен шығады.", "Клиент показывает QR в приложении или оформляет заказ. Кассир создаёт QR на странице «QR кассы», клиент сканирует его — единица списывается с пакета."],
  ["Ақша қашан түседі?", "Когда поступают деньги?", "Әр қолданудан кейін мекеме үлесі есептеледі. Төлемдер кестесі «Табыс және төлемдер» бетінде.", "После каждого использования начисляется доля заведения. График выплат — на странице «Доход и выплаты»."],
  ["Комиссия қалай азаяды?", "Как снизить комиссию?", "Рейтинг пен пікір саны өскен сайын комиссия деңгейі төмендейді. Келесі деңгей Басты бетте көрсетілген.", "Чем выше рейтинг и больше отзывов, тем ниже комиссия. Следующий уровень показан на главной."],
  ["Кассирді қалай қосамын?", "Как добавить кассира?", "«Қызметкерлер» бетінде шақыру сілтемесін жасап, кассирге жіберіңіз. Ол сілтемені ашып, панельге кіреді, сосын сіз растайсыз.", "На странице «Сотрудники» создайте ссылку-приглашение и отправьте кассиру. Он откроет ссылку, войдёт в панель, затем вы подтвердите."],
  ["Шағымға қалай жауап беремін?", "Как ответить на жалобу?", `«Шағымдар» бетінде ${hrs} сағат ішінде бірлікті қайтарыңыз не себебін жазып бас тартыңыз.`, `На странице «Жалобы» в течение ${hrs} часов верните единицу или откажите, указав причину.`],
];

export default function Help() {
  const L = useL();
  const hrs = useComplaintHours();
  const FAQ = makeFaq(hrs);
  const [open, setOpen] = useState<number | null>(0);
  return (
    <>
      <PageHead title={L("Көмек", "Помощь")} sub={L("Жиі қойылатын сұрақтар", "Частые вопросы")} />
      <div className="grid side-r">
        <Card pad={false}>{FAQ.map((f, i) => (
          <div key={i} className="sep" style={{ borderBottomWidth: i === FAQ.length - 1 ? 0 : 1 }}>
            <button className="row" style={{ width: "100%", padding: "16px 20px", border: 0, background: "none", textAlign: "left" }} onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
              <span className="grow t-strong">{L(f[0], f[1])}</span><ChevronDown size={16} style={{ transform: open === i ? "rotate(180deg)" : undefined, transition: "transform .15s" }} />
            </button>
            {open === i && <div className="t-s c2" style={{ padding: "0 20px 16px" }}>{L(f[2], f[3])}</div>}
          </div>
        ))}</Card>
        <Card title={L("Қолдау қызметі", "Служба поддержки")}>
          <div className="t-s c2">{L("Сұрағыңызға жауап таппасаңыз, бізге Telegram-да жазыңыз. Medeo боты арқылы хабарласыңыз.", "Не нашли ответ — напишите нам в Telegram. Свяжитесь с нами через бот Medeo.")}</div>
          <a className="btn primary" href={SUPPORT} target="_blank" rel="noopener noreferrer"><Send size={16} />{L("Telegram-да жазу", "Написать в Telegram")}</a>
        </Card>
      </div>
    </>
  );
}
