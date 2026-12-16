import { JotDocument, QuickLink } from '../types';

export const INITIAL_QUICK_LINKS: QuickLink[] = [
  {
    id: 'video-lecture-ece301',
    name: 'ECE 301: Digital Logic & ESP32 Microcontroller Video Lecture',
    category: 'Video Lecture',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    iconName: 'Video',
    description: 'Watch video lecture covering FPGA clock distribution, Verilog synchronous counters, and ESP32 ADC telemetry.',
    subtitle: 'FPGA clock distribution, Verilog synchronous counters, and ESP32 ADC telemetry walkthrough',
    videoStatus: 'active',
    duration: '45:12',
    snapshotCapable: false,
  },
];

export const createInitialDocument = (
  id: string = `doc-${Date.now()}`,
  title: string = 'Untitled Note'
): JotDocument => ({
  id,
  title,
  author: 'Workspace User',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  tags: ['Workspace'],
  blocks: [
    {
      id: `b-${Date.now()}-1`,
      type: 'paragraph',
      content: '',
    },
  ],
});

// Clean initial document state without hardcoded prestored text modules
export const INITIAL_DOCUMENTS: JotDocument[] = [
  createInitialDocument('doc-initial', 'Untitled Note'),
];
