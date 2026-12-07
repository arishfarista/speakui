export {
  projectConversationFeed,
  reduceConversationFeed,
  type ConversationFeedEvent,
  type ConversationFeedItem,
  type SurfaceFeedItem,
  type TextFeedItem,
} from './feed.js';

export {
  FixturePlayer,
  type FixturePlayerOptions,
  type LoadFixtureOptions,
  type ReplayFrameResult,
  type ReplayScheduler,
} from './player.js';

export { chaosSessionFixture } from './scenarios/chaosSession.js';
export { expenseReportFixture } from './scenarios/expenseReport.js';
export {
  computeFilteredMontrealHotels,
  MONTREAL_HOTELS,
  tripPlannerFixture,
  type FilteredMontrealHotel,
  type MontrealHotel,
} from './scenarios/tripPlanner.js';

export type {
  AgentMessageFrame,
  BranchCondition,
  ClientActionFrame,
  ConditionalBranch,
  FixtureFrame,
  FixtureScenario,
  LocalDataUpdateFrame,
  TextChunkFrame,
} from './types.js';

import { chaosSessionFixture } from './scenarios/chaosSession.js';
import { expenseReportFixture } from './scenarios/expenseReport.js';
import { tripPlannerFixture } from './scenarios/tripPlanner.js';
import type { FixtureScenario } from './types.js';

export const FIXTURE_SCENARIOS: readonly FixtureScenario[] = [
  tripPlannerFixture,
  expenseReportFixture,
  chaosSessionFixture,
];

/**
 * Looks up a recorded A2UI v1.0 fixture scenario by its unique ID.
 */
export function getFixtureById(id: string): FixtureScenario | undefined {
  return FIXTURE_SCENARIOS.find((scenario) => scenario.id === id);
}
