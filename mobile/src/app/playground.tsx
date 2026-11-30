// Ойын алаңы (0-кезең): дизайн жүйесінің барлық бөлшегі бір бетте — түстер, қаріп (қазақ әріптері мен ₸), батырмалар,
// белгішелер, тізім, қойындылар, чиптер, өріс, парақ, хабарлама, скелетон, тақырып пен тіл ауыстыру.
// Web-скриншот (393×852) Figma-мен орналасуды салыстыру үшін; шыны/діріл/серіппе — тек құрылғыда.
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { money, useT } from '@/i18n';
import { useTheme, type ThemeChoice } from '@/theme/ThemeProvider';
import { palette, type ColorName } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Chip, Field, Segmented } from '@/ui/Controls';
import { Skeleton, useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { ICONS, type IconName } from '@/ui/icon-data';
import { ListGroup, ListRow } from '@/ui/List';
import { Sheet } from '@/ui/Sheet';
import { Card, IconButton, Screen } from '@/ui/Surface';
import { Text } from '@/ui/Text';

const SWATCHES: ColorName[] = ['bg', 'surface', 'ink', 'ink2', 'ink3', 'line', 'fill', 'green', 'greenSoft', 'orange', 'orangeSoft', 'violet', 'violetSoft', 'blue', 'blueSoft', 'yellow', 'yellowSoft', 'red', 'redSoft', 'danger', 'teal', 'promoBlue'];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <Text size={20} weight="bold">{title}</Text>
      {children}
    </View>
  );
}

export default function Playground() {
  const { t, lang, setLang } = useT();
  const { c, choice, setChoice, scheme } = useTheme();
  const toast = useToast();
  const [tab, setTab] = useState<'a' | 'b' | 'c'>('a');
  const [sheet, setSheet] = useState(false);
  const [chip, setChip] = useState('Донер');
  return (
    <Screen scroll contentStyle={{ gap: 28, paddingTop: 72 }} bottomInset={40}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconButton icon="arrow" label={t('Артқа')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ transform: [{ scaleX: -1 }] }} />
        <Text size={28} weight="bold">{t('Дизайн жүйесі')}</Text>
      </View>

      <Section title={t('Тақырып') + ' · ' + t('Тіл')}>
        <Segmented<ThemeChoice> items={[{ key: 'system', label: t('Жүйе бойынша') }, { key: 'light', label: t('Жарық') }, { key: 'dark', label: t('Қараңғы') }]} value={choice} onChange={setChoice} />
        <Segmented items={[{ key: 'kk', label: 'Қазақша' }, { key: 'ru', label: 'Русский' }]} value={lang} onChange={setLang} />
      </Section>

      <Section title={t('Түстер')}>
        <View style={s.wrap}>
          {SWATCHES.map((k) => (
            <View key={k} style={{ width: 80, gap: 4 }}>
              <View style={{ height: 40, borderRadius: 10, backgroundColor: c[k], borderWidth: 1, borderColor: c.line }} />
              <Text size={11} weight="medium">{k}</Text>
              <Text size={10} color="ink3">{palette[scheme][k]}</Text>
            </View>
          ))}
        </View>
      </Section>

      <Section title={t('Қаріп')}>
        <Card style={{ gap: 6 }}>
          <Text size={32} weight="bold">Тойымды · 6 000 ₸</Text>
          <Text size={20} weight="semibold">ӘҒҚҢӨҰҮҺІ әғқңөұүһі</Text>
          <Text size={17} weight="semibold">Төлеу · {money(6000)}</Text>
          <Text size={15} weight="medium">Кассада «Medeo бойынша» деп айтыңыз</Text>
          <Text size={13} color="ink2">Пакетпен 30%-ға дейін үнемдеңіз · Экономьте до 30%</Text>
          <Text size={12} weight="bold" color="orangeInk">3 КҮН ҚАЛДЫ · №000184</Text>
        </Card>
      </Section>

      <Section title={t('Батырмалар')}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title="Сыйлау" icon="gift" variant="secondary" width="auto" />
          <Button title={`Төлеу · ${money(6000)}`} style={{ flex: 1 }} onPress={() => toast(t('Сақталды'))} />
        </View>
        <Button title={t('Екінші батырма')} variant="secondary" />
        <Button title={t('Жүктелуде…')} loading />
        <Button title={t('Жою')} variant="danger" />
        <Button title="Нөмірді өзгерту" variant="plain" width="auto" style={{ alignSelf: 'flex-start' }} />
      </Section>

      <Section title={t('Белгішелер')}>
        <Card style={s.wrap}>
          {(Object.keys(ICONS) as IconName[]).map((n) => (
            <View key={n} style={{ width: 56, alignItems: 'center', gap: 4 }}>
              <Icon name={n} />
              <Text size={10} color="ink3" numberOfLines={1}>{n}</Text>
            </View>
          ))}
        </Card>
      </Section>

      <Section title={t('Тізім')}>
        <Segmented items={[{ key: 'a', label: 'Белсенді · 3' }, { key: 'b', label: 'Тапсырыстар' }, { key: 'c', label: 'Тарих' }]} value={tab} onChange={setTab} />
        <View style={[s.wrap, { gap: 8 }]}>
          {['Донер', 'Латте', 'Шаш қию'].map((x) => <Chip key={x} label={x} selected={chip === x} onPress={() => setChip(x)} />)}
        </View>
        <ListGroup title="БАПТАУЛАР">
          <ListRow icon="clock" iconBg="teal" title="Қауіпсіздік" subtitle="Face ID: қосулы" onPress={() => undefined} />
          <ListRow icon="map" iconBg="promoBlue" title={t('Тіл')} subtitle={lang === 'ru' ? 'Русский' : 'Қазақша'} onPress={() => setLang(lang === 'ru' ? 'kk' : 'ru')} />
          <ListRow icon="pin" iconBg="violet" title="Қала" subtitle="Қарағанды" onPress={() => undefined} />
          <ListRow icon="coins" iconBg="fill" title="Medeo бонусы" value={money(1200)} />
        </ListGroup>
        <Field placeholder="701 234 45 12" keyboardType="phone-pad" left={<Text size={20} weight="semibold">+7</Text>} />
      </Section>

      <Section title={t('Төменгі парақ')}>
        <Button title={t('Парақты ашу')} variant="secondary" onPress={() => setSheet(true)} />
        <Button title={t('Хабарлама көрсету')} variant="secondary" onPress={() => toast(t('Сақталды'))} />
        <View style={{ gap: 8 }}>
          <Skeleton height={120} radius={16} />
          <Skeleton height={16} width="60%" radius={6} />
        </View>
      </Section>

      <Sheet open={sheet} onClose={() => setSheet(false)}>
        <Text size={20} weight="bold">Кодты басқа жолмен алу</Text>
        <Text size={15} color="ink2">Код келмей ме? Басқа арнаны таңдаңыз</Text>
        <Button title={t('Болдырмау')} variant="secondary" onPress={() => setSheet(false)} />
      </Sheet>
    </Screen>
  );
}

const s = StyleSheet.create({ wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 } });
