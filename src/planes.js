// The hangar. spd scales course speed, rr/pr = full-stick roll and pitch rate (rad/s),
// stab = how strongly it wants to level its own wings (0 = stays exactly where you put it),
// hull = hits you can take, bst = boost tank size.
export const PLANES = [
  { m: 'trainer', name: 'OLD DUSTY', d: 'TIRED HIGH-WING TRAINER. STABLE, SLOW TO ROLL.', $: 0, spd: 1, rr: 3.1, pr: 1.75, stab: .9, hull: 3, bst: 1, prop: [0, 5.4, 33.2], tail: -4 },
  { m: 'biplane', name: 'DOUBLE DECKER', d: 'TWICE THE WINGS. TURNS ON A DIME.', $: 1500, spd: 1.04, rr: 4, pr: 2.15, stab: .5, hull: 4, bst: 1.15, prop: [0, 7.5, 29.6], tail: -4 },
  { m: 'racer', name: 'RAZOR 300', d: 'PURE AEROBAT. ROLLS LIKE A DRILL, FORGIVES NOTHING.', $: 6000, spd: 1.12, rr: 6.6, pr: 2.5, stab: 0, hull: 3, bst: 1.3, prop: [0, 7.1, 33.4], tail: -4.2 },
  { m: 'warbird', name: 'SILVER FOX', d: 'RESTORED WARBIRD. FAST AND TOUGH, HEAVY ON THE STICK.', $: 16000, spd: 1.24, rr: 4.6, pr: 2.25, stab: .3, hull: 5, bst: 1.6, prop: [0, 7.7, 37.4], tail: -4.6, gear: 1 },
  { m: 'jet', name: 'COMET', d: 'A TINY JET WITH NO BUSINESS BEING THIS QUICK.', $: 42000, spd: 1.36, rr: 6.2, pr: 2.7, stab: .1, hull: 4, bst: 2, tail: -4.8, gear: 1 },
];
