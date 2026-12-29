type Step = { id: string; toolId: string; dependencies: string[] };

// Reject malformed plans before any independent side effects can start.
export function validatePlan(steps: Step[], tools: Set<string>) {
  if (!steps.length || steps.length > 64) throw Error('Expected 1–64 workflow steps.');
  const pending = new Map<string,string[]>();
  for (const step of steps) {
    if (!step.id || pending.has(step.id)) throw Error('Missing or duplicate workflow step ID.');
    if (!tools.has(step.toolId)) throw Error('Unknown workflow tool: '+step.toolId);
    pending.set(step.id,step.dependencies);
  }
  for (const deps of pending.values()) {
    if (deps.some(id => !pending.has(id))) throw Error('A required workflow dependency is missing.');
  }
  while (pending.size) {
    const before = pending.size;
    for (const [id,deps] of pending) {
      if (deps.every(dep => !pending.has(dep))) pending.delete(id);
    }
    if (pending.size === before) throw Error('Circular workflow dependencies. Remove the cycle and retry.');
  }
}
