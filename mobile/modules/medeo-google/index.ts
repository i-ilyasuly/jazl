// Google арқылы кіру терезесі: Android Credential Manager (android/…/MedeoGoogleModule.kt). iOS пен вебте жоқ: батырма көрінбейді (src/auth/google.ts)
import { requireOptionalNativeModule } from 'expo';

export interface MedeoGoogle {
  /** Google терезесін ашады, ID токенін (JWT) қайтарады. Қате коды: ERR_GOOGLE_CANCELLED | NO_ACCOUNT | UNAVAILABLE | FAILED */
  idToken(webClientId: string, nonce: string): Promise<string>;
}

export const nativeGoogle = requireOptionalNativeModule<MedeoGoogle>('MedeoGoogle');
