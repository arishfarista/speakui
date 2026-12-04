import { isPlainRecord, type A2UIError, type RendererToAgentMessage } from '@speakui/core';
import type { AgentMessageFrame } from '@speakui/fixtures';

export type DebuggerTab = 'data' | 'actions' | 'errors';

export type MessageOperation =
  'createSurface' | 'updateComponents' | 'updateDataModel' | 'deleteSurface' | 'invalid';

export interface ProtocolLogEntry {
  readonly id: string;
  readonly frameCursor: number | null;
  readonly operation: MessageOperation;
  readonly surfaceId?: string | undefined;
  readonly payload: unknown;
  readonly ok: boolean;
  readonly errors: readonly A2UIError[];
  readonly injected?: boolean | undefined;
}

export interface ActionLogEntry {
  readonly id: string;
  readonly source: 'live' | 'recorded';
  readonly envelope: RendererToAgentMessage;
}

export interface ExtraNarrativeEntry {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly text: string;
}

export function classifyAgentPayload(payload: unknown): {
  readonly operation: MessageOperation;
  readonly surfaceId?: string | undefined;
} {
  if (!isPlainRecord(payload)) {
    return { operation: 'invalid' };
  }
  const ops: readonly Exclude<MessageOperation, 'invalid'>[] = [
    'createSurface',
    'updateComponents',
    'updateDataModel',
    'deleteSurface',
  ];
  for (const op of ops) {
    const body = payload[op];
    if (isPlainRecord(body)) {
      const surfaceId = typeof body['surfaceId'] === 'string' ? body['surfaceId'] : undefined;
      return { operation: op, surfaceId };
    }
  }
  return { operation: 'invalid' };
}

export function toProtocolLogEntry(
  frame: AgentMessageFrame,
  frameCursor: number,
  ok: boolean,
  errors: readonly A2UIError[],
): ProtocolLogEntry {
  const info = classifyAgentPayload(frame.message);
  return {
    id: frame.id,
    frameCursor,
    operation: info.operation,
    surfaceId: info.surfaceId,
    payload: frame.message,
    ok,
    errors,
  };
}
