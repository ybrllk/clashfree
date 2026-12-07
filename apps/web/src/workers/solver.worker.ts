import {
  explainClashes,
  solveTimetables,
  type ClashExplanation,
  type Course,
  type FriendTimetable,
  type SolveResult,
  type SolverConstraints,
  type SolverWeights,
} from '@clashfree/core';

export interface SolverWorkerRequest {
  requestId: number;
  selectedCourses: Course[];
  constraints: SolverConstraints;
  weights: SolverWeights;
  friends: FriendTimetable[];
}

export interface SolverWorkerResponse {
  requestId: number;
  result: SolveResult;
  explanation: ClashExplanation | null;
}

self.onmessage = (event: MessageEvent<SolverWorkerRequest>) => {
  const { requestId, selectedCourses, constraints, weights, friends } = event.data;
  const result = solveTimetables(selectedCourses, constraints, weights, friends);
  const explanation =
    selectedCourses.length > 0 && result.timetables.length === 0
      ? explainClashes(selectedCourses, constraints, weights, friends)
      : null;

  const response: SolverWorkerResponse = { requestId, result, explanation };
  self.postMessage(response);
};
