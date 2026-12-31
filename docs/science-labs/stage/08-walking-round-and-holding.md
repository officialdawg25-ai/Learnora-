# 08 · Walking round the bench, and hands that really hold

## Walking (ChemLab)
- The main bench is 4.4 m long (was 5.2 m). B1 to B8 are 0.5 m apart. The sink moved to the counter under the windows.
- `src/chemlab/three/walk.ts` holds the floor plan: every solid block and how close the learner may come. `step()` slides along furniture and is split into 5 cm parts, so a slow device cannot jump through it. Move furniture in `room.ts` or `fittings.ts` and this list must change with it.
- "Go to item" never ends on top of the bench. Walking and keyboard turning use real elapsed time (capped at 0.12 s per frame).

## Walking (PhysicsLab)
- PhysicsLab opens at its fixed bench view, as before. W A S D or the on-screen pad steps away from it; dragging looks round; "Back to the bench" (or 0) returns. "Look closely" and the storage cupboard also leave walking, and walking on starts from the same spot.
- `src/science/stage/walker.ts` is used by both scene bases (`Stage` and `PhysicsRoomScene`). `floor.ts` holds the collision code, shared with ChemLab. `physicsFloor()` in `room.ts` lists the furniture.
- What hangs over the end of the bench (the trolley's pulley and hanger) is measured from its visible parts when the learner sets off.
- While walking, controls and apparatus more than 1.5 m away cannot be worked by hand; the learner is asked to walk closer.
- The stools are pushed in under the bench.

## Holding
- `src/science/stage/grasp.ts` works a grip out from the item's own outline (`outlineOf` in `hand.ts` measures its meshes in 4 mm slices): the palm comes up to it, each finger closes until it touches, and the thumb takes the closest pose that enters neither the item nor a finger. The hand's mesh is then cut flat at the surface, so no skin is inside the item.
- Wide things are held in both hands. `heldLike()` in `models.ts` lists the odd ones (gas syringe and clamp are turned upright, the pH meter is held by its body).
- Loose contents drawn as an `InstancedMesh` are left out of the outline.
- Grips are prepared one by one while the learner is idle. Close to a wall or cupboard, empty hands are lowered and a held item is drawn in.

## Checks
`walk.test.ts`, `grasp.test.ts`, and `tests/e2e/chemlab-walk.cjs` and `physicslab-walk.cjs` (keyboard; touch with `E2E_PHONE=1`). Vitest now also runs `src/science/**`, which it had been leaving out.
Not checked: a real phone or tablet.
