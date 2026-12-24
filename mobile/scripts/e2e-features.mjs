// Қосымша мүмкіндіктер (app.settings → features) e2e үшін: сценарий басында керек күйге қойылады, соңында бұрынғы мәніне қайтады.
// Сервер баптауды 10 секунд жадында ұстайды (backend/src/settings.ts TTL), сондықтан өзгерткен соң сәл күтеміз.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** sql — psql арқылы сұрау функциясы; on — мыс. { gifts: true, bonus: true }. Қайтаратыны — бұрынғы мәнін қалпына келтіретін функция */
export async function setFeatures(sql, on) {
  const before = sql(`select value::text from app.settings where key = 'features'`);
  const next = JSON.stringify({ gifts: false, bonus: false, extendPaid: false, extendFree: false, installment: false, ...on });
  const put = (v) => sql(`insert into app.settings (key, value, updated_at) values ('features', '${v}'::jsonb, now()) on conflict (key) do update set value = excluded.value, updated_at = now()`);
  put(next);
  await wait(10_500);
  return () => { if (before) put(before); else sql(`delete from app.settings where key = 'features'`); };
}
