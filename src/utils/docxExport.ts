import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  HeadingLevel,
  Header,
  Footer,
  PageNumber,
  NumberFormat,
  AlignmentType,
  BorderStyle,
  WidthType,
  ShadingType,
  PageOrientation,
} from 'docx';
import { JotDocument, ContentBlock } from '../types';

export interface DocxExportOptions {
  margins?: { top: number; bottom: number; left: number; right: number }; // in twips (1440 twips = 1 inch)
  orientation?: 'portrait' | 'landscape';
  paperSize?: 'letter' | 'a4' | 'legal' | 'executive';
  includeHeaderFooter?: boolean;
  headerText?: string;
}

export async function generateDocxBlob(
  doc: JotDocument,
  options: DocxExportOptions = {}
): Promise<Blob> {
  const topMargin = options.margins?.top ?? 1440; // 1 inch
  const bottomMargin = options.margins?.bottom ?? 1440;
  const leftMargin = options.margins?.left ?? 1440;
  const rightMargin = options.margins?.right ?? 1440;

  const docChildren: (Paragraph | Table)[] = [];

  // Add Document Title
  docChildren.push(
    new Paragraph({
      text: doc.title || 'Untitled Document',
      heading: HeadingLevel.TITLE,
      spacing: { after: 300, before: 100 },
    })
  );

  // Process Document Content Blocks
  for (const block of doc.blocks) {
    if (block.type === 'heading') {
      const headingLevel =
        block.headingLevel === 1
          ? HeadingLevel.HEADING_1
          : block.headingLevel === 2
          ? HeadingLevel.HEADING_2
          : HeadingLevel.HEADING_3;

      docChildren.push(
        new Paragraph({
          text: block.content || '',
          heading: headingLevel,
          spacing: { before: 240, after: 120 },
        })
      );
    } else if (block.type === 'paragraph') {
      docChildren.push(
        new Paragraph({
          children: [new TextRun({ text: block.content || '', size: 24 })], // 12pt
          spacing: { line: 276, after: 120 }, // 1.15 line spacing
        })
      );
    } else if (block.type === 'callout') {
      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: `[${(block.calloutType || 'NOTE').toUpperCase()}] `,
                          bold: true,
                          color: '4F46E5',
                        }),
                        new TextRun({ text: block.content || '' }),
                      ],
                    }),
                  ],
                  shading: { fill: 'F3F4F6', type: ShadingType.CLEAR },
                  margins: { top: 120, bottom: 120, left: 180, right: 180 },
                }),
              ],
            }),
          ],
        })
      );
      docChildren.push(new Paragraph({ text: '', spacing: { after: 120 } }));
    } else if (block.type === 'code') {
      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: block.content || '',
                          font: 'Courier New',
                          size: 20, // 10pt
                        }),
                      ],
                    }),
                  ],
                  shading: { fill: '1E1E2E', type: ShadingType.CLEAR },
                  margins: { top: 140, bottom: 140, left: 180, right: 180 },
                }),
              ],
            }),
          ],
        })
      );
      const codeOutput =
        block.executionResult?.stdout ||
        block.output ||
        block.executionResult?.stderr ||
        '';
      if (codeOutput) {
        docChildren.push(
          new Paragraph({
            children: [
              new TextRun({
                text: 'Output: ',
                bold: true,
                font: 'Courier New',
                size: 18,
                color: '059669',
              }),
              new TextRun({
                text: codeOutput,
                font: 'Courier New',
                size: 18,
              }),
            ],
            shading: { fill: 'F3F4F6', type: ShadingType.CLEAR },
            spacing: { before: 40, after: 120 },
          })
        );
      } else {
        docChildren.push(new Paragraph({ text: '', spacing: { after: 120 } }));
      }
    } else if (block.type === 'latex') {
      docChildren.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `Formula: ${block.content || ''}`,
              italics: true,
              color: '1D4ED8',
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { before: 180, after: 180 },
        })
      );
    } else if (block.type === 'todo') {
      docChildren.push(
        new Paragraph({
          children: [
            new TextRun({
              text: block.checked ? '[x] ' : '[ ] ',
              bold: true,
            }),
            new TextRun({
              text: block.content || '',
              strike: block.checked,
            }),
          ],
          spacing: { after: 80 },
        })
      );
    } else if (block.type === 'table' && block.tableData) {
      const tableRows: TableRow[] = [];

      // Header row
      if (block.tableData.headers && block.tableData.headers.length > 0) {
        tableRows.push(
          new TableRow({
            tableHeader: true,
            children: block.tableData.headers.map(
              (h) =>
                new TableCell({
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: h, bold: true, color: 'FFFFFF' })],
                      alignment: AlignmentType.CENTER,
                    }),
                  ],
                  shading: { fill: '1F2937', type: ShadingType.CLEAR },
                  margins: { top: 100, bottom: 100, left: 120, right: 120 },
                })
            ),
          })
        );
      }

      // Data rows
      if (block.tableData.rows) {
        block.tableData.rows.forEach((row, rIdx) => {
          tableRows.push(
            new TableRow({
              children: row.map(
                (cell) =>
                  new TableCell({
                    children: [
                      new Paragraph({
                        children: [new TextRun({ text: cell })],
                      }),
                    ],
                    shading: {
                      fill: rIdx % 2 === 0 ? 'FFFFFF' : 'F9FAFB',
                      type: ShadingType.CLEAR,
                    },
                    margins: { top: 80, bottom: 80, left: 100, right: 100 },
                  })
              ),
            })
          );
        });
      }

      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: tableRows,
        })
      );
      docChildren.push(new Paragraph({ text: '', spacing: { after: 120 } }));
    } else if (block.type === 'banner') {
      docChildren.push(
        new Paragraph({
          text: block.bannerTitle || 'Banner Heading',
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 200, after: 100 },
        })
      );
      if (block.content) {
        docChildren.push(
          new Paragraph({
            children: [new TextRun({ text: block.content, italics: true })],
            spacing: { after: 120 },
          })
        );
      }
    } else if (block.type === 'question' && block.questionItems) {
      for (const item of block.questionItems) {
        docChildren.push(
          new Paragraph({
            children: [
              new TextRun({ text: `Q: ${item.question}`, bold: true, size: 24, color: '1D4ED8' }),
            ],
            spacing: { before: 160, after: 80 },
          })
        );
        if (item.answer) {
          docChildren.push(
            new Paragraph({
              children: [new TextRun({ text: item.answer.replace(/<[^>]+>/g, ''), size: 22 })],
              spacing: { after: 80 },
            })
          );
        }
        if (item.moreDetails) {
          docChildren.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: item.moreDetails.replace(/<[^>]+>/g, ''),
                  size: 20,
                  color: '4B5563',
                }),
              ],
              spacing: { after: 120 },
            })
          );
        }
      }
    }
  }

  // Define Document Section
  const docxFile = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: topMargin,
              bottom: bottomMargin,
              left: leftMargin,
              right: rightMargin,
            },
            size: {
              orientation:
                options.orientation === 'landscape'
                  ? PageOrientation.LANDSCAPE
                  : PageOrientation.PORTRAIT,
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: options.headerText || doc.title || 'JottingLabs Workspace',
                    size: 18,
                    color: '6B7280',
                  }),
                ],
                alignment: AlignmentType.RIGHT,
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: 'Page ',
                    size: 18,
                    color: '6B7280',
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    size: 18,
                    color: '6B7280',
                  }),
                  new TextRun({
                    text: ' of ',
                    size: 18,
                    color: '6B7280',
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    size: 18,
                    color: '6B7280',
                  }),
                ],
              }),
            ],
          }),
        },
        children: docChildren,
      },
    ],
  });

  return await Packer.toBlob(docxFile);
}

export function downloadDocx(doc: JotDocument, options: DocxExportOptions = {}) {
  generateDocxBlob(doc, options).then((blob) => {
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement('a');
    a.href = url;
    a.download = `${(doc.title || 'document').toLowerCase().replace(/[^a-z0-9]/gi, '_')}.docx`;
    window.document.body.appendChild(a);
    a.click();
    window.document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });
}
