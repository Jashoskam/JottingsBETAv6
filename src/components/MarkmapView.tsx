import React, { useEffect, useRef } from 'react';
import { Transformer } from 'markmap-lib';
import { Markmap } from 'markmap-view';
import { ContentBlock } from '../types';

interface MarkmapViewProps {
  blocks: ContentBlock[];
  documentTitle: string;
}

export const MarkmapView: React.FC<MarkmapViewProps> = ({ blocks, documentTitle }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const markmapInstanceRef = useRef<Markmap | null>(null);

  // Construct markdown hierarchy string from document blocks
  const markdownContent = React.useMemo(() => {
    let md = `# ${documentTitle || 'JottingLabs Mind Map'}\n`;

    blocks.forEach((block) => {
      if (block.type === 'heading') {
        const level = block.headingLevel || 1;
        const prefix = '#'.repeat(level + 1); // offset under H1
        md += `${prefix} ${block.content}\n`;
      } else if (block.type === 'code') {
        md += `- Code: ${block.language || 'snippet'}\n`;
      } else if (block.type === 'latex') {
        md += `- Equation: $${block.content.slice(0, 30)}$\n`;
      } else if (block.type === 'callout') {
        md += `- ${block.calloutType?.toUpperCase() || 'NOTE'}: ${block.content.slice(0, 40)}\n`;
      }
    });

    return md;
  }, [blocks, documentTitle]);

  useEffect(() => {
    if (!svgRef.current) return;

    try {
      const transformer = new Transformer();
      const { root } = transformer.transform(markdownContent);

      if (!markmapInstanceRef.current) {
        markmapInstanceRef.current = Markmap.create(svgRef.current, {
          duration: 300,
          zoom: true,
          pan: true,
        }, root);
      } else {
        markmapInstanceRef.current.setData(root);
        markmapInstanceRef.current.fit();
      }
    } catch (err) {
      console.error("Error rendering Markmap:", err);
    }
  }, [markdownContent]);

  return (
    <div className="w-full h-full bg-white dark:bg-slate-950 flex flex-col relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
      <div className="p-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
        <span>⚡ Auto-Generated Markmap Tree</span>
        <button
          onClick={() => markmapInstanceRef.current?.fit()}
          className="px-2 py-0.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-indigo-600 dark:text-indigo-300 text-[10px] rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
        >
          Reset View
        </button>
      </div>

      <div className="flex-1 w-full h-full p-2 relative flex items-center justify-center">
        <svg
          ref={svgRef}
          className="w-full h-[450px] min-h-[350px] text-slate-900 dark:text-slate-100"
        />
      </div>
    </div>
  );
};
