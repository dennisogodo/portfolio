import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { store } from './api';

const FILES = {
  move: require('../../assets/sounds/move.wav'), turn: require('../../assets/sounds/turn.wav'),
  dice: require('../../assets/sounds/dice.wav'), win: require('../../assets/sounds/win.wav'), end: require('../../assets/sounds/end.wav'),
};
const players: Partial<Record<keyof typeof FILES, AudioPlayer>> = {};
export const prefs = { sound: true, vibration: true };

export async function loadPrefs() {
  prefs.sound = (await store.get('boardman.sound')) !== 'off';
  prefs.vibration = (await store.get('boardman.vibration')) !== 'off';
  // Respect the phone's silent switch.
  await setAudioModeAsync({ playsInSilentMode: false }).catch(() => {});
}
export async function setPref(k: 'sound' | 'vibration', on: boolean) {
  prefs[k] = on;
  await store.set(on ? 'on' : 'off', `boardman.${k}`);
}
export function play(name: keyof typeof FILES) {
  if (!prefs.sound) return;
  try {
    const p = (players[name] ??= createAudioPlayer(FILES[name]));
    void p.seekTo(0).then(() => p.play()).catch(() => {});
  } catch { /* sound is optional */ }
}
export function buzz(kind: 'tap' | 'turn' | 'win' = 'tap') {
  if (!prefs.vibration || Platform.OS === 'web') return;
  const run = kind === 'tap' ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    : Haptics.notificationAsync(kind === 'win' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
  run.catch(() => {});
}
