# Milestone 0 acceptance: 2026-12-05T12:57:22.053Z

Topic: how bees communicate

## CLOSED  (run 20261205-125645-4d7o, cost $0.043)

- PASS  warm-up: answerer ran and finished
- PASS  answerer is closed before the handoff (no process, no listener)
- PASS  run completed
- PASS  A (question-writer) chose to hand off to B (answerer)
- PASS  B was woken by A's handoff
- PASS  only the first step came from a human
- PASS  B started only after A exited (limit 1)
- PASS  B was woken by the dispatcher (it had no process)
- PASS  A wrote 3 questions  (got 3)
- PASS  B answered all 3  (got 3)
- PASS  B finished the run
- PASS  B got A's questions in its packet
- PASS  B started fresh: no trace of its earlier task
- PASS  A's prompt holds only its own packet

**Questions (A):**
```json
[
  "How does the waggle dance of honeybees convey both the direction and distance of a food source relative to the hive?",
  "What role do pheromones play in coordinating colony behavior, such as alarm responses or queen recognition, among honeybees?",
  "How does the round dance differ from the waggle dance, and under what circumstances do forager bees use each one?"
]
```
**Answers (B):**
```json
[
  "During the waggle run, the bee moves forward while waggling her abdomen, and the angle of that run relative to vertical on the comb matches the angle of the food source relative to the sun's azimuth (straight up means fly toward the sun). Distance is encoded mainly in the duration of the waggle run: longer waggle phases mean farther food, roughly on the order of one second per kilometer depending on the bee population. Followers also pick up the scent of the food and of the floral source, which helps them find it once they arrive.",
  "Pheromones are chemical signals that coordinate much of colony life. Alarm pheromone, chiefly isopentyl acetate released near the sting, recruits nestmates to defend and sting. Queen mandibular pheromone (QMP) signals the queen's presence, suppresses worker ovary development and queen rearing, and attracts retinue workers and drones. Other examples include Nasonov pheromone for orientation and swarm clustering, and brood pheromones that regulate worker care and the age at which workers begin foraging.",
  "The round dance is a circular run with frequent reversals and no significant waggle component, so it signals only that food is close (typically within about 50–100 m) and gives little directional information; recruits search nearby using odor cues. The waggle dance, a figure-eight with a straight waggle run, is used for more distant sources and encodes both direction and distance. Many researchers now treat the round dance as a short-distance form of the waggle dance, with a gradual transition as distance increases rather than two strictly separate dances."
]
```

## SLEEPING  (run 20261205-125707-0m1g, cost $0.040)

- PASS  warm-up: answerer ran and finished
- PASS  answerer is sleeping before the handoff (listener alive, idle)  (listener pid 1522)
- PASS  run completed
- PASS  A (question-writer) chose to hand off to B (answerer)
- PASS  B was woken by A's handoff
- PASS  only the first step came from a human
- PASS  B started only after A exited (limit 1)
- PASS  B was woken by its own sleeping listener (same pid as before)  (waker 1522, listener 1522)
- PASS  A wrote 3 questions  (got 3)
- PASS  B answered all 3  (got 3)
- PASS  B finished the run
- PASS  B got A's questions in its packet
- PASS  B started fresh: no trace of its earlier task
- PASS  A's prompt holds only its own packet

**Questions (A):**
```json
[
  "How does the waggle dance of honeybees convey both the direction and distance of a food source relative to the hive and the sun?",
  "What role do pheromones play in coordinating behavior within a honeybee colony, such as alarm responses or queen recognition?",
  "How do scout bees use communication to help a swarm reach consensus when choosing a new nest site?"
]
```
**Answers (B):**
```json
{
  "answers": [
    {
      "question": "How does the waggle dance of honeybees convey both the direction and distance of a food source relative to the hive and the sun?",
      "answer": "A forager performs a figure-eight dance on the vertical comb, and the angle of the central 'waggle run' relative to straight up equals the angle between the food source and the sun's azimuth as seen from the hive. For example, a run 40° right of vertical means fly 40° right of the sun. Distance is encoded mainly by the duration of the waggle run: longer waggling means a farther source, about one second per kilometer, with exact calibration varying by population. Bees also compensate for the sun's movement over time, adjusting the dance angle during long dances."
    },
    {
      "question": "What role do pheromones play in coordinating behavior within a honeybee colony, such as alarm responses or queen recognition?",
      "answer": "Pheromones are chemical signals that regulate much of colony life. Queen mandibular pheromone, spread by workers who groom and contact the queen, signals her presence, suppresses worker ovary development, inhibits rearing of new queens, and helps hold swarms together. Alarm pheromone, mainly isopentyl acetate released near the sting, recruits nestmates to defend and attack, and also marks targets. Other pheromones coordinate orientation and recruitment (Nasonov gland), brood care and worker development (brood pheromone), and foraging age (ethyl oleate)."
    },
    {
      "question": "How do scout bees use communication to help a swarm reach consensus when choosing a new nest site?",
      "answer": "Several hundred scouts search for cavities and report candidate sites with waggle dances on the swarm cluster, dancing longer and more vigorously for better sites, which recruits more scouts to inspect them. Support for weaker sites fades because individual scouts' dancing declines over time, and scouts deliver 'stop signals' (head-butts with a brief vibration) to dancers advertising rival sites. Once enough scouts are present at one site at the same time (a quorum of roughly 20–30 bees), they produce piping signals that prompt the swarm to warm its flight muscles and then fly to the chosen site."
    }
  ]
}
```

**RESULT: PASS**