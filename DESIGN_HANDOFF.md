# Design handoff

Everything visual can change without touching how the app works. Start with `src/styles/tokens.css`.

## How the visuals are organised

| What | Where |
| --- | --- |
| Colors, shadows, fonts, timings, the Evening theme | `src/styles/tokens.css` |
| Base elements, form fields, tooltips, shared motion | `src/styles/index.css` |
| Slide paper, drawing strokes, page turns | `src/styles/reader.css` |
| Nib's movement | `src/styles/nib.css` |
| Buttons, dialogs, menus, switches, segmented controls | `src/components/ui/index.tsx` |
| Nib's shape | `src/components/companion/Nib.tsx` |
| Shapes of circles, arrows, underlines, labels | `src/components/teaching/shapes.ts` |

Logic lives in `src/features` and `src/stores`. Files there contain no styling. Components read from the stores and draw.

## Screens and their components

| Screen | Component |
| --- | --- |
| First launch | `onboarding/Onboarding` |
| Courses, one course | `library/LibraryPage`, `library/CoursePage` |
| Adding files | `library/ImportDialog` |
| Reader | `reader/ReaderPage`, made of `SlideStage` (slide and layers), `Bars` (top and bottom), `Panels` (notes, all slides, find) |
| Choosing an area | `teaching/SelectLayer` |
| Lesson | `teaching/LessonInk` (drawings on the slide), `teaching/LessonDock` (captions and controls) |
| Nib, menu, speech bubble | `companion/CompanionLayer` |
| Chat, quiz, settings | `companion/ChatPanel`, `quiz/QuizPanel`, `settings/SettingsDialog` |

The layers on a slide, from bottom to top: picture, highlights, kept drawings, search flash, selection shade, lesson drawings, active tool.

All drawings use an SVG that is 1000 units wide, whatever the size on screen. Positions are stored as fractions of the slide, so zooming and resizing never move them.

## Design system

- **Color.** Background `--paper` #FAFAF8, surfaces `--surface` #FFFFFF, accent `--accent` #648FE8. White text sits on `--accent-strong` #4470CC, because #648FE8 is too light for it. Lavender, mint and peach mark secondary meaning. Drawing inks (`--draw-*`) are stronger versions, so they read on slides.
- **Type.** Figtree for the interface, Patrick Hand for words Nib writes on slides, Noto Sans Arabic for Arabic. All are bundled, so nothing loads from the internet.
- **Shape.** Buttons 12px corners, cards 16px, dialogs 22px.
- **Depth.** Three soft shadows. `--shadow-slide` belongs to slides only.
- **Motion.** `--fast` 130ms for hover, `--medium` 240ms for things that appear. Panels use a spring. Reduced motion in the system, or Animation set to None, turns movement off.
- **Rule of thumb.** The slide is the brightest and largest thing in the window. Controls fade while the student reads.

## Nib

Nib is a drop of ink with a golden pen point for a hat. It is one SVG with parts named by class: `body`, `tip`, `eyes`, `lids`, `arm-left`, `arm-right`, `pen`, `cheeks`, `talk`, `dots`, `zz`, `sparks`.

`currentMood()` in `src/stores/companion.ts` picks one mood from what is happening. The mood becomes a class on the SVG, and `nib.css` moves the parts.

| Mood | When | What moves |
| --- | --- | --- |
| idle | Reading | Slow breathing, blinking, the tip sways |
| curious | Menu open, choosing an area, a problem | Bigger eyes, tilted tip |
| listening | Chat open, lesson paused | Leans in |
| thinking | Waiting for the AI | Eyes wander, three dots |
| speaking | Explaining out loud | Mouth moves, the pen writes |
| explaining | Explaining with sound off | The pen writes |
| happy | Right answer, lesson finished | Smiling eyes, arms up a little |
| celebrating | Full quiz marks, chapter finished | Three hops and small sparks |
| resting | Nothing happening for a while | Eyes closed, slow breathing |

**To redraw Nib:** keep the 120 by 128 view box and the class names, and every mood keeps working. **To use Rive or Lottie instead:** replace the inside of `Nib.tsx`. It takes only `mood` and `liveliness`.

**To add a mood:** add it to `Mood` in the store, return it from `currentMood()`, draw its face in `Nib.tsx`, and add its rules to `nib.css`.

## Checklist for improving the look

- [ ] Draw a richer Nib: volume, a softer edge, small changes of posture between moods
- [ ] Give each mood a short way in and out, instead of a straight switch
- [ ] Give empty courses their own small illustrations
- [ ] Design course covers beyond the first slide on a tint
- [ ] Vary stroke width along Nib's circles and arrows, like a real pen
- [ ] Design the first launch as one continuous scene
- [ ] Check every screen in Arabic with a native reader
- [ ] Check contrast again after any color change (text needs 4.5 to 1)
- [ ] Test at 760 by 560, the smallest window
