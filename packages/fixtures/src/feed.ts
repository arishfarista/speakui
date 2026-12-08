import type { AgentToRendererMessage } from '@speakui/core';

export interface TextFeedItem {
  readonly kind: 'text';
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly text: string;
}

export interface SurfaceFeedItem {
  readonly kind: 'surface';
  readonly id: string;
  readonly surfaceId: string;
}

export type ConversationFeedItem = TextFeedItem | SurfaceFeedItem;

export type ConversationFeedEvent =
  | {
      readonly kind: 'textChunk';
      readonly id: string;
      readonly role?: 'user' | 'assistant' | undefined;
      readonly text: string;
      readonly append?: boolean | undefined;
    }
  | {
      readonly kind: 'agentMessage';
      readonly message: AgentToRendererMessage;
      readonly id?: string | undefined;
    };

/**
 * Pure reducer projecting an ordered stream of narrative text chunks and A2UI v1.0
 * agent messages into an interleaved, arrival-ordered conversation feed.
 */
export function reduceConversationFeed(
  feed: readonly ConversationFeedItem[],
  event: ConversationFeedEvent,
): readonly ConversationFeedItem[] {
  if (event.kind === 'textChunk') {
    const role = event.role ?? 'assistant';
    const last = feed[feed.length - 1];
    if (
      last?.kind === 'text' &&
      last.role === role &&
      (event.append === true || last.id === event.id)
    ) {
      return [
        ...feed.slice(0, -1),
        {
          ...last,
          text: `${last.text}${event.text}`,
        },
      ];
    }
    return [
      ...feed,
      {
        kind: 'text',
        id: event.id,
        role,
        text: event.text,
      },
    ];
  }

  const { message } = event;
  if ('createSurface' in message) {
    const { surfaceId } = message.createSurface;
    if (feed.some((item) => item.kind === 'surface' && item.surfaceId === surfaceId)) {
      return feed;
    }
    return [
      ...feed,
      {
        kind: 'surface',
        id: event.id ?? `surface:${surfaceId}`,
        surfaceId,
      },
    ];
  }

  if ('deleteSurface' in message) {
    const { surfaceId } = message.deleteSurface;
    const next = feed.filter((item) => !(item.kind === 'surface' && item.surfaceId === surfaceId));
    return next.length === feed.length ? feed : next;
  }

  // updateComponents and updateDataModel mutate existing surfaces via SurfaceStore in place.
  return feed;
}

/**
 * Projects a complete sequence of feed events into an ordered ConversationFeedItem array.
 */
export function projectConversationFeed(
  events: readonly ConversationFeedEvent[],
): readonly ConversationFeedItem[] {
  let feed: readonly ConversationFeedItem[] = [];
  for (const event of events) {
    feed = reduceConversationFeed(feed, event);
  }
  return feed;
}
