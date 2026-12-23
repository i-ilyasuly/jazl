// Тестке ғана: ағылшынша салынған экранда кириллица әрпі қалмағанын тексеру (42-құжат, 6–8-кезең).
// Экрандағы барлық мәтін мен экран оқығыш жазуы (accessibilityLabel) жиналады. allow — деректің өзі (мекеме/пакет атауы, мекенжай):
// оларды мекеме береді, ағылшыншасы жоқ болса өзгеріссіз көрсетіледі.
type Node = { props?: Record<string, unknown>; children?: (Node | string)[] | null };

const CYR = /[а-яёәғқңөұүһі]/i;

function walk(n: Node | (Node | string)[] | string | null | undefined, out: string[]) {
  if (n == null) return;
  if (typeof n === 'string') { out.push(n); return; }
  if (Array.isArray(n)) { n.forEach((x) => walk(x, out)); return; }
  const p = n.props ?? {};
  for (const k of ['accessibilityLabel', 'aria-label', 'placeholder', 'accessibilityHint']) { const v = p[k]; if (typeof v === 'string') out.push(v); }
  (n.children ?? []).forEach((x) => walk(x, out));
}

/** Экрандағы кириллица мәтіндер (allow ішіндегі деректер алып тасталған) */
export function cyrillicLeft(tree: unknown, allow: readonly string[] = []): string[] {
  const out: string[] = [];
  walk(tree as Node, out);
  return [...new Set(out.map((s) => allow.reduce((x, a) => x.split(a).join(''), s)).filter((s) => CYR.test(s)))];
}

/** Экрандағы барлық мәтін (экран оқығыш жазуымен бірге) */
export function screenTexts(tree: unknown): string[] {
  const out: string[] = [];
  walk(tree as Node, out);
  return [...new Set(out)];
}
