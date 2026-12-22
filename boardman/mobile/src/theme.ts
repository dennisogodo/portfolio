export const C = {
  green: '#0C6B4F', greenLift: '#128061', ivory: '#FFF8EA', gold: '#FFC53D', goldDeep: '#B87708',
  bg: '#071A14', surface: '#0F2A21', raised: '#19402F', line: '#28573F',
  text: '#FFF8EA', muted: '#A9C9BA', onGreen: '#D3F2E4', error: '#E5484D', errorText: '#FF9592', success: '#3DDC97', ink: '#17201B',
};
/** Seat colours, used the same way in every game. */
export const SEAT = ['#E5383B', '#18A558', '#FFB81C', '#2176E8'];
export const F = { display: 'Marcellus_400Regular', body: 'Figtree_400Regular', medium: 'Figtree_500Medium', bold: 'Figtree_700Bold' };
export const R = { sm: 8, md: 12, lg: 18 };
export const coins = (n: number) => n.toLocaleString('en-US');
/** Mixes a hex colour towards white (k > 0) or black (k < 0). */
export function shade(hex: string, k: number) {
  const to = k > 0 ? 255 : 0, a = Math.abs(k);
  return `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - a) + to * a).toString(16).padStart(2, '0')).join('')}`;
}
