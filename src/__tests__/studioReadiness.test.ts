import {describe,expect,it} from 'vitest';
import {validatePlan} from '../lib/agent/validatePlan';
import {BUILTIN_WORKFLOW_TEMPLATES} from '../lib/agent/workflowTemplates';
import {executeRegisteredTool,listAllRegisteredTools,type ToolExecutionContext} from '../server/toolRegistry';
import {estimateCreativeMediaCost} from '../server/appAdapters';
import {trimRange} from '../lib/studioClip';

const ids=new Set(listAllRegisteredTools().map(t=>t.id));
describe('Studio execution contracts',()=>{
  for(const flow of BUILTIN_WORKFLOW_TEMPLATES) {
    it('resolves all dependencies of '+flow.name,()=>{
      validatePlan(flow.steps.map(step=>({...step,dependencies:step.dependsOn})),ids);
    });
  }
  it('rejects malformed plans before execution',()=>{
    const step={id:'a',toolId:'workspace.inspect_project',dependencies:[]};
    for(const tasks of [[],[step,step],[{...step,dependencies:['a']}],[{...step,dependencies:['b']}],[{...step,toolId:'unknown'}]]) {
      expect(()=>validatePlan(tasks,ids)).toThrow();
    }
  });
  it('does not claim a processed clip or Blender render without an executor',async()=>{
    const ctx={projectId:'test',userEmail:'test@example.invalid'} as ToolExecutionContext;
    for(const id of ['media.ffmpeg_process','bridge.blender_run']){
      expect((await executeRegisteredTool(id,{},ctx)).ok).toBe(false);
    }
    expect(estimateCreativeMediaCost({kind:'video',hasFfmpeg:true}).available).toBe(false);
  });
  it('validates clip bounds and permits display rounding',()=>{
    expect(trimRange(0,2,1.98)).toEqual({start:0,end:1.98});
    for(const [a,b] of [[0,0],[2,1],[-1,1],[0,10],[NaN,1]]) expect(()=>trimRange(a,b,5)).toThrow();
  });
});
