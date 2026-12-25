'use client';

import clsx from 'clsx';
import { useEffect, useState, type ReactNode } from 'react';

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
import PlusMiniSVG from 'public/icons/plus-mini.svg';
import WarningMicroSVG from 'public/icons/warning-micro.svg';

export type { ExposureTriangleGoalId } from '@/lib/learn/exposureTriangleGoals';
export type ExposureGuideSectionId = 'aim' | 'aperture' | 'shutter' | 'iso' | 'nd';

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
  ndOn: boolean;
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

function ndNow(ndOn: boolean, shutterSec: number): string {
  if (ndOn) {
    return 'ND32 is on. Five stops of light are cut, so a slow shutter can stay balanced instead of blowing the picture out.';
  }
  if (shutterSec > 1 / 15) {
    return 'The shutter is slow enough that ND32 can keep this scene from going too bright. Put it on from the viewfinder.';
  }
  return 'ND32 stays in the bag until a slow shutter would otherwise overexpose the scene.';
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

function CollapseMark({ open }: { open: boolean }) {
  if (open) {
    return (
      <svg
        viewBox="0 0 20 20"
        fill="currentColor"
        className="mt-0.5 size-4 shrink-0 text-foreground/70"
        aria-hidden
      >
        <path
          d="M4.75 9.25a.75.75 0 0 0 0 1.5h10.5a.75.75 0 0 0 0-1.5H4.75Z"
        />
      </svg>
    );
  }
  return (
    <PlusMiniSVG
      className="mt-0.5 size-4 shrink-0 text-foreground/70"
      aria-hidden
    />
  );
}

function CollapsibleGuideCard({
  id,
  title,
  open,
  onToggle,
  summary,
  summaryContent,
  className,
  scrollable = false,
  children,
}: {
  id: string;
  title: string;
  open: boolean;
  onToggle: () => void;
  summary?: string;
  summaryContent?: ReactNode;
  className?: string;
  scrollable?: boolean;
  children: ReactNode;
}) {
  const headingId = `${id}-heading`;
  const panelId = `${id}-panel`;

  return (
    <div
      className={clsx(
        'rounded-lg border border-border-color',
        scrollable && 'flex max-h-none flex-col overflow-hidden lg:max-h-[22rem]',
        className,
      )}
      aria-labelledby={headingId}
    >
      <button
        type="button"
        id={headingId}
        className="flex w-full shrink-0 items-start justify-between gap-2 px-3 py-2.5 text-left"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
      >
        <span
          className="min-w-0"
        >
          <span
            className="block text-xs font-semibold uppercase tracking-wide text-foreground"
          >
            {title}
          </span>
          {!open && summaryContent ? (
            <div
              className="mt-2 w-full min-w-0"
            >
              {summaryContent}
            </div>
          ) : null}
          {!open && !summaryContent && summary ? (
            <span
              className="mt-1 block text-xs leading-snug text-foreground/65"
            >
              {summary}
            </span>
          ) : null}
        </span>
        <CollapseMark
          open={open}
        />
      </button>
      <div
        id={panelId}
        className={clsx(
          'grid min-h-0 transition-[grid-template-rows,opacity] duration-200 ease-in-out motion-reduce:transition-none',
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
          scrollable && open && 'flex-1',
        )}
        aria-hidden={!open}
        inert={!open}
      >
        <div
          className={clsx(
            'min-h-0',
            scrollable && open ? 'overflow-y-auto' : 'overflow-hidden',
          )}
        >
          {children}
        </div>
      </div>
    </div>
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
      {ok ? (
        <CheckMiniSVG
          className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden
        />
      ) : (
        <StatusMark
          tone="warn"
        />
      )}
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
  open,
  onToggle,
}: {
  goal: ExposureTriangleGoalId;
  onGoalChange: (goal: ExposureTriangleGoalId) => void;
  open: boolean;
  onToggle: () => void;
}) {
  const selectedGoal = EXPOSURE_TRIANGLE_GOALS.find((entry) => entry.id === goal);

  return (
    <CollapsibleGuideCard
      id="learn-exposure-goal"
      title="Goal"
      open={open}
      onToggle={onToggle}
      summary={selectedGoal?.title}
      className="bg-background-light"
    >
      <div
        className="flex flex-col gap-2 p-3 pt-1"
      >
        <p
          id="learn-exposure-checklist-legend"
          className="text-xs leading-snug text-foreground/65"
        >
          Choose a goal for this exercise.
        </p>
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
    </CollapsibleGuideCard>
  );
}

function ChecklistProgress({ met, total }: { met: number; total: number }) {
  const complete = total > 0 && met === total;
  const percent = total > 0 ? Math.round((met / total) * 100) : 0;

  return (
    <div
      className="w-full"
    >
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-foreground/10"
        role="progressbar"
        aria-valuenow={met}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-label={`${met} of ${total} checks met`}
      >
        <div
          className={clsx(
            'h-full rounded-full transition-[width,background-color] duration-300 ease-out motion-reduce:transition-none',
            complete
              ? 'bg-emerald-500 dark:bg-emerald-400'
              : 'bg-primary',
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
      <p
        className={clsx(
          'mt-1 text-xs leading-snug',
          complete ? 'font-medium text-emerald-700 dark:text-emerald-300' : 'text-foreground/65',
        )}
      >
        {met}
        {' '}
        of
        {' '}
        {total}
        {' '}
        checks met
      </p>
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
  open,
  onToggle,
}: {
  goal: ExposureTriangleGoalId;
  fIndex: number;
  shutterSec: number;
  iso: number;
  exposureHint: string;
  focusPlane: LearnFocusPlane;
  open: boolean;
  onToggle: () => void;
}) {
  const items = exposureChecklistForGoal(goal, {
    exposureHint,
    fIndex,
    shutterSec,
    iso,
    focusPlane,
  });
  const met = items.filter((item) => item.ok).length;
  const total = items.length;
  const progress = (
    <ChecklistProgress
      met={met}
      total={total}
    />
  );

  return (
    <CollapsibleGuideCard
      id="learn-exposure-checklist"
      title="Checklist"
      open={open}
      onToggle={onToggle}
      summaryContent={progress}
      className="mt-3 bg-background-light"
    >
      <div
        className="p-3 pt-0"
        aria-describedby="learn-exposure-checklist-legend"
      >
        <div
          className="mb-3 border-b border-border-color pb-3"
        >
          {progress}
        </div>
        <ul
          className="flex flex-col gap-2 text-sm leading-relaxed text-foreground/85"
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
    </CollapsibleGuideCard>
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
  ndOn,
  activeControl,
}: ExposureTriangleGuidePanelProps) {
  const [goalOpen, setGoalOpen] = useState(true);
  const [checklistOpen, setChecklistOpen] = useState(true);
  const [controlsOpen, setControlsOpen] = useState(true);
  const [open, setOpen] = useState<Record<ExposureGuideSectionId, boolean>>({
    aim: false,
    aperture: false,
    shutter: false,
    iso: false,
    nd: false,
  });

  useEffect(() => {
    if (!activeControl || activeControl === 'aim') return;
    setControlsOpen(true);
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
      aria-label="Goal, checklist, and help"
    >
      <ExposureGoalPicker
        goal={goal}
        onGoalChange={onGoalChange}
        open={goalOpen}
        onToggle={() => setGoalOpen((current) => !current)}
      />
      <ExposureGoalChecklist
        goal={goal}
        fIndex={fIndex}
        shutterSec={shutterSec}
        iso={iso}
        exposureHint={exposureHint}
        focusPlane={focusPlane}
        open={checklistOpen}
        onToggle={() => setChecklistOpen((current) => !current)}
      />
      <CollapsibleGuideCard
        id="learn-exposure-controls"
        title="Help"
        open={controlsOpen}
        onToggle={() => setControlsOpen((current) => !current)}
        className="mt-3"
        scrollable
      >
        <div
          className="px-3"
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
          <GuideSection
            id="learn-exposure-guide-nd"
            title="ND filter"
            open={open.nd}
            onToggle={() => toggle('nd')}
          >
            <p>
              A neutral density filter is dark glass that cuts light evenly across the frame. It does not change color. ND32 cuts five stops, so the sensor receives much less light.
            </p>
            <p>
              Use it when you want a slow shutter speed, such as silky water, and the other controls cannot keep the picture from going too bright. In this scene it appears in the viewfinder once the shutter goes past 1/15.
            </p>
            <p
              className="text-foreground"
            >
              {ndNow(ndOn, shutterSec)}
            </p>
          </GuideSection>
        </div>
      </CollapsibleGuideCard>
    </aside>
  );
}
