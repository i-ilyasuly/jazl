// 404 (Figma 28 «Күйлер»)
import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import { useL } from "../lib/i18n";
import { Empty } from "../components/ui";

export default function NotFound() {
  const L = useL();
  return <div className="card"><Empty icon={<Compass size={20} />} title={L("Бет табылмады", "Страница не найдена")} text={L("Сілтеме ескірген не қате жазылған болуы мүмкін.", "Ссылка могла устареть или содержит ошибку.")} action={<Link to="/" className="btn secondary s">{L("Басты бетке", "На главную")}</Link>} /></div>;
}
