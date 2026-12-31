# Learnora science pilot kit

Status on 31 December 2026: **no pilot has been run**. There is no evidence yet that Learnora improves learning. This kit is what is needed to find out. Nothing in it is approved by the Department of Basic Education (DBE), and the practicals are not CAPS-certified.

| File | Use |
|---|---|
| `README.md` | The protocol |
| `records.md` | Permission forms, data rules, observation sheets, incident and cost records |
| `metrics.sql` | Numbers from Learnora's own records |
| `../../../scripts/pilot/analyse.mjs` | Analysis of the test marks |
| `presentation.md` | The outline for a department, with gaps marked where evidence is still missing |

## Questions

1. Do learners who use Learnora practicals gain more on a written practical-science test than learners taught as usual?
2. Can they write a hypothesis, control variables and plan a method better?
3. Does it carry over to a **real** bench?
4. Can teachers run it with the devices, power and connection they have?
5. What does it cost for each active learner?

## Design

- **Schools:** at least 6, so that schools and not only learners can be compared. Include rural public schools, schools without a laboratory and at least one better-resourced school. Record province, laboratory, power, connection and devices on the school page in Learnora.
- **Classes:** in each school, one class uses Learnora and one parallel class is taught as usual. Choose by lot who goes first. The second class gets Learnora after the pilot, so no learner is left out for good.
- **Size:** settle the number with a statistician before starting. As a rough guide only: to detect a medium difference (0.5 of a standard deviation) with 80% power needs about 64 learners in each group if learners were independent. They are not, since classmates are alike. With 30 in a class and an intraclass correlation of 0.15 that number grows about 5.4 times (1 + 29 × 0.15), to about 345 in each group. A smaller pilot can test the method and the logistics, but not settle question 1.
- **Length:** 8 school weeks, three to five practicals, inside the school's own plan.

## Steps

| When | What | Who |
|---|---|---|
| 8 weeks before | Permission from the provincial department and each school. Ethics approval if a university takes part. | Pilot lead |
| 6 weeks before | A physical sciences subject adviser reviews the chosen practicals against CAPS and signs the list. | Subject adviser |
| 4 weeks before | Consent from parents or guardians, assent from learners. | Schools |
| 3 weeks before | Check every device: Science practicals, This device, Check, then Save the laboratory on this device. | School |
| 2 weeks before | Teachers finish the five training modules and one lesson with "Show the whole class". | Teachers |
| Week 0 | Test form **A**, both classes, same day, on paper, with codes. | An outside invigilator |
| Weeks 1 to 7 | Practicals. An observer sees at least two lessons in each class. | Teachers, observer |
| Week 8 | Test form **B**, both classes. A real-bench task (below). | Outside invigilator |
| 6 weeks later | Test form **C**. | Outside invigilator |

Print the tests under Science practicals, Class tests. All three forms ask the same things in a different order, so writing them again helps everyone a little. That is why the comparison class matters. Do not give learners the answers until form C is written. Markers must not know which class a script came from; have two people mark a fifth of the scripts and compare.

## The real-bench task

Each learner, or a random 10 in each class, does one short task with **real** apparatus that they have not met in Learnora in that exact form, for example finding the resistance of an unknown resistor, or the spring constant of a rubber band. An observer who does not know the class scores it from 0 to 2 on each line:

1. Sets up safely and correctly.
2. Reads the instrument to the right precision.
3. Changes one thing at a time.
4. Takes enough readings over a sensible range.
5. Draws a graph with labels, units and a best-fit line.
6. Gives a conclusion that follows from the readings.

## Analysis

Fixed before the first test is written. Main result: the extra gain (form B minus form A) of the Learnora class. Everything else is supporting.

```
node scripts/pilot/analyse.mjs marks.csv
```

It gives each group's gain, the extra gain with a 95% range, the effect size, how much is kept on form C, and plain warnings about absent learners, unequal starts and too few schools. Report every result, also a poor one. Report learners who left.

## When to stop

Stop in a school at once if a learner is harmed or distressed, if personal information gets out, or if the school asks. Stop using a practical if its science is found to be wrong, and tell every school.

## What would count as ready to grow

Agree on these with the department first. A starting proposal: the 95% range of the extra gain lies above 0; the real-bench score is no worse than the comparison class; at least 80% of started practicals are handed in; at least 95% of those can be checked by the server; at least 70% of the teachers set work without help in the last two weeks.
