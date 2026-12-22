import { isPlainRecord, type A2UIError, type RendererToAgentMessage } from '@speakui/core';
import type { AgentMessageFrame } from '@speakui/fixtures';

export type DebuggerTab = 'data' | 'actions' | 'errors';

export type MessageDirection = 'incoming' | 'outgoing';

export type MessageOperation =
  'createSurface' | 'updateComponents' | 'updateDataModel' | 'deleteSurface' | 'action' | 'invalid';

export interface ProtocolLogEntry {
  readonly id: string;
  readonly frameCursor: number | null;
  readonly direction?: MessageDirection | undefined;
  readonly operation: MessageOperation;
  readonly actionName?: string | undefined;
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
    direction: 'incoming',
    operation: info.operation,
    surfaceId: info.surfaceId,
    payload: frame.message,
    ok,
    errors,
  };
}

export function toActionProtocolLogEntry(
  id: string,
  envelope: RendererToAgentMessage,
): ProtocolLogEntry {
  if ('action' in envelope) {
    return {
      id,
      frameCursor: null,
      direction: 'outgoing',
      operation: 'action',
      actionName: envelope.action.name,
      surfaceId: envelope.action.surfaceId,
      payload: envelope,
      ok: true,
      errors: [],
      injected: true,
    };
  }
  return {
    id,
    frameCursor: null,
    direction: 'outgoing',
    operation: 'invalid',
    surfaceId: envelope.error.surfaceId,
    payload: envelope,
    ok: false,
    errors: [],
    injected: true,
  };
}
