import type { A2UIVersion, AgentToRendererMessage, RendererToAgentMessage } from '@speakui/core';

export interface TextChunkFrame {
  readonly kind: 'textChunk';
  readonly id: string;
  readonly role?: 'user' | 'assistant';
  readonly text: string;
  readonly append?: boolean;
  readonly delayMs?: number;
}

export interface AgentMessageFrame {
  readonly kind: 'agentMessage';
  readonly id: string;
  readonly message: AgentToRendererMessage | Record<string, unknown>;
  readonly delayMs?: number;
}

export interface LocalDataUpdateFrame {
  readonly kind: 'localDataUpdate';
  readonly id: string;
  readonly surfaceId: string;
  readonly path: string;
  readonly value: unknown;
  readonly label?: string;
  readonly delayMs?: number;
}

export interface ClientActionFrame {
  readonly kind: 'clientAction';
  readonly id: string;
  readonly action: RendererToAgentMessage;
  readonly delayMs?: number;
}

export type FixtureFrame =
  TextChunkFrame | AgentMessageFrame | LocalDataUpdateFrame | ClientActionFrame;

export interface BranchCondition {
  readonly surfaceId: string;
  readonly path?: string;
  readonly equals?: unknown;
  readonly min?: number;
  readonly max?: number;
  readonly actionName?: string;
}

export interface ConditionalBranch {
  readonly id: string;
  readonly description: string;
  readonly when: BranchCondition;
  readonly frames: readonly FixtureFrame[];
}

export interface FixtureScenario {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly protocolVersion: A2UIVersion;
  readonly tags: readonly string[];
  readonly frames: readonly FixtureFrame[];
  readonly branches?: readonly ConditionalBranch[];
}
