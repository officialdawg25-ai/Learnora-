# Wiring by hand: the electricity practicals (PL-03, PL-11)

The learner plugs in every lead. Nothing is connected for them, and nothing is connected by being near.

## What decides what

| Part | File | Job |
|---|---|---|
| Circuit solver | `src/physicslab/engine/circuit.ts` | Sockets joined by leads are one node; node voltages are solved exactly for any arrangement. Parts at a dead end carry exactly zero. Finds wiring faults. |
| Practicals | `engine/ohm.ts`, `engine/networks.ts` | Seeded state, meters, fuse, cut-out, readings. They work out from the leads where each meter sits and which network was built. |
| Diagram | `learning/schematic.ts` | Draws the circuit from the leads: series and parallel by reduction, a gap where a loop stops, rails for a bridge. |
| Panel | `ui/CircuitPanel.tsx` | Diagram, circuit check, a button for every socket, list of leads. Enough on its own, by keyboard or without 3D. |
| Bench | `three/WiredScene.ts`, `three/route.ts` | Sockets worked by tap or drag; leads that lie on the bench, go round instruments and lift over each other. |

The scene and the panel only ask for `plug`, `unplug`, `clear-leads`; the engine answers.

## Model and limits

- Leads and a closed switch have no resistance. Supply 0.5 Ω, ammeter 1.0 Ω, voltmeter 10 MΩ.
- Ammeter fuse: 200 mA (PL-03), 500 mA (PL-11). Supply cut-out: 2 A. Both are our choices for a school bench, not a particular product.
- Steady d.c. only: no capacitors, a.c., lamps, contact resistance or heating of leads.
- A lead's path is a routed curve, not cable physics.

## Faults named

No loop, short circuit, ammeter across a component or the supply, voltmeter in the loop, either meter reversed or bypassed, a bypassed resistor, voltmeter spanning the ammeter, a switch that controls nothing, blown fuse, open cut-out. They are not shown in a challenge.

## Polarity

+ and − are given by sign, by word and by colour: on the instruments, on the socket buttons, in lead names and in the diagram. Leads at supply + are red, at supply − black, links between are blue.

## Older saved attempts

They hold `wire-ammeter`, `wire-voltmeter`, `toggle` and `connect`. Those actions now lay the same circuit as leads. 3,000 random old-style attempts (23,925 readings) were run through the previous and the new engines: every displayed reading was the same, and true values differed by less than 3 × 10⁻¹² of a unit. Fixtures from the previous engines are kept in `engine/circuit.test.ts`.

## Checked by

`engine/circuit.test.ts` (textbook circuits, a bridge, charge and energy balance for random wiring, each fault), `learning/schematic.test.ts`, `three/route.test.ts`, and `tests/e2e/physicslab-wiring.cjs` on desktop and at phone size with touch.

Not checked: a real phone or tablet. The CAPS mapping still needs an educator.

## Not built

Variable resistor, ohmmeter, working multimeter selector, lamps, breadboard and oscilloscope.
