export type Group = 'brown' | 'sky' | 'pink' | 'orange' | 'red' | 'yellow' | 'green' | 'navy';
export type Space =
  | { kind: 'street'; name: string; group: Group; price: number; house: number; rent: number[] }
  | { kind: 'station'; name: string; price: number }
  | { kind: 'utility'; name: string; price: number }
  | { kind: 'tax'; name: string; amount: number }
  | { kind: 'fortune' | 'community' | 'go' | 'jail' | 'parking' | 'gotojail'; name: string };

const st = (name: string, group: Group, price: number, house: number, rent: number[]): Space => ({ kind: 'street', name, group, price, house, rent });

/** Nigerian-themed board. Rent arrays: base, 1-4 houses, hotel. */
export const SPACES: Space[] = [
  { kind: 'go', name: 'Start' },
  st('Mushin', 'brown', 60, 50, [2, 10, 30, 90, 160, 250]),
  { kind: 'community', name: 'Community Purse' },
  st('Oshodi', 'brown', 60, 50, [4, 20, 60, 180, 320, 450]),
  { kind: 'tax', name: 'Income Tax', amount: 200 },
  { kind: 'station', name: 'Lagos Terminus', price: 200 },
  st('Aba', 'sky', 100, 50, [6, 30, 90, 270, 400, 550]),
  { kind: 'fortune', name: 'Fortune' },
  st('Onitsha', 'sky', 100, 50, [6, 30, 90, 270, 400, 550]),
  st('Enugu', 'sky', 120, 50, [8, 40, 100, 300, 450, 600]),
  { kind: 'jail', name: 'Jail' },
  st('Ibadan', 'pink', 140, 100, [10, 50, 150, 450, 625, 750]),
  { kind: 'utility', name: 'Power Company', price: 150 },
  st('Abeokuta', 'pink', 140, 100, [10, 50, 150, 450, 625, 750]),
  st('Ile-Ife', 'pink', 160, 100, [12, 60, 180, 500, 700, 900]),
  { kind: 'station', name: 'Kano Station', price: 200 },
  st('Jos', 'orange', 180, 100, [14, 70, 200, 550, 750, 950]),
  { kind: 'community', name: 'Community Purse' },
  st('Kaduna', 'orange', 180, 100, [14, 70, 200, 550, 750, 950]),
  st('Zaria', 'orange', 200, 100, [16, 80, 220, 600, 800, 1000]),
  { kind: 'parking', name: 'Rest Stop' },
  st('Benin City', 'red', 220, 150, [18, 90, 250, 700, 875, 1050]),
  { kind: 'fortune', name: 'Fortune' },
  st('Warri', 'red', 220, 150, [18, 90, 250, 700, 875, 1050]),
  st('Port Harcourt', 'red', 240, 150, [20, 100, 300, 750, 925, 1100]),
  { kind: 'station', name: 'Rigasa Station', price: 200 },
  st('Calabar', 'yellow', 260, 150, [22, 110, 330, 800, 975, 1150]),
  st('Uyo', 'yellow', 260, 150, [22, 110, 330, 800, 975, 1150]),
  { kind: 'utility', name: 'Water Board', price: 150 },
  st('Asaba', 'yellow', 280, 150, [24, 120, 360, 850, 1025, 1200]),
  { kind: 'gotojail', name: 'Go to Jail' },
  st('Lekki', 'green', 300, 200, [26, 130, 390, 900, 1100, 1275]),
  st('Ikeja', 'green', 300, 200, [26, 130, 390, 900, 1100, 1275]),
  { kind: 'community', name: 'Community Purse' },
  st('Victoria Island', 'green', 320, 200, [28, 150, 450, 1000, 1200, 1400]),
  { kind: 'station', name: 'Abuja Metro', price: 200 },
  { kind: 'fortune', name: 'Fortune' },
  st('Maitama', 'navy', 350, 200, [35, 175, 500, 1100, 1300, 1500]),
  { kind: 'tax', name: 'Luxury Tax', amount: 100 },
  st('Banana Island', 'navy', 400, 200, [50, 200, 600, 1400, 1700, 2000]),
];

export type Card = { text: string } & (
  | { do: 'cash'; amount: number }
  | { do: 'go'; to: number }
  | { do: 'back'; by: number }
  | { do: 'nearest'; what: 'station' | 'utility' }
  | { do: 'jail' }
  | { do: 'free' }
  | { do: 'repairs'; house: number; hotel: number }
  | { do: 'each'; amount: number } // positive: collect from each player
);

export const FORTUNE: Card[] = [
  { text: 'A fast danfo takes you to Start. Collect 200.', do: 'go', to: 0 },
  { text: 'Business trip to Port Harcourt.', do: 'go', to: 24 },
  { text: 'Your cousin is getting married in Ibadan.', do: 'go', to: 11 },
  { text: 'Travel from Lagos Terminus.', do: 'go', to: 5 },
  { text: 'You are invited to a party on Banana Island.', do: 'go', to: 39 },
  { text: 'Catch the next train. Pay double rent if it is owned.', do: 'nearest', what: 'station' },
  { text: 'Your train was cancelled; take the next one. Pay double rent if it is owned.', do: 'nearest', what: 'station' },
  { text: 'Inspect the next utility. If owned, pay ten times your roll.', do: 'nearest', what: 'utility' },
  { text: 'Your savings club pays out 50.', do: 'cash', amount: 50 },
  { text: 'Your building loan matures. Collect 150.', do: 'cash', amount: 150 },
  { text: 'Caught speeding on the expressway. Pay 15.', do: 'cash', amount: -15 },
  { text: 'You forgot your umbrella. Go back three spaces.', do: 'back', by: 3 },
  { text: 'Caught without papers. Go to jail.', do: 'jail' },
  { text: 'A good lawyer. Keep this card to leave jail free.', do: 'free' },
  { text: 'Repair your buildings: 25 per house, 100 per hotel.', do: 'repairs', house: 25, hotel: 100 },
  { text: 'You are elected chair of the club. Pay each player 50.', do: 'each', amount: -50 },
];
export const COMMUNITY: Card[] = [
  { text: 'Market day bonus: go to Start and collect 200.', do: 'go', to: 0 },
  { text: 'The bank corrects an error. Collect 200.', do: 'cash', amount: 200 },
  { text: 'Hospital bill. Pay 50.', do: 'cash', amount: -50 },
  { text: 'You sell your harvest for 50.', do: 'cash', amount: 50 },
  { text: 'A friend in high places. Keep this card to leave jail free.', do: 'free' },
  { text: 'Wrong place, wrong time. Go to jail.', do: 'jail' },
  { text: 'Holiday savings pay 100.', do: 'cash', amount: 100 },
  { text: 'Tax refund. Collect 20.', do: 'cash', amount: 20 },
  { text: 'It is your birthday. Collect 10 from every player.', do: 'each', amount: 10 },
  { text: 'Insurance pays out 100.', do: 'cash', amount: 100 },
  { text: 'Pay medical fees of 100.', do: 'cash', amount: -100 },
  { text: 'School fees are due. Pay 50.', do: 'cash', amount: -50 },
  { text: 'You consult for a neighbour. Collect 25.', do: 'cash', amount: 25 },
  { text: 'Street repairs: 40 per house, 115 per hotel.', do: 'repairs', house: 40, hotel: 115 },
  { text: 'Second prize in the cooking contest. Collect 10.', do: 'cash', amount: 10 },
  { text: 'You inherit 100.', do: 'cash', amount: 100 },
];
