# One look, storage and controls worked by hand (both labs)

Pictures were checked in software rendering (SwiftShader). Nothing here has been measured on a real phone, tablet or graphics card.

## What changed

| Area | Now | Where |
|---|---|---|
| One picture | ChemLab and all eleven PhysicsLab practicals share one renderer setup: colour grade, motion blur, bench reflection, soft shadows, occlusion, surface scattering | `src/science/stage/{picture,pipeline,look}.ts` |
| Hands | The same modelled hands in both labs. They reach for what is touched, turn with a knob and tilt with a held bottle | `stage/hand.ts` |
| Bottles | Clear glass that shows the contents. Only silver nitrate, which light decomposes, is in brown glass. The label is wrapped on the glass: name, formula, concentration, hazard word and GHS diamonds, all from the content pack. An unknown stays unknown | `chemlab/three/stock.ts`, `models.ts` |
| Apparatus | Hotplate, balance, multimeters, pH meter, stopwatch, power supply, newton meter, light gates, waste can | `stage/objects/*`, `chemlab/three/{models,fittings}.ts` |
| Storage | One cupboard with named shelves, filled from the open practical and nothing else. ChemLab's "Go to item" list uses the same groups | `stage/{store,stock}.ts`, `chemlab/three/fittings.ts` |
| Outside | A school yard in layers, so it shifts as you move. A blind is drawn behind thin springs and strings | `stage/room.ts` |
| Reactions | Bubbles, precipitate, steam, melting ice and mixing colours, as strong as the engine says | `chemlab/three/{liquids,grains}.ts`, `bubbling()` in `engine/lab.ts` |

The electricity cupboard also shows lamps and cells marked "Spare: not needed today": no practical uses a bulb yet.

## Controls

`stage/control.ts` gives a control a kind (`turn`, `slide`, `press`), a range and a step. Dragging right turns up, left turns down; the setting shows in a bubble while held. Only letting go acts, and it asks for the experiment's own action with exactly the value shown. A touch that turns nothing changes nothing. The same settings stay available in the action panel and by keyboard.

| Lab | Worked by hand |
|---|---|
| ChemLab | hotplate knob 0–6, balance TARE, stopwatch, burette tap, gas syringe |
| PhysicsLab | supply voltage, ray-box angle, lens and screen, pendulum angle, air supply |

## The stove

The engine always followed the dial. The fault was the dialog, which opened at 6 when the plate was off; it now opens at the setting in use, or 1. For 50 g of water with 100 g of ice, over one hour:

| Setting | Result |
|---|---|
| 0 | 13 °C |
| 1 | ice gone after 628 s, 82 °C at the end, never boils |
| 2 | boils after 1575 s |
| 3 | boils after 956 s |
| 4 | boils after 694 s |
| 5 | boils after 546 s |
| 6 | boils after 451 s |

`src/chemlab/three/stock.test.ts` checks the order and that setting 1 does not boil it within an hour. `tests/e2e/lab-controls.cjs` turns the stove and supply knobs with a mouse and with touch.

## Pictures (SwiftShader)

![Silver nitrate label](shots/07-chemlab-label.jpg)
![Storage for the ion tests](shots/07-chemlab-storage.jpg)
![Stove](shots/07-chemlab-stove.jpg)
![Ohm's law](shots/07-physicslab-ohm.jpg)
![Hooke's law](shots/07-physicslab-hooke.jpg)
