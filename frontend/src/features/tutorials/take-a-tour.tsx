'use client';

import { CircleHelp } from 'lucide-react';
import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { TutorialId } from './tutorial-memory';
import type { TutorialDefinition } from './tutorial-model';
import { useOptionalTutorials } from './tutorial-provider';

const BUTTON_CLASS = 'size-11 md:size-8';

/** What the header replays: the open form, else the page and any immediate actions. */
function replayChoices(registered: TutorialDefinition[]): TutorialDefinition[] {
  const form = registered.find((def) => def.kind === 'form');
  if (form) return [form];
  const page = registered.filter((def) => def.kind === 'page');
  const immediate = registered.filter(
    (def) => def.kind === 'immediate' && def.isListed !== false,
  );
  return [...page, ...immediate];
}

/** The header help button (UI flows §6, Guided tutorials). */
export function TakeATourButton() {
  const tutorials = useOptionalTutorials();
  const trigger = useRef<HTMLButtonElement>(null);
  const chosen = useRef<TutorialId | null>(null);
  if (!tutorials) return null;
  const choices = replayChoices(tutorials.registered);
  if (choices.length === 0) return null;
  const { start } = tutorials;

  if (choices.length === 1) {
    return (
      <Button
        variant="ghost"
        size="icon"
        className={BUTTON_CLASS}
        aria-label="Take a tour"
        onClick={(event) =>
          start(choices[0].id, { returnFocus: event.currentTarget })
        }
      >
        <CircleHelp aria-hidden />
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={trigger}
          variant="ghost"
          size="icon"
          className={BUTTON_CLASS}
          aria-label="Take a tour"
        >
          <CircleHelp aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-48"
        onCloseAutoFocus={(event) => {
          // Start after the menu hands focus back, so the tip keeps it.
          const id = chosen.current;
          if (!id) return;
          event.preventDefault();
          chosen.current = null;
          start(id, { returnFocus: trigger.current });
        }}
      >
        {choices.map((def) => (
          <DropdownMenuItem
            key={def.id}
            className="pointer-coarse:min-h-11"
            onSelect={() => {
              chosen.current = def.id;
            }}
          >
            {def.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "Take a tour" for a form Dialog's header. */
export function TutorialReplayLink({
  id,
  className,
}: {
  id: TutorialId;
  className?: string;
}) {
  const tutorials = useOptionalTutorials();
  if (!tutorials?.registered.some((def) => def.id === id)) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn('pointer-coarse:h-11', className)}
      onClick={(event) =>
        tutorials.start(id, { returnFocus: event.currentTarget })
      }
    >
      Take a tour
    </Button>
  );
}
