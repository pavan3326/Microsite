import { workflowCalls } from './workflow-calls.mjs';

/** Run the multi-domain pursuit, engagement, proposal and sandbox parity case groups. */
export async function runWorkflowParity(context) {
  for (const calls of workflowCalls) await calls(context);
}
