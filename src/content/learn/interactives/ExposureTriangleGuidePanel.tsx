'use client';

import clsx from 'clsx';
import { useEffect, useId, useState, type ReactNode } from 'react';

import LearnOutlineChevron from '@/components/learn/LearnOutlineChevron';
import {
  LEARN_OPTIMAL_APERTURE_INDEX,
  LEARN_VIGNETTE_CLEAR_APERTURE_INDEX,
} from '@/lib/learn/apertureFocus';
import type { LearnFocusPlane } from '@/lib/learn/focusPlane';
import {
  EXPOSURE_TRIANGLE_GOALS,
  exposureChecklistForGoal,
  type ExposureTriangleGoalId,
} from '@/lib/learn/exposureTriangleGoals';
import { SHARP_BIRDS_SHUTTER_SEC } from '@/lib/learn/shutterMotionBlur';

import CheckMiniSVG from 'public/icons/check-mini.svg';
import WarningMicroSVG from 'public/icons/warning-micro.svg';

export type { ExposureTriangleGoalId } from '@/lib/learn/exposureTriangleGoals';
export type ExposureGuideSectionId = 'aim' | 'aperture' | 'shutter' | 'iso';

type ExposureTriangleGuidePanelProps = {
  goal: ExposureTriangleGoalId;
  onGoalChange: (goal: ExposureTriangleGoalId) => void;
  f: number;
  fIndex: number;
  shutterLabel: string;
  shutterSec: number;
  iso: number;
  exposureHint: string;
  focusPlane: LearnFocusPlane;
  activeControl: ExposureGuideSectionId | null;
};

function apertureNow(f: number, fIndex: number): string {
  if (fIndex === 0) {
    return `f/${f} is wide open: more light, a softer background, and some corner shading.`;
  }
  if (fIndex < LEARN_VIGNETTE_CLEAR_APERTURE_INDEX) {
    return `f/${f} is a wide opening: more light, a softer background, and some corner shading.`;
  }
  if (fIndex < LEARN_OPTIMAL_APERTURE_INDEX) {
    return `f/${f} keeps more of the scene sharp while still letting in a useful amount of light.`;
  }
  if (fIndex === LEARN_OPTIMAL_APERTURE_INDEX) {
    return `f/${f} is the sweet spot in this scene: the subject and background stay evenly sharp.`;
  }
  return `f/${f} is stopped down. Depth stays deep, but diffraction starts to soften the whole frame.`;
}

function shutterNow(shutterLabel: string, shutterSec: number): string {
  if (shutterSec <= SHARP_BIRDS_SHUTTER_SEC) {
    if (shutterSec === SHARP_BIRDS_SHUTTER_SEC) {
      return '1/500 is already fast enough for the birds.';
    }
    return `${shutterLabel} is faster than 1/500. The birds stay sharp.`;
  }
  return `${shutterLabel} is slower than 1/500, so the birds look blurry. Use 1/500 or a faster shutter speed if you want them sharp.`;
}

function isoNow(iso: number): string {
  if (iso <= 200) {
    return `ISO ${iso} keeps the picture clean. Raise it only when aperture and shutter speed cannot give you enough light.`;
  }
  if (iso <= 800) {
    return `ISO ${iso} brightens the scene, and a little grain is starting to show in the shadows.`;
  }
  return `ISO ${iso} is high. The preview will look brighter, and the grain will be easy to see.`;
}

function StatusMark({ tone }: { tone: 'ok' | 'warn' }) {
  if (tone === 'ok') {
    return (
      <CheckMiniSVG
        className="mt-0.5 size-4 shrink-0 text-primary"
        aria-hidden
      />
    );
  }
  return (
    <WarningMicroSVG
      className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
      aria-hidden
    />
  );
}

function GoalRow({
  ok,
  children,
}: {
  ok: boolean;
  children: ReactNode;
}) {
  return (
    <li
      className="flex items-start gap-2"
    >
      <StatusMark
        tone={ok ? 'ok' : 'warn'}
      />
      <span
        className="min-w-0"
      >
        {children}
      </span>
    </li>
  );
}

