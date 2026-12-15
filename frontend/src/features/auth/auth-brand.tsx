import { AppLogoMark } from '@/components/app-logo';
import { cn } from '@/lib/utils';
import styles from './auth-layout.module.css';

const tagline = 'Control every move.';
const description =
  'A unified platform for fleet operations, vehicles, and people.';

function AuthBrand() {
  return (
    <div className="flex items-center gap-3.5">
      <Flame className="w-8 lg:w-9" />
      <div>
        <p className="text-2xl leading-tight font-semibold tracking-tight lg:text-[2rem]">
          Ignition
        </p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Vehicle Management System
        </p>
      </div>
    </div>
  );
}

export function AuthCompactBrand() {
  return (
    <div className="mb-7 text-center md:mb-8 lg:hidden">
      <div className="flex items-center justify-center gap-3.5">
        <Flame className="w-7 md:w-8" />
        <p className="text-[1.75rem] leading-tight font-semibold tracking-tight md:text-[2rem]">
          Ignition
        </p>
      </div>
      <p className="mt-1.5 text-sm text-muted-foreground md:text-base">
        Vehicle Management System
      </p>
      <span
        aria-hidden
        className="mx-auto mt-6 block h-0.5 w-10 bg-foreground/60 md:mt-8 md:w-12"
      />
      <div className={cn('mt-5 md:hidden', styles.rise)}>
        <p className="text-[clamp(1.6rem,7.5vw,2rem)] leading-tight font-semibold tracking-tight">
          {tagline}
        </p>
        <p className="mx-auto mt-2 max-w-[32ch] text-sm leading-snug text-balance text-muted-foreground">
          {description}
        </p>
      </div>
    </div>
  );
}

export function AuthCompactArtwork() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden select-none lg:hidden"
    >
      <div className={cn('absolute inset-0', styles.compactGrid)} />
      <Flame
        className={cn(
          'absolute -right-[10%] -bottom-16 w-[min(42vw,14rem)] opacity-[0.09] md:right-[3%] md:bottom-0 md:w-[min(30vw,14rem)]',
          styles.breathe,
        )}
      />
      <svg
        className={cn(
          'absolute inset-0 size-full',
          styles.routes,
          styles.fadeIn,
        )}
        viewBox="0 0 600 920"
        preserveAspectRatio="none"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        focusable="false"
      >
        <path
          opacity=".28"
          d="M-12 235 72 151q14-14 14-35v-4q0-22 18-39L184-8
             M555 353 608 300
             M55 966 177 842q16-16 34-16h19q24 0 43-19l40-40"
        />
        <path
          opacity=".15"
          d="M-8 158 21 129q10-10 24-10h10q26 0 45-19l41-40q17-17 45-17h14q24 0 40-16l35-35
             M529 390 607 312
             M-5 962 94 863"
        />
        {/* Softer streaks than the desktop panel, so they stay behind the form. */}
        <path
          className={styles.pulse}
          strokeOpacity=".7"
          strokeWidth="1.4"
          d="M-12 235 72 151q14-14 14-35v-4q0-22 18-39L184-8
             M55 966 177 842q16-16 34-16h19q24 0 43-19l40-40"
        />
        <path
          className={cn(styles.pulse, styles.pulseLate)}
          strokeOpacity=".45"
          strokeWidth="1.2"
          d="M-8 158 21 129q10-10 24-10h10q26 0 45-19l41-40q17-17 45-17h14q24 0 40-16l35-35
             M529 390 607 312"
        />
        <path
          className={styles.drift}
          opacity=".22"
          strokeDasharray="5 8"
          d="M60 920q52-68 126-70t134 73"
        />
        <g strokeWidth="1" strokeOpacity=".5">
          <circle className={styles.ping} cx="555" cy="353" r="5" />
          <circle
            className={cn(styles.ping, styles.pingLate)}
            cx="273"
            cy="807"
            r="5"
          />
        </g>
        <g className="fill-background" strokeOpacity=".46" strokeWidth="1.5">
          <circle cx="112" cy="65" r="5" />
          <circle cx="555" cy="353" r="5" />
          <circle cx="273" cy="807" r="5" />
        </g>
      </svg>
    </div>
  );
}

