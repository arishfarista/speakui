import type { ReactElement } from 'react';
import { isSafeUrl } from '@speakui/core';
import { code } from '@streamdown/code';
import { Streamdown } from 'streamdown';

export interface AgentMarkdownStreamProps {
  readonly content: string;
  readonly isStreaming?: boolean;
  readonly className?: string;
  readonly label?: string;
}

function sanitizeStreamdownUrl(url: string): string {
  return isSafeUrl(url) ? url : '';
}

/**
 * Safe streaming markdown renderer wrapping `streamdown` with URL allowlisting and raw HTML disabled.
 */
export function AgentMarkdownStream({
  content,
  isStreaming = false,
  className,
  label = 'Agent narrative message',
}: AgentMarkdownStreamProps): ReactElement {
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
