// Android-тың нативті ашылу қабаты (android/…/Opening.kt). iOS пен вебте жоқ: онда қабатты JS салады (src/brand/Opening.tsx)
import { requireOptionalNativeModule } from 'expo';

export interface MedeoOpening {
  /** қабат қазір экранда тұр ма (жылы ашылуда тұрмайды) */
  isUp(): boolean;
  isDark(): boolean;
  /** гүл неше мс бұрын қозғалды (қозғалмаса −1) */
  greetedAgo(): number;
  /** келесі ашылуда гүл сәлем берсін бе: сәлемдесуді (onboarding) көрген адамға ғана */
  setGreets(value: boolean): void;
  /** қосымша дайын: қабат еріп кеткен соң орындалады. stage — алғаш ашқан адам, қара сахнаға орын береді */
  release(stage: boolean): Promise<void>;
}

export const nativeOpening = requireOptionalNativeModule<MedeoOpening>('MedeoOpening');