function Flame({ className }: { className: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        'relative aspect-[7/11] shrink-0 overflow-hidden',
        className,
      )}
    >
      <AppLogoMark
        className={cn(
          'absolute top-[52.4%] left-[51.1%] aspect-square h-[144%] w-auto max-w-none -translate-1/2',
          styles.mark,
        )}
      />
    </div>
  );
}

export function AuthBrandPanel() {
  return (
    <aside
      aria-label="About Ignition"
      className="relative isolate hidden overflow-hidden border-r bg-muted px-[clamp(3rem,5.3vw,7rem)] pt-[clamp(3rem,8svh,6rem)] lg:block"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 select-none"
      >
        <div className={cn('absolute inset-0', styles.grid)} />
        <Flame
          className={cn(
            'absolute bottom-[4%] left-[46%] w-[min(49%,38svh)] -translate-x-1/2 opacity-[0.11]',
            styles.breathe,
          )}
        />
        <svg
          className={cn(
            'absolute inset-0 size-full',
            styles.routes,
            styles.fadeIn,
          )}
          viewBox="0 0 800 900"
          preserveAspectRatio="none"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          focusable="false"
        >
          <path
            opacity=".44"
            d="M774-8 675 91Q661 105 661 128v14q0 25-19 43l-79 77
               M805 269 678 396q-16 16-47 16h-51q-36 0-58 22l-94 94
               M-12 806 143 650
               M807 578 697 686q-32 31-32 69v17q0 13-16 29l-39 39q-12 12-34 12h-57q-23 0-41 17l-37 39"
          />
          <path
            opacity=".22"
            d="M814 281 686 409q-18 17-48 17h-53q-31 0-53 20l-80 81
               M809 597 714 691q-34 33-34 64v27q0 15-16 31l-44 44q-11 11-33 11h-52"
          />
          {/* Bright streaks that travel along the routes above, like vehicles on the move. */}
          <path
            className={styles.pulse}
            strokeOpacity=".9"
            strokeWidth="1.6"
            d="M774-8 675 91Q661 105 661 128v14q0 25-19 43l-79 77
               M805 269 678 396q-16 16-47 16h-51q-36 0-58 22l-94 94
               M807 578 697 686q-32 31-32 69v17q0 13-16 29l-39 39q-12 12-34 12h-57q-23 0-41 17l-37 39"
          />
          <path
            className={cn(styles.pulse, styles.pulseLate)}
            strokeOpacity=".6"
            strokeWidth="1.4"
            d="M814 281 686 409q-18 17-48 17h-53q-31 0-53 20l-80 81
               M809 597 714 691q-34 33-34 64v27q0 15-16 31l-44 44q-11 11-33 11h-52
               M-12 806 143 650"
          />
          <path
            className={styles.drift}
            opacity=".3"
            strokeDasharray="7 10"
            d="M810 471q-79-13-149 38t-111 137"
          />
          <g strokeWidth="1.2" strokeOpacity=".6">
            <circle className={styles.ping} cx="664" cy="409" r="7.5" />
            <circle
              className={cn(styles.ping, styles.pingLate)}
              cx="665"
              cy="753"
              r="8"
            />
          </g>
          <g strokeWidth="1.7">
            <circle
              cx="664"
              cy="409"
              r="7.5"
              className="fill-muted"
              strokeOpacity=".57"
            />
            <circle
              cx="665"
              cy="753"
              r="8"
              className="fill-muted"
              strokeOpacity=".57"
            />
            <circle
              cx="143"
              cy="650"
              r="3"
              className="fill-muted"
              strokeOpacity=".55"
            />
          </g>
        </svg>
      </div>
      <AuthBrand />
      <div className={cn('mt-[clamp(2.25rem,7svh,5rem)]', styles.rise)}>
        <span aria-hidden className="block h-0.5 w-12 bg-foreground/55" />
        <p className="mt-8 text-[clamp(2.25rem,3.2vw,3rem)] leading-[1.09] font-semibold tracking-[-0.045em] text-balance">
          {tagline}
        </p>
        <p className="mt-4 max-w-[33ch] text-base leading-relaxed text-pretty text-muted-foreground">
          {description}
        </p>
      </div>
    </aside>
  );
}
