// The hangar. spd scales course speed, pr/yr/rr = pitch, yaw and roll rate with the key
// held (rad/s), stab = how strongly nearly-level wings settle back to level once you let go of roll,
// hull = hits you can take, bst = boost tank size.
export const PLANES = [
  { m: 'trainer', name: 'OLD DUSTY', d: 'TIRED HIGH-WING TRAINER. STABLE, SLOW TO ROLL.', $: 0, spd: 1, pr: 1.75, yr: 1.15, rr: 3.1, stab: 2, hull: 5, bst: 1, prop: [0, 5.4, 33.2], tail: -4 },
  { m: 'biplane', name: 'DOUBLE DECKER', d: 'TWICE THE WINGS. TURNS ON A DIME.', $: 1500, spd: 1.04, pr: 2.15, yr: 1.45, rr: 4, stab: 1.8, hull: 6, bst: 1.15, prop: [0, 7.5, 29.6], tail: -4 },
  { m: 'racer', name: 'RAZOR 300', d: 'PURE AEROBAT. ROLLS LIKE A DRILL.', $: 6000, spd: 1.12, pr: 2.5, yr: 1.6, rr: 6.6, stab: 1.2, hull: 5, bst: 1.3, prop: [0, 7.1, 33.4], tail: -4.2 },
  { m: 'warbird', name: 'SILVER FOX', d: 'RESTORED WARBIRD. FAST AND TOUGH, HEAVY ON THE STICK.', $: 16000, spd: 1.24, pr: 2.25, yr: 1.35, rr: 4.6, stab: 1.6, hull: 7, bst: 1.6, prop: [0, 7.7, 37.4], tail: -4.6, gear: 1 },
  { m: 'jet', name: 'COMET', d: 'A TINY JET WITH NO BUSINESS BEING THIS QUICK.', $: 42000, spd: 1.36, pr: 2.7, yr: 1.7, rr: 6.2, stab: 1.3, hull: 6, bst: 2, tail: -4.8, gear: 1 },
];
