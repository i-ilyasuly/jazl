// Құрылғылар — Duet (Figma 27-блок, 23 бөлім, v1-a 834:16698): аккаунтқа кірген құрылғылар (сервер: GET /v1/me/sessions).
// Осы құрылғы — бөлек блок (dSurface, бұрыш 24, шегініс 16, аралық 12): тақта 44 (бұрыш 14, successSoft), атауы Body strong, «Телефон · қазір белсенді» Caption ink2,
// «Осы құрылғы» белгісі. «Басқа кірулер» тобы — жол шегінісі 12/14, тақта 40 (бұрыш 12, surface2), оң жақта «Шығару» (Body strong danger);
// «Басқа құрылғылардың бәрінен шығу» (dangerSoft, бұрыш 16, 50 биік); ескерту (dSurface, бұрыш 16, шегініс 14, қалқан белгішесі + Caption ink2). Аралық 14.
// Басқа құрылғы басылса — «Құрылғыдан шығару» парағы (ұстап тұрып растау; DELETE /v1/me/sessions/:id, push токені де өшеді).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { api } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useT } from '@/i18n';
import { dayWord } from '@/packs/time';
import { Card, Note, Page, Section, Sep, StatusTag } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { Skeleton, useToast } from '@/ui/feedback/Feedback';
import { HoldButton } from '@/ui/primitives/HoldButton';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Sheet } from '@/ui/layout/Sheet';
import { ErrorBlock } from '@/ui/feedback/States';
import { Text } from '@/ui/primitives/Text';

type Session = { id: string; provider: string; platform: string | null; device: string | null; appVersion: string | null; createdAt: string; lastUsedAt: string | null; current: boolean };
const PROVIDER: Record<string, string> = { telegram: 'Telegram', phone: 'Телефон', apple: 'Apple', google: 'Google' };
const PLATFORM: Record<string, string> = { ios: 'iPhone', android: 'Android', web: 'Веб-браузер' };

export default function Devices() {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const { status } = useAuth();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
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
  const me = list.find((x) => x.current);
  const rest = list.filter((x) => !x.current);
  const others = rest.length;
  const tile = (size: number, r: number, bg: 'successSoft' | 'surface2', x: Session) => (
    <View style={{ width: z(size), height: z(size), borderRadius: z(r), backgroundColor: c[bg], alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={x.platform === 'web' ? 'gGlobe' : 'gPhone'} size={z(19.8)} color={bg === 'successSoft' ? 'success' : 'ink2'} strokePx={1.65} />
    </View>
  );
  return (
    <Page title={t('Құрылғылар')} gap={14} testID="devices-page">
      {q.isLoading && !q.data ? <Skeleton height={z(76)} radius={z(24)} />
        : q.isError && !q.data ? <ErrorBlock onRetry={() => void q.refetch()} />
          : (
            <>
              {me ? (
                <Card style={[s.row, { padding: z(16), gap: z(12) }]}>
                  <View testID="device-0" style={[s.row, { flex: 1, gap: z(12) }]}>
                    {tile(44, 14, 'successSoft', me)}
                    <View style={{ flex: 1, gap: z(2) }}>
                      <Text type="bodyStrong" numberOfLines={1}>{name(me)}</Text>
                      <Text type="caption" color="ink2" numberOfLines={1}>{`${t(me.platform === 'web' ? 'Браузер' : 'Телефон')} · ${t('қазір белсенді')}`}</Text>
                    </View>
                    <StatusTag tone="green" text={t('Осы құрылғы')} style={{ alignSelf: 'center' }} />
                  </View>
                </Card>
              ) : null}
              {others > 0 ? (
                <>
                  <Section>{t('Басқа кірулер')}</Section>
                  <Card style={{ overflow: 'hidden' }}>
                    {rest.map((x, i) => (
                      <View key={x.id}>
                        {i > 0 ? <Sep /> : null}
                        <View style={[s.row, { paddingVertical: z(12), paddingHorizontal: z(14), gap: z(12) }]}>
                          {tile(40, 12, 'surface2', x)}
                          <View style={{ flex: 1, gap: z(2) }}>
                            <Text type="bodyStrong" numberOfLines={1}>{name(x)}</Text>
                            <Text type="caption" color="ink2" numberOfLines={1}>{`${tt('{0} арқылы', [t(PROVIDER[x.provider] ?? x.provider)])} · ${dayWord(x.lastUsedAt ?? x.createdAt, lang, t)}`}</Text>
                          </View>
                          <Pressable testID={`device-${i + 1}`} onPress={() => setMenu(x)} hitSlop={10} scaleTo={0.96} accessibilityRole="button" accessibilityLabel={`${t('Шығару')}: ${name(x)}`}>
                            <Text type="bodyStrong" color="dDanger">{t('Шығару')}</Text>
                          </Pressable>
                        </View>
                      </View>
                    ))}
                  </Card>
                  <Pressable testID="devices-revoke-others" onPress={() => setAllOpen(true)} scaleTo={0.99} accessibilityRole="button"
                    style={[s.center, { height: z(50), borderRadius: z(16), backgroundColor: c.dangerSoft }]}>
                    <Text type="bodyStrong" color="dDanger">{t('Басқа құрылғылардың бәрінен шығу')}</Text>
                  </Pressable>
                </>
              ) : null}
            </>
          )}
      <Note icon="gShield">{t('Танымайтын құрылғыны көрсеңіз — оны шығарып, кіру тәсіліңізді тексеріңіз.')}</Note>
      <Sheet open={Boolean(menu)} onClose={() => { if (!busy) setMenu(null); }}>
        {menu ? (
          <View style={{ gap: z(14) }} testID="device-menu">
            <Text type="h2" accessibilityRole="header">{name(menu)}</Text>
            <Text type="body" color="ink2">{t('Бұл құрылғыда аккаунттан шығады. Қайта кіру үшін кіру коды керек болады.')}</Text>
            <HoldButton title={t('Ұстап тұрып шығару')} confirmedTitle={t('Шығарылуда…')} busy={busy} onConfirm={() => void drop(menu)} testID="device-revoke" />
            <Button title={t('Бас тарту')} variant="ghost" onPress={() => setMenu(null)} />
          </View>
        ) : null}
      </Sheet>
      <Sheet open={allOpen} onClose={() => { if (!busy) setAllOpen(false); }}>
        <View style={{ gap: z(14) }} testID="devices-others-sheet">
          <Text type="h2" accessibilityRole="header">{t('Басқа құрылғылардан шығу')}</Text>
          <Text type="body" color="ink2">{tt('Осы телефоннан басқа {0} құрылғыда аккаунттан шығады. Осы телефонда кірген күйіңіз қалады.', [others])}</Text>
          <HoldButton title={t('Ұстап тұрып шығару')} confirmedTitle={t('Шығарылуда…')} busy={busy} onConfirm={() => void dropOthers()} testID="devices-others-confirm" />
          <Button title={t('Бас тарту')} variant="ghost" onPress={() => setAllOpen(false)} />
        </View>
      </Sheet>
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
});
