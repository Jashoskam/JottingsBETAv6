import { describe, it, expect } from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import PublicTool from '../components/PublicTool';
import {calculate, toolFor, tools, type Tool} from '../lib/publicTools';
import {countEvent, launchSnapshot, sponsor} from '../server/launchMetrics';

describe('public beta',()=>{
  for (const key of Object.keys(tools) as Tool[]) {
    it('renders '+key+' without login or a network request',()=>{
      expect(toolFor('/tools/'+key+'/')).toBe(key);
      const html = renderToStaticMarkup(<PublicTool tool={key}/>);
      expect(html).toContain(tools[key][0]);
      expect(html).toContain('Download source');
    });
  }
  it('rejects unknown tools and inherited fields',()=>{
    expect(toolFor('/tools/constructor')).toBeUndefined();
    expect(toolFor('/tools/map/private')).toBeUndefined();
  });
  it('handles quadratics and degenerate cases',()=>{
    expect(calculate('equation','1,-5,6')).toBe('x = 3 or 2');
    expect(calculate('equation','0,2,4')).toBe('x = -2');
    expect(calculate('equation','1,0,1')).toBe('No real roots');
    expect(calculate('equation','0,0,0')).toBe('All real numbers');
    expect(calculate('graph','1,0,-4')[100]).toEqual({x:0,y:-4});
  });
  it('calculates a series circuit and rejects invalid values',()=>{
    expect(calculate('circuit','9,100,200')).toBe('R = 300 Ω · I = 0.03 A · P = 0.27 W');
    expect(calculate('circuit','9,-2')).toMatch(/positive/);
    expect(calculate('circuit','9,')).toMatch(/comma/);
  });
  it('limits campaign URLs and event names',()=>{
    expect(sponsor('Example','javascript:alert(1)')).toBeNull();
    expect(sponsor('Example','https://user@example.org')).toBeNull();
    expect(sponsor('Example','https://example.org')?.name).toBe('Example');
    const before=launchSnapshot();
    expect(countEvent('constructor')).toBe(false);
    expect(countEvent('private note')).toBe(false);
    expect(countEvent('tool_open')).toBe(true);
    expect(launchSnapshot()).toEqual({...before,tool_open:before.tool_open+1});
  });
});
