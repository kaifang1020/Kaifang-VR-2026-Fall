# A Room That Only Has "Now" (HW11)

## What I wanted to make

A real room only has *now*. Once a cup breaks, the moment before it is gone, and
the room keeps no trace of how things got to be the way they are. I wanted to
decorate my real room with virtual objects that give it a **timeline**, so that
the past of the room becomes something you can see and touch.

The idea comes from the way Christopher Nolan handles time, in *Tenet* and
*Interstellar*. I planned three ways for the room to show its time:

1. **Inverted.** As in *Tenet*: some objects run backward while you and the
   rest of the room run forward. The effect is already there before its cause:
   a broken cup on the floor, paint on the wall. You reach out, and the cup
   comes back together and rises into your hand, or the paint gathers off the
   wall and flies back to you. The point is the *contrast*. One thing goes
   backward in a room that keeps going forward, so it reads as **inversion**,
   not as a video played in reverse.
2. **Unfolded.** As in the tesseract in *Interstellar*: the room's past moments
   laid out in space, so you can walk along time the way you walk along a
   shelf.
3. **Side by side.** Two versions of the same room, at different moments,
   visible at once, so the time difference between them is something you see.

This version builds the first one only, and even that only partly reaches the
feeling I wanted (see *What is still missing*).

## What is built

Two scenes, both in passthrough, both sized to my real room (a small study room:
4'9" × 7'9" × 9'7", with a 29" desk along the front wall and a shelf above it).

**myroom: fitting the virtual room to the real one.** It shows transparent walls
and bright edges.
- Put a controller on a floor corner and press A/X, then do the same on the next
  corner. The room snaps into place, and the distance between the corners
  replaces the rough measurement.
- A third corner measures the other side.
- The sticks fine-tune the fit, as the assignment suggests.
- The fit is saved, and every other scene uses it.

**inverted: the room's timeline.** The scene records the whole state of the room
on every physics step, so it can run backward.
- **Inverted objects in a forward world.** When you enter, a cup already lies
  broken on the floor and pink paint is already splattered on the front wall.
  - *The cup:* hold your hand over the shards and pull the trigger. The shards
    turn blue, jump up, fly together into a cup, and the cup rises into your
    hand.
  - *The paint:* point at it and pull the trigger. It gathers off the wall into
    a ball and flies back into your hand, and the wall is clean again.
  - *Meanwhile:* the clock on the wall and everything else keep going forward.
  - *Again:* let go or throw, and the object breaks or splats again; catch it
    again, as many times as you like. A thrown paint ball flies straight, like a
    bullet, so it reaches the wall instead of dropping onto the desk.
- **The whole room inverted.** Hold the left trigger and everything in the room
  runs backward, including the clock, and the walls turn blue. Let go and time
  runs forward again from that moment; the old future is gone.
- **The real furniture.** The virtual objects stand on the real desk and the
  real shelf. Those are only drawn faintly, because you see the real ones
  through the headset. If things float or sink, lay a controller flat on the
  desk and press A: the desk is known to be 29" high, so this corrects the
  height of the whole room.

## Running it

1. Start the course server (`sh start18.sh`) and open the printed address on
   the headset, in the same Wi-Fi.
2. Choose **myroom** and touch two or three floor corners. Start with the
   corners of the wall the desk stands against: that wall is the *front*.
3. Choose **inverted**.

| In the headset | |
|---|---|
| Point at the paint, or hold your hand over the shards, then pull the right trigger | catch it: it runs backward into your hand |
| Right trigger near a thing, then let go | grab it, then throw it |
| Hold the left trigger | the whole room runs backward; the left stick sets the speed |
| A or X with the controller flat on the desk | fix the height of the room |

On a desktop: `C` catches or drops the cup, `V` catches the paint or throws it,
`P` pushes the cup off the desk, `T` throws a book, `B` throws a ball, and
holding `R` inverts the room (`Shift+R` runs it three times as fast).

## How it works

- `roomFit.js`: the room's size, its walls, and fitting it from touched corners
  or with the sticks. Pure functions.
- `timeline.js`: the room's memory. It records a snapshot every step and can
  rewind through them, or cut the future and resume.
- `physics.js`: gravity, bounces, the desk and shelf as surfaces, a cup that
  breaks, and a paint ball that splats.
  - *Fixed bodies:* every piece (the shards, the paint drops) exists from the
    start, inactive. So every snapshot has the same length and can be put back
    exactly.
  - *Same every time:* breaks use seeded random numbers, so the same throw
    breaks the same way.
- `catchFall.js`: catching an inverted object. A break is recorded from the
  moment the object is let go until the last piece lies still. Catching plays
  only that object's pieces backward through the recording.
  - *Into the hand:* the path is bent toward your hand, so the object ends
    exactly in it.
  - *Nothing else moves:* every other object keeps following the forward
    physics.

There are 49 tests (`node --test js/scenes/hw11/*.test.mjs`). They check:
- the room fit;
- that rewinding puts a broken cup back together;
- that the first frame of a catch does not jump;
- that a caught object ends exactly in the hand;
- that catching one thing leaves the rest of the room alone.

## What is still missing

The inversion works, but it is not yet as explicit as the scenes in the film.
These are what I think would close the gap:

- **Sound played backward.** Much of the inverted feeling in *Tenet* comes from
  sound: the in-breath before a shatter, the "click" of a cup closing.
- **Your own inverted self.** A blue, transparent replay of your own head and
  hands moving backward, doing what you just did.
- **The real room taking part.** At the moment only the virtual objects invert.
  The walls change only by a tint, and the real furniture does not hide virtual
  objects behind it.
- **The other two parts of the plan:** the room's past unfolded in space, and
  two moments of the room side by side.

Measured in my study room only. The desk height correction and the
straight-flying paint ball have been tested in a browser simulation but not yet
in the headset.
