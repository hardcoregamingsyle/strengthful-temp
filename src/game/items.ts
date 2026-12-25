import type { Item, ItemSlot, Rarity } from '../types';

const make = (slot: ItemSlot, rows: [string, string, Rarity, string][]): Item[] =>
  rows.map(([id, name, rarity, value]) => ({ id: `${slot}-${id}`, slot, name, rarity, value }));

export const ITEMS: Item[] = [
  ...make('bar', [
    ['chalk', 'Chalk white', 'common', '#e8e6df'],
    ['moss', 'Moss', 'common', '#5f8f4e'],
    ['ocean', 'Ocean', 'common', '#2f7dc1'],
    ['ember', 'Ember', 'rare', '#e0341a'],
    ['aurora', 'Aurora', 'rare', '#16a88c'],
    ['violet', 'Violet storm', 'epic', '#5b21d6'],
    ['gold', 'Competition gold', 'legendary', '#dba41c'],
  ]),
  ...make('floor', [
    ['slate', 'Ink', 'common', '#15171c'],
    ['clay', 'Rust', 'common', '#c2451e'],
    ['forest', 'Jade', 'rare', '#12a06b'],
    ['dusk', 'Magenta', 'rare', '#e0238f'],
    ['deep', 'Electric blue', 'epic', '#1746ff'],
    ['summit', 'Sunrise', 'legendary', '#ff8a00'],
  ]),
  ...make('trail', [
    ['dust', 'Chalk dust', 'common', '#d9d6cc'],
    ['lime', 'Lime', 'common', '#b7f34a'],
    ['flare', 'Flare', 'rare', 'linear-gradient(90deg,#ffd200,#f7971e)'],
    ['frost', 'Frost', 'epic', 'linear-gradient(90deg,#e0ffff,#4facfe)'],
    ['prism', 'Prism', 'legendary', 'linear-gradient(90deg,#ff5f6d,#ffc371,#47e5bc,#6a5cff)'],
  ]),
  ...make('title', [
    ['starter', 'Starter', 'common', 'Starter'],
    ['regular', 'Regular', 'common', 'Regular'],
    ['steady', 'Steady', 'common', 'Steady'],
    ['earlybird', 'Early bird', 'rare', 'Early bird'],
    ['ironwill', 'Iron will', 'rare', 'Iron will'],
    ['formfirst', 'Form first', 'epic', 'Form first'],
    ['maxbound', 'Bound for MAX', 'legendary', 'Bound for MAX'],
  ]),
  ...make('sound', [
    ['steel', 'Steel', 'common', 'steel'],
    ['wood', 'Wood block', 'rare', 'wood'],
    ['synth', 'Synth', 'rare', 'synth'],
    ['drum', 'Drum', 'epic', 'drum'],
  ]),
];

export const itemPrice = (item: Item): number =>
  ({ common: 60, rare: 150, epic: 400, legendary: 1000 })[item.rarity];
