// Веб — тек орналасуды тексеруге: анимацияның орны ғана (нативті ойнатқыш вебте қосылмайды, бандл ауырламайды).
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import type { FlowerPlayerProps } from './FlowerPlayer';

export function FlowerPlayer({ id, onReady }: FlowerPlayerProps) {
  useEffect(() => { onReady?.(); }, [onReady]);
  return <View testID={`flower-${id}`} style={StyleSheet.absoluteFill} />;
}
