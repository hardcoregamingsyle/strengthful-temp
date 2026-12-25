import type { Tier } from '../../types';

/** Six materials, six studios. The whole app takes the colours of the one you are in. */
export interface World {
  name: string; bg: string; hi: string; lo: string; ink: string; big: string;
  body: string; rough: number; metal: number; /** hand-worked dents */ dent: number; /** stone speckle */ grain: number;
  kit: string; paint: string; env: number; key: number; shade: string;
}
export const WORLDS: Record<Tier, World> = {
  white: { name: 'Clay', bg: '#E4532A', hi: '#F2744B', lo: '#B83A17', ink: '#1E0A04', big: '#FFE6D3', body: '#D9825A', rough: 0.78, metal: 0, dent: 1, grain: 0.15, kit: '#FFEBDC', paint: '#FFF4EA', env: 0.62, key: 2.5, shade: '#5E1604' },
  green: { name: 'Plaster', bg: '#2B4CF0', hi: '#4D6CFF', lo: '#1A2FB4', ink: '#FFFFFF', big: '#FFFFFF', body: '#F1ECE3', rough: 0.86, metal: 0, dent: 0.4, grain: 0.05, kit: '#141F6E', paint: '#FF5B35', env: 0.60, key: 2.3, shade: '#0A1466' },
  yellow: { name: 'Stone', bg: '#FFC21C', hi: '#FFD75E', lo: '#E39B00', ink: '#1E1602', big: '#FFFFFF', body: '#A3A29E', rough: 0.72, metal: 0, dent: 0.25, grain: 0.34, kit: '#23211D', paint: '#E4532A', env: 0.7, key: 2.6, shade: '#6E4300' },
  blue: { name: 'Bronze', bg: '#0D5E48', hi: '#177C61', lo: '#063F30', ink: '#FBF1DB', big: '#F2D9A2', body: '#A8652B', rough: 0.34, metal: 1, dent: 0.3, grain: 0.1, kit: '#F3E6CB', paint: '#7BE0BD', env: 1.25, key: 2.2, shade: '#011C14' },
  red: { name: 'Steel', bg: '#FF4A86', hi: '#FF7BA7', lo: '#DB2464', ink: '#22020E', big: '#FFFFFF', body: '#C9CED6', rough: 0.17, metal: 1, dent: 0.12, grain: 0, kit: '#1F1420', paint: '#FFE14A', env: 1.35, key: 2.0, shade: '#70052C' },
  max: { name: 'Gold', bg: '#12100C', hi: '#3A2F1A', lo: '#000000', ink: '#FFEBB8', big: '#FFC94D', body: '#F0AE35', rough: 0.2, metal: 1, dent: 0.1, grain: 0, kit: '#15130F', paint: '#FFFFFF', env: 1.6, key: 2.4, shade: '#000000' },
};
export const WORLD_ORDER: Tier[] = ['white', 'green', 'yellow', 'blue', 'red', 'max'];
