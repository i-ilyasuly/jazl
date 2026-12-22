// Жүйенің ашылу экранын жасыру: бір жерден, қайта шақырылса да зияны жоқ.
import * as SplashScreen from 'expo-splash-screen';

export const hideSplash = () => { void SplashScreen.hideAsync().catch(() => undefined); };
