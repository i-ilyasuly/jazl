import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import { useL } from "../lib/i18n";
import { Empty } from "../components/ui";

export default function NotFound() {
  const L = useL();
  return <div className="card"><Empty icon={<Compass size={20} />} title={L("Бет табылмады", "Страница не найдена")} text={L("Сілтеме ескірген болуы мүмкін.", "Возможно, ссылка устарела.")} action={<Link to="/" className="btn secondary s">{L("Пульсқа оралу", "К пульсу")}</Link>} /></div>;
}