function ExposureGoalPicker({
  goal,
  onGoalChange,
}: {
  goal: ExposureTriangleGoalId;
  onGoalChange: (goal: ExposureTriangleGoalId) => void;
}) {
  const headingId = useId();
  return (
    <div
      className="rounded-lg border border-border-color bg-background-light px-3 py-2.5"
      aria-labelledby={headingId}
    >
      <p
        id={headingId}
        className="text-xs font-semibold uppercase tracking-wide text-foreground"
      >
        Goal
      </p>
      <div
        className="mt-2 flex flex-col gap-2"
      >
        {EXPOSURE_TRIANGLE_GOALS.map((entry) => {
          const selected = goal === entry.id;
          return (
            <button
              key={entry.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onGoalChange(entry.id)}
              className={clsx(
                'w-full rounded-lg border-2 p-2.5 text-left transition-colors',
                selected
                  ? 'border-primary bg-primary/5'
                  : 'border-border-color hover:border-border-color-strong',
              )}
            >
              <div
                className="flex items-start gap-2"
              >
                <div
                  className={clsx(
                    'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2',
                    selected ? 'border-primary' : 'border-border-color-strong',
                  )}
                  aria-hidden
                >
                  {selected ? (
                    <div
                      className="size-2 rounded-full bg-primary"
                    />
                  ) : null}
                </div>
                <div
                  className="min-w-0"
                >
                  <span
                    className="block text-sm font-medium"
                  >
                    {entry.title}
                  </span>
                  <span
                    className="mt-0.5 block text-xs text-foreground/50"
                  >
                    {entry.description}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ExposureGoalChecklist({
  goal,
  fIndex,
  shutterSec,
  iso,
  exposureHint,
  focusPlane,
}: {
  goal: ExposureTriangleGoalId;
  fIndex: number;
  shutterSec: number;
  iso: number;
  exposureHint: string;
  focusPlane: LearnFocusPlane;
}) {
  const items = exposureChecklistForGoal(goal, {
    exposureHint,
    fIndex,
    shutterSec,
    iso,
    focusPlane,
  });

  return (
    <div
      className="mt-3 rounded-lg border border-border-color bg-background-light px-3 py-2.5"
      aria-labelledby="learn-exposure-checklist-heading"
      aria-describedby="learn-exposure-checklist-legend"
    >
      <p
        id="learn-exposure-checklist-heading"
        className="text-xs font-semibold uppercase tracking-wide text-foreground"
      >
        Checklist
      </p>
      <p
        id="learn-exposure-checklist-legend"
        className="mt-1 text-xs leading-snug text-foreground/65"
      >
        Checks mean you meet the goal. Warnings mean you do not.
      </p>
      <ul
        className="mt-2.5 flex flex-col gap-2 text-sm leading-relaxed text-foreground/85"
      >
        {items.map((item) => (
          <GoalRow
            key={item.id}
            ok={item.ok}
          >
            {item.label}
          </GoalRow>
        ))}
      </ul>
    </div>
  );
}

function aimCopyForGoal(goal: ExposureTriangleGoalId): { paragraphs: string[] } {
  if (goal === 'shallow-dof') {
    return {
      paragraphs: [
        'Open the aperture wide (f/2.8 or wider) and keep focus on the foreground figure so the hills and sky fall soft.',
        'Keep exposure balanced: if you open up a stop, take it back with shutter speed or ISO so the histogram stays neutral.',
      ],
    };
  }
  if (goal === 'waterfall-silk') {
    return {
      paragraphs: [
        'Use a slow shutter (1/15 second or longer) to turn falling water into smooth streaks. A tripod mindset: blur motion, not camera shake.',
        'Balance exposure after you pick the shutter speed. Watch the waterfall on the right turn from frozen spray into smooth streaks.',
      ],
    };
  }
  return {
    paragraphs: [
      'For this scene, stay near a neutral baseline: the histogram should sit off both edges, and the preview should read as a normal daylight picture.',
      'The starting point is f/5.6, 1/500, ISO 400. If you change one control by a stop, give that stop back with one of the others so brightness stays put, then choose the look you want.',
    ],
  };
}

function GuideSection({
  id,
  title,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const panelId = `${id}-panel`;

  return (
    <div
      className="border-b border-border-color last:border-b-0"
    >
      <button
        type="button"
        className="flex w-full items-center gap-2 py-2.5 text-left text-sm font-medium text-foreground hover:text-primary"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
      >
        <LearnOutlineChevron
          open={open}
        />
        <span
          className="min-w-0"
        >
          {title}
        </span>
      </button>
      <div
        id={panelId}
        className={clsx(
          'grid min-h-0 transition-[grid-template-rows,opacity] duration-200 ease-in-out motion-reduce:transition-none',
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
        aria-hidden={!open}
      >
        <div
          className="min-h-0 overflow-hidden"
        >
          <div
            className="flex flex-col gap-2 pb-3 text-sm leading-relaxed text-foreground/85"
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ExposureTriangleGuidePanel({
  goal,
  onGoalChange,
  f,
  fIndex,
  shutterLabel,
  shutterSec,
  iso,
  exposureHint,
  focusPlane,
  activeControl,
}: ExposureTriangleGuidePanelProps) {
  const headingId = useId();
  const [open, setOpen] = useState<Record<ExposureGuideSectionId, boolean>>({
    aim: false,
    aperture: false,
    shutter: false,
    iso: false,
  });

  useEffect(() => {
    if (!activeControl || activeControl === 'aim') return;
    setOpen((current) => (
      current[activeControl] ? current : { ...current, [activeControl]: true }
    ));
  }, [activeControl]);

  const toggle = (id: ExposureGuideSectionId) => {
    setOpen((current) => ({ ...current, [id]: !current[id] }));
  };

  const aimCopy = aimCopyForGoal(goal);

  return (
    <aside
      className="min-w-0 lg:w-80 lg:max-w-[min(100%,22rem)] lg:shrink-0"
      aria-labelledby={headingId}
    >
      <p
        id={headingId}
        className="mb-2 text-xs font-semibold uppercase tracking-wide text-foreground"
      >
        Exposure guide
      </p>
      <ExposureGoalPicker
        goal={goal}
        onGoalChange={onGoalChange}
      />
      <ExposureGoalChecklist
        goal={goal}
        fIndex={fIndex}
        shutterSec={shutterSec}
        iso={iso}
        exposureHint={exposureHint}
        focusPlane={focusPlane}
      />
      <div
        className="mt-3 flex max-h-none flex-col rounded-lg border border-border-color lg:max-h-[22rem] lg:overflow-y-auto"
      >
        <GuideSection
          id="learn-exposure-guide-aim"
          title="This goal"
          open={open.aim}
          onToggle={() => toggle('aim')}
        >
          {aimCopy.paragraphs.map((paragraph) => (
            <p
              key={paragraph.slice(0, 40)}
            >
              {paragraph}
            </p>
          ))}
        </GuideSection>
        <GuideSection
          id="learn-exposure-guide-aperture"
          title="Aperture"
          open={open.aperture}
          onToggle={() => toggle('aperture')}
        >
          <p>
            Aperture is how wide the lens opens, written as an f-number. A smaller number such as f/2.8 is a wider opening and lets in more light.
          </p>
          <p>
            Go wide when you want a soft background. Stop down toward f/8 when you want the subject and the hills sharp together. Past that, the picture can soften from diffraction, and you will need a slower shutter speed or a higher ISO.
          </p>
          <p
            className="text-foreground"
          >
            {apertureNow(f, fIndex)}
          </p>
        </GuideSection>
        <GuideSection
          id="learn-exposure-guide-shutter"
          title="Shutter speed"
          open={open.shutter}
          onToggle={() => toggle('shutter')}
        >
          <p>
            Shutter speed is how long the sensor collects light. A fast shutter speed freezes motion. A slow shutter speed blurs moving birds, and it also needs a steady camera.
          </p>
          <p>
            In this scene, 1/500 is already fast enough for the birds. Anything slower makes them blurry. If the picture goes dark, open the aperture or raise ISO rather than slowing the shutter speed unless you want that blur.
          </p>
          <p
            className="text-foreground"
          >
            {shutterNow(shutterLabel, shutterSec)}
          </p>
        </GuideSection>
        <GuideSection
          id="learn-exposure-guide-iso"
          title="ISO"
          open={open.iso}
          onToggle={() => toggle('iso')}
        >
          <p>
            ISO is how much the camera amplifies the light it already collected. Higher ISO brightens the picture and brings out noise, strongest in the shadows.
          </p>
          <p>
            Go for the lowest ISO that still lets you keep the shutter speed you need. Then use aperture for the depth of field you want.
          </p>
          <p
            className="text-foreground"
          >
            {isoNow(iso)}
          </p>
        </GuideSection>
      </div>
    </aside>
  );
}
