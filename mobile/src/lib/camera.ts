// Камера рұқсатын алдын ала білу (Патша, 2026-12-04: «сканер 2–3 секундтан кейін ғана ашылады»).
// useCameraPermissions бірінші рендерде null қайтарады — CameraView рұқсат келгенше монтаждалмай, камера кеш іске қосылатын.
// Енді қосымша ашылғанда рұқсат күйі бір рет сұралады да жадта тұрады: сканер бірінші кадрда-ақ камераны қосады.
import { Camera } from 'expo-camera';
import { Platform } from 'react-native';

let granted: boolean | null = null;
export const cameraGranted = () => granted;
export function primeCamera() {
  if (Platform.OS === 'web' || granted !== null) return;
  void Camera.getCameraPermissionsAsync().then((p) => { granted = p.granted; }).catch(() => undefined);
}
export function setCameraGranted(v: boolean) { granted = v; }
