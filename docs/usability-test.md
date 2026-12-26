# Usability test of the Lab

Whether the Lab is easy to use is for people to say, not for its makers or an assistant. This is the test to run with them:
one person at a time, 35 to 40 minutes, screen and voice recorded only if they agree. **Nobody has done it yet.**

## Who

At least 5 for finding faults, 12 or more before quoting a score. Mix people who have used a character creator with people
who have not, and let a third of them use a phone. Write down no names: P1, P2 and so on.

## Before each

1. Open the Lab in a private window, so that nothing is remembered. Use the same version for everybody and note its commit.
2. Say: "We test the Lab, not you. Say aloud what you look for. I will not help unless you are stuck for two minutes."
3. Do not name buttons. Read out only the goal.

## Tasks

| # | Goal, read aloud | Done when | Meant to take |
| --- | --- | --- | --- |
| 1 | "Find somebody you would like as the innkeeper of a village." | an innkeeper is on stage | 1 min |
| 2 | "Keep the face. Give them other clothes." | same face, other clothes | 1 min |
| 3 | "Make the nose larger and the shoulders broader." | both changed, by any way | 2 min |
| 4 | "That was too much. Go back two steps." | undone | 20 s |
| 5 | "They lost a fight. Give them a scar over one eye." | patch or blind eye on one side | 2 min |
| 6 | "Have them walk, angry." | walk and the expression | 1 min |
| 7 | "Show me a wolf, darker than this one." | wolf on stage, coat darker | 2 min |
| 8 | "Send me this one, so that I can open it." | link copied or shared | 30 s |
| 9 | "Export it for a game, as small as possible." | packed GLB downloaded | 1 min |

For each write down: done alone, done with help or not done; seconds; wrong turns; what they said.

## After the tasks: effort (NASA-TLX, without weights)

Each from 0 (low) to 100 (high), in steps of 5. For *performance* 0 is perfect and 100 is failure.

| Scale | Question | 0 to 100 |
| --- | --- | --- |
| Mental demand | How much did you have to think? | |
| Physical demand | How much clicking, dragging and reaching? | |
| Temporal demand | How hurried did you feel? | |
| Performance | How well did you do what was asked? | |
| Effort | How hard did you have to work for it? | |
| Frustration | How annoyed or unsure were you? | |

Score: the mean of the six. **Aim: below 43.** From 49 up, the Lab asks too much.

## Then: usability (SUS)

Each from 1 (strongly disagree) to 5 (strongly agree), answered quickly.

1. I think that I would like to use this Lab frequently.
2. I found the Lab unnecessarily complex.
3. I thought the Lab was easy to use.
4. I think that I would need the support of a technical person to be able to use this Lab.
5. I found the various functions in this Lab were well integrated.
6. I thought there was too much inconsistency in this Lab.
7. I would imagine that most people would learn to use this Lab very quickly.
8. I found the Lab very cumbersome to use.
9. I felt very confident using the Lab.
10. I needed to learn a lot of things before I could get going with this Lab.

Score: for 1, 3, 5, 7 and 9 take the answer minus 1; for 2, 4, 6, 8 and 10 take 5 minus the answer; add them up and
multiply by 2.5. **Aim: a mean of 80.3 or more.** 68 is ordinary. With few people, give the range with the mean.

## What the machine must keep to meanwhile

Slow answers spoil both scores. Measure on the device of the test, not on the development machine.

| What | Limit |
| --- | --- |
| Something moves after a press or a drag begins | 100 ms |
| A slider or a drag on the body, from frame to frame | 33 ms |
| Another person on stage | 1 s |
| Export at 2048, packed | 10 s, with its progress shown |

## Afterwards

Sort what went wrong by how many it stopped, not by how loud they were. Mend what stopped two or more, then test with new
people. Keep the numbers here:

| Date | Commit | People | Tasks done alone | TLX | SUS |
| --- | --- | --- | --- | --- | --- |
| | | | | | |
