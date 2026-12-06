// Құрылғылар (Қауіпсіздік → Құрылғылар): аккаунтқа кірген құрылғылар (сервер: GET /v1/me/sessions), осы құрылғы — «Осы құрылғы» белгісімен.
// Басқа құрылғы басылса — «Құрылғыдан шығару» парағы (ұстап тұрып растау; DELETE /v1/me/sessions/:id, push токені де өшеді).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { api } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useT } from '@/i18n';
import { dayWord } from '@/packs/time';
import { Card, Page, StatusTag } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Skeleton, useToast } from '@/ui/Feedback';
import { HoldButton } from '@/ui/HoldButton';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { ErrorBlock } from '@/ui/States';
import { Text } from '@/ui/Text';

type Session = { id: string; provider: string; platform: string | null; device: string | null; appVersion: string | null; createdAt: string; lastUsedAt: string | null; current: boolean };
const PROVIDER: Record<string, string> = { telegram: 'Telegram', phone: 'Телефон', apple: 'Apple', google: 'Google' };
const PLATFORM: Record<string, string> = { ios: 'iPhone', android: 'Android', web: 'Веб' };

export default function Devices() {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const { status } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['sessions'], enabled: status === 'signedIn', queryFn: () => api.get<{ sessions: Session[] }>('/v1/me/sessions').then((r) => r.sessions) });
  const [menu, setMenu] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [allOpen, setAllOpen] = useState(false); // H5 · A2
  const name = (x: Session) => x.device || (x.platform ? PLATFORM[x.platform] ?? x.platform : t('Құрылғы'));
  const drop = async (x: Session) => {
    setBusy(true);
    try { await api.del(`/v1/me/sessions/${encodeURIComponent(x.id)}`); await qc.invalidateQueries({ queryKey: ['sessions'] }); toast(t('Құрылғы шығарылды')); setMenu(null); }
    catch { toast(t('Сақталмады. Қайталап көріңіз'), 'error'); } finally { setBusy(false); }
  };
  const dropOthers = async () => {
    setBusy(true);
    try { const r = await api.post<{ revoked: number }>('/v1/me/sessions/revoke-others', {}); await qc.invalidateQueries({ queryKey: ['sessions'] }); toast(r.revoked ? tt('{0} құрылғыдан шықтыңыз', [r.revoked]) : t('Басқа құрылғы жоқ')); setAllOpen(false); }
    catch { toast(t('Сақталмады. Қайталап көріңіз'), 'error'); } finally { setBusy(false); }
  };
  const list = q.data ?? [];
  const others = list.filter((x) => !x.current).length;
  return (
    <Page title={t('Құрылғылар')} testID="devices-page">
      {q.isLoading && !q.data ? <Skeleton height={180} radius={16} />
        : q.isError && !q.data ? <ErrorBlock onRetry={() => void q.refetch()} />
          : (
            <Card style={{ paddingHorizontal: 16 }}>
              {list.map((x, i) => (
                <Pressable key={x.id} disabled={x.current} onPress={() => setMenu(x)} scaleTo={0.99} testID={`device-${i}`}
                  style={[s.row, i === list.length - 1 ? null : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
                  <View style={[s.tile, { backgroundColor: c.fill }]}><Icon name="gPhone" size={18} color="ink2" /></View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text size={15} weight="semibold" numberOfLines={1}>{name(x)}</Text>
                    <Text size={12} color="ink2" numberOfLines={1}>{`${t(PROVIDER[x.provider] ?? x.provider)} · ${dayWord(x.lastUsedAt ?? x.createdAt, lang, t)}`}</Text>
                  </View>
                  {x.current ? <StatusTag tone="green" text={t('Осы құрылғы')} /> : <Icon name="chev" size={18} color="chev" />}
                </Pressable>
              ))}
            </Card>
          )}
      {others > 0 ? <Button title={t('Басқа құрылғылардың бәрінен шығу')} variant="secondary" onPress={() => setAllOpen(true)} testID="devices-revoke-others" /> : null}
      <Card style={{ padding: 16, gap: 6 }}>
        <Text size={15} weight="bold">{t('Танымайтын құрылғы')}</Text>
        <Text size={13} color="ink2" lineHeight={19}>{t('Танымайтын құрылғыны көрсеңіз — оны шығарып, кіру тәсіліңізді тексеріңіз.')}</Text>
      </Card>
      <Sheet open={Boolean(menu)} onClose={() => { if (!busy) setMenu(null); }}>
        {menu ? (
          <View style={{ gap: 12 }} testID="device-menu">
            <Text size={22} weight="bold">{name(menu)}</Text>
            <Text size={15} color="ink2">{t('Бұл құрылғыда аккаунттан шығады. Қайта кіру үшін кіру коды керек болады.')}</Text>
            <HoldButton title={t('Ұстап тұрып шығару')} confirmedTitle={t('Шығарылуда…')} busy={busy} onConfirm={() => void drop(menu)} testID="device-revoke" />
            <Button title={t('Бас тарту')} variant="secondary" onPress={() => setMenu(null)} />
          </View>
        ) : null}
      </Sheet>
      <Sheet open={allOpen} onClose={() => { if (!busy) setAllOpen(false); }}>
        <View style={{ gap: 12 }} testID="devices-others-sheet">
          <Text size={22} weight="bold">{t('Басқа құрылғылардан шығу')}</Text>
          <Text size={15} color="ink2">{tt('Осы телефоннан басқа {0} құрылғыда аккаунттан шығады. Осы телефонда кірген күйіңіз қалады.', [others])}</Text>
          <HoldButton title={t('Ұстап тұрып шығару')} confirmedTitle={t('Шығарылуда…')} busy={busy} onConfirm={() => void dropOthers()} testID="devices-others-confirm" />
          <Button title={t('Бас тарту')} variant="secondary" onPress={() => setAllOpen(false)} />
        </View>
      </Sheet>
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 60 },
  tile: { width: 32, height: 32, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
