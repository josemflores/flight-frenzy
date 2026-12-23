// The hangar. spd scales course speed (and trick pay), hnd = steering m/s, agi = response,
// rr = roll rate rad/s, hull = hits you can take, bst = boost tank size.
export const PLANES = [
  { m: 'trainer', name: 'OLD DUSTY', d: 'TIRED HIGH-WING TRAINER. IT FLIES. MOSTLY.', $: 0, spd: 1, hnd: 28, agi: 5, rr: 9, hull: 3, bst: 1, prop: [0, 5.4, 33.2], tail: -4 },
  { m: 'biplane', name: 'DOUBLE DECKER', d: 'TWICE THE WINGS, TWICE THE DRAMA.', $: 1500, spd: 1.06, hnd: 32, agi: 6.5, rr: 11.5, hull: 4, bst: 1.15, prop: [0, 7.5, 29.6], tail: -4 },
  { m: 'racer', name: 'RAZOR 300', d: 'PURPOSE-BUILT AEROBAT. ROLLS LIKE A DRILL.', $: 6000, spd: 1.14, hnd: 37, agi: 8.5, rr: 15, hull: 3, bst: 1.3, prop: [0, 7.1, 33.4], tail: -4.2 },
  { m: 'warbird', name: 'SILVER FOX', d: 'RESTORED WARBIRD. LOUD, FAST, TOUGH.', $: 16000, spd: 1.24, hnd: 37, agi: 7.5, rr: 12.5, hull: 5, bst: 1.5, prop: [0, 7.7, 37.4], tail: -4.6, gear: 1 },
  { m: 'jet', name: 'COMET', d: 'A TINY JET WITH NO BUSINESS BEING THIS QUICK.', $: 42000, spd: 1.36, hnd: 42, agi: 9.5, rr: 16, hull: 4, bst: 2, tail: -4.8, gear: 1 },
];
