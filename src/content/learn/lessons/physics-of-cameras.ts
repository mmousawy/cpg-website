import type { LearnLesson } from '../types';

export const physicsOfCamerasLesson: LearnLesson = {
  slug: 'physics-of-cameras',
  title: 'The physics of cameras',
  summary:
    'How light, a lens, and a sensor turn a scene into a picture — from camera obscura to focus, diffraction, and motion.',
  slides: [
    {
      kind: 'title',
      title: 'The physics of cameras',
      subtitle: 'Light, a lens, and a surface that records it',
    },
    {
      kind: 'prose',
      heading: 'A dark box and a hole',
      paragraphs: [
        'Light through a small opening into a dark box projects an image of the world onto the opposite wall. The picture is upside down, but every point in the scene lines up with one spot on that wall.',
        'That camera obscura idea is still at the heart of film and digital photography: trap light, form an image, record it.',
      ],
    },
    {
      kind: 'prose',
      heading: 'Why a pinhole is sharp and slow',
      paragraphs: [
        'A pinhole lets only one narrow bundle of rays through for each point in the scene, so the image stays sharp. The hole is tiny, though, so little light gets in — exposures are long and the scene has to stay still.',
        'Open the hole wider and the image brightens, but rays from the same scene point spread across a smudge. You trade sharpness for speed.',
      ],
    },
    {
      kind: 'prose',
      heading: 'A lens lets the hole be larger',
      paragraphs: [
        'A lens bends rays so light from one object point can meet again at one point on the sensor. You can use a much larger opening and still keep the image sharp for the distance you focus on.',
        'Shorter exposure times follow: the camera can be handheld, and the sensor collects enough light in a fraction of a second.',
      ],
    },
    {
      kind: 'bullets',
      heading: 'Words on the diagram',
      items: [
        'Object — what you photograph in the scene.',
        'Image — the pattern of light on the sensor.',
        'Optical axis — the straight line through the center of the lens.',
        'Focal length — how strongly the lens bends light (and how wide the view feels).',
        'Real image — rays actually cross so the sensor can record it.',
      ],
    },
    {
      kind: 'prose',
      heading: 'Two rays that draw the picture',
      paragraphs: [
        'Picture a ray from a distant point that enters the lens parallel to the axis. After the lens, that ray passes through the focal point on the image side.',
        'A second ray through the center of the lens barely bends. Where those rays meet is where that object point lands on the sensor — and the ray diagram playground builds the rest.',
      ],
    },
    {
      kind: 'interactive',
      heading: 'Ray diagram playground',
      interactiveId: 'thin-lens-rays',
    },
    {
      kind: 'prose',
      heading: 'What “in focus” means',
      paragraphs: [
        'Focus means rays from one object point converge on the same spot on the sensor, no matter which part of the lens they passed through. Move the subject closer or farther and those angles change — you refocus so the image plane lands on the sensor again.',
        'Nearby distances can share sharpness over a range — depth of field. Outside that band, blur is bokeh; the dedicated focus lesson goes deeper there.',
      ],
    },
    {
      kind: 'bullets',
      heading: 'Why real lenses are more than one piece of glass',
      items: [
        'Spherical aberration — rays through the edge of a simple lens bend differently than rays through the center.',
        'Chromatic aberration — blue bends more than red, so colored edges can fringe unless the design cancels them.',
        'Stopping down blocks the worst rays; multi-element designs correct what is left. Zoom lenses juggle more trade-offs than primes.',
      ],
    },
    {
      kind: 'prose',
      heading: 'Stopping down too far',
      paragraphs: [
        'Light behaves as a wave. At very small apertures, diffraction spreads each point into a soft disk and caps fine detail even when the lens is perfect.',
        'In practice you pick an aperture sweet spot: open enough to avoid diffraction, not so wide that aberrations dominate.',
      ],
    },
    {
      kind: 'prose',
      heading: 'Light × time',
      paragraphs: [
        'Total exposure grows with aperture area, how long the shutter stays open, and how bright the scene is. Halve the light by closing the aperture one stop or by halving the shutter time — the same idea either way.',
        'The exposure triangle lesson is where stops, modes, and compensation live. Film at extreme exposures can break this simple rule — reciprocity failure — but day-to-day shooting follows reciprocity.',
      ],
    },
    {
      kind: 'prose',
      heading: 'When something moves',
      paragraphs: [
        'If the camera or subject moves while the shutter is open, the image smears along the direction of motion. A fast shutter freezes action; a slow one draws trails and panning blur.',
        'Handheld, a useful starting point is a shutter near one over the focal length in millimeters — physics of motion during the exposure, not a law carved in stone.',
      ],
    },
    {
      kind: 'prose',
      heading: 'From silver grains to a sensor',
      paragraphs: [
        'Film stores light in silver-halide crystals: bigger grains catch more light but look grainier. Digital sensors turn photons into charge in each pixel; more light means a stronger signal and less visible noise.',
        'If detail in the scene is finer than the pixel grid, sharp edges can alias into moiré unless the camera blurs them first — the same sampling idea as in digital audio.',
      ],
    },
    {
      kind: 'bullets',
      heading: 'Takeaways',
      items: [
        'Camera obscura forms the image; a lens makes it bright enough to use.',
        'Focus is rays meeting on the sensor; glass fights aberrations, tiny apertures fight diffraction.',
        'Exposure is how much light you collect in time — next up, the exposure triangle.',
        'Anything that moves during the exposure becomes blur in the frame.',
      ],
    },
  ],
};
