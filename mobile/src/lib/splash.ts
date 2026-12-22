// Жүйенің ашылу экранын жасыру: бір жерден, қайта шақырылса да зияны жоқ.
import * as SplashScreen from 'expo-splash-screen';

// Астындағы қабат дәл сондай гүлмен тұр: ұзақ еру керек емес (әдепкісі 400 мс — гүл бұрылғанда екі еселеніп көрінер еді)
SplashScreen.setOptions({ duration: 80, fade: true });

export const hideSplash = () => { void SplashScreen.hideAsync().catch(() => undefined); };
