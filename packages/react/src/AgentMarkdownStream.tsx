import { useMemo, type ReactElement } from 'react';
import { isSafeUrl } from '@speakui/core';
import { code } from '@streamdown/code';
import { Streamdown, type AnimateOptions } from 'streamdown';

export const DEFAULT_MARKDOWN_ANIMATE_OPTIONS: {
  readonly animation: 'blurIn';
  readonly duration: number;
  readonly stagger: number;
  readonly maxBacklogMs: number;
} = {
  animation: 'blurIn',
  duration: 450,
  stagger: 45,
  maxBacklogMs: 3000,
};

export interface AgentMarkdownStreamProps {
  readonly content: string;
  readonly isStreaming?: boolean;
  readonly animated?: boolean;
  readonly speed?: number;
  readonly animateOptions?: AnimateOptions;
  readonly caret?: 'block' | 'circle';
  readonly className?: string;
  readonly label?: string;
}

function sanitizeStreamdownUrl(url: string): string {
  return isSafeUrl(url) ? url : '';
}

/**
 * Computes Streamdown `AnimateOptions` scaled inversely by playback speed.
 */
export function resolveMarkdownAnimateOptions(
  speed = 1,
  overrides?: AnimateOptions,
): AnimateOptions {
  const safeSpeed = Number.isFinite(speed) && speed > 0 ? speed : 1;
  const baseDuration = overrides?.duration ?? DEFAULT_MARKDOWN_ANIMATE_OPTIONS.duration;
  const baseStagger = overrides?.stagger ?? DEFAULT_MARKDOWN_ANIMATE_OPTIONS.stagger;
  const baseMaxBacklog = overrides?.maxBacklogMs ?? DEFAULT_MARKDOWN_ANIMATE_OPTIONS.maxBacklogMs;

  return {
    ...DEFAULT_MARKDOWN_ANIMATE_OPTIONS,
    ...overrides,
    duration: Math.max(50, Math.round(baseDuration / safeSpeed)),
    stagger: Math.max(5, Math.round(baseStagger / safeSpeed)),
    maxBacklogMs: Math.max(100, Math.round(baseMaxBacklog / safeSpeed)),
  };
}

/**
 * Safe streaming markdown renderer wrapping `streamdown` with URL allowlisting and raw HTML disabled.
 */
export function AgentMarkdownStream({
  content,
  isStreaming = false,
  animated,
  speed = 1,
  animateOptions,
  caret,
  className,
  label = 'Agent narrative message',
}: AgentMarkdownStreamProps): ReactElement {
  const shouldAnimate = animated ?? isStreaming;
  const resolvedAnimate = useMemo(
    () => (shouldAnimate ? resolveMarkdownAnimateOptions(speed, animateOptions) : false),
    [shouldAnimate, speed, animateOptions],
  );

  return (
    <div
      aria-label={label}
      aria-busy={isStreaming}
      className={
        className ??
        'prose prose-slate dark:prose-invert max-w-none text-sm leading-relaxed text-slate-800 dark:text-slate-100'
      }
    >
      <Streamdown
        mode={isStreaming ? 'streaming' : 'static'}
        isAnimating={isStreaming}
        animated={resolvedAnimate}
        {...(isStreaming ? { caret: caret ?? 'block' } : {})}
        parseIncompleteMarkdown={true}
        skipHtml={true}
        urlTransform={sanitizeStreamdownUrl}
        linkSafety={{ enabled: true }}
        plugins={{ code }}
      >
        {content}
      </Streamdown>
    </div>
  );
}
