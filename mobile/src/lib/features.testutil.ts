// Тестке ғана: қосымша мүмкіндіктерді қосу / өшіру (әдепкіде — өшірулі, нақты қосымшадағыдай)
import { featureStore } from './feature-store';

export const allOn = () => featureStore.set({ gifts: true, bonus: true, extendPaid: true, extendFree: true, installment: true });
export const allOff = () => featureStore.set({});
